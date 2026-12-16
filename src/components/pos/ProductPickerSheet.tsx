import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { Minus, Package, Plus, Search } from "lucide-react";
import { PosSheet } from "@/components/pos/PosSheet";
import type { InventoryItem } from "@/db/types";
import { barcodeVariants } from "@/lib/barcode";
import { formatCurrency } from "@/lib/kinyarwanda";
import { ui } from "@/lib/uiLang";
import { cn } from "@/lib/utils";

type Mode = "catalog" | "search";

function score(item: InventoryItem, q: string): number {
  if (!q) return 1;
  const name = item.item_name.toLowerCase();
  const variants = barcodeVariants(q);
  if (item.barcode && variants.includes(item.barcode.trim().toLowerCase())) return 100;
  if (item.sku && item.sku.trim().toLowerCase() === q) return 95;
  if (name === q) return 90;
  if (name.startsWith(q)) return 70;
  if (name.split(/\s+/).some((w) => w.startsWith(q))) return 55;
  if (name.includes(q)) return 40;
  if ((item.sku ?? "").toLowerCase().includes(q) || (item.barcode ?? "").includes(q)) return 30;
  if ((item.category ?? "").toLowerCase().includes(q) || (item.brand ?? "").toLowerCase().includes(q)) return 20;
  return 0;
}

/**
 * Catalogue (Add manually) and fast search, both on the local product list:
 * works offline. Search matches name, barcode, SKU, product code and category.
 */
