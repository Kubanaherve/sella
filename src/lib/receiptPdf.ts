import type { jsPDF } from "jspdf";
import { BRAND } from "@/lib/brand";
import { toRwf } from "@/lib/money";
import { brandingToPdfParts } from "@/lib/receiptBranding";
import { stampSvgString, STAMP_VIEWBOX, type StampSpec } from "@/lib/receiptStamp";
import { qrModules, thermalReceiptContent, titleFontPt, type ThermalRow } from "@/lib/receiptThermal";
import type { ReceiptData } from "@/lib/receipt";

/**
 * A real shop receipt in the 80 mm thermal style: the shop's name, its
 * details, the client, every item, totals, a QR code with the sale summary,
 * who served, and the Sella line at the foot. Drawn as black vector text and
 * vector QR modules, so it prints sharp on thermal printers and weighs a few
 * KB, light enough for WhatsApp on mobile data.
 */

const W = 80; // mm, thermal roll width
const PAD = 5;
const INNER = W - PAD * 2;
const PT = 25.4 / 72; // mm per point

const ROW = 13.56 * PT; // shop and client rows
const TIGHT = 11.56 * PT; // item and totals rows
const AFTER_TEXT = 3.8; // last baseline to dashed rule
const AFTER_RULE = 6.3; // dashed rule to next baseline
const QR = 21.2;
const LOGO_H = 4.6;

type Stamp = { png: string; w: number; h: number } | null;

/** Stamp SVG to a small PNG, done once per receipt before layout. */
async function stampToPng(spec: StampSpec | null): Promise<Stamp> {
  if (!spec || typeof document === "undefined") return null;
  try {
    const { w, h } = STAMP_VIEWBOX[spec.shape];
    const svg = stampSvgString(spec);
    const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("stamp"));
        el.src = url;
      });
      const scale = 360 / Math.max(w, h);
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(w * scale);
      canvas.height = Math.round(h * scale);
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const widthMm = spec.shape === "circle" ? 20 : 24;
      return { png: canvas.toDataURL("image/png"), w: widthMm, h: (widthMm * h) / w };
    } finally {
      URL.revokeObjectURL(url);
    }
  } catch {
    return null;
  }
}

type Logo = { png: string; w: number; h: number } | null;

/** The Sella logo for the receipt foot, rasterised once from the official SVG. */
/**
 * Official RRA logo for fiscal receipts (CIS spec 7.29). The file must be the
 * one RRA supplies, saved as public/rra/rra-logo.png; nothing is drawn without it.
 */
export const RRA_LOGO_PATH = "/rra/rra-logo.png";

async function rraLogoToPng(): Promise<Logo> {
  if (typeof document === "undefined") return null;
  try {
    const res = await fetch(RRA_LOGO_PATH);
    if (!res.ok || !(res.headers.get("content-type") || "").startsWith("image/")) return null;
    const blob = await res.blob();
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result));
      r.onerror = () => reject(new Error("rra logo"));
      r.readAsDataURL(blob);
    });
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("rra logo"));
      el.src = dataUrl;
    });
    const h = 14;
    return { png: dataUrl, w: h * ((img.naturalWidth || 1) / (img.naturalHeight || 1)), h };
  } catch {
    return null;
  }
}

async function logoToPng(): Promise<Logo> {
  if (typeof document === "undefined") return null;
  try {
    const res = await fetch(BRAND.publicGlassHorizontal);
    if (!res.ok) return null;
    const svg = await res.text();
    const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("logo"));
        el.src = url;
      });
      const ratio = (img.naturalWidth || 266) / (img.naturalHeight || 100);
      const canvas = document.createElement("canvas");
      canvas.height = 160;
      canvas.width = Math.round(160 * ratio);
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      return { png: canvas.toDataURL("image/png"), w: LOGO_H * ratio, h: LOGO_H };
    } finally {
      URL.revokeObjectURL(url);
    }
  } catch {
    return null;
  }
}

