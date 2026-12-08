/**
 * Draws a Sella subscription invoice or payment receipt as an A4 PDF in the
 * browser (jsPDF, already part of the app). Nothing is uploaded or emailed.
 *
 * Layout (mm, A4 210 x 297) is shared with the on-screen paper through
 * BILLING_LAYOUT so the preview and the download look the same.
 */
import type { jsPDF } from "jspdf";
import { BRAND } from "@/lib/brand";
import { BILLING_COLORS, BILLING_LAYOUT } from "@/lib/billingDocumentStyle";
import { COMPANY } from "@/lib/company";
import {
  billingDocumentFileName,
  buildDocumentView,
  type BillingDocumentKind,
  type BillingDocumentLanguage,
  type BillingHistoryEntry,
  type DocumentView,
} from "@/lib/billingDocuments";

type RGB = [number, number, number];

function rgb(hex: string): RGB {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/**
 * The PDF's built-in Helvetica uses the Windows-1252 set: dashes, curly quotes
 * and the middle dot print correctly. Number formatting can produce narrow
 * no-break spaces, which it lacks, so those become plain spaces.
 */
function pdfText(s: string): string {
  return s.replace(/[\u202f\u00a0]/g, " ");
}

export type BillingLogo = { dataUrl: string };

let logoPromise: Promise<BillingLogo | null> | null = null;

/**
 * The official Sella logo (`sella-horizontal-glass-light.svg`, unchanged),
 * drawn by the browser at about 900 dpi for its printed size so it stays sharp
 * when zoomed or printed. Returns null where there is no browser canvas.
 */
export function loadBillingLogo(): Promise<BillingLogo | null> {
  if (!logoPromise) {
    logoPromise = rasterizeLogo().catch(() => null);
  }
  return logoPromise;
}

async function rasterizeLogo(): Promise<BillingLogo | null> {
  if (typeof document === "undefined" || typeof Image === "undefined" || typeof fetch === "undefined") return null;
  const res = await fetch(BRAND.publicGlassHorizontal);
  if (!res.ok) return null;
  const svg = await res.text();
  const width = 266 * 6;
  const height = 100 * 6;
  // Give the drawing a size so every browser renders it at full resolution.
  // The artwork itself is untouched.
  const sized = svg.replace(/<svg\b/, `<svg width="${width}" height="${height}"`);
  const url = URL.createObjectURL(new Blob([sized], { type: "image/svg+xml;charset=utf-8" }));
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      const timer = window.setTimeout(() => reject(new Error("logo timeout")), 5000);
      el.onload = () => {
        window.clearTimeout(timer);
        resolve(el);
      };
      el.onerror = () => {
        window.clearTimeout(timer);
        reject(new Error("logo failed"));
      };
      el.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, width, height);
    return { dataUrl: canvas.toDataURL("image/png") };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function buildBillingDocumentPdf(
  view: DocumentView,
  options: { logo?: BillingLogo | null; compress?: boolean } = {}
): Promise<jsPDF> {
  const { jsPDF: JsPDF } = await import("jspdf");
  const doc = new JsPDF({ unit: "mm", format: "a4", compress: options.compress ?? true, putOnlyUsedFonts: true });
  const L = BILLING_LAYOUT;
  const C = BILLING_COLORS;
  const W = L.pageW;
  const H = L.pageH;
  const M = L.margin;
  const right = W - M;

  doc.setProperties({
    title: `${view.title} ${view.number}`,
    subject: `${view.title} ${view.number} - ${view.to.name}`,
    author: COMPANY.registeredName,
    keywords: `Sella, ${view.title}, ${view.number}`,
    creator: "Sella",
  });

  const font = (style: "normal" | "bold", size: number, color: string) => {
    doc.setFont("helvetica", style);
    doc.setFontSize(size);
    doc.setTextColor(...rgb(color));
  };
  const caps = (s: string) => pdfText(s.toUpperCase());
  /**
   * Width as drawn. jsPDF measures with letter-pair kerning but draws without
   * it, so its own right/centre alignment drifts on words like "PAYMENT".
   */
  const widthOf = (s: string, space = 0) =>
    (doc.getStringUnitWidth(s, { doKerning: false } as never) * doc.getFontSize()) / doc.internal.scaleFactor +
    space * Math.max(0, s.length - 1);
  /** Text placed by its right edge or centre, optionally letter-spaced. */
  const placed = (s: string, x: number, yPos: number, align: "right" | "center", space = 0) => {
    const width = widthOf(s, space);
    const left = align === "right" ? x - width : x - width / 2;
    doc.text(s, left, yPos, space ? { charSpace: space } : undefined);
  };
  /** Wrap a value to a width, breaking a date range after its dash first. */
  const fitValue = (value: string, w: number): string[] => {
    if (widthOf(value) <= w) return [value];
    const dash = value.indexOf(" \u2013 ");
    if (dash > 0) {
      const parts = [value.slice(0, dash + 2), value.slice(dash + 3)];
      if (parts.every((p) => widthOf(p) <= w)) return parts;
    }
    return doc.splitTextToSize(value, w) as string[];
  };
  /** Right-aligned lines (wrapped values), one under the other. */
  const rightLines = (lines: string[], x: number, yPos: number, lineH: number) => {
    lines.forEach((line, i) => placed(line, x, yPos + i * lineH, "right"));
  };

  // Accent bar in the logo's blue.
  doc.setFillColor(...rgb(C.brand));
  doc.rect(0, 0, W, L.accentBar, "F");

  // ---- Header: logo, title, number, status stamp
  const logoH = L.logoW * L.logoRatio;
  const logoY = 12;
  if (options.logo) {
    doc.addImage(options.logo.dataUrl, "PNG", M - 1.2, logoY, L.logoW, logoH, "sella-logo", "SLOW");
  } else {
    font("bold", 22, C.brand);
    doc.text("Sella", M, logoY + 12);
  }

  font("bold", 21, C.ink);
  placed(caps(view.title), right, 21, "right", 0.6);
  font("normal", 10, C.muted);
  placed(pdfText(view.number), right, 27.5, "right");

  const paid = view.status.tone === "paid";
  font("bold", 8, paid ? C.paid : C.void);
  const stamp = caps(view.status.label);
  const stampW = widthOf(stamp, 0.4) + 8;
  const stampY = 31;
  doc.setFillColor(...rgb(paid ? C.paidTint : C.voidTint));
  doc.setDrawColor(...rgb(paid ? C.paid : C.void));
  doc.setLineWidth(0.35);
  doc.roundedRect(right - stampW, stampY, stampW, 6.4, 1.4, 1.4, "FD");
  placed(stamp, right - stampW / 2, stampY + 4.4, "center", 0.4);

  let y = 44;
  doc.setDrawColor(...rgb(C.rule));
  doc.setLineWidth(0.3);
  doc.line(M, y, right, y);
  y += 8;

  // ---- From / Billed to / Details
  const colGap = 6;
  const col1 = M;
  const col2 = M + 54 + colGap;
  const col3 = col2 + 44 + colGap;
  const party = (x: number, w: number, label: string, name: string, lines: string[]) => {
    let by = y;
    font("bold", 7, C.faint);
    doc.text(caps(label), x, by, { charSpace: 0.35 });
    by += 5.2;
    font("bold", 10, C.ink);
    const nameLines = doc.splitTextToSize(pdfText(name), w) as string[];
    doc.text(nameLines, x, by);
    by += nameLines.length * 4.6;
    font("normal", 8.5, C.text);
    for (const line of lines) {
      // One baseline per printed line, so a wrapped address is spaced like the rest.
      for (const part of doc.splitTextToSize(pdfText(line), w) as string[]) {
        doc.text(part, x, by);
        by += 3.9;
      }
    }
    return by;
  };
  const endFrom = party(col1, 54, view.from.label, view.from.name, view.from.lines);
  const endTo = party(col2, 44, view.to.label, view.to.name, view.to.lines);

  let dy = y;
  font("bold", 7, C.faint);
  doc.text(caps(view.detailsLabel), col3, dy, { charSpace: 0.35 });
  dy += 5.2;
  const detailsW = right - col3;
  for (const row of view.meta) {
    font("normal", 8.2, C.muted);
    doc.text(pdfText(row.label), col3, dy);
    font("bold", 8.2, C.ink);
    const labelW = widthOf(pdfText(row.label)) + 3;
    const valueLines = fitValue(pdfText(row.value), detailsW - labelW);
    rightLines(valueLines, right, dy, 4.3);
    dy += valueLines.length * 4.3 + 0.9;
  }
  y = Math.max(endFrom, endTo, dy) + 7;

  // ---- Item table
  const tx = {
    desc: M + 3,
    period: M + 72,
    qty: M + 120,
    unit: M + 148,
    amount: right - 3,
  };
  doc.setFillColor(...rgb(C.headerTint));
  doc.rect(M, y, right - M, 8, "F");
  font("bold", 7, C.muted);
  doc.text(caps(view.columns.item), tx.desc, y + 5.2, { charSpace: 0.3 });
  doc.text(caps(view.columns.period), tx.period, y + 5.2, { charSpace: 0.3 });
  placed(caps(view.columns.qty), tx.qty, y + 5.2, "right", 0.3);
  placed(caps(view.columns.unitPrice), tx.unit, y + 5.2, "right", 0.3);
  placed(caps(view.columns.amount), tx.amount, y + 5.2, "right", 0.3);
  y += 8;

  const rowTop = y;
  font("bold", 9.5, C.ink);
  doc.text(pdfText(view.item.description), tx.desc, rowTop + 6.2);
  font("normal", 8, C.muted);
  const detail = doc.splitTextToSize(pdfText(view.item.detail), tx.period - tx.desc - 4) as string[];
  doc.text(detail, tx.desc, rowTop + 10.6);
  font("normal", 8.5, C.text);
  const periodLines = doc.splitTextToSize(pdfText(view.item.period), tx.qty - tx.period - 10) as string[];
  doc.text(periodLines, tx.period, rowTop + 6.2);
  placed(pdfText(view.item.qty), tx.qty, rowTop + 6.2, "right");
  placed(pdfText(view.item.unitPrice), tx.unit, rowTop + 6.2, "right");
  font("bold", 9, C.ink);
  placed(pdfText(view.item.amount), tx.amount, rowTop + 6.2, "right");
  const rowH = Math.max(14, 6.2 + Math.max(detail.length * 3.8 + 4.4, periodLines.length * 4) + 3);
  y = rowTop + rowH;
  doc.setDrawColor(...rgb(C.rule));
  doc.line(M, y, right, y);
  y += 7;

  // ---- Payment (left) and totals (right)
  const totalsW = 80;
  const totalsX = right - totalsW;
  let ty = y;
  for (const t of view.totals) {
    if (t.strong) {
      doc.setFillColor(...rgb(C.brandTint));
      doc.rect(totalsX, ty - 1.6, totalsW, 9.6, "F");
      font("bold", 10.5, C.brand);
      doc.text(pdfText(t.label), totalsX + 3, ty + 4.6);
      placed(pdfText(t.value), right - 3, ty + 4.6, "right");
      ty += 10.6;
    } else {
      font("normal", 8.7, C.muted);
      doc.text(pdfText(t.label), totalsX + 3, ty + 3.6);
      font("normal", 8.7, C.ink);
      placed(pdfText(t.value), right - 3, ty + 3.6, "right");
      ty += 6.6;
    }
  }

  let py = y + 1;
  font("bold", 7, C.faint);
  doc.text(caps(view.payment.label), M, py + 2.6, { charSpace: 0.35 });
  py += 7.6;
  font("normal", 8.4, C.muted);
  const payLabelW = Math.max(22, ...view.payment.rows.map((r) => widthOf(pdfText(r.label)))) + 5;
  for (const row of view.payment.rows) {
    font("normal", 8.4, C.muted);
    doc.text(pdfText(row.label), M, py);
    font("bold", 8.4, C.ink);
    const v = doc.splitTextToSize(pdfText(row.value), totalsX - M - payLabelW - 6) as string[];
    doc.text(v, M + payLabelW, py);
    py += v.length * 4.2 + 1;
  }
  y = Math.max(ty, py) + 6;

  // ---- Note
  font("normal", 8.6, C.text);
  const note = doc.splitTextToSize(pdfText(view.note), right - M) as string[];
  doc.text(note, M, y);

  // ---- RRA certification space (always kept free, bottom right)
  const footerTop = H - L.footerH;
  const rraX = right - L.rraW;
  const rraY = footerTop - 6 - L.rraH;
  doc.setDrawColor(...rgb(C.faint));
  doc.setLineWidth(0.3);
  doc.setLineDashPattern([1.4, 1.1], 0);
  doc.roundedRect(rraX, rraY, L.rraW, L.rraH, 1.6, 1.6, "S");
  doc.setLineDashPattern([], 0);
  font("bold", 7, C.muted);
  doc.text(caps(view.certification.label), rraX + 3.5, rraY + 5.6, { charSpace: 0.35 });
  font("normal", 6.8, C.faint);
  const hint = doc.splitTextToSize(pdfText(view.certification.hint), L.rraW - 7) as string[];
  doc.text(hint, rraX + 3.5, rraY + 9.6);

  // ---- Footer
  doc.setDrawColor(...rgb(C.rule));
  doc.setLineWidth(0.3);
  doc.line(M, footerTop, right, footerTop);
  font("normal", 7.4, C.muted);
  let fy = footerTop + 5;
  const footerW = right - M - 24;
  for (const line of view.footer.lines.filter(Boolean)) {
    const wrapped = doc.splitTextToSize(pdfText(line), footerW) as string[];
    doc.text(wrapped, M, fy);
    fy += wrapped.length * 3.4;
  }
  font("normal", 7, C.faint);
  doc.text(doc.splitTextToSize(pdfText(view.footer.generated), footerW) as string[], M, fy);
  font("normal", 7.4, C.muted);
  placed(pdfText(view.lang === "rw" ? "Urupapuro 1/1" : "Page 1 of 1"), right, footerTop + 5, "right");

  return doc;
}

/** Builds the document from the server record and saves it on this device. */
export async function downloadBillingDocument(
  entry: BillingHistoryEntry,
  kind: BillingDocumentKind,
  lang: BillingDocumentLanguage
): Promise<string> {
  const view = buildDocumentView(entry, kind, lang);
  const logo = await loadBillingLogo();
  const doc = await buildBillingDocumentPdf(view, { logo });
  const name = billingDocumentFileName(view);
  const { savePdfBlob } = await import("@/lib/sharePdf");
  savePdfBlob(doc.output("blob"), name);
  return name;
}
