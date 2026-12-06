import QRCode from "qrcode";
import { isWalkInClient } from "@/lib/kinyarwanda";
import { lineTotal, toRwf } from "@/lib/money";
import { labelMethod, type ReceiptData } from "@/lib/receipt";
import { ui } from "@/lib/uiLang";

/**
 * Content of the 80 mm thermal receipt, shared by the PDF (lib/receiptPdf.ts)
 * and the on-screen paper (components/sale/ReceiptPrinter.tsx) so both print
 * the same rows in the same order.
 */

export type ThermalRow = { label: string; value: string };
export type ThermalItem = { name: string; priceQty: string; amount: string };

export type ThermalReceiptContent = {
  title: string;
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

  const items: ThermalItem[] = data.lines.map((l) => ({
    name: l.name,
    priceQty: `${rwf(l.unitPrice)}   X ${qty(l.quantity)}`,
    amount: rwf(lineTotal(l.unitPrice, l.quantity)),
  }));

  const units = data.lines.reduce((sum, l) => sum + l.quantity, 0);
  const discount = toRwf(data.discountAmount ?? 0);
  const payments = data.payments.filter((p) => toRwf(p.amount) > 0);
  const paidIn = payments.reduce((sum, p) => sum + toRwf(p.amount), 0);

  const totals: ThermalRow[] = [{ label: ui("Umubare w'ibicuruzwa", "Items Number"), value: String(units) }];
  if (discount > 0) {
    totals.push({ label: ui("Igiteranyo", "Subtotal"), value: rwf(toRwf(data.total) + discount) });
    totals.push({ label: ui("Igabanyirizwa", "Discount"), value: `-${rwf(discount)}` });
  }
  if (discount > 0 || paidIn !== toRwf(data.total)) {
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

  const qrText = [
    data.shopName.trim(),
    `${ui("Resi", "Receipt")} ${data.receiptNumber}`,
    stamp(data.createdAt),
    `${ui("Yose hamwe", "Total")} ${rwf(data.total)}`,
    `${ui("Yishyuwe", "Paid")} ${rwf(data.paid)}`,
    toRwf(data.remaining) > 0 ? `${ui("Asigaye", "Balance")} ${rwf(data.remaining)}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const notes = brand?.footerLines.length ? [...brand.footerLines] : data.thankYouMessage?.trim() ? [data.thankYouMessage.trim()] : [];
  if (data.queuedOffline) notes.push(ui("Yabitswe nta interineti · izahuzwa", "Saved offline · will sync"));

  return {
    title: (data.shopName.trim() || "Shop").toUpperCase(),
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
