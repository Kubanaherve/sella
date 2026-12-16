/**
 * Stock actions on one product (receive, count, damaged, returned) and its
 * stock history. Every change goes through adjustStock, so it is atomic on the
 * server, recorded in the history, and queued safely when offline.
 */
import { useCallback, useEffect, useState } from "react";
import { ArrowDownToLine, ClipboardCheck, History, Loader2, PackageMinus, Undo2 } from "lucide-react";
import type { InventoryItem, InventoryMovement, StockAdjustInput, StockAdjustResult, StockReason } from "@/db/types";
import { Input } from "@/components/ui/input";
import { confirmAction } from "@/components/ui/confirm-dialog";
import { notify } from "@/lib/notify";
import { ui } from "@/lib/uiLang";
import { formatDate } from "@/lib/kinyarwanda";
import { cn } from "@/lib/utils";

export type AdjustFn = (item: InventoryItem, input: Omit<StockAdjustInput, "item_id" | "client_ref">) => Promise<StockAdjustResult>;

type Action = Extract<StockReason, "receive" | "count" | "damage" | "return">;

export function reasonLabel(r: StockReason): string {
  switch (r) {
    case "receive":
      return ui("Byakiriwe", "Received");
    case "count":
      return ui("Ibaruwa", "Stock count");
    case "damage":
      return ui("Byangiritse / byabuze", "Damaged / lost");
    case "return":
      return ui("Byagaruwe", "Returned");
    default:
      return ui("Ikosorwa", "Correction");
  }
}

const ACTIONS: { key: Action; icon: typeof ArrowDownToLine; label: () => string }[] = [
  { key: "receive", icon: ArrowDownToLine, label: () => ui("Kwakira", "Receive") },
  { key: "count", icon: ClipboardCheck, label: () => ui("Kubara", "Count") },
  { key: "damage", icon: PackageMinus, label: () => ui("Byangiritse", "Damaged") },
  { key: "return", icon: Undo2, label: () => ui("Byagaruwe", "Returned") },
];

/** A big change (more than half the stock gone, or a count far off) is confirmed first. */
function isSignificant(before: number, after: number) {
  if (after < before) return before - after >= Math.max(10, Math.ceil(before / 2));
  return false;
}

