import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { confirmAction } from "@/components/ui/confirm-dialog";
import { useNavigate, useSearchParams } from "react-router-dom";
import { labels, formatCurrency } from "@/lib/kinyarwanda";
import {
  addInventoryItem,
  adjustStock,
  deleteInventoryItem,
  listInventory,
  listInventoryMovements,
  listItemIdsSoldSince,
  updateInventoryItem,
} from "@/db/api";
import { ScanSheet, type ScanFeedback } from "@/components/scan/ScanSheet";
import type { AdjustFn } from "@/components/inventory/StockActions";
import { barcodeKey, findByBarcode } from "@/lib/barcode";
import { guessFormat, normalizeScan, type ScanResult } from "@/lib/pos/scanCodes";
import { useBarcodeScanner } from "@/hooks/useBarcodeScanner";
import type { InventoryItem as DbInventoryItem, InventoryUpdatePatch, InventoryWriteInput } from "@/db/types";
import { useAuth } from "@/contexts/AuthContext";
import { WriteGate } from "@/components/WriteGate";
import { notify } from "@/lib/notify";
import { ui } from "@/lib/uiLang";
import { useAppLanguage } from "@/i18n/useAppLanguage";
import {
  Plus,
  Search,
  X,
  PackageOpen,
  Upload,
  ShieldCheck,
  ChevronRight,
  ChevronDown,
  ArrowDownUp,
  Boxes,
  Wallet,
  TrendingDown,
  PackageX,
  Snail,
  ScanLine,
  ArrowDownToLine,
} from "lucide-react";
import { useCashierMode } from "@/hooks/useCashierMode";
import { useOwnerPin } from "@/hooks/useOwnerPin";
import { PageHeader } from "@/components/PageHeader";
import { EmptyState } from "@/components/EmptyState";
import { ListPageSkeleton } from "@/components/ListPageSkeleton";
import { Input } from "@/components/ui/input";
import { StatCard, StatGrid } from "@/components/ui/stat-card";
import { ProductModal, stockStatusLabel } from "@/components/inventory/ProductModal";
import { AddProductWizard } from "@/components/inventory/AddProductWizard";
import { pastelForName } from "@/lib/uiTheme";
import { slowMoverCutoffIso } from "@/lib/slowMovers";
import {
  buildSearchIndex,
  filterInventory,
  inventoryCategories,
  stockStatus,
  summarizeInventory,
  type InventorySort,
  type StatusFilter,
} from "@/lib/inventoryView";
import { cn } from "@/lib/utils";

type InventoryItem = DbInventoryItem;

