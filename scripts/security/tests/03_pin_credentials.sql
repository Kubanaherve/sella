-- Server-side PIN checks: conversion of existing PINs, new PINs, random
-- login passwords, lockout, and who may call what.
BEGIN;
\ir helpers.psql

DO $$
DECLARE
  v_owner_a UUID := t.id('owner_a');
  v_owner_b UUID := t.id('owner_b');
  v_cashier UUID := t.id('cashier_a');
  v_hash TEXT;
  v_secret TEXT;
  v_result JSONB;
  v_i INT;
BEGIN
  -- ---- client roles cannot reach the PIN store ---------------------------
  PERFORM t.as_user(v_owner_a);
  PERFORM t.ok(t.refused('SELECT * FROM public.pin_credentials'),
    'a signed-in user cannot read pin_credentials');
  PERFORM t.ok(t.refused(format('SELECT public.sella_check_pin(%L, %L)', v_owner_b, '5678')),
    'a signed-in user cannot test another account''s PIN');
  PERFORM t.ok(t.refused(format('SELECT public.sella_set_pin(%L, %L)', v_owner_b, '0000')),
    'a signed-in user cannot set a PIN directly');
  PERFORM t.ok(t.refused(format('SELECT public.sella_issue_login_password(%L)', v_owner_b)),
    'a signed-in user cannot obtain a login password');
  PERFORM t.as_anon();
  PERFORM t.ok(t.refused(format('SELECT public.sella_check_pin(%L, %L)', v_owner_a, '1234')),
    'anon cannot test a PIN');
  PERFORM t.ok(t.refused($q$SELECT public.verify_owner_pin('1234')$q$),
    'anon cannot call verify_owner_pin');

  -- ---- existing owner PIN is converted on first use ----------------------
  PERFORM t.as_service();
  PERFORM t.ok(public.sella_check_pin(v_owner_a, '9999') = 'wrong', 'wrong PIN is rejected');
  PERFORM t.ok(public.sella_check_pin(v_owner_a, '12a4') = 'wrong', 'non-numeric PIN is rejected');
  PERFORM t.ok(public.sella_check_pin(v_owner_a, '1234') = 'ok', 'existing owner PIN is accepted');
  PERFORM t.as_admin();
  SELECT pin_hash INTO v_hash FROM public.pin_credentials WHERE user_id = v_owner_a;
  PERFORM t.ok(v_hash LIKE '$2a$10$%', 'the PIN is stored as a salted bcrypt hash');
  PERFORM t.ok(
    (SELECT legacy_hash IS NOT NULL FROM public.pin_credentials WHERE user_id = v_owner_a),
    'the old password hash is kept for rollback');

  -- ---- login password is random and replaces the derived one -------------
  PERFORM t.as_service();
  v_secret := public.sella_issue_login_password(v_owner_a);
  PERFORM t.as_admin();
  PERFORM t.ok(v_secret ~ '^[0-9a-f]{64}$', 'the login password is 32 random bytes');
  SELECT encrypted_password INTO v_hash FROM auth.users WHERE id = v_owner_a;
  PERFORM t.ok(extensions.crypt(v_secret, v_hash) = v_hash, 'the Auth password is the issued one');
  PERFORM t.ok(extensions.crypt('sella_1234_0001', v_hash) <> v_hash,
    'the derived password no longer opens the account');
  PERFORM t.as_service();
  PERFORM t.ok(public.sella_issue_login_password(v_owner_a) <> v_secret,
    'each login gets a different password');
  PERFORM t.ok(public.sella_check_pin(v_owner_a, '1234') = 'ok',
    'the PIN still works after the password was replaced');

  -- ---- an account that has not been converted keeps its PIN --------------
  -- (this is what the manual "retire old passwords" step does)
  PERFORM public.sella_issue_login_password(v_owner_b);
  PERFORM t.as_admin();
  SELECT encrypted_password INTO v_hash FROM auth.users WHERE id = v_owner_b;
  PERFORM t.ok(extensions.crypt('sella_5678_0002', v_hash) <> v_hash,
    'retiring replaces the derived password');
  PERFORM t.as_service();
  PERFORM t.ok(public.sella_check_pin(v_owner_b, '0000') = 'wrong',
    'a retired account still rejects a wrong PIN');
  PERFORM t.ok(public.sella_check_pin(v_owner_b, '5678') = 'ok',
    'a retired account still accepts its PIN');

  -- ---- existing cashier PIN ---------------------------------------------
  PERFORM t.ok(public.sella_check_pin(v_cashier, '1234') = 'wrong', 'cashier: wrong PIN rejected');
  PERFORM t.ok(public.sella_check_pin(v_cashier, '4321') = 'ok', 'cashier: existing PIN accepted');

  -- ---- setting a new PIN -------------------------------------------------
  PERFORM public.sella_set_pin(v_owner_a, '2468');
  PERFORM t.ok(public.sella_check_pin(v_owner_a, '1234') = 'wrong', 'the old PIN stops working');
  PERFORM t.ok(public.sella_check_pin(v_owner_a, '2468') = 'ok', 'the new PIN works');
  PERFORM t.ok(t.refused(format('SELECT public.sella_set_pin(%L, %L)', v_owner_a, '12')),
    'a PIN shorter than 4 digits is refused');
  PERFORM t.as_admin();
  PERFORM t.ok(
    (SELECT legacy_hash IS NULL FROM public.pin_credentials WHERE user_id = v_owner_a),
    'changing the PIN discards the old password hash');

  -- ---- an account with an ordinary password is not a PIN account ---------
  INSERT INTO auth.users (id, email, encrypted_password, raw_user_meta_data)
  VALUES ('00000000-0000-4000-8000-0000000000aa', 'admin@example.test',
          extensions.crypt('a-real-password', extensions.gen_salt('bf', 4)),
          '{"business_name": "Shop C", "phone_normalized": "+250780000003"}');
  INSERT INTO auth.users (id, email, encrypted_password, raw_user_meta_data)
  VALUES ('00000000-0000-4000-8000-0000000000ab', 'nopass@example.test', NULL,
          '{"business_name": "Shop D", "phone_normalized": "+250780000004"}');
  PERFORM t.as_service();
  PERFORM t.ok(public.sella_check_pin('00000000-0000-4000-8000-0000000000aa', '1234') = 'wrong',
    'no PIN matches an account with an ordinary password');
  PERFORM t.ok(public.sella_check_pin('00000000-0000-4000-8000-0000000000ab', '1234') = 'unset',
    'an account without a password reports unset');

  -- ---- verify_owner_pin: lockout counts failed attempts ------------------
  PERFORM t.as_user(v_cashier, 'cashier', t.id('cashier_session'));
  PERFORM t.ok(public.verify_owner_pin('2468') = 'forbidden', 'a cashier cannot use verify_owner_pin');
  PERFORM t.as_user(v_owner_a);
  PERFORM t.ok(public.verify_owner_pin('2468') = 'ok', 'owner confirms their own PIN');
  FOR v_i IN 1..8 LOOP
    PERFORM t.ok(public.verify_owner_pin('0000') = 'wrong', 'wrong PIN attempt ' || v_i);
  END LOOP;
  PERFORM t.ok(public.verify_owner_pin('2468') = 'locked',
    'after 8 wrong attempts even the right PIN is locked out');

  -- ---- delete_debt_owner -------------------------------------------------
  PERFORM t.as_user(v_owner_b);
  PERFORM t.ok(
    t.refused(format('SELECT public.delete_debt_owner(%L, %L)', t.id('debt_a'), '5678')),
    'owner B cannot delete shop A''s debt even with their own PIN');
  PERFORM t.as_user(v_owner_a);
  v_result := public.delete_debt_owner(t.id('debt_a'), '0000');
  PERFORM t.ok((v_result ->> 'deleted') = 'false' AND (v_result ->> 'reason') = 'wrong_pin',
    'a wrong PIN does not delete the debt');
  PERFORM t.ok(t.count_of('SELECT 1 FROM public.debts') = 1, 'the debt is still there');
  v_result := public.delete_debt_owner(t.id('debt_a'), '2468');
  PERFORM t.ok((v_result ->> 'deleted') = 'true', 'the right PIN deletes the debt');
  PERFORM t.ok(t.count_of('SELECT 1 FROM public.debts') = 0, 'the debt is gone');
  PERFORM t.ok(
    (SELECT quantity FROM public.inventory_items WHERE id = t.id('item_a')) = 12,
    'stock from the deleted debt is returned');
  PERFORM t.as_admin();
  PERFORM t.ok(
    (SELECT attempt_count FROM public.auth_rate_limits
      WHERE bucket_key = 'debt-delete:' || v_owner_a::text) IS NULL,
    'a successful delete clears the attempt counter');

  -- ---- deleting the Auth user removes the PIN ----------------------------
  DELETE FROM auth.users WHERE id = v_cashier;
  PERFORM t.ok(
    NOT EXISTS (SELECT 1 FROM public.pin_credentials WHERE user_id = v_cashier),
    'deleting an account deletes its PIN hash');
END $$;

ROLLBACK;
