/** Keep in sync with src/lib/planCatalog.ts. Edge functions cannot import the Vite source tree. */

export type ProductPlan = "normal" | "pro";
export type BillingInterval = "monthly" | "annual";

export const PLAN_AMOUNT_RWF: Record<ProductPlan, Record<BillingInterval, number>> = {
  normal: { monthly: 27000, annual: 270000 },
  pro: { monthly: 48500, annual: 485000 },
};

/** Pro has no staff-PIN cap. Matches enforce_cashier_plan_limit() in the database. */
export const UNLIMITED = Number.POSITIVE_INFINITY;

export const PLAN_LIMITS: Record<ProductPlan, { shops: number; cashiers: number }> = {
  normal: { shops: 1, cashiers: 1 },
  pro: { shops: 3, cashiers: UNLIMITED },
};

export function planAmountRwf(product: ProductPlan, interval: BillingInterval): number {
  return PLAN_AMOUNT_RWF[product][interval];
}

export function asProductPlan(value: unknown): ProductPlan {
  return value === "pro" ? "pro" : "normal";
}

export function asBillingInterval(value: unknown): BillingInterval {
  return value === "annual" ? "annual" : "monthly";
}
