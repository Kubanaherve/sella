-- ============================================================================
-- Sella: tenant isolation and permission test (behavioural)
--
-- Acts as two shop owners (A, B), a cashier of each shop, and an anonymous
-- visitor, and tries the reads and writes each must NOT be able to do.
-- Everything runs in one transaction that is ROLLED BACK at the end.
--
-- Run it on a throwaway or local database only — never on production:
--   psql "$LOCAL_DB_URL" -v ON_ERROR_STOP=1 -f supabase/verification/tenant_isolation_behaviour.sql
-- A failed check stops the script with "FAIL: ...". "KNOWN:" lines are open
-- findings recorded in SECURITY_AND_STORE_AUDIT.md, not failures.
-- ============================================================================
\set ON_ERROR_STOP 1
BEGIN;

-- ---------------------------------------------------------------- helpers --
CREATE FUNCTION pg_temp.act_as(p_uid uuid, p_app_role text DEFAULT NULL, p_session uuid DEFAULT NULL) RETURNS void
LANGUAGE sql AS $$
  SELECT set_config(
    'request.jwt.claims',
    json_build_object(
      'sub', p_uid, 'role', 'authenticated', 'session_id', p_session,
      'app_metadata', CASE WHEN p_app_role IS NULL THEN '{}'::json ELSE json_build_object('role', p_app_role) END
    )::text,
    true);
$$;

-- Runs p_sql; passes if it is refused or touches no row.
CREATE FUNCTION pg_temp.expect_blocked(p_label text, p_sql text) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE n int;
BEGIN
  BEGIN
    EXECUTE p_sql;
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n > 0 THEN
      RAISE EXCEPTION 'FAIL: % (% row(s) affected)', p_label, n;
    END IF;
    RAISE NOTICE 'PASS  %  (no rows)', p_label;
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE 'FAIL:%' THEN RAISE; END IF;
    RAISE NOTICE 'PASS  %  (refused %: %)', p_label, SQLSTATE, left(SQLERRM, 70);
  END;
END $$;

CREATE FUNCTION pg_temp.expect_count(p_label text, p_sql text, p_expected int) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE n int;
BEGIN
  EXECUTE 'SELECT count(*) FROM (' || p_sql || ') q' INTO n;
  IF n IS DISTINCT FROM p_expected THEN
    RAISE EXCEPTION 'FAIL: % (expected %, got %)', p_label, p_expected, n;
  END IF;
  RAISE NOTICE 'PASS  %  (% row(s))', p_label, n;
END $$;

CREATE FUNCTION pg_temp.expect_text(p_label text, p_sql text, p_expected text) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE v text;
BEGIN
  EXECUTE p_sql INTO v;
  IF v IS DISTINCT FROM p_expected THEN
    RAISE EXCEPTION 'FAIL: % (expected %, got %)', p_label, p_expected, v;
  END IF;
  RAISE NOTICE 'PASS  %  (%)', p_label, v;
END $$;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA pg_temp TO anon, authenticated;

-- ------------------------------------------------------------------- seed --
-- Fixed test ids; the new-user trigger creates the owners' profiles.
INSERT INTO auth.users (id, email, raw_app_meta_data, raw_user_meta_data) VALUES
  ('a0000000-0000-4000-8000-00000000000a', 'iso-owner-a@test.local', '{}',
   '{"business_name":"Iso Shop A","phone":"0789900001","phone_normalized":"+250789900001"}'),
  ('b0000000-0000-4000-8000-00000000000b', 'iso-owner-b@test.local', '{}',
   '{"business_name":"Iso Shop B","phone":"0789900002","phone_normalized":"+250789900002"}'),
  ('c0000000-0000-4000-8000-00000000000c', 'iso-cashier-a@staff.sella.app', '{"role":"cashier"}', '{}'),
  ('d0000000-0000-4000-8000-00000000000d', 'iso-cashier-b@staff.sella.app', '{"role":"cashier"}', '{}');

SELECT public.sella_set_pin('a0000000-0000-4000-8000-00000000000a', '2468');
SELECT public.sella_set_pin('b0000000-0000-4000-8000-00000000000b', '1357');

