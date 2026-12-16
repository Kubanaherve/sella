import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  buildFiscalQr,
  FISCAL_STATUS_NONE,
  fiscalizeSale,
  getFiscalStatus,
  type FiscalReceiptInfo,
  type FiscalStatus,
} from "@/lib/rraVsdc";
import type { ReceiptData } from "@/lib/receipt";

const LAST_STATUS_KEY = "sella_fiscal_status_v1";

function lastKnownStatus(): FiscalStatus {
  try {
    const raw = localStorage.getItem(LAST_STATUS_KEY);
    return raw ? ({ ...FISCAL_STATUS_NONE, ...JSON.parse(raw) } as FiscalStatus) : FISCAL_STATUS_NONE;
  } catch {
    return FISCAL_STATUS_NONE;
  }
}

/**
 * The shop's RRA EBM device. The last answer is remembered on the device, so a
 * shop whose EBM is active keeps fiscalising even when a status check fails.
 */
export function useFiscalStatus() {
  const q = useQuery({
    queryKey: ["fiscal-status"],
    queryFn: async () => {
      const s = await getFiscalStatus();
      try {
        localStorage.setItem(LAST_STATUS_KEY, JSON.stringify(s));
      } catch {
        /* storage blocked */
      }
      return s;
    },
    staleTime: 5 * 60_000,
    retry: 1,
  });
  const status: FiscalStatus = q.data ?? lastKnownStatus();
  return { status, loading: q.isLoading && !lastKnownStatus().active, refetch: q.refetch };
}

export type FiscalPhase =
  | { phase: "idle" }
  /** A VAT-registered buyer: ask for their purchase code before signing (CIS spec 7.20). */
  | { phase: "needs_code" }
  | { phase: "signing" }
  | { phase: "signed"; fiscal: FiscalReceiptInfo; qr: string | null }
  | { phase: "failed"; message: string; retry: boolean };

/**
 * Signs a finished sale with the RRA VSDC when the shop's EBM device is active.
 * Until it is signed, no receipt may be printed or shared (CIS spec 10).
 */
export function useFiscalSigning(sale: ReceiptData, customerTin: string | null, wanted = true) {
  const { status, loading } = useFiscalStatus();
  // Signed only when the shop's device is active and this sale is meant to carry EBM.
  const required = status.active && wanted;
  const [state, setState] = useState<FiscalPhase>({ phase: "idle" });
  const started = useRef(false);

  const purchaseCode = useRef<string | null>(null);
  const sign = useCallback(async (code?: string | null) => {
    if (code !== undefined) purchaseCode.current = code?.trim() || null;
    if (!sale.saleId) {
      setState({
        phase: "failed",
        retry: false,
        message: sale.queuedOffline
          ? "Saved offline. RRA EBM signs this sale as soon as it syncs; print the receipt from Sales then."
          : "This sale has no record to sign yet.",
      });
      return;
    }
    setState({ phase: "signing" });
    const r = await fiscalizeSale({ debtId: sale.saleId, customerTin, customerMobile: sale.customerPhone ?? null, purchaseCode: purchaseCode.current });
    if (r.ok) {
      setState({ phase: "signed", fiscal: r.fiscal, qr: r.qr ?? buildFiscalQr({ ...r.fiscal }) });
    } else {
      setState({ phase: "failed", message: r.message, retry: r.retry });
    }
  }, [sale.saleId, sale.queuedOffline, sale.customerPhone, customerTin]);

  useEffect(() => {
    if (!required || started.current) return;
    started.current = true;
    // A buyer with a TIN gives a purchase code first; everyone else is signed at once.
    if (customerTin && sale.saleId) setState({ phase: "needs_code" });
    else void sign();
  }, [required, sign, customerTin, sale.saleId]);

  const signed = state.phase === "signed" ? state : null;
  return {
    required,
    loading,
    state,
    sign,
    fiscal: signed?.fiscal ?? null,
    qr: signed?.qr ?? null,
    /** True while a receipt must not be issued yet. */
    locked: (wanted && loading) || (required && state.phase !== "signed"),
  };
}
