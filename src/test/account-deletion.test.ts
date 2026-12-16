import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  isStaffIdentity,
  ownerPinAttempt,
  ownerPinBucket,
  type OwnerPinDeps,
} from "../../supabase/functions/_shared/ownerPinGate";
import {
  isNothingToDelete,
  listAllPaths,
  removeInBatches,
  runDeletionSteps,
  USER_SCOPED_TABLES,
} from "../../supabase/functions/_shared/accountDeletion";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

/** In-memory stand-in for check_auth_rate_limit + sella_check_pin. */
function fakeServer(correctPin: string) {
  const attempts = new Map<string, number>();
  const locked = new Set<string>();
  const deps = (pin: string): OwnerPinDeps => ({
    rateLimit: async (bucket) => {
      if (locked.has(bucket)) return { allowed: false, retryAfterSeconds: 900 };
      const n = (attempts.get(bucket) || 0) + 1;
      attempts.set(bucket, n);
      if (n > 8) {
        locked.add(bucket);
        return { allowed: false, retryAfterSeconds: 900 };
      }
      return { allowed: true };
    },
    checkPin: async () => (pin === correctPin ? "ok" : "wrong"),
    clearRate: async (bucket) => void attempts.delete(bucket),
  });
  return { deps, attempts, locked };
}

describe("owner PIN gate (delete account, change PIN)", () => {
  it("accepts the right PIN and clears the counter", async () => {
    const s = fakeServer("2468");
    await ownerPinAttempt("u1", s.deps("1111"));
    expect(s.attempts.get(ownerPinBucket("u1"))).toBe(1);
    expect(await ownerPinAttempt("u1", s.deps("2468"))).toEqual({ ok: true });
    expect(s.attempts.has(ownerPinBucket("u1"))).toBe(false);
  });

  it("locks after 8 wrong PINs; the right PIN is refused while locked", async () => {
    const s = fakeServer("2468");
    for (let i = 0; i < 8; i++) {
      expect(await ownerPinAttempt("u1", s.deps("0000"))).toMatchObject({ ok: false, status: 401 });
    }
    expect(await ownerPinAttempt("u1", s.deps("0000"))).toMatchObject({ ok: false, status: 429 });
    expect(await ownerPinAttempt("u1", s.deps("2468"))).toMatchObject({ ok: false, status: 429 });
    // another owner is unaffected
    expect(await ownerPinAttempt("u2", s.deps("2468"))).toEqual({ ok: true });
  });

  it("fails closed when the limiter or the PIN check is unavailable", async () => {
    const checkPin = vi.fn(async () => "ok" as const);
    const down: OwnerPinDeps = {
      rateLimit: async () => {
        throw new Error("rpc down");
      },
      checkPin,
      clearRate: async () => {},
    };
    expect(await ownerPinAttempt("u1", down)).toMatchObject({ ok: false, status: 503 });
    expect(checkPin).not.toHaveBeenCalled();

    const pinDown: OwnerPinDeps = {
      rateLimit: async () => ({ allowed: true }),
      checkPin: async () => {
        throw new Error("pin_check_unavailable");
      },
      clearRate: async () => {},
    };
    expect(await ownerPinAttempt("u1", pinDown)).toMatchObject({ ok: false, status: 503 });
  });

  it("refuses an account with no PIN set", async () => {
    const deps: OwnerPinDeps = {
      rateLimit: async () => ({ allowed: true }),
      checkPin: async () => "unset",
      clearRate: async () => {},
    };
    expect(await ownerPinAttempt("u1", deps)).toMatchObject({ ok: false, status: 409 });
  });

  it("treats cashier logins as staff, like sella_is_shop_owner()", () => {
    expect(isStaffIdentity({ role: "cashier" }, false)).toBe(true);
    expect(isStaffIdentity({}, true)).toBe(true);
    expect(isStaffIdentity({ provider: "email" }, false)).toBe(false);
    expect(isStaffIdentity(null, false)).toBe(false);
  });
});

