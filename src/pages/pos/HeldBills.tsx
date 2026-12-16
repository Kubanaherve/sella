/** Saved (held) bills on this device: resume one into the till or discard it. */
import { useCallback, useEffect, useState } from "react";
import { notify } from "@/lib/notify";
import { confirmAction } from "@/components/ui/confirm-dialog";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { ArrowLeft, Bookmark, Loader2, Play, Trash2 } from "lucide-react";
import { usePos } from "@/contexts/PosContext";
import { discardHeld } from "@/services/pos/billingService";
import { listBills, type PosBill } from "@/services/pos/posStore";
import { computeBill } from "@/lib/pos/pricing";
import { kigaliDateTime } from "@/lib/pos/receiptModel";
import { formatCurrency } from "@/lib/kinyarwanda";
import { ui } from "@/lib/uiLang";

export default function HeldBills() {
  const navigate = useNavigate();
  const { ownerKey, resume, isCashier, bill: active } = usePos();
  const [rows, setRows] = useState<PosBill[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!ownerKey) return;
    setRows(await listBills(ownerKey, "held", 100));
  }, [ownerKey]);

  useEffect(() => {
    void load();
  }, [load]);

  const doResume = async (id: string) => {
    setBusy(id);
    try {
      await resume(id);
      navigate("/pos/cart", { replace: true });
    } catch (e) {
      notify.fromError(e, ui("Fagitire zabitswe ntizabonetse", "Could not load saved bills"));
    } finally {
      setBusy(null);
    }
  };

  const doDiscard = async (b: PosBill) => {
    if (!ownerKey) return;
    const ok = await confirmAction({
      tone: "danger",
      title: ui("Gusiba iyi fagitire yabitswe?", `Delete the saved bill "${b.held_label || "Bill"}"?`),
      description: ui("Ntiyigeze yishyurwa, kandi sitoki ntizahinduka.", "It was never charged, and stock is not affected."),
      confirmLabel: ui("Siba", "Delete"),
    });
    if (!ok) return;
    await discardHeld(ownerKey, b.id);
    await load();
  };

  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-slate-100 dark:bg-slate-950">
      <header className="flex items-center gap-2 bg-white px-3 pb-3 pt-[max(env(safe-area-inset-top),10px)] shadow-[0_1px_0_rgba(15,23,42,0.06)] dark:bg-slate-900">
        <button type="button" onClick={() => navigate("/pos/bill")} aria-label={ui("Subira inyuma", "Back")} className="flex h-11 w-11 items-center justify-center rounded-full active:bg-slate-100 dark:active:bg-white/10">
          <ArrowLeft size={20} />
        </button>
        <h1 className="text-[17px] font-semibold tracking-tight">{ui("Fagitire zabitswe", "Saved bills")}</h1>
      </header>
      <main className="min-h-0 flex-1 overflow-y-auto p-3">
        {active && active.lines.length > 0 ? (
          <p className="mb-3 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
            {ui("Gusubukura bibika fagitire uriho ubu.", "Resuming saves the bill you have open now, so nothing is lost.")}
          </p>
        ) : null}
        {rows === null ? (
          <div className="flex justify-center py-12">
            <Loader2 className="animate-spin text-[#1A6FFF]" />
          </div>
        ) : rows.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-16 text-center text-slate-500">
            <Bookmark size={28} />
            <p className="font-semibold text-slate-700 dark:text-white/80">{ui("Nta fagitire yabitswe", "No saved bills")}</p>
            <p className="max-w-xs text-sm">{ui("Kanda Bika mu gaseke kugira ngo ubike fagitire uzasubukura.", "Tap Save in the cart to keep a bill for later.")}</p>
          </div>
        ) : (
          <ul className="space-y-2">
            {rows.map((b) => {
              const t = computeBill(b.lines, { discount: isCashier ? 0 : b.discount, vatRegistered: b.vat_registered });
              return (
                <li key={b.id} className="flex items-center gap-3 rounded-[20px] bg-white p-3.5 ring-1 ring-slate-200/70 dark:bg-slate-900 dark:ring-white/10">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{b.held_label || b.customer?.name || ui("Fagitire", "Bill")}</p>
                    <p className="text-xs text-slate-500">
                      {t.units} {ui("ibintu", "items")} · {kigaliDateTime(b.updated_at)}
                    </p>
                    <p className="mt-0.5 font-semibold tabular-nums">{formatCurrency(t.total)}</p>
                  </div>
                  <button type="button" onClick={() => void doDiscard(b)} aria-label={ui("Siba", "Delete")} className="flex h-11 w-11 items-center justify-center rounded-full text-rose-600 active:bg-rose-50">
                    <Trash2 size={18} />
                  </button>
                  <button type="button" disabled={busy !== null} onClick={() => void doResume(b.id)} className="flex min-h-11 items-center gap-1.5 rounded-full bg-[#1A6FFF] px-4 text-sm font-semibold text-white disabled:opacity-50">
                    {busy === b.id ? <Loader2 size={16} className="animate-spin" /> : <Play size={16} />} {ui("Komeza", "Resume")}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </main>
    </div>
  );
}
