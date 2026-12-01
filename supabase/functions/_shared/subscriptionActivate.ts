/** Shared SaaS subscription activation — payments stay on subscription_payments. */

import {
  asBillingInterval,
  asProductPlan,
  planAmountRwf as catalogAmount,
  type ProductPlan,
} from "./planCatalog.ts";

export type PlanTier = "monthly" | "annual" | "lifetime" | string;

export function planDurationDays(planTier: PlanTier): number {
  if (planTier === "lifetime") return 36500;
  if (planTier === "annual") return 365;
  return 30;
}

export function planAmountRwf(planTier: PlanTier, productPlan: ProductPlan | string = "normal"): number {
  return catalogAmount(asProductPlan(productPlan), asBillingInterval(planTier));
}

/** Extend from remaining period when renewing; otherwise from now. */
export function computePeriodEndIso(
  planTier: PlanTier,
  existingPeriodEnd: string | null | undefined,
  now = new Date()
): { start: string; end: string } {
  const days = planDurationDays(planTier);
  const existing =
    existingPeriodEnd && new Date(existingPeriodEnd).getTime() > now.getTime()
      ? new Date(existingPeriodEnd)
      : now;
  const end = new Date(existing.getTime() + days * 86400000);
  return { start: now.toISOString(), end: end.toISOString() };
}

async function writePlan(
  // deno-lint-ignore no-explicit-any
  sb: any,
  input: {
    userId: string;
    interval: string;
    productPlan: ProductPlan;
    start: string;
    end: string;
    paymentId: string;
  }
) {
  const row: Record<string, unknown> = {
    user_id: input.userId,
    plan_tier: input.interval,
    product_plan: input.productPlan,
    is_pro: input.productPlan === "pro",
    status: "active",
    current_period_start: input.start,
    current_period_end: input.end,
    auto_renew: true,
    last_payment_id: input.paymentId,
    updated_at: new Date().toISOString(),
  };
  let result = await sb.from("user_subscriptions").upsert(row, { onConflict: "user_id" });
  if (result.error && /last_payment_id/i.test(result.error.message || "")) {
    delete row.last_payment_id;
    result = await sb.from("user_subscriptions").upsert(row, { onConflict: "user_id" });
  }
  if (result.error && /is_pro/i.test(result.error.message || "")) {
    delete row.is_pro;
    result = await sb.from("user_subscriptions").upsert(row, { onConflict: "user_id" });
  }
  if (result.error) throw result.error;
}

async function ensurePlanFromPayment(
  // deno-lint-ignore no-explicit-any
  sb: any,
  payment: {
    id: string;
    user_id: string;
    plan_tier?: string;
    product_plan?: string | null;
    applied_period_end?: string | null;
  }
) {
  const productPlan = asProductPlan(payment.product_plan);
  const interval = asBillingInterval(payment.plan_tier);
  const { data: sub } = await sb
    .from("user_subscriptions")
    .select("current_period_end, current_period_start, last_payment_id, product_plan")
    .eq("user_id", payment.user_id)
    .maybeSingle();
  if (sub?.last_payment_id === payment.id && asProductPlan(sub.product_plan) === productPlan) {
    return sub.current_period_end || payment.applied_period_end || new Date().toISOString();
  }
  const end =
    payment.applied_period_end ||
    sub?.current_period_end ||
    computePeriodEndIso(interval, null).end;
  const start = sub?.current_period_start || new Date().toISOString();
  await writePlan(sb, {
    userId: payment.user_id,
    interval,
    productPlan,
    start,
    end,
    paymentId: payment.id,
  });
  return end;
}

