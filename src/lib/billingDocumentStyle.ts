/**
 * Shared look of Sella invoices and receipts: the PDF (billingDocumentPdf.ts)
 * and the on-screen paper (BillingDocumentPaper.tsx) both use these, so the
 * preview matches the download. Sizes are millimetres on an A4 page.
 */
/** Colours: the logo's own deep blue for accents, slate for text. */
export const BILLING_COLORS = {
  ink: "#0F172A",
  text: "#334155",
  muted: "#64748B",
  faint: "#94A3B8",
  rule: "#E2E8F0",
  brand: "#24439A",
  brandTint: "#EEF2FC",
  headerTint: "#F5F7FB",
  paid: "#047857",
  paidTint: "#ECFDF5",
  void: "#B91C1C",
  voidTint: "#FEF2F2",
} as const;

export const BILLING_LAYOUT = {
  pageW: 210,
  pageH: 297,
  margin: 16,
  accentBar: 2,
  logoW: 46,
  /** The logo file's viewBox is 266 x 100. */
  logoRatio: 100 / 266,
  /** Every invoice and receipt keeps this box free for the RRA (EBM) certification mark. */
  rraW: 66,
  rraH: 34,
  footerH: 23,
} as const;
