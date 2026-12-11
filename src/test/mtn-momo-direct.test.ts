import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Edge code reads secrets through Deno.env; give it a stand-in.
const secrets: Record<string, string> = {};
vi.stubGlobal("Deno", { env: { get: (k: string) => secrets[k] } });

const {
  mtnConfig,
  mtnConfigured,
  mtnIsLive,
  mtnMsisdn,
  sandboxMayActivate,
  settleMtnPayment,
} = await import("../../supabase/functions/_shared/mtnMomo");

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

const LIVE = {
  MTN_MOMO_SUBSCRIPTION_KEY: "sub",
  MTN_MOMO_API_USER: "user",
  MTN_MOMO_API_KEY: "key",
  MTN_MOMO_TARGET_ENV: "mtnrwanda",
  MTN_MOMO_BASE: "https://proxy.momoapi.mtn.com",
};

/** Records every write so a test can prove nothing was marked paid. */
function fakeDb(payment: Record<string, unknown>) {
  const writes: Array<{ table: string; values: unknown }> = [];
  const from = (table: string) => {
    const chain: Record<string, unknown> = {};
    const self = () => chain;
    let pendingUpdate: unknown = null;
    // .neq() is only used to look for another payment with the same MTN ref.
    let otherPayment = false;
    Object.assign(chain, {
      select: self,
      eq: self,
      neq: () => {
        otherPayment = true;
        return chain;
      },
      maybeSingle: async () => ({
        data: table === "subscription_payments" && !otherPayment ? { ...payment } : null,
        error: null,
      }),
      update: (values: unknown) => {
        pendingUpdate = values;
        writes.push({ table, values });
        if (table === "subscription_payments" && (values as { status?: string }).status) {
          payment.status = (values as { status: string }).status;
        }
        return Object.assign(chain, {
          select: async () => ({ data: pendingUpdate ? [{ id: payment.id }] : [], error: null }),
          then: (r: (v: unknown) => void) => r({ error: null }),
        });
      },
      upsert: async (values: unknown) => {
        writes.push({ table, values });
        return { error: null };
      },
      insert: async (values: unknown) => {
        writes.push({ table, values });
        return { error: null };
      },
    });
    return chain;
  };
  return { sb: { from }, writes };
}

const pending = () => ({
  id: "pay-1",
  user_id: "owner-1",
  amount: 27000,
  plan_tier: "monthly",
  product_plan: "normal",
  reference_id: "sella_owner_1",
  external_transaction_id: "x-ref-1",
  status: "pending",
});

function mtnAnswers(status: Record<string, unknown>) {
  return vi.fn(async (url: string) => {
    if (String(url).includes("/collection/token/")) {
      return new Response(JSON.stringify({ access_token: "t", expires_in: 3600 }), { status: 200 });
    }
    return new Response(JSON.stringify(status), { status: 200 });
  });
}

beforeEach(() => {
  for (const k of Object.keys(secrets)) delete secrets[k];
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.stubGlobal("Deno", { env: { get: (k: string) => secrets[k] } });
});

describe("MTN MoMo config", () => {
  it("is live only on MTN production, in RWF", () => {
    Object.assign(secrets, LIVE);
    const cfg = mtnConfig();
    expect(mtnConfigured(cfg)).toBe(true);
    expect(mtnIsLive(cfg)).toBe(true);
    expect(cfg.currency).toBe("RWF");
  });

  it("treats the sandbox as not live and keeps its EUR currency", () => {
    Object.assign(secrets, { MOMO_SUBSCRIPTION_KEY: "s", MOMO_API_USER: "u", MOMO_API_KEY: "k", MOMO_TARGET_ENV: "sandbox" });
    const cfg = mtnConfig();
    expect(mtnConfigured(cfg)).toBe(true);
    expect(mtnIsLive(cfg)).toBe(false);
    expect(cfg.currency).toBe("EUR");
  });

  it("is not configured without an API user and key", () => {
    secrets.MTN_MOMO_SUBSCRIPTION_KEY = "sub";
    expect(mtnConfigured(mtnConfig())).toBe(false);
  });

  it("sends MTN Rwanda numbers as 2507…, refuses Airtel", () => {
    expect(mtnMsisdn("0788 123 456")).toBe("250788123456");
    expect(mtnMsisdn("+250 79 1234567")).toBe("250791234567");
    expect(mtnMsisdn("0731234567")).toBeNull();
  });

  it("lets a sandbox success unlock a plan only on a test project", () => {
    expect(sandboxMayActivate((k) => ({ ENABLE_TEST_PAYMENTS: "true" })[k])).toBe(true);
    expect(sandboxMayActivate((k) => ({ ENABLE_TEST_PAYMENTS: "true", APP_ENV: "production" })[k])).toBe(false);
    expect(sandboxMayActivate((k) => ({ ENABLE_TEST_PAYMENTS: "true", PAYMENT_MODE: "live" })[k])).toBe(false);
    expect(sandboxMayActivate(() => undefined)).toBe(false);
  });
});

