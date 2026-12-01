-- Which functions the public (anon) key and signed-in users may call.
-- A new SECURITY DEFINER function that anon can execute fails this test
-- until it is added to the allow-list below on purpose.
BEGIN;

DO $$
DECLARE
  v_unexpected TEXT;
  v_fn TEXT;
BEGIN
  SELECT string_agg(p.proname, ', ' ORDER BY p.proname) INTO v_unexpected
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.prosecdef
    AND p.prorettype <> 'trigger'::regtype
    AND has_function_privilege('anon', p.oid, 'EXECUTE')
    AND p.proname NOT IN (
      -- public storefront
      'list_marketplace_catalog',
      'list_marketplace_storefronts',
      'get_marketplace_order_public',
      'place_marketplace_order',
      -- sign-up and cashier join screens, before login
      'shop_name_available',
      'get_shop_info_by_code',
      -- used inside RLS policies that anon queries evaluate
      'is_superadmin'
    );
  IF v_unexpected IS NOT NULL THEN
    RAISE EXCEPTION 'FAILED: anon can execute SECURITY DEFINER functions: %', v_unexpected;
  END IF;

  FOREACH v_fn IN ARRAY ARRAY[
    'public.check_auth_rate_limit(text, integer, integer, integer)',
    'public.clear_auth_rate_limit(text)',
    'public.expire_due_subscriptions()',
    'public.mark_stale_pending_payments(integer)',
    'public.sella_check_pin(uuid, text)',
    'public.sella_set_pin(uuid, text)',
    'public.sella_issue_login_password(uuid)',
    'public.user_has_write_access(uuid)',
    'public.write_financial_audit(text, uuid, text, numeric, jsonb)'
  ]
  LOOP
    IF to_regprocedure(v_fn) IS NULL THEN
      RAISE EXCEPTION 'FAILED: missing function %', v_fn;
    END IF;
    IF has_function_privilege('anon', v_fn, 'EXECUTE')
       OR has_function_privilege('authenticated', v_fn, 'EXECUTE') THEN
      RAISE EXCEPTION 'FAILED: % is callable by a client role', v_fn;
    END IF;
    IF NOT has_function_privilege('service_role', v_fn, 'EXECUTE') THEN
      RAISE EXCEPTION 'FAILED: % is not callable by service_role', v_fn;
    END IF;
  END LOOP;

  FOREACH v_fn IN ARRAY ARRAY[
    'public.verify_owner_pin(text)',
    'public.delete_debt_owner(uuid, text)',
    'public.create_sale_order(jsonb)',
    'public.record_payment(jsonb)',
    'public.import_clients_for_user(jsonb)'
  ]
  LOOP
    IF has_function_privilege('anon', v_fn, 'EXECUTE') THEN
      RAISE EXCEPTION 'FAILED: % is callable by anon', v_fn;
    END IF;
    IF NOT has_function_privilege('authenticated', v_fn, 'EXECUTE') THEN
      RAISE EXCEPTION 'FAILED: % is not callable by signed-in users', v_fn;
    END IF;
  END LOOP;

  -- Every table in public has row level security on.
  SELECT string_agg(c.relname, ', ') INTO v_unexpected
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relkind = 'r' AND NOT c.relrowsecurity;
  IF v_unexpected IS NOT NULL THEN
    RAISE EXCEPTION 'FAILED: tables without row level security: %', v_unexpected;
  END IF;

  -- No policy that lets everyone through, except the single public settings row.
  SELECT string_agg(tablename || '.' || policyname, ', ') INTO v_unexpected
  FROM pg_policies
  WHERE schemaname = 'public'
    AND (qual IS NULL OR btrim(qual) IN ('true', '(true)'))
    AND (with_check IS NULL OR btrim(with_check) IN ('true', '(true)'))
    AND tablename <> 'merchant_identity';
  IF v_unexpected IS NOT NULL THEN
    RAISE EXCEPTION 'FAILED: policies with no row filter: %', v_unexpected;
  END IF;
END $$;

ROLLBACK;