-- A cashier's access is bound to their current session id (one active device).
INSERT INTO public.shop_staff (owner_id, shop_code, name, phone, phone_normalized, status, auth_user_id, current_session_id)
SELECT 'a0000000-0000-4000-8000-00000000000a', shop_code, 'Cashier A', '0789900003', '+250789900003', 'active',
       'c0000000-0000-4000-8000-00000000000c', '5c000000-0000-4000-8000-00000000000c'
FROM public.profiles WHERE user_id = 'a0000000-0000-4000-8000-00000000000a';
INSERT INTO public.shop_staff (owner_id, shop_code, name, phone, phone_normalized, status, auth_user_id, current_session_id)
SELECT 'b0000000-0000-4000-8000-00000000000b', shop_code, 'Cashier B', '0789900004', '+250789900004', 'active',
       'd0000000-0000-4000-8000-00000000000d', '5d000000-0000-4000-8000-00000000000d'
FROM public.profiles WHERE user_id = 'b0000000-0000-4000-8000-00000000000b';

-- Business rows seeded with triggers paused (the write guard needs a signed-in user).
SET LOCAL session_replication_role = replica;
INSERT INTO public.inventory_items (id, user_id, item_name, quantity, cost_price, selling_price) VALUES
  ('a1000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-00000000000a', 'Iso Rice A', 10, 800, 1000),
  ('b1000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-00000000000b', 'Iso Soap B', 5, 300, 500);
INSERT INTO public.clients (id, user_id, name) VALUES
  ('a2000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-00000000000a', 'Iso Client A'),
  ('b2000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-00000000000b', 'Iso Client B');
INSERT INTO public.sales (user_id, item_name, quantity, cost_price, sale_price) VALUES
  ('a0000000-0000-4000-8000-00000000000a', 'Iso Rice A', 1, 800, 1000),
  ('b0000000-0000-4000-8000-00000000000b', 'Iso Soap B', 1, 300, 500);
INSERT INTO public.financial_audit_log (user_id, shop_user_id, entity_type, action, amount) VALUES
  ('a0000000-0000-4000-8000-00000000000a', 'a0000000-0000-4000-8000-00000000000a', 'sale', 'test', 1000);
SET LOCAL session_replication_role = origin;

-- ================================================================ owner A ==
SELECT pg_temp.act_as('a0000000-0000-4000-8000-00000000000a');
SET LOCAL ROLE authenticated;

SELECT pg_temp.expect_count('A sees only own inventory', 'SELECT 1 FROM public.inventory_items', 1);
SELECT pg_temp.expect_count('A sees none of B''s inventory',
  $q$SELECT 1 FROM public.inventory_items WHERE user_id = 'b0000000-0000-4000-8000-00000000000b'$q$, 0);
SELECT pg_temp.expect_count('A sees only own clients', 'SELECT 1 FROM public.clients', 1);
SELECT pg_temp.expect_count('A sees only own sales', 'SELECT 1 FROM public.sales', 1);
SELECT pg_temp.expect_count('A sees only own profile', 'SELECT 1 FROM public.profiles', 1);
SELECT pg_temp.expect_count('A sees only own subscription', 'SELECT 1 FROM public.user_subscriptions', 1);
SELECT pg_temp.expect_count('A sees only own staff', 'SELECT 1 FROM public.shop_staff', 1);
SELECT pg_temp.expect_count('A sees only own audit rows', 'SELECT 1 FROM public.financial_audit_log', 1);

SELECT pg_temp.expect_blocked('A cannot create a product in B''s shop',
  $q$INSERT INTO public.inventory_items (user_id, item_name, quantity, cost_price, selling_price)
     VALUES ('b0000000-0000-4000-8000-00000000000b', 'x', 1, 1, 1)$q$);
SELECT pg_temp.expect_blocked('A cannot change B''s price (IDOR by id)',
  $q$UPDATE public.inventory_items SET selling_price = 1 WHERE id = 'b1000000-0000-4000-8000-000000000001'$q$);
