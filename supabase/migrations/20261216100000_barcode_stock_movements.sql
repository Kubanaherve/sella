-- Barcode scanning and stock receiving (2026-12-16)
--
-- 1. inventory_items.barcode_format: the symbology the code was read as
--    (EAN-13, Code 128, QR …) or 'manual' when typed. The barcode value itself
--    is stored as read.
-- 2. One product per barcode per shop, counting a 12-digit UPC-A and the same
--    code as a 13-digit EAN-13 (leading 0) as one barcode. Added only when the
--    shop data has no such pair already (never fails on existing data).
-- 3. inventory_movements: append-only stock history (received, counted,
--    damaged, returned, corrected). Shops read their own rows; nobody can
--    edit or delete them through the API.
-- 4. adjust_stock(payload): the only way to write a movement. Locks the
--    product row, changes quantity atomically and records the movement in the
--    same transaction. client_ref makes it idempotent, so an offline retry or a
--    double tap never counts stock twice. Owner accounts only, matching the
--    inventory_items RLS (cashier accounts have read-only stock).

ALTER TABLE public.inventory_items ADD COLUMN IF NOT EXISTS barcode_format TEXT;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'inventory_items_barcode_format_chk') THEN
    ALTER TABLE public.inventory_items
      ADD CONSTRAINT inventory_items_barcode_format_chk
      CHECK (barcode_format IS NULL OR barcode_format IN
        ('ean_13','ean_8','upc_a','upc_e','code_128','code_39','itf','qr_code','manual'));
  END IF;
END $$;

-- Lookup key: trimmed, lower-case, and UPC-A widened to EAN-13.
CREATE OR REPLACE FUNCTION public.sella_barcode_key(p TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path = pg_catalog
AS $$
  SELECT CASE
    WHEN p IS NULL OR btrim(p) = '' THEN NULL
    WHEN btrim(p) ~ '^[0-9]{12}$' THEN '0' || btrim(p)
    ELSE lower(btrim(p))
  END
$$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_indexes WHERE indexname = 'inventory_items_user_barcode_key_uidx')
     AND NOT EXISTS (
       SELECT 1 FROM public.inventory_items
       WHERE public.sella_barcode_key(barcode) IS NOT NULL
       GROUP BY user_id, public.sella_barcode_key(barcode)
       HAVING count(*) > 1
     ) THEN
    CREATE UNIQUE INDEX inventory_items_user_barcode_key_uidx
      ON public.inventory_items (user_id, public.sella_barcode_key(barcode))
      WHERE public.sella_barcode_key(barcode) IS NOT NULL;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.inventory_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  -- Kept when the product is deleted, so the history stays readable.
  item_id UUID REFERENCES public.inventory_items (id) ON DELETE SET NULL,
  item_name TEXT NOT NULL CHECK (length(btrim(item_name)) BETWEEN 1 AND 200),
  reason TEXT NOT NULL CHECK (reason IN ('receive','count','damage','return','correction')),
  delta INTEGER NOT NULL,
  qty_before INTEGER NOT NULL CHECK (qty_before >= 0),
  qty_after INTEGER NOT NULL CHECK (qty_after >= 0),
  unit_cost NUMERIC(12,2) CHECK (unit_cost IS NULL OR unit_cost >= 0),
  note TEXT CHECK (note IS NULL OR length(note) <= 300),
  client_ref TEXT NOT NULL CHECK (length(client_ref) BETWEEN 8 AND 100),
  actor_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT inventory_movements_delta_matches CHECK (qty_after = qty_before + delta),
  CONSTRAINT inventory_movements_once UNIQUE (user_id, client_ref)
);

CREATE INDEX IF NOT EXISTS inventory_movements_item_idx
  ON public.inventory_movements (user_id, item_id, created_at DESC);

ALTER TABLE public.inventory_movements ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS inventory_movements_owner_read ON public.inventory_movements;
CREATE POLICY inventory_movements_owner_read ON public.inventory_movements
  FOR SELECT USING (auth.uid() = user_id);
REVOKE ALL ON public.inventory_movements FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.inventory_movements FROM authenticated;
GRANT SELECT ON public.inventory_movements TO authenticated;

