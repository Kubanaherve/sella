-- RRA CIS for VSDC: every receipt type, daily reports, purchases and imports.
--
-- * Refund (NR), copy (CS/CR), training (TS/TR) and proforma (PS) receipts are
--   kept in fiscal_receipts next to normal sales (NS). Training and proforma
--   receipts carry no digital signature (CIS spec 6.3.6), so only NS/NR/CS/CR
--   must have internal data and a signature to count as signed.
-- * Each refund keeps its log-book entry: reason, description, recipient
--   (CIS spec 14).
-- * Z daily reports are numbered, stored and final (CIS spec 19).
-- * Purchases and imports received from RRA are logged once each.
--
-- Only the `rra-vsdc` edge function (service role) writes these tables.

-- ─── Counters ──────────────────────────────────────────────────────────────

ALTER TABLE public.fiscal_counters DROP CONSTRAINT IF EXISTS fiscal_counters_counter_check;
ALTER TABLE public.fiscal_counters ADD CONSTRAINT fiscal_counters_counter_check
  CHECK (counter IN ('INVOICE','ITEM','STOCK_IO','PURCHASE','Z_REPORT'));

-- ─── Device: RRA code tables ───────────────────────────────────────────────

ALTER TABLE public.fiscal_devices ADD COLUMN IF NOT EXISTS codes JSONB;
ALTER TABLE public.fiscal_devices ADD COLUMN IF NOT EXISTS codes_synced_at TIMESTAMPTZ;
-- Imports and purchases RRA sent that the owner has not decided yet: the request
-- date only moves forward, so undecided items are kept here between requests.
ALTER TABLE public.fiscal_devices ADD COLUMN IF NOT EXISTS pending_imports JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.fiscal_devices ADD COLUMN IF NOT EXISTS pending_purchases JSONB NOT NULL DEFAULT '[]'::jsonb;

-- ─── Receipts ──────────────────────────────────────────────────────────────

ALTER TABLE public.fiscal_receipts ADD COLUMN IF NOT EXISTS org_receipt_id UUID REFERENCES public.fiscal_receipts (id) ON DELETE RESTRICT;
ALTER TABLE public.fiscal_receipts ADD COLUMN IF NOT EXISTS refund_id UUID REFERENCES public.sale_refunds (id) ON DELETE RESTRICT;
ALTER TABLE public.fiscal_receipts ADD COLUMN IF NOT EXISTS refund_log JSONB;

ALTER TABLE public.fiscal_receipts DROP CONSTRAINT IF EXISTS fiscal_receipts_signed_complete;
ALTER TABLE public.fiscal_receipts ADD CONSTRAINT fiscal_receipts_signed_complete CHECK (
  status <> 'signed' OR (
    rcpt_no IS NOT NULL AND tot_rcpt_no IS NOT NULL AND sdc_id IS NOT NULL AND mrc_no IS NOT NULL
    AND vsdc_rcpt_pbct_date IS NOT NULL AND signed_at IS NOT NULL
    AND (receipt_label IN ('TS','TR','PS') OR (intrl_data IS NOT NULL AND rcpt_sign IS NOT NULL))
  )
);

-- A refund receipt always points at the signed sale it refunds, with its log entry.
ALTER TABLE public.fiscal_receipts DROP CONSTRAINT IF EXISTS fiscal_receipts_refund_has_origin;
ALTER TABLE public.fiscal_receipts ADD CONSTRAINT fiscal_receipts_refund_has_origin CHECK (
  receipt_label NOT IN ('NR','TR','CS','CR') OR (org_receipt_id IS NOT NULL AND org_invc_no > 0)
);
ALTER TABLE public.fiscal_receipts DROP CONSTRAINT IF EXISTS fiscal_receipts_refund_logged;
ALTER TABLE public.fiscal_receipts ADD CONSTRAINT fiscal_receipts_refund_logged CHECK (
  receipt_label <> 'NR' OR refund_log IS NOT NULL
);

CREATE INDEX IF NOT EXISTS fiscal_receipts_origin_idx ON public.fiscal_receipts (org_receipt_id);
CREATE INDEX IF NOT EXISTS fiscal_receipts_user_label_idx ON public.fiscal_receipts (user_id, receipt_label, created_at DESC);

-- ─── Z daily reports ───────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.fiscal_z_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  z_no BIGINT NOT NULL CHECK (z_no > 0),
  period_start TIMESTAMPTZ,
  period_end TIMESTAMPTZ NOT NULL,
  report JSONB NOT NULL,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, z_no)
);
CREATE INDEX IF NOT EXISTS fiscal_z_reports_user_end_idx ON public.fiscal_z_reports (user_id, period_end DESC);

CREATE OR REPLACE FUNCTION public.fiscal_z_reports_final()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'A Z report is a business record and cannot be changed or deleted';
END $$;

DROP TRIGGER IF EXISTS fiscal_z_reports_final ON public.fiscal_z_reports;
CREATE TRIGGER fiscal_z_reports_final
  BEFORE UPDATE OR DELETE ON public.fiscal_z_reports
  FOR EACH ROW EXECUTE FUNCTION public.fiscal_z_reports_final();

-- ─── Purchases and imports from RRA ────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.fiscal_purchases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  invc_no BIGINT NOT NULL CHECK (invc_no > 0),
  spplr_tin TEXT,
  spplr_nm TEXT,
  spplr_invc_no BIGINT,
  prc_ord_cd TEXT,
  status TEXT NOT NULL CHECK (status IN ('02','04')),
  request JSONB NOT NULL,
  result_cd TEXT,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, invc_no)
);
CREATE UNIQUE INDEX IF NOT EXISTS fiscal_purchases_once_idx
  ON public.fiscal_purchases (user_id, spplr_tin, spplr_invc_no) WHERE spplr_invc_no IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.fiscal_imports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  task_cd TEXT NOT NULL,
  dcl_de TEXT NOT NULL,
  item_seq INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('3','4')),
  inventory_item_id UUID REFERENCES public.inventory_items (id) ON DELETE SET NULL,
  request JSONB NOT NULL,
  result_cd TEXT,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, task_cd, item_seq)
);

-- ─── Row-level security: shop and supplier read, server writes ─────────────

ALTER TABLE public.fiscal_z_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fiscal_purchases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fiscal_imports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS fiscal_z_reports_shop_read ON public.fiscal_z_reports;
CREATE POLICY fiscal_z_reports_shop_read ON public.fiscal_z_reports
  FOR SELECT TO authenticated
  USING (user_id = public.sella_tenant_owner_id() OR public.is_superadmin());

DROP POLICY IF EXISTS fiscal_purchases_shop_read ON public.fiscal_purchases;
CREATE POLICY fiscal_purchases_shop_read ON public.fiscal_purchases
  FOR SELECT TO authenticated
  USING (user_id = public.sella_tenant_owner_id() OR public.is_superadmin());

DROP POLICY IF EXISTS fiscal_imports_shop_read ON public.fiscal_imports;
CREATE POLICY fiscal_imports_shop_read ON public.fiscal_imports
  FOR SELECT TO authenticated
  USING (user_id = public.sella_tenant_owner_id() OR public.is_superadmin());

REVOKE INSERT, UPDATE, DELETE ON public.fiscal_z_reports FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.fiscal_purchases FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.fiscal_imports FROM anon, authenticated;

NOTIFY pgrst, 'reload schema';