SELECT pg_temp.expect_blocked('A cannot delete B''s sales',
  $q$DELETE FROM public.sales WHERE user_id = 'b0000000-0000-4000-8000-00000000000b'$q$);
SELECT pg_temp.expect_blocked('A cannot move own product into B''s shop',
  $q$UPDATE public.inventory_items SET user_id = 'b0000000-0000-4000-8000-00000000000b'
     WHERE id = 'a1000000-0000-4000-8000-000000000001'$q$);
SELECT pg_temp.expect_blocked('A cannot rename B''s client',
  $q$UPDATE public.clients SET name = 'hacked' WHERE id = 'b2000000-0000-4000-8000-000000000001'$q$);

-- privilege escalation
SELECT pg_temp.expect_blocked('A cannot make self super-admin',
  $q$UPDATE public.profiles SET is_superadmin = true WHERE user_id = 'a0000000-0000-4000-8000-00000000000a'$q$);
SELECT pg_temp.expect_blocked('A cannot upgrade own subscription to paid Pro',
  $q$UPDATE public.user_subscriptions SET status = 'active', plan_tier = 'annual', is_pro = true
     WHERE user_id = 'a0000000-0000-4000-8000-00000000000a'$q$);
SELECT pg_temp.expect_blocked('A cannot insert a paid subscription',
  $q$INSERT INTO public.user_subscriptions (user_id, plan_tier, status, is_pro)
     VALUES ('a0000000-0000-4000-8000-00000000000a', 'annual', 'active', true)$q$);
SELECT pg_temp.expect_blocked('A cannot record a completed payment for self',
  $q$INSERT INTO public.subscription_payments (user_id, amount, status, plan_tier, payment_method)
     VALUES ('a0000000-0000-4000-8000-00000000000a', 1, 'completed', 'annual', 'momo_manual')$q$);
SELECT pg_temp.expect_blocked('A cannot mark a pending payment completed',
  $q$UPDATE public.subscription_payments SET status = 'completed'
     WHERE user_id = 'a0000000-0000-4000-8000-00000000000a'$q$);

-- audit log is read-only for users
SELECT pg_temp.expect_blocked('A cannot add audit rows',
  $q$INSERT INTO public.financial_audit_log (user_id, shop_user_id, entity_type, action)
     VALUES ('a0000000-0000-4000-8000-00000000000a', 'a0000000-0000-4000-8000-00000000000a', 'sale', 'fake')$q$);
SELECT pg_temp.expect_blocked('A cannot edit audit rows',
  $q$UPDATE public.financial_audit_log SET amount = 0$q$);
SELECT pg_temp.expect_blocked('A cannot delete audit rows',
  $q$DELETE FROM public.financial_audit_log$q$);

-- PIN secrets and the lockout counter are out of reach
SELECT pg_temp.expect_blocked('A cannot read PIN hashes', $q$SELECT * FROM public.pin_credentials$q$);
SELECT pg_temp.expect_blocked('A cannot clear own lockout counter', $q$DELETE FROM public.auth_rate_limits$q$);
SELECT pg_temp.expect_blocked('A cannot call sella_check_pin for B',
  $q$SELECT public.sella_check_pin('b0000000-0000-4000-8000-00000000000b', '1357')$q$);
SELECT pg_temp.expect_blocked('A cannot set B''s PIN',
  $q$SELECT public.sella_set_pin('b0000000-0000-4000-8000-00000000000b', '0000')$q$);
SELECT pg_temp.expect_blocked('A cannot call the rate limiter directly',
  $q$SELECT * FROM public.check_auth_rate_limit('owner-pin:x', 999, 1, 1)$q$);
SELECT pg_temp.expect_blocked('A cannot read OTP codes', $q$SELECT * FROM public.otp_verifications$q$);

-- staff takeover
SELECT pg_temp.expect_blocked('A cannot attach B''s cashier login to shop A',
  $q$INSERT INTO public.shop_staff (owner_id, shop_code, name, phone, phone_normalized, status, auth_user_id)
     VALUES ('a0000000-0000-4000-8000-00000000000a', 'X', 'Stolen', '0789900009', '+250789900009', 'active',
             'd0000000-0000-4000-8000-00000000000d')$q$);
