import { calendarDateKeyInKigali } from "@/lib/dates";
import { lineTotal, sumRwf, toRwf } from "@/lib/money";

export type ShiftSale = {
  sale_price: number;
  cost_price: number;
  quantity: number;
  created_at: string;
};

export type ShiftPayment = {
  amount: number;
  payment_method?: string | null;
  debt_id?: string | null;
  created_at: string;
};

export type ShiftDebt = {
  id?: string;
  total_amount?: number | null;
  discount_amount?: number | null;
  created_at: string;
};

export type ShiftRefund = {
  amount: number;
  cash_reversed?: number | null;
  created_at: string;
};

export type ClosingShift = {
  date: string;
  /** Cash taken today, minus cash handed back on returns. */
  cashInDrawer: number;
  /** MoMo, Airtel Money and bank transfers taken today. */
  momoCollected: number;
  /** Credit given today that is still unpaid. */
  newIdeniGiven: number;
  /** Sales minus the cost of goods, minus discounts and returns. */
  netProfit: number;
  revenue: number;
  costOfGoods: number;
  salesCount: number;
};

/**
 * Closing Shift Audit for one Kigali calendar day.
 * Net profit = what customers were charged (after discounts and returns) minus
 * what the goods cost. Profit on credit is counted when the credit is given,
 * and `newIdeniGiven` shows how much of it is still to be collected.
 */
export function buildClosingShift(input: {
  sales: ShiftSale[];
  payments: ShiftPayment[];
  debts: ShiftDebt[];
  refunds?: ShiftRefund[];
  now?: Date;
}): ClosingShift {
  const date = calendarDateKeyInKigali(input.now ?? new Date());
  const today = (iso: string) => calendarDateKeyInKigali(iso) === date;

  const daySales = input.sales.filter((s) => today(s.created_at));
  const dayDebts = input.debts.filter((d) => today(d.created_at));
  const dayPayments = input.payments.filter((p) => today(p.created_at));
  const dayRefunds = (input.refunds ?? []).filter((r) => today(r.created_at));

  const revenueGross = sumRwf(daySales.map((s) => lineTotal(s.sale_price, s.quantity)));
  const discounts = sumRwf(dayDebts.map((d) => Math.max(0, toRwf(d.discount_amount || 0))));
  const returned = sumRwf(dayRefunds.map((r) => Math.max(0, toRwf(r.amount))));
  const revenue = Math.max(0, revenueGross - discounts - returned);
  const costOfGoods = sumRwf(daySales.map((s) => lineTotal(s.cost_price || 0, s.quantity)));

  const cashTaken = sumRwf(
    dayPayments.filter((p) => (p.payment_method || "cash") === "cash").map((p) => toRwf(p.amount))
  );
  const cashBack = sumRwf(dayRefunds.map((r) => Math.max(0, toRwf(r.cash_reversed || 0))));
  const momoCollected = sumRwf(
    dayPayments.filter((p) => (p.payment_method || "cash") !== "cash").map((p) => toRwf(p.amount))
  );

  const paidTodayByDebt = new Map<string, number>();
  for (const p of dayPayments) {
    if (!p.debt_id) continue;
    paidTodayByDebt.set(p.debt_id, (paidTodayByDebt.get(p.debt_id) || 0) + toRwf(p.amount));
  }
  const newIdeniGiven = sumRwf(
    dayDebts.map((d) =>
      Math.max(0, toRwf(d.total_amount || 0) - (d.id ? paidTodayByDebt.get(d.id) || 0 : 0))
    )
  );

  return {
    date,
    cashInDrawer: Math.max(0, cashTaken - cashBack),
    momoCollected,
    newIdeniGiven,
    netProfit: revenue - costOfGoods,
    revenue,
    costOfGoods,
    salesCount: daySales.length,
  };
}
