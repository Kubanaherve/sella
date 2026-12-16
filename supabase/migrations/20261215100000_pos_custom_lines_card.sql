-- POS rapid billing (2026-12-15)
--
-- 1. create_sale_order accepts custom-amount lines: {"custom": true,
--    "item_name", "quantity", "unit_price"}. They are recorded in debt_items
--    and sales with inventory_item_id NULL and cost 0, and never move stock.
--    The count is written to the financial audit row.
-- 2. 'card' (card terminal at the till) is an accepted payment method.
-- 3. The till may propose its invoice number (S-YYMMDD-TAG-0001). It is used
--    when free for this shop; otherwise the server keeps generating R-… .
--
-- Everything else is unchanged from 20261130150100_sale_quantity_integrity.sql:
-- same tenant resolution, cashier price lock, discount lock for cashiers,
-- advisory lock + pos_idempotency_keys replay, row locks on stock.
-- CREATE OR REPLACE keeps the function's owner and grants.

DO $$
DECLARE
  r RECORD;
BEGIN
  -- Drop whichever CHECK on payment_method exists (inline checks were auto-named).
  FOR r IN
    SELECT c.conrelid::regclass AS tbl, c.conname
    FROM pg_constraint c
    WHERE c.contype = 'c'
      AND c.conrelid IN ('public.payments'::regclass, 'public.sales'::regclass)
      AND pg_get_constraintdef(c.oid) ILIKE '%payment_method%'
  LOOP
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', r.tbl, r.conname);
  END LOOP;
  ALTER TABLE public.payments
    ADD CONSTRAINT payments_payment_method_check
    CHECK (payment_method IN ('momo', 'cash', 'airtel', 'bank', 'card'));
  ALTER TABLE public.sales
    ADD CONSTRAINT sales_payment_method_check
    CHECK (payment_method IS NULL OR payment_method IN ('momo', 'cash', 'airtel', 'bank', 'card'));
END $$;