/** Draws the receipt and returns the height used, so the page can be cut to fit. */
function draw(doc: jsPDF, data: ReceiptData, stamp: Stamp, logo: Logo, rraLogo: Logo = null): number {
  const settled = toRwf(data.remaining) <= 0;
  const brand = data.branding ? brandingToPdfParts(data.branding, data.shopName, settled) : null;
  const c = thermalReceiptContent(data, brand);
  const right = W - PAD;

  doc.setTextColor(0, 0, 0);
  doc.setDrawColor(0, 0, 0);
  doc.setFillColor(0, 0, 0);
  const font = (size: number, style: "normal" | "bold" = "normal") => {
    doc.setFont("helvetica", style);
    doc.setFontSize(size);
  };

  /** Label on the left, value on the right; long values wrap under themselves. */
  const rows = (list: ThermalRow[], step: number, y: number): number => {
    font(10);
    list.forEach((r, i) => {
      if (i > 0) y += step;
      const labelW = doc.getTextWidth(r.label);
      const valueRows: string[] = doc.splitTextToSize(r.value, Math.max(20, INNER - labelW - 4));
      doc.text(r.label, PAD, y);
      valueRows.forEach((v, j) => doc.text(v, right, y + j * step, { align: "right" }));
      y += (valueRows.length - 1) * step;
    });
    return y;
  };

  /** Dashed rule below the last baseline; returns the next baseline. */
  const rule = (baseline: number): number => {
    const y = baseline + AFTER_TEXT;
    doc.setLineWidth(0.32);
    doc.setLineDashPattern([1.45, 0.85], 0);
    doc.line(PAD, y, right, y);
    doc.setLineDashPattern([], 0);
    return y + AFTER_RULE;
  };

  // ── Shop name ──
  font(1);
  const titlePt = titleFontPt(doc.getTextWidth(c.title));
  font(titlePt);
  const titleStep = titlePt * PT * 1.08;
  const titleRows: string[] = doc.splitTextToSize(c.title, INNER).slice(0, 2);
  let y = 13.4;
  if (c.fiscal && rraLogo) {
    doc.addImage(rraLogo.png, "PNG", (W - rraLogo.w) / 2, 4, rraLogo.w, rraLogo.h);
    y += rraLogo.h + 2;
  }
  titleRows.forEach((t, i) => doc.text(t, W / 2, y + i * titleStep, { align: "center" }));
  y += (titleRows.length - 1) * titleStep;
  if (c.headline) {
    y += 5;
    font(8.5);
    doc.text(doc.splitTextToSize(c.headline, INNER)[0], W / 2, y, { align: "center" });
  }

  // ── RRA: taxpayer TIN and COPY / TRAINING / PROFORMA banner ──
  if (c.fiscal) {
    y += 5;
    font(9);
    doc.text(c.fiscal.tinLine, W / 2, y, { align: "center" });
    if (c.fiscal.designation) {
      y += 7;
      font(16, "bold");
      doc.text(c.fiscal.designation, W / 2, y, { align: "center" });
    }
  }

  // ── Shop details, client ──
  y = rows(c.shop, ROW, y + 10.2);
  // ── RRA refund: title, original receipt, approval notice (CIS spec 14.1) ──
  if (c.fiscal?.refund) {
    const rf = c.fiscal.refund;
    y = rule(y);
    font(12, "bold");
    y += 5.5;
    doc.text(rf.title, W / 2, y, { align: "center" });
    y = rows([rf.reference], ROW, y + 5.5);
    font(8.5, "bold");
    const notice: string[] = doc.splitTextToSize(rf.notice, INNER);
    y += 4.6;
    notice.forEach((t, i) => doc.text(t, W / 2, y + i * 4, { align: "center" }));
    y += (notice.length - 1) * 4;
  }
  y = rows(c.client, ROW, rule(y));

  // ── Items ──
  y = rule(y);
  font(10);
  c.items.forEach((item, i) => {
    if (i > 0) y += TIGHT + 2;
    const nameRows: string[] = doc.splitTextToSize(item.name, INNER);
    nameRows.forEach((n, j) => doc.text(n, PAD, y + j * TIGHT));
    y += nameRows.length * TIGHT;
    doc.text(item.priceQty, PAD, y);
    doc.text(item.amount, right, y, { align: "right" });
  });
  y += 2.7;

  // ── Totals ──
  y = rows(c.totals, TIGHT, rule(y));

  // ── RRA: not-official notice, then SDC information ──
  if (c.fiscal) {
    const fz = c.fiscal;
    if (fz.notOfficial) {
      font(13, "bold");
      const lines: string[] = doc.splitTextToSize(fz.notOfficial, INNER);
      y += 7;
      lines.forEach((t, i) => doc.text(t, W / 2, y + i * 5.4, { align: "center" }));
      y += (lines.length - 1) * 5.4;
    }
    y = rule(y);
    font(10, "bold");
    doc.text(fz.sdcTitle, W / 2, y, { align: "center" });
    y = rows(fz.sdcRows, TIGHT, y + TIGHT);
    font(9);
    if (fz.internalData && fz.signature) {
      y += TIGHT;
      doc.text("Internal Data:", W / 2, y, { align: "center" });
      const intr: string[] = doc.splitTextToSize(fz.internalData, INNER);
      intr.forEach((t, i) => doc.text(t, W / 2, y + (i + 1) * 3.9, { align: "center" }));
      y += intr.length * 3.9 + TIGHT;
      doc.text("Receipt Signature:", W / 2, y, { align: "center" });
      const sig: string[] = doc.splitTextToSize(fz.signature, INNER);
      sig.forEach((t, i) => doc.text(t, W / 2, y + (i + 1) * 3.9, { align: "center" }));
      y += sig.length * 3.9;
    }
  }

  // ── QR code, with the shop stamp in the free space beside it ──
  const qrTop = y + AFTER_TEXT + 3.1;
  doc.setLineWidth(0.32);
  doc.setLineDashPattern([1.45, 0.85], 0);
  doc.line(PAD, y + AFTER_TEXT, right, y + AFTER_TEXT);
  doc.setLineDashPattern([], 0);
  const qr = qrModules(c.qrText);
  const cell = QR / qr.size;
  const qrLeft = (W - QR) / 2;
  for (let r = 0; r < qr.size; r++) {
    for (let col = 0; col < qr.size; col++) {
      if (!qr.dark(r, col)) continue;
      // Merge runs of dark cells into one rect: fewer objects, no hairline seams.
      let run = 1;
      while (col + run < qr.size && qr.dark(r, col + run)) run++;
      doc.rect(qrLeft + col * cell, qrTop + r * cell, cell * run + 0.02, cell + 0.02, "F");
      col += run - 1;
    }
  }
  if (stamp) {
    doc.addImage(stamp.png, "PNG", right - stamp.w, qrTop + QR / 2 - stamp.h / 2, stamp.w, stamp.h);
  }
  y = qrTop + QR - AFTER_TEXT + 3.2;

  // ── RRA: CIS receipt number, date and MRC ──
  if (c.fiscal) {
    y = rows(c.fiscal.cisRows, TIGHT, rule(y));
  }

  // ── Served by ──
  if (c.servedBy) {
    y = rows([{ label: "Served By", value: c.servedBy }], ROW, rule(y));
  }
  const footRule = y + AFTER_TEXT;
  doc.setLineWidth(0.32);
  doc.setLineDashPattern([1.45, 0.85], 0);
  doc.line(PAD, footRule, right, footRule);
  doc.setLineDashPattern([], 0);
  y = footRule;

  // ── Thank-you note ──
  if (c.notes.length) {
    font(8.5);
    y += 5.6;
    const noteRows = c.notes.flatMap((n) => doc.splitTextToSize(n, INNER) as string[]).slice(0, 4);
    noteRows.forEach((n, i) => doc.text(n, W / 2, y + i * 3.9, { align: "center" }));
    y += (noteRows.length - 1) * 3.9 + 2;
  }

  // ── RRA: the notice again at the bottom of COPY, TRAINING and PROFORMA receipts (CIS spec 11) ──
  if (c.fiscal?.notOfficial) {
    font(11, "bold");
    const bottom: string[] = doc.splitTextToSize(c.fiscal.notOfficial, INNER);
    y += 6.5;
    bottom.forEach((t, i) => doc.text(t, W / 2, y + i * 4.6, { align: "center" }));
    y += (bottom.length - 1) * 4.6;
  }

  // ── Sella line ──
  // "Powered by", then the Sella logo with its wordmark, centred as one line.
  const mid = y + 10.2;
  const gap = 1.8;
  doc.setFont("courier", "bold");
  doc.setFontSize(7.5);
  const label = "Powered by";
  const labelW = doc.getTextWidth(label);
  font(12, "bold");
  const markW = logo ? logo.w : doc.getTextWidth("Sella");
  const startX = (W - (labelW + gap + markW)) / 2;
  doc.setFont("courier", "bold");
  doc.setFontSize(7.5);
  doc.text(label, startX, mid + 0.9);
  if (logo) {
    doc.addImage(logo.png, "PNG", startX + labelW + gap, mid - logo.h / 2, logo.w, logo.h);
  } else {
    font(12, "bold");
    doc.text("Sella", startX + labelW + gap, mid + 1.5);
  }
  if (c.fiscal?.designation) {
    // Watermark over the whole receipt (CIS spec 11).
    const h = mid + 12.7;
    doc.saveGraphicsState();
    doc.setGState(new (doc as unknown as { GState: new (o: { opacity: number }) => unknown }).GState({ opacity: 0.12 }) as never);
    font(30, "bold");
    for (let wy = 60; wy < h; wy += 70) doc.text(c.fiscal.designation, W / 2, wy, { align: "center", angle: 35 });
    doc.restoreGraphicsState();
  }
  return mid + 12.7;
}

/** Real shop receipt, cut to the height of its content. */
export async function buildShopReceiptPdf(data: ReceiptData): Promise<jsPDF> {
  const { jsPDF: JsPDF } = await import("jspdf");
  const settled = toRwf(data.remaining) <= 0;
  const spec = data.branding ? brandingToPdfParts(data.branding, data.shopName, settled).stamp : null;
  const [stamp, logo, rraLogo] = await Promise.all([stampToPng(spec), logoToPng(), data.fiscal ? rraLogoToPng() : Promise.resolve(null)]);

  // Measure on a scratch page, then draw on a page of exactly that height.
  const scratch = new JsPDF({ unit: "mm", format: [W, 1000] });
  const height = draw(scratch, data, stamp, logo, rraLogo);
  const doc = new JsPDF({ unit: "mm", format: [W, height], compress: true });
  doc.setProperties({ title: `${data.shopName} · ${data.receiptNumber}`, creator: "Sella" });
  draw(doc, data, stamp, logo, rraLogo);
  return doc;
}