SELECT pg_temp.expect_blocked('A cannot hand own staff row to B',
  $q$UPDATE public.shop_staff SET owner_id = 'b0000000-0000-4000-8000-00000000000b'
     WHERE owner_id = 'a0000000-0000-4000-8000-00000000000a'$q$);

-- IDOR through the sale RPC: B's product id in A's sale
SELECT pg_temp.expect_blocked('A cannot sell B''s product through create_sale_order',
  $q$SELECT public.create_sale_order(jsonb_build_object(
       'items', jsonb_build_array(jsonb_build_object(
          'inventory_item_id', 'b1000000-0000-4000-8000-000000000001', 'quantity', 1)),
       'payments', jsonb_build_array(jsonb_build_object('method', 'cash', 'amount', 500))))$q$);

-- owner PIN lockout: 8 wrong tries allowed, then locked even for the right PIN
DO $$
DECLARE i int; r text;
BEGIN
  FOR i IN 1..8 LOOP
    r := public.verify_owner_pin('0000');
    IF r <> 'wrong' THEN RAISE EXCEPTION 'FAIL: try % returned % (expected wrong)', i, r; END IF;
  END LOOP;
  r := public.verify_owner_pin('0000');
  IF r <> 'locked' THEN RAISE EXCEPTION 'FAIL: 9th try returned % (expected locked)', r; END IF;
  r := public.verify_owner_pin('2468');
  IF r <> 'locked' THEN RAISE EXCEPTION 'FAIL: right PIN while locked returned % (expected locked)', r; END IF;
  RAISE NOTICE 'PASS  owner PIN locks after 8 wrong tries; right PIN refused while locked';
END $$;

RESET ROLE;

-- ================================================================ owner B ==
SELECT pg_temp.act_as('b0000000-0000-4000-8000-00000000000b');
SET LOCAL ROLE authenticated;
SELECT pg_temp.expect_text('B''s PIN check is unaffected by A''s lockout',
  $q$SELECT public.verify_owner_pin('1357')$q$, 'ok');
SELECT pg_temp.expect_count('B sees only own inventory', 'SELECT 1 FROM public.inventory_items', 1);
RESET ROLE;

-- B's stock is unchanged by anything A tried
SELECT pg_temp.expect_text('B''s stock and price unchanged',
  $q$SELECT quantity || '@' || selling_price::int FROM public.inventory_items
     WHERE id = 'b1000000-0000-4000-8000-000000000001'$q$, '5@500');

-- ============================================================= cashier A ==
-- An old or signed-out session (session id no longer current) sees nothing.
SELECT pg_temp.act_as('c0000000-0000-4000-8000-00000000000c', 'cashier', '5c000000-0000-4000-8000-0000000000ff');
SET LOCAL ROLE authenticated;
SELECT pg_temp.expect_count('Cashier on a revoked session sees nothing', 'SELECT 1 FROM public.inventory_items', 0);
RESET ROLE;

SELECT pg_temp.act_as('c0000000-0000-4000-8000-00000000000c', 'cashier', '5c000000-0000-4000-8000-00000000000c');
SET LOCAL ROLE authenticated;

SELECT pg_temp.expect_count('Cashier A sees shop A''s products', 'SELECT 1 FROM public.inventory_items', 1);
SELECT pg_temp.expect_count('Cashier A sees none of shop B',
  $q$SELECT 1 FROM public.inventory_items WHERE user_id = 'b0000000-0000-4000-8000-00000000000b'$q$, 0);
SELECT pg_temp.expect_count('Cashier A sees shop A''s sales only', 'SELECT 1 FROM public.sales', 1);
SELECT pg_temp.expect_blocked('Cashier cannot change prices',
  $q$UPDATE public.inventory_items SET selling_price = 1$q$);
