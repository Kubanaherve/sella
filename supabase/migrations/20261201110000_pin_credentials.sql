-- NOT APPLIED. Review, apply to staging, then to production with approval.
--
-- Server-side PIN verification.
--
-- Before: the Supabase Auth password of every owner and cashier was built
-- from the PIN and the last four digits of the phone number
-- ("sella_<pin>_<last4>", "sella_staff_<pin>_<last4>"). Anyone who knew a
-- phone number could try all 10,000 PINs straight against
-- /auth/v1/token?grant_type=password, skipping the lockout in the edge
-- functions.
--
-- After: the PIN is checked here, against a salted bcrypt hash that no client
-- role can read. The Auth password becomes a random value that is replaced on
-- every login and never leaves the server.
--
-- This migration is additive: one new table, new functions, and a new body
-- for delete_debt_owner. It does not change any existing password, so the
-- edge functions deployed today keep working after it is applied.
-- Existing PINs keep working: the first successful login with the new edge
-- functions checks the PIN against the old password hash and converts it.
-- Retiring the old passwords of accounts that have not logged in yet is a
-- separate, manual step (docs/SECURITY_REMEDIATION_PHASE1.md).

CREATE TABLE IF NOT EXISTS public.pin_credentials (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  -- bcrypt hash of the PIN. NULL until the first login after this migration.
  pin_hash TEXT,
  -- The Auth password hash from before the change. Used once, to convert an
  -- existing PIN, and kept for rollback until it is cleared.
  legacy_hash TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.pin_credentials ENABLE ROW LEVEL SECURITY;
-- No policies: no client role can read or write this table.
REVOKE ALL ON TABLE public.pin_credentials FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.pin_credentials TO service_role;

-- ---------------------------------------------------------------------------
-- sella_check_pin: 'ok' | 'wrong' | 'unset'. Server only.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.sella_check_pin(p_user_id UUID, p_pin TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, extensions, public, pg_temp
AS $$
DECLARE
  v_pin_hash TEXT;
  v_legacy TEXT;
  v_email TEXT;
  v_digits TEXT;
  v_matched BOOLEAN := false;
BEGIN
  IF p_user_id IS NULL OR p_pin IS NULL OR p_pin !~ '^[0-9]{4,6}$' THEN
    RETURN 'wrong';
  END IF;

  SELECT c.pin_hash, c.legacy_hash
    INTO v_pin_hash, v_legacy
  FROM public.pin_credentials c
  WHERE c.user_id = p_user_id;

  IF v_pin_hash IS NOT NULL THEN
    IF crypt(p_pin, v_pin_hash) = v_pin_hash THEN
      RETURN 'ok';
    END IF;
    RETURN 'wrong';
  END IF;

  -- No PIN hash yet: this account predates the change. Check the PIN against
  -- the old derived password, then store a proper hash.
  SELECT u.email, COALESCE(v_legacy, u.encrypted_password)
    INTO v_email, v_legacy
  FROM auth.users u
  WHERE u.id = p_user_id;

  IF v_legacy IS NULL OR v_legacy !~ '^\$2[aby]\$' THEN
    RETURN 'unset';
  END IF;

  IF lower(COALESCE(v_email, '')) LIKE 'staff.%@staff.sella.app' THEN
    -- Cashier login email is staff.<phone digits>.<shop code>@staff.sella.app
    v_digits := regexp_replace(split_part(v_email, '.', 2), '\D', '', 'g');
    IF length(v_digits) >= 4 THEN
      v_matched := crypt('sella_staff_' || p_pin || '_' || right(v_digits, 4), v_legacy) = v_legacy;
    END IF;
  ELSE
    SELECT regexp_replace(COALESCE(NULLIF(p.phone_normalized, ''), p.phone, ''), '\D', '', 'g')
      INTO v_digits
    FROM public.profiles p
    WHERE p.user_id = p_user_id;
    IF v_digits IS NOT NULL AND length(v_digits) >= 4 THEN
      v_matched := crypt('sella_' || p_pin || '_' || right(v_digits, 4), v_legacy) = v_legacy;
    END IF;
  END IF;

  IF NOT v_matched THEN
    RETURN 'wrong';
  END IF;

  INSERT INTO public.pin_credentials (user_id, pin_hash, legacy_hash, updated_at)
  VALUES (p_user_id, crypt(p_pin, gen_salt('bf', 10)), v_legacy, now())
  ON CONFLICT (user_id) DO UPDATE
    SET pin_hash = EXCLUDED.pin_hash,
        legacy_hash = COALESCE(public.pin_credentials.legacy_hash, EXCLUDED.legacy_hash),
        updated_at = now();
  RETURN 'ok';
END;
$$;

-- ---------------------------------------------------------------------------
-- sella_set_pin: store a new PIN. Server only. Callers decide who may do this
-- (verified email code, the old PIN, or the shop owner for a cashier).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.sella_set_pin(p_user_id UUID, p_pin TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, extensions, public, pg_temp
AS $$
BEGIN
  IF p_pin IS NULL OR p_pin !~ '^[0-9]{4,6}$' THEN
    RAISE EXCEPTION 'PIN must be 4 to 6 digits';
  END IF;
  IF p_user_id IS NULL OR NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = p_user_id) THEN
    RAISE EXCEPTION 'Account not found';
  END IF;

  INSERT INTO public.pin_credentials (user_id, pin_hash, legacy_hash, updated_at)
  VALUES (p_user_id, crypt(p_pin, gen_salt('bf', 10)), NULL, now())
  ON CONFLICT (user_id) DO UPDATE
    SET pin_hash = EXCLUDED.pin_hash,
        -- The old password belongs to the old PIN; it must not come back.
        legacy_hash = NULL,
        updated_at = now();
END;
$$;

-- ---------------------------------------------------------------------------
-- sella_issue_login_password: replace the Auth password with a random one and
-- return it to the server, which uses it once to open a session.
-- Writing the hash here (instead of the Auth admin API) keeps the user's
-- other devices signed in. An account whose PIN has not been converted yet
-- keeps its old hash in legacy_hash, so its PIN still works afterwards.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.sella_issue_login_password(p_user_id UUID)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, extensions, public, pg_temp
AS $$
DECLARE
  v_old TEXT;
  v_secret TEXT;
BEGIN
  SELECT u.encrypted_password INTO v_old
  FROM auth.users u
  WHERE u.id = p_user_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Account not found';
  END IF;

  IF v_old IS NOT NULL AND v_old <> '' THEN
    INSERT INTO public.pin_credentials (user_id, pin_hash, legacy_hash, updated_at)
    VALUES (p_user_id, NULL, v_old, now())
    ON CONFLICT (user_id) DO UPDATE
      SET legacy_hash = v_old,
          updated_at = now()
      WHERE public.pin_credentials.pin_hash IS NULL
        AND public.pin_credentials.legacy_hash IS NULL;
  END IF;

  v_secret := encode(gen_random_bytes(32), 'hex');
  UPDATE auth.users
  SET encrypted_password = crypt(v_secret, gen_salt('bf', 10))
  WHERE id = p_user_id;
  RETURN v_secret;
END;
$$;

-- ---------------------------------------------------------------------------
-- verify_owner_pin: the signed-in owner confirms their own PIN before a
-- sensitive action. Returns 'ok' | 'wrong' | 'locked' | 'forbidden'.
-- It never raises on a wrong PIN: an exception would roll back the attempt
-- counter and make the lockout useless.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.verify_owner_pin(p_pin TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, extensions, public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_allowed BOOLEAN;
  v_result TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF NOT public.sella_is_shop_owner() THEN
    RETURN 'forbidden';
  END IF;

  SELECT allowed INTO v_allowed
  FROM public.check_auth_rate_limit('owner-pin:' || v_uid::text, 8, 900, 900);
  IF v_allowed IS NOT TRUE THEN
    RETURN 'locked';
  END IF;

  v_result := public.sella_check_pin(v_uid, p_pin);
  IF v_result = 'ok' THEN
    DELETE FROM public.auth_rate_limits WHERE bucket_key = 'owner-pin:' || v_uid::text;
    RETURN 'ok';
  END IF;
  RETURN 'wrong';
END;
$$;

-- ---------------------------------------------------------------------------
-- delete_debt_owner: same behaviour, PIN checked through sella_check_pin.
-- A wrong PIN or a lockout now returns {"deleted": false, "error": ...}
-- instead of raising, so the failed attempt is counted. The previous version
-- raised, which rolled the counter back: the lockout never took effect.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.delete_debt_owner(p_debt_id UUID, p_pin TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, extensions, public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_allowed BOOLEAN;
  v_item RECORD;
  v_total NUMERIC;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF NOT public.sella_is_shop_owner() AND NOT public.is_superadmin() THEN
    RAISE EXCEPTION 'Only the shop owner can do this';
  END IF;
  IF p_pin IS NULL OR p_pin !~ '^[0-9]{4}$' THEN
    RAISE EXCEPTION 'PIN y''umuyobozi sibyo';
  END IF;
  IF NOT public.user_has_write_access(v_uid) AND NOT public.is_superadmin() THEN
    RAISE EXCEPTION 'Subscription expired — renew to create or edit records';
  END IF;

  SELECT allowed INTO v_allowed
  FROM public.check_auth_rate_limit('debt-delete:' || v_uid::text, 8, 900, 900);
  IF v_allowed IS NOT TRUE THEN
    RETURN jsonb_build_object(
      'deleted', false,
      'reason', 'locked',
      'error', 'Too many PIN attempts. Try again later.'
    );
  END IF;

  IF public.sella_check_pin(v_uid, p_pin) <> 'ok' THEN
    RETURN jsonb_build_object(
      'deleted', false,
      'reason', 'wrong_pin',
      'error', 'PIN y''umuyobozi sibyo'
    );
  END IF;

  DELETE FROM public.auth_rate_limits WHERE bucket_key = 'debt-delete:' || v_uid::text;

  SELECT total_amount INTO v_total
  FROM public.debts
  WHERE id = p_debt_id AND user_id = v_uid
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Ideni ntiribonetse';
  END IF;

  FOR v_item IN
    SELECT inventory_item_id, quantity
    FROM public.debt_items
    WHERE debt_id = p_debt_id
      AND user_id = v_uid
      AND inventory_item_id IS NOT NULL
  LOOP
    UPDATE public.inventory_items
    SET quantity = quantity + v_item.quantity,
        updated_at = now()
    WHERE id = v_item.inventory_item_id
      AND user_id = v_uid;
  END LOOP;

  PERFORM public.write_financial_audit(
    'debt',
    p_debt_id,
    'delete_debt_owner',
    COALESCE(v_total, 0),
    jsonb_build_object('by', v_uid)
  );

  DELETE FROM public.payments WHERE debt_id = p_debt_id AND user_id = v_uid;
  DELETE FROM public.debt_items WHERE debt_id = p_debt_id AND user_id = v_uid;
  DELETE FROM public.sales WHERE debt_id = p_debt_id AND user_id = v_uid;
  DELETE FROM public.debts WHERE id = p_debt_id AND user_id = v_uid;

  RETURN jsonb_build_object('deleted', true);
END;
$$;

-- Explicit grants. Supabase's default grants to anon/authenticated are
-- removed by name; REVOKE FROM PUBLIC alone would leave them in place.
REVOKE ALL ON FUNCTION public.sella_check_pin(UUID, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sella_set_pin(UUID, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sella_issue_login_password(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.verify_owner_pin(TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.delete_debt_owner(UUID, TEXT) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.sella_check_pin(UUID, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.sella_set_pin(UUID, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.sella_issue_login_password(UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.verify_owner_pin(TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.delete_debt_owner(UUID, TEXT) TO authenticated, service_role;
