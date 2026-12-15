/**
 * Till preferences kept on this device (localStorage): they describe the
 * device and its hardware, not shared shop data.
 */
import type { TaxCode } from "@/lib/pos/pricing";
import type { PaperWidth } from "@/lib/pos/escpos";

export type VisualMode = "off" | "suggest" | "auto";

export type PosSettings = {
  /** Show VAT lines (shop is VAT-registered). Totals never change: prices include VAT. */
  vatRegistered: boolean;
  /** Tax type for products saved without an RRA tax type. */
  defaultTaxType: TaxCode;
  /** Haptic tick on scan (native apps). Sound uses the existing till-sound switch. */
  vibration: boolean;
  /** Bluetooth/USB keyboard scanner affixes to strip. */
  scannerPrefix: string;
  scannerSuffix: string;
  /** Camera reads that must agree before a code is added. */
  confirmFrames: number;
  visualMode: VisualMode;
  /** 0–1 similarity a visual match needs before it is offered (suggest) or added (auto). */
  visualThreshold: number;
  paperWidth: PaperWidth;
  /** "native" GS ( k, "raster" image (works on nearly every printer), or "off". */
  printQr: "native" | "raster" | "off";
  autoCut: boolean;
  /** Print right after Charge when a printer is connected. */
  autoPrint: boolean;
  /**
   * Exact text of the shop's own MTN MoMoPay / Airtel merchant QR sticker,
   * captured by scanning it once. Shown unchanged at checkout and on unpaid
   * receipts. Sella never builds a payment QR format itself. Public data only.
   */
  paymentQrPayload: string;
  /** Shown under the QR, e.g. "MoMoPay 123456 · Bijoux Shop". */
  paymentQrLabel: string;
  receiptFooter: string;
};

export const DEFAULT_POS_SETTINGS: PosSettings = {
  vatRegistered: false,
  defaultTaxType: "B",
  vibration: true,
  scannerPrefix: "",
  scannerSuffix: "",
  confirmFrames: 2,
  visualMode: "suggest",
  visualThreshold: 0.86,
  paperWidth: 58,
  printQr: "raster",
  autoCut: true,
  autoPrint: false,
  paymentQrPayload: "",
  paymentQrLabel: "",
  receiptFooter: "",
};

const KEY = "sella_pos_settings_v1";
const listeners = new Set<(s: PosSettings) => void>();

function sanitize(raw: unknown): PosSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<PosSettings>;
  const d = DEFAULT_POS_SETTINGS;
  const tax = r.defaultTaxType;
  return {
    vatRegistered: typeof r.vatRegistered === "boolean" ? r.vatRegistered : d.vatRegistered,
    defaultTaxType: tax === "A" || tax === "B" || tax === "C" || tax === "D" ? tax : d.defaultTaxType,
    vibration: typeof r.vibration === "boolean" ? r.vibration : d.vibration,
    scannerPrefix: typeof r.scannerPrefix === "string" ? r.scannerPrefix.slice(0, 8) : d.scannerPrefix,
    scannerSuffix: typeof r.scannerSuffix === "string" ? r.scannerSuffix.slice(0, 8) : d.scannerSuffix,
    confirmFrames: Math.max(1, Math.min(4, Math.round(Number(r.confirmFrames) || d.confirmFrames))),
    visualMode: r.visualMode === "off" || r.visualMode === "auto" || r.visualMode === "suggest" ? r.visualMode : d.visualMode,
    visualThreshold: Math.max(0.5, Math.min(0.99, Number(r.visualThreshold) || d.visualThreshold)),
    paperWidth: r.paperWidth === 80 ? 80 : 58,
    printQr: r.printQr === "native" || r.printQr === "off" ? r.printQr : "raster",
    autoCut: typeof r.autoCut === "boolean" ? r.autoCut : d.autoCut,
    autoPrint: typeof r.autoPrint === "boolean" ? r.autoPrint : d.autoPrint,
    paymentQrPayload: typeof r.paymentQrPayload === "string" ? r.paymentQrPayload.trim().slice(0, 512) : "",
    paymentQrLabel: typeof r.paymentQrLabel === "string" ? r.paymentQrLabel.trim().slice(0, 60) : "",
    receiptFooter: typeof r.receiptFooter === "string" ? r.receiptFooter.slice(0, 120) : "",
  };
}

export function readPosSettings(): PosSettings {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? sanitize(JSON.parse(raw)) : { ...DEFAULT_POS_SETTINGS };
  } catch {
    return { ...DEFAULT_POS_SETTINGS };
  }
}

export function writePosSettings(patch: Partial<PosSettings>): PosSettings {
  const next = sanitize({ ...readPosSettings(), ...patch });
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* private mode: keeps the in-memory value */
  }
  for (const l of listeners) l(next);
  return next;
}

export function subscribePosSettings(fn: (s: PosSettings) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
