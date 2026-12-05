import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const DAY = 86_400_000;
const iso = (msAgo: number) => new Date(Date.now() - msAgo).toISOString();

const shops = [
  {
    user_id: "u-founder",
    business_name: "Sella HQ",
    owner_name: "Founder",
    phone_normalized: "+250700000001",
    email: "founder@example.test",
    shop_code: "SEL-AAAAAA",
    business_category: "general_merchandise",
    created_at: iso(2 * 3600_000),
    is_superadmin: true,
    sub_status: "active",
    plan_tier: "lifetime",
    product_plan: "pro",
    payment_provider: null,
    trial_ends_at: null,
    current_period_end: "2099-12-31T23:59:59Z",
    total_sales: 4,
    sales_last_24h: 2,
    sales_last_7d: 4,
    sales_last_30d: 4,
    last_activity_at: iso(600_000),
    products_count: 3,
    debts_count: 1,
    staff_count: 0,
  },
  {
    user_id: "u-trial",
    business_name: "Trial Boutique",
    owner_name: "Owner T",
    phone_normalized: "+250700000002",
    email: "trial@example.test",
    shop_code: "SEL-BBBBBB",
    business_category: "fashion",
    created_at: iso(5 * DAY),
    is_superadmin: false,
    sub_status: "trialing",
    plan_tier: "trial",
    product_plan: null,
    payment_provider: null,
    trial_ends_at: new Date(Date.now() + 2 * DAY).toISOString(),
    current_period_end: new Date(Date.now() + 2 * DAY).toISOString(),
    total_sales: 0,
    sales_last_24h: 0,
    sales_last_7d: 0,
    sales_last_30d: 0,
    last_activity_at: null,
    products_count: 0,
    debts_count: 0,
    staff_count: 0,
  },
];

const report = {
  generated_at: iso(1000),
  checks: [
    { id: "superadmin_lock", label: "Only a superadmin can grant admin rights", ok: true },
    { id: "pins_set", label: "Every shop owner has a hashed PIN", ok: false, detail: "1 shop(s) without a PIN yet" },
  ],
  superadmins: [{ business_name: "Sella HQ", phone: "+250700000001", created_at: iso(DAY) }],
  locked_now: [{ bucket: "pin:+250700000009", attempts: 8, locked_until: new Date(Date.now() + 600_000).toISOString() }],
  failed_pin_24h: 8,
  phones_with_failures_24h: 1,
  email_codes_24h: 3,
  devices: [{ platform: "ios", count: 2, last_seen: iso(3600_000) }],
};

const payments = [
  { user_id: "u-founder", amount: 15000, status: "completed", payment_method: "momo_paypack", created_at: iso(DAY) },
];

/** A query builder that resolves to `result` however it is chained. */
function query(result: unknown) {
  const chain: Record<string, unknown> = {};
  for (const m of ["select", "order", "limit", "is", "eq"]) chain[m] = () => chain;
  chain.then = (resolve: (v: unknown) => void) => resolve(result);
  return chain;
}

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ isSuperAdmin: true, isLoading: false }),
}));

vi.mock("@/integrations/supabase/client", () => ({
  getSupabase: () => ({
    rpc: (name: string) =>
      Promise.resolve(
        name === "admin_business_overview"
          ? { data: shops, error: null }
          : name === "admin_security_report"
            ? { data: report, error: null }
            : { data: null, error: null }
      ),
    from: (table: string) =>
      query(
        table === "subscription_payments"
          ? { data: payments, error: null }
          : table === "user_subscriptions"
            ? { data: [], error: null }
            : { count: 0, data: null, error: null }
      ),
    functions: { invoke: () => Promise.resolve({ data: { message: "ok" }, error: null }) },
  }),
}));

async function renderAdmin() {
  const { default: AdminDashboardPage } = await import("@/pages/AdminDashboard");
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(createElement(MemoryRouter, null, createElement(AdminDashboardPage)));
  });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
  const tab = (label: string) =>
    [...host.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find((b) => b.textContent?.includes(label))!;
  return { host, tab, unmount: () => act(() => root.unmount()) };
}

describe("Founder command center", () => {
  it("lists every shop with KPIs on the Shops view", async () => {
    const { host, unmount } = await renderAdmin();
    expect(host.textContent).toContain("Sella HQ");
    expect(host.textContent).toContain("Trial Boutique");
    expect(host.textContent).toContain("Lifetime Pro");
    expect(host.textContent).toContain("Trial · 2d left");
    unmount();
  });

  it("shows sign-ups, trials ending and new payments on the Growth view", async () => {
    const { host, tab, unmount } = await renderAdmin();
    await act(async () => tab("Growth").click());
    expect(host.textContent).toContain("Newest sign-ups");
    expect(host.textContent).toContain("Trials ending in 3 days");
    expect(host.textContent).toContain("2d left");
    expect(host.textContent).toContain("RWF 15,000");
    unmount();
  });

  it("shows checks, lockouts and admins on the Security view, flagging failures", async () => {
    const { host, tab, unmount } = await renderAdmin();
    expect(tab("Security").textContent).toContain("1");
    await act(async () => tab("Security").click());
    expect(host.textContent).toContain("1/2");
    expect(host.textContent).toContain("1 shop(s) without a PIN yet");
    expect(host.textContent).toContain("+250700000009");
    expect(host.textContent).toContain("Accounts with admin rights");
    expect(host.textContent).toContain("ios");
    unmount();
  });
});
