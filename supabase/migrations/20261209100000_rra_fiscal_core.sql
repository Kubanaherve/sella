-- ============================================================================
-- RRA EBM fiscalisation core (CIS for VSDC)
--
-- Every shop that sells through SELLA is a taxpayer with its own TIN, branch
-- and VSDC device. This migration stores:
--   * the RRA tax type and item identity of every product,
--   * one VSDC device per shop (public part readable by the shop),
--   * the device's communication key, readable only by the server,
--   * consecutive CIS counters per shop,
--   * every fiscal receipt the VSDC signed, which can never be changed.
--
-- Only the `rra-vsdc` edge function (service role) writes device, counter and
-- receipt rows. Shops and cashiers can read their own.
-- Sources: RRA VSDC API v1.0.5; Technical Specification of CIS for VSDC v1.0.
-- ============================================================================

-- ─── Products ───────────────────────────────────────────────────────────────

ALTER TABLE public.inventory_items
  ADD COLUMN IF NOT EXISTS rra_tax_type TEXT NOT NULL DEFAULT 'B',
  ADD COLUMN IF NOT EXISTS rra_product_type TEXT NOT NULL DEFAULT '2',
  ADD COLUMN IF NOT EXISTS rra_item_class_code TEXT,
  ADD COLUMN IF NOT EXISTS rra_pkg_unit TEXT NOT NULL DEFAULT 'NT',
  ADD COLUMN IF NOT EXISTS rra_qty_unit TEXT,
  ADD COLUMN IF NOT EXISTS rra_origin_country TEXT NOT NULL DEFAULT 'RW',
  ADD COLUMN IF NOT EXISTS rra_item_code TEXT,
  ADD COLUMN IF NOT EXISTS rra_registered_at TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'inventory_items_rra_tax_type_chk') THEN
    ALTER TABLE public.inventory_items
      ADD CONSTRAINT inventory_items_rra_tax_type_chk CHECK (rra_tax_type IN ('A','B','C','D'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'inventory_items_rra_product_type_chk') THEN
    ALTER TABLE public.inventory_items
      ADD CONSTRAINT inventory_items_rra_product_type_chk CHECK (rra_product_type IN ('1','2','3'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'inventory_items_rra_item_class_chk') THEN
    ALTER TABLE public.inventory_items
      ADD CONSTRAINT inventory_items_rra_item_class_chk
      CHECK (rra_item_class_code IS NULL OR rra_item_class_code ~ '^[0-9]{10}$');
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS inventory_items_rra_item_code_uidx
  ON public.inventory_items (user_id, rra_item_code) WHERE rra_item_code IS NOT NULL;

-- The RRA item code is assigned by the server once and never changes. When a
-- product's tax details change, it must be registered with RRA again.
CREATE OR REPLACE FUNCTION public.inventory_items_rra_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' THEN
    IF TG_OP = 'INSERT' THEN
      NEW.rra_item_code := NULL;
      NEW.rra_registered_at := NULL;
    ELSE
      NEW.rra_item_code := OLD.rra_item_code;
      NEW.rra_registered_at := OLD.rra_registered_at;
    END IF;
  END IF;
  IF TG_OP = 'UPDATE' AND (
       NEW.rra_tax_type IS DISTINCT FROM OLD.rra_tax_type
    OR NEW.rra_product_type IS DISTINCT FROM OLD.rra_product_type
    OR NEW.rra_item_class_code IS DISTINCT FROM OLD.rra_item_class_code
    OR NEW.rra_pkg_unit IS DISTINCT FROM OLD.rra_pkg_unit
    OR NEW.rra_qty_unit IS DISTINCT FROM OLD.rra_qty_unit
    OR NEW.item_name IS DISTINCT FROM OLD.item_name
  ) AND NEW.rra_registered_at IS NOT DISTINCT FROM OLD.rra_registered_at THEN
    NEW.rra_registered_at := NULL;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS inventory_items_rra_guard ON public.inventory_items;
CREATE TRIGGER inventory_items_rra_guard
  BEFORE INSERT OR UPDATE ON public.inventory_items
  FOR EACH ROW EXECUTE FUNCTION public.inventory_items_rra_guard();

-- ─── VSDC device per shop ──────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.fiscal_devices (
  user_id UUID PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  environment TEXT NOT NULL DEFAULT 'sandbox' CHECK (environment IN ('sandbox','production')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','suspended')),
  tin TEXT NOT NULL CHECK (tin ~ '^[0-9]{9}$'),
  bhf_id TEXT NOT NULL DEFAULT '00' CHECK (bhf_id ~ '^[0-9]{2}$'),
  dvc_srl_no TEXT NOT NULL CHECK (length(btrim(dvc_srl_no)) BETWEEN 1 AND 100),
  vsdc_base_url TEXT NOT NULL CHECK (vsdc_base_url ~ '^https?://'),
  sdc_id TEXT,
  mrc_no TEXT CHECK (mrc_no IS NULL OR mrc_no ~ '^[A-Z0-9]{11}$'),
  dvc_id TEXT,
  trade_name TEXT,
  address TEXT,
  top_msg TEXT,
  btm_msg TEXT,
  default_item_class_code TEXT CHECK (default_item_class_code IS NULL OR default_item_class_code ~ '^[0-9]{10}$'),
  last_request_dates JSONB NOT NULL DEFAULT '{}'::jsonb,
  initialized_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT fiscal_devices_active_needs_identity
    CHECK (status <> 'active' OR (sdc_id IS NOT NULL AND mrc_no IS NOT NULL AND initialized_at IS NOT NULL))
);

CREATE UNIQUE INDEX IF NOT EXISTS fiscal_devices_tin_branch_uidx ON public.fiscal_devices (tin, bhf_id);

-- Communication key from device initialisation. No policies: service role only.
CREATE TABLE IF NOT EXISTS public.fiscal_device_secrets (
  user_id UUID PRIMARY KEY REFERENCES public.fiscal_devices (user_id) ON DELETE CASCADE,
  cmc_key TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ─── Counters ──────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.fiscal_counters (
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  counter TEXT NOT NULL CHECK (counter IN ('INVOICE','ITEM','STOCK_IO')),
  last_value BIGINT NOT NULL DEFAULT 0 CHECK (last_value >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, counter)
);

CREATE OR REPLACE FUNCTION public.next_fiscal_counter(p_user_id UUID, p_counter TEXT)
RETURNS BIGINT
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  INSERT INTO public.fiscal_counters (user_id, counter, last_value, updated_at)
  VALUES (p_user_id, p_counter, 1, now())
  ON CONFLICT (user_id, counter)
  DO UPDATE SET last_value = public.fiscal_counters.last_value + 1, updated_at = now()
  RETURNING last_value;
$$;

-- Initialisation may report invoices already issued on this device: never go backwards.
CREATE OR REPLACE FUNCTION public.raise_fiscal_counter(p_user_id UUID, p_counter TEXT, p_at_least BIGINT)
RETURNS BIGINT
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  INSERT INTO public.fiscal_counters (user_id, counter, last_value, updated_at)
  VALUES (p_user_id, p_counter, GREATEST(p_at_least, 0), now())
  ON CONFLICT (user_id, counter)
  DO UPDATE SET last_value = GREATEST(public.fiscal_counters.last_value, EXCLUDED.last_value), updated_at = now()
  RETURNING last_value;
$$;

REVOKE ALL ON FUNCTION public.next_fiscal_counter(UUID, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.raise_fiscal_counter(UUID, TEXT, BIGINT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.next_fiscal_counter(UUID, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.raise_fiscal_counter(UUID, TEXT, BIGINT) TO service_role;

-- ─── Fiscal receipts ───────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.fiscal_receipts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  debt_id UUID REFERENCES public.debts (id) ON DELETE RESTRICT,
  receipt_label TEXT NOT NULL CHECK (receipt_label IN ('NS','NR','CS','CR','TS','TR','PS')),
  invc_no BIGINT NOT NULL CHECK (invc_no > 0),
  org_invc_no BIGINT NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','signed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  last_result_cd TEXT,
  last_result_msg TEXT,
  customer_tin TEXT CHECK (customer_tin IS NULL OR customer_tin ~ '^[0-9]{9}$'),
  rcpt_no BIGINT,
  tot_rcpt_no BIGINT,
  intrl_data TEXT,
  rcpt_sign TEXT,
  sdc_id TEXT,
  mrc_no TEXT,
  vsdc_rcpt_pbct_date TEXT,
  request JSONB NOT NULL,
  summary JSONB,
  stock_reported_at TIMESTAMPTZ,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  signed_at TIMESTAMPTZ,
  UNIQUE (user_id, invc_no),
  CONSTRAINT fiscal_receipts_signed_complete CHECK (
    status <> 'signed' OR (
      rcpt_no IS NOT NULL AND tot_rcpt_no IS NOT NULL AND intrl_data IS NOT NULL
      AND rcpt_sign IS NOT NULL AND sdc_id IS NOT NULL AND mrc_no IS NOT NULL
      AND vsdc_rcpt_pbct_date IS NOT NULL AND signed_at IS NOT NULL
    )
  )
);

-- One original normal sale receipt per sale (CIS spec 7.17, 12).
CREATE UNIQUE INDEX IF NOT EXISTS fiscal_receipts_one_ns_per_sale
  ON public.fiscal_receipts (debt_id) WHERE receipt_label = 'NS';
CREATE INDEX IF NOT EXISTS fiscal_receipts_user_created_idx
  ON public.fiscal_receipts (user_id, created_at DESC);

-- A signed receipt is final: no edit, no delete, by anyone.
CREATE OR REPLACE FUNCTION public.fiscal_receipts_immutable()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status = 'signed' THEN RAISE EXCEPTION 'A signed fiscal receipt cannot be deleted'; END IF;
    RETURN OLD;
  END IF;
  IF OLD.status = 'signed' THEN
    IF NEW.stock_reported_at IS DISTINCT FROM OLD.stock_reported_at
       AND (to_jsonb(NEW) - 'stock_reported_at') = (to_jsonb(OLD) - 'stock_reported_at') THEN
      RETURN NEW; -- stock report bookkeeping is the only allowed change
    END IF;
    RAISE EXCEPTION 'A signed fiscal receipt cannot be changed';
  END IF;
  IF NEW.invc_no IS DISTINCT FROM OLD.invc_no OR NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.debt_id IS DISTINCT FROM OLD.debt_id OR NEW.receipt_label IS DISTINCT FROM OLD.receipt_label THEN
    RAISE EXCEPTION 'Fiscal receipt identity cannot be changed';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS fiscal_receipts_immutable ON public.fiscal_receipts;
CREATE TRIGGER fiscal_receipts_immutable
  BEFORE UPDATE OR DELETE ON public.fiscal_receipts
  FOR EACH ROW EXECUTE FUNCTION public.fiscal_receipts_immutable();

-- ─── Row-level security ────────────────────────────────────────────────────

ALTER TABLE public.fiscal_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fiscal_device_secrets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fiscal_counters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fiscal_receipts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS fiscal_devices_shop_read ON public.fiscal_devices;
CREATE POLICY fiscal_devices_shop_read ON public.fiscal_devices
  FOR SELECT TO authenticated
  USING (user_id = public.sella_tenant_owner_id() OR public.is_superadmin());

DROP POLICY IF EXISTS fiscal_counters_shop_read ON public.fiscal_counters;
CREATE POLICY fiscal_counters_shop_read ON public.fiscal_counters
  FOR SELECT TO authenticated
  USING (user_id = public.sella_tenant_owner_id() OR public.is_superadmin());

DROP POLICY IF EXISTS fiscal_receipts_shop_read ON public.fiscal_receipts;
CREATE POLICY fiscal_receipts_shop_read ON public.fiscal_receipts
  FOR SELECT TO authenticated
  USING (user_id = public.sella_tenant_owner_id() OR public.is_superadmin());

REVOKE ALL ON public.fiscal_device_secrets FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.fiscal_devices FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.fiscal_counters FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.fiscal_receipts FROM anon, authenticated;

-- ─── Activation helper (run by the supplier with the values RRA issues) ────

-- Registers or updates a shop's VSDC device. The `rra-vsdc` function then
-- initialises it with RRA and switches it to active.
CREATE OR REPLACE FUNCTION public.admin_register_fiscal_device(
  p_user_id UUID,
  p_tin TEXT,
  p_bhf_id TEXT,
  p_dvc_srl_no TEXT,
  p_vsdc_base_url TEXT,
  p_environment TEXT DEFAULT 'sandbox',
  p_default_item_class_code TEXT DEFAULT NULL,
  p_trade_name TEXT DEFAULT NULL,
  p_address TEXT DEFAULT NULL,
  p_top_msg TEXT DEFAULT NULL,
  p_btm_msg TEXT DEFAULT NULL
)
RETURNS public.fiscal_devices
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_row public.fiscal_devices;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' AND NOT public.is_superadmin() THEN
    RAISE EXCEPTION 'Only the SELLA supplier can register a fiscal device';
  END IF;
  INSERT INTO public.fiscal_devices AS d (
    user_id, tin, bhf_id, dvc_srl_no, vsdc_base_url, environment,
    default_item_class_code, trade_name, address, top_msg, btm_msg, status, updated_at
  ) VALUES (
    p_user_id, btrim(p_tin), btrim(p_bhf_id), btrim(p_dvc_srl_no), rtrim(btrim(p_vsdc_base_url), '/'),
    p_environment, NULLIF(btrim(p_default_item_class_code), ''), p_trade_name, p_address, p_top_msg, p_btm_msg,
    'pending', now()
  )
  ON CONFLICT (user_id) DO UPDATE SET
    tin = EXCLUDED.tin,
    bhf_id = EXCLUDED.bhf_id,
    dvc_srl_no = EXCLUDED.dvc_srl_no,
    vsdc_base_url = EXCLUDED.vsdc_base_url,
    environment = EXCLUDED.environment,
    default_item_class_code = COALESCE(EXCLUDED.default_item_class_code, d.default_item_class_code),
    trade_name = COALESCE(EXCLUDED.trade_name, d.trade_name),
    address = COALESCE(EXCLUDED.address, d.address),
    top_msg = COALESCE(EXCLUDED.top_msg, d.top_msg),
    btm_msg = COALESCE(EXCLUDED.btm_msg, d.btm_msg),
    status = 'pending',
    updated_at = now()
  RETURNING * INTO v_row;
  RETURN v_row;
END $$;

REVOKE ALL ON FUNCTION public.admin_register_fiscal_device(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_register_fiscal_device(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
