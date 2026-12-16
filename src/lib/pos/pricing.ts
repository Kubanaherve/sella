/**
 * The one price and tax engine for the POS: scanner pill, cart, checkout,
 * receipt, PDF, thermal print and the dashboard all call `computeBill`.
 *
 * Money rules (same as the server RPC and RRA EBM):
 * - Amounts are whole Rwandan francs (integers). There is no float total.
 * - Shelf prices already include VAT (RRA: "Prices are tax-inclusive").
 *   VAT is therefore *shown*, never added on top, so the grand total equals
 *   what `create_sale_order` charges. Exclusive pricing is deliberately not
 *   offered: the server and the RRA VSDC both compute from inclusive prices.
 * - VAT per rate is taken on the rate total, as on the RRA receipt, and kept
 *   in centimes (integer) because RRA prints it to 2 decimals.
 * - A basket discount is spread over the lines in proportion to their value
 *   (largest remainder), so line nets always add up to the total.
 */
import { TAX_TYPES, type TaxType } from "../../../supabase/functions/_shared/rraFiscal";

export type TaxCode = TaxType;

export type LineSource = "camera" | "wedge" | "visual" | "manual" | "search" | "custom";

export type BillLine = {
  /** Stable key in the cart: product id, or a generated id for custom amounts. */
  key: string;
  kind: "product" | "custom";
  productId: string | null;
  name: string;
  /** Whole francs, VAT included. */
  unitPrice: number;
  /** Whole units. */
  quantity: number;
  taxType: TaxCode;
  sku?: string | null;
  barcode?: string | null;
  imageUrl?: string | null;
  /** Shelf stock when the line was added; the server re-checks on charge. */
  stock?: number | null;
  unit?: string | null;
  /** Description typed for a custom amount. */
  note?: string | null;
  source: LineSource;
  addedAt: string;
};

export type ComputedLine = BillLine & {
  gross: number;
  discount: number;
  net: number;
};

export type TaxRow = {
  code: TaxCode;
  label: string;
  rate: number;
  /** Whole francs (VAT included) charged at this rate. */
  taxable: number;
  /** VAT inside `taxable`, in centimes. */
  taxCents: number;
};

export type BillTotals = {
  lines: ComputedLine[];
  /** Total units: the number on the cart pill. */
  units: number;
  lineCount: number;
  /** Sum of line grosses before the basket discount. */
  subtotal: number;
  discount: number;
  /** What the customer pays. */
  total: number;
  /** Only rates with a non-zero amount, in A–D order. Empty when VAT is not shown. */
  taxes: TaxRow[];
  taxCents: number;
  vatShown: boolean;
};

export function toWhole(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n);
}

export function clampQuantity(q: unknown, max?: number | null): number {
  const n = Math.floor(Number(q) || 0);
  const lo = Math.max(0, n);
  return max != null && Number.isFinite(max) ? Math.min(lo, Math.max(0, Math.floor(max))) : lo;
}

/** Integer largest-remainder split of `discount` over `weights`. */
export function allocateWhole(weights: number[], amount: number): number[] {
  const total = weights.reduce((s, w) => s + Math.max(0, w), 0);
  const d = Math.max(0, Math.min(toWhole(amount), total));
  if (d === 0 || total === 0) return weights.map(() => 0);
  const exact = weights.map((w) => (Math.max(0, w) * d) / total);
  const base = exact.map((x) => Math.floor(x));
  let left = d - base.reduce((s, v) => s + v, 0);
  const order = exact
    .map((x, i) => ({ i, r: x - Math.floor(x) }))
    .sort((a, b) => b.r - a.r || weights[b.i] - weights[a.i] || a.i - b.i);
  for (const { i } of order) {
    if (left <= 0) break;
    base[i] += 1;
    left -= 1;
  }
  return base;
}

/** VAT inside an inclusive whole-franc amount, in centimes. */
export function includedTaxCents(amountWhole: number, ratePercent: number): number {
  if (!(ratePercent > 0) || !(amountWhole > 0)) return 0;
  return Math.round((amountWhole * 100 * ratePercent) / (100 + ratePercent));
}

export function computeBill(
  lines: readonly BillLine[],
  opts: { discount?: number; vatRegistered?: boolean } = {}
): BillTotals {
  const clean = lines
    .map((l) => ({
      ...l,
      unitPrice: Math.max(0, toWhole(l.unitPrice)),
      quantity: Math.max(0, Math.floor(Number(l.quantity) || 0)),
    }))
    .filter((l) => l.quantity > 0);
  const gross = clean.map((l) => l.unitPrice * l.quantity);
  const subtotal = gross.reduce((s, v) => s + v, 0);
  const discount = Math.max(0, Math.min(toWhole(opts.discount ?? 0), subtotal));
  const shares = allocateWhole(gross, discount);
  const computed: ComputedLine[] = clean.map((l, i) => ({
    ...l,
    gross: gross[i],
    discount: shares[i],
    net: gross[i] - shares[i],
  }));
  const total = subtotal - discount;

  const vatShown = Boolean(opts.vatRegistered);
  const taxes: TaxRow[] = [];
  if (vatShown) {
    const by = new Map<TaxCode, number>();
    for (const l of computed) by.set(l.taxType, (by.get(l.taxType) ?? 0) + l.net);
    for (const code of ["A", "B", "C", "D"] as TaxCode[]) {
      const taxable = by.get(code) ?? 0;
      if (!taxable) continue;
      const rate = TAX_TYPES[code].rate;
      taxes.push({ code, label: TAX_TYPES[code].name, rate, taxable, taxCents: includedTaxCents(taxable, rate) });
    }
  }
  return {
    lines: computed,
    units: computed.reduce((s, l) => s + l.quantity, 0),
    lineCount: computed.length,
    subtotal,
    discount,
    total,
    taxes,
    taxCents: taxes.reduce((s, t) => s + t.taxCents, 0),
    vatShown,
  };
}

/** "814.58" from 81458 centimes. */
export function centsToText(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const c = Math.abs(Math.round(cents));
  const whole = Math.floor(c / 100);
  return `${sign}${new Intl.NumberFormat("en-US").format(whole)}.${String(c % 100).padStart(2, "0")}`;
}

export type PayMethod = "cash" | "momo" | "airtel" | "card" | "credit";

export type Settlement = {
  paid: number;
  remaining: number;
  changeDue: number;
  cashTendered: number;
  status: "paid" | "partial" | "credit";
};

/**
 * What the bill settles to. Cash may be over-tendered (change); other methods
 * pay exactly the total. Credit pays `upfront` now (0 = all on credit).
 */
export function settle(total: number, method: PayMethod, amount?: number | null): Settlement {
  const t = Math.max(0, toWhole(total));
  if (method === "credit") {
    const up = Math.max(0, Math.min(toWhole(amount ?? 0), t));
    const remaining = t - up;
    return { paid: up, remaining, changeDue: 0, cashTendered: up, status: remaining === 0 ? "paid" : up > 0 ? "partial" : "credit" };
  }
  if (method === "cash") {
    const tendered = amount == null || amount === 0 ? t : Math.max(0, toWhole(amount));
    const paid = Math.min(tendered, t);
    const remaining = t - paid;
    return {
      paid,
      remaining,
      changeDue: Math.max(0, tendered - t),
      cashTendered: tendered,
      status: remaining === 0 ? "paid" : paid > 0 ? "partial" : "credit",
    };
  }
  return { paid: t, remaining: 0, changeDue: 0, cashTendered: 0, status: "paid" };
}
