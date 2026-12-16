import QRCode from "qrcode";
import { isWalkInClient } from "@/lib/kinyarwanda";
import { lineTotal, toRwf } from "@/lib/money";
import { labelMethod, type ReceiptData } from "@/lib/receipt";
import { ui } from "@/lib/uiLang";
import {
  groupOfFour,
  isRefundLabel,
  NOT_OFFICIAL_RECEIPT,
  receiptCounter,
  receiptDesignation,
  splitVsdcDateTime,
  TAX_TYPE_CODES,
  TAX_TYPES,
} from "../../supabase/functions/_shared/rraFiscal";

/**
 * Content of the 80 mm thermal receipt, shared by the PDF (lib/receiptPdf.ts)
 * and the on-screen paper (components/sale/ReceiptPrinter.tsx) so both print
 * the same rows in the same order.
 */

export type ThermalRow = { label: string; value: string };
export type ThermalItem = { name: string; priceQty: string; amount: string };

/** RRA EBM part of the receipt (CIS spec 7.21–7.25, 11). */
export type ThermalFiscal = {
  /** "TIN: 000000000" under the shop name. */
  tinLine: string;
  /** COPY / TRAINING / PROFORMA banner, null for normal receipts. */
  designation: string | null;
  taxRows: ThermalRow[];
  sdcTitle: string;
  sdcRows: ThermalRow[];
  internalData: string;
  signature: string;
  cisRows: ThermalRow[];
  notOfficial: string | null;
  /** Refund receipts (NR, CR, TR): title, the original receipt and the approval notice (CIS spec 14.1). */
  refund: { title: string; reference: ThermalRow; notice: string } | null;
};

/** RRA refund receipts show every amount as negative (CIS spec 14). */
function negative(value: string): string {
  return value.startsWith("RWF") ? `-${value}` : value;
}

export type ThermalReceiptContent = {
  title: string;
  fiscal?: ThermalFiscal;
  headline?: string;
  shop: ThermalRow[];
  client: ThermalRow[];
  items: ThermalItem[];
  totals: ThermalRow[];
  qrText: string;
  servedBy?: string;
  notes: string[];
};

export function rwf(amount: number): string {
  return `RWF ${toRwf(amount).toLocaleString("en-US")}`;
}

function qty(q: number): string {
  return Number.isInteger(q) ? q.toFixed(1) : String(q);
}

function stamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function thermalReceiptContent(
  data: ReceiptData,
  brand?: { headline?: string; footerLines: string[] } | null
): ThermalReceiptContent {
  const na = "N/A";
  const walkIn = !data.customerName.trim() || isWalkInClient(data.customerName);

  const shop: ThermalRow[] = [
    { label: ui("Itariki", "Date"), value: stamp(data.createdAt) },
    { label: ui("Resi No.", "Receipt No."), value: data.receiptNumber },
  ];
  if (data.shopAddress?.trim()) shop.push({ label: ui("Aderesi", "Address"), value: data.shopAddress.trim() });
  if (data.shopPhone?.trim()) shop.push({ label: ui("Telefone", "Phone"), value: data.shopPhone.trim() });

  const client: ThermalRow[] = [
    { label: ui("Umukiriya", "Client Name"), value: walkIn ? na : data.customerName.trim() },
    { label: ui("Telefone y'umukiriya", "Client Phone"), value: data.customerPhone?.trim() || na },
  ];

  const f = data.fiscal ?? null;
  const items: ThermalItem[] = data.lines.map((l, i) => ({
    name: l.name,
    priceQty: `${rwf(l.unitPrice)}   X ${qty(l.quantity)}`,
    amount: `${rwf(lineTotal(l.unitPrice, l.quantity))}${f?.lineTaxTypes[i] ? ` ${f.lineTaxTypes[i]}` : ""}`,
  }));

  const units = data.lines.reduce((sum, l) => sum + l.quantity, 0);
  const discount = toRwf(data.discountAmount ?? 0);
  const payments = data.payments.filter((p) => toRwf(p.amount) > 0);
  const paidIn = payments.reduce((sum, p) => sum + toRwf(p.amount), 0);

  // RRA counts receipt lines (CIS requirement 52); a plain receipt counts units sold.
  const itemCount = f ? (f.itemCount ?? data.lines.length) : units;
  const totals: ThermalRow[] = [{ label: ui("Umubare w'ibicuruzwa", "Items Number"), value: String(itemCount) }];
  if (discount > 0) {
    totals.push({ label: ui("Igiteranyo", "Subtotal"), value: rwf(toRwf(data.total) + discount) });
    totals.push({ label: ui("Igabanyirizwa", "Discount"), value: `-${rwf(discount)}` });
  }
  // Fiscal receipts always print TOTAL (CIS spec 13.1).
  if (data.fiscal || discount > 0 || paidIn !== toRwf(data.total)) {
    totals.push({ label: ui("Yose hamwe", "Total"), value: rwf(data.total) });
  }
  for (const p of payments) {
    const label = p.referenceNumber ? `${labelMethod(p.method)} (${p.referenceNumber})` : labelMethod(p.method);
    totals.push({ label, value: rwf(p.amount) });
  }
  if (data.cashTendered && data.changeDue && data.changeDue > 0) {
    totals.push({ label: ui("Amafaranga yatanzwe", "Cash given"), value: rwf(data.cashTendered) });
  }
  if (data.changeDue && data.changeDue > 0) totals.push({ label: ui("Garura", "Change"), value: rwf(data.changeDue) });
  if (toRwf(data.remaining) > 0) {
    totals.push({ label: ui("Asigaye kwishyurwa", "Balance due"), value: rwf(data.remaining) });
  }

  const fiscal = f ? fiscalPart(data, f) : undefined;
  if (!fiscal && data.taxes?.length) {
    // Prices include VAT: show what part of the total is tax, never add it.
    if (!totals.some((r) => r.label === ui("Yose hamwe", "Total"))) {
      totals.splice(1 + (discount > 0 ? 2 : 0), 0, { label: ui("Yose hamwe", "Total"), value: rwf(data.total) });
    }
    const at = totals.findIndex((r) => r.label === ui("Yose hamwe", "Total"));
    const rows: ThermalRow[] = [];
    for (const t of data.taxes) {
      rows.push({ label: `Total ${t.label}`, value: rwf(t.taxable) });
      if (t.rate > 0) rows.push({ label: `VAT ${t.label} (incl.)`, value: (t.taxCents / 100).toFixed(2) });
    }
    totals.splice(at + 1, 0, ...rows);
  }
  if (fiscal) {
    const at = totals.findIndex((r) => r.label === ui("Yose hamwe", "Total"));
    totals.splice(at + 1, 0, ...fiscal.taxRows);
  }
  if (fiscal?.refund) {
    for (const item of items) item.amount = negative(item.amount);
    for (const row of totals) row.value = negative(row.value);
  }

  const qrText = fiscal && data.fiscalQr ? data.fiscalQr : [
    data.shopName.trim(),
    `${ui("Resi", "Receipt")} ${data.receiptNumber}`,
    stamp(data.createdAt),
    `${ui("Yose hamwe", "Total")} ${rwf(data.total)}`,
    // Training and proforma receipts record no payment: say what they are instead.
    fiscal?.designation && fiscal.designation !== "COPY" ? `${fiscal.designation} · ${NOT_OFFICIAL_RECEIPT}` : `${ui("Yishyuwe", "Paid")} ${rwf(data.paid)}`,
    toRwf(data.remaining) > 0 ? `${ui("Asigaye", "Balance")} ${rwf(data.remaining)}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const notes = brand?.footerLines.length ? [...brand.footerLines] : data.thankYouMessage?.trim() ? [data.thankYouMessage.trim()] : [];
  if (data.queuedOffline) notes.push(ui("Yabitswe nta interineti · izahuzwa", "Saved offline · will sync"));

  return {
    title: (data.shopName.trim() || "Shop").toUpperCase(),
    fiscal,
    headline: brand?.headline || undefined,
    shop,
    client,
    items,
    totals,
    qrText,
    servedBy: data.servedBy?.trim() || undefined,
    notes,
  };
}

function money2(n: number): string {
  return `RWF ${Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** Tax totals, SDC information and CIS footer, laid out as on the RRA sample receipt (CIS spec 13.1). */
function fiscalPart(data: ReceiptData, f: NonNullable<ReceiptData["fiscal"]>): ThermalFiscal {
  const taxRows: ThermalRow[] = [];
  for (const t of TAX_TYPE_CODES) {
    const row = f.taxes?.[t];
    if (!row) continue;
    // Rates above zero always print; zero-rate labels only when used (CIS spec 7.22–7.23).
    if (row.rate > 0 || row.taxable > 0) taxRows.push({ label: `TOTAL ${TAX_TYPES[t].name}`, value: money2(row.taxable) });
  }
  for (const t of TAX_TYPE_CODES) {
    const row = f.taxes?.[t];
    if (row && row.rate > 0) taxRows.push({ label: `TOTAL TAX ${t}`, value: money2(row.tax) });
  }
  taxRows.push({ label: "TOTAL TAX", value: money2(f.totalTax) });

  const when = splitVsdcDateTime(f.vsdcRcptPbctDate);
  const sdcRows: ThermalRow[] = [
    { label: "Date", value: when ? `${when.date}  ${when.time}` : f.vsdcRcptPbctDate },
    { label: "SDC ID", value: f.sdcId },
    { label: "Receipt Number", value: receiptCounter(f.rcptNo, f.totRcptNo, f.label) },
  ];
  const cisRows: ThermalRow[] = [
    { label: "Receipt Number", value: String(f.invcNo) },
    { label: "Date", value: stamp(data.createdAt) },
    { label: "MRC", value: f.mrcNo },
    // RRA: the CIS version must be printed on every receipt.
    { label: "CIS Version", value: CIS_VERSION },
  ];
  if (f.customerTin) cisRows.unshift({ label: "Client TIN", value: f.customerTin });
  const designation = receiptDesignation(f.label);
  const refund = isRefundLabel(f.label)
    ? {
        title: "REFUND",
        reference: { label: "REF. NORMAL RECEIPT#:", value: String(f.orgRcptNo ?? f.orgInvcNo ?? "") },
        notice: "REFUND IS APPROVED ONLY FOR ORIGINAL SALES RECEIPT",
      }
    : null;
  if (f.purchaseCode) cisRows.push({ label: "Purchase Code", value: f.purchaseCode });
  return {
    refund,
    tinLine: `TIN: ${f.tin}`,
    designation,
    taxRows,
    sdcTitle: "SDC INFORMATION",
    sdcRows,
    // Training and proforma receipts carry no internal data or signature (CIS spec 6.3.6).
    internalData: f.intrlData ? groupOfFour(f.intrlData) : "",
    signature: f.rcptSign ? groupOfFour(f.rcptSign) : "",
    cisRows,
    notOfficial: designation ? NOT_OFFICIAL_RECEIPT : null,
  };
}

/** Software name and version printed on every fiscal receipt. Keep in step with package.json. */
export const CIS_VERSION = "SELLA 1.2.0";

/** Printable width of the 80 mm roll, in mm. */
export const THERMAL_INNER_MM = 70;

/** Shop-name size in points: 20 pt like the reference, shrunk to 14 pt to stay on one line if it can. */
export function titleFontPt(widthMmAt1pt: number): number {
  if (!(widthMmAt1pt > 0)) return 20;
  return Math.max(14, Math.min(20, Math.floor((THERMAL_INNER_MM / widthMmAt1pt) * 2) / 2));
}

/** Dark modules of the receipt QR code, row by row. */
export function qrModules(text: string): { size: number; dark: (row: number, col: number) => boolean } {
  const qr = QRCode.create(text, { errorCorrectionLevel: "M" });
  const { size, data } = qr.modules;
  return { size, dark: (row, col) => !!data[row * size + col] };
}
