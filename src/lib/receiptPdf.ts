import type { jsPDF } from "jspdf";
import { BRAND } from "@/lib/brand";
import { accountHost } from "@/lib/site";
import { clientDisplayName, formatCurrency } from "@/lib/kinyarwanda";
import { toRwf } from "@/lib/money";
import { brandingToPdfParts } from "@/lib/receiptBranding";
import { stampSvgString, STAMP_VIEWBOX, type StampSpec } from "@/lib/receiptStamp";
import { ui } from "@/lib/uiLang";
import { labelMethod, shopInitials, type ReceiptData } from "@/lib/receipt";

/**
 * A real shop receipt: the shop's name on a Sella-blue header, the client,
 * every item with quantity and price, totals, how it was paid, and the shop's
 * thank-you note. Drawn as vector text, so it stays sharp when zoomed and
 * weighs a few KB, light enough for WhatsApp on mobile data.
 *
 * Layout follows the receipt card in the promo video (promo-video/src/components/PdfPreviewCard.tsx).
 */

const W = 105; // mm, A6 width: reads well on a phone, prints on A4/A6
const PAD = 8;
const INNER = W - PAD * 2;

type RGB = [number, number, number];
const DEEP: RGB = [11, 63, 204]; // #0B3FCC
const PRIMARY: RGB = [29, 78, 216]; // #1D4ED8
const ACCENT: RGB = [59, 130, 246]; // #3B82F6
const INK: RGB = [15, 23, 42]; // #0F172A
const BODY: RGB = [51, 65, 85]; // #334155
const MUTED: RGB = [100, 116, 139]; // #64748B
const HAIR: RGB = [226, 232, 240]; // #E2E8F0
const SOFT: RGB = [248, 250, 252]; // #F8FAFC
const TINT: RGB = [239, 246, 255]; // #EFF6FF
const GREEN: RGB = [21, 128, 61];
const AMBER: RGB = [180, 83, 9];
const RED: RGB = [190, 18, 60];

const mix = (a: RGB, b: RGB, t: number): RGB => [
  Math.round(a[0] + (b[0] - a[0]) * t),
  Math.round(a[1] + (b[1] - a[1]) * t),
  Math.round(a[2] + (b[2] - a[2]) * t),
];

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
      const widthMm = spec.shape === "circle" ? 26 : 34;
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
      const h = 6; // mm
      return { png: canvas.toDataURL("image/png"), w: h * ratio, h };
    } finally {
      URL.revokeObjectURL(url);
    }
  } catch {
    return null;
  }
}

function dateLine(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const date = d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
  const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  return `${date} · ${time}`;
}

