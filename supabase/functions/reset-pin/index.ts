/**
 * Forgot-PIN reset: a WhatsApp code for the phone, or an email code for the
 * shop's email, must already be verified in otp_verifications,
 * then store a new 4-digit PIN server-side (pin_credentials).
 */
import { corsHeaders, json } from "../_shared/cors.ts";
import { sellaIssueLoginPassword, sellaSetPin } from "../_shared/pinAuth.ts";
import { normalizePhoneE164 } from "../_shared/phone.ts";
import { adminClient } from "../_shared/supabaseAdmin.ts";
import { consumeCode, findVerifiedWhatsAppCode } from "../_shared/phoneOtp.ts";

function normalizeEmail(email: string): string | null {
  const e = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return null;
  return e;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const body = await req.json();
    const rawEmail = String(body.email || "").trim();
    const email = rawEmail ? normalizeEmail(rawEmail) : null;
    const phone = normalizePhoneE164(String(body.phone || ""));
    const newPin = String(body.new_pin || body.pin || "").trim();

    if (rawEmail && !email) return json({ error: "Valid email required" }, 400);
    if (!phone) return json({ error: "Valid Rwanda phone required" }, 400);
    if (!/^\d{4}$/.test(newPin)) return json({ error: "PIN must be exactly 4 digits" }, 400);

    const sb = adminClient();

    const bucket = `reset-pin:${phone}`;
    const { data: rateRows, error: rateErr } = await sb.rpc("check_auth_rate_limit", {
      p_bucket: bucket,
      p_max_attempts: 5,
      p_window_seconds: 900,
      p_lock_seconds: 900,
    });
    if (rateErr) {
      console.error("rate limit rpc", rateErr);
      return json({ error: "Reset temporarily unavailable. Try again shortly." }, 503);
    }
    const rate = Array.isArray(rateRows) ? rateRows[0] : rateRows;
    if (rate && rate.allowed === false) {
      return json(
        {
          error: "Too many reset attempts. Try again later.",
          retry_after_seconds: rate.retry_after_seconds || 900,
        },
        429
      );
    }

    // Proof of ownership: WhatsApp code for this phone, else email code for the shop email.
    let codeId = await findVerifiedWhatsAppCode(sb, phone);
    const viaWhatsApp = Boolean(codeId);
    if (!codeId && email) {
      const { data: emailRows } = await sb
        .from("otp_verifications")
        .select("id")
        .eq("email_normalized", email)
        .eq("channel", "email")
        .eq("is_verified", true)
        .gte("created_at", new Date(Date.now() - 60 * 60 * 1000).toISOString())
        .order("created_at", { ascending: false })
        .limit(1);
      codeId = (emailRows?.[0]?.id as string | undefined) ?? null;
    }
    if (!codeId) {
      return json(
        {
          error: email
            ? "Confirm your email first with the 6-digit code we sent"
            : "Confirm your phone first with the 6-digit WhatsApp code we sent",
          need_email_otp: Boolean(email),
          need_phone_otp: !email,
        },
        400
      );
    }

    const { data: profile, error: profErr } = await sb
      .from("profiles")
      .select("user_id, email, phone_normalized, email_normalized")
      .eq("phone_normalized", phone)
      .maybeSingle();
    if (profErr) throw profErr;
    if (!profile?.user_id || !profile.email) {
      return json({ error: "No account for this phone." }, 404);
    }
    if (!viaWhatsApp && String(profile.email_normalized || profile.email).toLowerCase() !== email) {
      return json({ error: "Email does not match this phone's shop account." }, 403);
    }

    await sellaSetPin(sb, profile.user_id, newPin);
    await sellaIssueLoginPassword(sb, profile.user_id);

    // Invalidate the OTP so it cannot be reused
    await consumeCode(sb, codeId);

    // Clear reset rate-limit and any login lockout so user can log in immediately
    await sb
      .from("auth_rate_limits")
      .delete()
      .in("bucket_key", [bucket, `pin:${phone}`]);

    return json({ success: true, phone });
  } catch (e) {
    console.error(e);
    return json({ error: e instanceof Error ? e.message : "Reset failed" }, 500);
  }
});
