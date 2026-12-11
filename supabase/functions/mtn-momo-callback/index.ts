/**
 * MTN MoMo requesttopay callback (X-Callback-Url).
 *
 * MTN does not sign callbacks, so the body is never trusted: it only tells us
 * which payment to re-check. settleMtnPayment asks MTN's status API with our
 * own credentials and unlocks the plan only when MTN says SUCCESSFUL for the
 * exact amount, currency and reference. This also settles payments when the
 * shop owner closed the app before approving.
 */
import { corsHeaders, json } from "../_shared/cors.ts";
import { adminClient } from "../_shared/supabaseAdmin.ts";
import { logWebhook } from "../_shared/paymentProviders.ts";
import { settleMtnPayment } from "../_shared/mtnMomo.ts";

const MAX_BODY_BYTES = 64 * 1024;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  // MTN sends PUT for requesttopay callbacks; accept POST as well.
  if (req.method !== "PUT" && req.method !== "POST") {
    return json({ error: "Method not allowed" }, 405);
  }

  try {
    const raw = await req.text();
    if (raw.length > MAX_BODY_BYTES) return json({ error: "Payload too large" }, 413);
    let body: Record<string, unknown> = {};
    try {
      body = raw ? JSON.parse(raw) : {};
    } catch {
      return json({ error: "Invalid JSON" }, 400);
    }

    // Our own reference (externalId) or MTN's X-Reference-Id.
    const externalId = String(body.externalId || "").trim();
    const xRef = String(body.referenceId || req.headers.get("x-reference-id") || "").trim();
    if (!externalId && !xRef) return json({ error: "Missing reference" }, 400);

    const sb = adminClient();
    let q = sb
      .from("subscription_payments")
      .select("*")
      .eq("payment_method", "mtn_momo");
    q = externalId ? q.eq("reference_id", externalId) : q.eq("external_transaction_id", xRef);
    const { data: payment } = await q.maybeSingle();

    await logWebhook(sb, {
      provider: "mtn_momo",
      event_type: "callback",
      external_ref: payment?.external_transaction_id || xRef || null,
      payment_id: payment?.id || null,
      // Unsigned by design; settlement below re-checks with MTN.
      signature_valid: null,
      payload: {
        externalId,
        status: body.status ?? null,
        amount: body.amount ?? null,
        currency: body.currency ?? null,
        financialTransactionId: body.financialTransactionId ?? null,
      },
      processed: Boolean(payment),
    });

    if (!payment) return json({ ok: true, missing: true });
    if (payment.status !== "pending") return json({ ok: true, status: payment.status });

    const outcome = await settleMtnPayment(sb, payment);
    return json({ ok: true, state: outcome.state });
  } catch (e) {
    console.error(e);
    // 500 lets MTN retry the callback.
    return json({ error: "Callback failed" }, 500);
  }
});
