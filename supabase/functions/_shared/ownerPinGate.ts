/**
 * Owner PIN check for sensitive server actions (change PIN, delete account).
 *
 * Same rule as `verify_owner_pin` in the database: the bucket
 * `owner-pin:<uid>` allows 8 attempts per 15 minutes, then locks for 15
 * minutes. If the limiter is unavailable the action is refused (fail closed).
 *
 * No Deno or network imports here, so the logic is unit-tested in vitest;
 * the caller passes in the database calls.
 */

export type RateResult = { allowed: boolean; retryAfterSeconds?: number };
export type PinResult = "ok" | "wrong" | "unset";

export type GateOk = { ok: true };
export type GateFailure = { ok: false; status: number; error: string; retryAfterSeconds?: number };

export interface OwnerPinDeps {
  /** check_auth_rate_limit for the bucket; throw if it fails. */
  rateLimit(bucket: string): Promise<RateResult>;
  /** sella_check_pin; throw if it fails. */
  checkPin(): Promise<PinResult>;
  /** Clear the bucket after a correct PIN. */
  clearRate(bucket: string): Promise<void>;
}

export const OWNER_PIN_MAX_ATTEMPTS = 8;
export const OWNER_PIN_WINDOW_SECONDS = 900;
export const OWNER_PIN_LOCK_SECONDS = 900;

export const ownerPinBucket = (userId: string) => `owner-pin:${userId}`;

export async function ownerPinAttempt(userId: string, deps: OwnerPinDeps): Promise<GateOk | GateFailure> {
  const bucket = ownerPinBucket(userId);

  let rate: RateResult;
  try {
    rate = await deps.rateLimit(bucket);
  } catch {
    return { ok: false, status: 503, error: "PIN check temporarily unavailable. Try again shortly." };
  }
  if (!rate || rate.allowed !== true) {
    return {
      ok: false,
      status: 429,
      error: "Too many PIN attempts. Try again later.",
      retryAfterSeconds: rate?.retryAfterSeconds || OWNER_PIN_LOCK_SECONDS,
    };
  }

  let result: PinResult;
  try {
    result = await deps.checkPin();
  } catch {
    return { ok: false, status: 503, error: "PIN check temporarily unavailable. Try again shortly." };
  }

  if (result === "ok") {
    try {
      await deps.clearRate(bucket);
    } catch {
      /* the counter expires on its own */
    }
    return { ok: true };
  }
  if (result === "unset") {
    return { ok: false, status: 409, error: "No PIN is set for this account. Reset your PIN first." };
  }
  return { ok: false, status: 401, error: "Current PIN is incorrect" };
}

/** Staff (cashier) logins are not shop owners: same test as `sella_is_shop_owner()`. */
export function isStaffIdentity(appMetadata: unknown, hasStaffRow: boolean): boolean {
  const role =
    appMetadata && typeof appMetadata === "object" ? (appMetadata as Record<string, unknown>).role : undefined;
  return role === "cashier" || hasStaffRow;
}
