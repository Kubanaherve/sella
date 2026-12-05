import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { labels, formatCurrency } from "@/lib/kinyarwanda";
import {
  addInventoryItem,
  deleteInventoryItem,
  listInventory,
  listItemIdsSoldSince,
  updateInventoryItem,
} from "@/db/api";
import type { InventoryItem as DbInventoryItem } from "@/db/types";
import { useAuth } from "@/contexts/AuthContext";
import { WriteGate } from "@/components/WriteGate";
import { notify } from "@/lib/notify";
import { ui } from "@/lib/uiLang";
import { useAppLanguage } from "@/i18n/useAppLanguage";
import {
  Trash2,
  Plus,
  TrendingUp,
  Search,
  X,
  PackageOpen,
  Upload,
  AlertTriangle,
  Boxes,
  Pencil,
  ShieldCheck,
} from "lucide-react";
import { useCashierMode } from "@/hooks/useCashierMode";
import { useOwnerPin } from "@/hooks/useOwnerPin";
import { PageHeader } from "@/components/PageHeader";
import { EmptyState } from "@/components/EmptyState";
import { ListPageSkeleton } from "@/components/ListPageSkeleton";
import { isLowStock, pastelForName, stockTone } from "@/lib/uiTheme";
import { extendTotal } from "@/lib/money";
import { INVENTORY_UNITS } from "@/lib/inventoryUnits";
import { isSlowMover, slowMoverCutoffIso } from "@/lib/slowMovers";
import { cn } from "@/lib/utils";
import { hapticLight } from "@/lib/haptics";

type InventoryItem = DbInventoryItem;
type FilterTab = "all" | "low" | "ok" | "slow";

