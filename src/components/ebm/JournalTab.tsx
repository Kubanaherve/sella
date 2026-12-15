import { useCallback, useEffect, useMemo, useState } from "react";
import { Copy, Printer, RefreshCw, RotateCcw, Share2, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  copyReceipt,
  fiscalizeSale,
  listJournal,
  refundedQuantities,
  refundSale,
  REFUND_REASONS,
  trainingRefund,
  type JournalRow,
  type ReceiptLabel,
} from "@/lib/rraVsdc";
import { journalLabel, printJournalReceipt, vsdcStamp, type ShopIdentity } from "@/lib/ebmPrint";
import { ui } from "@/lib/uiLang";
import { cn } from "@/lib/utils";
import { Busy, Empty, errorText, fmt, LabelBadge, Panel } from "./ebmShared";

const FILTERS: { key: string; rw: string; en: string; labels: ReceiptLabel[] | null; pending?: boolean }[] = [
  { key: "all", rw: "Zose", en: "All", labels: null },
  { key: "ns", rw: "Igurisha", en: "Sales", labels: ["NS"] },
  { key: "nr", rw: "Gusubiza", en: "Refunds", labels: ["NR"] },
  { key: "copy", rw: "Kopi", en: "Copies", labels: ["CS", "CR"] },
  { key: "train", rw: "Imyitozo", en: "Training", labels: ["TS", "TR"] },
  { key: "ps", rw: "Proforma", en: "Proforma", labels: ["PS"] },
  { key: "pending", rw: "Bitarasinywa", en: "Not signed", labels: null, pending: true },
];

