import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { CheckCircle2, Download, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { BillingDocumentPaper } from "@/components/billing/BillingDocumentPaper";
import {
  buildDocumentView,
  documentLanguage,
  formatDocAmount,
  formatDocDate,
  isPaid,
  paymentState,
  planLabel,
  type BillingDocumentKind,
  type BillingDocumentLanguage,
  type BillingHistoryEntry,
} from "@/lib/billingDocuments";
import { getBillingEntry } from "@/services/billingDocuments";
import { notify } from "@/lib/notify";
import { ui } from "@/lib/uiLang";

type Phase =
  | { kind: "loading" }
  | { kind: "waiting"; entry: BillingHistoryEntry }
  | { kind: "ready"; entry: BillingHistoryEntry }
  | { kind: "not_paid"; entry: BillingHistoryEntry }
  | { kind: "missing" }
  | { kind: "error" };

const POLL_MS = 3000;
const MAX_POLLS = 20;

export interface SubscriptionDocumentsSuccessProps {
  paymentId: string;
  onViewHistory: () => void;
  onDashboard: () => void;
  /** Called once the server has confirmed the payment and numbered its documents. */
  onConfirmed?: (entry: BillingHistoryEntry) => void;
  /** Injected in tests; defaults to the signed-in owner's billing record. */
  loadEntry?: (paymentId: string) => Promise<BillingHistoryEntry | null>;
  /** Injected in tests; defaults to building and saving the PDF. */
  download?: (entry: BillingHistoryEntry, kind: BillingDocumentKind, lang: BillingDocumentLanguage) => Promise<string>;
}

/**
 * Shown after checkout. Displays the invoice and the receipt only once the
 * server has confirmed the payment and numbered both documents; until then it
 * waits, and a failed payment shows no documents at all.
 */
export function SubscriptionDocumentsSuccess({
  paymentId,
  onViewHistory,
  onDashboard,
  onConfirmed,
  loadEntry = getBillingEntry,
  download,
}: SubscriptionDocumentsSuccessProps) {
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [busy, setBusy] = useState<BillingDocumentKind | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [zoomed, setZoomed] = useState<BillingDocumentKind | null>(null);
  const reduceMotion = useReducedMotion();
  const lang = documentLanguage();

  const load = useCallback(async () => {
    try {
      const entry = await loadEntry(paymentId);
      if (!entry) return setPhase({ kind: "missing" });
      if (isPaid(entry)) return setPhase({ kind: "ready", entry });
      if (paymentState(entry) === "pending") return setPhase({ kind: "waiting", entry });
      return setPhase({ kind: "not_paid", entry });
    } catch {
      setPhase({ kind: "error" });
    }
  }, [loadEntry, paymentId]);

  useEffect(() => {
    void load();
  }, [load, attempt]);

  // Tell the page once, so lists such as the billing history can reload.
  const confirmedId = useRef<string | null>(null);
  useEffect(() => {
    if (phase.kind !== "ready" || confirmedId.current === phase.entry.paymentId) return;
    confirmedId.current = phase.entry.paymentId;
    onConfirmed?.(phase.entry);
  }, [phase, onConfirmed]);

  // The webhook can land a few seconds after the phone approves: keep asking
  // the server for a while, but never show documents it has not issued.
  useEffect(() => {
    if (phase.kind !== "waiting" || attempt >= MAX_POLLS) return;
    const t = window.setTimeout(() => setAttempt((a) => a + 1), POLL_MS);
    return () => window.clearTimeout(t);
  }, [phase, attempt]);

  const views = useMemo(() => {
    if (phase.kind !== "ready") return null;
    return {
      invoice: buildDocumentView(phase.entry, "invoice", lang),
      receipt: buildDocumentView(phase.entry, "receipt", lang),
    };
  }, [phase, lang]);

  const handleDownload = async (kind: BillingDocumentKind) => {
    if (phase.kind !== "ready" || busy) return;
    setBusy(kind);
    try {
      const save =
        download ?? (await import("@/lib/billingDocumentPdf")).downloadBillingDocument;
      await save(phase.entry, kind, lang);
      notify.success(
        kind === "invoice"
          ? ui("Fagitire yamanuwe", "Invoice downloaded")
          : ui("Inyemezabwishyu yamanuwe", "Receipt downloaded")
      );
    } catch {
      notify.error(ui("PDF ntiyabashije gukorwa. Ongera ugerageze.", "Could not create the PDF. Please try again."));
    } finally {
      setBusy(null);
    }
  };

  if (phase.kind === "loading" || (phase.kind === "waiting" && attempt < MAX_POLLS)) {
    return (
      <section className="py-16 text-center space-y-3" role="status" aria-live="polite">
        <Loader2 className="mx-auto h-6 w-6 animate-spin text-muted-foreground" aria-hidden="true" />
        <p className="text-sm font-medium text-foreground">
          {phase.kind === "waiting"
            ? ui("Turimo kwemeza ubwishyu…", "Confirming your payment…")
            : ui("Turimo gufungura inyandiko zawe…", "Loading your documents…")}
        </p>
        {phase.kind === "waiting" && (
          <p className="text-xs text-muted-foreground max-w-sm mx-auto">
            {ui(
              "Fagitire n'inyemezabwishyu bigaragara iyo ubwishyu bumaze kwemezwa.",
              "Your invoice and receipt appear as soon as the payment is confirmed."
            )}
          </p>
        )}
      </section>
    );
  }

  if (phase.kind !== "ready" || !views) {
    const message =
      phase.kind === "waiting"
        ? ui(
            "Ubwishyu buracyategereje kwemezwa. Reba amateka yo kwishyura mu kanya.",
            "This payment is still waiting for confirmation. Check your billing history in a moment."
          )
        : phase.kind === "not_paid"
          ? ui(
              "Ubu bwishyu ntibwarangiye, nta fagitire cyangwa inyemezabwishyu byatanzwe.",
              "This payment did not go through, so no invoice or receipt was issued."
            )
          : phase.kind === "missing"
            ? ui("Ntitwabonye ubu bwishyu kuri konti yawe.", "We could not find this payment on your account.")
            : ui("Ntitwabashije gufungura inyandiko zawe.", "We could not load your documents.");
    return (
      <section className="py-12 text-center space-y-4 max-w-md mx-auto">
        <p className="text-sm text-foreground">{message}</p>
        <div className="flex flex-col sm:flex-row justify-center gap-2">
          {phase.kind === "error" && (
            <Button type="button" onClick={() => setAttempt((a) => a + 1)}>
              {ui("Ongera ugerageze", "Try again")}
            </Button>
          )}
          <Button type="button" variant="outline" onClick={onViewHistory}>
            {ui("Reba amateka yo kwishyura", "View billing history")}
          </Button>
        </div>
      </section>
    );
  }

  const entry = phase.entry;
  const docs: Array<{ kind: BillingDocumentKind; label: string }> = [
    { kind: "invoice", label: ui("Kurura fagitire (PDF)", "Download invoice PDF") },
    { kind: "receipt", label: ui("Kurura inyemezabwishyu (PDF)", "Download receipt PDF") },
  ];

  return (
    <section aria-labelledby="subscription-success-title" className="space-y-8">
      <motion.div
        initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: "easeOut" }}
        className="text-center space-y-2"
      >
        <CheckCircle2 className="mx-auto h-9 w-9 text-emerald-500" aria-hidden="true" />
        <h1 id="subscription-success-title" className="text-xl font-semibold tracking-tight text-foreground">
          {ui("Ubwishyu bwemejwe", "Payment confirmed")}
        </h1>
        <p className="text-sm text-muted-foreground">
          {planLabel(entry, lang)} · {formatDocAmount(entry.amount, entry.currency)} ·{" "}
          {formatDocDate(entry.paidAt || entry.issuedAt)}
        </p>
        <p className="text-xs text-muted-foreground max-w-md mx-auto">
          {ui(
            "Fagitire n'inyemezabwishyu byabitswe mu mateka yo kwishyura. Ushobora kubimanura ubu cyangwa nyuma.",
            "Your invoice and receipt are saved in your billing history. Download them now or any time later."
          )}
        </p>
      </motion.div>

      <div className="mx-auto grid max-w-4xl grid-cols-1 gap-10 sm:grid-cols-2 sm:gap-8">
        {docs.map(({ kind, label }, i) => (
          <div key={kind} className="mx-auto w-full max-w-[360px] sm:max-w-none">
            <motion.div
              initial={
                reduceMotion
                  ? { opacity: 0 }
                  : { opacity: 0, y: 36, rotate: i === 0 ? -3 : 3, scale: 0.97 }
              }
              animate={
                reduceMotion
                  ? { opacity: 1 }
                  : { opacity: 1, y: 0, rotate: i === 0 ? -0.8 : 0.8, scale: 1 }
              }
              whileHover={reduceMotion ? undefined : { y: -6, rotate: 0 }}
              transition={
                reduceMotion
                  ? { duration: 0.2 }
                  : { type: "spring", stiffness: 140, damping: 18, mass: 0.9, delay: 0.15 + i * 0.12 }
              }
              className="rounded-[6px] shadow-[0_1px_2px_rgba(15,23,42,0.08),0_18px_40px_-12px_rgba(15,23,42,0.35)] ring-1 ring-black/5"
            >
              <button
                type="button"
                onClick={() => setZoomed(kind)}
                aria-label={`${ui("Reba", "View")} ${views[kind].title} ${views[kind].number}`}
                className="block w-full cursor-zoom-in rounded-[6px] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <BillingDocumentPaper view={views[kind]} />
              </button>
            </motion.div>
            <Button
              type="button"
              className="mt-5 w-full min-h-11"
              onClick={() => void handleDownload(kind)}
              disabled={busy !== null}
            >
              {busy === kind ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="mr-2 h-4 w-4" aria-hidden="true" />
              )}
              {label}
            </Button>
          </div>
        ))}
      </div>

      <Dialog open={zoomed !== null} onOpenChange={(open) => !open && setZoomed(null)}>
        <DialogContent className="w-[96vw] max-w-[760px] max-h-[94vh] overflow-y-auto px-3 pb-3 pt-14 sm:px-5 sm:pb-5 bg-neutral-100 dark:bg-neutral-900">
          {zoomed && (
            <>
              <DialogTitle className="sr-only">
                {views[zoomed].title} {views[zoomed].number}
              </DialogTitle>
              <DialogDescription className="sr-only">
                {ui("Kopi y'inyandiko uzamanura.", "A copy of the document you can download.")}
              </DialogDescription>
              <BillingDocumentPaper view={views[zoomed]} className="shadow-lg ring-1 ring-black/5" />
              <Button
                type="button"
                className="mt-4 w-full min-h-11"
                onClick={() => void handleDownload(zoomed)}
                disabled={busy !== null}
              >
                {busy === zoomed ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Download className="mr-2 h-4 w-4" aria-hidden="true" />
                )}
                {docs.find((d) => d.kind === zoomed)?.label}
              </Button>
            </>
          )}
        </DialogContent>
      </Dialog>

      <div className="flex flex-col sm:flex-row justify-center gap-2">
        <Button type="button" variant="outline" className="min-h-11" onClick={onViewHistory}>
          {ui("Reba amateka yo kwishyura", "View billing history")}
        </Button>
        <Button type="button" variant="ghost" className="min-h-11" onClick={onDashboard}>
          {ui("Subira ku rupapuro rw'ibanze", "Return to dashboard")}
        </Button>
      </div>
    </section>
  );
}
