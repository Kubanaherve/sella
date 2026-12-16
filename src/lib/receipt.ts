import { formatCurrency, isWalkInClient } from "@/lib/kinyarwanda";
import type { PaymentMethod } from "@/db/types";
import { toRwf } from "@/lib/money";
import type { ReceiptBranding } from "@/lib/receiptBranding";
import type { FiscalReceiptInfo } from "../../supabase/functions/_shared/rraFiscal";

export type ReceiptLine = {
  name: string;
  quantity: number;
  unitPrice: number;
};

export type ReceiptPayment = {
  method: PaymentMethod;
  amount: number;
  referenceNumber?: string | null;
};

export type ReceiptData = {
  shopName: string;
  shopPhone?: string | null;
  shopEmail?: string | null;
  shopAddress?: string | null;
  /** Who made the sale: the cashier, or the owner when they sold it themselves. */
  servedBy?: string | null;
  receiptNumber: string;
  createdAt: string;
  customerName: string;
  customerPhone?: string | null;
  lines: ReceiptLine[];
  discountAmount?: number;
  total: number;
  paid: number;
  remaining: number;
  payments: ReceiptPayment[];
  thankYouMessage?: string;
  paymentStatus: "paid" | "credit" | "partial";
  changeDue?: number;
  /** Cash handed to the cashier, including the part returned as change. */
  cashTendered?: number;
  queuedOffline?: boolean;
  /** The recorded sale (debt id), used to fiscalise it with RRA. */
  saleId?: string | null;
  /** Shop TIN printed in the receipt header. */
  shopTin?: string | null;
  /** RRA EBM data returned by the VSDC for this sale. Only set from a real VSDC response. */
  fiscal?: FiscalReceiptInfo | null;
  /** Official RRA QR text built from `fiscal`. */
  fiscalQr?: string | null;
  /** Sella Pro: custom header, footer, and company stamp. Omitted for Normal shops. */
  branding?: ReceiptBranding | null;
  /**
   * VAT included in the prices, per RRA tax type (POS till, VAT-registered shops).
   * Ignored when `fiscal` is set: the VSDC's own tax rows are printed instead.
   */
  taxes?: Array<{ label: string; rate: number; taxable: number; taxCents: number }>;
};

/** Deterministic accent from shop name (not a trademark claim). */
export function shopAccentFromName(name: string): string {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  const hues = [210, 195, 168, 152, 24, 340];
  const hue = hues[h % hues.length];
  return `hsl(${hue} 55% 38%)`;
}

export function shopInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "S";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export function buildWhatsAppReceiptMessage(data: ReceiptData): string {
  const lines = data.lines
    .map(
      (l) =>
        `${l.quantity} × ${l.name} — ${formatCurrency(toRwf(l.unitPrice) * l.quantity)}`
    )
    .join("\n");
  const pays = data.payments
    .map(
      (p) =>
        `${labelMethod(p.method)}: ${formatCurrency(p.amount)}${
          p.referenceNumber ? ` (Ref ${p.referenceNumber})` : ""
        }`
    )
    .join("\n");

  return [
    isWalkInClient(data.customerName) ? "Hello!" : `Hello ${data.customerName.trim()}!`,
    "",
    `Thank you for shopping at ${data.shopName}.`,
    "",
    "Purchase summary:",
    lines || "—",
    data.discountAmount
      ? `\nDiscount: -${formatCurrency(data.discountAmount)}`
      : "",
    "",
    `Total: ${formatCurrency(data.total)}`,
    "",
    "Payment received:",
    pays || "None yet (credit)",
    "",
    `Outstanding balance: ${formatCurrency(data.remaining)}`,
    data.cashTendered && data.cashTendered > 0
      ? `Cash tendered: ${formatCurrency(data.cashTendered)}`
      : "",
    data.changeDue && data.changeDue > 0
      ? `Change: ${formatCurrency(data.changeDue)}`
      : "",
    `Receipt: ${data.receiptNumber}`,
    "",
    data.thankYouMessage || "Thank you for choosing us!",
  ]
    .filter((x) => x !== "")
    .join("\n");
}

export function labelMethod(m: PaymentMethod): string {
  switch (m) {
    case "momo":
      return "MTN MoMo";
    case "airtel":
      return "Airtel Money";
    case "bank":
      return "Bank";
    case "card":
      return "Card";
    default:
      return "Cash";
  }
}

async function buildReceiptDoc(data: ReceiptData) {
  const { buildShopReceiptPdf } = await import("@/lib/receiptPdf");
  return buildShopReceiptPdf(data);
}

/** The shop receipt PDF: shop name, client, items, totals, payment. */
export async function downloadReceiptPdf(data: ReceiptData): Promise<string> {
  const filename = `sella-receipt-${data.receiptNumber}.pdf`;
  const doc = await buildReceiptDoc(data);
  if (typeof document !== "undefined") {
    const { savePdfBlob } = await import("@/lib/sharePdf");
    savePdfBlob(doc.output("blob"), filename);
  } else {
    doc.save(filename);
  }
  return filename;
}

export async function receiptPdfBlob(data: ReceiptData): Promise<Blob> {
  const doc = await buildReceiptDoc(data);
  return doc.output("blob");
}
