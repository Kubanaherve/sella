-- ============================================================================
-- Barcode uniqueness, adjust_stock and demo-shop rules after
-- 20261216100000_barcode_stock_movements.sql. Throwaway/local database only.
-- Run by scripts/db-stock-test.sh. Everything is rolled back.
-- ============================================================================
\set ON_ERROR_STOP 1
BEGIN;

CREATE FUNCTION pg_temp.act_as(p_uid uuid) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    json_build_object('sub', p_uid, 'role', 'authenticated', 'app_metadata', '{}'::json)::text, true);
$$;
CREATE FUNCTION pg_temp.ok(p_label text, p_cond boolean) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_cond IS DISTINCT FROM true THEN RAISE EXCEPTION 'FAIL: %', p_label; END IF;
  RAISE NOTICE 'PASS  %', p_label;
END $$;
-- Expect the statement to fail; p_like matches the error text.
CREATE FUNCTION pg_temp.refused(p_label text, p_sql text, p_like text DEFAULT '%') RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RAISE EXCEPTION 'FAIL: % (was accepted)', p_label;
EXCEPTION WHEN OTHERS THEN
  IF SQLERRM LIKE 'FAIL:%' THEN RAISE; END IF;
  IF SQLERRM NOT LIKE p_like THEN RAISE EXCEPTION 'FAIL: % (wrong error: %)', p_label, SQLERRM; END IF;
  RAISE NOTICE 'PASS  %', p_label;
END $$;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA pg_temp TO authenticated;

INSERT INTO auth.users (id, email, raw_app_meta_data, raw_user_meta_data) VALUES
  ('a0000000-0000-4000-8000-0000000000a1', 'stock-a@test.local', '{}',
   '{"business_name":"Stock Shop A","phone":"0789900021","phone_normalized":"+250789900021"}'),
  ('b0000000-0000-4000-8000-0000000000b1', 'stock-b@test.local', '{}',
   '{"business_name":"Stock Shop B","phone":"0789900022","phone_normalized":"+250789900022"}'),
  ('d0000000-0000-4000-8000-0000000000d1', 'demo@test.local', '{}',
   '{"business_name":"Demo Shop","phone":"0789900023","phone_normalized":"+250789900023"}');

SET LOCAL session_replication_role = replica;
INSERT INTO public.inventory_items (id, user_id, item_name, quantity, cost_price, selling_price, barcode) VALUES
  ('a2000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-0000000000a1', 'Inyange Milk 500ml', 12, 450, 600, '012345678905'),
  ('b2000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-0000000000b1', 'Soap', 5, 300, 500, '012345678905');
SET LOCAL session_replication_role = origin;

SELECT pg_temp.act_as('a0000000-0000-4000-8000-0000000000a1');
SET LOCAL ROLE authenticated;

-- 1. Barcode: the EAN-13 form of a stored UPC-A is the same product.
SELECT pg_temp.refused('EAN-13 duplicate of a stored UPC-A refused',
  $q$INSERT INTO public.inventory_items (user_id, item_name, quantity, cost_price, selling_price, barcode)
     VALUES ('a0000000-0000-4000-8000-0000000000a1', 'Copy', 1, 1, 1, '0012345678905')$q$, '%duplicate%');
SELECT pg_temp.ok('same barcode allowed in another shop',
  (SELECT count(*) = 0 FROM public.inventory_items WHERE user_id <> 'a0000000-0000-4000-8000-0000000000a1'));
SELECT pg_temp.refused('unknown barcode_format refused',
  $q$UPDATE public.inventory_items SET barcode_format = 'pdf417' WHERE id = 'a2000000-0000-4000-8000-000000000001'$q$, '%barcode_format%');
UPDATE public.inventory_items SET barcode_format = 'upc_a' WHERE id = 'a2000000-0000-4000-8000-000000000001';

-- 2. Receive 24 with a new unit cost.
CREATE TEMP TABLE r1 AS SELECT public.adjust_stock(jsonb_build_object(
  'client_ref', 'recv-test-0001', 'item_id', 'a2000000-0000-4000-8000-000000000001',
  'mode', 'add', 'quantity', 24, 'reason', 'receive', 'unit_cost', 470, 'note', 'Inyange delivery')) AS res;
SELECT pg_temp.ok('receiving 24 → 36', (SELECT (res->>'quantity')::int = 36 FROM r1));
SELECT pg_temp.ok('cost price updated on receive',
  (SELECT cost_price = 470 FROM public.inventory_items WHERE id = 'a2000000-0000-4000-8000-000000000001'));
SELECT pg_temp.ok('movement recorded 12 → 36',
  (SELECT count(*) = 1 FROM public.inventory_movements WHERE qty_before = 12 AND qty_after = 36 AND delta = 24 AND reason = 'receive'));

-- 3. Replay (offline retry / double tap) changes nothing.
CREATE TEMP TABLE r2 AS SELECT public.adjust_stock(jsonb_build_object(
  'client_ref', 'recv-test-0001', 'item_id', 'a2000000-0000-4000-8000-000000000001',
  'mode', 'add', 'quantity', 24)) AS res;
SELECT pg_temp.ok('replay flagged', (SELECT (res->>'replay')::boolean FROM r2));
SELECT pg_temp.ok('replay did not add stock again',
  (SELECT quantity = 36 FROM public.inventory_items WHERE id = 'a2000000-0000-4000-8000-000000000001'));

-- 4. Count (set) and damage (negative add).
SELECT public.adjust_stock(jsonb_build_object('client_ref', 'count-test-0001',
  'item_id', 'a2000000-0000-4000-8000-000000000001', 'mode', 'set', 'quantity', 30, 'reason', 'count'));
