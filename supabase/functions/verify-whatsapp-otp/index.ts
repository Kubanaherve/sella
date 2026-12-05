/**
 * Check a WhatsApp code for a phone. On success the code is marked verified;
 * register-shop or reset-pin then spend it within the next hour.
 */
import { corsHeaders, json } from "../_shared/cors.ts";
import { isReviewerPhone, normalizePhoneE164, REVIEWER_OTP } from "../_shared/phone.ts";
import { sha256Hex } from "../_shared/phoneOtp.ts";
import { adminClient } from "../_shared/supabaseAdmin.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const body = await req.json();
    const phone = normalizePhoneE164(String(body.phone || ""));
    const otpCode = String(body.otp_code || body.otp || "").trim();
    if (!phone) return json({ error: "Invalid Rwanda phone number" }, 400);
    if (!/^\d{6}$/.test(otpCode)) return json({ error: "Code must be 6 digits" }, 400);

    const sb = adminClient();
    const { data: rows, error } = await sb
      .from("otp_verifications")
      .select("*")
      .eq("phone_normalized", phone)
      .eq("channel", "whatsapp")
      .eq("is_verified", false)
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false })
      .limit(1);
    if (error) throw error;
    const row = rows?.[0];
    if (!row) return json({ error: "No valid code. Request a new one." }, 400);
    if (row.attempts >= 5) return json({ error: "Too many attempts. Request a new code." }, 400);

    const ok =
      (isReviewerPhone(phone) && otpCode === REVIEWER_OTP) || (await sha256Hex(otpCode)) === row.otp_hash;
    if (!ok) {
      await sb
        .from("otp_verifications")
        .update({ attempts: (row.attempts || 0) + 1 })
        .eq("id", row.id);
      return json({ error: "Incorrect code" }, 401);
    }

    await sb
      .from("otp_verifications")
      .update({ is_verified: true, attempts: (row.attempts || 0) + 1 })
      .eq("id", row.id);

    return json({ success: true, phone, phone_verified: true });
  } catch (e) {
    console.error(e);
    return json({ error: e instanceof Error ? e.message : "Verify failed" }, 500);
  }
});
