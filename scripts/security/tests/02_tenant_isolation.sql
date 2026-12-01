-- Tenant isolation: what the anon key, another shop's owner, and a cashier
-- can read and write.
BEGIN;
\ir helpers.psql

DO $$
DECLARE
  v_table TEXT;
  v_owner_a UUID := t.id('owner_a');
  v_owner_b UUID := t.id('owner_b');
  v_cashier UUID := t.id('cashier_a');
  v_session UUID := t.id('cashier_session');
BEGIN
  -- ---- anonymous (public anon key) --------------------------------------
  PERFORM t.as_anon();
  FOREACH v_table IN ARRAY ARRAY[
    'profiles', 'clients', 'debts', 'debt_items', 'payments', 'sales',
    'inventory_items', 'app_settings', 'shop_staff', 'user_subscriptions',
    'subscription_payments', 'financial_audit_log', 'marketplace_orders',
    'marketplace_order_items', 'auth_rate_limits', 'otp_verifications',
    'pin_credentials', 'billing_notifications', 'devices', 'sale_refunds'
  ]
  LOOP
    PERFORM t.ok(
      t.count_of(format('SELECT 1 FROM public.%I', v_table)) = 0,
      format('anon reads no rows from %s', v_table)
    );
  END LOOP;

  PERFORM t.ok(
    t.refused(format(
      $q$INSERT INTO public.marketplace_orders (user_id, order_number, customer_name, customer_phone, total_amount)
         VALUES (%L, 'ORD-TEST000001', 'x', '0780000000', 1)$q$, v_owner_a)),
    'anon cannot insert a marketplace order directly'
  );
  PERFORM t.ok(
    t.refused($q$SELECT * FROM public.check_auth_rate_limit('pin:+250780000001', 0, 900, 999999)$q$),
    'anon cannot lock an account through check_auth_rate_limit'
  );
  PERFORM t.ok(
    t.refused($q$SELECT public.clear_auth_rate_limit('pin:+250780000001')$q$),
    'anon cannot clear a PIN lockout'
  );
  PERFORM t.ok(
    t.refused($q$SELECT public.mark_stale_pending_payments(0)$q$),
    'anon cannot expire pending payments'
  );
  PERFORM t.ok(
    t.refused($q$SELECT public.expire_due_subscriptions()$q$),
    'anon cannot run the subscription expiry job'
  );
  PERFORM t.ok(
    t.count_of('SELECT 1 FROM public.list_marketplace_storefronts()') >= 0,
    'anon can still list storefronts through the public function'
  );

  -- ---- owner of shop B looking at shop A --------------------------------
  PERFORM t.as_user(v_owner_b);
  PERFORM t.ok(
    t.count_of('SELECT 1 FROM public.profiles') = 1,
    'an owner sees only their own profile'
  );
  FOREACH v_table IN ARRAY ARRAY[
    'clients', 'debts', 'debt_items', 'inventory_items', 'shop_staff', 'user_subscriptions'
  ]
  LOOP
    PERFORM t.ok(
      t.count_of(format(
        'SELECT 1 FROM public.%I WHERE %I = %L',
        v_table,
        CASE WHEN v_table = 'shop_staff' THEN 'owner_id' ELSE 'user_id' END,
        v_owner_a)) = 0,
      format('owner B reads none of shop A''s %s', v_table)
    );
  END LOOP;
  PERFORM t.ok(
    t.refused(format(
      'INSERT INTO public.clients (user_id, name) VALUES (%L, %L)', v_owner_a, 'planted')),
    'owner B cannot insert a client into shop A'
  );
  PERFORM t.ok(
    t.refused(format(
      'UPDATE public.inventory_items SET quantity = 0 WHERE user_id = %L', v_owner_a)),
    'owner B cannot change shop A''s stock'
  );
  PERFORM t.ok(
    t.refused(format('DELETE FROM public.debts WHERE user_id = %L', v_owner_a)),
    'owner B cannot delete shop A''s debts'
  );
  PERFORM t.ok(
    t.refused(format(
      'UPDATE public.profiles SET is_superadmin = true WHERE user_id = %L', v_owner_b)),
    'an owner cannot make themselves superadmin'
  );
  PERFORM t.ok(
    t.refused(format(
      $q$UPDATE public.user_subscriptions SET status = 'active', current_period_end = now() + interval '10 years'
         WHERE user_id = %L$q$, v_owner_b)),
    'an owner cannot activate their own subscription'
  );

  -- ---- cashier of shop A ------------------------------------------------
  PERFORM t.as_user(v_cashier, 'cashier', v_session);
  PERFORM t.ok(
    t.count_of(format('SELECT 1 FROM public.inventory_items WHERE user_id = %L', v_owner_a)) = 1,
    'a cashier with the current session reads their shop''s stock'
  );
  PERFORM t.ok(
    t.count_of(format('SELECT 1 FROM public.inventory_items WHERE user_id = %L', v_owner_b)) = 0,
    'a cashier reads nothing from another shop'
  );
  PERFORM t.ok(
    t.refused(format(
      'UPDATE public.inventory_items SET selling_price = 1 WHERE user_id = %L', v_owner_a)),
    'a cashier cannot edit prices directly'
  );
  PERFORM t.ok(
    t.refused(format('DELETE FROM public.debts WHERE user_id = %L', v_owner_a)),
    'a cashier cannot delete debts'
  );
  PERFORM t.ok(
    t.count_of('SELECT 1 FROM public.profiles') = 0,
    'a cashier cannot read owner profiles'
  );

  -- A cashier whose session was replaced or revoked loses access.
  PERFORM t.as_user(v_cashier, 'cashier', '00000000-0000-4000-8000-00000000dead');
  PERFORM t.ok(
    t.count_of('SELECT 1 FROM public.inventory_items') = 0,
    'a cashier with an old session reads nothing'
  );

  PERFORM t.as_admin();
END $$;

ROLLBACK;
