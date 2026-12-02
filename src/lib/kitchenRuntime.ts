import { listInventory, updateInventoryItem } from "@/db/api";
import {
  dishCapacity,
  planDeduction,
  readCarry,
  readPending,
  readRecipes,
  writeCarry,
  writePending,
  type KitchenStock,
  type SoldDish,
} from "@/lib/kitchen";

export type KitchenResult = {
  /** Ingredient units taken off the shelf. */
  deducted: number;
  /** Stock rows that could not be updated (offline). The carry is kept so a retry is safe. */
  failed: number;
};

/**
 * Called after a sale is recorded. Takes ingredients out of stock using each
 * recipe, then sets every dish's stock to the portions the pantry can still make.
 * It never throws: a kitchen hiccup must not undo or block a finished sale.
 */
export async function applyKitchenSale(sold: SoldDish[]): Promise<KitchenResult> {
  const recipes = readRecipes();
  if (recipes.length === 0) return { deducted: 0, failed: 0 };
  const dishIds = new Set(recipes.map((r) => r.dishItemId));
  if (!sold.some((s) => dishIds.has(s.itemId))) return { deducted: 0, failed: 0 };

  const result: KitchenResult = { deducted: 0, failed: 0 };
  try {
    const items = await listInventory();
    const stock: KitchenStock = {};
    for (const it of items) stock[it.id] = it.quantity;

    const plan = planDeduction(recipes, sold, readCarry());
    const nextStock: KitchenStock = { ...stock };
    const carry = plan.carry;

    // Units left over from an earlier offline sale are taken off together with this one.
    const todo: Record<string, number> = { ...plan.deductions };
    for (const [id, whole] of Object.entries(readPending())) {
      todo[id] = (todo[id] || 0) + whole;
    }
    const stillPending: Record<string, number> = {};

    for (const [id, whole] of Object.entries(todo)) {
      if (stock[id] === undefined) continue;
      const next = Math.max(0, stock[id] - whole);
      try {
        await updateInventoryItem(id, { quantity: next });
        nextStock[id] = next;
        result.deducted += stock[id] - next;
      } catch (error) {
        console.error("Kitchen deduction failed:", error);
        result.failed += 1;
        stillPending[id] = whole;
      }
    }
    writeCarry(carry);
    writePending(stillPending);

    for (const recipe of recipes) {
      if (stock[recipe.dishItemId] === undefined) continue;
      const capacity = dishCapacity(recipe, nextStock, carry);
      if (capacity === stock[recipe.dishItemId]) continue;
      try {
        await updateInventoryItem(recipe.dishItemId, { quantity: capacity });
      } catch (error) {
        console.error("Dish capacity sync failed:", error);
        result.failed += 1;
      }
    }
  } catch (error) {
    console.error("Kitchen sale failed:", error);
    result.failed += 1;
  }

  if (typeof window !== "undefined") window.dispatchEvent(new Event("inventoryUpdated"));
  return result;
}

/** Sets every dish's stock to what the pantry can make. Used by the Kitchen page. */
export async function syncDishCapacity(): Promise<number> {
  const recipes = readRecipes();
  if (recipes.length === 0) return 0;
  const items = await listInventory();
  const stock: KitchenStock = {};
  for (const it of items) stock[it.id] = it.quantity;
  const carry = readCarry();
  let changed = 0;
  for (const recipe of recipes) {
    if (stock[recipe.dishItemId] === undefined) continue;
    const capacity = dishCapacity(recipe, stock, carry);
    if (capacity === stock[recipe.dishItemId]) continue;
    await updateInventoryItem(recipe.dishItemId, { quantity: capacity });
    changed += 1;
  }
  if (changed > 0 && typeof window !== "undefined") window.dispatchEvent(new Event("inventoryUpdated"));
  return changed;
}
