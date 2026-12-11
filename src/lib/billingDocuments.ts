/**
 * Sella subscription invoices and payment receipts.
 *
 * Everything here is built from the server's billing record
 * (`list_my_billing_history`): the invoice and receipt numbers are assigned by
 * the database when the server confirms a payment, never by the browser. The
 * same view feeds the on-screen paper preview and the PDF, so they always match.
 *
 * No email or messaging service is involved: the shop downloads its documents
 * from Billing whenever it wants.
 */
import { COMPANY } from "@/lib/company";
import { formatRwf } from "@/lib/plans";
import { getAppLanguage } from "@/lib/appLanguage";

export type BillingHistoryEntry = {
  paymentId: string;
  status: string;
  amount: number;
  currency: string;
  planTier: string;
  productPlan: string | null;
  paymentMethod: string;
  transactionReference: string | null;
  createdAt: string;
  paidAt: string | null;
  invoiceNumber: string | null;
  receiptNumber: string | null;
  issuedAt: string | null;
  periodStart: string | null;
  periodEnd: string | null;
  customer: {
    businessName: string | null;
    ownerName: string | null;
    phone: string | null;
    email: string | null;
  };
};

export type BillingDocumentKind = "invoice" | "receipt";
export type BillingDocumentLanguage = "en" | "rw";

/** Documents are in Kinyarwanda for rw/rn users, English otherwise. */
export function documentLanguage(): BillingDocumentLanguage {
  const lang = getAppLanguage();
  return lang === "rw" || lang === "rn" ? "rw" : "en";
}

/** Row shape returned by the `list_my_billing_history` RPC. */
export type BillingHistoryRpcRow = {
  payment_id: string;
  status: string;
  amount: number | string;
  currency: string | null;
  plan_tier: string | null;
  product_plan: string | null;
  payment_method: string | null;
  transaction_reference: string | null;
  created_at: string;
  paid_at: string | null;
  invoice_number: string | null;
  receipt_number: string | null;
  documents_issued_at: string | null;
  period_start: string | null;
  period_end: string | null;
  customer_business_name: string | null;
  customer_owner_name: string | null;
  customer_phone: string | null;
  customer_email: string | null;
};

export function entryFromRpcRow(row: BillingHistoryRpcRow): BillingHistoryEntry {
  return {
    paymentId: row.payment_id,
    status: row.status,
    amount: Number(row.amount) || 0,
    currency: row.currency || "RWF",
    planTier: row.plan_tier || "monthly",
    productPlan: row.product_plan,
    paymentMethod: row.payment_method || "",
    transactionReference: row.transaction_reference,
    createdAt: row.created_at,
    paidAt: row.paid_at,
    invoiceNumber: row.invoice_number,
    receiptNumber: row.receipt_number,
    issuedAt: row.documents_issued_at,
    periodStart: row.period_start,
    periodEnd: row.period_end,
    customer: {
      businessName: row.customer_business_name,
      ownerName: row.customer_owner_name,
      phone: row.customer_phone,
      email: row.customer_email,
    },
  };
}

/** The server confirmed this payment and gave it document numbers. */
export function hasDocuments(entry: BillingHistoryEntry): boolean {
  return Boolean(entry.invoiceNumber && entry.receiptNumber && entry.issuedAt);
}

/** Confirmed and not reversed since. Only these print as paid. */
export function isPaid(entry: BillingHistoryEntry): boolean {
  return entry.status === "completed" && hasDocuments(entry);
}

export type PaymentState = "paid" | "pending" | "failed" | "reversed";

export function paymentState(entry: BillingHistoryEntry): PaymentState {
  if (isPaid(entry)) return "paid";
  if (hasDocuments(entry)) return "reversed";
  if (entry.status === "pending") return "pending";
  return "failed";
}

const METHOD_LABELS: Record<string, string> = {
  momo_paypack: "MTN MoMo",
  mtn_momo: "MTN MoMo",
  airtel_paypack: "Airtel Money",
  momo_manual: "MTN MoMo (manual)",
  airtel_manual: "Airtel Money (manual)",
  bank_transfer: "Bank transfer",
  card_flutterwave: "Card",
  momo_flutterwave: "MTN MoMo",
  airtel_flutterwave: "Airtel Money",
  apple_iap: "App Store",
  google_play: "Google Play",
};

export function paymentMethodLabel(method: string): string {
  return METHOD_LABELS[method] || method.replace(/_/g, " ");
}

export function planLabel(entry: BillingHistoryEntry, lang: BillingDocumentLanguage): string {
  const product = entry.productPlan === "pro" ? "Pro" : "Normal";
  const interval =
    entry.planTier === "annual"
      ? lang === "rw" ? "umwaka" : "annual"
      : entry.planTier === "lifetime"
        ? lang === "rw" ? "burundu" : "lifetime"
        : lang === "rw" ? "ukwezi" : "monthly";
  return `Sella ${product} · ${interval}`;
}

