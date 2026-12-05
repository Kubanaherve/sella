-- Applied to production on 2026-12-05.
-- Founder security report: who holds admin rights, who is locked out, how many
-- PIN failures and email codes happened recently, and a set of pass/fail checks
-- on the protections the app relies on. Superadmin only, first statement.

CREATE OR REPLACE FUNCTION public.admin_security_report()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_checks jsonb := '[]'::jsonb;
  v_tbl text;
  v_rls_off text[] := ARRAY[]::text[];
  v_superadmins int;
  v_no_pin int;
BEGIN
  IF NOT public.is_superadmin() THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  FOREACH v_tbl IN ARRAY ARRAY[
    'profiles','user_subscriptions','subscription_payments','sales','debts','debt_items',
    'payments','clients','inventory_items','shop_staff','pin_credentials','auth_rate_limits',
    'otp_verifications','financial_audit_log','app_settings'
  ] LOOP
    IF to_regclass('public.' || v_tbl) IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname = v_tbl AND c.relrowsecurity
    ) THEN
      v_rls_off := v_rls_off || v_tbl;
    END IF;
  END LOOP;

  SELECT count(*) INTO v_superadmins FROM public.profiles WHERE is_superadmin;

  SELECT count(*) INTO v_no_pin
  FROM public.profiles p
  WHERE lower(COALESCE(p.email, '')) NOT LIKE 'staff.%@staff.sella.app'
    AND NOT EXISTS (SELECT 1 FROM public.pin_credentials c WHERE c.user_id = p.user_id);

  v_checks := jsonb_build_array(
    jsonb_build_object(
      'id', 'superadmin_lock',
      'label', 'Only a superadmin can grant admin rights',
      'ok', EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_protect_profiles_superadmin'
                    AND tgrelid = 'public.profiles'::regclass AND tgenabled <> 'D')
    ),
    jsonb_build_object(
      'id', 'rls',
      'label', 'Row-level security on every shop table',
      'ok', cardinality(v_rls_off) = 0,
      'detail', CASE WHEN cardinality(v_rls_off) = 0 THEN NULL ELSE 'Off: ' || array_to_string(v_rls_off, ', ') END
    ),
    jsonb_build_object(
      'id', 'pin_hidden',
      'label', 'PIN hashes unreadable from the app',
      'ok', to_regclass('public.pin_credentials') IS NOT NULL
            AND NOT has_table_privilege('anon', 'public.pin_credentials', 'SELECT')
            AND NOT has_table_privilege('authenticated', 'public.pin_credentials', 'SELECT')
    ),
    jsonb_build_object(
      'id', 'pin_rpc_locked',
      'label', 'PIN functions callable by the server only',
      'ok', to_regprocedure('public.sella_set_pin(uuid,text)') IS NOT NULL
            AND NOT has_function_privilege('authenticated', 'public.sella_set_pin(uuid,text)', 'EXECUTE')
            AND NOT has_function_privilege('anon', 'public.sella_set_pin(uuid,text)', 'EXECUTE')
    ),
    jsonb_build_object(
      'id', 'few_admins',
      'label', 'Admin rights held by 2 accounts or fewer',
      'ok', v_superadmins BETWEEN 1 AND 2,
      'detail', v_superadmins || ' superadmin(s)'
    ),
    jsonb_build_object(
      'id', 'pins_set',
      'label', 'Every shop owner has a hashed PIN',
      'ok', v_no_pin = 0,
      'detail', CASE WHEN v_no_pin = 0 THEN NULL ELSE v_no_pin || ' shop(s) without a PIN yet' END
    )
  );

  RETURN jsonb_build_object(
    'generated_at', now(),
    'checks', v_checks,
    'superadmins', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'business_name', p.business_name, 'phone', p.phone_normalized, 'created_at', p.created_at
      ) ORDER BY p.created_at)
      FROM public.profiles p WHERE p.is_superadmin
    ), '[]'::jsonb),
    'locked_now', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'bucket', r.bucket_key, 'attempts', r.attempt_count, 'locked_until', r.locked_until
      ) ORDER BY r.locked_until DESC)
      FROM public.auth_rate_limits r WHERE r.locked_until > now()
    ), '[]'::jsonb),
    'failed_pin_24h', COALESCE((
      SELECT sum(r.attempt_count) FROM public.auth_rate_limits r
      WHERE r.bucket_key LIKE 'pin:%' AND r.updated_at >= now() - interval '24 hours'
    ), 0),
    'phones_with_failures_24h', (
      SELECT count(*) FROM public.auth_rate_limits r
      WHERE r.bucket_key LIKE 'pin:%' AND r.updated_at >= now() - interval '24 hours'
    ),
    'email_codes_24h', (
      SELECT count(*) FROM public.otp_verifications o WHERE o.created_at >= now() - interval '24 hours'
    ),
    'devices', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('platform', d.platform, 'count', d.n, 'last_seen', d.last_seen))
      FROM (
        SELECT COALESCE(platform, 'unknown') AS platform, count(*) AS n, max(last_seen_at) AS last_seen
        FROM public.devices GROUP BY 1 ORDER BY 2 DESC
      ) d
    ), '[]'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_security_report() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_security_report() TO authenticated, service_role;
