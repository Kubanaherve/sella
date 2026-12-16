/**
 * Printing for the RRA EBM workspace: stored fiscal receipts (any type) and the
 * X, Z and PLU reports, as 80 mm PDFs for the share sheet or printer.
 */

import type { ReceiptData } from "@/lib/receipt";
import type { PaymentMethod } from "@/db/types";
import { printPdfBlob, sharePdfBlob } from "@/lib/sharePdf";
import {
  buildFiscalQr,
  journalReceiptInfo,
  PAYMENT_TYPES,
  splitVsdcDateTime,
  TAX_TYPE_CODES,
  TAX_TYPES,
  type DailyReport,
  type JournalRow,
  type PluReport,
} from "@/lib/rraVsdc";
import { CIS_VERSION } from "@/lib/receiptThermal";

export type ShopIdentity = { name: string; phone?: string | null; address?: string | null };

const METHOD_FOR_TYPE: Record<string, PaymentMethod> = { "01": "cash", "06": "momo", "05": "bank", "04": "bank" };

/** What the printed receipt needs, rebuilt from the RRA journal (never from memory). */
export function journalToReceiptData(row: JournalRow, shop: ShopIdentity): ReceiptData {
  const req = row.request as JournalRow["request"] & { custNm?: string | null; receipt?: { custMblNo?: string | null } };
  const lines = (req.itemList ?? []).map((l) => ({ name: l.itemNm, quantity: Number(l.qty), unitPrice: Number(l.prc) }));
  const total = Number(req.totAmt) || 0;
  const discount = (req.itemList ?? []).reduce((s, l) => s + (Number(l.dcAmt) || 0), 0);
  const info = journalReceiptInfo(row);
  const method = METHOD_FOR_TYPE[req.pmtTyCd ?? "01"] ?? "cash";
  const official = row.receipt_label === "NS" || row.receipt_label === "NR";
  return {
    shopName: shop.name,
    shopPhone: shop.phone ?? null,
    shopAddress: shop.address ?? null,
    receiptNumber: `${row.receipt_label}-${row.invc_no}`,
    createdAt: row.signed_at || row.created_at,
    customerName: req.custNm || "",
    customerPhone: req.receipt?.custMblNo ?? null,
    lines,
    discountAmount: discount,
    total,
    paid: total,
    remaining: 0,
    // Training and proforma receipts record no payment.
    payments: official || row.receipt_label === "CS" || row.receipt_label === "CR" ? [{ method, amount: total }] : [],
    paymentStatus: "paid",
    fiscal: info,
    fiscalQr: buildFiscalQr(info),
  };
}

async function receiptBlob(row: JournalRow, shop: ShopIdentity): Promise<Blob> {
  const { buildShopReceiptPdf } = await import("@/lib/receiptPdf");
  const doc = await buildShopReceiptPdf(journalToReceiptData(row, shop));
  return doc.output("blob");
}

export async function printJournalReceipt(row: JournalRow, shop: ShopIdentity, how: "print" | "share" = "print") {
  const blob = await receiptBlob(row, shop);
  const fileName = `RRA-${row.receipt_label}-${row.invc_no}.pdf`;
  if (how === "share") await sharePdfBlob({ blob, fileName, title: `${row.receipt_label} ${row.invc_no}` });
  else await printPdfBlob(blob, fileName);
}

// ─── Reports ──────────────────────────────────────────────────────────────

type Section = { heading?: string; rows: [string, string][] };

const money = (n: number) => Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function when(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  // Reports show Kigali time (UTC+2) whatever the device timezone.
  const k = new Date(d.getTime() + 2 * 3600_000);
  return `${p(k.getUTCDate())}/${p(k.getUTCMonth() + 1)}/${k.getUTCFullYear()} ${p(k.getUTCHours())}:${p(k.getUTCMinutes())}:${p(k.getUTCSeconds())}`;
}

function groupRows(prefix: string, g: DailyReport["ns"]): [string, string][] {
  const rows: [string, string][] = [
    [`${prefix} receipts`, String(g.count)],
    [`${prefix} total (tax incl.)`, money(g.amount)],
  ];
  for (const t of TAX_TYPE_CODES) {
    if (TAX_TYPES[t].rate > 0 || g.taxable[t] > 0) rows.push([`${prefix} taxable ${TAX_TYPES[t].name}`, money(g.taxable[t])]);
  }
  for (const t of TAX_TYPE_CODES) {
    if (TAX_TYPES[t].rate > 0) rows.push([`${prefix} tax ${t}`, money(g.tax[t])]);
  }
  for (const [code, amount] of Object.entries(g.byPayment)) {
    rows.push([`${prefix} ${PAYMENT_TYPES[code as keyof typeof PAYMENT_TYPES] ?? code}`, money(amount)]);
  }
  return rows;
}

