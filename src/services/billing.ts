import { Capacitor } from "@capacitor/core";
import { getSupabase } from "@/integrations/supabase/client";
import { parseEdgeError, type ParsedEdgeError } from "@/lib/edgeError";
import { getAnnualPriceRwf, getMonthlyPriceRwf } from "@/lib/entitlements";
import type { ProductPlan } from "@/lib/planCatalog";

export type BillingPlan = "monthly" | "annual";
export type { ProductPlan };
export type BillingChannel =
  | "paypack_mtn"
  | "paypack_airtel"
  | "card_visa_mc"
  | "momo_manual"
  | "airtel_manual"
  | "bank_transfer"
  | "apple_iap";

export function getNativePlatform(): "ios" | "android" | "web" {
  const p = Capacitor.getPlatform();
  if (p === "ios") return "ios";
  if (p === "android") return "android";
  return "web";
}

export function preferredBillingChannels(): BillingChannel[] {
  // Instant STK: Paypack only (has webhook). Card: Flutterwave.
  // Manual TxId channels remain as admin-verified fallback (no silent auto-unlock).
  // apple_iap hidden until StoreKit is wired (startAppleIap is a stub)
  return [
    "paypack_mtn",
    "paypack_airtel",
    "card_visa_mc",
    "momo_manual",
    "airtel_manual",
    "bank_transfer",
  ];
}

export function planAmount(plan: BillingPlan, product: ProductPlan = "normal"): number {
  return plan === "annual" ? getAnnualPriceRwf(product) : getMonthlyPriceRwf(product);
}

export type PaymentStatusResult = {
  payment_id: string;
  reference: string | null;
  status: string;
  confirmed: boolean;
  failed: boolean;
  message?: string;
  subscription?: {
    status: string;
    current_period_end: string | null;
    active: boolean;
  } | null;
};

export async function startPaypackCashin(input: {
  phone: string;
  plan: BillingPlan;
  product?: ProductPlan;
  network?: "mtn" | "airtel";
}) {
  const sb = getSupabase();
  const { data, error } = await sb.functions.invoke("paypack-cashin", {
    body: {
      phone: input.phone,
      plan_tier: input.plan,
      product_plan: input.product || "normal",
      network: input.network || "mtn",
    },
  });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
  return data as {
    success?: boolean;
    confirmed: boolean;
    payment_id: string;
    reference: string;
    amount: number;
    network: string;
    message?: string;
    provider?: string;
    test_mode?: boolean;
    external_transaction_id?: string | null;
  };
}

export async function getPaymentStatus(input: {
  payment_id?: string;
  reference?: string;
}): Promise<PaymentStatusResult> {
  const sb = getSupabase();
  const { data, error } = await sb.functions.invoke("payment-status", {
    body: input,
  });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
  return data as PaymentStatusResult;
}

const PAYMENT_IN_PROGRESS_KEY = "sella_payment_in_progress_ts";

export function markPaymentInProgress(minutes = 3) {
  try {
    sessionStorage.setItem(PAYMENT_IN_PROGRESS_KEY, String(Date.now() + minutes * 60 * 1000));
  } catch {
    /* ignore */
  }
}

export function clearPaymentInProgress() {
  try {
    sessionStorage.removeItem(PAYMENT_IN_PROGRESS_KEY);
  } catch {
    /* ignore */
  }
}

