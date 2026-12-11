-- ============================================================================
-- Billing documents for Sella subscription payments
--
-- Every payment the server confirms gets one invoice number and one receipt
-- number. The database assigns them once, at the moment a payment first
-- becomes 'completed', and never changes them afterwards. Pending, failed and
-- cancelled payments get none, so they can never be printed as paid.
--
-- The PDFs themselves are drawn in the customer's browser from these rows
-- (no email, no file storage), so a shop can download them again at any time
-- from Billing without contacting support.
-- ============================================================================

ALTER TABLE public.subscription_payments
  ADD COLUMN IF NOT EXISTS invoice_number TEXT,
  ADD COLUMN IF NOT EXISTS receipt_number TEXT,
  ADD COLUMN IF NOT EXISTS documents_issued_at TIMESTAMPTZ;

CREATE UNIQUE INDEX IF NOT EXISTS subscription_payments_invoice_number_uidx
  ON public.subscription_payments (invoice_number) WHERE invoice_number IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS subscription_payments_receipt_number_uidx
  ON public.subscription_payments (receipt_number) WHERE receipt_number IS NOT NULL;
CREATE INDEX IF NOT EXISTS subscription_payments_user_issued_idx
  ON public.subscription_payments (user_id, documents_issued_at DESC);

CREATE SEQUENCE IF NOT EXISTS public.sella_invoice_number_seq;
CREATE SEQUENCE IF NOT EXISTS public.sella_receipt_number_seq;
REVOKE ALL ON SEQUENCE public.sella_invoice_number_seq FROM PUBLIC;
REVOKE ALL ON SEQUENCE public.sella_receipt_number_seq FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'REVOKE ALL ON SEQUENCE public.sella_invoice_number_seq, public.sella_receipt_number_seq FROM anon';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    EXECUTE 'REVOKE ALL ON SEQUENCE public.sella_invoice_number_seq, public.sella_receipt_number_seq FROM authenticated';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    EXECUTE 'GRANT USAGE ON SEQUENCE public.sella_invoice_number_seq, public.sella_receipt_number_seq TO service_role';
  END IF;
END $$;

-- Numbers already-confirmed payments in the order they were confirmed.
DO $$
DECLARE
  r RECORD;
  issued TIMESTAMPTZ;
BEGIN
  FOR r IN
    SELECT id, COALESCE(verified_at, created_at) AS at
    FROM public.subscription_payments
    WHERE status = 'completed' AND receipt_number IS NULL
    ORDER BY COALESCE(verified_at, created_at), id
  LOOP
    issued := r.at;
    UPDATE public.subscription_payments
    SET documents_issued_at = issued,
        invoice_number = 'INV-' || to_char(issued AT TIME ZONE 'Africa/Kigali', 'YYYY') || '-'
          || lpad(nextval('public.sella_invoice_number_seq')::text, 6, '0'),
        receipt_number = 'RCT-' || to_char(issued AT TIME ZONE 'Africa/Kigali', 'YYYY') || '-'
          || lpad(nextval('public.sella_receipt_number_seq')::text, 6, '0')
    WHERE id = r.id;
  END LOOP;
END $$;

-- Runs as the caller (SECURITY INVOKER) so it can tell a signed-in shop
-- (role anon/authenticated) from the server (service_role or the owner).
CREATE OR REPLACE FUNCTION public.sella_subscription_payment_guard()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated') THEN
    IF TG_OP = 'INSERT' THEN
      -- A shop may record a pending payment, never its document numbers.
      NEW.invoice_number := NULL;
      NEW.receipt_number := NULL;
      NEW.documents_issued_at := NULL;
      RETURN NEW;
    END IF;
    -- A shop may only attach a proof-of-payment image to its own pending
    -- payment. Amount, plan, method, status and references are the server's.
    IF ROW(NEW.user_id, NEW.amount, NEW.currency, NEW.plan_tier, NEW.product_plan,
           NEW.payment_method, NEW.status, NEW.reference_id, NEW.external_transaction_id,
           NEW.verified_by, NEW.verified_at, NEW.applied_period_end, NEW.admin_notes,
           NEW.created_at, NEW.invoice_number, NEW.receipt_number, NEW.documents_issued_at)
       IS DISTINCT FROM
       ROW(OLD.user_id, OLD.amount, OLD.currency, OLD.plan_tier, OLD.product_plan,
           OLD.payment_method, OLD.status, OLD.reference_id, OLD.external_transaction_id,
           OLD.verified_by, OLD.verified_at, OLD.applied_period_end, OLD.admin_notes,
           OLD.created_at, OLD.invoice_number, OLD.receipt_number, OLD.documents_issued_at)
    THEN
      RAISE EXCEPTION 'Only the proof of payment can be changed on a pending payment'
        USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  -- Server side. Numbers, once given, never change (a refund keeps them; the
  -- status shows the payment was reversed).
  IF TG_OP = 'UPDATE' AND OLD.receipt_number IS NOT NULL THEN
    NEW.invoice_number := OLD.invoice_number;
    NEW.receipt_number := OLD.receipt_number;
    NEW.documents_issued_at := OLD.documents_issued_at;
    RETURN NEW;
  END IF;

  IF NEW.status = 'completed' THEN
    NEW.documents_issued_at := COALESCE(NEW.verified_at, now());
    NEW.invoice_number := 'INV-' || to_char(NEW.documents_issued_at AT TIME ZONE 'Africa/Kigali', 'YYYY')
      || '-' || lpad(nextval('public.sella_invoice_number_seq')::text, 6, '0');
    NEW.receipt_number := 'RCT-' || to_char(NEW.documents_issued_at AT TIME ZONE 'Africa/Kigali', 'YYYY')
      || '-' || lpad(nextval('public.sella_receipt_number_seq')::text, 6, '0');
  ELSE
    NEW.invoice_number := NULL;
    NEW.receipt_number := NULL;
    NEW.documents_issued_at := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS subscription_payments_guard ON public.subscription_payments;
