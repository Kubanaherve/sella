import { beforeEach, describe, expect, it } from "vitest";
import { hashPin, needsRehash, verifyPin, PIN_PBKDF2_ITERATIONS } from "@/lib/pin";
import { createPinLockout, PIN_LOCK_MS, PIN_WINDOW_MS, type LockoutStorage } from "@/lib/pinLockout";
import { db } from "@/db/localDb";
import { loginLocal, logoutLocal, signupLocal } from "@/db/localApi";

/** The unsalted SHA-256 format earlier versions stored. */
async function legacyHash(pin: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`jfj-v2:${pin}`));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

function memoryStorage(): LockoutStorage {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
}

describe("PIN hashing (local shops)", () => {
  it("uses salted PBKDF2: same PIN, different hashes, both verify", async () => {
    const a = await hashPin("4826");
    const b = await hashPin("4826");
    expect(a).toMatch(new RegExp(`^pbkdf2-sha256\\$${PIN_PBKDF2_ITERATIONS}\\$[0-9a-f]{32}\\$[0-9a-f]{64}$`));
    expect(a).not.toBe(b);
    expect(await verifyPin("4826", a)).toBe(true);
    expect(await verifyPin("4826", b)).toBe(true);
    expect(await verifyPin("4827", a)).toBe(false);
    expect(needsRehash(a)).toBe(false);
  });

  it("still accepts old unsalted hashes and flags them for upgrade", async () => {
    const old = await legacyHash("1234");
    expect(await verifyPin("1234", old)).toBe(true);
    expect(await verifyPin("1235", old)).toBe(false);
    expect(needsRehash(old)).toBe(true);
  });

  it("rejects empty and malformed hashes", async () => {
    expect(await verifyPin("1234", null)).toBe(false);
    expect(await verifyPin("1234", "")).toBe(false);
    expect(await verifyPin("1234", "pbkdf2-sha256$abc$zz$00")).toBe(false);
    expect(await verifyPin("1234", "pbkdf2-sha256$1000$")).toBe(false);
  });
});

describe("PIN lockout: 8 wrong tries in 15 minutes", () => {
  it("locks on the 8th wrong PIN and unlocks after 15 minutes", () => {
    let t = 1_000_000;
    const lock = createPinLockout(memoryStorage(), () => t);
    for (let i = 1; i <= 7; i++) expect(lock.fail("x").allowed).toBe(true);
    expect(lock.check("x").remaining).toBe(1);
    expect(lock.fail("x").allowed).toBe(false);
    expect(lock.check("x").allowed).toBe(false);
    t += PIN_LOCK_MS - 1;
    expect(lock.check("x").allowed).toBe(false);
    t += 1;
    expect(lock.check("x")).toMatchObject({ allowed: true, remaining: 8 });
  });

  it("only counts wrong PINs inside the 15-minute window", () => {
    let t = 0;
    const lock = createPinLockout(memoryStorage(), () => t);
    for (let i = 0; i < 7; i++) lock.fail("y");
    t += PIN_WINDOW_MS; // the first 7 age out
    expect(lock.fail("y")).toMatchObject({ allowed: true, remaining: 7 });
  });

  it("a correct PIN clears the count, and buckets are separate", () => {
    const lock = createPinLockout(memoryStorage(), () => 0);
    for (let i = 0; i < 6; i++) lock.fail("owner:a");
    lock.reset("owner:a");
    expect(lock.check("owner:a").remaining).toBe(8);
    lock.fail("owner:b");
    expect(lock.check("owner:a").remaining).toBe(8);
  });
});

describe("local login with the lockout", () => {
  beforeEach(async () => {
    await db.close();
    await db.delete();
    await db.open();
    localStorage.clear();
  });

  it("refuses even the right PIN once locked, and upgrades an old hash on login", async () => {
    const res = await signupLocal({
      phone: "0788555111",
      pin: "2468",
      displayName: "Owner",
      businessName: "Lockout Shop",
      email: "lock@example.com",
    });
    if ("error" in res) throw new Error(res.error);
    await logoutLocal();

    // An account created by an older version: unsalted hash.
    await db.profiles.update(res.profile.id, { pin_hash: await legacyHash("2468") });
    const ok = await loginLocal({ phone: "0788555111", pin: "2468" });
    expect("error" in ok).toBe(false);
    expect((await db.profiles.get(res.profile.id))?.pin_hash).toMatch(/^pbkdf2-sha256\$/);
    await logoutLocal();

    for (let i = 0; i < 7; i++) {
      expect(await loginLocal({ phone: "0788555111", pin: "0000" })).toEqual({ error: "Numero cyangwa PIN sibyo" });
    }
    const eighth = await loginLocal({ phone: "0788555111", pin: "0000" });
    expect("error" in eighth && eighth.error).toMatch(/inshuro nyinshi/);
    const right = await loginLocal({ phone: "0788555111", pin: "2468" });
    expect("error" in right && right.error).toMatch(/inshuro nyinshi/);
  }, 30_000);
});
