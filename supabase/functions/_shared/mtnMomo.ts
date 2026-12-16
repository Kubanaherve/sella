/**
 * MTN MoMo Collection API (direct, no aggregator).
 *
 * Flow: requesttopay → the payer approves with their PIN → we ask MTN for the
 * status with our own credentials (GET requesttopay/{X-Reference-Id}).
 * MTN's callback is not signed, so a callback is only a hint to re-check:
 * a plan is unlocked only from MTN's own GET answer, and only when the amount,
 * currency and our reference all match the pending payment.
 *
 * Secrets (MTN_MOMO_* first, MOMO_* accepted too):
 *   MTN_MOMO_SUBSCRIPTION_KEY  Collection product primary key
 *   MTN_MOMO_API_USER          API user (UUID)
 *   MTN_MOMO_API_KEY           API key for that user
 *   MTN_MOMO_TARGET_ENV        sandbox | mtnrwanda
 *   MTN_MOMO_BASE              https://sandbox.momodeveloper.mtn.com | https://proxy.momoapi.mtn.com
 *   MTN_MOMO_CALLBACK_URL      optional; host must match the API user's callback host
 */

import { activateFromPayment, markPaymentFailed } from "./subscriptionActivate.ts";

export type MtnConfig = {
  base: string;
  subscriptionKey: string;
  apiUser: string;
  apiKey: string;
  targetEnv: string;
  currency: string;
  callbackUrl: string;
};

export type MtnStatus = "PENDING" | "SUCCESSFUL" | "FAILED";

export type MtnStatusResult = {
  status: MtnStatus;
  reason: string;
  amount: string;
  currency: string;
  externalId: string;
  financialTransactionId: string;
  raw: Record<string, unknown>;
};

type Env = (name: string) => string | undefined;

// Through globalThis so the web app's type check (tests import this) passes too.
const denoEnv: Env = (name) =>
  (globalThis as { Deno?: { env: { get(n: string): string | undefined } } }).Deno?.env.get(name) ??
  undefined;

function pick(env: Env, ...names: string[]): string {
  for (const n of names) {
    const v = (env(n) || "").trim();
    if (v) return v;
  }
  return "";
}

export function mtnConfig(env: Env = denoEnv): MtnConfig {
  const targetEnv = pick(env, "MTN_MOMO_TARGET_ENV", "MOMO_TARGET_ENV") || "sandbox";
  const production = targetEnv !== "sandbox";
  let base = pick(env, "MTN_MOMO_BASE", "MOMO_BASE_URL").replace(/\/$/, "");
  // https://mtn.com is MTN's public website, not the API.
  if (!base || /^https?:\/\/(www\.)?mtn\.com$/i.test(base)) {
    base = production ? "https://proxy.momoapi.mtn.com" : "https://sandbox.momodeveloper.mtn.com";
  }
  return {
    base,
    subscriptionKey: pick(env, "MTN_MOMO_SUBSCRIPTION_KEY", "MOMO_SUBSCRIPTION_KEY"),
    apiUser: pick(env, "MTN_MOMO_API_USER", "MOMO_API_USER"),
    apiKey: pick(env, "MTN_MOMO_API_KEY", "MOMO_API_KEY"),
    targetEnv,
    // MTN's sandbox only accepts EUR; Rwanda production is RWF.
    currency: production ? "RWF" : pick(env, "MTN_MOMO_CURRENCY", "MOMO_CURRENCY") || "EUR",
    callbackUrl: pick(env, "MTN_MOMO_CALLBACK_URL"),
  };
}

export function mtnConfigured(cfg: MtnConfig = mtnConfig()): boolean {
  return Boolean(cfg.base && cfg.subscriptionKey && cfg.apiUser && cfg.apiKey);
}

/** Only MTN's production API moves real money. */
export function mtnIsLive(cfg: MtnConfig = mtnConfig()): boolean {
  return cfg.targetEnv !== "sandbox" && !cfg.base.includes("sandbox");
}

/**
 * A sandbox "SUCCESSFUL" may unlock a plan only on a test project:
 * ENABLE_TEST_PAYMENTS=true and neither APP_ENV=production nor PAYMENT_MODE=live
 * (the same rule as test-payment-confirm).
 */
export function sandboxMayActivate(env: Env = denoEnv): boolean {
  const appEnv = (env("APP_ENV") || "").toLowerCase();
  const mode = (env("PAYMENT_MODE") || "").toLowerCase();
  if (appEnv === "production" || mode === "live") return false;
  return env("ENABLE_TEST_PAYMENTS") === "true";
}

/** MTN wants the MSISDN as 2507XXXXXXXX. Only MTN Rwanda numbers (078/079). */
export function mtnMsisdn(input: string): string | null {
  let d = (input || "").replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith("0") && d.length === 10) d = `250${d.slice(1)}`;
  else if (d.length === 9 && d.startsWith("7")) d = `250${d}`;
  return /^2507[89]\d{7}$/.test(d) ? d : null;
}

let cachedToken: { key: string; token: string; expiresAt: number } | null = null;