export function isPaymentInProgress(): boolean {
  try {
    const raw = sessionStorage.getItem(PAYMENT_IN_PROGRESS_KEY);
    if (!raw) return false;
    const expiresAt = Number(raw);
    if (!Number.isFinite(expiresAt)) return false;
    if (Date.now() > expiresAt) {
      sessionStorage.removeItem(PAYMENT_IN_PROGRESS_KEY);
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Real-time listener + polling fallback until provider confirms (webhook) or fails.
 * Subscribes to Postgres Changes for sub-second confirmation (<300ms) while keeping
 * polling as an ultra-reliable fallback.
 */
export async function waitForPaymentConfirmation(
  paymentId: string,
  opts?: { attempts?: number; intervalMs?: number; onTick?: (s: PaymentStatusResult) => void }
): Promise<PaymentStatusResult> {
  const attempts = opts?.attempts ?? 24; // ~2 min at 5s
  const intervalMs = opts?.intervalMs ?? 5000;
  const sb = getSupabase();

  return new Promise<PaymentStatusResult>((resolve) => {
    let settled = false;
    let timer: ReturnType<typeof setInterval> | null = null;
    let channel: ReturnType<typeof sb.channel> | null = null;

    const cleanup = () => {
      if (timer) clearInterval(timer);
      if (channel) void sb.removeChannel(channel);
    };

    const done = (res: PaymentStatusResult) => {
      if (settled) return;
      settled = true;
      cleanup();
      clearPaymentInProgress();
      resolve(res);
    };

    // 1. Supabase Realtime: instant push as soon as Edge function webhook writes to DB
    try {
      channel = sb
        .channel(`payment-status-${paymentId}`)
        .on(
          "postgres_changes",
          {
            event: "UPDATE",
            schema: "public",
            table: "subscription_payments",
            filter: `id=eq.${paymentId}`,
          },
          async (payload) => {
            const next = payload.new as Record<string, unknown>;
            if (next && next.id === paymentId) {
              if (
                next.status === "completed" ||
                next.status === "rejected" ||
                next.status === "cancelled" ||
                next.status === "expired_pending"
              ) {
                try {
                  const fresh = await getPaymentStatus({ payment_id: paymentId });
                  done(fresh);
                } catch {
                  done({
                    payment_id: paymentId,
                    reference: (next.reference_id as string) || null,
                    status: (next.status as string) || "completed",
                    confirmed: next.status === "completed",
                    failed: next.status !== "completed",
                  });
                }
              }
            }
          }
        )
        .subscribe();
    } catch {
      /* fallback to polling */
    }

    // 2. Polling loop fallback (ensures guaranteed progress across offline / reconnects)
    let count = 0;
    const pollTick = async () => {
      if (settled) return;
      try {
        const last = await getPaymentStatus({ payment_id: paymentId });
        if (settled) return;
        opts?.onTick?.(last);
        if (last.confirmed || last.failed) {
          done(last);
          return;
        }
      } catch {
        /* ignore temporary network tick error */
      }
      count++;
      if (count >= attempts) {
        done({
          payment_id: paymentId,
          reference: null,
          status: "pending",
          confirmed: false,
          failed: false,
          message: "Still waiting for provider confirmation",
        });
      }
    };

    void pollTick();
    timer = setInterval(() => {
      void pollTick();
    }, intervalMs);
  });
}

export async function startCardCharge(input: {
  plan: BillingPlan;
  product?: ProductPlan;
  card_number: string;
  cvv: string;
  expiry_month: string;
  expiry_year: string;
  fullname: string;
  email?: string;
  phone?: string;
}) {
  const sb = getSupabase();
  const { data, error } = await sb.functions.invoke("flutterwave-card-charge", {
    body: {
      plan_tier: input.plan,
      product_plan: input.product || "normal",
      card_number: input.card_number,
      cvv: input.cvv,
      expiry_month: input.expiry_month,
      expiry_year: input.expiry_year,
      fullname: input.fullname,
      email: input.email,
      phone: input.phone,
    },
  });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
  return data as {
    success?: boolean;
    status: string;
    payment_id?: string;
    reference?: string;
    flw_ref?: string;
    redirect_url?: string;
    message?: string;
    current_period_end?: string;
  };
}

export async function validateCardAuth(input: {
  reference: string;
  mode: "otp" | "pin";
  otp?: string;
  pin?: string;
  flw_ref?: string;
  email?: string;
  fullname?: string;
  card?: {
    card_number: string;
    cvv: string;
    expiry_month: string;
    expiry_year: string;
  };
}) {
  const sb = getSupabase();
  const { data, error } = await sb.functions.invoke("flutterwave-card-validate", {
    body: input,
  });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
  return data as {
    status: string;
    redirect_url?: string;
    current_period_end?: string;
    message?: string;
  };
}

export async function verifyFlutterwavePayment(reference: string) {
  const sb = getSupabase();
  const { data, error } = await sb.functions.invoke("flutterwave-payment-verify", {
    body: { reference },
  });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
  return data as { status: string; current_period_end?: string };
}

export async function submitManualPayment(input: {
  plan: BillingPlan;
  product?: ProductPlan;
  method: "momo_manual" | "bank_transfer" | "airtel_manual";
  referenceId: string;
  proofFile?: File | null;
}) {
  const sb = getSupabase();
  const { data: userData } = await sb.auth.getUser();
  if (!userData.user) throw new Error("Not signed in");

  let proofUrl: string | null = null;
  if (input.proofFile) {
    const path = `${userData.user.id}/${Date.now()}_${input.proofFile.name.replace(/\s+/g, "_")}`;
    const { error: upErr } = await sb.storage.from("receipts").upload(path, input.proofFile, {
      upsert: false,
      contentType: input.proofFile.type || "image/jpeg",
    });
    if (upErr) throw upErr;
    const { data: signed } = await sb.storage
      .from("receipts")
      .createSignedUrl(path, 60 * 60 * 24 * 30);
    proofUrl = signed?.signedUrl || path;
  }

  const { data, error } = await sb
    .from("subscription_payments")
    .insert({
      user_id: userData.user.id,
      amount: planAmount(input.plan, input.product || "normal"),
      currency: "RWF",
      plan_tier: input.plan,
      product_plan: input.product || "normal",
      payment_method: input.method,
      reference_id: input.referenceId.trim(),
      proof_image_url: proofUrl,
      status: "pending",
    })
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

export type BillingHistoryRow = {
  id: string;
  amount: number;
  currency: string;
  plan_tier: string;
  payment_method: string;
  status: string;
  reference_id: string | null;
  created_at: string;
};

export async function listMyPayments(): Promise<BillingHistoryRow[]> {
  const sb = getSupabase();
  const { data, error } = await sb
    .from("subscription_payments")
    .select("id, amount, currency, plan_tier, payment_method, status, reference_id, created_at")
    .order("created_at", { ascending: false })
    .limit(24);
  if (error) throw error;
  return (data || []) as BillingHistoryRow[];
}

export async function startAppleIap(_plan: BillingPlan) {
  throw new Error(
    "Apple In-App Purchase is configured for TestFlight builds. Use Manage Subscription on iOS, or pay via MoMo/card on the website."
  );
}

/** TEST ONLY — activates subscription without real money when PAYMENT_MODE=test. */
export async function confirmTestPayment(
  paymentId: string,
  action: "success" | "fail" = "success"
) {
  const sb = getSupabase();
  const { data, error } = await sb.functions.invoke("test-payment-confirm", {
    body: { payment_id: paymentId, action },
  });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
  return data as {
    confirmed: boolean;
    status: string;
    current_period_end?: string;
    warning?: string;
  };
}

/** Message for a failed delete-account call, in the shop's language. */
export function deleteAccountErrorMessage(parsed: ParsedEdgeError, rw: boolean): string {
  const t = (kin: string, en: string) => (rw ? kin : en);
  switch (parsed.status) {
    case 400:
    case 401:
      return t("PIN siyo. Ongera ugerageze.", "Incorrect PIN. Try again.");
    case 429: {
      const minutes = Math.max(1, Math.ceil((parsed.retryAfterSeconds || 900) / 60));
      return t(
        `Wagerageje PIN inshuro nyinshi. Ongera ugerageze nyuma y'iminota ${minutes}.`,
        `Too many PIN attempts. Try again in ${minutes} minutes.`
      );
    }
    case 403:
      return t("Konti z'abakozi zisibwa na nyiri ubucuruzi.", "Staff accounts are removed by the shop owner.");
    case 409:
      return t("Nta PIN iri kuri iyi konti. Banza usubize PIN.", "No PIN is set for this account. Reset your PIN first.");
    default:
      return t(
        "Gusiba konti ntibyarangiye. Nta kindi cyasibwe; ongera ugerageze.",
        "Account deletion did not finish. Please try again."
      );
  }
}

/** Delete the signed-in owner's account. The server re-checks the owner PIN. */
export async function deleteAccountRemote(pin: string, rw: boolean) {
  const sb = getSupabase();
  const { data, error } = await sb.functions.invoke("delete-account", { body: { pin } });
  if (error) throw new Error(deleteAccountErrorMessage(await parseEdgeError(error), rw));
  if (data?.error || !data?.success) {
    throw new Error(deleteAccountErrorMessage({ message: String(data?.error || "") }, rw));
  }
  return data;
}

/** @deprecated use waitForPaymentConfirmation */
export async function pollUntilActive(
  refresh: () => Promise<unknown>,
  opts?: { attempts?: number; intervalMs?: number }
) {
  const attempts = opts?.attempts ?? 10;
  const intervalMs = opts?.intervalMs ?? 3500;
  for (let i = 0; i < attempts; i++) {
    await new Promise((r) => setTimeout(r, intervalMs));
    await refresh();
  }
}
