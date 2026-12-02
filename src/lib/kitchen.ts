import { KITCHEN_UNITS } from "@/lib/inventoryUnits";

/**
 * Kitchen & Recipe auto-deduction (Pro).
 *
 * A recipe says how much of each ingredient one portion of a dish uses.
 * Stock is whole numbers (1 crate, 1 kg, 1 bottle), but a portion often uses a
 * fraction (0.25 kg). The carry ledger keeps the fraction owed so nothing is
 * lost to rounding: stock drops by a whole unit only when a whole unit has
 * been used up, and the dish capacity always reflects what is really left.
 */

export type RecipeIngredient = {
  itemId: string;
  /** Amount used by ONE portion, in the ingredient's own unit. */
  perPortion: number;
};

export type Recipe = {
  id: string;
  /** Inventory item that the cashier sells at checkout. */
  dishItemId: string;
  dishName: string;
  ingredients: RecipeIngredient[];
};

export type CarryLedger = Record<string, number>;

export type KitchenStock = Record<string, number>;

export const RECIPES_STORAGE_KEY = "sella_kitchen_recipes";
export const CARRY_STORAGE_KEY = "sella_kitchen_carry";
export const PENDING_STORAGE_KEY = "sella_kitchen_pending";
export const RECIPES_SETTING_KEY = "sella_kitchen_recipes";
export const MAX_INGREDIENTS = 30;

const EPS = 1e-9;

/** Units a kitchen can use. 17 units: every shop unit except length, area and pairs. */
export const KITCHEN_UNIT_VALUES: readonly string[] = KITCHEN_UNITS.map((u) => u.value);

export function isKitchenUnit(unit: string | null | undefined): boolean {
  return KITCHEN_UNIT_VALUES.includes((unit || "pcs").toLowerCase());
}

/** Rounds away binary noise (0.1 + 0.2) without hiding real amounts. */
function tidy(n: number): number {
  return Math.round(n * 1e6) / 1e6;
}

export function sanitizePerPortion(value: unknown): number {
  const n = typeof value === "number" ? value : Number(String(value ?? "").replace(",", "."));
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(tidy(n), 100000);
}

export function sanitizeRecipes(raw: unknown): Recipe[] {
  if (!Array.isArray(raw)) return [];
  const out: Recipe[] = [];
  const dishes = new Set<string>();
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const r = entry as Partial<Recipe>;
    const dishItemId = typeof r.dishItemId === "string" ? r.dishItemId : "";
    if (!dishItemId || dishes.has(dishItemId)) continue;
    const seen = new Set<string>();
    const ingredients: RecipeIngredient[] = [];
    for (const ing of Array.isArray(r.ingredients) ? r.ingredients : []) {
      const itemId = typeof ing?.itemId === "string" ? ing.itemId : "";
      const perPortion = sanitizePerPortion(ing?.perPortion);
      if (!itemId || itemId === dishItemId || seen.has(itemId) || perPortion <= 0) continue;
      seen.add(itemId);
      ingredients.push({ itemId, perPortion });
      if (ingredients.length >= MAX_INGREDIENTS) break;
    }
    if (ingredients.length === 0) continue;
    dishes.add(dishItemId);
    out.push({
      id: typeof r.id === "string" && r.id ? r.id : `rcp-${dishItemId}`,
      dishItemId,
      dishName: String(r.dishName || "").slice(0, 120),
      ingredients,
    });
  }
  return out;
}

export function sanitizeCarry(raw: unknown): CarryLedger {
  const out: CarryLedger = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    const n = Number(v);
    if (Number.isFinite(n) && n > EPS && n < 1) out[id] = tidy(n);
  }
  return out;
}

/** Portions that can be made from what is on the shelf right now. */
export function dishCapacity(recipe: Recipe, stock: KitchenStock, carry: CarryLedger): number {
  let capacity = Number.POSITIVE_INFINITY;
  for (const ing of recipe.ingredients) {
    const onHand = Math.max(0, Math.floor(stock[ing.itemId] ?? 0));
    const available = onHand - (carry[ing.itemId] || 0);
    const portions = Math.floor((available + EPS) / ing.perPortion);
    capacity = Math.min(capacity, Math.max(0, portions));
  }
  return Number.isFinite(capacity) ? capacity : 0;
}

