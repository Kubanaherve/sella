import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { labels, formatCurrency } from "@/lib/kinyarwanda";
import {
  addInventoryItem,
  deleteInventoryItem,
  listInventory,
  listItemIdsSoldSince,
  updateInventoryItem,
} from "@/db/api";
import type { InventoryItem as DbInventoryItem, InventoryUpdatePatch } from "@/db/types";
import { useAuth } from "@/contexts/AuthContext";
import { WriteGate } from "@/components/WriteGate";
import { notify } from "@/lib/notify";
import { ui } from "@/lib/uiLang";
import { useAppLanguage } from "@/i18n/useAppLanguage";
import {
  Trash2,
  Plus,
  Minus,
  TrendingUp,
  Search,
  X,
  PackageOpen,
  Upload,
  ShieldCheck,
  ChevronRight,
} from "lucide-react";
import { useCashierMode } from "@/hooks/useCashierMode";
import { useOwnerPin } from "@/hooks/useOwnerPin";
import { PageHeader } from "@/components/PageHeader";
import { EmptyState } from "@/components/EmptyState";
import { ListPageSkeleton } from "@/components/ListPageSkeleton";
import { Input } from "@/components/ui/input";
import { pastelForName, DEFAULT_MIN_STOCK } from "@/lib/uiTheme";
import { INVENTORY_UNITS } from "@/lib/inventoryUnits";
import { slowMoverCutoffIso } from "@/lib/slowMovers";
import {
  buildSearchIndex,
  filterInventory,
  inventoryCategories,
  parsePrice,
  parseWholeQuantity,
  stockStatus,
  summarizeInventory,
  type InventorySort,
  type StatusFilter,
  type StockStatus,
} from "@/lib/inventoryView";
import { cn } from "@/lib/utils";
import { hapticLight } from "@/lib/haptics";

type InventoryItem = DbInventoryItem;

const PAGE = 80;
const fmtQty = (n: number) => Math.max(0, n).toLocaleString("en-US");
const unitShort = (u?: string | null) => (u && u !== "pcs" ? u : "");

const selectClass =
  "h-11 w-full min-w-0 rounded-xl border border-input bg-background px-3 text-sm text-foreground shadow-[inset_0_1px_2px_rgba(15,23,42,0.05)] transition-[border-color,box-shadow] hover:border-foreground/25 focus-visible:outline-none focus-visible:border-primary focus-visible:ring-4 focus-visible:ring-primary/15";
const labelClass = "mb-1.5 block text-sm font-medium text-foreground";

const STATUS_STYLE: Record<StockStatus, { text: string; dot: string }> = {
  out: { text: "text-red-700 dark:text-red-400", dot: "bg-red-500" },
  low: { text: "text-amber-700 dark:text-amber-400", dot: "bg-amber-500" },
  ok: { text: "text-foreground", dot: "bg-emerald-500" },
};

function statusLabel(s: StockStatus): string {
  if (s === "out") return ui("Byashize", "Out of stock");
  if (s === "low") return ui("Bike", "Low");
  return ui("Hariho", "In stock");
}

interface ProductDraft {
  name: string;
  quantity: string;
  minQuantity: string;
  sellingPrice: string;
  costPrice: string;
  category: string;
  unit: string;
  sku: string;
  barcode: string;
  variant: string;
  minOrder: string;
}

const EMPTY_DRAFT: ProductDraft = {
  name: "",
  quantity: "",
  minQuantity: "",
  sellingPrice: "",
  costPrice: "",
  category: "",
  unit: "pcs",
  sku: "",
  barcode: "",
  variant: "",
  minOrder: "",
};

function draftFromItem(item: InventoryItem): ProductDraft {
  return {
    name: item.item_name,
    quantity: String(item.quantity),
    minQuantity: item.min_quantity == null ? "" : String(item.min_quantity),
    sellingPrice: String(item.selling_price),
    costPrice: String(item.cost_price),
    category: item.category || "",
    unit: item.unit || "pcs",
    sku: item.sku || "",
    barcode: item.barcode || "",
    variant: item.variant_label || "",
    minOrder: item.min_order_qty == null ? "" : String(item.min_order_qty),
  };
}

type DraftErrors = Partial<Record<"name" | "quantity" | "minQuantity" | "sellingPrice" | "costPrice" | "minOrder", true>>;

