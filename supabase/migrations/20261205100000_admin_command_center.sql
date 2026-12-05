-- NOT APPLIED. Review, apply to staging, then to production with approval.
--
-- Founder command center: read-only overview of every registered shop, and a
-- one-tap grant/extend of a shop's subscription. Both functions refuse anyone
-- who is not a superadmin, as their first statement.

-- ---------------------------------------------------------------------------
-- admin_business_overview: one row per shop owner (cashier logins excluded)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_business_overview()
RETURNS TABLE (
  user_id UUID,
  business_name TEXT,
  owner_name TEXT,
  phone_normalized TEXT,
  email TEXT,
  shop_code TEXT,
  business_category TEXT,
  created_at TIMESTAMPTZ,
  is_superadmin BOOLEAN,
  sub_status TEXT,
  plan_tier TEXT,
  product_plan TEXT,
  payment_provider TEXT,
  trial_ends_at TIMESTAMPTZ,
  current_period_end TIMESTAMPTZ,
  total_sales BIGINT,
  sales_last_24h BIGINT,
  sales_last_7d BIGINT,
  sales_last_30d BIGINT,
  last_activity_at TIMESTAMPTZ,
  products_count BIGINT,
  debts_count BIGINT,
  staff_count BIGINT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
BEGIN
  IF NOT public.is_superadmin() THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  RETURN QUERY
  SELECT
    p.user_id,
    p.business_name::TEXT,
    p.owner_name::TEXT,
    p.phone_normalized::TEXT,
    p.email::TEXT,
    p.shop_code::TEXT,
    p.business_category::TEXT,
    p.created_at,
    COALESCE(p.is_superadmin, false),
    s.status::TEXT,
    s.plan_tier::TEXT,
    s.product_plan::TEXT,
    pay.payment_method::TEXT,
    s.trial_ends_at,
    s.current_period_end,
    COALESCE(sa.total, 0),
    COALESCE(sa.d1, 0),
    COALESCE(sa.d7, 0),
    COALESCE(sa.d30, 0),
    NULLIF(
      GREATEST(
        COALESCE(sa.last_at, '-infinity'::timestamptz),
        COALESCE(de.last_at, '-infinity'::timestamptz),
        COALESCE(inv.last_at, '-infinity'::timestamptz)
      ),
      '-infinity'::timestamptz
    ),
    COALESCE(inv.n, 0),
    COALESCE(de.n, 0),
    COALESCE(st.n, 0)
  FROM public.profiles p
  LEFT JOIN public.user_subscriptions s ON s.user_id = p.user_id
  LEFT JOIN LATERAL (
    SELECT sp.payment_method
    FROM public.subscription_payments sp
    WHERE sp.user_id = p.user_id AND sp.status = 'completed'
    ORDER BY sp.created_at DESC
    LIMIT 1
  ) pay ON true
  LEFT JOIN LATERAL (
    SELECT
      count(*) AS total,
      count(*) FILTER (WHERE x.created_at >= now() - interval '24 hours') AS d1,
      count(*) FILTER (WHERE x.created_at >= now() - interval '7 days') AS d7,
      count(*) FILTER (WHERE x.created_at >= now() - interval '30 days') AS d30,
      max(x.created_at) AS last_at
    FROM public.sales x
    WHERE x.user_id = p.user_id
  ) sa ON true
  LEFT JOIN LATERAL (
    SELECT count(*) AS n, max(GREATEST(x.created_at, x.updated_at)) AS last_at
    FROM public.debts x
    WHERE x.user_id = p.user_id
  ) de ON true
  LEFT JOIN LATERAL (
    SELECT count(*) AS n, max(GREATEST(x.created_at, x.updated_at)) AS last_at
    FROM public.inventory_items x
    WHERE x.user_id = p.user_id
  ) inv ON true
  LEFT JOIN LATERAL (
    SELECT count(*) AS n
    FROM public.shop_staff x
    WHERE x.owner_id = p.user_id AND x.status = 'active'
  ) st ON true
  WHERE lower(COALESCE(p.email, '')) NOT LIKE 'staff.%@staff.sella.app'
  ORDER BY 20 DESC NULLS LAST, p.created_at DESC;
END;
$$;

-- ---------------------------------------------------------------------------
-- admin_grant_subscription: grant or extend Normal/Pro for any shop.
-- p_days >= 3650 makes it a lifetime grant.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_grant_subscription(
  p_target_user_id UUID,
  p_product_plan TEXT,
  p_days INTEGER
)
RETURNS public.user_subscriptions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.user_subscriptions;
  v_tier TEXT;
BEGIN
  IF NOT public.is_superadmin() THEN
    RAISE EXCEPTION 'forbidden';
  END IF;
  IF p_product_plan IS NULL OR p_product_plan NOT IN ('normal', 'pro') THEN
    RAISE EXCEPTION 'plan must be normal or pro';
  END IF;
  IF p_days IS NULL OR p_days < 1 OR p_days > 36500 THEN
    RAISE EXCEPTION 'days must be between 1 and 36500';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = p_target_user_id) THEN
    RAISE EXCEPTION 'Account not found';
  END IF;

  v_tier := CASE WHEN p_days >= 3650 THEN 'lifetime' ELSE NULL END;

  INSERT INTO public.user_subscriptions AS s (
    user_id, plan_tier, status, product_plan, is_pro,
    trial_ends_at, current_period_start, current_period_end
  )
  VALUES (
    p_target_user_id, COALESCE(v_tier, 'monthly'), 'active', p_product_plan, p_product_plan = 'pro',
    now(), now(), now() + make_interval(days => p_days)
  )
  ON CONFLICT (user_id) DO UPDATE
    SET status = 'active',
        product_plan = EXCLUDED.product_plan,
        is_pro = EXCLUDED.is_pro,
        plan_tier = COALESCE(v_tier, NULLIF(s.plan_tier, 'trial'), 'monthly'),
        current_period_end = GREATEST(s.current_period_end, now()) + make_interval(days => p_days),
        updated_at = now()
  RETURNING s.* INTO v_row;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_business_overview() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_grant_subscription(UUID, TEXT, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_business_overview() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_grant_subscription(UUID, TEXT, INTEGER) TO authenticated, service_role;