CREATE TRIGGER subscription_payments_guard
  BEFORE INSERT OR UPDATE ON public.subscription_payments
  FOR EACH ROW EXECUTE FUNCTION public.sella_subscription_payment_guard();

-- The signed-in owner's billing history: every payment with its status, and
-- for confirmed payments the invoice/receipt numbers and the billing period.
-- SECURITY INVOKER: row-level security still applies, and the explicit
-- user_id filter keeps even a super-admin to their own records here.
-- Staff logins have no payments of their own, so they get an empty list.
CREATE OR REPLACE FUNCTION public.list_my_billing_history(
  p_from DATE DEFAULT NULL,
  p_to DATE DEFAULT NULL,
  p_payment_id UUID DEFAULT NULL
)
RETURNS TABLE (
  payment_id UUID,
  status TEXT,
  amount NUMERIC,
  currency TEXT,
  plan_tier TEXT,
  product_plan TEXT,
  payment_method TEXT,
  transaction_reference TEXT,
  created_at TIMESTAMPTZ,
  paid_at TIMESTAMPTZ,
  invoice_number TEXT,
  receipt_number TEXT,
  documents_issued_at TIMESTAMPTZ,
  period_start TIMESTAMPTZ,
  period_end TIMESTAMPTZ,
  customer_business_name TEXT,
  customer_owner_name TEXT,
  customer_phone TEXT,
  customer_email TEXT
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  WITH mine AS (
    SELECT sp.*,
      CASE sp.plan_tier WHEN 'annual' THEN 365 WHEN 'lifetime' THEN NULL ELSE 30 END AS days
    FROM public.subscription_payments sp
    WHERE sp.user_id = auth.uid()
      AND (p_payment_id IS NULL OR sp.id = p_payment_id)
      AND (p_from IS NULL OR (COALESCE(sp.documents_issued_at, sp.created_at) AT TIME ZONE 'Africa/Kigali')::date >= p_from)
      AND (p_to IS NULL OR (COALESCE(sp.documents_issued_at, sp.created_at) AT TIME ZONE 'Africa/Kigali')::date <= p_to)
  )
  SELECT
    m.id,
    m.status,
    m.amount,
    m.currency,
    m.plan_tier,
    m.product_plan,
    m.payment_method,
    COALESCE(NULLIF(m.external_transaction_id, ''), m.reference_id),
    m.created_at,
    CASE WHEN m.receipt_number IS NOT NULL THEN COALESCE(m.verified_at, m.documents_issued_at) END,
    m.invoice_number,
    m.receipt_number,
    m.documents_issued_at,
    CASE
      WHEN m.receipt_number IS NULL OR m.days IS NULL THEN NULL
      WHEN m.applied_period_end IS NOT NULL THEN m.applied_period_end - make_interval(days => m.days)
      ELSE m.documents_issued_at
    END,
    CASE
      WHEN m.receipt_number IS NULL OR m.days IS NULL THEN NULL
      ELSE COALESCE(m.applied_period_end, m.documents_issued_at + make_interval(days => m.days))
    END,
    p.business_name,
    p.owner_name,
    p.phone,
    p.email
  FROM mine m
  LEFT JOIN public.profiles p ON p.user_id = m.user_id
  ORDER BY COALESCE(m.documents_issued_at, m.created_at) DESC
  LIMIT 500;
$$;

REVOKE ALL ON FUNCTION public.list_my_billing_history(DATE, DATE, UUID) FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'REVOKE ALL ON FUNCTION public.list_my_billing_history(DATE, DATE, UUID) FROM anon';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.list_my_billing_history(DATE, DATE, UUID) TO authenticated';
  END IF;
END $$;
