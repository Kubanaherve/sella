/**
 * Stock receiving: scan (or search) the products of a delivery one after the
 * other, check the quantities, then save them all. Each line is one
 * adjust_stock call with its own idempotency key, made when the line is
 * created, so saving again after a dropped connection never counts twice.
 * The open delivery is kept on the device until it is saved or discarded.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, ArrowDownToLine, Loader2, Minus, PackagePlus, Plus, ScanLine, Search, Trash2, X } from "lucide-react";
import { addInventoryItem, adjustStock, listInventory } from "@/db/api";
import type { InventoryItem, InventoryWriteInput } from "@/db/types";
import { useAuth } from "@/contexts/AuthContext";
import { ScanSheet, type ScanFeedback } from "@/components/scan/ScanSheet";
import { ProductModal } from "@/components/inventory/ProductModal";
import { confirmAction } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { WriteGate } from "@/components/WriteGate";
import { barcodeKey, findByBarcode } from "@/lib/barcode";
import { guessFormat, normalizeScan, type ScanResult } from "@/lib/pos/scanCodes";
import { useBarcodeScanner } from "@/hooks/useBarcodeScanner";
import { inventoryCategories } from "@/lib/inventoryView";
import { notify } from "@/lib/notify";
import { ui } from "@/lib/uiLang";
import { useAppLanguage } from "@/i18n/useAppLanguage";
import { cn } from "@/lib/utils";

type Line = {
  ref: string;
  itemId: string;
  name: string;
  qty: number;
  /** Cost per unit for this delivery; empty = keep the current cost. */
  cost: string;
  before: number;
};

const DRAFT_KEY = "sella_receive_draft_v1";

function loadDraft(): { lines: Line[]; supplier: string } {
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null") as { lines?: Line[]; supplier?: string } | null;
    return { lines: Array.isArray(d?.lines) ? d!.lines : [], supplier: typeof d?.supplier === "string" ? d.supplier : "" };
  } catch {
    return { lines: [], supplier: "" };
  }
}

const newRef = () => `rcv-${crypto.randomUUID()}`;

