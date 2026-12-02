import type { StampColor, StampSeal, StampShape, StampSpec } from "@/lib/receiptStamp";

/** Sella Pro: custom receipt header, footer, and official digital company stamp. */

export const RECEIPT_BRANDING_KEY = "sella_receipt_branding_v1";
/** Same JSON is mirrored to app_settings so a second device gets the same receipts. */
export const RECEIPT_BRANDING_SETTING = "receipt_branding_v1";

export type StampMode = "off" | "auto" | "upload";

export type ReceiptBranding = {
  /** Header: business tagline. */
  tagline: string;
  /** Header: TIN (Rwanda tax number). */
  tin: string;
  address: string;
  phone: string;
  /** Footer: thank-you note or return policy. */
  footer: string;
  stampMode: StampMode;
  stampShape: StampShape;
  stampSeal: StampSeal;
  stampColor: StampColor;
  /** Shown on the stamp. Defaults to Kigali. */
  stampLocation: string;
  /** Transparent PNG data URL used when stampMode is "upload". */
  stampImage: string | null;
};

export const DEFAULT_RECEIPT_BRANDING: ReceiptBranding = {
  tagline: "",
  tin: "",
  address: "",
  phone: "",
  footer: "",
  stampMode: "off",
  stampShape: "circle",
  stampSeal: "PAID / APPROVED",
  stampColor: "blue",
  stampLocation: "Kigali",
  stampImage: null,
};

const LIMITS = {
  tagline: 60,
  address: 80,
  phone: 24,
  footer: 160,
  location: 24,
} as const;

/** Rwanda TINs are 9 digits. */
export function cleanTin(raw: string): string {
  return raw.replace(/\D/g, "").slice(0, 9);
}

export function isValidTin(raw: string): boolean {
  return /^\d{9}$/.test(raw);
}

function text(value: unknown, max: number): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

/** Normalises anything read from storage or the server. Never throws. */
export function sanitizeBranding(input: unknown): ReceiptBranding {
  const raw = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const image =
    typeof raw.stampImage === "string" && raw.stampImage.startsWith("data:image/png;base64,")
      ? raw.stampImage
      : null;
  const mode = pick<StampMode>(raw.stampMode, ["off", "auto", "upload"], "off");
  return {
    tagline: text(raw.tagline, LIMITS.tagline),
    tin: cleanTin(typeof raw.tin === "string" ? raw.tin : ""),
    address: text(raw.address, LIMITS.address),
    phone: text(raw.phone, LIMITS.phone),
    footer: text(raw.footer, LIMITS.footer),
    stampMode: mode === "upload" && !image ? "off" : mode,
    stampShape: pick<StampShape>(raw.stampShape, ["circle", "rect"], "circle"),
    stampSeal: pick<StampSeal>(
      raw.stampSeal,
      ["PAID", "APPROVED", "PAID / APPROVED"],
      "PAID / APPROVED"
    ),
    stampColor: pick<StampColor>(raw.stampColor, ["blue", "navy", "red"], "blue"),
    stampLocation: text(raw.stampLocation, LIMITS.location) || "Kigali",
    stampImage: image,
  };
}

export function readBranding(): ReceiptBranding {
  try {
    const raw = localStorage.getItem(RECEIPT_BRANDING_KEY);
    return raw ? sanitizeBranding(JSON.parse(raw)) : { ...DEFAULT_RECEIPT_BRANDING };
  } catch {
    return { ...DEFAULT_RECEIPT_BRANDING };
  }
}

export function writeBranding(next: ReceiptBranding): ReceiptBranding {
  const clean = sanitizeBranding(next);
  try {
    localStorage.setItem(RECEIPT_BRANDING_KEY, JSON.stringify(clean));
  } catch {
    /* storage full or blocked: the in-memory copy still works this session */
  }
  return clean;
}

export function brandingIsEmpty(b: ReceiptBranding): boolean {
  return (
    !b.tagline && !b.tin && !b.address && !b.phone && !b.footer && b.stampMode === "off"
  );
}

/**
 * A stamp that says PAID on a receipt with money still owed would mislead the client,
 * so unsettled receipts only ever carry the APPROVED seal.
 */
export function sealForBalance(seal: StampSeal, settled: boolean): StampSeal {
  return settled ? seal : "APPROVED";
}

export function stampSpecFor(b: ReceiptBranding, shopName: string, settled = true): StampSpec | null {
  if (b.stampMode === "off") return null;
  return {
    shape: b.stampShape,
    shopName,
    tin: b.tin,
    location: b.stampLocation,
    seal: sealForBalance(b.stampSeal, settled),
    color: b.stampColor,
    image: b.stampMode === "upload" ? b.stampImage : null,
  };
}

/** Greedy word wrap by character budget. Long single words are hard-split. */
export function wrapLines(value: string, perLine: number, maxLines: number): string[] {
  const words = value.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (let word of words) {
    while (word.length > perLine) {
      if (current) {
        lines.push(current);
        current = "";
      }
      lines.push(word.slice(0, perLine));
      word = word.slice(perLine);
    }
    if (!current) current = word;
    else if (`${current} ${word}`.length <= perLine) current = `${current} ${word}`;
    else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = `${kept[maxLines - 1].replace(/…$/, "").slice(0, perLine - 1)}…`;
    return kept;
  }
  return lines;
}

/** What the PDF renderer needs. Empty strings and nulls mean "draw nothing". */
export type PdfBrandingParts = {
  headline: string;
  detail: string;
  footerLines: string[];
  stamp: StampSpec | null;
};

export function brandingToPdfParts(b: ReceiptBranding, shopName: string, settled = true): PdfBrandingParts {
  const detail = [b.tin ? `TIN ${b.tin}` : "", b.address, b.phone].filter(Boolean).join("  ·  ");
  return {
    headline: b.tagline,
    detail,
    footerLines: b.footer ? wrapLines(b.footer, 54, 3) : [],
    stamp: stampSpecFor(b, shopName, settled),
  };
}

/** Loads a picked image, scales it down, and returns a PNG data URL that keeps transparency. */
export async function stampImageToPngDataUrl(file: File, maxSide = 480): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("not-an-image");
  if (file.size > 4 * 1024 * 1024) throw new Error("too-large");
  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("unreadable"));
      el.src = bitmapUrl;
    });
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas");
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL("image/png");
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

export function hasStoredBranding(): boolean {
  try {
    return localStorage.getItem(RECEIPT_BRANDING_KEY) !== null;
  } catch {
    return false;
  }
}
