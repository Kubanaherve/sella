import { corsHeaders, json } from "../_shared/cors.ts";
import { adminClient } from "../_shared/supabaseAdmin.ts";

function normalizeEmail(email: string): string | null {
  const e = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return null;
  return e;
}

async function sha256Hex(value: string): Promise<string> {
  const data = new TextEncoder().encode(value);
  const hash = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function randomOtp(): string {
  const n = crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000;
  return n.toString().padStart(6, "0");
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function sendViaResend(to: string, subject: string, text: string, html: string) {
  const resendKey = (Deno.env.get("RESEND_API_KEY") || "").trim();
  const from = (Deno.env.get("EMAIL_FROM") || "Sella <onboarding@resend.dev>").trim();

  if (!resendKey) {
    return {
      ok: false as const,
      status: 503,
      code: "EMAIL_PROVIDER_UNAVAILABLE",
      error: "Email delivery service is not configured. Please contact support or try again shortly.",
    };
  }

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${resendKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ from, to: [to], subject, text, html }),
  });

  if (!res.ok) {
    const errBody = await res.text().catch(() => "");
    console.error("resend send failed", res.status, errBody.slice(0, 300));
    return {
      ok: false as const,
      status: 502,
      code: "EMAIL_DELIVERY_FAILED",
      error: "Could not deliver the verification email right now. Check the email address or retry in a moment.",
    };
  }

  return { ok: true as const, provider: "resend" as const };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const body = await req.json().catch(() => ({}));
    const email = normalizeEmail(String(body.email || ""));
    // Shown in the email; keep it short and plain so the code email cannot
    // carry someone else's message or link.
    const rawShop = String(body.business_name || "").replace(/[^\p{L}\p{N} .,'&-]/gu, "").trim().slice(0, 60);
    const shopName = rawShop && !/(https?|www)/i.test(rawShop) ? rawShop : "your shop";
    const purpose = String(body.purpose || "signup").trim().toLowerCase();
    if (!email) return json({ error: "Valid email required", code: "INVALID_EMAIL" }, 400);

    const sb = adminClient();
    const nowMs = Date.now();
    const since = new Date(nowMs - 15 * 60 * 1000).toISOString();

    // Enforce 60s resend cooldown and 5-per-15-minute quota on actually delivered codes
    const { data: recentRows, count } = await sb
      .from("otp_verifications")
      .select("id, created_at", { count: "exact" })
      .eq("email_normalized", email)
      .eq("channel", "email")
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(1);

    const latest = recentRows?.[0];
    if (latest?.created_at) {
      const elapsedSec = Math.floor((nowMs - new Date(latest.created_at).getTime()) / 1000);
      if (elapsedSec >= 0 && elapsedSec < 60) {
        const retryAfter = 60 - elapsedSec;
        return json(
          {
            error: `Please wait ${retryAfter}s before requesting a new verification code.`,
            code: "OTP_COOLDOWN",
            retry_after_seconds: retryAfter,
          },
          429
        );
      }
    }

    if ((count ?? 0) >= 5) {
      return json(
        {
          error: "Too many verification codes requested. Wait 15 minutes and try again.",
          code: "OTP_RATE_LIMITED",
          retry_after_seconds: 900,
        },
        429
      );
    }

    // PIN reset codes go only to an email that belongs to a shop account. The
    // reply is the same either way, so it cannot be used to find accounts, and
    // no email is spent on addresses that have no account.
    if (purpose === "reset_pin") {
      const { data: owners } = await sb
        .from("profiles")
        .select("user_id")
        .eq("email_normalized", email)
        .limit(1);
      if (!owners?.length) {
        return json({ success: true, expiresIn: 900, cooldownSeconds: 60 });
      }
    }

    const code = randomOtp();
    const otpHash = await sha256Hex(code);
    const expiresAt = new Date(nowMs + 15 * 60 * 1000).toISOString();

    const { data: inserted, error: insertErr } = await sb
      .from("otp_verifications")
      .insert({
        phone_normalized: email, // keeps NOT NULL column satisfied for email channel
        email_normalized: email,
        channel: "email",
        otp_hash: otpHash,
        attempts: 0,
        is_verified: false,
        expires_at: expiresAt,
      })
      .select("id")
      .single();
    if (insertErr) throw insertErr;

    const actionText =
      purpose === "reset_pin"
        ? "PIN reset"
        : purpose === "verify_email"
        ? "email verification"
        : "shop account confirmation";
    const subject = `Sella ${actionText} code: ${code}`;
    const text = `Your Sella ${actionText} code is ${code}.\n\nShop: ${shopName}\nValid for 15 minutes.\n\nIf you did not request this, ignore this email.`;
    const html = `<p>Your <strong>Sella</strong> ${escapeHtml(actionText)} code is:</p><p style="font-size:28px;letter-spacing:6px"><strong>${code}</strong></p><p>Shop: ${escapeHtml(shopName)}</p><p>Valid for 15 minutes.</p>`;

    const sendRes = await sendViaResend(email, subject, text, html);
    if (!sendRes.ok) {
      // Remove undelivered OTP row so provider outages do not burn user's quota
      if (inserted?.id) {
        await sb.from("otp_verifications").delete().eq("id", inserted.id);
      }
      return json({ error: sendRes.error, code: sendRes.code }, sendRes.status);
    }

    return json({
      success: true,
      expiresIn: 900,
      cooldownSeconds: 60,
      provider: sendRes.provider,
      message: "Confirmation code sent to email",
    });
  } catch (e) {
    console.error("send-email-otp error", e);
    return json({ error: "Could not send the email code. Please try again." }, 500);
  }
});
