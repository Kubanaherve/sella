-- NOT APPLIED. Review, apply to staging, then to production with approval.
--
-- Close cross-shop reads opened for the marketplace.
-- Shops keep their own sales, debts, inventory, and staff.
-- Public browsing uses security-definer functions that return storefront
-- columns only (no cost, PIN, national ID, or is_superadmin).

-- Shops must not insert an active/pro subscription for themselves.
DROP POLICY IF EXISTS user_subs_insert ON public.user_subscriptions;
CREATE POLICY user_subs_insert ON public.user_subscriptions
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND status = 'trialing'
    AND plan_tier = 'trial'
    AND COALESCE(is_pro, false) = false
    AND COALESCE(auth.jwt() -> 'app_metadata' ->> 'role', '') IS DISTINCT FROM 'cashier'
  );

DROP POLICY IF EXISTS inventory_items_marketplace_browse ON public.inventory_items;
DROP POLICY IF EXISTS profiles_marketplace_browse ON public.profiles;
DROP POLICY IF EXISTS marketplace_orders_public_insert ON public.marketplace_orders;
DROP POLICY IF EXISTS marketplace_orders_public_read ON public.marketplace_orders;
DROP POLICY IF EXISTS marketplace_order_items_all ON public.marketplace_order_items;

DROP POLICY IF EXISTS marketplace_orders_cashier_read ON public.marketplace_orders;
CREATE POLICY marketplace_orders_cashier_read ON public.marketplace_orders
  FOR SELECT
  TO authenticated
  USING (
    user_id = public.sella_tenant_owner_id()
    AND auth.uid() IS DISTINCT FROM user_id
  );

DROP POLICY IF EXISTS marketplace_order_items_tenant_read ON public.marketplace_order_items;
CREATE POLICY marketplace_order_items_tenant_read ON public.marketplace_order_items
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.marketplace_orders o
      WHERE o.id = marketplace_order_items.order_id
        AND (
          o.user_id = auth.uid()
          OR (
            o.user_id = public.sella_tenant_owner_id()
            AND auth.uid() IS DISTINCT FROM o.user_id
          )
        )
    )
  );

DROP POLICY IF EXISTS marketplace_order_items_owner_write ON public.marketplace_order_items;
CREATE POLICY marketplace_order_items_owner_write ON public.marketplace_order_items
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.marketplace_orders o
      WHERE o.id = marketplace_order_items.order_id
        AND o.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.marketplace_orders o
      WHERE o.id = marketplace_order_items.order_id
        AND o.user_id = auth.uid()
    )
  );

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'inventory_items_quantity_nonnegative'
      AND conrelid = 'public.inventory_items'::regclass
  ) THEN
    UPDATE public.inventory_items SET quantity = 0 WHERE quantity < 0;
    ALTER TABLE public.inventory_items
      ADD CONSTRAINT inventory_items_quantity_nonnegative CHECK (quantity >= 0);
  END IF;
END $$;

ALTER TABLE public.subscription_payments
  ADD COLUMN IF NOT EXISTS applied_period_end TIMESTAMPTZ;

ALTER TABLE public.user_subscriptions
  ADD COLUMN IF NOT EXISTS last_payment_id UUID;