export default function ReceiveStockPage() {
  useAppLanguage();
  const navigate = useNavigate();
  const { canWrite } = useAuth();
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [lines, setLines] = useState<Line[]>(() => loadDraft().lines);
  const [supplier, setSupplier] = useState(() => loadDraft().supplier);
  const [scanOpen, setScanOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [creating, setCreating] = useState<{ code: string; format: string | null } | null>(null);
  const [saving, setSaving] = useState<{ done: number; total: number } | null>(null);
  const lastAdded = useRef<string | null>(null);

  useEffect(() => {
    let alive = true;
    listInventory()
      .then((list) => alive && setItems(list))
      .catch((e) => notify.fromError(e, ui("Ibicuruzwa ntibyabonetse", "Could not load your products")))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    try {
      if (lines.length || supplier.trim()) localStorage.setItem(DRAFT_KEY, JSON.stringify({ lines, supplier }));
      else localStorage.removeItem(DRAFT_KEY);
    } catch {
      /* storage blocked */
    }
  }, [lines, supplier]);

  const addItem = useCallback((item: InventoryItem, qty = 1): number => {
    let total = qty;
    setLines((prev) => {
      const i = prev.findIndex((l) => l.itemId === item.id);
      if (i >= 0) {
        const next = [...prev];
        total = next[i].qty + qty;
        next[i] = { ...next[i], qty: total };
        // Most recent on top.
        return [next[i], ...next.filter((_, j) => j !== i)];
      }
      return [{ ref: newRef(), itemId: item.id, name: item.item_name, qty, cost: "", before: Math.max(0, item.quantity) }, ...prev];
    });
    lastAdded.current = item.id;
    return total;
  }, []);

  const onScan = useCallback(
    (r: ScanResult): ScanFeedback => {
      const hit = findByBarcode(items, r.code);
      if (hit) {
        const existing = lines.find((l) => l.itemId === hit.id);
        addItem(hit);
        return { tone: "hit", label: `+1 ${hit.item_name} · ${(existing?.qty ?? 0) + 1}` };
      }
      return { tone: "miss", label: ui("Ntikizwi — kanda \"Igishya\"", "Unknown — tap \"New product\"") };
    },
    [items, lines, addItem]
  );

  // Remember the last unknown code so "New product" can start with it.
  const [unknownCode, setUnknownCode] = useState<{ code: string; format: string | null } | null>(null);
  const onScanWithUnknown = useCallback(
    (r: ScanResult): ScanFeedback => {
      const fb = onScan(r);
      setUnknownCode(fb?.tone === "miss" ? { code: r.code, format: r.format } : null);
      return fb;
    },
    [onScan]
  );

  useBarcodeScanner({
    enabled: !scanOpen && !creating && !saving,
    onScan: (raw) => {
      const code = normalizeScan(raw);
      if (!code) return;
      const fb = onScanWithUnknown({ code, format: guessFormat(code) });
      if (fb?.tone === "hit") notify.success(fb.label, { id: "rcv-scan", duration: 1500 });
      else
        notify.warning(ui("Iyi barikode ntizwi", "Unknown barcode"), {
          id: "rcv-scan",
          description: code,
          action: { label: ui("Igicuruzwa gishya", "New product"), onClick: () => setCreating({ code, format: guessFormat(code) }) },
        });
    },
  });

  const matches = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    const key = barcodeKey(q);
    return items
      .filter(
        (i) =>
          i.item_name.toLowerCase().includes(q) ||
          (i.sku ?? "").toLowerCase() === q ||
          (key != null && barcodeKey(i.barcode) === key)
      )
      .slice(0, 6);
  }, [items, search]);

  const totalUnits = lines.reduce((s, l) => s + l.qty, 0);
  const totalCost = lines.reduce((s, l) => {
    const c = l.cost.trim() ? Number(l.cost.replace(/[,\s]/g, "")) : items.find((i) => i.id === l.itemId)?.cost_price ?? 0;
    return s + (Number.isFinite(c) ? c : 0) * l.qty;
  }, 0);

  const setQty = (ref: string, qty: number) =>
    setLines((prev) => prev.map((l) => (l.ref === ref ? { ...l, qty: Math.max(1, Math.min(1_000_000, qty)) } : l)));

  const removeLine = (ref: string) => setLines((prev) => prev.filter((l) => l.ref !== ref));

  const leave = async () => {
    if (lines.length) {
      const ok = await confirmAction({
        tone: "warning",
        title: ui("Gusohoka utabitse?", "Leave without saving?"),
        description: ui(
          "Iyi delivery izagumaho kuri iyi telefone; ushobora kuyirangiza nyuma.",
          "This delivery stays on this device; you can finish it later."
        ),
        confirmLabel: ui("Sohoka", "Leave"),
        cancelLabel: ui("Guma", "Stay"),
      });
      if (!ok) return;
    }
    navigate("/inventory");
  };

  const discard = async () => {
    const ok = await confirmAction({
      tone: "danger",
      title: ui("Guta iyi delivery?", "Discard this delivery?"),
      description: ui("Ibyo wasikanye byose bizavaho. Sitoki ntihinduka.", "Everything scanned is removed. Stock does not change."),
      confirmLabel: ui("Bita", "Discard"),
    });
    if (ok) {
      setLines([]);
      setSupplier("");
    }
  };

  const save = async () => {
    if (!lines.length || saving) return;
    for (const l of lines) {
      if (l.cost.trim() && !(Number(l.cost.replace(/[,\s]/g, "")) >= 0)) {
        notify.error(ui("Igiciro cyo kurangura ntikwiye", "A cost price is not valid"), { description: l.name });
        return;
      }
    }
    const note = supplier.trim() ? ui(`Uwatanze: ${supplier.trim()}`, `Supplier: ${supplier.trim()}`) : null;
    const pending = [...lines];
    setSaving({ done: 0, total: pending.length });
    let queued = 0;
    let saved = 0;
    const failed: Line[] = [];
    for (const l of pending) {
      try {
        const cost = l.cost.trim() ? Number(l.cost.replace(/[,\s]/g, "")) : null;
        const res = await adjustStock({
          item_id: l.itemId,
          mode: "add",
          quantity: l.qty,
          reason: "receive",
          unit_cost: cost,
          note,
          client_ref: l.ref,
        });
        saved += 1;
        if (res.queued) queued += 1;
        setItems((prev) => prev.map((i) => (i.id === l.itemId ? { ...i, quantity: res.quantity, ...(cost != null ? { cost_price: cost } : {}) } : i)));
        setLines((prev) => prev.filter((x) => x.ref !== l.ref));
      } catch (e) {
        failed.push(l);
        console.error("[sella] receive line failed", e);
      }
      setSaving((s) => (s ? { ...s, done: s.done + 1 } : s));
    }
    setSaving(null);
    window.dispatchEvent(new Event("inventoryUpdated"));
    if (saved) {
      notify.success(ui("Ibicuruzwa byakiriwe", "Stock received"), {
        description: queued
          ? ui(`Ibicuruzwa ${saved} byabitswe kuri iyi telefone; bizoherezwa interineti nigaruka.`, `${saved} products saved on this device; they will sync when you are online.`)
          : ui(`Ibicuruzwa ${saved} byongewe mu bubiko.`, `${saved} products added to your stock.`),
      });
    }
    if (failed.length) {
      notify.error(ui("Bimwe ntibyabitswe", "Some lines were not saved"), {
        description: ui(
          `${failed.map((f) => f.name).join(", ")} biracyari ku rutonde. Ongera ukande Bika.`,
          `${failed.map((f) => f.name).join(", ")} are still on the list. Tap Save again.`
        ),
      });
    } else if (saved) {
      setSupplier("");
    }
  };

  const createProduct = async (input: InventoryWriteInput) => {
    const item = await addInventoryItem(input);
    setItems((prev) => [item, ...prev]);
    setUnknownCode(null);
  };

  const list = (
    <div className="flex min-h-0 flex-1 flex-col">
      {lines.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 px-8 py-10 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" aria-hidden="true">
            <ArrowDownToLine size={22} />
          </span>
          <p className="text-[15px] font-semibold">{ui("Sikana ibicuruzwa byaje", "Scan the products that arrived")}</p>
          <p className="max-w-xs text-[13px] text-muted-foreground">
            {ui(
              "Buri sikana yongeraho 1. Ushobora no gushakisha izina cyangwa gukoresha scanner ya Bluetooth.",
              "Each scan adds 1. You can also search by name or use a Bluetooth scanner."
            )}
          </p>
        </div>
      ) : (
        <ul className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 py-3" aria-label={ui("Ibyakiriwe", "Received items")}>
          {lines.map((l) => (
            <li
              key={l.ref}
              className={cn(
                "rounded-2xl border bg-card p-3 shadow-sm",
                lastAdded.current === l.itemId ? "border-emerald-400/60" : "border-border"
              )}
            >
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-semibold">{l.name}</p>
                  <p className="text-[12px] text-muted-foreground">
                    {ui(`Ubu: ${l.before} → ${l.before + l.qty}`, `Now ${l.before} → ${l.before + l.qty}`)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => removeLine(l.ref)}
                  aria-label={ui(`Kuramo ${l.name}`, `Remove ${l.name}`)}
                  className="flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"
                >
                  <Trash2 size={16} />
                </button>
              </div>
              <div className="mt-2 flex items-center gap-2">
                <div className="flex items-center rounded-xl bg-foreground/[0.05]">
                  <button type="button" onClick={() => setQty(l.ref, l.qty - 1)} aria-label={ui("Gabanya", "Less")} className="flex h-10 w-10 items-center justify-center">
                    <Minus size={16} />
                  </button>
                  <input
                    inputMode="numeric"
                    value={l.qty}
                    onChange={(e) => {
                      const n = Number(e.target.value.replace(/\D/g, ""));
                      if (Number.isFinite(n) && n > 0) setQty(l.ref, n);
                    }}
                    aria-label={ui(`Umubare wa ${l.name}`, `Quantity of ${l.name}`)}
                    className="h-10 w-14 bg-transparent text-center text-[16px] font-semibold tabular-nums outline-none"
                  />
                  <button type="button" onClick={() => setQty(l.ref, l.qty + 1)} aria-label={ui("Ongera", "More")} className="flex h-10 w-10 items-center justify-center">
                    <Plus size={16} />
                  </button>
                </div>
                <Input
                  inputMode="numeric"
                  value={l.cost}
                  onChange={(e) => setLines((prev) => prev.map((x) => (x.ref === l.ref ? { ...x, cost: e.target.value } : x)))}
                  placeholder={ui(
                    `Kurangura: ${Math.round(items.find((i) => i.id === l.itemId)?.cost_price ?? 0)}`,
                    `Cost: ${Math.round(items.find((i) => i.id === l.itemId)?.cost_price ?? 0)}`
                  )}
                  aria-label={ui(`Igiciro cyo kurangura cya ${l.name}`, `Cost per unit of ${l.name}`)}
                  className="h-10 min-w-0 flex-1 text-[14px] tabular-nums"
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );

  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-slate-100 dark:bg-slate-950">
      <header className="flex items-center gap-2 bg-white px-3 pb-3 pt-[max(env(safe-area-inset-top),10px)] shadow-[0_1px_0_rgba(15,23,42,0.06)] dark:bg-slate-900">
        <button type="button" onClick={() => void leave()} aria-label={ui("Subira inyuma", "Back")} className="flex h-11 w-11 items-center justify-center rounded-full active:bg-slate-100 dark:active:bg-white/10">
          <ArrowLeft size={20} />
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[17px] font-semibold">{ui("Kwakira ibicuruzwa", "Receive stock")}</h1>
          <p className="truncate text-[12px] text-muted-foreground">
            {lines.length
              ? ui(`Ibicuruzwa ${lines.length} · ${totalUnits} byose`, `${lines.length} products · ${totalUnits} units`)
              : ui("Sikana, genzura, ubike", "Scan, check, save")}
          </p>
        </div>
        {lines.length ? (
          <button type="button" onClick={() => void discard()} className="h-10 rounded-full px-3 text-[13px] font-semibold text-red-600">
            {ui("Bita", "Discard")}
          </button>
        ) : null}
      </header>

      {!canWrite ? (
        <div className="p-4">
          <WriteGate actionLabel={ui("Kwakira ibicuruzwa", "Receive stock")} />
        </div>
      ) : (
        <>
          <div className="space-y-2 px-3 pt-3">
            <Input
              value={supplier}
              onChange={(e) => setSupplier(e.target.value)}
              maxLength={80}
              placeholder={ui("Uwabizanye (si ngombwa): urugero Inyange Industries", "Supplier (optional): e.g. Inyange Industries")}
              aria-label={ui("Uwabizanye", "Supplier")}
              className="h-11 bg-card"
            />
            <div className="relative">
              <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={loading ? ui("Biraza…", "Loading…") : ui("Shakisha izina cyangwa barikode", "Search name or barcode")}
                aria-label={ui("Shakisha igicuruzwa", "Search products")}
                className="h-11 bg-card pl-9"
              />
              {matches.length ? (
                <ul className="absolute inset-x-0 top-12 z-10 overflow-hidden rounded-xl border border-border bg-card shadow-lg">
                  {matches.map((m) => (
                    <li key={m.id}>
                      <button
                        type="button"
                        onClick={() => {
                          addItem(m);
                          setSearch("");
                        }}
                        className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-[14px] hover:bg-muted"
                      >
                        <span className="truncate">{m.item_name}</span>
                        <span className="shrink-0 text-[12px] tabular-nums text-muted-foreground">{m.quantity}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </div>

          {list}

          <footer className="space-y-2 bg-white px-3 pb-[max(env(safe-area-inset-bottom),12px)] pt-3 shadow-[0_-1px_0_rgba(15,23,42,0.06)] dark:bg-slate-900">
            {lines.length ? (
              <p className="flex justify-between text-[13px] text-muted-foreground">
                <span>{ui("Agaciro ko kurangura", "Delivery cost")}</span>
                <span className="font-semibold tabular-nums text-foreground">{Math.round(totalCost).toLocaleString("en-US")} FRW</span>
              </p>
            ) : null}
            <div className="grid grid-cols-[auto_auto_1fr] gap-2">
              <button
                type="button"
                onClick={() => setScanOpen(true)}
                className="flex h-12 items-center gap-2 rounded-xl bg-primary/10 px-4 text-[14px] font-semibold text-primary"
              >
                <ScanLine size={18} aria-hidden="true" />
                {ui("Sikana", "Scan")}
              </button>
              <button
                type="button"
                onClick={() => setCreating(unknownCode ?? { code: "", format: null })}
                className="flex h-12 items-center gap-2 rounded-xl bg-foreground/[0.06] px-3 text-[14px] font-semibold"
              >
                <PackagePlus size={18} aria-hidden="true" />
                {ui("Igishya", "New")}
              </button>
              <button
                type="button"
                onClick={() => void save()}
                disabled={!lines.length || Boolean(saving)}
                className="flex h-12 items-center justify-center gap-2 rounded-xl bg-emerald-600 text-[15px] font-semibold text-white disabled:opacity-40"
              >
                {saving ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : <ArrowDownToLine size={18} aria-hidden="true" />}
                {saving
                  ? ui(`Birabikwa ${saving.done}/${saving.total}`, `Saving ${saving.done}/${saving.total}`)
                  : ui(`Bika (${totalUnits})`, `Save (${totalUnits})`)}
              </button>
            </div>
          </footer>
        </>
      )}

      {scanOpen ? (
        <ScanSheet
          compact
          title={ui("Kwakira: sikana buri gicuruzwa", "Receiving: scan each product")}
          hint={ui("Buri sikana = +1. Kuramo igicuruzwa hanyuma ukigarure.", "Each scan adds 1. Move the item away and back for another.")}
          onClose={() => setScanOpen(false)}
          onScan={onScanWithUnknown}
        >
          {list}
          <div className="flex gap-2 bg-white px-3 pb-[max(env(safe-area-inset-bottom),12px)] pt-3 dark:bg-slate-900">
            {unknownCode ? (
              <button
                type="button"
                onClick={() => {
                  setScanOpen(false);
                  setCreating(unknownCode);
                }}
                className="flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-amber-500/15 text-[14px] font-semibold text-amber-800 dark:text-amber-300"
              >
                <PackagePlus size={18} aria-hidden="true" />
                {ui("Andika igicuruzwa gishya", "Register new product")}
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => setScanOpen(false)}
              className="flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-primary text-[14px] font-semibold text-primary-foreground"
            >
              <X size={18} aria-hidden="true" />
              {ui(`Rangiza (${totalUnits})`, `Done (${totalUnits})`)}
            </button>
          </div>
        </ScanSheet>
      ) : null}

      {creating ? (
        <ProductModal
          item={null}
          categories={inventoryCategories(items)}
          hideCost={false}
          canWrite={canWrite}
          canDelete={false}
          onClose={() => setCreating(null)}
          onCreate={createProduct}
          onUpdate={async () => undefined}
          onDelete={() => undefined}
          prefill={creating.code ? { barcode: creating.code, barcodeFormat: creating.format } : null}
          findBarcodeOwner={(code) => {
            const key = barcodeKey(code);
            return key ? items.find((i) => barcodeKey(i.barcode) === key) : undefined;
          }}
        />
      ) : null}
    </div>
  );
}
