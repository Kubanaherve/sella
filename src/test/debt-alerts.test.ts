import { describe, expect, it } from "vitest";
import { buildDebtAlerts, type DebtAlertCustomer } from "@/lib/debtAlerts";

const NOW = new Date("2026-12-15T12:00:00+02:00").getTime();
const debt = (id: string, daysAgo: number, amount: number, extra: Partial<DebtAlertCustomer> = {}): DebtAlertCustomer => ({
  id,
  name: `C${id}`,
  phone: `07880000${id}`,
  amount,
  created_at: new Date(NOW - daysAgo * 86_400_000).toISOString(),
  is_paid: false,
  ...extra,
});

describe("buildDebtAlerts", () => {
  it("does not call a debt from today 'old'", () => {
    const alerts = buildDebtAlerts([debt("1", 0, 4400)], NOW);
    expect(alerts.map((a) => a.id.split("-")[0])).toEqual(["largest"]);
  });

  it("flags a debt older than a week, without repeating it as the biggest", () => {
    const alerts = buildDebtAlerts([debt("1", 10, 9000)], NOW);
    expect(alerts.map((a) => a.id.split("-")[0])).toEqual(["oldest"]);
  });

  it("flags an overdue debt even when it is recent", () => {
    const alerts = buildDebtAlerts([debt("1", 2, 1000, { due_date: "2026-12-14" }), debt("2", 1, 5000)], NOW);
    expect(alerts.map((a) => a.id.split("-")[0])).toEqual(["oldest", "largest"]);
  });
});