CREATE OR REPLACE FUNCTION public.list_marketplace_catalog()
RETURNS TABLE (
  id UUID,
  user_id UUID,
  item_name TEXT,
  quantity INTEGER,
  selling_price NUMERIC,
  category TEXT,
  brand TEXT,
  description TEXT,
  image_url TEXT,
  is_available BOOLEAN,
  shop_name TEXT,
  shop_code TEXT,
  shop_category TEXT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT
    i.id,
    i.user_id,
    i.item_name,
    i.quantity,
    ROUND(COALESCE(i.selling_price, 0)),
    i.category,
    i.brand,
    i.description,
    i.image_url,
    COALESCE(i.is_available, true),
    p.business_name,
    p.shop_code,
    p.business_category
  FROM public.inventory_items i
  JOIN public.profiles p ON p.user_id = i.user_id
  WHERE COALESCE(i.is_available, true) = true
    AND i.quantity > 0
    AND p.shop_code IS NOT NULL;
$$;

CREATE OR REPLACE FUNCTION public.list_marketplace_storefronts()
RETURNS TABLE (
  user_id UUID,
  business_name TEXT,
  owner_name TEXT,
  shop_code TEXT,
  business_category TEXT,
  store_description TEXT,
  store_logo_url TEXT,
  store_cover_url TEXT,
  store_address TEXT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT
    p.user_id,
    p.business_name,
    p.owner_name,
    p.shop_code,
    p.business_category,
    p.store_description,
    p.store_logo_url,
    p.store_cover_url,
    p.store_address
  FROM public.profiles p
  WHERE p.shop_code IS NOT NULL;
$$;

CREATE OR REPLACE FUNCTION public.get_marketplace_order_public(p_key TEXT)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_key TEXT := trim(COALESCE(p_key, ''));
  v_order public.marketplace_orders%ROWTYPE;
  v_items JSONB;
BEGIN
  IF v_key = '' OR v_key ~ '[,()%_]' THEN
    RETURN NULL;
  END IF;
  SELECT * INTO v_order
  FROM public.marketplace_orders
  WHERE order_number = v_key
     OR (v_key ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' AND id = v_key::UUID)
  LIMIT 1;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  SELECT COALESCE(jsonb_agg(to_jsonb(oi)), '[]'::jsonb)
  INTO v_items
  FROM public.marketplace_order_items oi
  WHERE oi.order_id = v_order.id;
  RETURN to_jsonb(v_order) || jsonb_build_object('items', v_items);
END;
$$;

CREATE OR REPLACE FUNCTION public.place_marketplace_order(p_payload JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_code TEXT;
  v_owner UUID;
  v_shop_name TEXT;
  v_items JSONB;
  v_item JSONB;
  v_inv public.inventory_items%ROWTYPE;
  v_qty_num NUMERIC;
  v_qty INT;
  v_unit NUMERIC;
  v_line NUMERIC;
  v_total NUMERIC := 0;
  v_order_id UUID;
  v_order_number TEXT;
  v_name TEXT;
  v_phone TEXT;
  v_rows JSONB := '[]'::jsonb;
BEGIN
  v_code := upper(trim(COALESCE(p_payload->>'shop_code', '')));
  IF v_code !~ '^SEL-[A-Z0-9]{4,10}$' THEN
    RAISE EXCEPTION 'Shop code ntiyemewe';
  END IF;
  SELECT user_id, business_name INTO v_owner, v_shop_name
  FROM public.profiles
  WHERE upper(shop_code) = v_code
  LIMIT 1;
  IF v_owner IS NULL THEN
    RAISE EXCEPTION 'Iduka ntiribonetse';
  END IF;

  v_name := trim(COALESCE(p_payload->>'customer_name', ''));
  v_phone := trim(COALESCE(p_payload->>'customer_phone', ''));
  IF v_name = '' OR length(v_phone) < 8 THEN
    RAISE EXCEPTION 'Izina n''inumero by''umukiriya birakenewe';
  END IF;

  v_items := COALESCE(p_payload->'items', '[]'::jsonb);
  IF jsonb_typeof(v_items) <> 'array' OR jsonb_array_length(v_items) = 0 THEN
    RAISE EXCEPTION 'Hitamo ibicuruzwa';
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(v_items) AS t(value)
  LOOP
    v_qty_num := COALESCE(NULLIF(v_item->>'quantity', '')::NUMERIC, 0);
    IF v_qty_num < 1 OR v_qty_num <> trunc(v_qty_num) THEN
      RAISE EXCEPTION 'Umubare ugomba kuba umubare wuzuye (1, 2, 3…)';
    END IF;
    v_qty := v_qty_num::INT;
    SELECT * INTO v_inv
    FROM public.inventory_items
    WHERE id = (v_item->>'inventory_item_id')::UUID
      AND user_id = v_owner
      AND COALESCE(is_available, true)
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Igicuruzwa ntabwo kibonetse';
    END IF;
    IF v_inv.quantity < v_qty THEN
      RAISE EXCEPTION 'Stock ya % ntihagije', v_inv.item_name;
    END IF;
    UPDATE public.inventory_items
    SET quantity = quantity - v_qty, updated_at = now()
    WHERE id = v_inv.id AND user_id = v_owner AND quantity >= v_qty;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Stock ya % ntihagije', v_inv.item_name;
    END IF;
    v_unit := ROUND(GREATEST(0, COALESCE(v_inv.selling_price, 0)));
    v_line := v_unit * v_qty;
    v_total := v_total + v_line;
    v_rows := v_rows || jsonb_build_array(jsonb_build_object(
      'inventory_item_id', v_inv.id,
      'item_name', v_inv.item_name,
      'quantity', v_qty,
      'unit_price', v_unit,
      'total_price', v_line,
      'selected_variation', NULLIF(v_item->>'selected_variation', '')
    ));
  END LOOP;

  v_order_number := 'ORD-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
  INSERT INTO public.marketplace_orders (
    user_id, shop_code, order_number, customer_name, customer_phone, customer_email,
    delivery_type, delivery_address, status, payment_status, payment_method,
    payment_reference, total_amount, notes
  ) VALUES (
    v_owner,
    v_code,
    v_order_number,
    v_name,
    v_phone,
    NULLIF(trim(COALESCE(p_payload->>'customer_email', '')), ''),
    CASE WHEN p_payload->>'delivery_type' = 'delivery' THEN 'delivery' ELSE 'pickup' END,
    NULLIF(trim(COALESCE(p_payload->>'delivery_address', '')), ''),
    'pending',
    'pending',
    CASE
      WHEN COALESCE(p_payload->>'payment_method', 'momo') IN ('momo', 'cash', 'airtel', 'bank')
      THEN COALESCE(p_payload->>'payment_method', 'momo')
      ELSE 'momo'
    END,
    NULL,
    ROUND(v_total),
    NULLIF(trim(COALESCE(p_payload->>'notes', '')), '')
  )
  RETURNING id INTO v_order_id;

  INSERT INTO public.marketplace_order_items (
    order_id, inventory_item_id, item_name, quantity, unit_price, total_price, selected_variation
  )
  SELECT
    v_order_id,
    (item->>'inventory_item_id')::UUID,
    item->>'item_name',
    (item->>'quantity')::NUMERIC,
    (item->>'unit_price')::NUMERIC,
    (item->>'total_price')::NUMERIC,
    item->>'selected_variation'
  FROM jsonb_array_elements(v_rows) AS item;

  RETURN jsonb_build_object(
    'id', v_order_id,
    'user_id', v_owner,
    'shop_code', v_code,
    'shop_name', COALESCE(v_shop_name, 'Iduka'),
    'order_number', v_order_number,
    'customer_name', v_name,
    'customer_phone', v_phone,
    'status', 'pending',
    'payment_status', 'pending',
    'total_amount', ROUND(v_total),
    'items', v_rows
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.marketplace_order_restock_on_cancel()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF NEW.status = 'cancelled' AND OLD.status IS DISTINCT FROM 'cancelled' THEN
    UPDATE public.inventory_items i
    SET quantity = i.quantity + oi.quantity::INT,
        updated_at = now()
    FROM public.marketplace_order_items oi
    WHERE oi.order_id = NEW.id
      AND oi.inventory_item_id = i.id
      AND i.user_id = NEW.user_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS marketplace_order_restock_on_cancel ON public.marketplace_orders;
CREATE TRIGGER marketplace_order_restock_on_cancel
  AFTER UPDATE OF status ON public.marketplace_orders
  FOR EACH ROW
  EXECUTE FUNCTION public.marketplace_order_restock_on_cancel();

REVOKE ALL ON FUNCTION public.list_marketplace_catalog() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.list_marketplace_storefronts() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_marketplace_order_public(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.place_marketplace_order(JSONB) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.marketplace_order_restock_on_cancel() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.list_marketplace_catalog() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_marketplace_storefronts() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_marketplace_order_public(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.place_marketplace_order(JSONB) TO anon, authenticated;
