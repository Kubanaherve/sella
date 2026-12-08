/**
 * PIN hashing for local (on-device) shops and staff.
 *
 * Format: `pbkdf2-sha256$<iterations>$<salt hex>$<hash hex>` — PBKDF2-HMAC-SHA256
 * with a random 16-byte salt per PIN. Older records hold an unsalted SHA-256
 * hex digest; `verifyPin` still accepts those and `needsRehash` tells the
 * caller to replace them after a successful check.
 *
 * Cloud shops never use this: their PINs are checked on the server
 * (`sella_check_pin`, bcrypt) with a server-side lockout.
 */
const PREFIX = "pbkdf2-sha256";
export const PIN_PBKDF2_ITERATIONS = 210_000;

const toHex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

function fromHex(hex: string): Uint8Array<ArrayBuffer> | null {
  if (!/^(?:[0-9a-f]{2})+$/i.test(hex)) return null;
  const out = new Uint8Array(new ArrayBuffer(hex.length / 2));
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

/** Compare without stopping at the first different character. */
function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function derive(pin: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256);
  return toHex(new Uint8Array(bits));
}

async function legacyHash(pin: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`jfj-v2:${pin}`));
  return toHex(new Uint8Array(digest));
}

export async function hashPin(pin: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(16)));
  const hash = await derive(pin, salt, PIN_PBKDF2_ITERATIONS);
  return `${PREFIX}$${PIN_PBKDF2_ITERATIONS}$${toHex(salt)}$${hash}`;
}

export async function verifyPin(pin: string, pinHash: string | null | undefined): Promise<boolean> {
  if (!pinHash) return false;
  if (pinHash.startsWith(`${PREFIX}$`)) {
    const [, iter, saltHex, hash] = pinHash.split("$");
    const iterations = Number(iter);
    const salt = fromHex(saltHex || "");
    if (!Number.isSafeInteger(iterations) || iterations < 1 || !salt || !hash) return false;
    return sameText(await derive(pin, salt, iterations), hash.toLowerCase());
  }
  return sameText(await legacyHash(pin), pinHash.toLowerCase());
}

/** True for old unsalted hashes (or weaker settings): re-hash after a successful check. */
export function needsRehash(pinHash: string | null | undefined): boolean {
  if (!pinHash || !pinHash.startsWith(`${PREFIX}$`)) return true;
  return Number(pinHash.split("$")[1]) < PIN_PBKDF2_ITERATIONS;
}
