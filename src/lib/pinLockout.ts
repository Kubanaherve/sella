import { ui } from "@/lib/uiLang";
/**
 * Attempt limit for PINs checked on this device (local shops, offline staff
 * login, leaving Cashier Mode on a local shop): 8 wrong PINs within 15
 * minutes locks that PIN for 15 minutes — the same rule the server applies to
 * cloud logins.
 *
 * Honest limit: this runs on the device. Someone who can wipe the app's
 * storage can reset it, but that also wipes the local shop's data. Cloud
 * logins are limited on the server and cannot be reset this way.
 */
export const PIN_MAX_ATTEMPTS = 8;
export const PIN_WINDOW_MS = 15 * 60 * 1000;
export const PIN_LOCK_MS = 15 * 60 * 1000;

export interface LockoutStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

interface Record {
  fails: number[];
  lockedUntil: number;
}

export interface LockoutState {
  allowed: boolean;
  retryAfterMs: number;
  remaining: number;
}

const memory = new Map<string, string>();
const memoryStorage: LockoutStorage = {
  getItem: (k) => memory.get(k) ?? null,
  setItem: (k, v) => void memory.set(k, v),
  removeItem: (k) => void memory.delete(k),
};

function defaultStorage(): LockoutStorage {
  try {
    if (typeof localStorage !== "undefined") return localStorage;
  } catch {
    /* storage blocked: fall back to memory */
  }
  return memoryStorage;
}

export function createPinLockout(
  storage: LockoutStorage = defaultStorage(),
  now: () => number = () => Date.now(),
  opts: { max?: number; windowMs?: number; lockMs?: number } = {}
) {
  const max = opts.max ?? PIN_MAX_ATTEMPTS;
  const windowMs = opts.windowMs ?? PIN_WINDOW_MS;
  const lockMs = opts.lockMs ?? PIN_LOCK_MS;
  const key = (bucket: string) => `sella:pin-lock:${bucket}`;

  const read = (bucket: string): Record => {
    try {
      const raw = storage.getItem(key(bucket));
      const parsed = raw ? (JSON.parse(raw) as Partial<Record>) : null;
      return {
        fails: Array.isArray(parsed?.fails) ? parsed!.fails.filter((t) => typeof t === "number") : [],
        lockedUntil: typeof parsed?.lockedUntil === "number" ? parsed.lockedUntil : 0,
      };
    } catch {
      return { fails: [], lockedUntil: 0 };
    }
  };
  const write = (bucket: string, rec: Record) => {
    try {
      storage.setItem(key(bucket), JSON.stringify(rec));
    } catch {
      /* quota or blocked storage: the check still applies for this session */
    }
  };

  const check = (bucket: string): LockoutState => {
    const t = now();
    const rec = read(bucket);
    if (rec.lockedUntil > t) return { allowed: false, retryAfterMs: rec.lockedUntil - t, remaining: 0 };
    const recent = rec.fails.filter((f) => t - f < windowMs);
    return { allowed: true, retryAfterMs: 0, remaining: Math.max(0, max - recent.length) };
  };

  const fail = (bucket: string): LockoutState => {
    const t = now();
    const rec = read(bucket);
    const fails = [...rec.fails.filter((f) => t - f < windowMs), t];
    if (fails.length >= max) {
      write(bucket, { fails: [], lockedUntil: t + lockMs });
      return { allowed: false, retryAfterMs: lockMs, remaining: 0 };
    }
    write(bucket, { fails, lockedUntil: 0 });
    return { allowed: true, retryAfterMs: 0, remaining: max - fails.length };
  };

  const reset = (bucket: string) => {
    try {
      storage.removeItem(key(bucket));
    } catch {
      /* ignore */
    }
  };

  return { check, fail, reset };
}

export const pinLockout = createPinLockout();

export class PinLockedError extends Error {
  constructor(public retryAfterMs: number) {
    const minutes = Math.max(1, Math.ceil(retryAfterMs / 60_000));
    super(
      ui(
        `Wagerageje PIN inshuro nyinshi. Ongera ugerageze nyuma y'iminota ${minutes}.`,
        `Too many wrong PINs. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`
      )
    );
    this.name = "PinLockedError";
  }
}

/**
 * Run a PIN check under the lockout: refuses while locked, counts a wrong PIN,
 * clears the counter on success.
 */
export async function guardedPinCheck(bucket: string, check: () => Promise<boolean>): Promise<boolean> {
  const state = pinLockout.check(bucket);
  if (!state.allowed) throw new PinLockedError(state.retryAfterMs);
  const ok = await check();
  if (ok) {
    pinLockout.reset(bucket);
    return true;
  }
  const after = pinLockout.fail(bucket);
  if (!after.allowed) throw new PinLockedError(after.retryAfterMs);
  return false;
}