describe("account deletion steps", () => {
  it("stops at the first failure so the login is never removed with data left behind", async () => {
    const ran: string[] = [];
    const result = await runDeletionSteps([
      { label: "sales", run: async () => void ran.push("sales") },
      { label: "debts", run: async () => ({ error: { code: "57014", message: "statement timeout" } }) },
      { label: "clients", run: async () => void ran.push("clients") },
    ]);
    expect(result).toEqual({ ok: false, failed: "debts" });
    expect(ran).toEqual(["sales"]);
  });

  it("counts a thrown error as a failure", async () => {
    const result = await runDeletionSteps([
      {
        label: "receipts storage",
        run: async () => {
          throw new Error("network");
        },
      },
    ]);
    expect(result).toEqual({ ok: false, failed: "receipts storage" });
  });

  it("skips what is already gone (missing table or bucket, login removed by an earlier attempt)", async () => {
    expect(isNothingToDelete({ code: "42P01", message: 'relation "public.sale_refunds" does not exist' })).toBe(true);
    expect(isNothingToDelete({ code: "PGRST205", message: "Could not find the table" })).toBe(true);
    expect(isNothingToDelete({ message: "Bucket not found" })).toBe(true);
    expect(isNothingToDelete({ code: "user_not_found", message: "User not found", status: 404 })).toBe(true);
    expect(isNothingToDelete({ code: "23503", message: "violates foreign key constraint" })).toBe(false);
    const result = await runDeletionSteps([
      { label: "sale_refunds", run: async () => ({ error: { code: "42P01" } }) },
      { label: "staff login", run: async () => ({ error: { code: "user_not_found" } }) },
    ]);
    expect(result).toEqual({ ok: true });
  });

  it("lists every receipt file, not just the first page", async () => {
    const files = Array.from({ length: 230 }, (_, i) => ({ name: `r${i}.jpg` }));
    const calls: number[] = [];
    const paths = await listAllPaths("owner-1", async (offset, limit) => {
      calls.push(offset);
      return { data: files.slice(offset, offset + limit) };
    });
    expect(paths).toHaveLength(230);
    expect(paths[229]).toBe("owner-1/r229.jpg");
    expect(calls).toEqual([0, 100, 200]);
  });

  it("removes files in batches and reports a failed batch", async () => {
    const paths = Array.from({ length: 1200 }, (_, i) => `u/${i}`);
    const sizes: number[] = [];
    expect(await removeInBatches(paths, async (b) => (sizes.push(b.length), {}))).toEqual({});
    expect(sizes).toEqual([500, 500, 200]);
    const failed = await removeInBatches(paths, async () => ({ error: { message: "denied" } }));
    expect(failed.error?.message).toBe("denied");
  });

  it("deletes child rows before the rows they point to", () => {
    const order: string[] = [...USER_SCOPED_TABLES];
    const before = (a: string, b: string) => expect(order.indexOf(a)).toBeLessThan(order.indexOf(b));
    before("debt_items", "debts");
    before("payments", "clients"); // payments.client_id is ON DELETE RESTRICT
    before("debts", "clients"); // debts.client_id is ON DELETE RESTRICT
    before("sale_refunds", "sales");
    before("billing_notifications", "subscription_payments"); // billing_notifications.payment_id
    expect(order).not.toContain("profiles"); // deleted last, so a failed attempt can sign in again
  });
});

describe("delete-account function source", () => {
  const src = read("supabase/functions/delete-account/index.ts");

  it("checks the PIN and refuses staff before deleting anything", () => {
    const pinAt = src.indexOf("ownerPinAttempt(");
    const staffAt = src.indexOf("isStaffIdentity(");
    const firstDelete = src.indexOf(".delete()");
    expect(pinAt).toBeGreaterThan(0);
    expect(staffAt).toBeGreaterThan(0);
    expect(pinAt).toBeLessThan(firstDelete);
    expect(staffAt).toBeLessThan(firstDelete);
  });

  it("removes the login only after every step succeeded, and clears blocking workspace rows", () => {
    const stepsAt = src.indexOf("runDeletionSteps(steps)");
    const ownerDelete = src.indexOf("sb.auth.admin.deleteUser(userId)");
    expect(stepsAt).toBeGreaterThan(0);
    expect(ownerDelete).toBeGreaterThan(stepsAt);
    expect(src).toContain('from("workspaces").delete().eq("owner_id"');
    expect(src).not.toMatch(/e instanceof Error \? e\.message/); // no internal errors to the client
  });

  it("change-PIN uses the same lockout", () => {
    const upd = read("supabase/functions/update-pin/index.ts");
    expect(upd).toContain("ownerPinAttempt(userId, ownerPinDeps(sb, userId, oldPin))");
    expect(upd).not.toMatch(/sellaCheckPin\(/);
  });
});
