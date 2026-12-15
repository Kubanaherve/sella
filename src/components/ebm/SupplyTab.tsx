import { useCallback, useEffect, useState } from "react";
import { Check, PackageOpen, RefreshCw, Ship, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { listInventory } from "@/db/api";
import type { InventoryItem } from "@/db/types";
import { decideImport, decidePurchase, fetchImports, fetchPurchases, type ImportRow, type PurchaseRow } from "@/lib/rraVsdc";
import { ui } from "@/lib/uiLang";
import { cn } from "@/lib/utils";
import { Busy, Empty, errorText, fmt, Panel } from "./ebmShared";

const DECIDED: Record<string, [string, string, string]> = {
  "02": ["Byemewe", "Accepted", "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"],
  "04": ["Byanzwe", "Rejected", "bg-rose-500/12 text-rose-700 dark:text-rose-300"],
  "3": ["Byemewe", "Approved", "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"],
  "4": ["Byanzwe", "Cancelled", "bg-rose-500/12 text-rose-700 dark:text-rose-300"],
};

function Decided({ code }: { code: string }) {
  const [rw, en, tone] = DECIDED[code];
  return <span className={cn("rounded-md px-2 py-0.5 text-xs font-semibold", tone)}>{ui(rw, en)}</span>;
}

function ItemPicker({ items, value, onChange, label }: { items: InventoryItem[]; value: string; onChange: (id: string) => void; label: string }) {
  return (
    <select
      value={value}
      aria-label={label}
      onChange={(e) => onChange(e.target.value)}
      className="h-10 w-full min-w-0 rounded-lg border border-input bg-background px-2 text-sm"
    >
      <option value="">{ui("Hitamo igicuruzwa cyo muri sitoki…", "Choose the stock item…")}</option>
      {items.map((i) => (
        <option key={i.id} value={i.id}>
          {i.item_name}
        </option>
      ))}
    </select>
  );
}

/** Purchases (supplier e-invoices) and imports (customs items) from RRA, decided by the owner. */
export function SupplyTab({ isOwner }: { isOwner: boolean }) {
  const [view, setView] = useState<"purchases" | "imports">("purchases");
  const [stock, setStock] = useState<InventoryItem[]>([]);
  useEffect(() => {
    void listInventory().then(setStock).catch(() => setStock([]));
  }, []);

  if (!isOwner) {
    return <Empty text={ui("Nyir'iduka ni we wemeza ibyaguzwe n'ibyinjijwe.", "Only the shop owner decides purchases and imports.")} />;
  }
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-1 rounded-2xl border border-border bg-muted/50 p-1" role="group">
        {([
          ["purchases", PackageOpen, ui("Ibyaguzwe", "Purchases")],
          ["imports", Ship, ui("Ibitumijwe hanze", "Imports")],
        ] as const).map(([key, Icon, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={view === key}
            onClick={() => setView(key)}
            className={cn(
              "inline-flex !min-h-10 h-10 items-center justify-center gap-2 rounded-xl text-sm font-medium transition-colors",
              view === key ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Icon size={15} aria-hidden /> {label}
          </button>
        ))}
      </div>
      {view === "purchases" ? <Purchases stock={stock} /> : <Imports stock={stock} />}
    </div>
  );
}

function Purchases({ stock }: { stock: InventoryItem[] }) {
  const [rows, setRows] = useState<PurchaseRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mapping, setMapping] = useState<Record<string, Record<number, string>>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      setError(null);
      setRows(await fetchPurchases());
    } catch (e) {
      setError(errorText(e));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const key = (p: PurchaseRow) => `${p.spplrTin}-${p.spplrInvcNo}`;
  const decide = async (p: PurchaseRow, accept: boolean) => {
    const k = key(p);
    setBusy(k);
    try {
      await decidePurchase({ sale: p, accept, mapping: mapping[k] ?? {} });
      toast.success(accept ? ui("Byemejwe, sitoki yongerewe", "Accepted, stock increased") : ui("Byanzwe", "Rejected"));
      await load();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Panel
      title={ui("Fagitire z'abaguzi (RRA)", "Supplier invoices (RRA)")}
      action={
        <Button type="button" variant="ghost" size="sm" onClick={() => void load()} className="h-9 gap-1.5 rounded-xl">
          <RefreshCw size={14} /> {ui("Vugurura", "Refresh")}
        </Button>
      }
    >
      {error ? (
        <p className="text-sm text-destructive">{error}</p>
      ) : rows === null ? (
        <Busy text={ui("Turimo kubaza RRA…", "Asking RRA…")} />
      ) : rows.length === 0 ? (
        <Empty text={ui("Nta fagitire nshya y'umucuruzi.", "No new supplier invoices.")} />
      ) : (
        <ul className="space-y-3">
          {rows.map((p) => {
            const k = key(p);
            const map = mapping[k] ?? {};
            const lines = p.itemList ?? [];
            const complete = lines.every((l) => map[l.itemSeq]);
            return (
              <li key={k} className="rounded-xl border border-border p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{p.spplrNm || p.spplrTin}</p>
                    <p className="text-xs text-muted-foreground tabular-nums">
                      TIN {p.spplrTin} · {ui("Fagitire", "Invoice")} #{p.spplrInvcNo} · {p.salesDt}
                    </p>
                    {p.prcOrdCd && (
                      <p className="text-xs font-medium tabular-nums text-foreground">
                        {ui("Kode yo kugura", "Purchase code")}: {p.prcOrdCd}
                      </p>
                    )}
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-sm font-semibold tabular-nums">{fmt(Number(p.totAmt) || 0)}</p>
                    {p.decided && <Decided code={p.decided} />}
                  </div>
                </div>
                <ul className="mt-2 space-y-2">
                  {lines.map((l) => (
                    <li key={l.itemSeq} className="grid gap-1.5 sm:grid-cols-[1fr_minmax(0,14rem)] sm:items-center">
                      <span className="min-w-0 truncate text-sm">
                        {l.itemNm} <span className="text-muted-foreground tabular-nums">× {fmt(Number(l.qty))}</span>
                      </span>
                      {!p.decided && (
                        <ItemPicker
                          items={stock}
                          label={`${ui("Igicuruzwa cya", "Stock item for")} ${l.itemNm}`}
                          value={map[l.itemSeq] ?? ""}
                          onChange={(id) => setMapping((m) => ({ ...m, [k]: { ...map, [l.itemSeq]: id } }))}
                        />
                      )}
                    </li>
                  ))}
                </ul>
                {!p.decided && (
                  <div className="mt-3 flex gap-2">
                    <Button type="button" disabled={!complete || busy === k} onClick={() => void decide(p, true)} className="h-10 flex-1 gap-1.5 rounded-xl">
                      <Check size={15} /> {ui("Emeza, ongera sitoki", "Accept, add to stock")}
                    </Button>
                    <Button type="button" variant="outline" disabled={busy === k} onClick={() => void decide(p, false)} className="h-10 gap-1.5 rounded-xl">
                      <X size={15} /> {ui("Anga", "Reject")}
                    </Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

function Imports({ stock }: { stock: InventoryItem[] }) {
  const [rows, setRows] = useState<ImportRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pick, setPick] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      setError(null);
      setRows(await fetchImports());
    } catch (e) {
      setError(errorText(e));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const key = (i: ImportRow) => `${i.taskCd}-${i.itemSeq}`;
  const decide = async (i: ImportRow, approve: boolean) => {
    const k = key(i);
    setBusy(k);
    try {
      await decideImport({ item: i, approve, inventoryItemId: pick[k] || null });
      toast.success(approve ? ui("Byemejwe, sitoki yongerewe", "Approved, stock increased") : ui("Byanzwe", "Cancelled"));
      await load();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Panel
      title={ui("Ibitumijwe hanze (gasutamo)", "Imported items (customs)")}
      action={
        <Button type="button" variant="ghost" size="sm" onClick={() => void load()} className="h-9 gap-1.5 rounded-xl">
          <RefreshCw size={14} /> {ui("Vugurura", "Refresh")}
        </Button>
      }
    >
      {error ? (
        <p className="text-sm text-destructive">{error}</p>
      ) : rows === null ? (
        <Busy text={ui("Turimo kubaza RRA…", "Asking RRA…")} />
      ) : rows.length === 0 ? (
        <Empty text={ui("Nta bicuruzwa bishya byatumijwe hanze.", "No new imported items.")} />
      ) : (
        <ul className="space-y-3">
          {rows.map((i) => {
            const k = key(i);
            return (
              <li key={k} className="rounded-xl border border-border p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{i.itemNm}</p>
                    <p className="text-xs text-muted-foreground tabular-nums">
                      {ui("Imenyekanisha", "Declaration")} {i.dclNo || i.taskCd} · HS {i.hsCd} · {i.dclDe}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-sm font-semibold tabular-nums">× {fmt(Number(i.qty))}</p>
                    {i.decided && <Decided code={i.decided} />}
                  </div>
                </div>
                {!i.decided && (
                  <>
                    <div className="mt-2">
                      <ItemPicker items={stock} label={`${ui("Igicuruzwa cya", "Stock item for")} ${i.itemNm}`} value={pick[k] ?? ""} onChange={(id) => setPick((p) => ({ ...p, [k]: id }))} />
                    </div>
                    <div className="mt-2 flex gap-2">
                      <Button type="button" disabled={!pick[k] || busy === k} onClick={() => void decide(i, true)} className="h-10 flex-1 gap-1.5 rounded-xl">
                        <Check size={15} /> {ui("Emeza, ongera sitoki", "Approve, add to stock")}
                      </Button>
                      <Button type="button" variant="outline" disabled={busy === k} onClick={() => void decide(i, false)} className="h-10 gap-1.5 rounded-xl">
                        <X size={15} /> {ui("Anga", "Cancel")}
                      </Button>
                    </div>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
