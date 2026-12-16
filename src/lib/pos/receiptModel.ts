/**
 * One receipt model from a completed till bill, rendered three ways:
 * on screen (ReceiptScreen), ESC/POS bytes (thermal printer), and the
 * existing shop receipt PDF (`ReceiptData`). All numbers come from the
 * bill's frozen `totals` snapshot, so every copy agrees.
 */
import type { ReceiptData } from "@/lib/receipt";
import type { PosBill } from "@/services/pos/posStore";
import { centsToText, type BillTotals, type PayMethod } from "@/lib/pos/pricing";
import { EscPos, twoCols, wrap, type PaperWidth } from "@/lib/pos/escpos";

export type ShopHeader = {
  name: string;
  phone?: string | null;
  address?: string | null;
  tin?: string | null;
  email?: string | null;
};

export type ReceiptQr = { kind: "payment" | "fiscal"; payload: string; caption: string };

export type ReceiptModel = {
  shop: ShopHeader;
  invoiceNo: string;
  /** Server receipt number when it differs from the till's (older server). */
  serverNo: string | null;
  issuedAt: string;
  cashier: string | null;
  customer: { name: string; phone: string | null } | null;
  totals: BillTotals;
  method: PayMethod;
  methodLabel: string;
  reference: string | null;
  paid: number;
  remaining: number;
  changeDue: number;
  cashTendered: number;
  status: "paid" | "partial" | "credit";
  statusLabel: string;
  dueDate: string | null;
  offline: boolean;
  footer: string;
  qr: ReceiptQr | null;
};

export const METHOD_LABEL: Record<PayMethod, string> = {
  cash: "Cash",
  momo: "MTN MoMo",
  airtel: "Airtel Money",
  card: "Card",
  credit: "Credit",
};

export function money(n: number): string {
  return `${new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(Math.round(n))} FRW`;
}

export function kigaliDateTime(iso: string): string {
  const d = new Date(iso);
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Kigali",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(d);
}

export function buildReceiptModel(
  bill: PosBill,
  shop: ShopHeader,
  opts: { footer?: string; paymentQr?: { payload: string; label: string } | null } = {}
): ReceiptModel {
  if (bill.status !== "completed" || !bill.totals || !bill.invoice_no) {
    throw new Error("Only a completed bill has a receipt");
  }
  const method = bill.payment?.method ?? "cash";
  const status = bill.payment_status ?? "paid";
  const walkIn = !bill.customer?.name || /^walk-?in$/i.test(bill.customer.name.trim());
  const qr: ReceiptQr | null =
    bill.remaining > 0 && opts.paymentQr?.payload
      ? { kind: "payment", payload: opts.paymentQr.payload, caption: opts.paymentQr.label || "Scan to pay with Mobile Money" }
      : null;
  return {
    shop,
    invoiceNo: bill.invoice_no,
    serverNo: bill.server_receipt_no && bill.server_receipt_no !== bill.invoice_no ? bill.server_receipt_no : null,
    issuedAt: bill.completed_at ?? bill.updated_at,
    cashier: bill.cashier_name,
    customer: walkIn ? null : { name: bill.customer!.name.trim(), phone: bill.customer!.phone },
    totals: bill.totals,
    method,
    methodLabel: METHOD_LABEL[method],
    reference: bill.payment?.reference?.trim() || null,
    paid: bill.paid,
    remaining: bill.remaining,
    changeDue: bill.change_due,
    cashTendered: bill.cash_tendered,
    status,
    statusLabel: status === "paid" ? "PAID" : status === "partial" ? "PART PAID" : "UNPAID - CREDIT",
    dueDate: bill.remaining > 0 ? bill.payment?.dueDate ?? null : null,
    offline: bill.sync === "queued",
    footer: opts.footer?.trim() || "Thank you for shopping with us!",
    qr,
  };
}