CREATE OR REPLACE FUNCTION public.adjust_stock(p_payload JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_ref TEXT := btrim(COALESCE(p_payload->>'client_ref', ''));
  v_reason TEXT := COALESCE(NULLIF(btrim(p_payload->>'reason'), ''), 'receive');
  v_mode TEXT := COALESCE(NULLIF(btrim(p_payload->>'mode'), ''), 'add');
  v_note TEXT := NULLIF(btrim(COALESCE(p_payload->>'note', '')), '');
  v_item_id UUID;
  v_qty NUMERIC;
  v_cost NUMERIC;
  v_inv public.inventory_items%ROWTYPE;
  v_prev public.inventory_movements%ROWTYPE;
  v_after INTEGER;
  v_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Sign in again (not authenticated)' USING ERRCODE = '42501';
  END IF;
  IF length(v_ref) NOT BETWEEN 8 AND 100 THEN
    RAISE EXCEPTION 'invalid client_ref' USING ERRCODE = '22023';
  END IF;

  -- One writer per (shop, client_ref): a retry waits, then sees the first result.
  PERFORM pg_advisory_xact_lock(hashtextextended(v_uid::text || ':stock:' || v_ref, 0));
  SELECT * INTO v_prev FROM public.inventory_movements WHERE user_id = v_uid AND client_ref = v_ref;
  IF FOUND THEN
    RETURN jsonb_build_object('movement_id', v_prev.id, 'item_id', v_prev.item_id,
      'quantity', v_prev.qty_after, 'delta', v_prev.delta, 'replay', true);
  END IF;

  IF v_reason NOT IN ('receive','count','damage','return','correction') THEN
    RAISE EXCEPTION 'invalid reason' USING ERRCODE = '22023';
  END IF;
  IF v_mode NOT IN ('add','set') THEN
    RAISE EXCEPTION 'invalid mode' USING ERRCODE = '22023';
  END IF;
  IF v_note IS NOT NULL AND length(v_note) > 300 THEN v_note := left(v_note, 300); END IF;

  BEGIN
    v_item_id := (p_payload->>'item_id')::uuid;
    v_qty := (p_payload->>'quantity')::numeric;
    v_cost := NULLIF(p_payload->>'unit_cost', '')::numeric;
  EXCEPTION WHEN others THEN
    RAISE EXCEPTION 'invalid stock adjustment' USING ERRCODE = '22023';
  END;
  IF v_item_id IS NULL OR v_qty IS NULL OR v_qty <> trunc(v_qty) OR abs(v_qty) > 1000000 THEN
    RAISE EXCEPTION 'Umubare ntukwiye (invalid quantity)' USING ERRCODE = '22023';
  END IF;
  IF (v_mode = 'add' AND v_qty = 0) OR (v_mode = 'set' AND v_qty < 0) THEN
    RAISE EXCEPTION 'Umubare ntukwiye (invalid quantity)' USING ERRCODE = '22023';
  END IF;
  IF v_cost IS NOT NULL AND (v_cost < 0 OR v_cost > 1000000000) THEN
    RAISE EXCEPTION 'invalid unit cost' USING ERRCODE = '22023';
  END IF;

  -- Owner only (same rule as inventory_items RLS), row locked against a sale.
  SELECT * INTO v_inv FROM public.inventory_items
  WHERE id = v_item_id AND user_id = v_uid
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Igicuruzwa ntabwo kibonetse (item not found)' USING ERRCODE = 'P0002';
  END IF;

  v_after := CASE WHEN v_mode = 'set' THEN v_qty::integer ELSE v_inv.quantity + v_qty::integer END;
  IF v_after < 0 THEN
    RAISE EXCEPTION 'Ububiko ntibuhagije kuri % (has %, needs %)', v_inv.item_name, v_inv.quantity, -v_qty
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.inventory_items
  SET quantity = v_after,
      cost_price = CASE WHEN v_reason = 'receive' AND v_cost IS NOT NULL THEN v_cost ELSE cost_price END,
      updated_at = now()
  WHERE id = v_item_id;

  INSERT INTO public.inventory_movements
    (user_id, item_id, item_name, reason, delta, qty_before, qty_after, unit_cost, note, client_ref, actor_id)
  VALUES
    (v_uid, v_item_id, v_inv.item_name, v_reason, v_after - v_inv.quantity, v_inv.quantity, v_after,
     v_cost, v_note, v_ref, v_uid)
  RETURNING id INTO v_id;

  RETURN jsonb_build_object('movement_id', v_id, 'item_id', v_item_id, 'quantity', v_after,
    'delta', v_after - v_inv.quantity, 'replay', false);
END $$;

REVOKE ALL ON FUNCTION public.adjust_stock(JSONB) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.adjust_stock(JSONB) FROM anon;
GRANT EXECUTE ON FUNCTION public.adjust_stock(JSONB) TO authenticated;

-- ── Demo shops ──────────────────────────────────────────────────────────────
-- A demo shop is an ordinary shop flagged is_demo. Only an EMPTY shop can be
-- flagged (so real business data can never end up in one), the flag can never
-- be cleared, and reset_demo_shop() refuses every shop that is not flagged.

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.profiles_guard_demo_flag()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.is_demo AND COALESCE(current_setting('sella.demo_flag', true), '') <> 'on' THEN
      NEW.is_demo := false;
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.is_demo IS DISTINCT FROM OLD.is_demo THEN
    IF OLD.is_demo THEN
      RAISE EXCEPTION 'A demo shop stays a demo shop' USING ERRCODE = '42501';
    END IF;
    IF COALESCE(current_setting('sella.demo_flag', true), '') <> 'on' THEN
      RAISE EXCEPTION 'Use mark_shop_as_demo()' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS profiles_guard_demo_flag ON public.profiles;
CREATE TRIGGER profiles_guard_demo_flag
  BEFORE INSERT OR UPDATE OF is_demo ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.profiles_guard_demo_flag();

CREATE OR REPLACE FUNCTION public.mark_shop_as_demo()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE user_id = v_uid) THEN
    RAISE EXCEPTION 'shop not found' USING ERRCODE = 'P0002';
  END IF;
  IF EXISTS (SELECT 1 FROM public.profiles WHERE user_id = v_uid AND is_demo) THEN
    RETURN jsonb_build_object('is_demo', true);
  END IF;
  IF EXISTS (SELECT 1 FROM public.inventory_items WHERE user_id = v_uid)
     OR EXISTS (SELECT 1 FROM public.sales WHERE user_id = v_uid)
     OR EXISTS (SELECT 1 FROM public.debts WHERE user_id = v_uid)
     OR EXISTS (SELECT 1 FROM public.clients WHERE user_id = v_uid)
     OR EXISTS (SELECT 1 FROM public.payments WHERE user_id = v_uid)
     OR EXISTS (SELECT 1 FROM public.fiscal_devices WHERE user_id = v_uid) THEN
    RAISE EXCEPTION 'Only an empty shop can become a demo shop' USING ERRCODE = '22023';
  END IF;
  PERFORM set_config('sella.demo_flag', 'on', true);
  UPDATE public.profiles SET is_demo = true WHERE user_id = v_uid;
  PERFORM set_config('sella.demo_flag', 'off', true);
  RETURN jsonb_build_object('is_demo', true);