export async function activateFromPayment(
  // deno-lint-ignore no-explicit-any
  sb: any,
  payment: {
    id: string;
    user_id: string;
    plan_tier?: string;
    product_plan?: string | null;
    amount?: number;
  },
  opts: {
    externalId: string;
    note: string;
    verifiedBy?: string | null;
  }
): Promise<{ current_period_end: string; already?: boolean }> {
  const { data: fresh } = await sb
    .from("subscription_payments")
    .select("id, status, user_id, plan_tier, product_plan, amount, external_transaction_id, applied_period_end")
    .eq("id", payment.id)
    .maybeSingle();
  if (!fresh) throw new Error("Payment not found");
  if (fresh.status === "completed") {
    const end = await ensurePlanFromPayment(sb, fresh);
    return { current_period_end: end, already: true };
  }
  if (fresh.status !== "pending") {
    throw new Error("Payment is not pending");
  }

  const productPlan = asProductPlan(fresh.product_plan || payment.product_plan);
  const interval = asBillingInterval(fresh.plan_tier || payment.plan_tier);
  const expected = catalogAmount(productPlan, interval);
  const paidAmount = Number(fresh.amount ?? payment.amount);
  if (!Number.isFinite(paidAmount) || paidAmount !== expected) {
    throw new Error("Payment amount does not match the selected plan");
  }

  if (opts.externalId) {
    const { data: prior } = await sb
      .from("subscription_payments")
      .select("id")
      .eq("external_transaction_id", opts.externalId)
      .eq("status", "completed")
      .neq("id", payment.id)
      .maybeSingle();
    if (prior?.id) {
      const { data: sub } = await sb
        .from("user_subscriptions")
        .select("current_period_end")
        .eq("user_id", payment.user_id)
        .maybeSingle();
      return {
        current_period_end: sub?.current_period_end || new Date().toISOString(),
        already: true,
      };
    }
  }

  const { data: existingSub } = await sb
    .from("user_subscriptions")
    .select("current_period_end")
    .eq("user_id", payment.user_id)
    .maybeSingle();
  const { start, end } = computePeriodEndIso(interval, existingSub?.current_period_end);
  const stamp = {
    status: "completed",
    verified_at: new Date().toISOString(),
    verified_by: opts.verifiedBy || null,
    external_transaction_id: opts.externalId || fresh.external_transaction_id || null,
    admin_notes: opts.note,
    applied_period_end: end,
  };
  let locked = await sb
    .from("subscription_payments")
    .update(stamp)
    .eq("id", payment.id)
    .eq("status", "pending")
    .select("id");
  if (locked.error && /applied_period_end/i.test(locked.error.message || "")) {
    const { applied_period_end: _end, ...withoutEnd } = stamp;
    locked = await sb
      .from("subscription_payments")
      .update(withoutEnd)
      .eq("id", payment.id)
      .eq("status", "pending")
      .select("id");
  }
  if (locked.error) throw locked.error;
  if (!locked.data?.length) {
    const { data: again } = await sb
      .from("subscription_payments")
      .select("id, status, user_id, plan_tier, product_plan, applied_period_end")
      .eq("id", payment.id)
      .maybeSingle();
    if (again?.status === "completed") {
      const periodEnd = await ensurePlanFromPayment(sb, again);
      return { current_period_end: periodEnd, already: true };
    }
    return { current_period_end: end, already: true };
  }

  await writePlan(sb, {
    userId: payment.user_id,
    interval,
    productPlan,
    start,
    end,
    paymentId: payment.id,
  });

  // In-app notification row (best-effort)
  try {
    await sb.from("billing_notifications").insert({
      user_id: payment.user_id,
      payment_id: payment.id,
      kind: "payment_success",
      title: "Kwishyura byagenze neza",
      body: `Subscription irakora kugeza ${new Date(end).toLocaleDateString("en-RW")}`,
      meta: { current_period_end: end, external_id: opts.externalId },
    });
    await sb.from("billing_notifications").insert({
      user_id: payment.user_id,
      payment_id: payment.id,
      kind: "subscription_activated",
      title: "Subscription yemejwe",
      body: `Ufite iminsi ${planDurationDays(payment.plan_tier || "monthly")} y'uburyo.`,
      meta: { current_period_end: end },
    });
  } catch {
    // table may not exist yet on older deploys
  }

  return { current_period_end: end };
}

export async function markPaymentFailed(
  // deno-lint-ignore no-explicit-any
  sb: any,
  paymentId: string,
  note: string,
  status: "rejected" | "cancelled" = "rejected"
) {
  await sb
    .from("subscription_payments")
    .update({
      status,
      admin_notes: note.slice(0, 500),
      verified_at: new Date().toISOString(),
    })
    .eq("id", paymentId)
    .eq("status", "pending");

  try {
    const { data: payment } = await sb
      .from("subscription_payments")
      .select("user_id")
      .eq("id", paymentId)
      .maybeSingle();
    if (payment?.user_id) {
      await sb.from("billing_notifications").insert({
        user_id: payment.user_id,
        payment_id: paymentId,
        kind: status === "cancelled" ? "payment_cancelled" : "payment_failed",
        title: status === "cancelled" ? "Kwishyura byahagaritswe" : "Kwishyura byanze",
        body: note.slice(0, 200),
      });
    }
  } catch {
    /* ignore */
  }
}
