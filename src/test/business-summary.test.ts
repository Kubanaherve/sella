import { describe, expect, it } from "vitest";
import { buildBusinessSummary, healthTone, summaryWindowStart, trendOf } from "@/lib/businessSummary";
import { buildClosingShift } from "@/lib/closingShift";

// 14:00 in Kigali (UTC+2).
const now = new Date("2026-12-11T12:00:00Z");
const daysAgo = (n: number, hourUtc = 10) => new Date(Date.UTC(2026, 11, 11 - n, hourUtc)).toISOString();
const item = (id: string, quantity: number, min: number | null = 2) => ({
  id, item_name: id, quantity, selling_price: 1000, cost_price: 600, min_quantity: min, date_bought: daysAgo(40),
});

describe("business summary", () => {
  const sales = [
    { sale_price: 1000, cost_price: 600, quantity: 3, created_at: daysAgo(0) },
    { sale_price: 500, cost_price: 0, quantity: 2, created_at: daysAgo(0) },
    { sale_price: 1000, cost_price: 700, quantity: 1, created_at: daysAgo(1) },
    { sale_price: 2000, cost_price: 1500, quantity: 1, created_at: daysAgo(10) },
    { sale_price: 9000, cost_price: 1, quantity: 1, created_at: daysAgo(90) },
  ];
  const payments = [
    { amount: 2500, created_at: daysAgo(0) },
    { amount: 1000, created_at: daysAgo(1) },
  ];
  const debts = [
    { discount_amount: 200, remaining_balance: 1300, status: "active", created_at: daysAgo(0) },
    { discount_amount: 0, remaining_balance: 0, status: "paid", created_at: daysAgo(1) },
  ];
  const refunds = [{ amount: 500, cash_reversed: 500, created_at: daysAgo(0) }];
  const s = buildBusinessSummary({ sales, payments, debts, refunds, inventory: [item("a", 10), item("b", 1), item("c", 0)], now });

  it("counts today's sales, profit and money in like the End of Day card", () => {
    const t = s.periods.today.current;
    // 3000 + 1000 gross, -200 discount, -500 returned
    expect(t.sales).toBe(3300);
    expect(t.costOfGoods).toBe(1800);
    expect(t.profit).toBe(1500);
    expect(t.moneyIn).toBe(2000);
    expect(t.salesCount).toBe(2);
    expect(t.unitsSold).toBe(5);
    expect(t.linesWithoutCost).toBe(1);
    const shift = buildClosingShift({ sales, payments, debts, refunds, now });
    expect(t.profit).toBe(shift.netProfit);
    expect(t.sales).toBe(shift.revenue);
  });

  it("compares each period with the one before it", () => {
    expect(s.periods.today.previous.sales).toBe(1000);
    expect(s.periods.today.previous.profit).toBe(300);
    expect(s.periods.week.current.sales).toBe(4300);
    expect(s.periods.month.current.sales).toBe(6300);
    // The 90-day-old sale is outside every window.
    expect(s.periods.month.previous.sales).toBe(0);
  });

  it("reports stock left and money owed", () => {
    expect(s.stock).toMatchObject({ products: 3, units: 11, sellValue: 11000, costValue: 6600, low: 1, out: 1 });
    expect(s.owed).toBe(1300);
    expect(s.debtorCount).toBe(1);
  });

  it("uses Kigali days, not UTC days", () => {
    // 23:30 UTC on 10 Dec is 01:30 on 11 Dec in Kigali: today.
    const late = buildBusinessSummary({
      sales: [{ sale_price: 100, cost_price: 50, quantity: 1, created_at: "2026-12-10T23:30:00Z" }],
      payments: [], debts: [], inventory: [], now,
    });
    expect(late.periods.today.current.sales).toBe(100);
  });

  it("starts the data window two months back", () => {
    expect(new Date(summaryWindowStart(now)).getTime()).toBeLessThan(new Date(daysAgo(60)).getTime());
  });
});

describe("trend and colour", () => {
  it("measures change against the previous period", () => {
    expect(trendOf(150, 100)).toEqual({ direction: "up", percent: 50 });
    expect(trendOf(50, 100)).toEqual({ direction: "down", percent: -50 });
    expect(trendOf(100, 100)).toEqual({ direction: "flat", percent: 0 });
    expect(trendOf(100, 0)).toEqual({ direction: "new", percent: null });
    expect(trendOf(0, 0)).toEqual({ direction: "flat", percent: 0 });
  });

  it("is green on a good track, amber when slipping, red when losing", () => {
    expect(healthTone(1000, trendOf(1200, 1000))).toBe("good");
    expect(healthTone(1000, trendOf(900, 1000))).toBe("warn");
    expect(healthTone(1000, trendOf(500, 1000))).toBe("bad");
    expect(healthTone(-10, trendOf(-10, 100))).toBe("bad");
    expect(healthTone(0, trendOf(0, 0))).toBe("neutral");
  });
});
