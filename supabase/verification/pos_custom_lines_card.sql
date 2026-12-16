-- ============================================================================
-- Sella POS rapid billing: behaviour of create_sale_order after
-- 20261215100000_pos_custom_lines_card.sql. Throwaway/local database only.
-- Run by scripts/db-pos-test.sh. Everything is rolled back.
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
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA pg_temp TO authenticated;

INSERT INTO auth.users (id, email, raw_app_meta_data, raw_user_meta_data) VALUES
  ('a0000000-0000-4000-8000-00000000000a', 'pos-owner-a@test.local', '{}',
   '{"business_name":"Pos Shop A","phone":"0789900011","phone_normalized":"+250789900011"}'),
  ('b0000000-0000-4000-8000-00000000000b', 'pos-owner-b@test.local', '{}',
   '{"business_name":"Pos Shop B","phone":"0789900012","phone_normalized":"+250789900012"}');

SET LOCAL session_replication_role = replica;
INSERT INTO public.inventory_items (id, user_id, item_name, quantity, cost_price, selling_price) VALUES
  ('a1000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-00000000000a', 'Rice 1kg', 10, 800, 1000),
  ('b1000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-00000000000b', 'Soap', 5, 300, 500);
SET LOCAL session_replication_role = origin;

SELECT pg_temp.act_as('a0000000-0000-4000-8000-00000000000a');
SET LOCAL ROLE authenticated;

-- 1. Mixed bill: 2 × product + custom amount, paid by card, till invoice number.
CREATE TEMP TABLE r1 AS SELECT public.create_sale_order(jsonb_build_object(
  'idempotency_key', 'pos-test-key-1',
  'receipt_number', 'S-261215-K7Q2-0001',
  'items', jsonb_build_array(
    jsonb_build_object('inventory_item_id', 'a1000000-0000-4000-8000-000000000001', 'quantity', 2, 'unit_price', 1000),
    jsonb_build_object('custom', true, 'item_name', 'Delivery fee', 'quantity', 1, 'unit_price', 700)),
  'payments', jsonb_build_array(jsonb_build_object('method', 'card', 'amount', 2700))
)) AS res;

SELECT pg_temp.ok('total is 2 700 (2 000 product + 700 custom)',
  (SELECT (res->'debt'->>'total_amount')::numeric = 2700 FROM r1));
SELECT pg_temp.ok('till invoice number kept as receipt number',
  (SELECT res->>'receiptNumber' = 'S-261215-K7Q2-0001' FROM r1));
SELECT pg_temp.ok('card payment recorded',
  (SELECT count(*) = 1 FROM public.payments WHERE payment_method = 'card' AND amount = 2700));
SELECT pg_temp.ok('stock moved only for the product (10 → 8)',
  (SELECT quantity = 8 FROM public.inventory_items WHERE id = 'a1000000-0000-4000-8000-000000000001'));
SELECT pg_temp.ok('custom line stored without product, cost 0',
  (SELECT count(*) = 1 FROM public.sales WHERE inventory_item_id IS NULL AND item_name = 'Delivery fee'
     AND cost_price = 0 AND sale_price = 700));
SELECT pg_temp.ok('custom line in debt_items',
  (SELECT count(*) = 1 FROM public.debt_items WHERE inventory_item_id IS NULL AND item_name = 'Delivery fee'));

-- 2. Replay with the same idempotency key (lost response / offline retry).
CREATE TEMP TABLE r2 AS SELECT public.create_sale_order(jsonb_build_object(
  'idempotency_key', 'pos-test-key-1',
  'receipt_number', 'S-261215-K7Q2-0001',
  'items', jsonb_build_array(
    jsonb_build_object('inventory_item_id', 'a1000000-0000-4000-8000-000000000001', 'quantity', 2, 'unit_price', 1000),
    jsonb_build_object('custom', true, 'item_name', 'Delivery fee', 'quantity', 1, 'unit_price', 700)),
  'payments', jsonb_build_array(jsonb_build_object('method', 'card', 'amount', 2700))
)) AS res;
SELECT pg_temp.ok('replay returns the same sale',
  (SELECT r1.res->'debt'->>'id' = r2.res->'debt'->>'id' FROM r1, r2));