const InventoryPage: React.FC = () => {
  useAppLanguage();
  const { canWrite } = useAuth();
  const navigate = useNavigate();
  const { isCashierMode, enterCashierMode, exitCashierMode } = useCashierMode();
  const { askOwnerPin, ownerPinDialog } = useOwnerPin();

  const [items, setItems] = useState<InventoryItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [filter, setFilter] = useState<FilterTab>("all");

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingSellingPrice, setEditingSellingPrice] = useState("");
  const [editingCostPrice, setEditingCostPrice] = useState("");
  const [editingQuantity, setEditingQuantity] = useState("");
  const [editingBarcode, setEditingBarcode] = useState("");

  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState("");
  const [newQuantity, setNewQuantity] = useState("");
  const [newSellingPrice, setNewSellingPrice] = useState("");
  const [newCostPrice, setNewCostPrice] = useState("");
  const [newCategory, setNewCategory] = useState("");
  const [newUnit, setNewUnit] = useState("pcs");
  const [newSku, setNewSku] = useState("");
  const [newBarcode, setNewBarcode] = useState("");
  const [newVariant, setNewVariant] = useState("");
  const [newMinOrder, setNewMinOrder] = useState("");
  const [isAdding, setIsAdding] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [soldRecently, setSoldRecently] = useState<ReadonlySet<string>>(new Set());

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

  useEffect(() => {
    void fetchItems();
    const onUpdate = () => setRefreshKey((k) => k + 1);
    window.addEventListener("inventoryUpdated", onUpdate);
    return () => window.removeEventListener("inventoryUpdated", onUpdate);
  }, [fetchItems]);

  useEffect(() => {
    void fetchItems();
  }, [fetchItems, refreshKey]);

  const stats = useMemo(() => {
    const totalCost = items.reduce(
      (s, i) => s + extendTotal(i.cost_price, i.quantity),
      0
    );
    const totalSell = items.reduce(
      (s, i) => s + extendTotal(i.selling_price, i.quantity),
      0
    );
    const units = items.reduce((s, i) => s + i.quantity, 0);
    const low = items.filter((i) => isLowStock(i.quantity, i.min_quantity)).length;
    const profit = totalSell - totalCost;
    const margin = totalSell > 0 ? (profit / totalSell) * 100 : 0;
    return { totalCost, totalSell, units, low, profit, margin, skus: items.length };
  }, [items]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    items.forEach((i) => {
      if (i.category?.trim()) set.add(i.category.trim());
    });
    return Array.from(set).sort();
  }, [items]);

  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [visibleLimit, setVisibleLimit] = useState(60);

  useEffect(() => {
    setVisibleLimit(60);
  }, [searchQuery, filter, categoryFilter]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (q) {
        const hay = [
          item.item_name,
          item.sku || "",
          item.barcode || "",
          item.category || "",
          item.brand || "",
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (categoryFilter !== "all" && (item.category || "") !== categoryFilter) {
        return false;
      }
      const low = isLowStock(item.quantity, item.min_quantity);
      if (filter === "low" && !low) return false;
      if (filter === "ok" && low) return false;
      if (filter === "slow" && !isSlowMover(item, soldRecently)) return false;
      return true;
    });
  }, [items, searchQuery, filter, categoryFilter, soldRecently]);

  const handleSaveEdit = async (id: string) => {
    if (!canWrite) {
      notify.error(ui("Subscription yarangiye — jya kuri Billing wishyure.", "Subscription expired — open Billing to renew."), { persistent: true });
      return;
    }
    const sellingPrice = parseFloat(editingSellingPrice);
    const costPrice = parseFloat(editingCostPrice);
    const quantity = parseInt(editingQuantity, 10);
    const barcode = editingBarcode.trim() || null;
    if (
      isNaN(sellingPrice) ||
      sellingPrice < 0 ||
      isNaN(costPrice) ||
      costPrice < 0 ||
      isNaN(quantity) ||
      quantity < 0
    ) {
      notify.error(ui("Andika neza amafaranga n'umubare", "Enter valid prices and quantity"));
      return;
    }
    const previous = [...items];
    setItems((prev) =>
      prev.map((item) =>
        item.id === id
          ? {
              ...item,
              selling_price: sellingPrice,
              cost_price: costPrice,
              quantity,
              barcode,
            }
          : item
      )
    );
    try {
      await updateInventoryItem(id, {
        selling_price: sellingPrice,
        cost_price: costPrice,
        quantity,
        barcode,
      });
      notify.success(ui("Byahinduwe neza", "Updated"));
      setEditingId(null);
      void hapticLight();
    } catch (err) {
      setItems(previous);
      notify.fromError(err, ui("Habaye ikosa mu guhindura", "Could not update"));
    }
  };

  const handleDelete = async (id: string) => {
    if (!canWrite) {
      notify.error(ui("Subscription yarangiye", "Subscription expired"));
      return;
    }
    if (!confirm("Urashaka gusiba iki kicuruzwa?")) return;
    const previous = [...items];
    setItems((prev) => prev.filter((i) => i.id !== id));
    try {
      await deleteInventoryItem(id);
      notify.success(ui("Byasibwe", "Deleted"));
    } catch (err) {
      setItems(previous);
      notify.fromError(err, ui("Habaye ikosa mu gusiba", "Could not delete"));
    }
  };

  const resetAddForm = () => {
    setNewName("");
    setNewQuantity("");
    setNewSellingPrice("");
    setNewCostPrice("");
    setNewCategory("");
    setNewUnit("pcs");
    setNewSku("");
    setNewBarcode("");
    setNewVariant("");
    setNewMinOrder("");
  };

  const handleAddItem = async () => {
    if (!canWrite) {
      notify.error(ui("Subscription yarangiye", "Subscription expired"));
      return;
    }
    const quantity = parseInt(newQuantity, 10);
    const sellingPrice = parseFloat(newSellingPrice);
    const costPrice = parseFloat(newCostPrice);
    if (
      !newName.trim() ||
      isNaN(quantity) ||
      quantity < 0 ||
      isNaN(sellingPrice) ||
      sellingPrice < 0 ||
      isNaN(costPrice) ||
      costPrice < 0
    ) {
      notify.error(ui("Andika neza izina, amafaranga n'umubare", "Enter a valid name, prices and quantity"));
      return;
    }
    setIsAdding(true);
    try {
      const data = await addInventoryItem({
        item_name: newName.trim(),
        quantity,
        selling_price: sellingPrice,
        cost_price: costPrice,
        category: newCategory.trim() || null,
        unit: newUnit || "pcs",
        sku: newSku.trim() || null,
        barcode: newBarcode.trim() || null,
        variant_label: newVariant.trim() || null,
        min_order_qty: newMinOrder.trim() ? Number(newMinOrder) : null,
      });
      setItems((prev) => [data, ...prev]);
      notify.success(ui("Ikintu cyongewe muri stock", "Item added to stock"));
      resetAddForm();
      setShowAddForm(false);
      void hapticLight();
    } catch (err) {
      notify.fromError(
        err,
        ui("Habaye ikosa mu kongera ikintu", "Could not add the item")
      );
    } finally {
      setIsAdding(false);
    }
  };

  const fieldClass = "sella-input-glass rounded-xl";

  return (
    <div className="sella-page">
      {ownerPinDialog}
      <PageHeader
        title={labels.inventoryTitle}
        subtitle={ui(`${stats.skus} ubwoko · ${stats.units} mu bubiko`, `${stats.skus} products · ${stats.units} units`)}
        hideBack
        right={
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                void (async () => {
                  if (isCashierMode) {
                    const pin = await askOwnerPin(
                      "PIN y'umuyobozi kugira ngo usohoke muri Cashier Mode"
                    );
                    if (!pin) return;
                    const ok = await exitCashierMode(pin);
                    if (!ok) {
                      notify.error(ui("PIN y'umuyobozi sibyo", "Wrong owner PIN"));
                      return;
                    }
                    notify.success(ui("Muvuye muri Cashier Mode (Ububiko bwose buragaragara)", "Left Cashier Mode (all stock visible)"));
                  } else {
                    enterCashierMode();
                    notify.info(ui("Mwinjiye muri Cashier Mode (Margin n'ibiciro byo kurangura bihishwe)", "Entered Cashier Mode (margins and cost prices hidden)"));
                  }
                })();
              }}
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
              <span className="hidden sm:inline">
                {isCashierMode ? "Cashier" : "Owner"}
              </span>
            </button>
            {canWrite && !isCashierMode && (
              <button
                type="button"
                onClick={() => navigate("/import-inventory")}
                className="sella-btn-glass h-11 min-w-11 px-2.5 rounded-xl text-xs flex items-center justify-center gap-1.5"
                aria-label={ui("Kuzana ibicuruzwa (CSV / Excel)", "Import items (CSV / Excel)")}
              >
                <Upload size={16} aria-hidden="true" />
                <span className="hidden sm:inline">CSV</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowAddForm(true)}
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
        {!canWrite && <WriteGate actionLabel="Guhindura ububiko" />}

        <div className="sella-inv-overview">
        {/* Glass hero value card */}
        <section className="glass-card-dark relative p-4">
          <div className="relative z-10">
            <p className="text-[11px] font-medium uppercase tracking-wide text-white/70">
              {ui("Agaciro k'ububiko", "Stock value")}
            </p>
            <p className="mt-1 text-[1.625rem] font-semibold tabular-nums tracking-tight text-white leading-tight">
              {formatCurrency(stats.totalSell)}
            </p>
            {!isCashierMode && (
              <div className="mt-3 grid grid-cols-3 divide-x divide-white/15 rounded-xl bg-white/10 py-2">
                <span className="min-w-0 px-2.5">
                  <span className="block truncate text-[10.5px] text-white/65">{ui("Kurangura", "Cost")}</span>
                  <span className="block truncate text-[13px] font-semibold tabular-nums text-white">{formatCurrency(stats.totalCost)}</span>
                </span>
                <span className="min-w-0 px-2.5">
                  <span className="block truncate text-[10.5px] text-white/65">{ui("Inyungu", "Profit")}</span>
                  <span className="block truncate text-[13px] font-semibold tabular-nums text-white">{formatCurrency(stats.profit)}</span>
                </span>
                <span className="min-w-0 px-2.5">
                  <span className="block truncate text-[10.5px] text-white/65">{ui("Ijanisha", "Margin")}</span>
                  <span className="block truncate text-[13px] font-semibold tabular-nums text-white">{stats.margin.toFixed(1)}%</span>
                </span>
              </div>
            )}
          </div>
        </section>

        {/* KPI strip */}
        <section className="sella-inv-kpis grid grid-cols-2 gap-2.5">
          <div className="sella-stat flex items-center gap-3">
            <div className="w-9 h-9 shrink-0 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
              <Boxes size={18} />
            </div>
            <div>
              <p className="text-[17px] sm:text-xl font-semibold tabular-nums leading-none text-primary">
                {stats.units}
              </p>
              <p className="text-[11px] text-muted-foreground mt-1">
                {ui("Ibintu byose", "Total units")}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setFilter(filter === "low" ? "all" : "low")}
            className={cn(
              "sella-stat text-left transition-shadow",
              filter === "low" && "ring-2 ring-primary/35"
            )}
          >
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 shrink-0 rounded-xl bg-amber-400/15 text-amber-700 dark:text-amber-400 flex items-center justify-center">
                <AlertTriangle size={18} />
              </div>
              <div>
                <p className="text-[17px] sm:text-xl font-semibold tabular-nums leading-none text-amber-800 dark:text-amber-300">
                  {stats.low}
                </p>
                <p className="text-[11px] text-muted-foreground mt-1">
                  {ui("Ububiko buke", "Low stock")}
                </p>
              </div>
            </div>
          </button>
        </section>
        </div>

        {/* Search + filters */}
        {items.length > 0 && (
          <section className="space-y-2.5">
            <div className="relative">
              <Search
                size={16}
                aria-hidden="true"
                className="pointer-events-none absolute left-3.5 top-1/2 z-10 -translate-y-1/2 text-primary/60 dark:text-primary-foreground/60"
              />
              <input
                type="search"
                placeholder={ui("Shakisha izina, SKU, icyiciro…", "Search name, SKU, category…")}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="sella-input-glass pl-10 pr-10"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                  aria-label={ui("Siba", "Clear")}
                >
                  <X size={14} />
                </button>
              )}
            </div>

            <div className="sella-chip-row flex gap-1.5 overflow-x-auto pb-0.5">
              {(
                [
                  ["all", ui("Byose", "All")],
                  ["low", ui("Bike", "Low")],
                  ["ok", ui("Bihagije", "OK")],
                  ["slow", ui("Bidagurishwa (iminsi 30+)", "Slow movers (30+ days)")],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilter(key)}
                  className={cn(
                    "sella-chip-glass shrink-0",
                    filter === key && "sella-chip-glass-active"
                  )}
                >
                  {label}
                </button>
              ))}
              {categories.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() =>
                    setCategoryFilter(categoryFilter === c ? "all" : c)
                  }
                  className={cn(
                    "sella-chip-glass shrink-0",
                    categoryFilter === c && "sella-chip-glass-active"
                  )}
                >
                  {c}
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Product list */}
        <section className="sella-product-grid space-y-2.5">
          {isLoading && items.length === 0 ? (
            <ListPageSkeleton rows={5} />
          ) : filteredItems.length === 0 ? (
            // EmptyState is already a card; the extra glass-card wrapper drew a card in a card.
            <div>
              <EmptyState
                icon={PackageOpen}
                title={
                  searchQuery || filter !== "all"
                    ? ui("Nta kintu kibonetse", "No items found")
                    : ui("Ububiko burimo ubusa", "Your stock is empty")
                }
                description={
                  searchQuery || filter !== "all"
                    ? ui("Hindura filter cyangwa search.", "Change the filter or search.")
                    : ui("Ongeraho ibicuruzwa cyangwa kuzana CSV/Excel.", "Add items or import a CSV/Excel file.")
                }
                actionLabel={
                  searchQuery || filter !== "all" ? undefined : ui("Ongeraho ikintu", "Add an item")
                }
                onAction={
                  searchQuery || filter !== "all"
                    ? undefined
                    : () => setShowAddForm(true)
                }
              />
            </div>
          ) : (
            <>
            {filteredItems.slice(0, visibleLimit).map((item) => {
              const pastel = pastelForName(item.item_name);
              const stock = stockTone(item.quantity, item.min_quantity);
              const profit = item.selling_price - item.cost_price;
              const low = isLowStock(item.quantity, item.min_quantity);
              return (
                <article key={item.id} className="sella-list-card">
                  <div className="p-3 flex gap-3">
                    <div
                      className="w-10 h-10 rounded-xl font-semibold flex items-center justify-center shrink-0 text-sm"
                      style={{ background: pastel.bg, color: pastel.fg }}
                    >
                      {item.item_name.slice(0, 1).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="sella-card-title truncate">
                            {item.item_name}
                          </h3>
                          <p className="sella-caption truncate">
                            {[item.category, item.variant_label, item.unit || "pcs", item.sku]
                              .filter(Boolean)
                              .join(" · ") || ui("Igicuruzwa", "Item")}
                          </p>
                        </div>
                        <span
                          className="shrink-0 text-[11px] font-semibold px-2 py-0.5 rounded-full"
                          style={{ background: stock.bg, color: stock.color }}
                        >
                          {stock.label}
                        </span>
                      </div>

                      <div className="mt-2 grid grid-cols-[1.2fr_0.8fr_1.2fr] divide-x divide-border rounded-lg bg-muted/50 py-1.5">
                        <div className="min-w-0 px-2">
                          <p className="text-[10.5px] text-muted-foreground">
                            {ui("Gurisha", "Sell")}
                          </p>
                          <p className="truncate whitespace-nowrap text-[13px] font-semibold tabular-nums text-primary">
                            {formatCurrency(item.selling_price)}
                          </p>
                        </div>
                        <div className="min-w-0 px-2">
                          <p className="text-[10.5px] text-muted-foreground">
                            {ui("Umubare", "Stock")}
                          </p>
                          <p
                            className={cn(
                              "text-[13px] font-semibold tabular-nums",
                              low ? "text-amber-700 dark:text-amber-400" : "text-foreground"
                            )}
                          >
                            {item.quantity}
                          </p>
                        </div>
                        <div className="min-w-0 px-2">
                          <p className="text-[10.5px] text-muted-foreground">
                            {isCashierMode ? ui("Igipimo", "Unit") : ui("Inyungu", "Margin")}
                          </p>
                          {isCashierMode ? (
                            <p className="text-xs font-semibold tabular-nums truncate text-muted-foreground uppercase">
                              {item.unit || "pcs"}
                            </p>
                          ) : (
                            <p
                              className={cn(
                                "truncate whitespace-nowrap text-[13px] font-semibold tabular-nums",
                                profit >= 0
                                  ? "text-emerald-700 dark:text-emerald-400"
                                  : "text-rose-600 dark:text-rose-400"
                              )}
                            >
                              {formatCurrency(profit)}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="mt-2 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(item.id);
                            setEditingSellingPrice(String(item.selling_price));
                            setEditingCostPrice(String(item.cost_price));
                            setEditingQuantity(String(item.quantity));
                            setEditingBarcode(item.barcode || "");
                          }}
                          className="sella-btn-glass flex-1 !min-h-9 h-9 rounded-lg text-xs"
                        >
                          <Pencil size={13} />
                          {ui("Hindura", "Edit")}
                        </button>
                        {!isCashierMode && (
                          <button
                            type="button"
                            onClick={() => void handleDelete(item.id)}
                            className="!min-h-9 w-9 h-9 rounded-lg bg-rose-500/10 text-rose-600 flex items-center justify-center active:scale-95"
                            aria-label={ui("Siba", "Delete")}
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                  {!low && isSlowMover(item, soldRecently) && (
                    <div className="px-3 py-1.5 bg-slate-400/10 border-t border-slate-300/40 dark:border-white/10 text-xs font-medium text-muted-foreground flex items-center gap-1.5">
                      <AlertTriangle size={12} />
                      {ui("Nta kigurishwa mu minsi 30+", "Not sold in 30+ days")}
                    </div>
                  )}
                  {low && (
                    <div className="px-3 py-1.5 bg-amber-400/12 border-t border-amber-200/40 text-xs font-medium text-amber-900 dark:text-amber-200 flex items-center gap-1.5 backdrop-blur-sm">
                      <AlertTriangle size={12} />
                      {ui(`Ongera stock — hasigaye ${item.quantity}`, `Restock — ${item.quantity} left`)}
                    </div>
                  )}
                </article>
              );
            })}
            {filteredItems.length > visibleLimit && (
              <div className="col-span-full pt-2 flex justify-center">
                <button
                  type="button"
                  onClick={() => setVisibleLimit((n) => n + 60)}
                  className="min-h-11 px-5 rounded-xl border border-border bg-card text-xs font-semibold text-foreground hover:bg-muted/50"
                >
                  {ui(
                    `Erekana ibindi (${filteredItems.length - visibleLimit} bisigaye)`,
                    `Show more (${filteredItems.length - visibleLimit} remaining)`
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
            className="glass-card w-full px-4 py-3.5 flex items-center gap-3 text-left border-dashed"
          >
            <div className="relative z-10 w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center border border-white/60">
              <Upload size={18} />
            </div>
            <div className="relative z-10 min-w-0">
              <p className="text-sm font-bold text-foreground">
                {ui("Kuzana CSV / Excel", "Import CSV / Excel")}
              </p>
              <p className="text-xs text-muted-foreground">
                {ui("Ibicuruzwa byinshi icyarimwe", "Many products at once")}
              </p>
            </div>
          </button>
        )}
      </div>

      {/* Add sheet */}
      {showAddForm && (
        <div className="fixed inset-0 z-[80] sella-overlay flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="sella-sheet-glass w-full sm:max-w-md max-h-[90dvh] rounded-t-3xl sm:rounded-3xl">
            <div className="sella-sheet-top px-4 pb-3 border-b border-primary/10 flex items-center justify-between">
              <div>
                <h2 className="sella-section-title">
                  {ui("Ongeraho ikicuruzwa", "Add item")}
                </h2>
                <p className="text-xs text-muted-foreground">
                  {ui("Ububiko · igiciro · icyiciro", "Stock · price · category")}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="sella-modal-close sella-btn-glass"
                aria-label={ui("Funga", "Close")}
              >
                <X size={16} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
              <div>
                <label htmlFor="inv-add-name" className="text-xs font-semibold text-muted-foreground">
                  {ui("Izina *", "Name *")}
                </label>
                <input
                  id="inv-add-name"
                  className={cn(fieldClass, "mt-1")}
                  placeholder={ui("Urugero: Umuceri 10 kg", "e.g. Rice 10 kg")}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  autoFocus
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="inv-add-qty" className="text-xs font-semibold text-muted-foreground">
                    {ui("Umubare *", "Quantity *")}
                  </label>
                  <input
                    id="inv-add-qty"
                    type="number"
                    inputMode="numeric"
                    className={cn(fieldClass, "mt-1")}
                    value={newQuantity}
                    onChange={(e) => setNewQuantity(e.target.value)}
                  />
                </div>
                <div>
                  <label htmlFor="inv-add-unit" className="text-xs font-semibold text-muted-foreground">
                    {ui("Igipimo", "Unit")}
                  </label>
                  <select
                    id="inv-add-unit"
                    className={cn(fieldClass, "mt-1")}
                    value={newUnit}
                    onChange={(e) => setNewUnit(e.target.value)}
                  >
                    {INVENTORY_UNITS.map((u) => (
                      <option key={u.value} value={u.value}>
                        {ui(u.labelRw, u.labelEn)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="inv-add-sell" className="text-xs font-semibold text-muted-foreground">
                    {ui("Igiciro kugurisha *", "Selling price *")}
                  </label>
                  <input
                    id="inv-add-sell"
                    type="number"
                    inputMode="decimal"
                    className={cn(fieldClass, "mt-1")}
                    value={newSellingPrice}
                    onChange={(e) => setNewSellingPrice(e.target.value)}
                  />
                </div>
                <div>
                  <label htmlFor="inv-add-cost" className="text-xs font-semibold text-muted-foreground">
                    {ui("Igiciro kurangura *", "Cost price *")}
                  </label>
                  <input
                    id="inv-add-cost"
                    type="number"
                    inputMode="decimal"
                    className={cn(fieldClass, "mt-1")}
                    value={newCostPrice}
                    onChange={(e) => setNewCostPrice(e.target.value)}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-xs font-semibold text-muted-foreground">
                    {ui("Icyiciro", "Category")}
                  </label>
                  <input
                    className={cn(fieldClass, "mt-1")}
                    placeholder={ui("Irangi, ibiribwa…", "Paint, grocery…")}
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value)}
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-muted-foreground">
                    SKU
                  </label>
                  <input
                    className={cn(fieldClass, "mt-1")}
                    placeholder="CEM-50"
                    value={newSku}
                    onChange={(e) => setNewSku(e.target.value)}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-xs font-semibold text-muted-foreground">
                    {ui("Ingano / ibara", "Size / colour")}
                  </label>
                  <input
                    className={cn(fieldClass, "mt-1")}
                    placeholder={ui("10 kg, XL, umutuku", "50 kg, XL, red")}
                    value={newVariant}
                    onChange={(e) => setNewVariant(e.target.value)}
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-muted-foreground">
                    {ui("Min. order", "Min. order")}
                  </label>
                  <input
                    type="number"
                    inputMode="numeric"
                    className={cn(fieldClass, "mt-1")}
                    placeholder={ui("Kuranguza", "Wholesale")}
                    value={newMinOrder}
                    onChange={(e) => setNewMinOrder(e.target.value)}
                  />
                </div>
              </div>
              <div>
                <label className="text-xs font-semibold text-muted-foreground">
                  {ui("Kode y'umurongo (sikana cyangwa wandike)", "Barcode (scan or type)")}
                </label>
                <input
                  className={cn(fieldClass, "mt-1")}
                  placeholder="EAN-13, UPC, Code128..."
                  value={newBarcode}
                  onChange={(e) => setNewBarcode(e.target.value)}
                />
              </div>
              {newSellingPrice && newCostPrice && (() => {
                const unitMargin =
                  (parseFloat(newSellingPrice) || 0) - (parseFloat(newCostPrice) || 0);
                const loss = unitMargin < 0;
                return (
                  <div
                    className={cn(
                      "rounded-xl border px-3 py-2.5 text-sm backdrop-blur-sm",
                      loss
                        ? "bg-red-500/10 border-red-300/60 dark:border-red-400/40"
                        : "bg-emerald-400/12 border-emerald-200/50 dark:border-emerald-400/30"
                    )}
                    role={loss ? "alert" : undefined}
                  >
                    <div className="flex justify-between">
                      <span
                        className={cn(
                          "flex items-center gap-1.5",
                          loss ? "text-red-700 dark:text-red-300" : "text-emerald-800/80 dark:text-emerald-300"
                        )}
                      >
                        <TrendingUp size={14} className={loss ? "rotate-180" : undefined} />{" "}
                        {loss ? ui("Igihombo", "Loss per item") : ui("Inyungu", "Margin")}
                      </span>
                      <span
                        className={cn(
                          "font-bold tabular-nums",
                          loss ? "text-red-700 dark:text-red-300" : "text-emerald-800 dark:text-emerald-300"
                        )}
                      >
                        {formatCurrency(unitMargin)}
                      </span>
                    </div>
                    {loss && (
                      <p className="mt-1 text-xs text-red-700/90 dark:text-red-300/90">
                        {ui(
                          "Igiciro cyo kugurisha kiri munsi y'icyo waguze. Reba niba utabicuritse.",
                          "Selling price is below cost price. Check you didn't swap them."
                        )}
                      </p>
                    )}
                  </div>
                );
              })()}
            </div>
            <div className="p-4 border-t border-primary/10 flex gap-2 pb-[max(1rem,var(--sella-safe-bottom))]">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="sella-btn-glass flex-1 h-11 rounded-xl text-sm"
              >
                {ui("Bireke", "Cancel")}
              </button>
              <button
                type="button"
                disabled={isAdding || !canWrite}
                onClick={() => void handleAddItem()}
                className="sella-btn-glass-solid flex-[1.4] h-11 rounded-xl text-sm disabled:opacity-50"
              >
                {isAdding ? "…" : ui("Emeza", "Confirm")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit sheet */}
      {editingId && (
        <div className="fixed inset-0 z-[85] sella-overlay flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="sella-sheet-glass w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl">
            <div className="sella-sheet-top px-4 pb-3 border-b border-primary/10 flex items-center justify-between">
              <h2 className="sella-section-title">{ui("Hindura stock / igiciro", "Edit stock / price")}</h2>
              <button
                type="button"
                onClick={() => setEditingId(null)}
                className="sella-modal-close sella-btn-glass"
              >
                <X size={16} />
              </button>
            </div>
            <div className="px-4 py-4 space-y-3">
              <div>
                <label className="text-xs font-semibold text-muted-foreground">
                  {ui("Umubare", "Quantity")}
                </label>
                <input
                  type="number"
                  className={cn(fieldClass, "mt-1")}
                  value={editingQuantity}
                  onChange={(e) => setEditingQuantity(e.target.value)}
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-xs font-semibold text-muted-foreground">
                    {ui("Kugurisha", "Selling")}
                  </label>
                  <input
                    type="number"
                    className={cn(fieldClass, "mt-1")}
                    value={editingSellingPrice}
                    onChange={(e) => setEditingSellingPrice(e.target.value)}
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-muted-foreground">
                    {ui("Kurangura", "Cost")}
                  </label>
                  <input
                    type="number"
                    className={cn(fieldClass, "mt-1")}
                    value={editingCostPrice}
                    onChange={(e) => setEditingCostPrice(e.target.value)}
                  />
                </div>
              </div>
              <div>
                <label className="text-xs font-semibold text-muted-foreground">
                  {ui("Barcode", "Barcode")}
                </label>
                <input
                  className={cn(fieldClass, "mt-1")}
                  placeholder={ui("Barcode...", "Barcode...")}
                  value={editingBarcode}
                  onChange={(e) => setEditingBarcode(e.target.value)}
                />
              </div>
            </div>
            <div className="p-4 border-t border-primary/10 flex gap-2 pb-[max(1rem,var(--sella-safe-bottom))]">
              <button
                type="button"
                onClick={() => setEditingId(null)}
                className="sella-btn-glass flex-1 h-11 rounded-xl text-sm"
              >
                {ui("Bireke", "Cancel")}
              </button>
              <button
                type="button"
                onClick={() => void handleSaveEdit(editingId)}
                className="sella-btn-glass-solid flex-[1.4] h-11 rounded-xl text-sm"
              >
                {ui("Bika", "Save")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default InventoryPage;