/** ESC/POS bytes for a 58 mm or 80 mm roll. `qrModules` = QR matrix for raster printing. */
export function buildEscposReceipt(
  m: ReceiptModel,
  opts: { paper: PaperWidth; qrMode: "native" | "raster" | "off"; qrModules?: boolean[][] | null; cut: boolean }
): Uint8Array {
  const p = new EscPos(opts.paper);
  const W = p.columns;
  p.init().align("center").bold(true).size(1, 2);
  for (const l of wrap(m.shop.name, Math.floor(W / 1))) p.line(l);
  p.size(1, 1).bold(false);
  if (m.shop.address) p.lines(wrap(m.shop.address, W));
  if (m.shop.phone) p.line(`Tel: ${m.shop.phone}`);
  if (m.shop.tin) p.line(`TIN: ${m.shop.tin}`);
  p.align("left").rule();
  p.lines(twoCols("Invoice", m.invoiceNo, W));
  if (m.serverNo) p.lines(twoCols("Ref", m.serverNo, W));
  p.lines(twoCols("Date", kigaliDateTime(m.issuedAt), W));
  if (m.cashier) p.lines(twoCols("Cashier", m.cashier, W));
  if (m.customer) {
    p.lines(twoCols("Customer", m.customer.name, W));
    if (m.customer.phone) p.lines(twoCols("Phone", m.customer.phone, W));
  }
  p.rule();
  for (const l of m.totals.lines) {
    p.lines(wrap(l.kind === "custom" && l.note ? `${l.name} - ${l.note}` : l.name, W));
    const left = `  ${l.quantity} x ${new Intl.NumberFormat("en-US").format(l.unitPrice)}${m.totals.vatShown ? ` ${l.taxType}` : ""}`;
    p.lines(twoCols(left, new Intl.NumberFormat("en-US").format(l.gross), W));
  }
  p.rule();
  p.lines(twoCols("Subtotal", money(m.totals.subtotal), W));
  if (m.totals.discount) p.lines(twoCols("Discount", `-${money(m.totals.discount)}`, W));
  p.bold(true).size(1, 2);
  p.lines(twoCols("TOTAL", money(m.totals.total), W));
  p.size(1, 1).bold(false);
  if (m.totals.vatShown) {
    for (const t of m.totals.taxes) {
      p.lines(twoCols(`Total ${t.label}`, new Intl.NumberFormat("en-US").format(t.taxable), W));
      if (t.rate > 0) p.lines(twoCols(`Tax ${t.code} (incl.)`, centsToText(t.taxCents), W));
    }
    p.lines(twoCols("Total tax", centsToText(m.totals.taxCents), W));
  }
  p.rule();
  p.lines(twoCols("Payment", m.methodLabel, W));
  if (m.reference) p.lines(twoCols("Ref", m.reference, W));
  if (m.method === "cash" && m.cashTendered > m.totals.total) {
    p.lines(twoCols("Cash given", money(m.cashTendered), W));
    p.lines(twoCols("Change", money(m.changeDue), W));
  }
  p.lines(twoCols("Paid", money(m.paid), W));
  if (m.remaining > 0) {
    p.bold(true).lines(twoCols("Balance due", money(m.remaining), W)).bold(false);
    if (m.dueDate) p.lines(twoCols("Due", m.dueDate, W));
  }
  p.align("center").bold(true).line(`*** ${m.statusLabel} ***`).bold(false);
  if (m.offline) p.line("Saved offline - syncs when online");
  if (m.qr && opts.qrMode !== "off") {
    p.feed(1);
    if (opts.qrMode === "native") p.nativeQr(m.qr.payload, opts.paper === 58 ? 5 : 7);
    else if (opts.qrModules) p.rasterQr(opts.qrModules, opts.paper === 58 ? 5 : 7);
    p.align("center").lines(wrap(m.qr.caption, W));
  }
  p.feed(1).align("center").lines(wrap(m.footer, W)).line("Powered by Sella");
  p.feed(3);
  if (opts.cut) p.cut();
  return p.bytes();
}

/** A short test page for the printer settings. */
export function buildTestPage(paper: PaperWidth, cut: boolean): Uint8Array {
  const p = new EscPos(paper);
  p.init().align("center").bold(true).size(2, 2).line("SELLA").size(1, 1).bold(false);
  p.line("Printer test").rule();
  p.align("left").lines(twoCols("Paper", `${paper} mm / ${p.columns} cols`, p.columns));
  p.lines(twoCols("Time", kigaliDateTime(new Date().toISOString()), p.columns));
  p.line("1234567890".repeat(Math.ceil(p.columns / 10)).slice(0, p.columns));
  p.align("center").line("If this prints clearly,").line("your printer is ready.");
  p.feed(3);
  if (cut) p.cut();
  return p.bytes();
}

/** The existing shop receipt PDF / WhatsApp text use `ReceiptData`. */
export function toReceiptData(m: ReceiptModel, bill: PosBill): ReceiptData {
  const legacyMethod = m.method === "credit" ? "cash" : m.method;
  return {
    shopName: m.shop.name,
    shopPhone: m.shop.phone ?? null,
    shopEmail: m.shop.email ?? null,
    shopAddress: m.shop.address ?? null,
    shopTin: m.shop.tin ?? null,
    servedBy: m.cashier,
    receiptNumber: m.invoiceNo,
    createdAt: m.issuedAt,
    customerName: m.customer?.name ?? "Walk-in",
    customerPhone: m.customer?.phone ?? null,
    lines: m.totals.lines.map((l) => ({ name: l.kind === "custom" && l.note ? `${l.name} - ${l.note}` : l.name, quantity: l.quantity, unitPrice: l.unitPrice })),
    discountAmount: m.totals.discount || undefined,
    total: m.totals.total,
    paid: m.paid,
    remaining: m.remaining,
    payments:
      m.paid > 0
        ? [{ method: m.method === "credit" ? "cash" : legacyMethod, amount: m.paid, referenceNumber: m.reference }]
        : [],
    thankYouMessage: m.footer,
    paymentStatus: m.status,
    changeDue: m.changeDue || undefined,
    cashTendered: m.cashTendered || undefined,
    queuedOffline: bill.sync === "queued",
    saleId: bill.server_sale_id,
    taxes: m.totals.vatShown
      ? m.totals.taxes.map((t) => ({ label: t.label, taxable: t.taxable, taxCents: t.taxCents, rate: t.rate }))
      : undefined,
  };
}