SELECT pg_temp.ok('replay did not sell twice (one debt)', (SELECT count(*) = 1 FROM public.debts));
SELECT pg_temp.ok('replay did not deduct stock twice (still 8)',
  (SELECT quantity = 8 FROM public.inventory_items WHERE id = 'a1000000-0000-4000-8000-000000000001'));

-- 3. Same invoice number on a new sale: falls back to a server number, no clash.
CREATE TEMP TABLE r3 AS SELECT public.create_sale_order(jsonb_build_object(
  'idempotency_key', 'pos-test-key-2',
  'receipt_number', 'S-261215-K7Q2-0001',
  'items', jsonb_build_array(jsonb_build_object('custom', true, 'item_name', 'Service', 'quantity', 1, 'unit_price', 300)),
  'payments', jsonb_build_array(jsonb_build_object('method', 'cash', 'amount', 300))
)) AS res;
SELECT pg_temp.ok('taken invoice number replaced by R-…',
  (SELECT res->>'receiptNumber' LIKE 'R-%' FROM r3));

-- 4. Malformed invoice number is ignored.
CREATE TEMP TABLE r4 AS SELECT public.create_sale_order(jsonb_build_object(
  'idempotency_key', 'pos-test-key-3',
  'receipt_number', 'DROP TABLE x',
  'items', jsonb_build_array(jsonb_build_object('custom', true, 'item_name', 'Service', 'quantity', 1, 'unit_price', 300)),
  'payments', jsonb_build_array(jsonb_build_object('method', 'cash', 'amount', 300))
)) AS res;
SELECT pg_temp.ok('malformed invoice number not used', (SELECT res->>'receiptNumber' LIKE 'R-%' FROM r4));

-- 5. A custom line without a name is refused.
DO $$
BEGIN
  PERFORM public.create_sale_order(jsonb_build_object(
    'items', jsonb_build_array(jsonb_build_object('custom', true, 'item_name', '  ', 'quantity', 1, 'unit_price', 300)),
    'payments', jsonb_build_array(jsonb_build_object('method', 'cash', 'amount', 300))));
  RAISE EXCEPTION 'FAIL: nameless custom line was accepted';
EXCEPTION WHEN OTHERS THEN
  IF SQLERRM LIKE 'FAIL:%' THEN RAISE; END IF;
  RAISE NOTICE 'PASS  nameless custom line refused (%)', left(SQLERRM, 40);
END $$;

-- 6. Unknown payment method still refused.
DO $$
BEGIN
  PERFORM public.create_sale_order(jsonb_build_object(
    'items', jsonb_build_array(jsonb_build_object('custom', true, 'item_name', 'X', 'quantity', 1, 'unit_price', 300)),
    'payments', jsonb_build_array(jsonb_build_object('method', 'bitcoin', 'amount', 300))));
  RAISE EXCEPTION 'FAIL: unknown method accepted';
EXCEPTION WHEN OTHERS THEN
  IF SQLERRM LIKE 'FAIL:%' THEN RAISE; END IF;
  RAISE NOTICE 'PASS  unknown payment method refused';
END $$;

-- 7. Shop A still cannot sell shop B's product.
DO $$
BEGIN
  PERFORM public.create_sale_order(jsonb_build_object(
    'items', jsonb_build_array(jsonb_build_object('inventory_item_id', 'b1000000-0000-4000-8000-000000000001', 'quantity', 1)),
    'payments', jsonb_build_array(jsonb_build_object('method', 'cash', 'amount', 500))));
  RAISE EXCEPTION 'FAIL: cross-shop sale accepted';
EXCEPTION WHEN OTHERS THEN
  IF SQLERRM LIKE 'FAIL:%' THEN RAISE; END IF;
  RAISE NOTICE 'PASS  cross-shop product refused';
END $$;

-- 8. Audit row counts the custom line.
SELECT pg_temp.ok('audit records custom_line_count',
  (SELECT bool_or((metadata->>'custom_line_count')::int = 1) FROM public.financial_audit_log
     WHERE action = 'create_sale_order'));

RESET ROLE;
SELECT pg_temp.ok('shop B stock untouched',
  (SELECT quantity = 5 FROM public.inventory_items WHERE id = 'b1000000-0000-4000-8000-000000000001'));

ROLLBACK;
\echo 'pos custom lines / card checks passed'