export function JournalTab({ shop, isOwner, reloadKey }: { shop: ShopIdentity; isOwner: boolean; reloadKey: number }) {
  const [rows, setRows] = useState<JournalRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState("all");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [refunding, setRefunding] = useState<JournalRow | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      setRows(await listJournal({ limit: 300 }));
    } catch (e) {
      setError(errorText(e));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load, reloadKey]);

  const shown = useMemo(() => {
    const f = FILTERS.find((x) => x.key === filter)!;
    return (rows ?? []).filter((r) => (f.pending ? r.status !== "signed" : !f.labels || f.labels.includes(r.receipt_label)));
  }, [rows, filter]);

  const run = async (id: string, job: () => Promise<{ ok: boolean; message?: string } | void>, done: string) => {
    setBusyId(id);
    try {
      const r = await job();
      if (r && !r.ok) toast.error(r.message || ui("RRA ntiyabyemeye", "RRA did not accept it"));
      else toast.success(done);
      await load();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusyId(null);
    }
  };

  const print = (row: JournalRow, how: "print" | "share") =>
    run(row.id, () => printJournalReceipt(row, shop, how), how === "print" ? ui("Resi yoherejwe kuri printer", "Sent to the printer") : ui("Resi yasangiwe", "Receipt shared"));

  const retry = (row: JournalRow) =>
    run(
      row.id,
      async () => {
        if (row.receipt_label === "NS" && row.debt_id) return fiscalizeSale({ debtId: row.debt_id });
        if (row.receipt_label === "NR" && row.debt_id) return refundSale({ debtId: row.debt_id, lines: null, reasonCode: "06", description: "-", recipient: "-", restock: true });
        if ((row.receipt_label === "CS" || row.receipt_label === "CR") && row.org_receipt_id) return copyReceipt(row.org_receipt_id);
        return { ok: false, message: ui("Iyi resi ntishobora kongera koherezwa.", "This receipt cannot be sent again.") };
      },
      ui("Yasinywe na RRA", "Signed by RRA"),
    );

  return (
    <div className="space-y-3">
      <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1" role="group" aria-label={ui("Ubwoko bwa resi", "Receipt type")}>
        {FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            aria-pressed={filter === f.key}
            onClick={() => setFilter(f.key)}
            className={cn(
              "!min-h-9 h-9 shrink-0 rounded-full border px-3.5 text-xs font-medium transition-colors",
              filter === f.key ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground hover:text-foreground",
            )}
          >
            {ui(f.rw, f.en)}
          </button>
        ))}
      </div>

      <Panel
        title={ui("Igitabo cya resi za RRA", "RRA receipt journal")}
        action={
          <Button type="button" variant="ghost" size="sm" onClick={() => void load()} className="h-9 gap-1.5 rounded-xl">
            <RefreshCw size={14} aria-hidden /> {ui("Vugurura", "Refresh")}
          </Button>
        }
        className="!p-0 [&>div]:px-3.5 [&>div]:pt-3"
      >
        {error ? (
          <p className="px-3.5 pb-4 text-sm text-destructive">{error}</p>
        ) : rows === null ? (
          <div className="px-3.5"><Busy text={ui("Turimo kuzana resi…", "Loading receipts…")} /></div>
        ) : shown.length === 0 ? (
          <Empty text={ui("Nta resi ihari.", "No receipts here yet.")} />
        ) : (
          <ul className="divide-y divide-border">
            {shown.map((row) => {
              const refund = row.receipt_label.endsWith("R");
              const amount = Number(row.request?.totAmt) || 0;
              const signed = row.status === "signed";
              return (
                <li key={row.id} className="px-3.5 py-3">
                  <div className="flex items-start gap-3">
                    <LabelBadge label={row.receipt_label} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-foreground">
                        {journalLabel(row)} <span className="text-muted-foreground">#{row.invc_no}</span>
                      </p>
                      <p className="truncate text-xs text-muted-foreground tabular-nums">
                        {vsdcStamp(row)}
                        {signed && row.rcpt_no ? ` · ${row.rcpt_no}/${row.tot_rcpt_no} ${row.receipt_label}` : ""}
                        {row.org_invc_no > 0 ? ` · ${ui("ya", "ref.")} #${row.org_invc_no}` : ""}
                      </p>
                      {!signed && (
                        <p className="mt-0.5 text-xs font-medium text-rose-700 dark:text-rose-300">
                          {ui("Ntirasinywa", "Not signed")}{row.last_result_msg ? `: ${row.last_result_msg}` : ""}
                        </p>
                      )}
                      {row.refund_log?.recipient && row.refund_log.recipient !== "-" && (
                        <p className="mt-0.5 truncate text-xs text-muted-foreground">
                          {row.refund_log.reason} · {row.refund_log.recipient}
                        </p>
                      )}
                    </div>
                    <p className={cn("shrink-0 text-sm font-semibold tabular-nums", refund ? "text-rose-700 dark:text-rose-300" : "text-foreground")}>
                      {refund ? "−" : ""}{fmt(amount)}
                    </p>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5 pl-12">
                    {signed ? (
                      <>
                        <ActionButton icon={Printer} label={ui("Printa", "Print")} busy={busyId === row.id} onClick={() => void print(row, "print")} />
                        <ActionButton icon={Share2} label={ui("Sangiza", "Share")} busy={busyId === row.id} onClick={() => void print(row, "share")} />
                        {(row.receipt_label === "NS" || row.receipt_label === "NR") && (
                          <ActionButton icon={Copy} label={ui("Kopi", "Copy")} busy={busyId === row.id} onClick={() => void run(row.id, () => copyReceipt(row.id), ui("Kopi yasohotse", "Copy issued"))} />
                        )}
                        {row.receipt_label === "NS" && isOwner && row.debt_id && (
                          <ActionButton icon={Undo2} label={ui("Subiza", "Refund")} tone="danger" busy={busyId === row.id} onClick={() => setRefunding(row)} />
                        )}
                        {row.receipt_label === "TS" && (
                          <ActionButton icon={RotateCcw} label={ui("Subiza (imyitozo)", "Training refund")} busy={busyId === row.id} onClick={() => void run(row.id, () => trainingRefund(row.id), ui("Resi ya TR yasohotse", "Training refund issued"))} />
                        )}
                      </>
                    ) : row.receipt_label !== "TS" && row.receipt_label !== "PS" && row.receipt_label !== "TR" ? (
                      <ActionButton icon={RefreshCw} label={ui("Ongera usinyishe", "Sign again")} busy={busyId === row.id} onClick={() => void retry(row)} />
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      {refunding && (
        <RefundDialog
          original={refunding}
          journal={rows ?? []}
          onClose={() => setRefunding(null)}
          onDone={async (receiptId) => {
            setRefunding(null);
            await load();
            const fresh = (await listJournal({ limit: 20, labels: ["NR"] })).find((r) => r.id === receiptId);
            if (fresh) void printJournalReceipt(fresh, shop, "print").catch(() => undefined);
          }}
        />
      )}
    </div>
  );
}

function ActionButton({ icon: Icon, label, onClick, busy, tone }: { icon: typeof Printer; label: string; onClick: () => void; busy?: boolean; tone?: "danger" }) {
  return (
    <button
      type="button"
      disabled={busy}
      onClick={onClick}
      className={cn(
        "inline-flex !min-h-8 h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors disabled:opacity-50",
        tone === "danger" ? "border-rose-500/30 text-rose-700 hover:bg-rose-500/10 dark:text-rose-300" : "border-border text-foreground hover:bg-muted",
      )}
    >
      <Icon size={13} aria-hidden /> {label}
    </button>
  );
}

/** Refund mode (NR): pick the goods, fill the refund log book (CIS spec 14), sign with RRA. */
export function RefundDialog({ original, journal, onClose, onDone }: { original: JournalRow; journal: JournalRow[]; onClose: () => void; onDone: (receiptId: string) => void }) {
  const lines = useMemo(() => original.request?.itemList ?? [], [original]);
  const done = useMemo(
    () => refundedQuantities(journal.filter((r) => r.receipt_label === "NR" && r.status === "signed" && r.debt_id === original.debt_id).map((r) => r.request), lines),
    [journal, original.debt_id, lines],
  );
  const [qty, setQty] = useState<Record<number, number>>(() => Object.fromEntries(lines.map((l) => [l.itemSeq, Math.max(0, l.qty - (done.get(l.itemSeq) ?? 0))])));
  const [reason, setReason] = useState("06");
  const [description, setDescription] = useState("");
  const [recipient, setRecipient] = useState(String((original.request as { custNm?: string | null }).custNm ?? ""));
  const [restock, setRestock] = useState(true);
  const [busy, setBusy] = useState(false);

  const total = lines.reduce((s, l) => s + (l.qty > 0 ? (l.totAmt * (qty[l.itemSeq] ?? 0)) / l.qty : 0), 0);
  const ready = total > 0 && description.trim().length > 2 && recipient.trim().length > 1;

  const submit = async () => {
    setBusy(true);
    const r = await refundSale({
      debtId: original.debt_id!,
      lines: lines.map((l) => ({ itemSeq: l.itemSeq, qty: qty[l.itemSeq] ?? 0 })).filter((p) => p.qty > 0),
      reasonCode: reason,
      description: description.trim(),
      recipient: recipient.trim(),
      restock,
    });
    setBusy(false);
    if (!r.ok) {
      toast.error(r.message);
      return;
    }
    toast.success(ui("Resi yo gusubiza (NR) yasinywe na RRA", "Refund receipt (NR) signed by RRA"));
    onDone(r.receiptId);
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-w-md gap-3">
        <div className="relative z-10 pr-10">
          <DialogTitle className="text-base">{ui("Gusubiza amafaranga (NR)", "Refund (NR)")} · #{original.invc_no}</DialogTitle>
          <DialogDescription className="text-xs">
            {ui("Hitamo ibisubizwa. Resi ya NR yerekana amafaranga ari munsi ya zeru kandi igaragaza resi y'umwimerere.", "Choose what is returned. The NR receipt shows negative amounts and the original receipt number.")}
          </DialogDescription>
        </div>
        <ul className="relative z-10 divide-y divide-border rounded-xl border border-border">
          {lines.map((l) => {
            const left = Math.max(0, l.qty - (done.get(l.itemSeq) ?? 0));
            return (
              <li key={l.itemSeq} className="flex items-center gap-3 px-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{l.itemNm}</p>
                  <p className="text-xs text-muted-foreground tabular-nums">{fmt(l.prc)} × {l.qty} · {ui("bisigaye", "left")} {left}</p>
                </div>
                <Input
                  type="number"
                  inputMode="decimal"
                  min={0}
                  max={left}
                  step="any"
                  aria-label={`${ui("Umubare", "Quantity")} ${l.itemNm}`}
                  value={qty[l.itemSeq] ?? 0}
                  onChange={(e) => setQty((q) => ({ ...q, [l.itemSeq]: Math.min(left, Math.max(0, Number(e.target.value) || 0)) }))}
                  className="h-10 w-20 rounded-lg text-right tabular-nums"
                  disabled={left <= 0}
                />
              </li>
            );
          })}
        </ul>
        <label className="relative z-10 block text-xs font-medium">
          {ui("Impamvu (RRA)", "Reason (RRA)")}
          <select value={reason} onChange={(e) => setReason(e.target.value)} className="mt-1 h-11 w-full rounded-xl border border-input bg-background px-3 text-sm">
            {Object.entries(REFUND_REASONS).sort(([a], [b]) => a.localeCompare(b)).map(([code, name]) => (
              <option key={code} value={code}>{code} · {name}</option>
            ))}
          </select>
        </label>
        <label className="relative z-10 block text-xs font-medium">
          {ui("Ibisobanuro (igitabo cyo gusubiza)", "Description (refund log book)")}
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} maxLength={300} className="mt-1 rounded-xl" />
        </label>
        <label className="relative z-10 block text-xs font-medium">
          {ui("Uwasubijwe amafaranga", "Name of the person refunded")}
          <Input value={recipient} onChange={(e) => setRecipient(e.target.value)} maxLength={100} className="mt-1 h-11 rounded-xl" />
        </label>
        <label className="relative z-10 flex items-center gap-2 text-sm">
          <input type="checkbox" checked={restock} onChange={(e) => setRestock(e.target.checked)} className="h-4 w-4" />
          {ui("Subiza ibicuruzwa muri sitoki", "Put the goods back in stock")}
        </label>
        <Button type="button" disabled={!ready || busy} onClick={() => void submit()} className="relative z-10 h-12 rounded-xl bg-rose-600 text-white hover:bg-rose-700">
          {busy ? ui("RRA irimo gusinya…", "RRA is signing…") : `${ui("Subiza", "Refund")} −${fmt(total)} FRW`}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
