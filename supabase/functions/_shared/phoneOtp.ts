/**
 * Phone ownership by WhatsApp code: shared by send/verify-whatsapp-otp,
 * register-shop and reset-pin.
 */
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { phoneDigitsOnly } from "./phone.ts";

/** Codes stay usable for registration / PIN reset this long after verification. */
export const VERIFIED_CODE_WINDOW_MS = 60 * 60 * 1000;

/**
 * Domain for owners who signed up with a WhatsApp code and no email.
 * Supabase Auth needs an email for the password sign-in pin-login uses; we
 * never send mail here.
 */
export const PHONE_OWNER_EMAIL_DOMAIN = "phone.sella.app";

export function placeholderOwnerEmail(phoneE164: string): string {
  return `owner.${phoneDigitsOnly(phoneE164)}@${PHONE_OWNER_EMAIL_DOMAIN}`;
}

export function isPlaceholderEmail(email: string | null | undefined): boolean {
  const e = String(email || "").toLowerCase();
  return e.endsWith(`@${PHONE_OWNER_EMAIL_DOMAIN}`) || e.endsWith("@staff.sella.app");
}

export async function sha256Hex(value: string): Promise<string> {
  const data = new TextEncoder().encode(value);
  const hash = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** Latest WhatsApp code for this phone that was verified in the last hour, or null. */
export async function findVerifiedWhatsAppCode(
  sb: SupabaseClient,
  phoneE164: string
): Promise<string | null> {
  const { data } = await sb
    .from("otp_verifications")
    .select("id")
    .eq("phone_normalized", phoneE164)
    .eq("channel", "whatsapp")
    .eq("is_verified", true)
    .gte("created_at", new Date(Date.now() - VERIFIED_CODE_WINDOW_MS).toISOString())
    .order("created_at", { ascending: false })
    .limit(1);
  return (data?.[0]?.id as string | undefined) ?? null;
}

/** Spend a verified code so it cannot be replayed. */
export async function consumeCode(sb: SupabaseClient, id: string): Promise<void> {
  await sb.from("otp_verifications").update({ is_verified: false, attempts: 99 }).eq("id", id);
}
