/**
 * What the Inventory screen shows: stock status, summary counts, search,
 * filters and sort. Pure functions so the rules are tested and the screen
 * stays fast with thousands of products.
 */
import { extendTotal } from "@/lib/money";
import { isLowStock } from "@/lib/uiTheme";
import { isSlowMover } from "@/lib/slowMovers";

export type StockStatus = "out" | "low" | "ok";
export type StatusFilter = "all" | "low" | "out" | "slow";
export type InventorySort = "recent" | "name" | "stock" | "value";

export interface InventoryRowLike {
  id: string;
  item_name: string;
  quantity: number;
  selling_price: number;
  cost_price: number;
  min_quantity?: number | null;
  category?: string | null;
  sku?: string | null;
  barcode?: string | null;
  brand?: string | null;
  variant_label?: string | null;
  date_bought: string;
}

/** Out of stock is its own state; "low" means some left but at or under the alert level. */
export function stockStatus(item: Pick<InventoryRowLike, "quantity" | "min_quantity">): StockStatus {
  const qty = Number(item.quantity) || 0;
  if (qty <= 0) return "out";
  return isLowStock(qty, item.min_quantity) ? "low" : "ok";
}

export interface InventorySummary {
  products: number;
  units: number;
  sellValue: number;
  costValue: number;
  profit: number;
  margin: number;
  low: number;
  out: number;
  slow: number;
}

export function summarizeInventory<T extends InventoryRowLike>(
  items: readonly T[],
  soldRecently: ReadonlySet<string>
): InventorySummary {
  let units = 0;
  let sellValue = 0;
  let costValue = 0;
  let low = 0;
  let out = 0;
  let slow = 0;
  for (const i of items) {
    const qty = Math.max(0, Number(i.quantity) || 0);
    units += qty;
    sellValue += extendTotal(i.selling_price, qty);
    costValue += extendTotal(i.cost_price, qty);
    const s = stockStatus(i);
    if (s === "out") out++;
    else if (s === "low") low++;
    else if (isSlowMover(i, soldRecently)) slow++;
  }
  const profit = sellValue - costValue;
  return {
    products: items.length,
    units,
    sellValue,
    costValue,
    profit,
    margin: sellValue > 0 ? (profit / sellValue) * 100 : 0,
    low,
    out,
    slow,
  };
}

function fold(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** One lowercase string per product, built once per list, so each keystroke is a cheap scan. */
export function buildSearchIndex<T extends InventoryRowLike>(items: readonly T[]): Map<string, string> {
  const index = new Map<string, string>();
  for (const i of items) {
    index.set(
      i.id,
      fold(
        [i.item_name, i.sku, i.barcode, i.category, i.brand, i.variant_label]
          .filter(Boolean)
          .join(" ")
      )
    );
  }
  return index;
}

export interface InventoryQuery {
  query: string;
  status: StatusFilter;
  category: string;
  sort: InventorySort;
}

export function filterInventory<T extends InventoryRowLike>(
  items: readonly T[],
  index: Map<string, string>,
  { query, status, category, sort }: InventoryQuery,
  soldRecently: ReadonlySet<string>
): T[] {
  const words = fold(query).split(" ").filter(Boolean);
  const result = items.filter((item) => {
    if (words.length) {
      const hay = index.get(item.id) ?? fold(item.item_name);
      if (!words.every((w) => hay.includes(w))) return false;
    }
    if (category !== "all" && (item.category?.trim() || "") !== category) return false;
    if (status === "all") return true;
    const s = stockStatus(item);
    if (status === "low") return s === "low";
    if (status === "out") return s === "out";
    return s === "ok" && isSlowMover(item, soldRecently);
  });

  if (sort === "name") {
    result.sort((a, b) => a.item_name.localeCompare(b.item_name, undefined, { sensitivity: "base", numeric: true }));
  } else if (sort === "stock") {
    result.sort((a, b) => (Number(a.quantity) || 0) - (Number(b.quantity) || 0) || a.item_name.localeCompare(b.item_name));
  } else if (sort === "value") {
    result.sort(
      (a, b) =>
        extendTotal(b.selling_price, Math.max(0, b.quantity)) - extendTotal(a.selling_price, Math.max(0, a.quantity))
    );
  }
  return result;
}

export function inventoryCategories<T extends InventoryRowLike>(items: readonly T[]): string[] {
  const set = new Set<string>();
  for (const i of items) {
    const c = i.category?.trim();
    if (c) set.add(c);
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
}

/**
 * Stock counts are whole numbers in the database (INTEGER, >= 0). Returns
 * null for anything else instead of silently rounding "2.5" down to 2.
 */
export function parseWholeQuantity(value: string): number | null {
  const v = String(value ?? "").trim().replace(/[\s,]/g, "");
  if (!/^\d+$/.test(v)) return null;
  const n = Number(v);
  return Number.isSafeInteger(n) ? n : null;
}

/** Prices in RWF: non-negative numbers; empty is invalid. */
export function parsePrice(value: string): number | null {
  const v = String(value ?? "").trim().replace(/[\s,]/g, "");
  if (!/^\d+(\.\d+)?$/.test(v)) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