SELECT pg_temp.expect_blocked('Cashier cannot add products',
  $q$INSERT INTO public.inventory_items (user_id, item_name, quantity, cost_price, selling_price)
     VALUES ('a0000000-0000-4000-8000-00000000000a', 'x', 1, 1, 1)$q$);
SELECT pg_temp.expect_blocked('Cashier cannot delete sales', $q$DELETE FROM public.sales$q$);
SELECT pg_temp.expect_blocked('Cashier cannot edit customers', $q$UPDATE public.clients SET name = 'x'$q$);
SELECT pg_temp.expect_blocked('Cashier cannot edit the owner profile', $q$UPDATE public.profiles SET business_name = 'x'$q$);
SELECT pg_temp.expect_blocked('Cashier cannot change staff rows', $q$UPDATE public.shop_staff SET status = 'active', name = 'x'$q$);
SELECT pg_temp.expect_text('Cashier is refused the owner PIN check',
  $q$SELECT public.verify_owner_pin('2468')$q$, 'forbidden');

DO $$
DECLARE v numeric;
BEGIN
  SELECT cost_price INTO v FROM public.inventory_items LIMIT 1;
  IF v IS NOT NULL THEN
    RAISE NOTICE 'KNOWN A2: a cashier login can read cost_price through the API (value %); the app hides it', v;
  END IF;
END $$;
RESET ROLE;

-- ================================================================== anon ==
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
SET LOCAL ROLE anon;
SELECT pg_temp.expect_blocked('Anonymous sees no products', 'SELECT * FROM public.inventory_items');
SELECT pg_temp.expect_blocked('Anonymous sees no profiles', 'SELECT * FROM public.profiles');
SELECT pg_temp.expect_blocked('Anonymous sees no sales', 'SELECT * FROM public.sales');
SELECT pg_temp.expect_blocked('Anonymous sees no customers', 'SELECT * FROM public.clients');
SELECT pg_temp.expect_blocked('Anonymous cannot insert products',
  $q$INSERT INTO public.inventory_items (user_id, item_name, quantity, cost_price, selling_price)
     VALUES ('a0000000-0000-4000-8000-00000000000a', 'x', 1, 1, 1)$q$);
SELECT pg_temp.expect_blocked('Anonymous cannot check an owner PIN', $q$SELECT public.verify_owner_pin('2468')$q$);
RESET ROLE;

-- ====================================================== billing documents ==
-- Invoice and receipt numbers come from the database, once, when the server
-- confirms a payment. Statements below without SET ROLE run as the server.
SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);
INSERT INTO public.subscription_payments
  (id, user_id, amount, plan_tier, product_plan, payment_method, status, reference_id) VALUES
  ('a6000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-00000000000a', 15000, 'monthly', 'normal', 'momo_paypack', 'pending', 'ISO-REF-A1'),
  ('a6000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-00000000000a', 15000, 'monthly', 'normal', 'momo_paypack', 'pending', 'ISO-REF-A2'),
  ('a6000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-00000000000a', 15000, 'monthly', 'normal', 'momo_manual', 'pending', 'ISO-REF-A3'),
  ('b6000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-00000000000b', 15000, 'monthly', 'normal', 'momo_paypack', 'pending', 'ISO-REF-B1');

SELECT pg_temp.expect_count('Pending payment has no invoice or receipt number',
  $q$SELECT 1 FROM public.subscription_payments WHERE id = 'a6000000-0000-4000-8000-000000000001'
     AND invoice_number IS NULL AND receipt_number IS NULL$q$, 1);
UPDATE public.subscription_payments SET receipt_number = 'RCT-FAKE'
  WHERE id = 'a6000000-0000-4000-8000-000000000002';
SELECT pg_temp.expect_count('A receipt number cannot be put on an unconfirmed payment',
  $q$SELECT 1 FROM public.subscription_payments WHERE id = 'a6000000-0000-4000-8000-000000000002'
     AND receipt_number IS NULL$q$, 1);

UPDATE public.subscription_payments
  SET status = 'completed', verified_at = now(), applied_period_end = now() + interval '30 days'
  WHERE id IN ('a6000000-0000-4000-8000-000000000001', 'b6000000-0000-4000-8000-000000000001');
