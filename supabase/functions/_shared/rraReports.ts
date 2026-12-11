/**
 * RRA CIS daily reports (Technical Specification of CIS for VSDC v1.0, §18–21).
 *
 * Pure TypeScript shared by the `rra-vsdc` function (Z report, stored and
 * numbered) and the app (X report and PLU report, read-only).
 * Figures come only from receipts the VSDC signed; pending ones are counted
 * as incomplete sales (§18.1.20).
 */

import { PAYMENT_TYPES, round2, TAX_TYPE_CODES, TAX_TYPES, type BuiltSaleLine, type ReceiptLabel, type TaxType } from "./rraFiscal.ts";

/** One row of fiscal_receipts, as stored. */
export type JournalReceipt = {
  receipt_label: ReceiptLabel;
  invc_no: number;
  status: "pending" | "signed";
  created_at: string;
  signed_at?: string | null;
  request: {
    totAmt?: number;
    totItemCnt?: number;
    pmtTyCd?: string;
    itemList?: BuiltSaleLine[];
  } & Partial<Record<`taxblAmt${TaxType}` | `taxAmt${TaxType}`, number>>;
};

type TaxBlock = Record<TaxType, number>;
const zeroTax = (): TaxBlock => ({ A: 0, B: 0, C: 0, D: 0 });

export type ReceiptGroup = {
  count: number;
  amount: number;
  items: number;
  discounts: number;
  taxable: TaxBlock;
  tax: TaxBlock;
  /** Amount per RRA payment type code (§4.10). */
  byPayment: Record<string, number>;
};

const emptyGroup = (): ReceiptGroup => ({ count: 0, amount: 0, items: 0, discounts: 0, taxable: zeroTax(), tax: zeroTax(), byPayment: {} });

export type DailyReport = {
  kind: "X" | "Z";
  /** Z report number; X reports are not numbered. */
  zNo: number | null;
  tradeName: string;
  tin: string;
  mrcNo: string;
  cisVersion: string;
  generatedAt: string;
  /** From the end of the previous Z report (null = from the first receipt). */
  periodStart: string | null;
  periodEnd: string;
  ns: ReceiptGroup;
  nr: ReceiptGroup;
  copies: { count: number; amount: number };
  training: { count: number; amount: number };
  proforma: { count: number; amount: number };
  /** SELLA keeps no cash float in the CIS, so the opening deposit is 0. */
  openingDeposit: number;
  /** Other registrations that reduced the day's sales (§18.1.19): none besides refunds and discounts. */
  otherReductions: number;
  incomplete: number;
  firstInvcNo: number | null;
  lastInvcNo: number | null;
};

function addTo(g: ReceiptGroup, r: JournalReceipt) {
  const q = r.request ?? {};
  g.count += 1;
  g.amount = round2(g.amount + (Number(q.totAmt) || 0));
  g.items += Number(q.totItemCnt ?? q.itemList?.length ?? 0) || 0;
  g.discounts = round2(g.discounts + (q.itemList ?? []).reduce((s, l) => s + (Number(l.dcAmt) || 0), 0));
  for (const t of TAX_TYPE_CODES) {
    g.taxable[t] = round2(g.taxable[t] + (Number(q[`taxblAmt${t}`]) || 0));
    g.tax[t] = round2(g.tax[t] + (Number(q[`taxAmt${t}`]) || 0));
  }
  const pay = q.pmtTyCd && q.pmtTyCd in PAYMENT_TYPES ? q.pmtTyCd : "07";
  g.byPayment[pay] = round2((g.byPayment[pay] ?? 0) + (Number(q.totAmt) || 0));
}

/**
 * X report (§18) or Z report (§19) for every receipt since the end of the
 * previous Z report. When no Z report was made yet, it covers everything (§20).
 */