/** Draws the receipt and returns the height used, so the page can be cut to fit. */
function draw(doc: jsPDF, data: ReceiptData, stamp: Stamp, logo: Logo): number {
  const settled = toRwf(data.remaining) <= 0;
  const brand = data.branding ? brandingToPdfParts(data.branding, data.shopName, settled) : null;
  const fill = (c: RGB) => doc.setFillColor(c[0], c[1], c[2]);
  const color = (c: RGB) => doc.setTextColor(c[0], c[1], c[2]);
  const stroke = (c: RGB) => doc.setDrawColor(c[0], c[1], c[2]);
  const font = (style: "normal" | "bold", size: number) => {
    doc.setFont("helvetica", style);
    doc.setFontSize(size);
  };
  const right = W - PAD;

  // ── Header band: the shop, not Sella ────────────────────────────────────
  const subtitle = brand?.headline || "";
  const detail = brand?.detail || [data.shopPhone, data.shopEmail].filter(Boolean).join("  ·  ");
  font("bold", 15);
  const nameLines: string[] = doc.splitTextToSize(data.shopName.trim() || "Shop", INNER - 40).slice(0, 2);
  const bandH = 22 + (nameLines.length - 1) * 6 + (subtitle ? 4.5 : 0) + (detail ? 4.5 : 0);

  // Diagonal-feel gradient from deep to accent, in thin slices.
  const slices = 42;
  for (let i = 0; i < slices; i++) {
    const t = i / (slices - 1);
    fill(t < 0.55 ? mix(DEEP, PRIMARY, t / 0.55) : mix(PRIMARY, ACCENT, (t - 0.55) / 0.45));
    doc.rect((W / slices) * i, 0, W / slices + 0.3, bandH, "F");
  }

  // Shop initials tile
  const tile = 12;
  doc.setGState(doc.GState({ opacity: 0.18 }));
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(PAD, 8, tile, tile, 3, 3, "F");
  doc.setGState(doc.GState({ opacity: 1 }));
  font("bold", 11);
  doc.setTextColor(255, 255, 255);
  doc.text(shopInitials(data.shopName), PAD + tile / 2, 8 + tile / 2 + 1.4, { align: "center" });

  // Receipt pill
  font("bold", 7);
  const pill = ui("RESI", "RECEIPT");
  const pillW = doc.getTextWidth(pill) + 6;
  doc.setGState(doc.GState({ opacity: 0.2 }));
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(right - pillW, 9, pillW, 6, 1.6, 1.6, "F");
  doc.setGState(doc.GState({ opacity: 1 }));
  doc.setTextColor(255, 255, 255);
  doc.text(pill, right - pillW / 2, 13.1, { align: "center" });

  let y = 12.2;
  const textX = PAD + tile + 4;
  font("bold", 15);
  doc.setTextColor(255, 255, 255);
  nameLines.forEach((line, i) => doc.text(line, textX, y + i * 6));
  y += (nameLines.length - 1) * 6 + 5;
  font("normal", 8);
  doc.setTextColor(219, 234, 254);
  if (subtitle) {
    doc.text(doc.splitTextToSize(subtitle, INNER - tile - 4)[0], textX, y);
    y += 4.5;
  }
  if (detail) {
    doc.text(doc.splitTextToSize(detail, INNER - tile - 4)[0], textX, y);
  }

  // ── Client and receipt details ──────────────────────────────────────────
  y = bandH;
  fill(SOFT);
  doc.rect(0, y, W, 17, "F");
  stroke(HAIR);
  doc.setLineWidth(0.25);
  doc.line(0, y + 17, W, y + 17);

  font("bold", 6.5);
  color(MUTED);
  doc.text(ui("UMUKIRIYA", "CUSTOMER"), PAD, y + 5.5);
  doc.text(`${ui("RESI NO.", "RECEIPT NO.")}`, right, y + 5.5, { align: "right" });
  font("bold", 10);
  color(INK);
  doc.text(doc.splitTextToSize(clientDisplayName(data.customerName), INNER / 2)[0], PAD, y + 10.5);
  font("bold", 9);
  doc.text(data.receiptNumber, right, y + 10.5, { align: "right" });
  font("normal", 7.5);
  color(BODY);
  if (data.customerPhone) doc.text(data.customerPhone, PAD, y + 14.5);
  doc.text(dateLine(data.createdAt), right, y + 14.5, { align: "right" });

  // ── Items ───────────────────────────────────────────────────────────────
  y += 17 + 7;
  const colQty = PAD + INNER * 0.5;
  const colPrice = PAD + INNER * 0.72;
  font("bold", 6.5);
  color(MUTED);
  doc.text(ui("IGICURUZWA", "ITEM"), PAD, y);
  doc.text(ui("UMUBARE", "QTY"), colQty, y, { align: "center" });
  doc.text(ui("IGICIRO", "PRICE"), colPrice, y, { align: "right" });
  doc.text(ui("AMAFARANGA", "AMOUNT"), right, y, { align: "right" });
  y += 2.5;
  stroke(HAIR);
  doc.setLineWidth(0.4);
  doc.line(PAD, y, right, y);
  y += 5;

  for (const line of data.lines) {
    font("bold", 8.5);
    color(INK);
    const nameRows: string[] = doc.splitTextToSize(line.name, INNER * 0.44);
    nameRows.forEach((row, i) => doc.text(row, PAD, y + i * 3.8));
    font("normal", 8.5);
    color(BODY);
    doc.text(`×${line.quantity}`, colQty, y, { align: "center" });
    doc.text(formatCurrency(toRwf(line.unitPrice)), colPrice, y, { align: "right" });
    font("bold", 8.5);
    color(INK);
    doc.text(formatCurrency(toRwf(line.unitPrice) * line.quantity), right, y, { align: "right" });
    y += (nameRows.length - 1) * 3.8 + 3;
    stroke([241, 245, 249]);
    doc.setLineWidth(0.25);
    doc.line(PAD, y, right, y);
    y += 5;
  }

  // ── Totals ──────────────────────────────────────────────────────────────
  const discount = toRwf(data.discountAmount ?? 0);
  const row = (label: string, value: string, tone: RGB = BODY, bold = false) => {
    font(bold ? "bold" : "normal", 8.5);
    color(tone);
    doc.text(label, PAD + INNER * 0.4, y);
    doc.text(value, right, y, { align: "right" });
    y += 5;
  };
  if (discount > 0) {
    row(ui("Igiteranyo", "Subtotal"), formatCurrency(toRwf(data.total) + discount));
    row(ui("Igabanyirizwa", "Discount"), `-${formatCurrency(discount)}`);
  }

  // Total box
  y += 1;
  fill(TINT);
  doc.setDrawColor(191, 219, 254);
  doc.setLineWidth(0.3);
  doc.roundedRect(PAD, y, INNER, 15, 3, 3, "FD");
  font("bold", 7);
  color(PRIMARY);
  doc.text(ui("YOSE HAMWE", "TOTAL"), PAD + 4, y + 6);
  const status =
    data.paymentStatus === "paid"
      ? { text: ui("YISHYUWE", "PAID"), tone: GREEN }
      : data.paymentStatus === "partial"
        ? { text: ui("YISHYUWE IGICE", "PART PAID"), tone: AMBER }
        : { text: ui("IDENI", "ON CREDIT"), tone: RED };
  font("bold", 6.5);
  color(status.tone);
  doc.text(status.text, PAD + 4, y + 11);
  font("bold", 15);
  color(DEEP);
  doc.text(formatCurrency(toRwf(data.total)), right - 4, y + 9.8, { align: "right" });
  y += 15 + 7;

  // ── Payment ─────────────────────────────────────────────────────────────
  for (const p of data.payments.filter((p) => toRwf(p.amount) > 0)) {
    const label = p.referenceNumber ? `${labelMethod(p.method)} · ${p.referenceNumber}` : labelMethod(p.method);
    row(label, formatCurrency(toRwf(p.amount)));
  }
  if (data.cashTendered && data.cashTendered > toRwf(data.paid)) {
    row(ui("Amafaranga yatanzwe", "Cash given"), formatCurrency(toRwf(data.cashTendered)));
  }
  if (data.changeDue && data.changeDue > 0) row(ui("Garura", "Change"), formatCurrency(toRwf(data.changeDue)));
  row(ui("Yishyuwe", "Paid"), formatCurrency(toRwf(data.paid)), INK, true);
  if (!settled) row(ui("Asigaye kwishyurwa", "Balance due"), formatCurrency(toRwf(data.remaining)), RED, true);

  // ── Footer: thank-you note and stamp ────────────────────────────────────
  y += 2;
  stroke(HAIR);
  doc.setLineDashPattern([1, 1], 0);
  doc.line(PAD, y, right, y);
  doc.setLineDashPattern([], 0);
  y += 7;

  const thanks =
    brand?.footerLines.length
      ? brand.footerLines
      : [data.thankYouMessage?.trim() || ui(`Murakoze guhaha kuri ${data.shopName}!`, `Thank you for shopping at ${data.shopName}!`)];
  const noteWidth = stamp ? INNER - stamp.w - 4 : INNER;
  font("bold", 9);
  color(INK);
  const noteRows: string[] = thanks.flatMap((t) => doc.splitTextToSize(t, noteWidth));
  noteRows.slice(0, 4).forEach((r, i) => doc.text(r, stamp ? PAD : W / 2, y + i * 4.2, { align: stamp ? "left" : "center" }));
  const noteH = Math.min(noteRows.length, 4) * 4.2;
  if (stamp) {
    doc.addImage(stamp.png, "PNG", right - stamp.w, y - 4, stamp.w, stamp.h);
  }
  y += Math.max(noteH, stamp ? stamp.h - 2 : 0) + 4;

  // ── Brand line: Sella logo on the left, where it comes from on the right ──
  stroke(HAIR);
  doc.setLineDashPattern([1, 1], 0);
  doc.line(PAD, y, right, y);
  doc.setLineDashPattern([], 0);
  y += 4;
  const lineH = logo ? logo.h : 5;
  if (logo) {
    doc.addImage(logo.png, "PNG", PAD, y, logo.w, logo.h);
  } else {
    font("bold", 9);
    color(DEEP);
    doc.text("Sella", PAD, y + lineH / 2 + 1.2);
  }
  doc.setFont("courier", "normal");
  doc.setFontSize(6.5);
  color(MUTED);
  doc.text(`Powered by ${accountHost()}`, right, y + lineH / 2 + 0.8, { align: "right" });
  y += lineH;
  return y + PAD;
}

/** Real shop receipt, cut to the height of its content. */
export async function buildShopReceiptPdf(data: ReceiptData): Promise<jsPDF> {
  const { jsPDF: JsPDF } = await import("jspdf");
  const settled = toRwf(data.remaining) <= 0;
  const spec = data.branding ? brandingToPdfParts(data.branding, data.shopName, settled).stamp : null;
  const [stamp, logo] = await Promise.all([stampToPng(spec), logoToPng()]);

  // Measure on a scratch page, then draw on a page of exactly that height.
  const scratch = new JsPDF({ unit: "mm", format: [W, 1000] });
  const height = Math.max(120, draw(scratch, data, stamp, logo));
  const doc = new JsPDF({ unit: "mm", format: [W, height], compress: true });
  doc.setProperties({ title: `${data.shopName} · ${data.receiptNumber}`, creator: "Sella" });
  draw(doc, data, stamp, logo);
  return doc;
}