export function formatDocDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Africa/Kigali",
  }).format(d);
}

export function formatDocAmount(amount: number, currency: string): string {
  return currency === "RWF" ? formatRwf(amount) : `${amount.toFixed(2)} ${currency}`;
}

export function billingPeriodLabel(entry: BillingHistoryEntry, lang: BillingDocumentLanguage): string {
  if (entry.planTier === "lifetime") return lang === "rw" ? "Burundu" : "Lifetime";
  if (!entry.periodStart || !entry.periodEnd) return "—";
  return `${formatDocDate(entry.periodStart)} – ${formatDocDate(entry.periodEnd)}`;
}

export type DocumentRow = { label: string; value: string };

export type DocumentView = {
  kind: BillingDocumentKind;
  lang: BillingDocumentLanguage;
  title: string;
  number: string;
  status: { label: string; tone: "paid" | "void" };
  from: { label: string; name: string; lines: string[] };
  to: { label: string; name: string; lines: string[] };
  /** Heading and rows of the details column (numbers, dates, period). */
  detailsLabel: string;
  meta: DocumentRow[];
  columns: { item: string; period: string; qty: string; unitPrice: string; amount: string };
  item: { description: string; detail: string; period: string; qty: string; unitPrice: string; amount: string };
  totals: Array<{ label: string; value: string; strong?: boolean }>;
  payment: { label: string; rows: DocumentRow[] };
  note: string;
  /**
   * Space kept free on every invoice and receipt for the Rwanda Revenue
   * Authority's certification mark (EBM: SDC details and QR code). Empty until
   * Sella's invoicing is certified; never fill it with made-up data.
   */
  certification: { label: string; hint: string };
  footer: { lines: string[]; generated: string };
};

function formatDocDateTime(d: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Africa/Kigali",
  }).format(d);
}

/**
 * What an invoice or receipt says, in the shop's language. Throws when the
 * payment has no document numbers: unconfirmed payments have no documents.
 */