CREATE OR REPLACE FUNCTION public.create_sale_order(p_payload JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_uid UUID := public.sella_tenant_owner_id();
  v_cashier UUID;
  v_staff_name TEXT;
  v_key TEXT;
  v_cached JSONB;
  v_client_name TEXT;
  v_phone TEXT;
  v_due DATE;
  v_discount NUMERIC(12,2);
  v_change NUMERIC(12,2);
  v_items JSONB;
  v_pays JSONB;
  v_item JSONB;
  v_pay JSONB;
  v_inv public.inventory_items%ROWTYPE;
  v_qty INT;
  v_qty_num NUMERIC;
  v_already INT := 0;
  v_claimed JSONB := '{}'::jsonb;
  v_unit NUMERIC(12,2);
  v_line NUMERIC(12,2);
  v_merchandise NUMERIC(12,2) := 0;
  v_order_total NUMERIC(12,2);
  v_paid NUMERIC(12,2) := 0;
  v_slice_amt NUMERIC(12,2);
  v_remaining NUMERIC(12,2);
  v_client_id UUID;
  v_debt_id UUID;
  v_receipt TEXT;
  v_status TEXT;
  v_pay_status TEXT;
  v_primary_method TEXT;
  v_now TIMESTAMPTZ := now();
  v_sales JSONB := '[]'::jsonb;
  v_payments JSONB := '[]'::jsonb;
  v_debt JSONB;
  v_sale_id UUID;
  v_pay_id UUID;
  v_idx INT := 0;
  v_response JSONB;
  v_custom_count INT := 0;
  v_wanted TEXT;
  v_custom_name TEXT;
BEGIN
  IF v_actor IS NULL OR v_uid IS NULL THEN
    RAISE EXCEPTION 'No shop access';
  END IF;
  v_cashier := CASE WHEN v_actor IS DISTINCT FROM v_uid THEN v_actor ELSE NULL END;
  IF v_cashier IS NOT NULL THEN
    SELECT s.name INTO v_staff_name
    FROM public.shop_staff s
    WHERE s.auth_user_id = v_cashier
      AND s.owner_id = v_uid
      AND s.status = 'active'
    LIMIT 1;
  END IF;
  IF NOT public.user_has_write_access(v_uid) AND NOT public.is_superadmin() THEN
    RAISE EXCEPTION 'Subscription expired — renew to create or edit records';
  END IF;

  v_key := NULLIF(trim(COALESCE(p_payload->>'idempotency_key', '')), '');
  IF v_key IS NOT NULL THEN
    -- Serialize retries (two tabs / a lost response) before any stock movement.
    PERFORM pg_advisory_xact_lock(hashtext(v_uid::text || ':create_sale_order:' || v_key));
    SELECT response INTO v_cached
    FROM public.pos_idempotency_keys
    WHERE user_id = v_uid AND operation = 'create_sale_order' AND idempotency_key = v_key;
    IF v_cached IS NOT NULL THEN
      RETURN v_cached;
    END IF;
  END IF;

  v_items := COALESCE(p_payload->'items', '[]'::jsonb);
  IF jsonb_typeof(v_items) <> 'array' OR jsonb_array_length(v_items) = 0 THEN
    RAISE EXCEPTION 'Hitamo ibicuruzwa';
  END IF;

  v_client_name := NULLIF(trim(COALESCE(p_payload->>'client_name', '')), '');
  v_phone := NULLIF(trim(COALESCE(p_payload->>'phone', '')), '');
  v_discount := ROUND(COALESCE((p_payload->>'discount_amount')::NUMERIC, 0));
  IF v_cashier IS NOT NULL THEN
    v_discount := 0;
  END IF;
  v_change := ROUND(COALESCE((p_payload->>'change_given')::NUMERIC, 0));
  IF v_change < 0 THEN v_change := 0; END IF;
  IF NULLIF(p_payload->>'sold_at', '') IS NOT NULL THEN
    v_now := (p_payload->>'sold_at')::TIMESTAMPTZ;
    IF v_now > now() + interval '5 minutes' THEN
      RAISE EXCEPTION 'Ntushobora kwandika igurisha ry''ejo hazaza';
    END IF;
    IF v_cashier IS NOT NULL AND v_now < now() - interval '15 minutes' THEN
      RAISE EXCEPTION 'Ntushobora kwandika igurisha ryashize';
    END IF;
  END IF;
  IF (p_payload ? 'due_date') AND NULLIF(p_payload->>'due_date', '') IS NOT NULL THEN
    v_due := (p_payload->>'due_date')::DATE;
  ELSE
    v_due := NULL;
  END IF;
  v_pays := COALESCE(p_payload->'payments', '[]'::jsonb);

  -- Lock + validate stock; compute merchandise using inventory cost + sale price
  FOR v_item IN SELECT value FROM jsonb_array_elements(v_items) AS t(value)
  LOOP
    v_qty_num := COALESCE(NULLIF(v_item->>'quantity', '')::NUMERIC, 0);
    IF v_qty_num < 1 OR v_qty_num <> trunc(v_qty_num) THEN
      RAISE EXCEPTION 'Umubare ugomba kuba umubare wuzuye (1, 2, 3…)';
    END IF;
    v_qty := v_qty_num::INT;

    -- Custom amount (no product): price as entered, no stock to check.
    IF COALESCE(v_item->>'custom', 'false') = 'true' THEN
      v_custom_name := NULLIF(trim(COALESCE(v_item->>'item_name', '')), '');
      IF v_custom_name IS NULL THEN
        RAISE EXCEPTION 'Andika icyo amafaranga ari yo';
      END IF;
      v_unit := ROUND(GREATEST(0, COALESCE(NULLIF(v_item->>'unit_price', '')::NUMERIC, 0)));
      v_merchandise := v_merchandise + ROUND(v_unit * v_qty);
      v_custom_count := v_custom_count + 1;
      CONTINUE;
    END IF;

    SELECT * INTO v_inv
    FROM public.inventory_items
    WHERE id = (v_item->>'inventory_item_id')::UUID
      AND user_id = v_uid
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Igicuruzwa ntabwo kibonetse';
    END IF;
    v_already := COALESCE((v_claimed->>v_inv.id::text)::INT, 0);
    IF v_inv.quantity < v_qty + v_already THEN
      RAISE EXCEPTION 'Stock ya % ntihagije', v_inv.item_name;
    END IF;
    v_claimed := jsonb_set(v_claimed, ARRAY[v_inv.id::text], to_jsonb(v_already + v_qty), true);

    -- Cashiers pay the inventory price. Owners may still pass a unit price.
    IF v_cashier IS NOT NULL OR NOT (v_item ? 'unit_price' AND NULLIF(v_item->>'unit_price', '') IS NOT NULL) THEN
      v_unit := ROUND(GREATEST(0, COALESCE(v_inv.selling_price, 0)));
    ELSE
      v_unit := ROUND(GREATEST(0, (v_item->>'unit_price')::NUMERIC));
    END IF;
    v_line := ROUND(v_unit * v_qty);
    v_merchandise := v_merchandise + v_line;
  END LOOP;
  v_merchandise := ROUND(v_merchandise);

  IF v_discount < 0 THEN v_discount := 0; END IF;
  IF v_discount > v_merchandise THEN v_discount := v_merchandise; END IF;
  v_order_total := GREATEST(0, v_merchandise - v_discount);

  -- Normalize payments (cap total paid to order total)
  IF jsonb_typeof(v_pays) = 'array' THEN
    FOR v_pay IN SELECT value FROM jsonb_array_elements(v_pays) AS t(value)
    LOOP
      v_slice_amt := ROUND(GREATEST(0, COALESCE((v_pay->>'amount')::NUMERIC, 0)));
      v_paid := v_paid + v_slice_amt;
    END LOOP;
  END IF;
  IF v_paid > v_order_total THEN
    v_paid := v_order_total;
  END IF;
  v_remaining := v_order_total - v_paid;

  IF v_remaining > 0 AND (v_client_name IS NULL OR v_client_name = '') THEN
    RAISE EXCEPTION 'Izina ry''umukiriya rirakenewe ku ideni';
  END IF;
  IF v_client_name IS NULL OR v_client_name = '' THEN
    v_client_name := 'Walk-in';
  END IF;

  -- Client upsert (tenant-scoped)
  SELECT id INTO v_client_id
  FROM public.clients
  WHERE user_id = v_uid AND lower(name) = lower(v_client_name)
  LIMIT 1;

  IF v_client_id IS NULL THEN
    INSERT INTO public.clients (user_id, name, phone, phone_normalized)
    VALUES (
      v_uid,
      v_client_name,
      v_phone,
      CASE WHEN v_phone IS NULL THEN NULL ELSE regexp_replace(v_phone, '\D', '', 'g') END
    )
    RETURNING id INTO v_client_id;
  ELSIF v_phone IS NOT NULL THEN
    UPDATE public.clients
    SET phone = COALESCE(phone, v_phone),
        phone_normalized = COALESCE(phone_normalized, regexp_replace(v_phone, '\D', '', 'g')),
        updated_at = v_now
    WHERE id = v_client_id AND user_id = v_uid;
  END IF;

  IF v_remaining <= 0 THEN
    v_status := 'paid';
    v_pay_status := 'paid';
  ELSIF v_paid > 0 THEN
    v_status := 'active';
    v_pay_status := 'partial';
  ELSE
    v_status := 'active';
    v_pay_status := 'credit';
  END IF;

  -- The till's own invoice number (S-YYMMDD-TAG-0001) when it is free, so the
  -- printed receipt and the cloud record carry the same number.
  v_wanted := NULLIF(trim(COALESCE(p_payload->>'receipt_number', '')), '');
  IF v_wanted IS NOT NULL
     AND v_wanted ~ '^S-[0-9]{6}-[2-9A-Z]{4}-[0-9]{4,6}$'
     AND NOT EXISTS (
       SELECT 1 FROM public.debts WHERE user_id = v_uid AND receipt_number = v_wanted
     ) THEN
    v_receipt := v_wanted;
  ELSE
    v_receipt := 'R-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
  END IF;
  v_primary_method := NULL;
  IF jsonb_typeof(v_pays) = 'array' AND jsonb_array_length(v_pays) > 0 THEN
    v_primary_method := NULLIF(v_pays->0->>'method', '');
  END IF;

  INSERT INTO public.debts (
    user_id, client_id, total_amount, remaining_balance, due_date, status, paid_at,
    discount_amount, receipt_number, change_given, created_at, updated_at
  ) VALUES (
    v_uid, v_client_id, v_order_total, v_remaining, v_due, v_status,
    CASE WHEN v_remaining <= 0 THEN v_now ELSE NULL END,
    v_discount, v_receipt, v_change, v_now, v_now
  )
  RETURNING id INTO v_debt_id;

  -- Deduct stock + write debt_items + sales
  FOR v_item IN SELECT value FROM jsonb_array_elements(v_items) AS t(value)
  LOOP
    v_qty_num := COALESCE(NULLIF(v_item->>'quantity', '')::NUMERIC, 0);
    IF v_qty_num < 1 OR v_qty_num <> trunc(v_qty_num) THEN
      RAISE EXCEPTION 'Umubare ugomba kuba umubare wuzuye (1, 2, 3…)';
    END IF;
    v_qty := v_qty_num::INT;

    IF COALESCE(v_item->>'custom', 'false') = 'true' THEN
      v_custom_name := left(trim(v_item->>'item_name'), 120);
      v_unit := ROUND(GREATEST(0, COALESCE(NULLIF(v_item->>'unit_price', '')::NUMERIC, 0)));
      INSERT INTO public.debt_items (
        user_id, debt_id, inventory_item_id, item_name, quantity, unit_price, created_at
      ) VALUES (
        v_uid, v_debt_id, NULL, v_custom_name, v_qty, v_unit, v_now
      );
      INSERT INTO public.sales (
        user_id, client_id, inventory_item_id, item_name, quantity, cost_price, sale_price,
        payment_method, payment_status, debt_id, cashier_user_id, cashier_name, created_at
      ) VALUES (
        v_uid, v_client_id, NULL, v_custom_name, v_qty, 0, v_unit,
        v_primary_method, v_pay_status, v_debt_id, v_cashier,
        CASE WHEN v_cashier IS NULL THEN NULL ELSE v_staff_name END,
        v_now
      )
      RETURNING id INTO v_sale_id;
      v_sales := v_sales || jsonb_build_array(jsonb_build_object(
        'id', v_sale_id,
        'item_name', v_custom_name,
        'quantity', v_qty,
        'sale_price', v_unit,
        'payment_status', v_pay_status,
        'debt_id', v_debt_id,
        'custom', true
      ));
      CONTINUE;
    END IF;

    SELECT * INTO v_inv
    FROM public.inventory_items
    WHERE id = (v_item->>'inventory_item_id')::UUID AND user_id = v_uid
    FOR UPDATE;

    UPDATE public.inventory_items
    SET quantity = quantity - v_qty, updated_at = v_now
    WHERE id = v_inv.id AND user_id = v_uid AND quantity >= v_qty;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Stock ya % ntihagije', v_inv.item_name;
    END IF;

    IF v_cashier IS NOT NULL OR NOT (v_item ? 'unit_price' AND NULLIF(v_item->>'unit_price', '') IS NOT NULL) THEN
      v_unit := ROUND(GREATEST(0, COALESCE(v_inv.selling_price, 0)));
    ELSE
      v_unit := ROUND(GREATEST(0, (v_item->>'unit_price')::NUMERIC));
    END IF;

    INSERT INTO public.debt_items (
      user_id, debt_id, inventory_item_id, item_name, quantity, unit_price, created_at
    ) VALUES (
      v_uid, v_debt_id, v_inv.id, v_inv.item_name, v_qty, v_unit, v_now
    );

    INSERT INTO public.sales (
      user_id, client_id, inventory_item_id, item_name, quantity, cost_price, sale_price,
      payment_method, payment_status, debt_id, cashier_user_id, cashier_name, created_at
    ) VALUES (
      v_uid, v_client_id, v_inv.id, v_inv.item_name, v_qty,
      ROUND(COALESCE(v_inv.cost_price, 0)), v_unit,
      v_primary_method, v_pay_status, v_debt_id, v_cashier,
      CASE WHEN v_cashier IS NULL THEN NULL ELSE v_staff_name END,
      v_now
    )
    RETURNING id INTO v_sale_id;

    v_sales := v_sales || jsonb_build_array(jsonb_build_object(
      'id', v_sale_id,
      'item_name', v_inv.item_name,
      'quantity', v_qty,
      'sale_price', v_unit,
      'payment_status', v_pay_status,
      'debt_id', v_debt_id
    ));
  END LOOP;

  -- Payments (re-walk with running remaining to avoid overpay on split)
  v_paid := 0;
  IF jsonb_typeof(v_pays) = 'array' THEN
    FOR v_pay IN SELECT value FROM jsonb_array_elements(v_pays) AS t(value)
    LOOP
      v_slice_amt := ROUND(GREATEST(0, COALESCE((v_pay->>'amount')::NUMERIC, 0)));
      IF v_slice_amt <= 0 THEN CONTINUE; END IF;
      IF v_paid + v_slice_amt > v_order_total THEN
        v_slice_amt := v_order_total - v_paid;
      END IF;
      IF v_slice_amt <= 0 THEN CONTINUE; END IF;
      IF COALESCE(NULLIF(v_pay->>'method', ''), 'cash') NOT IN ('cash', 'momo', 'airtel', 'bank', 'card') THEN
        RAISE EXCEPTION 'Uburyo bwo kwishyura ntibwemewe';
      END IF;
      v_idx := v_idx + 1;
      INSERT INTO public.payments (
        user_id, debt_id, client_id, amount, payment_method, reference_number, notes, cashier_user_id, created_at
      ) VALUES (
        v_uid, v_debt_id, v_client_id, v_slice_amt,
        COALESCE(NULLIF(v_pay->>'method', ''), 'cash'),
        NULLIF(v_pay->>'reference_number', ''),
        CASE
          WHEN jsonb_array_length(v_pays) > 1 AND v_idx = 1 THEN 'Split payment at sale'
          WHEN v_remaining > 0 THEN 'Partial payment at sale'
          ELSE 'Payment at sale'
        END,
        v_cashier,
        v_now
      )
      RETURNING id INTO v_pay_id;
      v_paid := v_paid + v_slice_amt;
      v_payments := v_payments || jsonb_build_array(jsonb_build_object(
        'id', v_pay_id,
        'amount', v_slice_amt,
        'payment_method', COALESCE(NULLIF(v_pay->>'method', ''), 'cash')
      ));
    END LOOP;
  END IF;
  v_remaining := v_order_total - v_paid;

  SELECT to_jsonb(d.*) INTO v_debt FROM public.debts d WHERE d.id = v_debt_id;

  PERFORM public.write_financial_audit(
    'debt', v_debt_id, 'create_sale_order', v_order_total,
    jsonb_build_object(
      'paid', v_paid,
      'remaining', v_remaining,
      'receipt_number', v_receipt,
      'item_count', jsonb_array_length(v_items),
      'custom_line_count', v_custom_count
    )
  );

  v_response := jsonb_build_object(
    'debt', v_debt,
    'sales', v_sales,
    'payments', v_payments,
    'paid', v_paid,
    'remaining', v_remaining,
    'changeDue', v_change,
    'receiptNumber', v_receipt
  );

  IF v_key IS NOT NULL THEN
    INSERT INTO public.pos_idempotency_keys (user_id, idempotency_key, operation, response)
    VALUES (v_uid, v_key, 'create_sale_order', v_response)
    ON CONFLICT (user_id, operation, idempotency_key) DO NOTHING;
  END IF;

  RETURN v_response;
END;
$$;
