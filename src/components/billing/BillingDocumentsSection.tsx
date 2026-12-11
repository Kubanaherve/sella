import { useCallback, useEffect, useRef, useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { cn } from "@/lib/utils";
import {
  documentLanguage,
  formatDocAmount,
  formatDocDate,
  paymentMethodLabel,
  paymentState,
  planLabel,
  type BillingDocumentKind,
  type BillingHistoryEntry,
  type PaymentState,
} from "@/lib/billingDocuments";
import { listBillingHistory } from "@/services/billingDocuments";
import { notify } from "@/lib/notify";
import { ui } from "@/lib/uiLang";

const STATE_STYLE: Record<PaymentState, string> = {
  paid: "text-emerald-700 dark:text-emerald-300",
  pending: "text-amber-700 dark:text-amber-300",
  failed: "text-red-700 dark:text-red-300",
  reversed: "text-red-700 dark:text-red-300",
};

function stateLabel(state: PaymentState): string {
  if (state === "paid") return ui("Byishyuwe", "Paid");
  if (state === "pending") return ui("Bitegerejwe", "Pending");
  if (state === "reversed") return ui("Byasubijwe", "Reversed");
  return ui("Byanze", "Not completed");
}

export interface BillingDocumentsSectionProps {
  id?: string;
  /** Injected in tests; defaults to the signed-in owner's records. */
  loadHistory?: typeof listBillingHistory;
}

/**
 * Every subscription payment of this shop, with its invoice and receipt for
 * download whenever the shop needs them. Documents exist only for payments the
 * server confirmed.
 */
export function BillingDocumentsSection({ id, loadHistory = listBillingHistory }: BillingDocumentsSectionProps) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [rows, setRows] = useState<BillingHistoryEntry[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const lang = documentLanguage();

  // Only the latest request may fill the list: when both dates change quickly,
  // an older, slower answer must not replace the newer one.
  const latest = useRef(0);
  const load = useCallback(async () => {
    const request = ++latest.current;
    setFailed(false);
    setRows(null);
    try {
      const next = await loadHistory({ from: from || undefined, to: to || undefined });
      if (request === latest.current) setRows(next);
    } catch {
      if (request === latest.current) setFailed(true);
    }
  }, [loadHistory, from, to]);

  useEffect(() => {
    void load();
  }, [load]);

  const download = async (entry: BillingHistoryEntry, kind: BillingDocumentKind) => {
    const key = `${entry.paymentId}:${kind}`;
    if (busy) return;
    setBusy(key);
    try {
      const { downloadBillingDocument } = await import("@/lib/billingDocumentPdf");
      await downloadBillingDocument(entry, kind, lang);
    } catch {
      notify.error(ui("PDF ntiyabashije gukorwa. Ongera ugerageze.", "Could not create the PDF. Please try again."));
    } finally {
      setBusy(null);
    }
  };

  const filtered = Boolean(from || to);

  return (
    <section id={id} aria-labelledby="billing-documents-title" className="space-y-4 scroll-mt-20">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 id="billing-documents-title" className="text-base font-semibold text-foreground">
            {ui("Fagitire n'inyemezabwishyu", "Invoices and receipts")}
          </h2>
          <p className="text-xs text-muted-foreground">
            {ui(
              "Ubwishyu bwose bw'iri duka. Manura inyandiko igihe cyose uzikeneye.",
              "Every payment for this shop. Download documents whenever you need them."
            )}
          </p>
        </div>
        <div className="flex items-end gap-2">
          <Field label={ui("Kuva", "From")} className="w-[9.5rem]">
            <Input id="billing-from" type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />
          </Field>
          <Field label={ui("Kugeza", "To")} className="w-[9.5rem]">
            <Input id="billing-to" type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
          </Field>
          {filtered && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-10"
              onClick={() => {
                setFrom("");
                setTo("");
              }}
            >
              {ui("Siba", "Clear")}
            </Button>
          )}
        </div>
      </div>

      {failed ? (
        <div className="py-8 text-center space-y-3">
          <p className="text-sm text-foreground">
            {ui("Ntitwabashije gufungura amateka yo kwishyura.", "We could not load your billing history.")}
          </p>
          <Button type="button" variant="outline" size="sm" onClick={() => void load()}>
            {ui("Ongera ugerageze", "Try again")}
          </Button>
        </div>
      ) : rows === null ? (
        <div className="py-8 flex items-center justify-center gap-2 text-xs text-muted-foreground" role="status">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          {ui("Birimo gufungura…", "Loading…")}
        </div>
      ) : rows.length === 0 ? (
        <p className="py-8 text-center text-xs text-muted-foreground">
          {filtered
            ? ui("Nta bwishyu muri iki gihe.", "No payments in this period.")
            : ui(
                "Nta bwishyu burabaho. Nyuma yo kwishyura, fagitire n'inyemezabwishyu bizagaragara hano.",
                "No payments yet. After you pay, your invoice and receipt appear here."
              )}
        </p>
      ) : (
        <ul className="divide-y divide-border border-y border-border">
          {rows.map((entry) => {
            const state = paymentState(entry);
            const date = formatDocDate(entry.paidAt || entry.issuedAt || entry.createdAt);
            return (
              <li key={entry.paymentId} className="py-3.5 flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="text-sm font-medium text-foreground truncate">{planLabel(entry, lang)}</p>
                    <p className="text-sm font-semibold tabular-nums text-foreground shrink-0">
                      {formatDocAmount(entry.amount, entry.currency)}
                    </p>
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {date} · {paymentMethodLabel(entry.paymentMethod)} ·{" "}
                    <span className={cn("font-medium", STATE_STYLE[state])}>{stateLabel(state)}</span>
                  </p>
                  {entry.invoiceNumber && (
                    <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                      {entry.invoiceNumber} · {entry.receiptNumber}
                    </p>
                  )}
                </div>
                {entry.invoiceNumber && (
                  <div className="flex gap-2 shrink-0">
                    {(["invoice", "receipt"] as const).map((kind) => {
                      const key = `${entry.paymentId}:${kind}`;
                      return (
                        <Button
                          key={kind}
                          type="button"
                          variant="outline"
                          size="sm"
                          className="min-h-10 flex-1 sm:flex-none"
                          disabled={busy !== null}
                          onClick={() => void download(entry, kind)}
                          aria-label={
                            kind === "invoice"
                              ? `${ui("Kurura fagitire", "Download invoice")} ${entry.invoiceNumber}`
                              : `${ui("Kurura inyemezabwishyu", "Download receipt")} ${entry.receiptNumber}`
                          }
                        >
                          {busy === key ? (
                            <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <Download className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          {kind === "invoice" ? ui("Fagitire", "Invoice") : ui("Inyemezabwishyu", "Receipt")}
                        </Button>
                      );
                    })}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