export function StockActions({
  item,
  canWrite,
  hideCost,
  onAdjust,
  initialAction,
}: {
  item: InventoryItem;
  canWrite: boolean;
  hideCost: boolean;
  onAdjust: AdjustFn;
  initialAction?: Action | null;
}) {
  const [action, setAction] = useState<Action | null>(initialAction ?? null);
  const [qty, setQty] = useState("");
  const [cost, setCost] = useState("");
  const [note, setNote] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setQty("");
    setCost("");
    setNote("");
    setErr(null);
  }, [action]);

  const before = Math.max(0, Math.trunc(item.quantity || 0));
  const n = /^\d+$/.test(qty.trim()) ? Number(qty.trim()) : null;
  const after =
    n == null ? null : action === "count" ? n : action === "damage" ? before - n : before + n;

  const submit = async () => {
    if (!action || busy) return;
    if (n == null || (action !== "count" && n === 0)) {
      setErr(ui("Andika umubare wuzuye uri hejuru ya 0", "Enter a whole number above 0"));
      return;
    }
    if (after != null && after < 0) {
      setErr(ui(`Hasigaye ${before} gusa`, `Only ${before} in stock`));
      return;
    }
    const unitCost = cost.trim() ? Number(cost.replace(/[,\s]/g, "")) : null;
    if (unitCost != null && (!Number.isFinite(unitCost) || unitCost < 0)) {
      setErr(ui("Igiciro cyo kurangura ntikwiye", "The cost price is not valid"));
      return;
    }
    if (after != null && isSignificant(before, after)) {
      const ok = await confirmAction({
        tone: "warning",
        title: ui(`Kuva kuri ${before} ugera kuri ${after}?`, `Change stock from ${before} to ${after}?`),
        description: ui(
          "Ni impinduka nini. Izandikwa mu mateka y'iki gicuruzwa.",
          "This is a big change. It will be recorded in this product's history."
        ),
        confirmLabel: ui("Emeza", "Confirm"),
      });
      if (!ok) return;
    }
    setBusy(true);
    setErr(null);
    try {
      const res = await onAdjust(item, {
        mode: action === "count" ? "set" : "add",
        quantity: action === "count" ? n : action === "damage" ? -n : n,
        reason: action,
        unit_cost: action === "receive" ? unitCost : null,
        note: note.trim() || null,
      });
      notify.success(
        action === "receive"
          ? ui(`Byakiriwe: +${n} ${item.item_name}`, `Received: +${n} ${item.item_name}`)
          : ui("Sitoki yavuguruwe", "Stock updated"),
        {
          description: res.queued
            ? ui(
                `Ubu hari ${res.quantity}. Bizoherezwa interineti nigaruka.`,
                `Now ${res.quantity}. It will sync when you are back online.`
              )
            : ui(`Ubu hari ${res.quantity} mu bubiko.`, `${res.quantity} now in stock.`),
        }
      );
      setAction(null);
    } catch (e) {
      notify.fromError(e, ui("Sitoki ntiyavuguruwe", "Could not update stock"));
    } finally {
      setBusy(false);
    }
  };

  if (!canWrite) return null;

  return (
    <section aria-label={ui("Guhindura sitoki", "Stock actions")} className="space-y-2">
      <div className="grid grid-cols-4 gap-1.5">
        {ACTIONS.map((a) => (
          <button
            key={a.key}
            type="button"
            onClick={() => setAction((cur) => (cur === a.key ? null : a.key))}
            aria-pressed={action === a.key}
            className={cn(
              "flex min-h-[58px] flex-col items-center justify-center gap-1 rounded-xl border text-[12px] font-semibold transition-colors",
              action === a.key
                ? "border-primary bg-primary/10 text-primary"
                : "border-[var(--g-hairline)] bg-foreground/[0.03] text-foreground hover:bg-foreground/[0.06]"
            )}
          >
            <a.icon size={17} strokeWidth={2} aria-hidden="true" />
            {a.label()}
          </button>
        ))}
      </div>

      {action ? (
        <form
          className="space-y-2.5 rounded-xl border border-[var(--g-hairline)] bg-foreground/[0.025] p-3"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
          noValidate
        >
          <div className={cn("grid gap-2", action === "receive" && !hideCost ? "grid-cols-2" : "grid-cols-1")}>
            <div>
              <label htmlFor="sa-qty" className="mb-1 block text-[13px] font-medium text-muted-foreground">
                {action === "count"
                  ? ui("Umubare wabaruye", "Counted quantity")
                  : action === "receive"
                    ? ui("Umubare wakiriwe", "Quantity received")
                    : action === "damage"
                      ? ui("Umubare wangiritse", "Quantity damaged")
                      : ui("Umubare wagaruwe", "Quantity returned")}{" "}
                <span className="text-destructive">*</span>
              </label>
              <Input
                id="sa-qty"
                autoFocus
                inputMode="numeric"
                pattern="[0-9]*"
                value={qty}
                onChange={(e) => {
                  setQty(e.target.value);
                  setErr(null);
                }}
                aria-invalid={err ? true : undefined}
                aria-describedby="sa-help"
                className="h-11 text-center text-base font-semibold tabular-nums"
              />
            </div>
            {action === "receive" && !hideCost ? (
              <div>
                <label htmlFor="sa-cost" className="mb-1 block text-[13px] font-medium text-muted-foreground">
                  {ui("Igiciro cyo kurangura", "Cost per unit")}
                </label>
                <Input
                  id="sa-cost"
                  inputMode="numeric"
                  value={cost}
                  placeholder={String(Math.round(item.cost_price || 0))}
                  onChange={(e) => setCost(e.target.value)}
                  className="h-11 text-center tabular-nums"
                />
              </div>
            ) : null}
          </div>
          <Input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={300}
            placeholder={ui("Icyitonderwa (si ngombwa): urugero, uwagutanze", "Note (optional): e.g. supplier, reason")}
            aria-label={ui("Icyitonderwa", "Note")}
            className="h-10 text-[14px]"
          />
          <p id="sa-help" className={cn("text-xs", err ? "text-destructive" : "text-muted-foreground")} aria-live="polite">
            {err ??
              (after != null
                ? ui(`Bizava kuri ${before} bigere kuri ${Math.max(0, after)}`, `Stock goes from ${before} to ${Math.max(0, after)}`)
                : ui(`Ubu hari ${before}`, `${before} in stock now`))}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setAction(null)}
              className="h-11 flex-1 rounded-xl bg-foreground/[0.06] text-[14px] font-medium"
            >
              {ui("Bireke", "Cancel")}
            </button>
            <button
              type="submit"
              disabled={busy}
              className="flex h-11 flex-[1.4] items-center justify-center gap-2 rounded-xl bg-primary text-[14px] font-semibold text-primary-foreground disabled:opacity-60"
            >
              {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : null}
              {busy ? ui("Birabikwa…", "Saving…") : ui("Emeza", "Save")}
            </button>
          </div>
        </form>
      ) : null}
    </section>
  );
}

