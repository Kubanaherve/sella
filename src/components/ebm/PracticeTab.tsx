import { useEffect, useMemo, useState } from "react";
import { GraduationCap, FileText, Minus, Plus, Printer, Search, Share2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { listInventory } from "@/db/api";
import type { InventoryItem } from "@/db/types";
import { getJournalReceipt, proformaReceipt, trainingReceipt, type JournalRow } from "@/lib/rraVsdc";
import { printJournalReceipt, type ShopIdentity } from "@/lib/ebmPrint";
import { ui } from "@/lib/uiLang";
import { cn } from "@/lib/utils";
import { errorText, fmt, LabelBadge, Panel } from "./ebmShared";

type Mode = "training" | "proforma";
type Line = { item: InventoryItem; qty: number };

/**
 * Training mode (TS) and proforma (PS): a separate function from selling
 * (CIS spec 16, 17). Nothing here records a sale or moves stock.
 */
export function PracticeTab({ shop, onIssued }: { shop: ShopIdentity; onIssued: () => void }) {
  const [mode, setMode] = useState<Mode>("training");
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [query, setQuery] = useState("");
  const [basket, setBasket] = useState<Line[]>([]);
  const [customer, setCustomer] = useState("");
  const [tin, setTin] = useState("");
  const [busy, setBusy] = useState(false);
  const [issued, setIssued] = useState<JournalRow | null>(null);

  useEffect(() => {
    void listInventory().then(setItems).catch(() => setItems([]));
  }, []);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return items.filter((i) => i.item_name.toLowerCase().includes(q) || (i.barcode ?? "").includes(q)).slice(0, 6);
  }, [items, query]);

  const add = (item: InventoryItem) => {
    setBasket((b) => (b.some((l) => l.item.id === item.id) ? b.map((l) => (l.item.id === item.id ? { ...l, qty: l.qty + 1 } : l)) : [...b, { item, qty: 1 }]));
    setQuery("");
  };
  const total = basket.reduce((s, l) => s + l.qty * (Number(l.item.selling_price) || 0), 0);

  const issue = async () => {
    setBusy(true);
    try {
      const input = {
        lines: basket.map((l) => ({ inventory_item_id: l.item.id, qty: l.qty })),
        customerName: customer.trim() || null,
        customerTin: /^\d{9}$/.test(tin) ? tin : null,
      };
      const r = mode === "training" ? await trainingReceipt(input) : await proformaReceipt(input);
      if (!r.ok) {
        toast.error(r.message);
        return;
      }
      const row = await getJournalReceipt(r.receiptId);
      setIssued(row);
      setBasket([]);
      onIssued();
      toast.success(mode === "training" ? ui("Resi y'imyitozo (TS) yasohotse", "Training receipt (TS) issued") : ui("Proforma (PS) yasohotse", "Proforma (PS) issued"));
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-1 rounded-2xl border border-border bg-muted/50 p-1" role="group" aria-label={ui("Uburyo", "Mode")}>
        {([
          ["training", GraduationCap, ui("Imyitozo (TS)", "Training (TS)")],
          ["proforma", FileText, ui("Proforma (PS)", "Proforma (PS)")],
        ] as const).map(([key, Icon, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={mode === key}
            onClick={() => {
              setMode(key);
              setIssued(null);
            }}
            className={cn(
              "inline-flex !min-h-10 h-10 items-center justify-center gap-2 rounded-xl text-sm font-medium transition-colors",
              mode === key ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Icon size={15} aria-hidden /> {label}
          </button>
        ))}
      </div>

      <div
        role="note"
        className={cn(
          "rounded-2xl border px-3.5 py-2.5 text-xs leading-snug",
          mode === "training" ? "border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-200" : "border-violet-500/30 bg-violet-500/10 text-violet-900 dark:text-violet-200",
        )}
      >
        <p className="font-bold uppercase tracking-wide">{mode === "training" ? "TRAINING MODE" : "PROFORMA"}</p>
        {mode === "training"
          ? ui("Ni iy'imyitozo gusa: nta gurisha ryandikwa, sitoki ntigabanuka. Resi yanditseho TRAINING.", "For practice only: no sale is recorded and stock does not move. The receipt says TRAINING.")
          : ui("Ni igiciro giteganyijwe ku mukiriya: nta gurisha, nta sitoki. Resi yanditseho PROFORMA.", "A quote for a customer: no sale and no stock movement. The receipt says PROFORMA.")}
        {" "}
        {ui("Yanditseho kandi 'THIS IS NOT AN OFFICIAL RECEIPT'.", "It also says 'THIS IS NOT AN OFFICIAL RECEIPT'.")}
      </div>

      <Panel title={ui("Ibicuruzwa", "Products")}>
        <div className="relative">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={ui("Shakisha igicuruzwa…", "Search a product…")}
            aria-label={ui("Shakisha igicuruzwa", "Search a product")}
            className="h-11 rounded-xl pl-9"
          />
          {matches.length > 0 && (
            <ul className="absolute inset-x-0 top-12 z-20 overflow-hidden rounded-xl border border-border bg-popover shadow-lg">
              {matches.map((m) => (
                <li key={m.id}>
                  <button type="button" onClick={() => add(m)} className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left text-sm hover:bg-muted">
                    <span className="truncate">{m.item_name}</span>
                    <span className="shrink-0 tabular-nums text-muted-foreground">{fmt(m.selling_price)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {basket.length > 0 && (
          <ul className="mt-3 divide-y divide-border">
            {basket.map((l) => (
              <li key={l.item.id} className="flex items-center gap-2 py-2">
                <span className="min-w-0 flex-1 truncate text-sm">{l.item.item_name}</span>
                <button type="button" aria-label={ui("Gabanya", "Less")} onClick={() => setBasket((b) => b.map((x) => (x.item.id === l.item.id ? { ...x, qty: Math.max(1, x.qty - 1) } : x)))} className="flex !min-h-8 h-8 w-8 items-center justify-center rounded-lg border border-border">
                  <Minus size={13} />
                </button>
                <span className="w-7 text-center text-sm tabular-nums">{l.qty}</span>
                <button type="button" aria-label={ui("Ongera", "More")} onClick={() => setBasket((b) => b.map((x) => (x.item.id === l.item.id ? { ...x, qty: x.qty + 1 } : x)))} className="flex !min-h-8 h-8 w-8 items-center justify-center rounded-lg border border-border">
                  <Plus size={13} />
                </button>
                <span className="w-20 text-right text-sm font-medium tabular-nums">{fmt(l.qty * l.item.selling_price)}</span>
                <button type="button" aria-label={ui("Kuramo", "Remove")} onClick={() => setBasket((b) => b.filter((x) => x.item.id !== l.item.id))} className="flex !min-h-8 h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:text-foreground">
                  <X size={14} />
                </button>
              </li>
            ))}
          </ul>
        )}

        {mode === "proforma" && (
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <Input value={customer} onChange={(e) => setCustomer(e.target.value)} placeholder={ui("Izina ry'umukiriya", "Customer name")} aria-label={ui("Izina ry'umukiriya", "Customer name")} className="h-11 rounded-xl" />
            <Input value={tin} onChange={(e) => setTin(e.target.value.replace(/\D/g, "").slice(0, 9))} inputMode="numeric" placeholder={ui("TIN y'umukiriya (si ngombwa)", "Customer TIN (optional)")} aria-label="TIN" className="h-11 rounded-xl tabular-nums" />
          </div>
        )}

        <Button type="button" disabled={!basket.length || busy} onClick={() => void issue()} className="mt-3 h-12 w-full rounded-xl">
          {busy
            ? ui("RRA irimo kwemeza…", "RRA is confirming…")
            : `${mode === "training" ? ui("Sohora resi y'imyitozo", "Issue training receipt") : ui("Sohora proforma", "Issue proforma")} · ${fmt(total)} FRW`}
        </Button>
      </Panel>

      {issued && (
        <Panel title={<span className="flex items-center gap-2"><LabelBadge label={issued.receipt_label} /> #{issued.invc_no}</span>}>
          <div className="flex gap-2">
            <Button type="button" variant="outline" className="h-11 flex-1 gap-2 rounded-xl" onClick={() => void printJournalReceipt(issued, shop, "print").catch((e) => toast.error(errorText(e)))}>
              <Printer size={15} /> {ui("Printa", "Print")}
            </Button>
            <Button type="button" variant="outline" className="h-11 flex-1 gap-2 rounded-xl" onClick={() => void printJournalReceipt(issued, shop, "share").catch((e) => toast.error(errorText(e)))}>
              <Share2 size={15} /> {ui("Sangiza", "Share")}
            </Button>
          </div>
        </Panel>
      )}
    </div>
  );
}