/** Every line the CIS spec asks of an X or Z daily report (§18.1, §19.1). */
export function dailyReportSections(r: DailyReport): { title: string; sections: Section[] } {
  return {
    title: r.kind === "Z" ? `Z DAILY REPORT${r.zNo ? ` #${r.zNo}` : ""}` : "X DAILY REPORT",
    sections: [
      {
        rows: [
          ["Trade name", r.tradeName || "—"],
          ["TIN", r.tin],
          ["CIS", r.cisVersion],
          ["MRC", r.mrcNo || "—"],
          ["Date and time", when(r.generatedAt)],
          ["From", r.periodStart ? when(r.periodStart) : "First receipt"],
          ["Receipts", r.firstInvcNo ? `${r.firstInvcNo} – ${r.lastInvcNo}` : "—"],
        ],
      },
      { heading: "SALES (NS)", rows: [...groupRows("NS", r.ns), ["Items sold", String(r.ns.items)], ["Discounts", money(r.ns.discounts)]] },
      { heading: "REFUNDS (NR)", rows: groupRows("NR", r.nr) },
      {
        heading: "OTHER RECEIPTS",
        rows: [
          ["Copies CS/CR", `${r.copies.count} · ${money(r.copies.amount)}`],
          ["Training TS/TR", `${r.training.count} · ${money(r.training.amount)}`],
          ["Proforma PS", `${r.proforma.count} · ${money(r.proforma.amount)}`],
          ["Opening deposit", money(r.openingDeposit)],
          ["Other reductions", money(r.otherReductions)],
          ["Incomplete sales", String(r.incomplete)],
        ],
      },
    ],
  };
}

export function pluReportSections(r: PluReport): { title: string; sections: Section[] } {
  return {
    title: "PLU REPORT",
    sections: [
      {
        rows: [
          ["Company", r.tradeName || "—"],
          ["TIN", r.tin],
          ["CIS", r.cisVersion],
          ["From", when(r.from)],
          ["To", when(r.to)],
        ],
      },
      ...r.rows.map((x) => ({
        heading: `${x.itemCd} ${x.itemNm}`,
        rows: [
          ["Unit price", money(x.unitPrice)],
          ["Tax rate", `${x.taxTyCd} ${x.taxRate}%`],
          ["Quantity sold", String(x.qtySold)],
          ["Amount", money(x.amount)],
          ["Remaining in stock", x.remaining === null ? "Service" : String(x.remaining)],
        ] as [string, string][],
      })),
    ],
  };
}

/** A plain 80 mm report PDF. */
export async function reportPdf(title: string, sections: Section[]): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const W = 80;
  const pad = 5;
  const step = 4.6;
  const height = 30 + sections.reduce((h, s) => h + (s.heading ? 9 : 3) + s.rows.length * step, 0) + 14;
  const doc = new jsPDF({ unit: "mm", format: [W, Math.max(120, height)], compress: true });
  doc.setProperties({ title, creator: "Sella" });
  let y = 12;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text(title, W / 2, y, { align: "center" });
  y += 6;
  doc.setFontSize(8);
  doc.setFont("helvetica", "normal");
  doc.text(CIS_VERSION, W / 2, y, { align: "center" });
  for (const s of sections) {
    y += 3;
    doc.setLineDashPattern([1, 0.8], 0);
    doc.line(pad, y, W - pad, y);
    doc.setLineDashPattern([], 0);
    y += 4.5;
    if (s.heading) {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.5);
      doc.text(doc.splitTextToSize(s.heading, W - 2 * pad)[0], pad, y);
      y += step + 0.4;
    }
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    for (const [label, value] of s.rows) {
      doc.text(doc.splitTextToSize(label, 42)[0], pad, y);
      doc.text(value, W - pad, y, { align: "right" });
      y += step;
    }
  }
  y += 4;
  doc.setFont("helvetica", "bold");
  doc.text(`END OF ${title.split(" ")[0]} REPORT`, W / 2, y, { align: "center" });
  return doc.output("blob");
}

export async function shareReport(title: string, sections: Section[], how: "print" | "share") {
  const blob = await reportPdf(title, sections);
  const fileName = `${title.replace(/[^A-Za-z0-9]+/g, "-")}-${Date.now()}.pdf`;
  if (how === "share") await sharePdfBlob({ blob, fileName, title });
  else await printPdfBlob(blob, fileName);
}

/** Short human label for a journal row. */
export function journalLabel(row: JournalRow): string {
  return { NS: "Sale", NR: "Refund", CS: "Copy of sale", CR: "Copy of refund", TS: "Training sale", TR: "Training refund", PS: "Proforma" }[row.receipt_label];
}

export function vsdcStamp(row: JournalRow): string {
  const v = row.vsdc_rcpt_pbct_date ? splitVsdcDateTime(row.vsdc_rcpt_pbct_date) : null;
  return v ? `${v.date} ${v.time}` : when(row.created_at);
}
