-- Direct MTN MoMo Collection API payments (no aggregator).
-- Settled only from MTN's own status API (payment-status / mtn-momo-callback).

ALTER TABLE public.subscription_payments
  DROP CONSTRAINT IF EXISTS subscription_payments_payment_method_check;

ALTER TABLE public.subscription_payments
  ADD CONSTRAINT subscription_payments_payment_method_check
  CHECK (payment_method IN (
    'momo_paypack',
    'airtel_paypack',
    'momo_manual',
    'airtel_manual',
    'bank_transfer',
    'apple_iap',
    'google_play',
    'card_flutterwave',
    'momo_flutterwave',
    'airtel_flutterwave',
    'mtn_momo'
  ));

-- The callback and the status poll look payments up by MTN's X-Reference-Id.
CREATE INDEX IF NOT EXISTS subscription_payments_external_tx_idx
  ON public.subscription_payments (external_transaction_id)
  WHERE external_transaction_id IS NOT NULL;
