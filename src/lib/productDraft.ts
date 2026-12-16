/**
 * The product edit form's data: what the fields hold, how they are checked,
 * and what is sent when saving. Pure so the save rules are tested.
 *
 * An edit sends only the fields the person changed. That matters for stock:
 * a sale on another device while the form is open must not be overwritten by
 * the quantity the form loaded minutes earlier.
 */
import type { InventoryItem, InventoryUnit, InventoryUpdatePatch, InventoryWriteInput } from "@/db/types";
import { parsePrice, parseWholeQuantity } from "@/lib/inventoryView";

export interface ProductDraft {
  name: string;
  description: string;
  category: string;
  unit: string;
  sellingPrice: string;
  costPrice: string;
  quantity: string;
  minQuantity: string;
  barcode: string;
  sku: string;
  variant: string;
  brand: string;
  supplier: string;
  minOrder: string;
  /** RRA EBM tax type: A, B, C or D. */
  taxType: string;
  /** RRA product type: 1 raw material, 2 finished product, 3 service. */
  productType: string;
  /** RRA item classification code, 10 digits. */
  itemClass: string;
}

export const EMPTY_DRAFT: ProductDraft = {
  name: "",
  description: "",
  category: "",
  unit: "pcs",
  sellingPrice: "",
  costPrice: "",
  quantity: "",
  minQuantity: "",
  barcode: "",
  sku: "",
  variant: "",
  brand: "",
  supplier: "",
  minOrder: "",
  taxType: "B",
  productType: "2",
  itemClass: "",
};

const str = (v: string | number | null | undefined) => (v == null ? "" : String(v));

export function draftFromItem(item: InventoryItem): ProductDraft {
  return {
    name: item.item_name,
    description: str(item.description),
    category: str(item.category),
    unit: item.unit || "pcs",
    sellingPrice: str(item.selling_price),
    costPrice: str(item.cost_price),
    quantity: str(item.quantity),
    minQuantity: str(item.min_quantity),
    barcode: str(item.barcode),
    sku: str(item.sku),
    variant: str(item.variant_label),
    brand: str(item.brand),
    supplier: str(item.supplier),
    minOrder: str(item.min_order_qty),
    taxType: item.rra_tax_type || "B",
    productType: item.rra_product_type || "2",
    itemClass: str(item.rra_item_class_code),
  };
}

export type DraftErrorField = "name" | "quantity" | "minQuantity" | "sellingPrice" | "costPrice" | "minOrder" | "itemClass";
export type DraftErrors = Partial<Record<DraftErrorField, true>>;

export interface DraftValues {
  quantity: number;
  sellingPrice: number;
  /** null when cost is hidden (cashier mode) and not part of this save. */
  costPrice: number | null;
  minQuantity: number | null;
  minOrder: number | null;
}

const optionalWhole = (v: string) => (v.trim() ? parseWholeQuantity(v) : null);

export function validateDraft(d: ProductDraft, needCost: boolean): { errors: DraftErrors; values: DraftValues | null } {
  const errors: DraftErrors = {};
  const quantity = parseWholeQuantity(d.quantity);
  const sellingPrice = parsePrice(d.sellingPrice);
  const costPrice = needCost ? parsePrice(d.costPrice) : null;
  const minQuantity = optionalWhole(d.minQuantity);
  const minOrder = optionalWhole(d.minOrder);
  if (!d.name.trim()) errors.name = true;
  if (quantity == null) errors.quantity = true;
  if (sellingPrice == null) errors.sellingPrice = true;
  if (needCost && costPrice == null) errors.costPrice = true;
  if (d.minQuantity.trim() && minQuantity == null) errors.minQuantity = true;
  if (d.minOrder.trim() && (minOrder == null || minOrder < 1)) errors.minOrder = true;
  if (d.itemClass.trim() && !/^\d{10}$/.test(d.itemClass.trim())) errors.itemClass = true;
  if (Object.keys(errors).length) return { errors, values: null };
  return { errors, values: { quantity: quantity!, sellingPrice: sellingPrice!, costPrice, minQuantity, minOrder } };
}

/** Collapse inner whitespace, trim; empty becomes null. */
const text = (v: string): string | null => v.replace(/\s+/g, " ").trim() || null;
/** Multi-line text keeps its line breaks. */
const longText = (v: string): string | null => v.replace(/[ \t]+\n/g, "\n").trim() || null;

