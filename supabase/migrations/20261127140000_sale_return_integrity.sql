-- A return used to put every item back on the shelf and leave the charge,
-- the cash, and a second call free to restock the same basket again.
-- Cash handed back is stored separately from a credit reduction.

ALTER TABLE public.sale_refunds
  ADD COLUMN IF NOT EXISTS cash_reversed NUMERIC(12,2) NOT NULL DEFAULT 0;

ALTER TABLE public.sale_refunds
  DROP CONSTRAINT IF EXISTS sale_refunds_cash_reversed_nonnegative;

ALTER TABLE public.sale_refunds
  ADD CONSTRAINT sale_refunds_cash_reversed_nonnegative CHECK (cash_reversed >= 0);

CREATE OR REPLACE FUNCTION public.process_sale_return(p_payload JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_debt_id UUID;
  v_amount NUMERIC(12,2);
  v_method TEXT;
  v_reason TEXT;
  v_restock BOOLEAN;
  v_debt public.debts%ROWTYPE;
  v_refund_id UUID;
  v_item RECORD;
  v_already NUMERIC(12,2);
  v_already_restocked BOOLEAN;
  v_credit NUMERIC(12,2);
  v_cash NUMERIC(12,2);
  v_new_remaining NUMERIC(12,2);
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF NOT public.sella_is_shop_owner() AND NOT public.is_superadmin() THEN
    RAISE EXCEPTION 'Only the shop owner can do this';
  END IF;
  IF NOT public.user_has_write_access(v_uid) AND NOT public.is_superadmin() THEN
    RAISE EXCEPTION 'Subscription expired — renew to create or edit records';
  END IF;

  v_debt_id := (p_payload->>'debt_id')::UUID;
  v_amount := ROUND(COALESCE((p_payload->>'amount')::NUMERIC, 0));
  v_method := COALESCE(NULLIF(p_payload->>'payment_method', ''), 'cash');
  v_reason := NULLIF(p_payload->>'reason', '');
  v_restock := COALESCE((p_payload->>'restock')::BOOLEAN, true);
  IF v_amount <= 0 THEN RAISE EXCEPTION 'Amafaranga ntayemewe'; END IF;
  IF v_method NOT IN ('cash', 'momo', 'airtel', 'bank') THEN
    RAISE EXCEPTION 'Uburyo bwo kwishyura ntibwemewe';
  END IF;

  SELECT * INTO v_debt FROM public.debts
  WHERE id = v_debt_id AND user_id = v_uid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Ideni ntiribonetse'; END IF;

  SELECT COALESCE(SUM(amount), 0) INTO v_already
  FROM public.sale_refunds
  WHERE debt_id = v_debt_id AND user_id = v_uid;
  IF v_already + v_amount > v_debt.total_amount THEN
    RAISE EXCEPTION 'Amafaranga arenza igurisha';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.sale_refunds
    WHERE debt_id = v_debt_id AND user_id = v_uid AND restock
  ) INTO v_already_restocked;

  v_credit := LEAST(GREATEST(v_debt.remaining_balance, 0), v_amount);
  v_cash := v_amount - v_credit;
  v_new_remaining := GREATEST(0, v_debt.remaining_balance - v_credit);

  INSERT INTO public.sale_refunds (
    user_id, debt_id, amount, reason, payment_method, restock, cash_reversed
  ) VALUES (
    v_uid, v_debt_id, v_amount, v_reason, v_method,
    v_restock AND NOT v_already_restocked AND (v_already + v_amount) >= v_debt.total_amount,
    v_cash
  )
  RETURNING id INTO v_refund_id;

  -- Put the basket back once, and only when the whole charge has been reversed.
  IF v_restock AND NOT v_already_restocked AND (v_already + v_amount) >= v_debt.total_amount THEN
    FOR v_item IN
      SELECT inventory_item_id, quantity
      FROM public.debt_items
      WHERE debt_id = v_debt_id AND user_id = v_uid AND inventory_item_id IS NOT NULL
    LOOP
      UPDATE public.inventory_items
      SET quantity = quantity + v_item.quantity, updated_at = now()
      WHERE id = v_item.inventory_item_id AND user_id = v_uid;
    END LOOP;
  END IF;

  UPDATE public.debts
  SET remaining_balance = v_new_remaining,
      status = CASE WHEN v_new_remaining <= 0 THEN 'paid' ELSE 'active' END,
      paid_at = CASE WHEN v_new_remaining <= 0 THEN COALESCE(paid_at, now()) ELSE paid_at END,
      updated_at = now()
  WHERE id = v_debt.id AND user_id = v_uid;

  UPDATE public.sales
  SET payment_status = CASE WHEN v_new_remaining <= 0 THEN 'paid' ELSE 'partial' END
  WHERE debt_id = v_debt.id AND user_id = v_uid;

  PERFORM public.write_financial_audit(
    'refund', v_refund_id, 'process_sale_return', v_amount,
    jsonb_build_object(
      'debt_id', v_debt_id,
      'restock', v_restock AND NOT v_already_restocked AND (v_already + v_amount) >= v_debt.total_amount,
      'reason', v_reason,
      'credit_reduced', v_credit,
      'cash_reversed', v_cash,
      'new_remaining', v_new_remaining
    )
  );

  RETURN jsonb_build_object(
    'id', v_refund_id,
    'debt_id', v_debt_id,
    'amount', v_amount,
    'restock', v_restock AND NOT v_already_restocked AND (v_already + v_amount) >= v_debt.total_amount,
    'credit_reduced', v_credit,
    'cash_reversed', v_cash,
    'remaining_balance', v_new_remaining
  );
END;
$$;
