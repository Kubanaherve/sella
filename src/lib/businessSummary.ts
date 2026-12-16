import { calendarDateKeyInKigali } from "@/lib/dates";
import { lineTotal, sumRwf, toRwf } from "@/lib/money";
import { summarizeInventory, type InventoryRowLike } from "@/lib/inventoryView";

/**
 * "My business at a glance": what an owner sees when Sella opens.
 * Every figure uses the same rules as the End of Day card (closingShift.ts),
 * so the two never disagree:
 *   sales  = sale lines - basket discounts - returns
 *   profit = sales - what the goods cost
 *   money in = payments received - cash handed back on returns
 */

export type SummaryPeriod = "today" | "week" | "month";

/** Days in each period, counted in Kigali calendar days including today. */
export const PERIOD_DAYS: Record<SummaryPeriod, number> = { today: 1, week: 7, month: 30 };

export type SummarySale = { sale_price: number; cost_price?: number | null; quantity: number; created_at: string };
export type SummaryPayment = { amount: number; created_at: string };
export type SummaryDebt = {
  discount_amount?: number | null;
  remaining_balance?: number | null;
  status?: string | null;
  created_at: string;
};
export type SummaryRefund = { amount: number; cash_reversed?: number | null; created_at: string };

export type PeriodFigures = {
  sales: number;
  moneyIn: number;
  profit: number;
  costOfGoods: number;
  salesCount: number;
  unitsSold: number;
  /** Sale lines with no buying price: their profit is counted as the full price. */
  linesWithoutCost: number;
};

export type BusinessSummary = {
  periods: Record<SummaryPeriod, { current: PeriodFigures; previous: PeriodFigures }>;
  stock: { products: number; units: number; sellValue: number; costValue: number; low: number; out: number };
  /** Credit customers still owe. */
  owed: number;
  debtorCount: number;
};

export type Trend = { direction: "up" | "down" | "flat" | "new"; percent: number | null };

/** Oldest sale the summary needs: two 30-day periods. */
export function summaryWindowStart(now = new Date()): string {
  return new Date(now.getTime() - (PERIOD_DAYS.month * 2 + 1) * 86_400_000).toISOString();
}

/** Kigali day key -> days ago (0 = today), for the last `days` days. */
function dayIndex(now: Date, days: number): Map<string, number> {
  const map = new Map<string, number>();
  for (let i = 0; i < days; i++) {
    const key = calendarDateKeyInKigali(new Date(now.getTime() - i * 86_400_000));
    if (key && !map.has(key)) map.set(key, i);
  }
  return map;
}

function emptyFigures(): PeriodFigures {
  return { sales: 0, moneyIn: 0, profit: 0, costOfGoods: 0, salesCount: 0, unitsSold: 0, linesWithoutCost: 0 };
}

export function buildBusinessSummary(input: {
  sales: SummarySale[];
  payments: SummaryPayment[];
  debts: SummaryDebt[];
  refunds?: SummaryRefund[];
  inventory: InventoryRowLike[];
  now?: Date;
}): BusinessSummary {
  const now = input.now ?? new Date();
  const days = dayIndex(now, PERIOD_DAYS.month * 2);
  const ago = (iso: string): number | undefined => days.get(calendarDateKeyInKigali(iso));

  // Per day, then summed into periods: one pass over each list.
  const perDay = Array.from({ length: PERIOD_DAYS.month * 2 }, () => ({
    gross: 0, cost: 0, count: 0, units: 0, noCost: 0, discounts: 0, returned: 0, paid: 0, cashBack: 0,
  }));
  for (const s of input.sales) {
    const d = ago(s.created_at);
    if (d === undefined) continue;
    const row = perDay[d];
    row.gross += lineTotal(s.sale_price, s.quantity);
    row.cost += lineTotal(s.cost_price || 0, s.quantity);
    row.count += 1;
    row.units += Math.max(0, Number(s.quantity) || 0);
    if (!(toRwf(s.cost_price || 0) > 0)) row.noCost += 1;
  }
  for (const debt of input.debts) {
    const d = ago(debt.created_at);
    if (d !== undefined) perDay[d].discounts += Math.max(0, toRwf(debt.discount_amount || 0));
  }
  for (const r of input.refunds ?? []) {
    const d = ago(r.created_at);
    if (d === undefined) continue;
    perDay[d].returned += Math.max(0, toRwf(r.amount));
    perDay[d].cashBack += Math.max(0, toRwf(r.cash_reversed || 0));
  }
  for (const p of input.payments) {
    const d = ago(p.created_at);
    if (d !== undefined) perDay[d].paid += toRwf(p.amount);
  }

  const figures = (from: number, to: number): PeriodFigures => {
    const f = emptyFigures();
    let gross = 0, discounts = 0, returned = 0, paid = 0, cashBack = 0;
    for (let i = from; i < to; i++) {
      const row = perDay[i];
      gross += row.gross;
      discounts += row.discounts;
      returned += row.returned;
      paid += row.paid;
      cashBack += row.cashBack;
      f.costOfGoods += row.cost;
      f.salesCount += row.count;
      f.unitsSold += row.units;
      f.linesWithoutCost += row.noCost;
    }
    f.costOfGoods = sumRwf([f.costOfGoods]);
    f.sales = Math.max(0, sumRwf([gross]) - sumRwf([discounts]) - sumRwf([returned]));
    f.moneyIn = Math.max(0, sumRwf([paid]) - sumRwf([cashBack]));
    f.profit = f.sales - f.costOfGoods;
    return f;
  };

  const periods = {} as BusinessSummary["periods"];
  for (const key of Object.keys(PERIOD_DAYS) as SummaryPeriod[]) {
    const n = PERIOD_DAYS[key];
    periods[key] = { current: figures(0, n), previous: figures(n, n * 2) };
  }

  const inv = summarizeInventory(input.inventory, new Set());
  const active = input.debts.filter((d) => (d.status ?? "active") === "active" && toRwf(d.remaining_balance || 0) > 0);

  return {
    periods,
    stock: {
      products: inv.products,
      units: inv.units,
      sellValue: inv.sellValue,
      costValue: inv.costValue,
      low: inv.low,
      out: inv.out,
    },
    owed: sumRwf(active.map((d) => toRwf(d.remaining_balance || 0))),
    debtorCount: active.length,
  };
}

/** Change against the previous period of the same length. */
export function trendOf(current: number, previous: number): Trend {
  if (previous === 0) return current === 0 ? { direction: "flat", percent: 0 } : { direction: "new", percent: null };
  const percent = Math.round(((current - previous) / Math.abs(previous)) * 100);
  if (percent === 0) return { direction: "flat", percent: 0 };
  return { direction: percent > 0 ? "up" : "down", percent };
}

/**
 * Colour of the headline: green when the business is on a good track
 * (making a profit and not falling behind), red when losing money or
 * falling, neutral when there is nothing to compare yet.
 */
export function healthTone(profit: number, trend: Trend): "good" | "warn" | "bad" | "neutral" {
  if (profit < 0) return "bad";
  if (trend.direction === "down") return (trend.percent ?? 0) <= -20 ? "bad" : "warn";
  if (profit > 0) return "good";
  return "neutral";
}
