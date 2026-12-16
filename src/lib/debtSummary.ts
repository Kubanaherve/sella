/**
 * Ledger-wide figures for the Debts screen. Computed from every open debt,
 * not the page of rows currently loaded, so the counts match the total.
 */
import { calendarDateKeyInKigali } from "@/lib/dates";
import { normalizeCustomerName, phoneKey } from "@/lib/customerSearch";

export interface OpenDebtLike {
  /** Remaining balance in RWF. */
  amount: number;
  due_date: string | null;
  name: string | null;
  phone: string | null;
}

export interface OpenDebtSummary {
  total: number;
  debts: number;
  /** Distinct people (same phone, or same name when no phone). */
  customers: number;
  overdueAmount: number;
  overdueDebts: number;
}

/** Due date as a Kigali calendar day; plain "YYYY-MM-DD" values are taken as-is. */
function dueKey(due: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(due) ? due : calendarDateKeyInKigali(due);
}

export function summarizeOpenDebts(
  debts: readonly OpenDebtLike[],
  todayKey: string = calendarDateKeyInKigali()
): OpenDebtSummary {
  let total = 0;
  let open = 0;
  let overdueAmount = 0;
  let overdueDebts = 0;
  const people = new Set<string>();
  for (const d of debts) {
    const amount = Math.max(0, Number(d.amount) || 0);
    if (amount <= 0) continue;
    open++;
    total += amount;
    const phone = phoneKey(d.phone);
    people.add(phone ? `p:${phone}` : `n:${normalizeCustomerName(d.name || "")}`);
    if (d.due_date) {
      const key = dueKey(d.due_date);
      if (key && key < todayKey) {
        overdueDebts++;
        overdueAmount += amount;
      }
    }
  }
  return { total, debts: open, customers: people.size, overdueAmount, overdueDebts };
}