export function ProductPickerSheet({
  open,
  mode,
  onClose,
  inventory,
  loading,
  stockLeft,
  onPick,
  initialQuery = "",
}: {
  initialQuery?: string;
  open: boolean;
  mode: Mode;
  onClose: () => void;
  inventory: InventoryItem[];
  loading: boolean;
  stockLeft: (i: InventoryItem) => number;
  onPick: (item: InventoryItem, qty: number) => void;
}) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [picked, setPicked] = useState<InventoryItem | null>(null);
  const [qty, setQty] = useState(1);
  const [limit, setLimit] = useState(60);
  const q = useDeferredValue(query.trim().toLowerCase());

  useEffect(() => {
    if (open) {
      setQuery(initialQuery);
      setPicked(null);
      setCategory("all");
    }
  }, [open, mode, initialQuery]);
  useEffect(() => setLimit(60), [q, category]);

  const categories = useMemo(() => {
    const s = new Set<string>();
    for (const i of inventory) if (i.category?.trim()) s.add(i.category.trim());
    return ["all", ...Array.from(s).sort((a, b) => a.localeCompare(b))];
  }, [inventory]);

  const results = useMemo(() => {
    const list = inventory
      .filter((i) => i.is_available !== false)
      .filter((i) => category === "all" || i.category?.trim() === category)
      .map((i) => ({ i, s: score(i, q) }))
      .filter((r) => r.s > 0);
    list.sort((a, b) => b.s - a.s || Number(b.i.quantity > 0) - Number(a.i.quantity > 0) || a.i.item_name.localeCompare(b.i.item_name));
    return list.map((r) => r.i);
  }, [inventory, q, category]);

  const title = mode === "search" ? ui("Shakisha igicuruzwa", "Search products") : ui("Hitamo igicuruzwa", "Add product");

  if (picked) {
    const left = stockLeft(picked);
    return (
      <PosSheet
        open={open}
        onClose={() => setPicked(null)}
        title={picked.item_name}
        footer={
          <button
            type="button"
            className="sella-btn-confirm"
            disabled={qty < 1 || qty > left}
            onClick={() => {
              onPick(picked, qty);
              setPicked(null);
              setQty(1);
            }}
          >
            {ui("Shyira kuri fagitire", "Add to bill")} · {formatCurrency(Math.round(picked.selling_price) * qty)}
          </button>
        }
      >
        <div className="flex items-center gap-3">
          <Thumb item={picked} size={64} />
          <div className="min-w-0">
            <p className="text-lg font-semibold tabular-nums">{formatCurrency(picked.selling_price)}</p>
            <p className="text-xs text-slate-500">
              {ui("Bisigaye", "Available")}: {left} {picked.unit || ""}
              {picked.sku ? ` · SKU ${picked.sku}` : ""}
            </p>
          </div>
        </div>
        <div className="mt-5 flex items-center justify-center gap-4">
          <button type="button" aria-label={ui("Gabanya", "Decrease")} onClick={() => setQty((x) => Math.max(1, x - 1))} className="flex h-14 w-14 items-center justify-center rounded-full bg-slate-100 dark:bg-white/10">
            <Minus size={22} />
          </button>
          <input
            aria-label={ui("Umubare", "Quantity")}
            inputMode="numeric"
            value={qty}
            onChange={(e) => setQty(Math.max(0, Math.min(left, Math.floor(Number(e.target.value.replace(/\D/g, "")) || 0))))}
            className="w-24 rounded-2xl border border-slate-200 py-3 text-center text-3xl font-semibold tabular-nums dark:border-white/10 dark:bg-white/5"
          />
          <button type="button" aria-label={ui("Ongera", "Increase")} onClick={() => setQty((x) => Math.min(left, x + 1))} className="flex h-14 w-14 items-center justify-center rounded-full bg-slate-100 dark:bg-white/10">
            <Plus size={22} />
          </button>
        </div>
      </PosSheet>
    );
  }

  return (
    <PosSheet open={open} onClose={onClose} title={title} tall>
      <div className="sticky top-0 z-10 -mx-5 space-y-2.5 bg-white px-5 pb-2.5 dark:bg-slate-900">
        <label className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 focus-within:border-[#1A6FFF] dark:border-white/10 dark:bg-white/5">
          <Search size={18} className="text-slate-400" aria-hidden />
          <input
            data-autofocus={mode === "search" ? true : undefined}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={ui("Izina, barcode, SKU, icyiciro…", "Name, barcode, SKU, category…")}
            aria-label={ui("Shakisha", "Search")}
            className="min-h-12 w-full bg-transparent text-[15px] outline-none"
          />
        </label>
        {mode === "catalog" && categories.length > 1 ? (
          <div className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-0.5" role="group" aria-label={ui("Ibyiciro", "Categories")}>
            {categories.map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={category === c}
                onClick={() => setCategory(c)}
                className={cn(
                  "min-h-9 shrink-0 rounded-full px-3.5 text-[13px] font-medium",
                  category === c ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900" : "bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-white/80"
                )}
              >
                {c === "all" ? ui("Byose", "All") : c}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      {loading && !inventory.length ? (
        <p className="py-10 text-center text-sm text-slate-500">{ui("Birimo gufunguka…", "Loading products…")}</p>
      ) : results.length === 0 ? (
        <div className="py-10 text-center">
          <Package className="mx-auto text-slate-300" size={34} aria-hidden />
          <p className="mt-2 text-sm font-medium">{inventory.length ? ui("Nta gihuye", "No match") : ui("Nta bicuruzwa biraba", "No products yet")}</p>
          <p className="mt-1 text-xs text-slate-500">
            {inventory.length ? ui("Gerageza irindi zina cyangwa barcode.", "Try another name or barcode.") : ui("Ongeramo ibicuruzwa muri Sitoki.", "Add products in Stock first.")}
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-slate-100 dark:divide-white/5" aria-label={ui("Ibicuruzwa", "Products")}>
          {results.slice(0, limit).map((item) => {
            const left = stockLeft(item);
            const out = left <= 0;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  disabled={out}
                  onClick={() => {
                    setQty(1);
                    setPicked(item);
                  }}
                  onDoubleClick={() => !out && onPick(item, 1)}
                  className="flex w-full items-center gap-3 py-2.5 text-left disabled:opacity-45"
                >
                  <Thumb item={item} size={44} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-medium">{item.item_name}</span>
                    <span className="block truncate text-xs text-slate-500">
                      {out ? ui("Byashize", "Out of stock") : `${left} ${item.unit || ui("bisigaye", "left")}`}
                      {item.barcode ? ` · ${item.barcode}` : item.sku ? ` · ${item.sku}` : ""}
                    </span>
                  </span>
                  <span className="shrink-0 text-[15px] font-semibold tabular-nums">{formatCurrency(item.selling_price)}</span>
                </button>
              </li>
            );
          })}
          {results.length > limit ? (
            <li className="py-3 text-center">
              <button type="button" onClick={() => setLimit((l) => l + 120)} className="min-h-11 rounded-full px-4 text-sm font-semibold text-[#1A6FFF]">
                {ui("Erekana ibindi", "Show more")} ({results.length - limit})
              </button>
            </li>
          ) : null}
        </ul>
      )}
    </PosSheet>
  );
}

export function Thumb({ item, size = 44 }: { item: { item_name?: string; name?: string; image_url?: string | null; imageUrl?: string | null }; size?: number }) {
  const src = item.image_url ?? item.imageUrl ?? null;
  const name = item.item_name ?? item.name ?? "";
  const [failed, setFailed] = useState(false);
  const initials = name.trim().slice(0, 2).toUpperCase() || "•";
  return (
    <span
      className="flex shrink-0 items-center justify-center overflow-hidden rounded-xl bg-slate-100 text-[13px] font-semibold text-slate-500 dark:bg-white/10 dark:text-white/70"
      style={{ width: size, height: size }}
      aria-hidden
    >
      {src && !failed ? <img src={src} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" onError={() => setFailed(true)} /> : initials}
    </span>
  );
}
