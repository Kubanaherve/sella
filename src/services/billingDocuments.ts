import { getSupabase } from "@/integrations/supabase/client";
import {
  entryFromRpcRow,
  type BillingHistoryEntry,
  type BillingHistoryRpcRow,
} from "@/lib/billingDocuments";

/**
 * The signed-in owner's subscription payments with their invoice and receipt
 * numbers. The server filters by the signed-in account (and row-level
 * security still applies), so a shop only ever receives its own records.
 * Dates are YYYY-MM-DD in Kigali time.
 */
export async function listBillingHistory(filter: { from?: string; to?: string } = {}): Promise<
  BillingHistoryEntry[]
> {
  const { data, error } = await getSupabase().rpc("list_my_billing_history", {
    p_from: filter.from || null,
    p_to: filter.to || null,
    p_payment_id: null,
  });
  if (error) throw error;
  return ((data || []) as BillingHistoryRpcRow[]).map(entryFromRpcRow);
}

/** One payment of the signed-in owner, or null if it is not theirs / does not exist. */
export async function getBillingEntry(paymentId: string): Promise<BillingHistoryEntry | null> {
  const { data, error } = await getSupabase().rpc("list_my_billing_history", {
    p_from: null,
    p_to: null,
    p_payment_id: paymentId,
  });
  if (error) throw error;
  const row = ((data || []) as BillingHistoryRpcRow[])[0];
  return row ? entryFromRpcRow(row) : null;
}