export type SoldDish = { itemId: string; quantity: number };

export type DeductionPlan = {
  /** Whole units to take off each ingredient's stock. */
  deductions: Record<string, number>;
  /** Fractions still owed after this sale. */
  carry: CarryLedger;
  /** Recipes that were used. */
  usedRecipeIds: string[];
};

/**
 * What a sale of cooked dishes takes out of the pantry.
 * Pure: the caller applies `deductions` to stock and stores `carry`.
 */
export function planDeduction(recipes: Recipe[], sold: SoldDish[], carry: CarryLedger): DeductionPlan {
  const byDish = new Map(recipes.map((r) => [r.dishItemId, r]));
  const owed: Record<string, number> = { ...carry };
  const used = new Set<string>();

  for (const line of sold) {
    const recipe = byDish.get(line.itemId);
    const qty = Math.max(0, Math.floor(Number(line.quantity) || 0));
    if (!recipe || qty <= 0) continue;
    used.add(recipe.id);
    for (const ing of recipe.ingredients) {
      owed[ing.itemId] = tidy((owed[ing.itemId] || 0) + ing.perPortion * qty);
    }
  }

  const deductions: Record<string, number> = {};
  const nextCarry: CarryLedger = {};
  for (const [id, amount] of Object.entries(owed)) {
    const whole = Math.floor(amount + EPS);
    const rest = tidy(amount - whole);
    if (whole > 0) deductions[id] = whole;
    if (rest > EPS) nextCarry[id] = rest;
  }
  return { deductions, carry: nextCarry, usedRecipeIds: Array.from(used) };
}

/** Item ids that appear in any recipe, so the app knows which stock changes matter. */
export function kitchenItemIds(recipes: Recipe[]): Set<string> {
  const ids = new Set<string>();
  for (const r of recipes) {
    ids.add(r.dishItemId);
    for (const i of r.ingredients) ids.add(i.itemId);
  }
  return ids;
}

export function readRecipes(): Recipe[] {
  try {
    return sanitizeRecipes(JSON.parse(localStorage.getItem(RECIPES_STORAGE_KEY) || "[]"));
  } catch {
    return [];
  }
}

export function writeRecipes(recipes: Recipe[]): Recipe[] {
  const clean = sanitizeRecipes(recipes);
  try {
    localStorage.setItem(RECIPES_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    /* storage full or blocked: the in-memory copy still works for this session */
  }
  return clean;
}

export function hasStoredRecipes(): boolean {
  try {
    return localStorage.getItem(RECIPES_STORAGE_KEY) !== null;
  } catch {
    return false;
  }
}

export function readCarry(): CarryLedger {
  try {
    return sanitizeCarry(JSON.parse(localStorage.getItem(CARRY_STORAGE_KEY) || "{}"));
  } catch {
    return {};
  }
}

export function writeCarry(carry: CarryLedger): void {
  try {
    localStorage.setItem(CARRY_STORAGE_KEY, JSON.stringify(sanitizeCarry(carry)));
  } catch {
    /* ignore */
  }
}

/** Whole units that could not be taken off stock (offline). Retried on the next kitchen sale. */
export function readPending(): Record<string, number> {
  const out: Record<string, number> = {};
  try {
    const raw = JSON.parse(localStorage.getItem(PENDING_STORAGE_KEY) || "{}") as Record<string, unknown>;
    for (const [id, v] of Object.entries(raw)) {
      const n = Math.floor(Number(v));
      if (Number.isFinite(n) && n > 0) out[id] = n;
    }
  } catch {
    /* ignore */
  }
  return out;
}

export function writePending(pending: Record<string, number>): void {
  try {
    localStorage.setItem(PENDING_STORAGE_KEY, JSON.stringify(pending));
  } catch {
    /* ignore */
  }
}
