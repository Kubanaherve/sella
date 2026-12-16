import { describe, expect, it } from "vitest";
import {
  buildSearchIndex,
  filterInventory,
  inventoryCategories,
  parsePrice,
  parseWholeQuantity,
  stockStatus,
  summarizeInventory,
  type InventoryRowLike,
} from "@/lib/inventoryView";

const OLD = "2026-01-01";
const NEW = new Date().toISOString().slice(0, 10);

function item(p: Partial<InventoryRowLike> & { id: string; item_name: string }): InventoryRowLike {
  return { quantity: 10, selling_price: 1000, cost_price: 800, min_quantity: 3, date_bought: NEW, ...p };
}

const items: InventoryRowLike[] = [
  item({ id: "a", item_name: "Isukari 1kg", quantity: 0, category: "Ibiribwa" }),
  item({ id: "b", item_name: "Umuceri 25kg", quantity: 2, selling_price: 30000, cost_price: 26000, category: "Ibiribwa" }),
  item({ id: "c", item_name: "Sima CIMERWA 50kg", quantity: 40, selling_price: 12000, cost_price: 11000, category: "Ubwubatsi", sku: "CEM-50" }),
  item({ id: "d", item_name: "Amavuta ya Élan", quantity: 8, category: "Ubwiza", date_bought: OLD }),
  item({ id: "e", item_name: "Inkweto", quantity: 3, min_quantity: null }),
];

describe("inventory view", () => {
  it("separates out-of-stock from low stock", () => {
    expect(stockStatus({ quantity: 0, min_quantity: 3 })).toBe("out");
    expect(stockStatus({ quantity: -2, min_quantity: 3 })).toBe("out");
    expect(stockStatus({ quantity: 3, min_quantity: 3 })).toBe("low");
    expect(stockStatus({ quantity: 3, min_quantity: null })).toBe("low"); // default alert level 3
    expect(stockStatus({ quantity: 4, min_quantity: 3 })).toBe("ok");
  });

  it("summarizes value and status counts without double-counting", () => {
    const s = summarizeInventory(items, new Set());
    expect(s.products).toBe(5);
    expect(s.out).toBe(1);
    expect(s.low).toBe(2); // b (2) and e (3)
    expect(s.slow).toBe(1); // d: in stock, bought long ago, not sold
    expect(s.units).toBe(0 + 2 + 40 + 8 + 3);
    expect(s.sellValue).toBe(2 * 30000 + 40 * 12000 + 8 * 1000 + 3 * 1000);
    expect(s.costValue).toBe(2 * 26000 + 40 * 11000 + 8 * 800 + 3 * 800);
    expect(s.profit).toBe(s.sellValue - s.costValue);
  });

  it("a recent sale clears the slow flag", () => {
    expect(summarizeInventory(items, new Set(["d"])).slow).toBe(0);
  });

  it("searches name, sku, category and ignores accents/case", () => {
    const idx = buildSearchIndex(items);
    const q = (query: string) =>
      filterInventory(items, idx, { query, status: "all", category: "all", sort: "recent" }, new Set()).map((i) => i.id);
    expect(q("cem-50")).toEqual(["c"]);
    expect(q("elan")).toEqual(["d"]);
    expect(q("ibiribwa")).toEqual(["a", "b"]);
    expect(q("25kg umuceri")).toEqual(["b"]);
    expect(q("nothing")).toEqual([]);
  });

  it("filters by status and category and sorts", () => {
    const idx = buildSearchIndex(items);
    const run = (over: Partial<Parameters<typeof filterInventory>[2]>) =>
      filterInventory(items, idx, { query: "", status: "all", category: "all", sort: "recent", ...over }, new Set()).map(
        (i) => i.id
      );
    expect(run({ status: "out" })).toEqual(["a"]);
    expect(run({ status: "low" })).toEqual(["b", "e"]);
    expect(run({ status: "slow" })).toEqual(["d"]);
    expect(run({ category: "Ubwubatsi" })).toEqual(["c"]);
    expect(run({ sort: "stock" })).toEqual(["a", "b", "e", "d", "c"]);
    expect(run({ sort: "value" })[0]).toBe("c");
    expect(run({ sort: "name" })).toEqual(["d", "e", "a", "c", "b"]);
    expect(inventoryCategories(items)).toEqual(["Ibiribwa", "Ubwiza", "Ubwubatsi"]);
  });

  it("accepts only whole quantities and valid prices", () => {
    expect(parseWholeQuantity("12")).toBe(12);
    expect(parseWholeQuantity(" 1,200 ")).toBe(1200);
    expect(parseWholeQuantity("2.5")).toBeNull();
    expect(parseWholeQuantity("-1")).toBeNull();
    expect(parseWholeQuantity("")).toBeNull();
    expect(parseWholeQuantity("abc")).toBeNull();
    expect(parsePrice("1500")).toBe(1500);
    expect(parsePrice("0")).toBe(0);
    expect(parsePrice("-5")).toBeNull();
    expect(parsePrice("")).toBeNull();
  });

  it("stays fast with 10,000 products", () => {
    const big = Array.from({ length: 10_000 }, (_, n) =>
      item({
        id: `p${n}`,
        item_name: `Product ${n} ${n % 5 === 0 ? "Sima" : "Isabune"}`,
        quantity: n % 17,
        category: `Cat ${n % 40}`,
        date_bought: n % 3 ? NEW : OLD,
      })
    );
    let t = performance.now();
    const idx = buildSearchIndex(big);
    const indexMs = performance.now() - t;
    t = performance.now();
    const summary = summarizeInventory(big, new Set());
    const sumMs = performance.now() - t;
    t = performance.now();
    const hits = filterInventory(big, idx, { query: "sima", status: "all", category: "all", sort: "name" }, new Set());
    const searchMs = performance.now() - t;
    expect(hits).toHaveLength(2000);
    expect(summary.products).toBe(10_000);
    expect(indexMs).toBeLessThan(250);
    expect(sumMs).toBeLessThan(250);
    expect(searchMs).toBeLessThan(250);
  });
});