export function buildDocumentView(
  entry: BillingHistoryEntry,
  kind: BillingDocumentKind,
  lang: BillingDocumentLanguage,
  now: Date = new Date()
): DocumentView {
  if (!hasDocuments(entry)) {
    throw new Error("This payment has not been confirmed, so it has no invoice or receipt.");
  }
  const t = (rw: string, en: string) => (lang === "rw" ? rw : en);
  const paid = isPaid(entry);
  const amount = formatDocAmount(entry.amount, entry.currency);
  const zero = formatDocAmount(0, entry.currency);
  const period = billingPeriodLabel(entry, lang);
  const plan = planLabel(entry, lang);
  const reference = entry.transactionReference || "—";
  const method = paymentMethodLabel(entry.paymentMethod);
  const paidOn = formatDocDate(entry.paidAt || entry.issuedAt);

  // Seller details exactly as on the RDB certificate (see RDB_REGISTRATION).
  const fromLines = [`TIN: ${COMPANY.tin}`, COMPANY.address, `Tel: ${COMPANY.phone}`, COMPANY.businessEmail];

  const customerName = entry.customer.businessName || t("Iduka", "Shop");
  const toLines = [
    entry.customer.ownerName,
    entry.customer.phone,
    entry.customer.email,
  ].filter((v): v is string => Boolean(v && v.trim()));

  const status = paid
    ? { label: t("Byishyuwe", "Paid"), tone: "paid" as const }
    : { label: t("Byasubijwe", "Reversed"), tone: "void" as const };

  const columns = {
    item: t("Ibisobanuro", "Description"),
    period: t("Igihe", "Period"),
    qty: t("Umubare", "Qty"),
    unitPrice: t("Igiciro", "Unit price"),
    amount: t("Amafaranga", "Amount"),
  };
  const item = {
    description: plan,
    detail: t("Ifatabuguzi rya porogaramu ya Sella", "Sella shop management software subscription"),
    period,
    qty: "1",
    unitPrice: amount,
    amount,
  };
  const certification = {
    label: t("Icyemezo cya RRA", "RRA certification"),
    hint: t(
      "Umwanya ugenewe ikimenyetso cya RRA (EBM): amakuru ya SDC na QR code.",
      "Space reserved for the RRA EBM certification mark: SDC details and QR code."
    ),
  };
  const footer = {
    lines: [
      `${COMPANY.registeredName} · TIN: ${COMPANY.tin}`,
      COMPANY.address,
      `Tel: ${COMPANY.phone} · ${COMPANY.businessEmail}`,
    ],
    generated: t(
      `Yakozwe na Sella ku ${formatDocDateTime(now)} (isaha y'i Kigali).`,
      `Generated electronically by Sella on ${formatDocDateTime(now)} (Kigali time).`
    ),
  };

  if (kind === "invoice") {
    return {
      kind,
      lang,
      title: t("Fagitire", "Invoice"),
      number: entry.invoiceNumber!,
      status,
      from: { label: t("Uwatanze fagitire", "From"), name: COMPANY.registeredName, lines: fromLines },
      to: { label: t("Yishyurwa na", "Billed to"), name: customerName, lines: toLines },
      detailsLabel: t("Ibijyanye na fagitire", "Invoice details"),
      meta: [
        { label: t("Nimero ya fagitire", "Invoice number"), value: entry.invoiceNumber! },
        { label: t("Itariki yatanzweho", "Issue date"), value: formatDocDate(entry.issuedAt) },
        { label: t("Igihe cy'ifatabuguzi", "Billing period"), value: period },
        { label: t("Inyemezabwishyu", "Receipt"), value: entry.receiptNumber! },
      ],
      columns,
      item,
      totals: paid
        ? [
            { label: t("Igiteranyo gito", "Subtotal"), value: amount },
            { label: t("TVA", "VAT"), value: t("Ntiyabazwe", "Not charged") },
            { label: t("Igiteranyo", "Total"), value: amount, strong: true },
            { label: t("Ayishyuwe", "Amount paid"), value: amount },
            { label: t("Asigaye kwishyurwa", "Balance due"), value: zero },
          ]
        : [
            { label: t("Igiteranyo gito", "Subtotal"), value: amount },
            { label: t("TVA", "VAT"), value: t("Ntiyabazwe", "Not charged") },
            { label: t("Igiteranyo", "Total"), value: amount, strong: true },
            { label: t("Ayishyuwe", "Amount paid"), value: zero },
          ],
      payment: {
        label: t("Ubwishyu", "Payment"),
        rows: paid
          ? [
              { label: t("Yishyuwe ku", "Paid on"), value: paidOn },
              { label: t("Uburyo", "Method"), value: method },
              { label: t("Referansi", "Reference"), value: reference },
              { label: t("Inyemezabwishyu", "Receipt"), value: entry.receiptNumber! },
            ]
          : [{ label: t("Uko bihagaze", "Status"), value: t("Byasubijwe", "Reversed") }],
      },
      note: paid
        ? t(
            "Murakoze gukoresha Sella. Iyi fagitire yarishyuwe yose.",
            "Thank you for using Sella. This invoice has been paid in full."
          )
        : t("Ubu bwishyu bwarasubijwe, iyi fagitire nta gaciro igifite.", "This payment was reversed; this invoice is void."),
      certification,
      footer,
    };
  }

  return {
    kind,
    lang,
    title: t("Inyemezabwishyu", "Payment receipt"),
    number: entry.receiptNumber!,
    status,
    from: { label: t("Yatanzwe na", "Issued by"), name: COMPANY.registeredName, lines: fromLines },
    to: { label: t("Yakiriwe kuri", "Received from"), name: customerName, lines: toLines },
    detailsLabel: t("Ibijyanye n'inyemezabwishyu", "Receipt details"),
    meta: [
      { label: t("Nimero y'inyemezabwishyu", "Receipt number"), value: entry.receiptNumber! },
      { label: t("Itariki yishyuriweho", "Payment date"), value: paidOn },
      { label: t("Uburyo bwo kwishyura", "Payment method"), value: method },
      { label: t("Referansi y'ubwishyu", "Transaction reference"), value: reference },
      { label: t("Fagitire", "Invoice"), value: entry.invoiceNumber! },
    ],
    columns,
    item,
    totals: [
      { label: t("Amafaranga yakiriwe", "Amount received"), value: paid ? amount : zero, strong: true },
      ...(paid ? [{ label: t("Asigaye kwishyurwa", "Balance due"), value: zero }] : []),
    ],
    payment: {
      label: t("Ubwishyu", "Payment"),
      rows: paid
        ? [
            { label: t("Uburyo", "Method"), value: method },
            { label: t("Referansi", "Reference"), value: reference },
            { label: t("Bwemejwe ku", "Confirmed on"), value: paidOn },
          ]
        : [{ label: t("Uko bihagaze", "Status"), value: t("Byasubijwe", "Reversed") }],
    },
    note: paid
      ? t(
          "Murakoze. Ubu bwishyu bwemejwe na seriveri ya Sella.",
          "Thank you. This payment was confirmed by Sella's payment server."
        )
      : t("Ubu bwishyu bwarasubijwe.", "This payment was reversed."),
    certification,
    footer,
  };
}

export function billingDocumentFileName(view: DocumentView): string {
  const prefix = view.kind === "invoice" ? "sella-invoice" : "sella-receipt";
  return `${prefix}-${view.number.replace(/[^\w-]+/g, "")}.pdf`;
}
