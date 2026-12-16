/**
 * Agreement to the Terms of Use and Privacy Policy.
 *
 * Raise TERMS_VERSION when either document changes in a way people must agree
 * to again: everyone then sees the agreement card once more.
 * Kept on the device per account; for cloud accounts it is also saved on the
 * account itself, so a new phone does not ask again.
 */
import { getSupabase, isCloudMode } from "@/integrations/supabase/client";

export const TERMS_VERSION = "2026-12-16";

const KEY = "sella_terms_accepted_v1";
const PENDING_KEY = "sella_terms_pending_v1";

type Store = Record<string, { version: string; at: string }>;

function read(): Store {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "{}") as Store;
  } catch {
    return {};
  }
}

export function hasAcceptedLocally(accountId: string): boolean {
  return read()[accountId]?.version === TERMS_VERSION;
}

export function recordAcceptance(accountId: string) {
  const at = new Date().toISOString();
  try {
    const all = read();
    all[accountId] = { version: TERMS_VERSION, at };
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* storage blocked: the card asks again next time */
  }
  if (isCloudMode()) {
    void getSupabase()
      .auth.updateUser({ data: { terms_version: TERMS_VERSION, terms_accepted_at: at } })
      .catch(() => undefined);
  }
}

/** Ticked on the sign-up form, before the account exists. */
export function markAcceptedAtSignup() {
  try {
    sessionStorage.setItem(PENDING_KEY, TERMS_VERSION);
  } catch {
    /* ignore */
  }
}

/** Turn a sign-up tick into this account's acceptance. True if there was one. */
export function claimSignupAcceptance(accountId: string): boolean {
  try {
    if (sessionStorage.getItem(PENDING_KEY) !== TERMS_VERSION) return false;
    sessionStorage.removeItem(PENDING_KEY);
  } catch {
    return false;
  }
  recordAcceptance(accountId);
  return true;
}

/** Cloud accounts: did this account agree on another device? */
export async function hasAcceptedOnAccount(): Promise<boolean> {
  if (!isCloudMode()) return false;
  try {
    const { data } = await getSupabase().auth.getSession();
    const meta = data.session?.user?.user_metadata as { terms_version?: unknown } | undefined;
    return meta?.terms_version === TERMS_VERSION;
  } catch {
    return false;
  }
}
