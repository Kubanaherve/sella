import { calendarDateKeyInKigali, isWithinLastDaysKigali } from "@/lib/dates";
import { lineTotal, sumRwf, toRwf } from "@/lib/money";

export const DAILY_CUSTOMER_PAYMENTS_PREFIX = "daily_customer_payments_";
export const DAILY_NEW_DEBT_PREFIX = "daily_new_debt_";

/** Calendar day in Kigali. Date-only strings are kept as written. */
export const getDateKeyFromIso = (isoString: string) => {
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoString)) return isoString;
  return calendarDateKeyInKigali(isoString);
};

export const isDateInFilter = (
  dateKey: string,
  filter: "today" | "week" | "month" | "all",
  now = new Date()
) => {
  if (filter === "all") return true;
  if (!dateKey) return false;
  if (filter === "today") return dateKey === calendarDateKeyInKigali(now);
  if (filter === "week") {
    return isWithinLastDaysKigali(`${dateKey}T12:00:00+02:00`, 7, now);
  }
  if (filter === "month") {
    return dateKey.slice(0, 7) === calendarDateKeyInKigali(now).slice(0, 7);
  }
  return true;
};

export type VolumeSale = {
  sale_price: number;
  quantity: number;
  created_at: string;
};

export type VolumeDebt = {
  id?: string | null;
  discount_amount?: number | null;
  total_amount?: number | null;
  remaining_balance?: number | null;
  status?: string | null;
  created_at: string;
};

export type VolumeRefund = {
  amount: number;
  /** Cash handed back. Credit reductions stay on the debt balance and are not cash. */
  cash_reversed?: number | null;
  created_at: string;
};

/** Sale-line gross minus basket discounts and recorded returns for the same window. */
export function netSalesVolume(
  sales: VolumeSale[],
  debts: VolumeDebt[],
  include: (iso: string) => boolean = () => true,
  refunds: VolumeRefund[] = []
): number {
  const gross = sumRwf(
    sales.filter((s) => include(s.created_at)).map((s) => lineTotal(s.sale_price, s.quantity))
  );
  const discounts = sumRwf(
    debts
      .filter((d) => include(d.created_at))
      .map((d) => Math.max(0, toRwf(d.discount_amount || 0)))
  );
  const returned = sumRwf(
    refunds.filter((r) => include(r.created_at)).map((r) => Math.max(0, toRwf(r.amount)))
  );
  return Math.max(0, gross - discounts - returned);
}

export type LedgerPayment = {
  amount: number;
  created_at: string;
  debt_id?: string | null;
  notes?: string | null;
};

/** Checkout payments are stamped in the same transaction as their ledger row. */
const AT_SALE_WINDOW_MS = 2 * 60 * 1000;

/**
 * True when the money was taken at checkout, not paid later against an open Ideni.
 * Every checkout writes a payment row (cash sales with no debt_id, ledger sales
 * with "… at sale" notes), so counting all payments as repayments was wrong.
 */
export function isPaymentAtSale(
  payment: LedgerPayment,
  debtCreatedAt: Map<string, string>
): boolean {
  if (!payment.debt_id) return true;
  if (/\bat sale$/i.test((payment.notes || "").trim())) return true;
  const debtAt = debtCreatedAt.get(payment.debt_id);
  if (!debtAt) return false;
  const gap = Math.abs(Date.parse(payment.created_at) - Date.parse(debtAt));
  return Number.isFinite(gap) && gap <= AT_SALE_WINDOW_MS;
}

export type LedgerDailyReport = {
  date: string;
  cashSales: number;
  debtsCollected: number;
  newDebtIssued: number;
  unpaidOutstanding: number;
  receivedTotal: number;
  accrualNewBusiness: number;
};

/**
 * Daily ledger in Africa/Kigali.
 * cashSales / accrualNewBusiness are the amount customers were charged (after discount).
 * receivedTotal is money actually collected; debtsCollected is only the part
 * paid later against an open Ideni (not money taken at checkout).
 */
export function buildLedgerDailyReports(input: {
  sales: VolumeSale[];
  payments: LedgerPayment[];
  debts: VolumeDebt[];
  refunds?: VolumeRefund[];
}): LedgerDailyReport[] {
  const debtCreatedAt = new Map<string, string>();
  for (const debt of input.debts) {
    if (debt.id) debtCreatedAt.set(debt.id, debt.created_at);
  }
  const map: Record<string, LedgerDailyReport> = {};
  const ensure = (date: string) => {
    if (!map[date]) {
      map[date] = {
        date,
        cashSales: 0,
        debtsCollected: 0,
        newDebtIssued: 0,
        unpaidOutstanding: 0,
        receivedTotal: 0,
        accrualNewBusiness: 0,
      };
    }
    return map[date];
  };

  for (const sale of input.sales) {
    const key = calendarDateKeyInKigali(sale.created_at);
    if (!key) continue;
    const amount = lineTotal(sale.sale_price, sale.quantity);
    const row = ensure(key);
    row.cashSales += amount;
    row.accrualNewBusiness += amount;
  }

  for (const debt of input.debts) {
    const key = calendarDateKeyInKigali(debt.created_at);
    if (!key) continue;
    const row = ensure(key);
    const discount = Math.max(0, toRwf(debt.discount_amount || 0));
    row.cashSales = Math.max(0, row.cashSales - discount);
    row.accrualNewBusiness = Math.max(0, row.accrualNewBusiness - discount);
    row.newDebtIssued += toRwf(debt.total_amount || 0);
    if (debt.status === "active") {
      row.unpaidOutstanding += toRwf(debt.remaining_balance || 0);
    }
  }

  for (const payment of input.payments) {
    const key = calendarDateKeyInKigali(payment.created_at);
    if (!key) continue;
    const row = ensure(key);
    const amt = toRwf(payment.amount);
    if (!isPaymentAtSale(payment, debtCreatedAt)) row.debtsCollected += amt;
    row.receivedTotal += amt;
  }

  for (const refund of input.refunds || []) {
    const key = calendarDateKeyInKigali(refund.created_at);
    if (!key) continue;
    const row = ensure(key);
    const amount = Math.max(0, toRwf(refund.amount));
    const cash = Math.max(0, toRwf(refund.cash_reversed || 0));
    row.cashSales = Math.max(0, row.cashSales - amount);
    row.accrualNewBusiness = Math.max(0, row.accrualNewBusiness - amount);
    row.receivedTotal = Math.max(0, row.receivedTotal - cash);
  }

  return Object.values(map).sort((a, b) => b.date.localeCompare(a.date));
}