export function buildDailyReport(p: {
  kind: "X" | "Z";
  zNo?: number | null;
  receipts: JournalReceipt[];
  since: string | null;
  now: Date;
  device: { tradeName?: string | null; tin: string; mrcNo?: string | null };
  cisVersion: string;
}): DailyReport {
  const after = p.since ? new Date(p.since).getTime() : -Infinity;
  const end = p.now.getTime();
  const inPeriod = p.receipts.filter((r) => {
    const t = new Date(r.signed_at || r.created_at).getTime();
    return t > after && t <= end;
  });
  const report: DailyReport = {
    kind: p.kind,
    zNo: p.kind === "Z" ? p.zNo ?? null : null,
    tradeName: p.device.tradeName || "",
    tin: p.device.tin,
    mrcNo: p.device.mrcNo || "",
    cisVersion: p.cisVersion,
    generatedAt: p.now.toISOString(),
    periodStart: p.since,
    periodEnd: p.now.toISOString(),
    ns: emptyGroup(),
    nr: emptyGroup(),
    copies: { count: 0, amount: 0 },
    training: { count: 0, amount: 0 },
    proforma: { count: 0, amount: 0 },
    openingDeposit: 0,
    otherReductions: 0,
    incomplete: 0,
    firstInvcNo: null,
    lastInvcNo: null,
  };
  for (const r of inPeriod) {
    if (r.status !== "signed") {
      if (r.receipt_label === "NS") report.incomplete += 1;
      continue;
    }
    const amount = Number(r.request?.totAmt) || 0;
    if (r.receipt_label === "NS") addTo(report.ns, r);
    else if (r.receipt_label === "NR") addTo(report.nr, r);
    else if (r.receipt_label === "CS" || r.receipt_label === "CR") {
      report.copies.count += 1;
      report.copies.amount = round2(report.copies.amount + amount);
    } else if (r.receipt_label === "TS" || r.receipt_label === "TR") {
      report.training.count += 1;
      report.training.amount = round2(report.training.amount + amount);
    } else if (r.receipt_label === "PS") {
      report.proforma.count += 1;
      report.proforma.amount = round2(report.proforma.amount + amount);
    }
    const n = Number(r.invc_no);
    if (n > 0) {
      report.firstInvcNo = report.firstInvcNo === null ? n : Math.min(report.firstInvcNo, n);
      report.lastInvcNo = report.lastInvcNo === null ? n : Math.max(report.lastInvcNo, n);
    }
  }
  return report;
}

export type PluRow = {
  itemCd: string;
  itemNm: string;
  unitPrice: number;
  taxTyCd: TaxType;
  taxRate: number;
  qtySold: number;
  amount: number;
  /** null when the product is a service or no longer in stock records. */
  remaining: number | null;
};

export type PluReport = {
  tradeName: string;
  tin: string;
  cisVersion: string;
  from: string;
  to: string;
  generatedAt: string;
  rows: PluRow[];
};

/** PLU report (§21): per item, quantity and amount sold (sales minus refunds) in the interval, and stock left. */
export function buildPluReport(p: {
  receipts: JournalReceipt[];
  from: Date;
  to: Date;
  now: Date;
  stock: { rra_item_code: string | null; quantity: number; rra_product_type?: string | null }[];
  device: { tradeName?: string | null; tin: string };
  cisVersion: string;
}): PluReport {
  const rows = new Map<string, PluRow>();
  const from = p.from.getTime();
  const to = p.to.getTime();
  for (const r of p.receipts) {
    if (r.status !== "signed" || (r.receipt_label !== "NS" && r.receipt_label !== "NR")) continue;
    const t = new Date(r.signed_at || r.created_at).getTime();
    if (t < from || t > to) continue;
    const sign = r.receipt_label === "NR" ? -1 : 1;
    for (const l of r.request?.itemList ?? []) {
      const row = rows.get(l.itemCd) ?? {
        itemCd: l.itemCd,
        itemNm: l.itemNm,
        unitPrice: l.prc,
        taxTyCd: l.taxTyCd,
        taxRate: TAX_TYPES[l.taxTyCd]?.rate ?? 0,
        qtySold: 0,
        amount: 0,
        remaining: null,
      };
      row.qtySold = round2(row.qtySold + sign * l.qty);
      row.amount = round2(row.amount + sign * l.totAmt);
      row.unitPrice = l.prc;
      rows.set(l.itemCd, row);
    }
  }
  const stock = new Map(p.stock.filter((s) => s.rra_item_code).map((s) => [s.rra_item_code as string, s]));
  for (const row of rows.values()) {
    const s = stock.get(row.itemCd);
    row.remaining = s && s.rra_product_type !== "3" ? Number(s.quantity) || 0 : null;
  }
  return {
    tradeName: p.device.tradeName || "",
    tin: p.device.tin,
    cisVersion: p.cisVersion,
    from: p.from.toISOString(),
    to: p.to.toISOString(),
    generatedAt: p.now.toISOString(),
    rows: [...rows.values()].sort((a, b) => a.itemNm.localeCompare(b.itemNm)),
  };
}