SELECT pg_temp.expect_count('Confirmed payment gets an INV- and an RCT- number',
  $q$SELECT 1 FROM public.subscription_payments WHERE id = 'a6000000-0000-4000-8000-000000000001'
     AND invoice_number ~ '^INV-[0-9]{4}-[0-9]{6}$' AND receipt_number ~ '^RCT-[0-9]{4}-[0-9]{6}$'$q$, 1);
SELECT pg_temp.expect_count('Two shops never share a document number',
  $q$SELECT 1 FROM public.subscription_payments
     WHERE id IN ('a6000000-0000-4000-8000-000000000001', 'b6000000-0000-4000-8000-000000000001')
     HAVING count(DISTINCT invoice_number) = 2 AND count(DISTINCT receipt_number) = 2$q$, 1);

CREATE TEMP TABLE iso_numbers ON COMMIT DROP AS
  SELECT invoice_number, receipt_number FROM public.subscription_payments
  WHERE id = 'a6000000-0000-4000-8000-000000000001';
-- A second confirmation (webhook retry) and a later edit keep the same numbers.
UPDATE public.subscription_payments SET status = 'completed', admin_notes = 'webhook retry',
  invoice_number = 'INV-0000-999999', receipt_number = NULL
  WHERE id = 'a6000000-0000-4000-8000-000000000001';
SELECT pg_temp.expect_count('A repeated confirmation keeps the same invoice and receipt numbers',
  $q$SELECT 1 FROM public.subscription_payments sp JOIN iso_numbers n
     ON n.invoice_number = sp.invoice_number AND n.receipt_number = sp.receipt_number
     WHERE sp.id = 'a6000000-0000-4000-8000-000000000001'$q$, 1);

UPDATE public.subscription_payments SET status = 'rejected'
  WHERE id = 'a6000000-0000-4000-8000-000000000002';
SELECT pg_temp.expect_count('A failed payment gets no receipt',
  $q$SELECT 1 FROM public.subscription_payments WHERE id = 'a6000000-0000-4000-8000-000000000002'
     AND receipt_number IS NULL AND invoice_number IS NULL$q$, 1);

-- Owner A
SELECT pg_temp.act_as('a0000000-0000-4000-8000-00000000000a');
SET LOCAL ROLE authenticated;
SELECT pg_temp.expect_count('A''s billing history lists only A''s payments',
  $q$SELECT 1 FROM public.list_my_billing_history()$q$, 3);
SELECT pg_temp.expect_count('A''s history has exactly one paid document set',
  $q$SELECT 1 FROM public.list_my_billing_history() WHERE receipt_number IS NOT NULL$q$, 1);
SELECT pg_temp.expect_count('A cannot fetch B''s documents by payment id',
  $q$SELECT 1 FROM public.list_my_billing_history(NULL, NULL, 'b6000000-0000-4000-8000-000000000001')$q$, 0);
SELECT pg_temp.expect_count('A cannot read B''s payment rows directly',
  $q$SELECT 1 FROM public.subscription_payments WHERE user_id = 'b0000000-0000-4000-8000-00000000000b'$q$, 0);
SELECT pg_temp.expect_text('Billing period of a monthly payment is 30 days',
  $q$SELECT (period_end - period_start)::text FROM public.list_my_billing_history()
     WHERE payment_id = 'a6000000-0000-4000-8000-000000000001'$q$, '30 days');
SELECT pg_temp.expect_count('Date filter excludes documents outside the range',
  $q$SELECT 1 FROM public.list_my_billing_history(current_date + 1, NULL)$q$, 0);
SELECT pg_temp.expect_blocked('A cannot change the amount of own pending payment',
  $q$UPDATE public.subscription_payments SET amount = 1 WHERE id = 'a6000000-0000-4000-8000-000000000003'$q$);
SELECT pg_temp.expect_blocked('A cannot change the plan of own pending payment',
  $q$UPDATE public.subscription_payments SET plan_tier = 'annual', product_plan = 'pro'
     WHERE id = 'a6000000-0000-4000-8000-000000000003'$q$);
