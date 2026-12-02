import type { InventoryItem } from "@/db/types";

export const SLOW_MOVER_DAYS = 30;
const DAY_MS = 86_400_000;

/** ISO timestamp for the start of the slow-mover window. */
export function slowMoverCutoffIso(now = new Date(), days = SLOW_MOVER_DAYS): string {
  return new Date(now.getTime() - days * DAY_MS).toISOString();
}

/**
 * Slow mover: still in stock, bought more than `days` ago, and not sold in
 * the last `days` days. A freshly added item is never flagged.
 */
export function isSlowMover(
  item: Pick<InventoryItem, "id" | "quantity" | "date_bought">,
  soldRecently: ReadonlySet<string>,
  now = new Date(),
  days = SLOW_MOVER_DAYS
): boolean {
  if (item.quantity <= 0) return false;
  if (soldRecently.has(item.id)) return false;
  const bought = new Date(item.date_bought.length === 10 ? `${item.date_bought}T12:00:00` : item.date_bought);
  if (Number.isNaN(bought.getTime())) return false;
  return now.getTime() - bought.getTime() >= days * DAY_MS;
}