export function buildCreateInput(d: ProductDraft, v: DraftValues): InventoryWriteInput {
  return {
    item_name: text(d.name) ?? "",
    quantity: v.quantity,
    selling_price: v.sellingPrice,
    cost_price: v.costPrice ?? 0,
    min_quantity: v.minQuantity,
    description: longText(d.description),
    category: text(d.category),
    unit: (d.unit || "pcs") as InventoryUnit,
    barcode: text(d.barcode),
    sku: text(d.sku),
    variant_label: text(d.variant),
    brand: text(d.brand),
    supplier: text(d.supplier),
    min_order_qty: v.minOrder,
    ...rraFields(d),
  };
}

const TAX = new Set(["A", "B", "C", "D"]);
const PRODUCT = new Set(["1", "2", "3"]);

/** RRA fields. Defaults (B, finished product, no class) are left to the database. */
function rraFields(d: ProductDraft): Pick<InventoryWriteInput, "rra_tax_type" | "rra_product_type" | "rra_item_class_code"> {
  const out: Pick<InventoryWriteInput, "rra_tax_type" | "rra_product_type" | "rra_item_class_code"> = {};
  if (TAX.has(d.taxType) && d.taxType !== "B") out.rra_tax_type = d.taxType as "A" | "C" | "D";
  if (PRODUCT.has(d.productType) && d.productType !== "2") out.rra_product_type = d.productType as "1" | "3";
  if (d.itemClass.trim()) out.rra_item_class_code = d.itemClass.trim();
  return out;
}

/**
 * Only what changed between the form as it opened (`initial`) and now.
 * Returns an empty object when nothing changed.
 */
export function buildUpdatePatch(
  initial: ProductDraft,
  d: ProductDraft,
  v: DraftValues,
  opts: { hideCost: boolean }
): InventoryUpdatePatch {
  const patch: InventoryUpdatePatch = {};
  const changedText = (a: string, b: string) => text(a) !== text(b);

  if (changedText(initial.name, d.name)) patch.item_name = text(d.name) ?? "";
  if (longText(initial.description) !== longText(d.description)) patch.description = longText(d.description);
  if (changedText(initial.category, d.category)) patch.category = text(d.category);
  if ((initial.unit || "pcs") !== (d.unit || "pcs")) patch.unit = (d.unit || "pcs") as InventoryUnit;
  if (changedText(initial.barcode, d.barcode)) patch.barcode = text(d.barcode);
  if (changedText(initial.sku, d.sku)) patch.sku = text(d.sku);
  if (changedText(initial.variant, d.variant)) patch.variant_label = text(d.variant);
  if (changedText(initial.brand, d.brand)) patch.brand = text(d.brand);
  if (changedText(initial.supplier, d.supplier)) patch.supplier = text(d.supplier);

  if (parsePrice(initial.sellingPrice) !== v.sellingPrice) patch.selling_price = v.sellingPrice;
  if (!opts.hideCost && v.costPrice != null && parsePrice(initial.costPrice) !== v.costPrice) {
    patch.cost_price = v.costPrice;
  }
  if (parseWholeQuantity(initial.quantity) !== v.quantity) patch.quantity = v.quantity;
  if (optionalWhole(initial.minQuantity) !== v.minQuantity) patch.min_quantity = v.minQuantity;
  if (optionalWhole(initial.minOrder) !== v.minOrder) patch.min_order_qty = v.minOrder;
  if (initial.taxType !== d.taxType && TAX.has(d.taxType)) patch.rra_tax_type = d.taxType as "A" | "B" | "C" | "D";
  if (initial.productType !== d.productType && PRODUCT.has(d.productType)) patch.rra_product_type = d.productType as "1" | "2" | "3";
  if (changedText(initial.itemClass, d.itemClass)) patch.rra_item_class_code = text(d.itemClass);
  return patch;
}

/** True when any field differs from how the form opened (ignoring stray spaces). */
export function isDraftDirty(initial: ProductDraft, d: ProductDraft): boolean {
  return (Object.keys(initial) as (keyof ProductDraft)[]).some((k) =>
    k === "description" ? longText(initial[k]) !== longText(d[k]) : text(initial[k]) !== text(d[k])
  );
}