SELECT pg_temp.expect_text('A can still attach a proof image to own pending payment',
  $q$WITH u AS (UPDATE public.subscription_payments SET proof_image_url = 'proof.jpg'
     WHERE id = 'a6000000-0000-4000-8000-000000000003' RETURNING 1) SELECT count(*)::text FROM u$q$, '1');
SELECT pg_temp.expect_text('A cannot give own new payment a receipt number',
  $q$WITH i AS (INSERT INTO public.subscription_payments (user_id, amount, plan_tier, payment_method, status, receipt_number)
     VALUES ('a0000000-0000-4000-8000-00000000000a', 15000, 'monthly', 'momo_manual', 'pending', 'RCT-FAKE')
     RETURNING receipt_number) SELECT COALESCE(receipt_number, 'none') FROM i$q$, 'none');
SELECT pg_temp.expect_blocked('A cannot edit the numbers of a paid document',
  $q$UPDATE public.subscription_payments SET receipt_number = 'RCT-EDIT'
     WHERE id = 'a6000000-0000-4000-8000-000000000001'$q$);
RESET ROLE;

-- Owner B sees only B's document
SELECT pg_temp.act_as('b0000000-0000-4000-8000-00000000000b');
SET LOCAL ROLE authenticated;
SELECT pg_temp.expect_count('B''s billing history has only B''s document',
  $q$SELECT 1 FROM public.list_my_billing_history()
     WHERE payment_id = 'b6000000-0000-4000-8000-000000000001' AND receipt_number IS NOT NULL$q$, 1);
SELECT pg_temp.expect_count('B sees none of A''s documents',
  $q$SELECT 1 FROM public.list_my_billing_history() WHERE payment_id::text LIKE 'a6%'$q$, 0);
RESET ROLE;

-- Cashier A and anonymous
SELECT pg_temp.act_as('c0000000-0000-4000-8000-00000000000c', 'cashier', '5c000000-0000-4000-8000-00000000000c');
SET LOCAL ROLE authenticated;
SELECT pg_temp.expect_count('Cashier A sees none of the owner''s billing documents',
  $q$SELECT 1 FROM public.list_my_billing_history()$q$, 0);
RESET ROLE;
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
SET LOCAL ROLE anon;
SELECT pg_temp.expect_blocked('Anonymous cannot list billing documents',
  $q$SELECT * FROM public.list_my_billing_history()$q$);
RESET ROLE;

-- ======================================================= account deletion ==
-- Deleting shop A in the order delete-account uses (keep in step with
-- USER_SCOPED_TABLES in supabase/functions/_shared/accountDeletion.ts), as the
-- service role, with linked rows in every table. Must not hit a foreign-key
-- error and must leave shop B untouched.
SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);
SET LOCAL session_replication_role = replica;
INSERT INTO public.debts (id, user_id, client_id, total_amount, remaining_balance, status) VALUES
  ('a3000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-00000000000a',
   'a2000000-0000-4000-8000-000000000001', 1000, 500, 'active');
INSERT INTO public.debt_items (user_id, debt_id, item_name, inventory_item_id) VALUES
  ('a0000000-0000-4000-8000-00000000000a', 'a3000000-0000-4000-8000-000000000001', 'Iso Rice A',
   'a1000000-0000-4000-8000-000000000001');
INSERT INTO public.payments (user_id, client_id, debt_id, amount, payment_method) VALUES
  ('a0000000-0000-4000-8000-00000000000a', 'a2000000-0000-4000-8000-000000000001',
   'a3000000-0000-4000-8000-000000000001', 500, 'cash');
UPDATE public.sales SET debt_id = 'a3000000-0000-4000-8000-000000000001',
  client_id = 'a2000000-0000-4000-8000-000000000001', inventory_item_id = 'a1000000-0000-4000-8000-000000000001'
  WHERE user_id = 'a0000000-0000-4000-8000-00000000000a';
