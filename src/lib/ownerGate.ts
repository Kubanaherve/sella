import { getSessionProfile, verifyProfilePin } from "@/db/localApi";
import { getSupabase, hasSupabaseConfig, isCloudMode } from "@/integrations/supabase/client";
import { PinLockedError } from "@/lib/pinLockout";
import { notify } from "@/lib/notify";

const LOCKED_MESSAGE = "Wagerageje PIN inshuro nyinshi. Ongera ugerageze nyuma y'iminota 15.";

const PIN_ERROR = "PIN y'umuyobozi sibyo";

/**
 * Confirm the shop owner before leaving Cashier Mode or deleting records.
 * Local shops check the Dexie PIN. Cloud shops check the same PIN used at login.
 */
export async function verifyOwnerPin(pin: string): Promise<boolean> {
  const code = pin.trim();
  if (!/^\d{4}$/.test(code)) return false;

  const localProfile = await getSessionProfile();
  if (localProfile?.pin_hash) {
    try {
      return await verifyProfilePin(localProfile.id, code);
    } catch (err) {
      if (err instanceof PinLockedError) {
        notify.error(err.message);
        return false;
      }
      throw err;
    }
  }

  if (!isCloudMode() || !hasSupabaseConfig()) return false;
  const sb = getSupabase();
  const { data: userData, error: userError } = await sb.auth.getUser();
  if (userError || !userData.user) return false;
  const { data: profile, error } = await sb
    .from("profiles")
    .select("phone_normalized, phone")
    .eq("user_id", userData.user.id)
    .maybeSingle();
  if (error || !profile) return false;
  const { data, error: pinError } = await sb.rpc("verify_owner_pin", {
    p_pin: code,
  });
  if (pinError) return false;
  // The server counts wrong PINs too (8 per 15 minutes) and answers "locked".
  if (data === "locked") notify.error(LOCKED_MESSAGE);
  return data === "ok";
}

export async function requireOwnerPin(pin: string): Promise<void> {
  if (!(await verifyOwnerPin(pin))) {
    throw new Error(PIN_ERROR);
  }
}