export function MovementHistory({
  itemId,
  load,
  refreshKey,
}: {
  itemId: string;
  load: (itemId: string) => Promise<InventoryMovement[]>;
  refreshKey: number;
}) {
  const [rows, setRows] = useState<InventoryMovement[] | null>(null);
  const [failed, setFailed] = useState(false);

  const fetchRows = useCallback(async () => {
    try {
      setFailed(false);
      setRows(await load(itemId));
    } catch {
      setFailed(true);
      setRows([]);
    }
  }, [itemId, load]);

  useEffect(() => {
    void fetchRows();
  }, [fetchRows, refreshKey]);

  return (
    <section aria-label={ui("Amateka ya sitoki", "Stock history")}>
      <h3 className="mb-1.5 flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-[0.05em] text-muted-foreground">
        <History size={13} aria-hidden="true" />
        {ui("Amateka ya sitoki", "Stock history")}
      </h3>
      {rows == null ? (
        <div className="space-y-1.5" aria-hidden="true">
          {[0, 1].map((i) => (
            <div key={i} className="h-10 animate-pulse rounded-lg bg-foreground/[0.05]" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <p className="rounded-lg bg-foreground/[0.03] px-3 py-2.5 text-[13px] text-muted-foreground">
          {failed
            ? ui("Amateka ntiyabonetse ubu. Ongera ugerageze nyuma.", "History could not be loaded right now.")
            : ui("Nta kwakira cyangwa kubara biranditswe.", "No receiving or counts recorded yet.")}
        </p>
      ) : (
        <ul className="divide-y divide-[var(--g-hairline)] rounded-lg border border-[var(--g-hairline)]">
          {rows.slice(0, 8).map((m) => (
            <li key={m.id} className="flex items-center gap-2 px-3 py-2 text-[13px]">
              <span className="min-w-0 flex-1">
                <span className="block font-medium text-foreground">{reasonLabel(m.reason)}</span>
                <span className="block truncate text-[12px] text-muted-foreground">
                  {formatDate(m.created_at)}
                  {m.note ? ` · ${m.note}` : ""}
                </span>
              </span>
              <span
                className={cn(
                  "shrink-0 font-semibold tabular-nums",
                  m.delta > 0 ? "text-emerald-700 dark:text-emerald-400" : m.delta < 0 ? "text-red-600 dark:text-red-400" : "text-muted-foreground"
                )}
              >
                {m.delta > 0 ? `+${m.delta}` : m.delta}
              </span>
              <span className="w-12 shrink-0 text-right text-[12px] tabular-nums text-muted-foreground">→ {m.qty_after}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
