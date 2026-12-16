/**
 * Dashboard till panel: today's sales (from persisted sale rows plus bills
 * still queued on this device), quick actions, and the last till bills, each
 * opening its receipt. Nothing here is estimated or sample data.
 */
import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { BarChart3, Boxes, ChevronRight, CloudOff, PackagePlus, ReceiptText, ScanLine, TrendingDown, TrendingUp } from "lucide-react";
import { listSalesSince } from "@/db/api";
import { computeTodayMetrics, kigaliDayStart, type TodayMetrics } from "@/lib/pos/salesMetrics";
import { listBills, type PosBill } from "@/services/pos/posStore";
import { posOwnerKey } from "@/services/pos/billingService";
import { kigaliDateTime } from "@/lib/pos/receiptModel";
import { formatCurrency } from "@/lib/kinyarwanda";
import { hapticLight } from "@/lib/haptics";
import { ui } from "@/lib/uiLang";
import { cn } from "@/lib/utils";

type State =
  | { kind: "loading" }
  | { kind: "ready"; m: TodayMetrics; offline: boolean }
  | { kind: "error"; message: string };

export function PosDashboardPanel({ canWrite, isCashier }: { canWrite: boolean; isCashier: boolean }) {
  const navigate = useNavigate();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [recent, setRecent] = useState<PosBill[]>([]);

  const load = useCallback(async () => {
    const now = new Date();
    const since = new Date(kigaliDayStart(now).getTime() - 86_400_000).toISOString();
    const owner = await posOwnerKey().catch(() => null);
    const completed = owner ? await listBills(owner, "completed", 200).catch(() => [] as PosBill[]) : [];
    setRecent(completed.slice(0, 5));
    const waiting = completed
      .filter((b) => b.sync === "queued" && b.totals && b.completed_at)
      .map((b) => ({ id: b.id, total: b.totals!.total, units: b.totals!.units, completed_at: b.completed_at! }));
    try {
      const rows = await listSalesSince(since);
      setState({ kind: "ready", m: computeTodayMetrics(rows, waiting, now), offline: false });
    } catch (e) {
      if (!navigator.onLine) {
        // Offline: only what this device recorded and has not synced yet.
        setState({ kind: "ready", m: computeTodayMetrics([], waiting, now), offline: true });
      } else {
        setState({ kind: "error", message: e instanceof Error ? e.message : String(e) });
      }
    }
  }, []);

  useEffect(() => {
    void load();
    const on = () => void load();
    const events = ["sella:pos-bill-completed", "sella:pos-bills-reconciled", "newDebtAdded", "online"];
    for (const e of events) window.addEventListener(e, on);
    return () => {
      for (const e of events) window.removeEventListener(e, on);
    };
  }, [load]);

  const go = (to: string) => {
    void hapticLight();
    navigate(to);
  };

  const actions = [
    { label: ui("Sikana barcode", "Barcode till"), icon: ScanLine, to: "/pos/bill", show: canWrite },
    { label: ui("Ongeraho igicuruzwa", "Add product"), icon: PackagePlus, to: "/inventory?add=1", show: canWrite && !isCashier },
    { label: ui("Sitoki", "Stock"), icon: Boxes, to: "/inventory", show: true },
    { label: ui("Raporo", "Reports"), icon: BarChart3, to: "/sales", show: !isCashier },
  ].filter((a) => a.show);

  return (
    <div className="space-y-3">
      <section className="sella-stat" aria-labelledby="pos-today">
        <div className="flex items-center justify-between gap-2">
          <h2 id="pos-today" className="sella-card-title">
            {ui("Igurisha ry'uyu munsi", "Today's sales")}
          </h2>
          {state.kind === "ready" && state.offline ? (
            <span className="flex items-center gap-1 text-[11px] font-medium text-amber-700">
              <CloudOff size={12} /> {ui("Iki gikoresho gusa", "This device only")}
            </span>
          ) : null}
        </div>
        {state.kind === "loading" ? (
          <div className="mt-2 space-y-2" aria-busy="true">
            <div className="h-8 w-40 animate-pulse rounded-lg bg-muted" />
            <div className="h-4 w-56 animate-pulse rounded bg-muted" />
          </div>
        ) : state.kind === "error" ? (
          <div className="mt-2 text-sm text-muted-foreground">
            {ui("Imibare ntiyabonetse.", "Could not load today's figures.")}{" "}
            <button type="button" className="font-semibold text-primary" onClick={() => void load()}>
              {ui("Ongera ugerageze", "Retry")}
            </button>
          </div>
        ) : (
          <>
            <p className="mt-1 flex items-baseline gap-2">
              <span className="text-[1.75rem] font-semibold tracking-tight tabular-nums">{formatCurrency(state.m.total)}</span>
              {state.m.changePct !== null ? (
                <span
                  className={cn(
                    "flex items-center gap-0.5 text-xs font-semibold",
                    state.m.changePct >= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-rose-700 dark:text-rose-400"
                  )}
                  title={ui("Ugereranyije n'ejo kugeza iyi saha", "Compared with yesterday up to this time")}
                >
                  {state.m.changePct >= 0 ? <TrendingUp size={13} /> : <TrendingDown size={13} />}
                  {state.m.changePct >= 0 ? "+" : ""}
                  {state.m.changePct.toFixed(0)}%
                </span>
              ) : null}
            </p>
            <dl className="mt-2 grid grid-cols-3 gap-2 text-center">
              {[
                [ui("Fagitire", "Bills"), String(state.m.bills)],
                [ui("Ibintu", "Items"), String(state.m.units)],
                [ui("Impuzandengo", "Avg. ticket"), formatCurrency(state.m.average)],
              ].map(([k, v]) => (
                <div key={k} className="rounded-xl bg-muted/60 px-2 py-2">
                  <dt className="text-[11px] text-muted-foreground">{k}</dt>
                  {/* Money keeps its full figure: a small currency label instead of cutting it off. */}
                  <dd className="whitespace-nowrap text-[13px] font-semibold tabular-nums sm:text-sm">
                    {v.endsWith(" FRW") ? (
                      <>
                        {v.slice(0, -4)}
                        <span className="ml-0.5 text-[9.5px] font-medium text-muted-foreground">FRW</span>
                      </>
                    ) : (
                      v
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </>
        )}
      </section>

      <nav aria-label={ui("Ibikorwa byihuse", "Quick actions")} className="grid grid-cols-2 gap-2">
        {actions.map((a) => (
          <button key={a.to} type="button" onClick={() => go(a.to)} className="sella-stat flex min-h-[64px] items-center gap-3 !py-3 text-left active:scale-[0.98]">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <a.icon size={20} aria-hidden />
            </span>
            <span className="text-sm font-semibold leading-tight">{a.label}</span>
          </button>
        ))}
      </nav>

      {recent.length ? (
        <section className="sella-stat !p-0" aria-labelledby="pos-recent">
          <h2 id="pos-recent" className="sella-card-title flex items-center gap-2 border-b border-border px-3.5 py-2">
            <ReceiptText size={15} className="text-primary" aria-hidden />
            {ui("Fagitire za vuba (iki gikoresho)", "Recent bills on this device")}
          </h2>
          <ul className="divide-y divide-border">
            {recent.map((b) => (
              <li key={b.id}>
                <button type="button" onClick={() => go(`/pos/receipt/${b.id}`)} className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left active:bg-muted/60">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{b.invoice_no}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {b.completed_at ? kigaliDateTime(b.completed_at) : ""}
                      {b.customer?.name ? ` · ${b.customer.name}` : ""}
                      {b.sync === "queued" ? ` · ${ui("ntiroherejwe", "not synced yet")}` : ""}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-sm font-semibold tabular-nums">{formatCurrency(b.totals?.total ?? 0)}</p>
                    <p className={cn("text-[11px] font-medium", b.remaining > 0 ? "text-rose-700 dark:text-rose-300" : "text-emerald-700 dark:text-emerald-400")}>
                      {b.remaining > 0 ? ui("Ideni", "Outstanding") : ui("Yishyuwe", "Paid")}
                    </p>
                  </div>
                  <ChevronRight size={14} className="shrink-0 text-muted-foreground" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