END $$;

CREATE OR REPLACE FUNCTION public.reset_demo_shop()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_items INT;
  v_sales INT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE user_id = v_uid AND is_demo) THEN
    RAISE EXCEPTION 'Only a demo shop can be reset' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (SELECT 1 FROM public.fiscal_receipts WHERE user_id = v_uid) THEN
    RAISE EXCEPTION 'This shop has RRA receipts and cannot be reset' USING ERRCODE = '42501';
  END IF;

  -- Children first; every statement is limited to this shop.
  DELETE FROM public.sale_refunds WHERE user_id = v_uid;
  DELETE FROM public.payments WHERE user_id = v_uid;
  DELETE FROM public.sales WHERE user_id = v_uid;
  GET DIAGNOSTICS v_sales = ROW_COUNT;
  DELETE FROM public.debt_items WHERE user_id = v_uid;
  DELETE FROM public.debts WHERE user_id = v_uid;
  DELETE FROM public.clients WHERE user_id = v_uid;
  DELETE FROM public.marketplace_orders WHERE user_id = v_uid;
  DELETE FROM public.inventory_movements WHERE user_id = v_uid;
  DELETE FROM public.inventory_items WHERE user_id = v_uid;
  GET DIAGNOSTICS v_items = ROW_COUNT;
  DELETE FROM public.pos_idempotency_keys WHERE user_id = v_uid;
  RETURN jsonb_build_object('reset', true, 'products', v_items, 'sale_lines', v_sales);
END $$;

REVOKE ALL ON FUNCTION public.mark_shop_as_demo() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.reset_demo_shop() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_shop_as_demo() TO authenticated;
GRANT EXECUTE ON FUNCTION public.reset_demo_shop() TO authenticated;
