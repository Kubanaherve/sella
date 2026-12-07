import { describe, expect, it } from "vitest";
import type { InventoryItem } from "@/db/types";
import {
  EMPTY_DRAFT,
  buildCreateInput,
  buildUpdatePatch,
  draftFromItem,
  isDraftDirty,
  validateDraft,
  type ProductDraft,
} from "@/lib/productDraft";

const item: InventoryItem = {
  id: "p1",
  item_name: "Sima CIMERWA 50kg",
  quantity: 40,
  selling_price: 12000,
  cost_price: 11000,
  date_bought: "2026-11-01",
  notes: null,
  category: "Ubwubatsi",
  unit: "bag",
  sku: "CEM-50",
  barcode: null,
  min_quantity: 5,
  description: null,
  brand: "CIMERWA",
  supplier: null,
  variant_label: null,
  min_order_qty: null,
  created_at: "2026-11-01T08:00:00Z",
  updated_at: "2026-11-01T08:00:00Z",
};

function edit(over: Partial<ProductDraft>, hideCost = false) {
  const initial = draftFromItem(item);
  const draft = { ...initial, ...over };
  const { errors, values } = validateDraft(draft, !hideCost);
  expect(errors).toEqual({});
  return buildUpdatePatch(initial, draft, values!, { hideCost });
}

describe("product draft", () => {
  it("round-trips an item without inventing changes", () => {
    const d = draftFromItem(item);
    expect(isDraftDirty(d, d)).toBe(false);
    expect(edit({})).toEqual({});
  });

  it("a price edit does not send the stock quantity", () => {
    const patch = edit({ sellingPrice: "12500" });
    expect(patch).toEqual({ selling_price: 12500 });
    expect("quantity" in patch).toBe(false);
  });

  it("sends quantity only when it was changed", () => {
    expect(edit({ quantity: "38" })).toEqual({ quantity: 38 });
  });

  it("never sends cost in cashier mode", () => {
    const patch = edit({ costPrice: "1", sellingPrice: "13000" }, true);
    expect(patch).toEqual({ selling_price: 13000 });
  });

  it("clears optional text to null and ignores stray spaces", () => {
    expect(edit({ brand: "" })).toEqual({ brand: null });
    expect(edit({ name: "  Sima   CIMERWA 50kg " })).toEqual({});
    expect(isDraftDirty(draftFromItem(item), { ...draftFromItem(item), category: " Ubwubatsi " })).toBe(false);
  });

  it("saves description, barcode and supplier edits", () => {
    expect(edit({ description: "Grey cement\n50 kg bag", barcode: " 6001234 ", supplier: "Kigali Depot" })).toEqual({
      description: "Grey cement\n50 kg bag",
      barcode: "6001234",
      supplier: "Kigali Depot",
    });
  });

  it("an emptied alert level falls back to the default (null)", () => {
    expect(edit({ minQuantity: "" })).toEqual({ min_quantity: null });
  });

  it("rejects decimals, negatives and missing required fields", () => {
    const bad = validateDraft({ ...EMPTY_DRAFT, name: " ", quantity: "2.5", sellingPrice: "-1", costPrice: "", minOrder: "0" }, true);
    expect(bad.values).toBeNull();
    expect(bad.errors).toEqual({ name: true, quantity: true, sellingPrice: true, costPrice: true, minOrder: true });
  });

  it("builds a clean create input", () => {
    const d: ProductDraft = { ...EMPTY_DRAFT, name: " Isukari  1kg ", quantity: "12", sellingPrice: "1500", costPrice: "1200", category: " " };
    const { values } = validateDraft(d, true);
    expect(buildCreateInput(d, values!)).toMatchObject({
      item_name: "Isukari 1kg",
      quantity: 12,
      selling_price: 1500,
      cost_price: 1200,
      category: null,
      unit: "pcs",
      description: null,
      min_quantity: null,
    });
  });
});