SELECT public.adjust_stock(jsonb_build_object('client_ref', 'dmg-test-00001',
  'item_id', 'a2000000-0000-4000-8000-000000000001', 'mode', 'add', 'quantity', -2, 'reason', 'damage'));
SELECT pg_temp.ok('count 30 then 2 damaged → 28',
  (SELECT quantity = 28 FROM public.inventory_items WHERE id = 'a2000000-0000-4000-8000-000000000001'));
SELECT pg_temp.ok('count movement stores delta -6',
  (SELECT delta = -6 FROM public.inventory_movements WHERE client_ref = 'count-test-0001'));

-- 5. Refusals.
SELECT pg_temp.refused('stock below zero refused',
  $q$SELECT public.adjust_stock(jsonb_build_object('client_ref', 'neg-test-0001',
     'item_id', 'a2000000-0000-4000-8000-000000000001', 'quantity', -100, 'reason', 'damage'))$q$, '%ntibuhagije%');
SELECT pg_temp.refused('fractional quantity refused',
  $q$SELECT public.adjust_stock(jsonb_build_object('client_ref', 'frac-test-0001',
     'item_id', 'a2000000-0000-4000-8000-000000000001', 'quantity', 1.5))$q$, '%quantity%');
SELECT pg_temp.refused('other shop''s product refused',
  $q$SELECT public.adjust_stock(jsonb_build_object('client_ref', 'xshop-test-001',
     'item_id', 'b2000000-0000-4000-8000-000000000001', 'quantity', 5))$q$, '%not found%');
SELECT pg_temp.refused('movements cannot be edited',
  $q$UPDATE public.inventory_movements SET delta = 999$q$, '%permission%');
SELECT pg_temp.refused('movements cannot be inserted directly',
  $q$INSERT INTO public.inventory_movements (user_id, item_name, reason, delta, qty_before, qty_after, client_ref)
     VALUES ('a0000000-0000-4000-8000-0000000000a1', 'x', 'receive', 1, 0, 1, 'direct-0001')$q$, '%permission%');
SELECT pg_temp.ok('shop A sees only its own movements',
  (SELECT count(*) = 3 FROM public.inventory_movements));

-- 6. Demo shops.
SELECT pg_temp.refused('profile cannot set is_demo directly',
  $q$UPDATE public.profiles SET is_demo = true WHERE user_id = 'a0000000-0000-4000-8000-0000000000a1'$q$, '%mark_shop_as_demo%');
SELECT pg_temp.refused('shop with stock cannot become a demo',
  $q$SELECT public.mark_shop_as_demo()$q$, '%empty shop%');
SELECT pg_temp.refused('real shop cannot be reset',
  $q$SELECT public.reset_demo_shop()$q$, '%Only a demo shop%');
SELECT pg_temp.ok('real shop data still there after refused reset',
  (SELECT count(*) = 1 FROM public.inventory_items));

SELECT pg_temp.act_as('d0000000-0000-4000-8000-0000000000d1');
SELECT public.mark_shop_as_demo();
SELECT pg_temp.ok('empty shop became a demo shop',
  (SELECT is_demo FROM public.profiles WHERE user_id = 'd0000000-0000-4000-8000-0000000000d1'));
SELECT pg_temp.refused('demo flag cannot be cleared',
  $q$UPDATE public.profiles SET is_demo = false WHERE user_id = 'd0000000-0000-4000-8000-0000000000d1'$q$, '%stays a demo%');
INSERT INTO public.inventory_items (id, user_id, item_name, quantity, cost_price, selling_price, barcode)
  VALUES ('d2000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-0000000000d1', 'Demo Rice 5kg', 4, 5200, 6500, '6000000000017');
SELECT public.adjust_stock(jsonb_build_object('client_ref', 'demo-recv-0001',
  'item_id', 'd2000000-0000-4000-8000-000000000001', 'quantity', 10));
SELECT public.create_sale_order(jsonb_build_object('idempotency_key', 'demo-sale-0001',
  'items', jsonb_build_array(jsonb_build_object('inventory_item_id', 'd2000000-0000-4000-8000-000000000001', 'quantity', 2, 'unit_price', 6500)),
  'payments', jsonb_build_array(jsonb_build_object('method', 'cash', 'amount', 13000))));
CREATE TEMP TABLE r3 AS SELECT public.reset_demo_shop() AS res;
SELECT pg_temp.ok('demo reset removed its product', (SELECT (res->>'products')::int = 1 FROM r3));

RESET ROLE;
SELECT pg_temp.ok('demo shop is empty after reset',
  (SELECT count(*) = 0 FROM public.inventory_items WHERE user_id = 'd0000000-0000-4000-8000-0000000000d1')
  AND (SELECT count(*) = 0 FROM public.sales WHERE user_id = 'd0000000-0000-4000-8000-0000000000d1')
  AND (SELECT count(*) = 0 FROM public.inventory_movements WHERE user_id = 'd0000000-0000-4000-8000-0000000000d1'));
SELECT pg_temp.ok('other shops untouched by the demo reset',
  (SELECT count(*) = 2 FROM public.inventory_items WHERE user_id <> 'd0000000-0000-4000-8000-0000000000d1')
  AND (SELECT count(*) = 3 FROM public.inventory_movements WHERE user_id = 'a0000000-0000-4000-8000-0000000000a1'));

ROLLBACK;
\echo 'barcode / stock / demo checks passed'
