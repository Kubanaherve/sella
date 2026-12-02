import { toRwf } from "@/lib/money";
import type { PaymentMethod, SalePaymentSlice } from "@/db/types";

/**
 * Choose a payment method for one payment line at checkout.
 *
 * An empty line (amount 0) is filled with the balance still due after the
 * other lines, so "Cash → Confirm" records a paid sale. A line that already
 * has an amount keeps it. Leaving a line empty is still how a credit sale is
 * recorded, so this only runs when the cashier taps a method.
 */
export function choosePaymentMethod(
  slices: SalePaymentSlice[],
  index: number,
  method: PaymentMethod,
  orderTotal: number
): SalePaymentSlice[] {
  const others = slices.reduce(
    (sum, slice, i) => (i === index ? sum : sum + toRwf(slice.amount)),
    0
  );
  const due = Math.max(0, toRwf(orderTotal) - others);
  return slices.map((slice, i) =>
    i === index
      ? { ...slice, method, amount: toRwf(slice.amount) > 0 ? slice.amount : due }
      : slice
  );
}