async function accessToken(cfg: MtnConfig): Promise<string> {
  const key = `${cfg.base}|${cfg.apiUser}`;
  if (cachedToken && cachedToken.key === key && cachedToken.expiresAt > Date.now()) {
    return cachedToken.token;
  }
  const res = await fetch(`${cfg.base}/collection/token/`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${btoa(`${cfg.apiUser}:${cfg.apiKey}`)}`,
      "Ocp-Apim-Subscription-Key": cfg.subscriptionKey,
      "Cache-Control": "no-cache",
    },
  });
  const body = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    expires_in?: number;
  };
  if (!res.ok || !body.access_token) {
    throw new Error(`MTN MoMo token failed (${res.status})`);
  }
  const ttl = Math.max(60, Number(body.expires_in || 3600) - 60) * 1000;
  cachedToken = { key, token: body.access_token, expiresAt: Date.now() + ttl };
  return body.access_token;
}

export async function mtnRequestToPay(
  cfg: MtnConfig,
  input: { referenceId: string; msisdn: string; amountRwf: number; externalId: string; note: string }
): Promise<{ accepted: boolean; httpStatus: number; body: string }> {
  const token = await accessToken(cfg);
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    "X-Reference-Id": input.referenceId,
    "X-Target-Environment": cfg.targetEnv,
    "Ocp-Apim-Subscription-Key": cfg.subscriptionKey,
    "Content-Type": "application/json",
    "Cache-Control": "no-cache",
  };
  if (cfg.callbackUrl.startsWith("https://")) headers["X-Callback-Url"] = cfg.callbackUrl;
  const res = await fetch(`${cfg.base}/collection/v1_0/requesttopay`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      amount: String(Math.round(input.amountRwf)),
      currency: cfg.currency,
      externalId: input.externalId,
      payer: { partyIdType: "MSISDN", partyId: input.msisdn },
      payerMessage: input.note.slice(0, 160),
      payeeNote: input.note.slice(0, 160),
    }),
  });
  const body = await res.text();
  return { accepted: res.status === 202, httpStatus: res.status, body };
}

export async function mtnRequestToPayStatus(cfg: MtnConfig, referenceId: string): Promise<MtnStatusResult> {
  const token = await accessToken(cfg);
  const res = await fetch(
    `${cfg.base}/collection/v1_0/requesttopay/${encodeURIComponent(referenceId)}`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
        "X-Target-Environment": cfg.targetEnv,
        "Ocp-Apim-Subscription-Key": cfg.subscriptionKey,
        "Cache-Control": "no-cache",
      },
    }
  );
  const raw = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (res.status === 404) {
    return { status: "FAILED", reason: "NOT_FOUND", amount: "", currency: "", externalId: "", financialTransactionId: "", raw };
  }
  if (!res.ok) throw new Error(`MTN MoMo status failed (${res.status})`);
  const s = String(raw.status || "").toUpperCase();
  const status: MtnStatus =
    s === "SUCCESSFUL" ? "SUCCESSFUL" : s === "FAILED" || s === "REJECTED" || s === "TIMEOUT" ? "FAILED" : "PENDING";
  const reason = raw.reason && typeof raw.reason === "object"
    ? String((raw.reason as Record<string, unknown>).code || JSON.stringify(raw.reason))
    : String(raw.reason || "");
  return {
    status,
    reason,
    amount: String(raw.amount ?? ""),
    currency: String(raw.currency ?? ""),
    externalId: String(raw.externalId ?? ""),
    financialTransactionId: String(raw.financialTransactionId ?? ""),
    raw,
  };
}

export type SettleOutcome =
  | { state: "completed"; current_period_end: string; already?: boolean }
  | { state: "failed"; reason: string }
  | { state: "pending"; message: string };

/**
 * Ask MTN for the truth about a pending mtn_momo payment and record it.
 * Safe to call many times: activateFromPayment only extends a plan once.
 */
export async function settleMtnPayment(
  // deno-lint-ignore no-explicit-any
  sb: any,
  payment: {
    id: string;
    user_id: string;
    amount: number;
    plan_tier?: string;
    product_plan?: string | null;
    reference_id: string;
    external_transaction_id: string | null;
    status: string;
  },
  cfg: MtnConfig = mtnConfig()
): Promise<SettleOutcome> {
  if (payment.status !== "pending") {
    return { state: "pending", message: `Payment is ${payment.status}` };
  }
  const xRef = payment.external_transaction_id || "";
  if (!xRef || !mtnConfigured(cfg)) {
    return { state: "pending", message: "Waiting for MTN MoMo" };
  }

  const result = await mtnRequestToPayStatus(cfg, xRef);

  if (result.status === "FAILED") {
    const reason = result.reason || "FAILED";
    await markPaymentFailed(sb, payment.id, `MTN MoMo ${reason}`, "rejected");
    return { state: "failed", reason };
  }
  if (result.status !== "SUCCESSFUL") {
    return { state: "pending", message: "Waiting for PIN approval" };
  }

  // MTN says paid: it must be this payment, for this amount, in this currency.
  const amountOk = Number(result.amount) === Number(payment.amount);
  const currencyOk = result.currency.toUpperCase() === cfg.currency.toUpperCase();
  const refOk = !result.externalId || result.externalId === payment.reference_id;
  if (!amountOk || !currencyOk || !refOk) {
    console.error("MTN MoMo mismatch", { payment: payment.id, amount: result.amount, currency: result.currency });
    return { state: "pending", message: "Payment details do not match; an admin will review it" };
  }

  if (!mtnIsLive(cfg) && !sandboxMayActivate()) {
    return { state: "pending", message: "MTN sandbox payment: test payments never unlock a plan here" };
  }

  const activated = await activateFromPayment(sb, payment, {
    externalId: xRef,
    note: `MTN MoMo SUCCESSFUL${mtnIsLive(cfg) ? "" : " (sandbox)"}; financialTransactionId=${result.financialTransactionId || "-"}`,
  });
  return { state: "completed", ...activated };
}
