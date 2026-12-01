-- NOT APPLIED. Review, apply to staging, then to production with approval.
--
-- Supabase grants EXECUTE on every new function in "public" to anon and
-- authenticated directly. `REVOKE ... FROM PUBLIC` does not remove those
-- grants, so the functions below stayed callable with the public anon key
-- through /rest/v1/rpc/<name>:
--
--   check_auth_rate_limit        anyone could lock an owner or cashier out
--   clear_auth_rate_limit        anyone could reset a PIN lockout and keep guessing
--   expire_due_subscriptions     anyone could trigger the expiry job
--   mark_stale_pending_payments  anyone could expire every pending payment (p_hours = 0)
--   import_clients_for_user      needs a signed-in user; anon had no reason to call it
--   record_credit_transaction    same
--
-- This migration changes grants only. No data and no function bodies change.
-- SECURITY DEFINER callers (delete_debt_owner, verify_owner_pin) still reach
-- check_auth_rate_limit because they run as the function owner.

DO $$
DECLARE
  v_fn TEXT;
BEGIN
  -- Server-only: edge functions call these with the service-role key.
  FOREACH v_fn IN ARRAY ARRAY[
    'public.check_auth_rate_limit(text, integer, integer, integer)',
    'public.clear_auth_rate_limit(text)',
    'public.expire_due_subscriptions()',
    'public.mark_stale_pending_payments(integer)'
  ]
  LOOP
    IF to_regprocedure(v_fn) IS NOT NULL THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', v_fn);
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', v_fn);
    END IF;
  END LOOP;

  -- Signed-in users only.
  FOREACH v_fn IN ARRAY ARRAY[
    'public.import_clients_for_user(jsonb)',
    'public.record_credit_transaction(jsonb)'
  ]
  LOOP
    IF to_regprocedure(v_fn) IS NOT NULL THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', v_fn);
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', v_fn);
    END IF;
  END LOOP;
END $$;