describe("settling a direct MTN payment", () => {
  it("unlocks the plan when MTN says SUCCESSFUL for the exact amount", async () => {
    Object.assign(secrets, LIVE);
    vi.stubGlobal("fetch", mtnAnswers({ status: "SUCCESSFUL", amount: "27000", currency: "RWF", externalId: "sella_owner_1", financialTransactionId: "123" }));
    const { sb, writes } = fakeDb(pending());
    const out = await settleMtnPayment(sb, pending());
    expect(out.state).toBe("completed");
    expect(writes.some((w) => w.table === "user_subscriptions")).toBe(true);
  });

  it("never unlocks on a wrong amount", async () => {
    Object.assign(secrets, LIVE);
    vi.stubGlobal("fetch", mtnAnswers({ status: "SUCCESSFUL", amount: "100", currency: "RWF", externalId: "sella_owner_1" }));
    const { sb, writes } = fakeDb(pending());
    const out = await settleMtnPayment(sb, pending());
    expect(out.state).toBe("pending");
    expect(writes).toEqual([]);
  });

  it("never unlocks on someone else's reference", async () => {
    Object.assign(secrets, LIVE);
    vi.stubGlobal("fetch", mtnAnswers({ status: "SUCCESSFUL", amount: "27000", currency: "RWF", externalId: "other" }));
    const { sb, writes } = fakeDb(pending());
    expect((await settleMtnPayment(sb, pending())).state).toBe("pending");
    expect(writes).toEqual([]);
  });

  it("never unlocks from the sandbox on a live project", async () => {
    Object.assign(secrets, { MTN_MOMO_SUBSCRIPTION_KEY: "s", MTN_MOMO_API_USER: "u", MTN_MOMO_API_KEY: "k", MTN_MOMO_TARGET_ENV: "sandbox", MTN_MOMO_CURRENCY: "EUR", APP_ENV: "production", ENABLE_TEST_PAYMENTS: "true" });
    vi.stubGlobal("fetch", mtnAnswers({ status: "SUCCESSFUL", amount: "27000", currency: "EUR", externalId: "sella_owner_1" }));
    const { sb, writes } = fakeDb(pending());
    expect((await settleMtnPayment(sb, pending())).state).toBe("pending");
    expect(writes).toEqual([]);
  });

  it("marks the payment rejected when MTN says FAILED", async () => {
    Object.assign(secrets, LIVE);
    vi.stubGlobal("fetch", mtnAnswers({ status: "FAILED", reason: "APPROVAL_REJECTED" }));
    const { sb, writes } = fakeDb(pending());
    const out = await settleMtnPayment(sb, pending());
    expect(out).toEqual({ state: "failed", reason: "APPROVAL_REJECTED" });
    expect(writes[0]).toMatchObject({ table: "subscription_payments", values: { status: "rejected" } });
  });

  it("waits while MTN says PENDING", async () => {
    Object.assign(secrets, LIVE);
    vi.stubGlobal("fetch", mtnAnswers({ status: "PENDING" }));
    const { sb, writes } = fakeDb(pending());
    expect((await settleMtnPayment(sb, pending())).state).toBe("pending");
    expect(writes).toEqual([]);
  });
});

describe("wiring", () => {
  it("routes MTN numbers to MTN directly and records them as mtn_momo", () => {
    const providers = read("supabase/functions/_shared/paymentProviders.ts");
    expect(providers).toContain('case "mtn_momo":\n      return collectMtn(input);');
    expect(read("supabase/functions/paypack-cashin/index.ts")).toContain('collector === "mtn_momo"');
  });

  it("re-checks with MTN from the poll and the callback, and the database accepts mtn_momo", () => {
    expect(read("supabase/functions/payment-status/index.ts")).toContain("settleMtnPayment");
    expect(read("supabase/functions/mtn-momo-callback/index.ts")).toContain("settleMtnPayment");
    expect(read("supabase/migrations/20261211100000_mtn_momo_direct.sql")).toContain("'mtn_momo'");
    expect(read("supabase/config.toml")).toMatch(/\[functions\.mtn-momo-callback\]\nverify_jwt = false/);
  });
});
