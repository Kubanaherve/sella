/**
 * Today's till figures for the POS dashboard, from persisted sale rows only.
 * Business day = Kigali calendar day (UTC+2, no DST), the convention used by
 * every Sella report. "Change" compares today so far with yesterday up to the
 * same time of day, so a morning is never compared with a whole day.
 */

export type SaleRow = { debt_id: string | null; quantity: number; sale_price: number; created_at: string };
export type QueuedBill = { id: string; total: number; units: number; completed_at: string };

export type TodayMetrics = {
  total: number;
  bills: number;
  units: number;
  average: number;
  previousSameTime: number;
  /** Null when yesterday had no sales at this time (no meaningful percentage). */
  changePct: number | null;
};

const KIGALI_OFFSET_MS = 2 * 3600_000;

/** UTC instant of 00:00 Kigali on the day containing `now`. */
export function kigaliDayStart(now: Date): Date {
  const k = new Date(now.getTime() + KIGALI_OFFSET_MS);
  return new Date(Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), k.getUTCDate()) - KIGALI_OFFSET_MS);
}

export function computeTodayMetrics(
  rows: readonly SaleRow[],
  queued: readonly QueuedBill[],
  now = new Date()
): TodayMetrics {
  const todayStart = kigaliDayStart(now).getTime();
  const yStart = todayStart - 86_400_000;
  const yCut = now.getTime() - 86_400_000;
  const nowMs = now.getTime();

  let total = 0;
  let units = 0;
  let previousSameTime = 0;
  const billIds = new Set<string>();
  let looseRows = 0;
  for (const r of rows) {
    const t = new Date(r.created_at).getTime();
    if (!Number.isFinite(t)) continue;
    const amount = Math.round(Number(r.sale_price) || 0) * Math.max(0, Math.floor(Number(r.quantity) || 0));
    if (t >= todayStart && t <= nowMs + 60_000) {
      total += amount;
      units += Math.max(0, Math.floor(Number(r.quantity) || 0));
      if (r.debt_id) billIds.add(r.debt_id);
      else looseRows += 1;
    } else if (t >= yStart && t <= yCut) {
      previousSameTime += amount;
    }
  }
  // Bills recorded on this device that are still waiting to reach the server.
  for (const b of queued) {
    const t = new Date(b.completed_at).getTime();
    if (t >= todayStart) {
      total += Math.round(b.total);
      units += b.units;
      billIds.add(`queued:${b.id}`);
    }
  }
  const bills = billIds.size + looseRows;
  return {
    total,
    bills,
    units,
    average: bills ? Math.round(total / bills) : 0,
    previousSameTime,
    changePct: previousSameTime > 0 ? Math.round(((total - previousSameTime) / previousSameTime) * 1000) / 10 : null,
  };
}
