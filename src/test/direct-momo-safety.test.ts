import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// A fake Supabase client that records every write, so a test can prove that
// nothing was marked paid and no plan was unlocked.
const writes: Array<{ table: string; op: string; values: unknown }> = [];
let paymentRow: Record<string, unknown> | null = null;

function query(table: string) {
  const chain: Record<string, unknown> = {};
  const self = () => chain;
  Object.assign(chain, {
    select: self,
    eq: self,
    or: self,
    maybeSingle: async () => ({ data: table === "subscription_payments" ? paymentRow : null, error: null }),
    update: (values: unknown) => {
      writes.push({ table, op: "update", values });
      return chain;
    },
    upsert: (values: unknown) => {
      writes.push({ table, op: "upsert", values });
      return Object.assign(chain, { select: self, single: async () => ({ data: values, error: null }) });
    },
    insert: async (values: unknown) => {
      writes.push({ table, op: "insert", values });
      return { error: null };
    },
  });
  return chain;
}

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: { getUser: async () => ({ data: { user: { id: "owner-1" } }, error: null }) },
    from: (table: string) => query(table),
  }),
}));

import { handlePaymentStatus } from "@/server/paymentsApi";
import { MomoProvider } from "@/services/payments/momoProvider";

const ENV = {
  SUPABASE_URL: "https://example.invalid",
  SUPABASE_ANON_KEY: "anon",
  SUPABASE_SERVICE_ROLE_KEY: "service",
  PAYMENT_PROVIDER: "mtn_momo",
  MOMO_BASE_URL: "https://sandbox.momodeveloper.mtn.com",
  MOMO_TARGET_ENV: "sandbox",
  MOMO_SUBSCRIPTION_KEY: "sub",
  MOMO_API_USER: "user",
  MOMO_API_KEY: "key",
};

const fetchMock = vi.fn(async (url: string) => {
  if (String(url).includes("/token")) return new Response(JSON.stringify({ access_token: "t" }), { status: 200 });
  return new Response(JSON.stringify({ status: "SUCCESSFUL" }), { status: 200 });
});

beforeEach(() => {
  writes.length = 0;
  for (const [k, v] of Object.entries(ENV)) vi.stubEnv(k, v);
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockClear();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const pendingMtn = () => ({
  id: "pay-1",
  user_id: "owner-1",
  plan_tier: "monthly",
  product_plan: "normal",
  amount: 27000,
  status: "pending",
  reference_id: "ref-1",
  payment_method: "mtn_momo",
});

describe("direct MTN MoMo route on the website server", () => {
  it("a sandbox 'successful' never marks the payment paid or unlocks a plan", async () => {
    paymentRow = pendingMtn();
    const res = await handlePaymentStatus("ref-1", "Bearer token");
    expect(res.body.status).toBe("PENDING");
    expect(writes).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("leaves Paypack payments to the signed Paypack webhook", async () => {
    vi.stubEnv("MOMO_BASE_URL", "https://proxy.momoapi.mtn.com");
    vi.stubEnv("MOMO_TARGET_ENV", "mtnrwanda");
    paymentRow = { ...pendingMtn(), payment_method: "momo_paypack" };
    const res = await handlePaymentStatus("ref-1", "Bearer token");
    expect(res.body.status).toBe("PENDING");
    expect(writes).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("someone else's payment is not found", async () => {
    paymentRow = { ...pendingMtn(), user_id: "owner-2" };
    const res = await handlePaymentStatus("ref-1", "Bearer token");
    expect(res.status).toBe(404);
    expect(writes).toEqual([]);
  });
});

describe("MTN MoMo provider", () => {
  it("has no fake approvals: the sandbox test number goes to MTN like any other", async () => {
    const provider = new MomoProvider({
      baseUrl: "https://sandbox.momodeveloper.mtn.com",
      subscriptionKey: "sub",
      apiUser: "user",
      apiKey: "key",
      targetEnv: "sandbox",
      currency: "EUR",
    });
    expect(provider.isLive()).toBe(false);
    fetchMock.mockImplementationOnce(async () => new Response(JSON.stringify({ access_token: "t" }), { status: 200 }));
    fetchMock.mockImplementationOnce(async () => new Response(null, { status: 202 }));
    await provider.initiatePayment({
      referenceId: "r",
      phone: "46733123454",
      amount: "27000",
      currency: "EUR",
      externalId: "r",
      message: "Sella Normal",
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[1][0])).toContain("/collection/v1_0/requesttopay");
  });

  it("counts only MTN's production API as live", () => {
    const live = new MomoProvider({
      baseUrl: "https://proxy.momoapi.mtn.com",
      subscriptionKey: "s",
      apiUser: "u",
      apiKey: "k",
      targetEnv: "mtnrwanda",
      currency: "RWF",
    });
    expect(live.isLive()).toBe(true);
  });

  it("asks for the plan's real price, not a fixed test amount", () => {
    const s = readFileSync(path.resolve(__dirname, "../server/paymentsApi.ts"), "utf8");
    expect(s).not.toContain("sandboxChargeAmount");
    expect(s).toContain("amount: String(amountRwf)");
    expect(readFileSync(path.resolve(__dirname, "../services/payments/momoProvider.ts"), "utf8")).not.toMatch(
      /sandboxSimulations|46733123454/
    );
  });
});
