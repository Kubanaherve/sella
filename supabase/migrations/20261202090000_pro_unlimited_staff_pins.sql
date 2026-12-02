-- Sella Pro: unlimited staff PINs. Normal keeps owner + 1 cashier.
-- Mirrors PLAN_LIMITS in src/lib/planCatalog.ts (pro.cashiers = unlimited).
CREATE OR REPLACE FUNCTION public.enforce_cashier_plan_limit()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_plan TEXT;
  v_status TEXT;
  v_trial TIMESTAMPTZ;
  v_end TIMESTAMPTZ;
  v_unlimited BOOLEAN := false;
  v_max INT := 1;
  v_count INT;
BEGIN
  IF NEW.status IS DISTINCT FROM 'active' THEN
    RETURN NEW;
  END IF;
  IF NEW.role NOT IN ('cashier', 'manager') THEN
    RETURN NEW;
  END IF;

  SELECT product_plan, status, trial_ends_at, current_period_end
    INTO v_plan, v_status, v_trial, v_end
  FROM public.user_subscriptions
  WHERE user_id = NEW.owner_id;

  -- A live 7-day trial has full Pro access, including unlimited staff PINs.
  IF v_status = 'trialing' AND v_trial IS NOT NULL AND v_trial > now() THEN
    v_unlimited := true;
  ELSIF v_plan = 'pro' AND v_end IS NOT NULL AND v_end > now()
        AND v_status IN ('active', 'past_due', 'trialing') THEN
    v_unlimited := true;
  END IF;

  IF v_unlimited THEN
    RETURN NEW;
  END IF;

  SELECT count(*) INTO v_count
  FROM public.shop_staff
  WHERE owner_id = NEW.owner_id
    AND status = 'active'
    AND role IN ('cashier', 'manager')
    AND id IS DISTINCT FROM NEW.id;

  IF v_count >= v_max THEN
    RAISE EXCEPTION 'Plan cashier limit reached (%).', v_max
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;