INSERT INTO public.sale_refunds (user_id, debt_id, amount) VALUES
  ('a0000000-0000-4000-8000-00000000000a', 'a3000000-0000-4000-8000-000000000001', 100);
INSERT INTO public.subscription_payments (id, user_id, amount, payment_method) VALUES
  ('a4000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-00000000000a', 1000, 'momo_manual');
INSERT INTO public.billing_notifications (user_id, kind, title, payment_id) VALUES
  ('a0000000-0000-4000-8000-00000000000a', 'test', 'Iso', 'a4000000-0000-4000-8000-000000000001');
INSERT INTO public.marketplace_orders (id, user_id, shop_code, order_number, customer_name, customer_phone) VALUES
  ('a5000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-00000000000a', 'X', 'ISO-1', 'Buyer', '0789900005');
INSERT INTO public.marketplace_order_items (order_id, item_name, inventory_item_id) VALUES
  ('a5000000-0000-4000-8000-000000000001', 'Iso Rice A', 'a1000000-0000-4000-8000-000000000001');
INSERT INTO public.devices (user_id, platform, push_token) VALUES ('a0000000-0000-4000-8000-00000000000a', 'web', 'iso');
INSERT INTO public.app_settings (user_id, setting_key) VALUES ('a0000000-0000-4000-8000-00000000000a', 'iso');
SET LOCAL session_replication_role = origin;

DO $$
DECLARE
  a uuid := 'a0000000-0000-4000-8000-00000000000a';
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['debt_items','payments','sale_refunds','sales','debts','clients','inventory_items',
                           'app_settings','billing_notifications','subscription_payments','user_subscriptions',
                           'devices','financial_audit_log'] LOOP
    EXECUTE format('DELETE FROM public.%I WHERE user_id = $1', t) USING a;
  END LOOP;
  DELETE FROM public.marketplace_order_items WHERE order_id IN (SELECT id FROM public.marketplace_orders WHERE user_id = a);
  DELETE FROM public.marketplace_orders WHERE user_id = a;
  IF to_regclass('public.workspaces') IS NOT NULL THEN
    EXECUTE 'DELETE FROM public.workspaces WHERE owner_id = ANY($1)'
      USING ARRAY[a, 'c0000000-0000-4000-8000-00000000000c'::uuid];
  END IF;
  DELETE FROM auth.users WHERE id = 'c0000000-0000-4000-8000-00000000000c';
  DELETE FROM public.shop_staff WHERE owner_id = a;
  DELETE FROM public.profiles WHERE user_id = a;
  DELETE FROM auth.users WHERE id = a;
  RAISE NOTICE 'PASS  shop A deleted in the delete-account order without a foreign-key error';
END $$;

SELECT pg_temp.expect_count('Nothing of shop A is left',
  $q$SELECT 1 FROM public.inventory_items WHERE user_id = 'a0000000-0000-4000-8000-00000000000a'
     UNION ALL SELECT 1 FROM public.sales WHERE user_id = 'a0000000-0000-4000-8000-00000000000a'
     UNION ALL SELECT 1 FROM public.clients WHERE user_id = 'a0000000-0000-4000-8000-00000000000a'
     UNION ALL SELECT 1 FROM public.pin_credentials WHERE user_id = 'a0000000-0000-4000-8000-00000000000a'
     UNION ALL SELECT 1 FROM public.profiles WHERE user_id = 'a0000000-0000-4000-8000-00000000000a'$q$, 0);
SELECT pg_temp.expect_count('Shop B is untouched',
  $q$SELECT 1 FROM public.inventory_items WHERE user_id = 'b0000000-0000-4000-8000-00000000000b'
     UNION ALL SELECT 1 FROM public.sales WHERE user_id = 'b0000000-0000-4000-8000-00000000000b'
     UNION ALL SELECT 1 FROM public.clients WHERE user_id = 'b0000000-0000-4000-8000-00000000000b'
     UNION ALL SELECT 1 FROM public.profiles WHERE user_id = 'b0000000-0000-4000-8000-00000000000b'$q$, 4);

\echo 'All isolation checks passed. Rolling back.'
ROLLBACK;