const PAGE = 80;
const fmtQty = (n: number) => Math.max(0, n).toLocaleString("en-US");
const unitShort = (u?: string | null) => (u && u !== "pcs" ? u : "");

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
  // ?status=low|out opens the list already filtered (from the business summary).
  const [status, setStatus] = useState<StatusFilter>(() => {
    const wanted = new URLSearchParams(window.location.search).get("status");
    return wanted === "low" || wanted === "out" || wanted === "slow" ? wanted : "all";
  });
  const [category, setCategory] = useState("all");
  const [sort, setSort] = useState<InventorySort>("recent");
  const [visibleLimit, setVisibleLimit] = useState(PAGE);

  // The product modal: "new", an item id, or null when closed.
  const [sheet, setSheet] = useState<string | null>(null);
  // A new product started from a scan: its barcode, filled in.
  const [prefill, setPrefill] = useState<{ barcode: string; barcodeFormat: string | null } | null>(null);
  const [scanOpen, setScanOpen] = useState(false);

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
    setPrefill(null);
    setSheet("new");
  };
  // /inventory?add=1 (dashboard "Add product") opens the new-product form once.
  const [params, setParams] = useSearchParams();
  useEffect(() => {
    if (params.get("add") === "1") {
      if (canWrite) setSheet("new");
      params.delete("add");
      setParams(params, { replace: true });
    }
  }, [params, setParams, canWrite]);
  const openItem = (item: InventoryItem) => setSheet(item.id);
  const closeSheet = useCallback(() => {
    setSheet(null);
    setPrefill(null);
  }, []);

  // ── barcode: one product per code; a scan opens it, or starts a new one with the code filled in ──
  const findBarcodeOwner = useCallback(
    (code: string, exceptId?: string) => {
      const key = barcodeKey(code);
      if (!key) return undefined;
      return items.find((i) => i.id !== exceptId && barcodeKey(i.barcode) === key);
    },
    [items]
  );

  const handleScan = useCallback(
    (result: ScanResult): ScanFeedback => {
      const hit = findByBarcode(items, result.code);
      setScanOpen(false);
      if (hit) {
        setPrefill(null);
        setSheet(hit.id);
        notify.info(ui("Iki gicuruzwa gisanzwe mu bubiko", "This product is already in your stock"), {
          id: "scan-found",
          description: ui(`${hit.item_name} · hasigaye ${fmtQty(hit.quantity)}`, `${hit.item_name} · ${fmtQty(hit.quantity)} in stock`),
          duration: 2600,
        });
        return { tone: "hit", label: hit.item_name };
      }
      if (!canWrite) {
        notify.warning(ui("Nta gicuruzwa gifite iyi barikode", "No product has this barcode"), {
          description: result.code,
        });
        return { tone: "miss", label: result.code };
      }
      setPrefill({ barcode: result.code, barcodeFormat: result.format });
      setSheet("new");
      return { tone: "suggest", label: ui("Igicuruzwa gishya", "New product") };
    },
    [items, canWrite]
  );

  // USB / Bluetooth scanner on the stock list itself, without opening the camera.
  useBarcodeScanner({
    enabled: !sheet && !scanOpen && !isLoading,
    onScan: (raw) => {
      const code = normalizeScan(raw);
      if (code) handleScan({ code, format: guessFormat(code) });
    },
  });

  const handleAdjust: AdjustFn = async (item, input) => {
    const res = await adjustStock({ ...input, item_id: item.id, client_ref: `stk-${crypto.randomUUID()}` });
    setItems((prev) =>
      prev.map((i) =>
        i.id === item.id
          ? {
              ...i,
              quantity: res.quantity,
              ...(input.reason === "receive" && input.unit_cost != null ? { cost_price: input.unit_cost } : {}),
              updated_at: new Date().toISOString(),
            }
          : i
      )
    );
    return res;
  };
  const loadHistory = useCallback((itemId: string) => listInventoryMovements(itemId, 20), []);
  const toggleStatus = (next: StatusFilter) => setStatus((cur) => (cur === next ? "all" : next));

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

  const handleCreate = async (input: InventoryWriteInput) => {
    const data = await addInventoryItem(input);
    setItems((prev) => [data, ...prev]);
  };

  // Optimistic: the list and the open modal show the change at once; rolled back on failure.
  const handleUpdate = async (id: string, patch: InventoryUpdatePatch) => {
    let previous: InventoryItem | undefined;
    setItems((prev) =>
      prev.map((i) => {
        if (i.id !== id) return i;
        previous = i;
        return { ...i, ...patch, updated_at: new Date().toISOString() };
      })
    );
    try {
      await updateInventoryItem(id, patch);
    } catch (err) {
      if (previous) {
        const restore = previous;
        setItems((prev) => prev.map((i) => (i.id === id ? restore : i)));
      }
      throw err;
    }
  };

  const handleDelete = async (item: InventoryItem) => {
    if (!canWrite) {
      notify.error(ui("Subscription yarangiye", "Subscription expired"));
      return;
    }
    const ok = await confirmAction({
      tone: "danger",
      title: ui(`Gusiba "${item.item_name}"?`, `Delete "${item.item_name}"?`),
      description: ui(
        "Kizavanwa mu bubiko burundu. Igurisha ryakozwe mbere ntirihinduka.",
        "It will be removed from your stock for good. Past sales stay unchanged."
      ),
      confirmLabel: ui("Siba", "Delete"),
    });
    if (!ok) return;
    setItems((prev) => prev.filter((i) => i.id !== item.id));
    setSheet(null);
    try {
      await deleteInventoryItem(item.id);
      notify.success(ui("Byasibwe", "Deleted"));
    } catch (err) {
      setItems((prev) => (prev.some((i) => i.id === item.id) ? prev : [item, ...prev]));
      notify.fromError(err, ui("Habaye ikosa mu gusiba", "Could not delete"));
    }
  };

  const statusFilterLabel: Record<Exclude<StatusFilter, "all">, string> = {
    low: ui("Bike", "Low stock"),
    out: ui("Byashize", "Out of stock"),
    slow: ui("Bitagurwa", "Slow sellers"),
  };

  return (
    <div className="sella-page sella-inv-page">
      {ownerPinDialog}
      <PageHeader
        title={labels.inventoryTitle}
        hideBack
        right={
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => void toggleCashierMode()}
              className={cn(
                "flex h-11 w-11 items-center justify-center rounded-full transition-colors",
                isCashierMode
                  ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                  : "text-muted-foreground hover:bg-muted"
              )}
              title={isCashierMode ? ui("Gukuraho Cashier Mode", "Turn off Cashier Mode") : ui("Gushyiraho Cashier Mode (Hisha margin)", "Turn on Cashier Mode (hides margins)")}
              aria-label={isCashierMode ? ui("Gukuraho Cashier Mode", "Turn off Cashier Mode") : ui("Gushyiraho Cashier Mode", "Turn on Cashier Mode")}
              aria-pressed={isCashierMode}
            >
              <ShieldCheck size={19} strokeWidth={1.8} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setScanOpen(true)}
              className="flex h-11 w-11 items-center justify-center rounded-full text-primary hover:bg-primary/10"
              title={ui("Sikana barikode", "Scan a barcode")}
              aria-label={ui("Sikana barikode", "Scan a barcode")}
            >
              <ScanLine size={20} strokeWidth={2} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={openNew}
              className="relative flex h-9 items-center gap-1 rounded-full bg-primary pl-2.5 pr-3.5 text-[13px] font-semibold text-primary-foreground transition-opacity active:opacity-80 after:absolute after:-inset-1 after:content-['']"
              aria-label={ui("Ongeraho igicuruzwa", "Add item")}
            >
              <Plus size={16} strokeWidth={2.4} aria-hidden="true" />
              {ui("Ongeraho", "Add")}
            </button>
          </div>
        }
      />

      <div className="sella-page-body sella-inv-body">
        {!canWrite && <WriteGate actionLabel={ui("Guhindura ububiko", "Edit stock")} />}

        {/* Real totals only: what is in stock and what it is worth, then the three stock alerts (tap to filter). */}
        {(items.length > 0 || !isLoading) && (
          <div className="space-y-2.5">
            <StatGrid wideSecond label={ui("Incamake y'ububiko", "Stock summary")}>
              <StatCard
                icon={Boxes}
                label={ui("Ibicuruzwa", "Products")}
                value={summary.products.toLocaleString("en-US")}
                sub={ui(`${fmtQty(summary.units)} mu bubiko`, `${fmtQty(summary.units)} units in stock`)}
              />
              <StatCard
                icon={Wallet}
                tone="green"
                label={ui("Agaciro k'ububiko", "Stock value")}
                value={Math.round(summary.sellValue).toLocaleString("en-US")}
                unit="FRW"
                title={formatCurrency(summary.sellValue)}
                sub={
                  isCashierMode ? (
                    ui("Ku giciro cyo kugurisha", "At selling price")
                  ) : (
                    <span title={ui(`Kurangura ${formatCurrency(summary.costValue)}`, `Cost ${formatCurrency(summary.costValue)}`)}>
                      {ui("Inyungu", "Profit")}{" "}
                      <span className={summary.profit < 0 ? "text-red-600 dark:text-red-400" : "text-emerald-700 dark:text-emerald-400"}>
                        {Math.round(summary.profit).toLocaleString("en-US")}
                      </span>{" "}
                      · {summary.margin.toFixed(1)}%
                    </span>
                  )
                }
              />
            </StatGrid>
            {items.length > 0 && (
              <StatGrid columns={3} label={ui("Uko ububiko buhagaze", "Stock alerts")}>
                <StatCard
                  icon={TrendingDown}
                  tone="amber"
                  label={ui("Bike", "Low")}
                  value={summary.low.toLocaleString("en-US")}
                  onClick={() => toggleStatus("low")}
                  pressed={status === "low"}
                  aria-label={ui(`Bike: ${summary.low}. Kanda urebe ibi gusa`, `Low stock: ${summary.low}. Show only these`)}
                />
                <StatCard
                  icon={PackageX}
                  tone="red"
                  alert={summary.out > 0}
                  label={ui("Byashize", "Out")}
                  value={summary.out.toLocaleString("en-US")}
                  onClick={() => toggleStatus("out")}
                  pressed={status === "out"}
                  aria-label={ui(`Byashize: ${summary.out}. Kanda urebe ibi gusa`, `Out of stock: ${summary.out}. Show only these`)}
                />
                <StatCard
                  icon={Snail}
                  tone="slate"
                  label={ui("Bitagurwa", "Slow")}
                  value={summary.slow.toLocaleString("en-US")}
                  onClick={() => toggleStatus("slow")}
                  pressed={status === "slow"}
                  aria-label={ui(
                    `Bitagurwa: ${summary.slow}. Kanda urebe ibi gusa`,
                    `Slow sellers (no sale in 30 days): ${summary.slow}. Show only these`
                  )}
                />
              </StatGrid>
            )}
          </div>
        )}

        {canWrite && (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setScanOpen(true)}
              className="flex min-h-[52px] items-center gap-2.5 rounded-2xl border border-border bg-card px-3 text-left shadow-sm active:scale-[0.99]"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary" aria-hidden="true">
                <ScanLine size={18} />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-[14px] font-semibold">{ui("Sikana", "Scan barcode")}</span>
                <span className="block truncate text-[12px] text-muted-foreground">{ui("Shaka cyangwa wongere", "Find or add")}</span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => navigate("/inventory/receive")}
              className="flex min-h-[52px] items-center gap-2.5 rounded-2xl border border-border bg-card px-3 text-left shadow-sm active:scale-[0.99]"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" aria-hidden="true">
                <ArrowDownToLine size={18} />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-[14px] font-semibold">{ui("Kwakira", "Receive stock")}</span>
                <span className="block truncate text-[12px] text-muted-foreground">{ui("Ibicuruzwa bishya", "New delivery")}</span>
              </span>
            </button>
          </div>
        )}

        {items.length > 0 && (
          <section aria-label={ui("Shakisha", "Search")}>
            <div className="relative">
              <Search
                size={16}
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
                className="sella-inv-search pl-9 pr-10"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-0.5 top-1/2 z-10 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground"
                  aria-label={ui("Siba ibyo washakishije", "Clear search")}
                >
                  <X size={15} />
                </button>
              )}
            </div>
          </section>
        )}

        <section className="sella-inv-list-section" aria-label={ui("Ibicuruzwa", "Products")}>
          {items.length > 0 && (
            <div className="flex items-center justify-between gap-2">
              {/* Category reads as a heading; tapping it opens the native picker. */}
              <div className="flex min-w-0 items-center gap-2">
                <label className="relative flex min-h-11 min-w-0 items-center gap-1 text-[13px] font-medium text-muted-foreground">
                  <span className="truncate">{category === "all" ? ui("Ibyiciro byose", "All categories") : category}</span>
                  <ChevronDown size={14} className="shrink-0" aria-hidden="true" />
                  <select
                    className="absolute inset-0 cursor-pointer opacity-0"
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
                </label>
                {status !== "all" && (
                  <button
                    type="button"
                    onClick={() => setStatus("all")}
                    className="sella-inv-pill is-active shrink-0 !h-7 !px-2.5 !text-xs"
                    aria-label={ui(`Kuraho filter: ${statusFilterLabel[status]}`, `Clear filter: ${statusFilterLabel[status]}`)}
                  >
                    {statusFilterLabel[status]}
                    <X size={12} strokeWidth={2.4} aria-hidden="true" />
                  </button>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <span className="text-xs tabular-nums text-muted-foreground" aria-live="polite">
                  {filtersActive
                    ? `${filteredItems.length.toLocaleString("en-US")} / ${items.length.toLocaleString("en-US")}`
                    : ""}
                </span>
                <label
                  className="relative flex h-11 w-11 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"
                  title={ui("Gutondeka", "Sort")}
                >
                  <ArrowDownUp size={17} strokeWidth={1.8} aria-hidden="true" className={sort !== "recent" ? "text-primary" : undefined} />
                  <select
                    className="absolute inset-0 cursor-pointer opacity-0"
                    value={sort}
                    onChange={(e) => setSort(e.target.value as InventorySort)}
                    aria-label={ui("Gutondeka", "Sort")}
                  >
                    <option value="recent">{ui("Bishya mbere", "Newest first")}</option>
                    <option value="name">{ui("Izina (A–Z)", "Name (A–Z)")}</option>
                    <option value="stock">{ui("Bike mbere", "Lowest stock first")}</option>
                    <option value="value">{ui("Agaciro kanini mbere", "Highest value first")}</option>
                  </select>
                </label>
              </div>
            </div>
          )}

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
              actionLabel={filtersActive ? ui("Kuraho filters", "Clear filters") : ui("Ongeraho ikintu", "Add an item")}
              onAction={
                filtersActive
                  ? () => {
                      setSearchQuery("");
                      setStatus("all");
                      setCategory("all");
                    }
                  : openNew
              }
            />
          ) : (
            <>
              <ul className="sella-inv-list">
                {filteredItems.slice(0, visibleLimit).map((item) => {
                  const pastel = pastelForName(item.item_name);
                  const s = stockStatus(item);
                  const unit = unitShort(item.unit);
                  return (
                    <li key={item.id} className="sella-inv-row">
                      <button
                        type="button"
                        onClick={() => openItem(item)}
                        className="sella-inv-row-btn"
                        aria-label={`${item.item_name}, ${stockStatusLabel(s)}, ${fmtQty(item.quantity)} ${unit}`}
                      >
                        <span
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[13px] font-semibold"
                          style={{ background: pastel.bg, color: pastel.fg }}
                          aria-hidden="true"
                        >
                          {item.item_name.trim().slice(0, 1).toUpperCase() || "?"}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex min-w-0 items-center gap-1.5">
                            <span className="truncate text-[15px] font-medium leading-5 text-foreground">{item.item_name}</span>
                            {s !== "ok" && <span className={cn("sella-inv-badge", `is-${s}`)}>{stockStatusLabel(s)}</span>}
                          </span>
                          <span className="mt-0.5 block truncate text-[13px] leading-[18px] text-muted-foreground">
                            <span className="tabular-nums">{Math.round(item.selling_price).toLocaleString("en-US")} FRW</span>
                            {item.category?.trim() ? ` · ${item.category.trim()}` : ""}
                            {item.variant_label ? ` · ${item.variant_label}` : ""}
                          </span>
                        </span>
                        <span
                          className={cn(
                            "w-16 shrink-0 text-right text-[15px] font-semibold tabular-nums",
                            s === "out" ? "text-red-600 dark:text-red-400" : s === "low" ? "text-amber-700 dark:text-amber-400" : "text-foreground"
                          )}
                        >
                          {fmtQty(item.quantity)}
                          {unit && <span className="ml-0.5 text-[11px] font-normal text-muted-foreground">{unit}</span>}
                        </span>
                        <ChevronRight size={16} strokeWidth={1.8} className="shrink-0 text-muted-foreground/50" aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ul>
              {hasMore && (
                <div ref={sentinelRef} className="flex justify-center pt-2">
                  <button type="button" onClick={() => setVisibleLimit((n) => n + PAGE)} className="min-h-11 px-4 text-[13px] font-medium text-primary">
                    {ui(
                      `Erekana ibindi · ${(filteredItems.length - visibleLimit).toLocaleString("en-US")}`,
                      `Show more · ${(filteredItems.length - visibleLimit).toLocaleString("en-US")}`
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
            className="mx-auto flex min-h-11 items-center gap-2 px-3 text-[13px] font-medium text-muted-foreground hover:text-foreground"
          >
            <Upload size={15} strokeWidth={1.8} aria-hidden="true" />
            {ui("Kuzana CSV / Excel", "Import CSV / Excel")}
          </button>
        )}
      </div>

      {/* Product modal: details first, "Edit item" opens the form. Keyed so each product starts fresh. */}
      {/* New products: three small cards (name, prices, quantity). */}
      <AddProductWizard
        key={sheet === "new" ? `new-${prefill?.barcode ?? ""}` : "idle"}
        open={sheet === "new"}
        onClose={closeSheet}
        inventory={items}
        initialBarcode={prefill?.barcode}
        onOpenExisting={(item) => {
          setPrefill(null);
          setSheet(item.id);
        }}
        onSaved={(item) => setItems((prev) => (prev.some((i) => i.id === item.id) ? prev : [item, ...prev]))}
      />

      {/* Existing product: details first, "Edit item" opens the full form. */}
      {sheet && sheet !== "new" && editingItem && (
        <ProductModal
          key={sheet}
          item={sheet === "new" ? null : editingItem}
          categories={categories}
          hideCost={isCashierMode}
          canWrite={canWrite}
          canDelete={canWrite && !isCashierMode}
          onClose={closeSheet}
          onCreate={handleCreate}
          onUpdate={handleUpdate}
          onDelete={(item) => void handleDelete(item)}
          prefill={sheet === "new" ? prefill : null}
          findBarcodeOwner={findBarcodeOwner}
          onOpenProduct={(id) => {
            setPrefill(null);
            setSheet(id);
          }}
          onAdjust={canWrite && !isCashierMode ? handleAdjust : undefined}
          loadHistory={loadHistory}
        />
      )}

      {scanOpen && (
        <ScanSheet
          title={ui("Sikana igicuruzwa", "Scan a product")}
          hint={ui("Gisanzwe kirafunguka; igishya kizuzwa barikode", "Known products open; new ones start with the code filled in")}
          onClose={() => setScanOpen(false)}
          onScan={handleScan}
        />
      )}
    </div>
  );
};

export default InventoryPage;