function validateDraft(d: ProductDraft, needCost: boolean) {
  const errors: DraftErrors = {};
  const quantity = parseWholeQuantity(d.quantity);
  const sellingPrice = parsePrice(d.sellingPrice);
  const costPrice = needCost ? parsePrice(d.costPrice) : 0;
  const minQuantity = d.minQuantity.trim() ? parseWholeQuantity(d.minQuantity) : null;
  const minOrder = d.minOrder.trim() ? parseWholeQuantity(d.minOrder) : null;
  if (!d.name.trim()) errors.name = true;
  if (quantity == null) errors.quantity = true;
  if (sellingPrice == null) errors.sellingPrice = true;
  if (costPrice == null) errors.costPrice = true;
  if (d.minQuantity.trim() && minQuantity == null) errors.minQuantity = true;
  if (d.minOrder.trim() && (minOrder == null || minOrder < 1)) errors.minOrder = true;
  return { errors, quantity, sellingPrice, costPrice, minQuantity, minOrder };
}

const InventoryPage: React.FC = () => {
  useAppLanguage();
  const { canWrite } = useAuth();
  const navigate = useNavigate();
  const { isCashierMode, enterCashierMode, exitCashierMode } = useCashierMode();
  const { askOwnerPin, ownerPinDialog } = useOwnerPin();

  const [items, setItems] = useState<InventoryItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [soldRecently, setSoldRecently] = useState<ReadonlySet<string>>(new Set());
  const [refreshKey, setRefreshKey] = useState(0);

  const [searchQuery, setSearchQuery] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [category, setCategory] = useState("all");
  const [sort, setSort] = useState<InventorySort>("recent");
  const [visibleLimit, setVisibleLimit] = useState(PAGE);

  // One sheet for both adding and editing: `sheet` is "new", an item id, or null.
  const [sheet, setSheet] = useState<string | null>(null);
  const [draft, setDraft] = useState<ProductDraft>(EMPTY_DRAFT);
  const [errors, setErrors] = useState<DraftErrors>({});
  const [saving, setSaving] = useState(false);

  const fetchItems = useCallback(async () => {
    setIsLoading(true);
    try {
      const [list, soldIds] = await Promise.all([
        listInventory(),
        listItemIdsSoldSince(slowMoverCutoffIso()).catch(() => [] as string[]),
      ]);
      setItems(list);
      setSoldRecently(new Set(soldIds));
    } catch (err) {
      notify.fromError(err, ui("Habaye ikosa mu gufata ibintu", "Could not load items"));
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Single load on mount and on every "inventoryUpdated" (sales, imports).
  useEffect(() => {
    const onUpdate = () => setRefreshKey((k) => k + 1);
    window.addEventListener("inventoryUpdated", onUpdate);
    return () => window.removeEventListener("inventoryUpdated", onUpdate);
  }, []);

  useEffect(() => {
    void fetchItems();
  }, [fetchItems, refreshKey]);

  const summary = useMemo(() => summarizeInventory(items, soldRecently), [items, soldRecently]);
  const categories = useMemo(() => inventoryCategories(items), [items]);
  const searchIndex = useMemo(() => buildSearchIndex(items), [items]);

  useEffect(() => {
    if (category !== "all" && !categories.includes(category)) setCategory("all");
  }, [categories, category]);

  const filteredItems = useMemo(
    () => filterInventory(items, searchIndex, { query: searchQuery, status, category, sort }, soldRecently),
    [items, searchIndex, searchQuery, status, category, sort, soldRecently]
  );

  useEffect(() => {
    setVisibleLimit(PAGE);
  }, [searchQuery, status, category, sort]);

  // Load the next page as the end of the list scrolls into view.
  const sentinelRef = useRef<HTMLDivElement>(null);
  const hasMore = filteredItems.length > visibleLimit;
  useEffect(() => {
    const node = sentinelRef.current;
    if (!node || !hasMore || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setVisibleLimit((n) => n + PAGE);
      },
      { rootMargin: "600px 0px" }
    );
    io.observe(node);
    return () => io.disconnect();
  }, [hasMore, visibleLimit]);

  const editingItem = sheet && sheet !== "new" ? items.find((i) => i.id === sheet) ?? null : null;
  const filtersActive = Boolean(searchQuery.trim()) || status !== "all" || category !== "all";

  const openNew = () => {
    setDraft(EMPTY_DRAFT);
    setErrors({});
    setSheet("new");
  };
  const openItem = (item: InventoryItem) => {
    setDraft(draftFromItem(item));
    setErrors({});
    setSheet(item.id);
  };
  const closeSheet = () => {
    if (saving) return;
    setSheet(null);
  };
  const setField = (field: keyof ProductDraft, value: string) => {
    setDraft((d) => ({ ...d, [field]: value }));
    if (field in errors) setErrors((e) => ({ ...e, [field]: undefined }));
  };
  const stepQuantity = (delta: number) => {
    const current = parseWholeQuantity(draft.quantity) ?? 0;
    setField("quantity", String(Math.max(0, current + delta)));
  };

  const toggleCashierMode = async () => {
    if (isCashierMode) {
      const pin = await askOwnerPin("PIN y'umuyobozi kugira ngo usohoke muri Cashier Mode");
      if (!pin) return;
      const ok = await exitCashierMode(pin);
      if (!ok) {
        notify.error(ui("PIN y'umuyobozi sibyo", "Wrong owner PIN"));
        return;
      }
      notify.success(ui("Byose biragaragara", "Everything is visible"));
    } else {
      enterCashierMode();
      notify.info(ui("Inyungu n'ibiciro byo kurangura byahishwe", "Profit and cost prices hidden"));
    }
  };

  const handleSave = async () => {
    if (saving) return;
    if (!canWrite) {
      notify.error(ui("Subscription yarangiye — jya kuri Billing wishyure.", "Subscription expired — open Billing to renew."), {
        persistent: true,
      });
      return;
    }
    // In cashier mode the cost price is hidden on edits, so it is never sent.
    const hideCost = isCashierMode && sheet !== "new";
    const v = validateDraft(draft, !hideCost);
    if (Object.keys(v.errors).length) {
      setErrors(v.errors);
      notify.error(
        v.errors.quantity
          ? ui("Umubare ugomba kuba umubare wuzuye (0, 1, 2…)", "Quantity must be a whole number (0, 1, 2…)")
          : ui("Uzuza neza ahagaragara umutuku", "Fix the fields marked in red")
      );
      return;
    }
    setSaving(true);
    try {
      if (sheet === "new") {
        const data = await addInventoryItem({
          item_name: draft.name.trim(),
          quantity: v.quantity!,
          selling_price: v.sellingPrice!,
          cost_price: v.costPrice!,
          min_quantity: v.minQuantity,
          category: draft.category.trim() || null,
          unit: (draft.unit || "pcs") as InventoryItem["unit"],
          sku: draft.sku.trim() || null,
          barcode: draft.barcode.trim() || null,
          variant_label: draft.variant.trim() || null,
          min_order_qty: v.minOrder,
        });
        setItems((prev) => [data, ...prev]);
        notify.success(ui("Ikintu cyongewe muri stock", "Item added to stock"));
      } else if (editingItem) {
        const patch: InventoryUpdatePatch = {
          item_name: draft.name.trim(),
          quantity: v.quantity!,
          selling_price: v.sellingPrice!,
          min_quantity: v.minQuantity,
          category: draft.category.trim() || null,
          unit: (draft.unit || "pcs") as InventoryItem["unit"],
          barcode: draft.barcode.trim() || null,
        };
        if (!hideCost) patch.cost_price = v.costPrice!;
        const previous = items;
        setItems((prev) => prev.map((i) => (i.id === editingItem.id ? { ...i, ...patch } : i)));
        try {
          await updateInventoryItem(editingItem.id, patch);
        } catch (err) {
          setItems(previous);
          throw err;
        }
        notify.success(ui("Byahinduwe neza", "Updated"));
      }
      void hapticLight();
      setSheet(null);
    } catch (err) {
      notify.fromError(
        err,
        sheet === "new" ? ui("Habaye ikosa mu kongera ikintu", "Could not add the item") : ui("Habaye ikosa mu guhindura", "Could not update")
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (item: InventoryItem) => {
    if (!canWrite) {
      notify.error(ui("Subscription yarangiye", "Subscription expired"));
      return;
    }
    if (!window.confirm(ui(`Gusiba "${item.item_name}" mu bubiko?`, `Delete "${item.item_name}" from stock?`))) return;
    const previous = items;
    setItems((prev) => prev.filter((i) => i.id !== item.id));
    setSheet(null);
    try {
      await deleteInventoryItem(item.id);
      notify.success(ui("Byasibwe", "Deleted"));
    } catch (err) {
      setItems(previous);
      notify.fromError(err, ui("Habaye ikosa mu gusiba", "Could not delete"));
    }
  };

  const statusTiles: { key: Exclude<StatusFilter, "all">; label: string; count: number; tone: string }[] = [
    { key: "low", label: ui("Bike", "Low"), count: summary.low, tone: "bg-amber-500" },
    { key: "out", label: ui("Byashize", "Out"), count: summary.out, tone: "bg-red-500" },
    { key: "slow", label: ui("Bitagurwa", "Slow"), count: summary.slow, tone: "bg-slate-400" },
  ];

  const sellNum = parsePrice(draft.sellingPrice);
  const costNum = parsePrice(draft.costPrice);
  const showMargin = sellNum != null && costNum != null && !(isCashierMode && sheet !== "new");
  const unitMargin = showMargin ? sellNum! - costNum! : 0;
  const originalQty = editingItem?.quantity ?? null;
  const draftQty = parseWholeQuantity(draft.quantity);

  return (
    <div className="sella-page">
      {ownerPinDialog}
      <PageHeader
        title={labels.inventoryTitle}
        subtitle={ui(`Ubwoko ${summary.products.toLocaleString("en-US")}`, `${summary.products.toLocaleString("en-US")} products`)}
        hideBack
        right={
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => void toggleCashierMode()}
              className={cn(
                "h-11 min-w-11 px-2.5 rounded-xl text-xs flex items-center justify-center gap-1.5 transition-all",
                isCashierMode
                  ? "bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-300/50"
                  : "sella-btn-glass"
              )}
              title={isCashierMode ? ui("Gukuraho Cashier Mode", "Turn off Cashier Mode") : ui("Gushyiraho Cashier Mode (Hisha margin)", "Turn on Cashier Mode (hides margins)")}
              aria-label={isCashierMode ? ui("Gukuraho Cashier Mode", "Turn off Cashier Mode") : ui("Gushyiraho Cashier Mode", "Turn on Cashier Mode")}
              aria-pressed={isCashierMode}
            >
              <ShieldCheck size={16} aria-hidden="true" />
              <span className="hidden sm:inline">{isCashierMode ? "Cashier" : "Owner"}</span>
            </button>
            <button
              type="button"
              onClick={openNew}
              className="sella-btn-glass-solid h-11 min-w-11 px-3 rounded-xl text-xs"
              aria-label={ui("Ongeraho igicuruzwa", "Add item")}
            >
              <Plus size={16} strokeWidth={2.5} aria-hidden="true" />
              <span className="hidden min-[372px]:inline">{ui("Ongeraho", "Add")}</span>
            </button>
          </div>
        }
      />

      <div className="sella-page-body space-y-3">
        {!canWrite && <WriteGate actionLabel={ui("Guhindura ububiko", "Edit stock")} />}

        {/* Summary: what the stock is worth, and what needs attention. */}
        {(items.length > 0 || !isLoading) && (
          <section className="sella-list-card p-4" aria-label={ui("Incamake y'ububiko", "Stock summary")}>
            <p className="sella-overline">{ui("Agaciro k'ububiko", "Stock value")}</p>
            <p className="mt-1 break-words text-[clamp(1.375rem,7.2vw,1.75rem)] font-semibold leading-tight tracking-tight tabular-nums text-foreground">
              {formatCurrency(summary.sellValue)}
            </p>
            {isCashierMode ? (
              <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                {ui(`Ibintu ${fmtQty(summary.units)} mu bubiko`, `${fmtQty(summary.units)} units in stock`)}
              </p>
            ) : (
              <dl className="mt-2 grid grid-cols-2 gap-3 text-xs">
                <div className="min-w-0">
                  <dt className="text-muted-foreground">{ui("Kurangura", "Cost")}</dt>
                  <dd className="truncate font-semibold tabular-nums text-foreground">{formatCurrency(summary.costValue)}</dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-muted-foreground">
                    {ui("Inyungu", "Profit")} · {summary.margin.toFixed(1)}%
                  </dt>
                  <dd
                    className={cn(
                      "truncate font-semibold tabular-nums",
                      summary.profit < 0 ? "text-red-700 dark:text-red-400" : "text-emerald-700 dark:text-emerald-400"
                    )}
                  >
                    {formatCurrency(summary.profit)}
                  </dd>
                </div>
              </dl>
            )}
            <div className="mt-3 grid grid-cols-3 gap-2">
              {statusTiles.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setStatus(status === t.key ? "all" : t.key)}
                  aria-pressed={status === t.key}
                  className={cn(
                    "min-h-14 rounded-xl border px-3 py-2 text-left transition-colors",
                    status === t.key
                      ? "border-primary bg-primary/10"
                      : "border-border/80 bg-muted/40 hover:bg-muted"
                  )}
                >
                  <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <span className={cn("h-2 w-2 rounded-full", t.tone)} aria-hidden="true" />
                    {t.label}
                  </span>
                  <span className="mt-0.5 block text-lg font-semibold leading-tight tabular-nums text-foreground">
                    {t.count.toLocaleString("en-US")}
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Search, filter, sort */}
        {items.length > 0 && (
          <section className="space-y-2" aria-label={ui("Shakisha no gutoranya", "Search and filter")}>
            <div className="relative">
              <Search
                size={17}
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 z-10 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                type="search"
                placeholder={ui("Shakisha izina, SKU, barikode", "Search name, SKU, barcode")}
                aria-label={ui("Shakisha mu bubiko", "Search stock")}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                enterKeyHint="search"
                className="pl-10 pr-11"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-0.5 top-1/2 z-10 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground"
                  aria-label={ui("Siba ibyo washakishije", "Clear search")}
                >
                  <X size={16} />
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select
                className={selectClass}
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                aria-label={ui("Icyiciro", "Category")}
              >
                <option value="all">{ui("Ibyiciro byose", "All categories")}</option>
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <select
                className={selectClass}
                value={sort}
                onChange={(e) => setSort(e.target.value as InventorySort)}
                aria-label={ui("Gutondeka", "Sort")}
              >
                <option value="recent">{ui("Bishya mbere", "Newest first")}</option>
                <option value="name">{ui("Izina (A–Z)", "Name (A–Z)")}</option>
                <option value="stock">{ui("Bike mbere", "Lowest stock first")}</option>
                <option value="value">{ui("Agaciro kanini mbere", "Highest value first")}</option>
              </select>
            </div>
            <div className="flex min-h-6 items-center justify-between gap-2 px-1">
              <p className="sella-overline" aria-live="polite">
                {filtersActive
                  ? ui(
                      `${filteredItems.length.toLocaleString("en-US")} kuri ${items.length.toLocaleString("en-US")}`,
                      `${filteredItems.length.toLocaleString("en-US")} of ${items.length.toLocaleString("en-US")}`
                    )
                  : ui(`Ibicuruzwa ${items.length.toLocaleString("en-US")}`, `${items.length.toLocaleString("en-US")} products`)}
              </p>
              {filtersActive && (
                <button
                  type="button"
                  className="min-h-9 px-1 text-xs font-semibold text-primary"
                  onClick={() => {
                    setSearchQuery("");
                    setStatus("all");
                    setCategory("all");
                  }}
                >
                  {ui("Kuraho filters", "Clear filters")}
                </button>
              )}
            </div>
          </section>
        )}

        {/* Product list */}
        <section aria-label={ui("Ibicuruzwa", "Products")}>
          {isLoading && items.length === 0 ? (
            <ListPageSkeleton rows={6} />
          ) : filteredItems.length === 0 ? (
            <EmptyState
              icon={PackageOpen}
              title={filtersActive ? ui("Nta kintu kibonetse", "No items found") : ui("Ububiko burimo ubusa", "Your stock is empty")}
              description={
                filtersActive
                  ? ui("Hindura filter cyangwa ibyo washakishije.", "Change the filter or search.")
                  : ui("Ongeraho ibicuruzwa cyangwa kuzana CSV/Excel.", "Add items or import a CSV/Excel file.")
              }
              actionLabel={filtersActive ? undefined : ui("Ongeraho ikintu", "Add an item")}
              onAction={filtersActive ? undefined : openNew}
            />
          ) : (
            <>
              <ul className="sella-list-card divide-y divide-border/70">
                {filteredItems.slice(0, visibleLimit).map((item) => {
                  const pastel = pastelForName(item.item_name);
                  const s = stockStatus(item);
                  const unit = unitShort(item.unit);
                  return (
                    <li key={item.id} className="sella-inv-row">
                      <button
                        type="button"
                        onClick={() => openItem(item)}
                        className="flex min-h-16 w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-muted/50 active:bg-muted"
                        aria-label={`${item.item_name}, ${statusLabel(s)}, ${fmtQty(item.quantity)} ${unit}`}
                      >
                        <span
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-sm font-semibold"
                          style={{ background: pastel.bg, color: pastel.fg }}
                          aria-hidden="true"
                        >
                          {item.item_name.trim().slice(0, 1).toUpperCase() || "?"}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[15px] font-medium leading-snug text-foreground">
                            {item.item_name}
                          </span>
                          <span className="block truncate text-xs text-muted-foreground tabular-nums">
                            {[formatCurrency(item.selling_price), item.category?.trim(), item.variant_label]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                        </span>
                        <span className="shrink-0 text-right">
                          <span className={cn("block text-base font-semibold leading-tight tabular-nums", STATUS_STYLE[s].text)}>
                            {fmtQty(item.quantity)}
                            {unit && <span className="ml-0.5 text-xs font-medium text-muted-foreground">{unit}</span>}
                          </span>
                          {s !== "ok" && (
                            <span className={cn("mt-0.5 flex items-center justify-end gap-1 text-[11px] font-medium", STATUS_STYLE[s].text)}>
                              <span className={cn("h-1.5 w-1.5 rounded-full", STATUS_STYLE[s].dot)} aria-hidden="true" />
                              {statusLabel(s)}
                            </span>
                          )}
                        </span>
                        <ChevronRight size={16} className="shrink-0 text-muted-foreground/60" aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ul>
              {hasMore && (
                <div ref={sentinelRef} className="flex justify-center pt-3">
                  <button
                    type="button"
                    onClick={() => setVisibleLimit((n) => n + PAGE)}
                    className="min-h-11 rounded-xl border border-border bg-card px-5 text-xs font-semibold text-foreground hover:bg-muted/50"
                  >
                    {ui(
                      `Erekana ibindi (${(filteredItems.length - visibleLimit).toLocaleString("en-US")} bisigaye)`,
                      `Show more (${(filteredItems.length - visibleLimit).toLocaleString("en-US")} remaining)`
                    )}
                  </button>
                </div>
              )}
            </>
          )}
        </section>

        {canWrite && items.length > 0 && (
          <button
            type="button"
            onClick={() => navigate("/import-inventory")}
            className="sella-list-card flex w-full items-center gap-3 border-dashed px-4 py-3.5 text-left"
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Upload size={18} aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-foreground">{ui("Kuzana CSV / Excel", "Import CSV / Excel")}</span>
              <span className="block text-xs text-muted-foreground">{ui("Ibicuruzwa byinshi icyarimwe", "Many products at once")}</span>
            </span>
          </button>
        )}
      </div>

      {/* Product sheet: add a new product, or view / adjust / edit one. */}
      {sheet && (sheet === "new" || editingItem) && (
        <div
          className="fixed inset-0 z-[80] sella-overlay flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeSheet();
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="inv-sheet-title"
            className="sella-sheet-glass w-full sm:max-w-md max-h-[92dvh] rounded-t-3xl sm:rounded-3xl"
            onKeyDown={(e) => {
              if (e.key === "Escape") closeSheet();
            }}
          >
            <div className="sella-sheet-top flex items-start justify-between gap-3 border-b border-border/70 px-4 pb-3">
              <div className="min-w-0">
                <h2 id="inv-sheet-title" className="sella-section-title truncate">
                  {sheet === "new" ? ui("Igicuruzwa gishya", "New product") : editingItem!.item_name}
                </h2>
                <p className="text-xs text-muted-foreground">
                  {sheet === "new"
                    ? ui("Izina, umubare n'igiciro birakenewe", "Name, quantity and price are required")
                    : ui(`Ubu hari ${fmtQty(editingItem!.quantity)} · ${statusLabel(stockStatus(editingItem!))}`, `${fmtQty(editingItem!.quantity)} in stock · ${statusLabel(stockStatus(editingItem!))}`)}
                </p>
              </div>
              <button type="button" onClick={closeSheet} className="sella-modal-close sella-btn-glass" aria-label={ui("Funga", "Close")}>
                <X size={16} />
              </button>
            </div>

            <form
              id="inv-sheet-form"
              className="flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-4"
              onSubmit={(e) => {
                e.preventDefault();
                void handleSave();
              }}
              noValidate
            >
              <div>
                <label htmlFor="inv-name" className={labelClass}>
                  {ui("Izina", "Name")}
                  <span className="ml-0.5 text-destructive" aria-hidden="true">*</span>
                </label>
                <Input
                  id="inv-name"
                  placeholder={ui("Urugero: Umuceri 10 kg", "e.g. Rice 10 kg")}
                  value={draft.name}
                  onChange={(e) => setField("name", e.target.value)}
                  aria-invalid={errors.name || undefined}
                  autoFocus={sheet === "new"}
                  autoCapitalize="sentences"
                  enterKeyHint="next"
                />
              </div>

              {/* Stock: a stepper for quick counts plus direct typing. */}
              <div>
                <label htmlFor="inv-qty" className={labelClass}>
                  {sheet === "new" ? ui("Umubare uhari", "Quantity in stock") : ui("Umubare uhari ubu", "Quantity in stock now")}
                  <span className="ml-0.5 text-destructive" aria-hidden="true">*</span>
                </label>
                <div className="flex items-stretch gap-2">
                  <button
                    type="button"
                    onClick={() => stepQuantity(-1)}
                    className="flex h-11 w-12 shrink-0 items-center justify-center rounded-xl border border-input bg-background text-foreground active:bg-muted"
                    aria-label={ui("Gabanya umwe", "Decrease by one")}
                  >
                    <Minus size={18} />
                  </button>
                  <Input
                    id="inv-qty"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    className="text-center text-lg font-semibold tabular-nums"
                    value={draft.quantity}
                    onChange={(e) => setField("quantity", e.target.value)}
                    aria-invalid={errors.quantity || undefined}
                    aria-describedby="inv-qty-help"
                    enterKeyHint="next"
                  />
                  <button
                    type="button"
                    onClick={() => stepQuantity(1)}
                    className="flex h-11 w-12 shrink-0 items-center justify-center rounded-xl border border-input bg-background text-foreground active:bg-muted"
                    aria-label={ui("Ongeraho umwe", "Increase by one")}
                  >
                    <Plus size={18} />
                  </button>
                </div>
                <p id="inv-qty-help" className={cn("mt-1 text-xs", errors.quantity ? "text-destructive" : "text-muted-foreground")}>
                  {errors.quantity
                    ? ui("Andika umubare wuzuye (0, 1, 2…)", "Enter a whole number (0, 1, 2…)")
                    : originalQty != null && draftQty != null && draftQty !== originalQty
                      ? ui(
                          `Byari ${fmtQty(originalQty)} → ${draftQty > originalQty ? "+" : ""}${draftQty - originalQty}`,
                          `Was ${fmtQty(originalQty)} → ${draftQty > originalQty ? "+" : ""}${draftQty - originalQty}`
                        )
                      : ui("Imibare yuzuye gusa", "Whole numbers only")}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="inv-unit" className={labelClass}>
                    {ui("Igipimo", "Unit")}
                  </label>
                  <select id="inv-unit" className={selectClass} value={draft.unit} onChange={(e) => setField("unit", e.target.value)}>
                    {INVENTORY_UNITS.map((u) => (
                      <option key={u.value} value={u.value}>
                        {ui(u.labelRw, u.labelEn)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="inv-min" className={labelClass}>
                    {ui("Menyesha iyo bisigaye", "Alert at or below")}
                  </label>
                  <Input
                    id="inv-min"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    placeholder={String(DEFAULT_MIN_STOCK)}
                    value={draft.minQuantity}
                    onChange={(e) => setField("minQuantity", e.target.value)}
                    aria-invalid={errors.minQuantity || undefined}
                    enterKeyHint="next"
                  />
                </div>
              </div>

              <div className={cn("grid gap-3", isCashierMode && sheet !== "new" ? "grid-cols-1" : "grid-cols-2")}>
                <div>
                  <label htmlFor="inv-sell" className={labelClass}>
                    {ui("Igiciro cyo kugurisha", "Selling price")}
                    <span className="ml-0.5 text-destructive" aria-hidden="true">*</span>
                  </label>
                  <Input
                    id="inv-sell"
                    inputMode="decimal"
                    placeholder="FRW"
                    value={draft.sellingPrice}
                    onChange={(e) => setField("sellingPrice", e.target.value)}
                    aria-invalid={errors.sellingPrice || undefined}
                    enterKeyHint="next"
                  />
                </div>
                {!(isCashierMode && sheet !== "new") && (
                  <div>
                    <label htmlFor="inv-cost" className={labelClass}>
                      {ui("Igiciro cyo kurangura", "Cost price")}
                      <span className="ml-0.5 text-destructive" aria-hidden="true">*</span>
                    </label>
                    <Input
                      id="inv-cost"
                      inputMode="decimal"
                      placeholder="FRW"
                      value={draft.costPrice}
                      onChange={(e) => setField("costPrice", e.target.value)}
                      aria-invalid={errors.costPrice || undefined}
                      enterKeyHint="next"
                    />
                  </div>
                )}
              </div>

              {showMargin && (
                <div
                  className={cn(
                    "flex items-center justify-between rounded-xl border px-3 py-2.5 text-sm",
                    unitMargin < 0
                      ? "border-red-300/60 bg-red-500/10 text-red-700 dark:border-red-400/40 dark:text-red-300"
                      : "border-emerald-200/60 bg-emerald-500/10 text-emerald-800 dark:border-emerald-400/30 dark:text-emerald-300"
                  )}
                  role={unitMargin < 0 ? "alert" : undefined}
                >
                  <span className="flex items-center gap-1.5">
                    <TrendingUp size={14} className={unitMargin < 0 ? "rotate-180" : undefined} aria-hidden="true" />
                    {unitMargin < 0 ? ui("Igihombo kuri kimwe", "Loss per item") : ui("Inyungu kuri kimwe", "Profit per item")}
                  </span>
                  <span className="font-semibold tabular-nums">{formatCurrency(unitMargin)}</span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="inv-category" className={labelClass}>
                    {ui("Icyiciro", "Category")}
                  </label>
                  <Input
                    id="inv-category"
                    list="inv-category-options"
                    placeholder={ui("Irangi, ibiribwa…", "Paint, grocery…")}
                    value={draft.category}
                    onChange={(e) => setField("category", e.target.value)}
                    enterKeyHint="next"
                  />
                  <datalist id="inv-category-options">
                    {categories.map((c) => (
                      <option key={c} value={c} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label htmlFor="inv-barcode" className={labelClass}>
                    {ui("Barikode", "Barcode")}
                  </label>
                  <Input
                    id="inv-barcode"
                    placeholder={ui("Sikana cyangwa wandike", "Scan or type")}
                    value={draft.barcode}
                    onChange={(e) => setField("barcode", e.target.value)}
                    enterKeyHint={sheet === "new" ? "next" : "done"}
                  />
                </div>
              </div>

              {sheet === "new" && (
                <details className="group rounded-xl border border-border/70 px-3 py-2">
                  <summary className="flex min-h-9 cursor-pointer list-none items-center justify-between text-sm font-medium text-foreground">
                    {ui("Ibindi (si ngombwa)", "More details (optional)")}
                    <ChevronRight size={16} className="text-muted-foreground transition-transform group-open:rotate-90" aria-hidden="true" />
                  </summary>
                  <div className="mt-2 grid grid-cols-2 gap-3 pb-1">
                    <div>
                      <label htmlFor="inv-sku" className={labelClass}>SKU</label>
                      <Input id="inv-sku" placeholder="CEM-50" value={draft.sku} onChange={(e) => setField("sku", e.target.value)} />
                    </div>
                    <div>
                      <label htmlFor="inv-variant" className={labelClass}>
                        {ui("Ingano / ibara", "Size / colour")}
                      </label>
                      <Input
                        id="inv-variant"
                        placeholder={ui("10 kg, XL", "50 kg, XL")}
                        value={draft.variant}
                        onChange={(e) => setField("variant", e.target.value)}
                      />
                    </div>
                    <div className="col-span-2">
                      <label htmlFor="inv-minorder" className={labelClass}>
                        {ui("Umubare muto wo kuranguza", "Minimum wholesale order")}
                      </label>
                      <Input
                        id="inv-minorder"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        value={draft.minOrder}
                        onChange={(e) => setField("minOrder", e.target.value)}
                        aria-invalid={errors.minOrder || undefined}
                      />
                    </div>
                  </div>
                </details>
              )}
            </form>

            <div className="flex gap-2 border-t border-border/70 p-4 pb-[max(1rem,var(--sella-safe-bottom))]">
              {editingItem && !isCashierMode && canWrite && (
                <button
                  type="button"
                  onClick={() => void handleDelete(editingItem)}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-red-500/10 text-red-600 active:scale-95 dark:text-red-400"
                  aria-label={ui(`Siba ${editingItem.item_name}`, `Delete ${editingItem.item_name}`)}
                >
                  <Trash2 size={17} />
                </button>
              )}
              <button type="button" onClick={closeSheet} className="sella-btn-glass h-11 flex-1 rounded-xl text-sm">
                {ui("Bireke", "Cancel")}
              </button>
              <button
                type="submit"
                form="inv-sheet-form"
                disabled={saving || !canWrite}
                className="sella-btn-glass-solid h-11 flex-[1.4] rounded-xl text-sm disabled:opacity-50"
              >
                {saving ? "…" : sheet === "new" ? ui("Ongeraho", "Add") : ui("Bika", "Save")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default InventoryPage;
