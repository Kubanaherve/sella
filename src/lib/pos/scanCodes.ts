/**
 * Barcode text handling shared by the camera, Bluetooth/USB scanners and search.
 * Product lookup itself stays in `@/lib/barcode` (UPC-A ↔ EAN-13 variants).
 */

/** GS1 mod-10 check digit for EAN-8, UPC-A, EAN-13, GTIN-14. */
export function gtinCheckValid(code: string): boolean {
  if (!/^\d{8}$|^\d{12,14}$/.test(code)) return false;
  const digits = code.split("").map(Number);
  const check = digits.pop()!;
  let sum = 0;
  // Weights 3,1,3,1… from the rightmost data digit.
  for (let i = digits.length - 1, w = 3; i >= 0; i--, w = w === 3 ? 1 : 3) sum += digits[i] * w;
  return (10 - (sum % 10)) % 10 === check;
}

/** UPC-E (8 digits, number system 0/1) → UPC-A, so it matches stored codes. */
export function upcEToUpcA(upce: string): string | null {
  if (!/^[01]\d{7}$/.test(upce)) return null;
  const ns = upce[0];
  const d = upce.slice(1, 7);
  const check = upce[7];
  const last = d[5];
  let body: string;
  if ("012".includes(last)) body = `${d[0]}${d[1]}${last}0000${d[2]}${d[3]}${d[4]}`;
  else if (last === "3") body = `${d[0]}${d[1]}${d[2]}00000${d[3]}${d[4]}`;
  else if (last === "4") body = `${d[0]}${d[1]}${d[2]}${d[3]}00000${d[4]}`;
  else body = `${d[0]}${d[1]}${d[2]}${d[3]}${d[4]}0000${last}`;
  const upca = `${ns}${body}${check}`;
  return gtinCheckValid(upca) ? upca : null;
}

export type ScanFormat =
  | "ean_13"
  | "ean_8"
  | "upc_a"
  | "upc_e"
  | "code_128"
  | "code_39"
  | "itf"
  | "qr_code"
  | "unknown";

/**
 * Clean a decoded value. Returns null for reads that cannot be a real code
 * (failed check digit, control characters only), so a misread never adds an item.
 */
export function normalizeScan(raw: string, format: ScanFormat | string = "unknown"): string | null {
  // Drop AIM symbology identifiers (]E0, ]C1 …) some scanners prepend, and control chars.
  let v = String(raw ?? "")
    .replace(/^\][A-Za-z]\d/, "")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim();
  if (!v) return null;
  if (format === "upc_e" && /^\d{8}$/.test(v)) return upcEToUpcA(v);
  if (format === "ean_13" || format === "ean_8" || format === "upc_a") {
    return gtinCheckValid(v) ? v : null;
  }
  // Numeric codes of retail length from an unknown source (keyboard scanner):
  // a bad check digit is almost always a misread or typo.
  if (format === "unknown" && /^\d{8}$|^\d{12,13}$/.test(v) && !gtinCheckValid(v)) {
    // Keep it: internal shop codes can be 8/12/13 digits without a GS1 check digit.
    return v;
  }
  if (v.length > 128) v = v.slice(0, 128);
  return v;
}

/** Strip a configured prefix/suffix that a Bluetooth scanner adds around the code. */
export function stripAffixes(code: string, prefix?: string | null, suffix?: string | null): string {
  let v = code;
  if (prefix && v.startsWith(prefix)) v = v.slice(prefix.length);
  if (suffix && v.endsWith(suffix)) v = v.slice(0, v.length - suffix.length);
  return v.trim();
}

/**
 * Stops one product held in front of the camera from being added on every frame.
 *
 * - A code must be read on `confirmFrames` consecutive reads before it counts
 *   (1D codes misread more than QR; two agreeing reads remove most misreads).
 * - After a code is accepted it is ignored for `cooldownMs`, and after that
 *   until it has left the view for `goneMs` — so the cashier lifts the item
 *   away and presents it again to add a second unit.
 */
export class ScanGate {
  private candidate: { code: string; count: number } | null = null;
  private lastAccepted: { code: string; at: number; lastSeen: number } | null = null;

  constructor(
    private readonly opts: { confirmFrames?: number; cooldownMs?: number; goneMs?: number } = {}
  ) {}

  /** Feed the codes read in one frame. Returns the code to register, if any. */
  push(codes: readonly string[], now: number): string | null {
    const confirmFrames = this.opts.confirmFrames ?? 2;
    const cooldownMs = this.opts.cooldownMs ?? 1200;
    const goneMs = this.opts.goneMs ?? 700;

    // Judge "has it left the view" on the previous sighting, before this frame updates it.
    const fresh = codes.filter((c) => {
      const la = this.lastAccepted;
      if (!la || la.code !== c) return true;
      const cooled = now - la.at >= cooldownMs;
      const leftView = now - la.lastSeen >= goneMs;
      return cooled && leftView;
    });
    if (this.lastAccepted && codes.includes(this.lastAccepted.code) && !fresh.includes(this.lastAccepted.code)) {
      this.lastAccepted.lastSeen = now;
    }
    const code = fresh[0];
    if (!code) {
      if (!codes.length) this.candidate = null;
      return null;
    }
    if (this.candidate?.code === code) this.candidate.count += 1;
    else this.candidate = { code, count: 1 };
    if (this.candidate.count < confirmFrames) return null;
    this.candidate = null;
    this.lastAccepted = { code, at: now, lastSeen: now };
    return code;
  }

  /** A frame went by with nothing readable in it. */
  empty(now: number): void {
    this.push([], now);
  }

  reset(): void {
    this.candidate = null;
    this.lastAccepted = null;
  }
}

/**
 * Best guess of the symbology for a code that arrived without one (keyboard
 * scanner or typed). Only GS1 codes with a valid check digit are named; other
 * codes return null rather than a made-up format.
 */
export function guessFormat(code: string): "ean_13" | "upc_a" | "ean_8" | null {
  if (/^\d{13}$/.test(code) && gtinCheckValid(code)) return "ean_13";
  if (/^\d{12}$/.test(code) && gtinCheckValid(code)) return "upc_a";
  if (/^\d{8}$/.test(code) && gtinCheckValid(code)) return "ean_8";
  return null;
}

/**
 * A QR code is only treated as a product code when it looks like one: short,
 * no spaces, not a link, payment string or contact card. Everything else
 * (MoMo pay QR, websites, Wi-Fi) is reported as "not a product code".
 */
export function isProductQr(value: string): boolean {
  const v = value.trim();
  if (!v || v.length > 64) return false;
  if (/^[a-z][a-z0-9+.-]*:/i.test(v)) return false; // https:, tel:, WIFI:, BEGIN:VCARD …
  if (/\s/.test(v)) return false;
  return /^[A-Za-z0-9._\-/+]+$/.test(v);
}

export type ScanResult = { code: string; format: string | null };
