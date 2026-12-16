import type { ReceiptData } from "@/lib/receipt";
import { cleanTin, isValidTin } from "@/lib/receiptBranding";
import { toRwf } from "@/lib/money";

/**
 * RRA EBM 2.1 quick-copy text (shown until the shop's VSDC device is active) and saved buyer TINs.
 *
 * Fiscal receipts are signed by the RRA VSDC (see rraVsdc.ts). Until a shop's
 * EBM device is active, this helper lays out the buyer TIN, items and total
 * after every sale for RRA's EBM 2.1 app. It never creates an SDC signature.
 */

export const EBM_PREFS_KEY = "sella_ebm_prefs_v1";
export const EBM_PREFS_SETTING = "ebm_prefs_v1";

export type EbmMode = "off" | "ask" | "always";

export type EbmPrefs = {
  mode: EbmMode;
  /** Saved buyer TINs keyed by phone digits, or by lower-case name when there is no phone. */
  buyers: Record<string, { name: string; tin: string }>;
};

/** The helper always shows for Pro shops whose EBM device is not active yet. */
export const DEFAULT_EBM_PREFS: EbmPrefs = { mode: "always", buyers: {} };

const MAX_BUYERS = 200;

export function ebmBuyerKey(name: string | null | undefined, phone: string | null | undefined): string {
  const digits = (phone || "").replace(/\D/g, "");
  if (digits.length >= 8) return `p:${digits.slice(-9)}`;
  const n = (name || "").trim().toLowerCase().replace(/\s+/g, " ");
  return n ? `n:${n}` : "";
}

export function sanitizeEbmPrefs(input: unknown): EbmPrefs {
  const raw = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  // With an active RRA device the owner chooses: sign every sale ("always"),
  // or only when the customer asks for an EBM receipt ("ask"). Older "off" means "ask".
  const mode: EbmMode = raw.mode === "always" ? "always" : raw.mode === "ask" || raw.mode === "off" ? "ask" : "always";
  const buyers: EbmPrefs["buyers"] = {};
  const src = raw.buyers && typeof raw.buyers === "object" ? (raw.buyers as Record<string, unknown>) : {};
  for (const [key, value] of Object.entries(src).slice(0, MAX_BUYERS)) {
    const v = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
    const tin = cleanTin(typeof v.tin === "string" ? v.tin : "");
    if (!key || !isValidTin(tin)) continue;
    buyers[key] = { name: String(v.name ?? "").trim().slice(0, 60), tin };
  }
  return { mode, buyers };
}

export function readEbmPrefs(): EbmPrefs {
  try {
    const raw = localStorage.getItem(EBM_PREFS_KEY);
    return raw ? sanitizeEbmPrefs(JSON.parse(raw)) : { ...DEFAULT_EBM_PREFS, buyers: {} };
  } catch {
    return { ...DEFAULT_EBM_PREFS, buyers: {} };
  }
}

export function writeEbmPrefs(next: EbmPrefs): EbmPrefs {
  const clean = sanitizeEbmPrefs(next);
  try {
    localStorage.setItem(EBM_PREFS_KEY, JSON.stringify(clean));
  } catch {
    /* blocked storage: keep the in-memory copy */
  }
  return clean;
}

export function hasStoredEbmPrefs(): boolean {
  try {
    return localStorage.getItem(EBM_PREFS_KEY) !== null;
  } catch {
    return false;
  }
}

export function saveBuyerTin(
  prefs: EbmPrefs,
  name: string,
  phone: string | null | undefined,
  tin: string
): EbmPrefs {
  const key = ebmBuyerKey(name, phone);
  const clean = cleanTin(tin);
  if (!key || !isValidTin(clean)) return prefs;
  return { ...prefs, buyers: { ...prefs.buyers, [key]: { name: name.trim(), tin: clean } } };
}

export function removeBuyerTin(prefs: EbmPrefs, key: string): EbmPrefs {
  const { [key]: _removed, ...rest } = prefs.buyers;
  void _removed;
  return { ...prefs, buyers: rest };
}

export function savedBuyerTin(prefs: EbmPrefs, name: string, phone: string | null | undefined): string {
  const key = ebmBuyerKey(name, phone);
  return key ? prefs.buyers[key]?.tin ?? "" : "";
}

/** Whether the post-sale card should show now, or wait for the cashier to ask for it. */
export function ebmShouldOffer(mode: EbmMode): "hidden" | "prompt" | "card" {
  return mode === "always" ? "card" : mode === "ask" ? "prompt" : "hidden";
}

const METHOD_LABEL: Record<string, string> = {
  cash: "Cash",
  momo: "MTN MoMo",
  airtel: "Airtel Money",
  bank: "Bank",
};

export type EbmLine = { index: number; name: string; quantity: number; unitPrice: number; total: number };

export function ebmLines(data: ReceiptData): EbmLine[] {
  return data.lines.map((l, i) => {
    const unitPrice = toRwf(l.unitPrice);
    return {
      index: i + 1,
      name: l.name,
      quantity: l.quantity,
      unitPrice,
      total: unitPrice * l.quantity,
    };
  });
}

const num = (n: number) => new Intl.NumberFormat("en-US").format(Math.round(n));

export function ebmItemsText(data: ReceiptData): string {
  return ebmLines(data)
    .map((l) => `${l.index}. ${l.name} | Qty ${l.quantity} | Unit ${num(l.unitPrice)} | Total ${num(l.total)}`)
    .join("\n");
}

/** One block for the EBM 2.1 app. Plain text so it pastes anywhere. */
export function buildEbmCopyText(data: ReceiptData, buyerTin: string): string {
  const tin = cleanTin(buyerTin);
  const pays = data.payments.map((p) => METHOD_LABEL[p.method] ?? "Cash").join(" + ");
  return [
    "EBM 2.1 helper (copied from Sella)",
    `Buyer TIN: ${isValidTin(tin) ? tin : "-"}`,
    `Buyer name: ${data.customerName || "-"}`,
    "Items:",
    ebmItemsText(data),
    data.discountAmount ? `Discount: ${num(toRwf(data.discountAmount))} RWF` : "",
    `Total: ${num(toRwf(data.total))} RWF`,
    `Payment: ${pays || "Credit (Ideni)"}`,
    `Sella receipt: ${data.receiptNumber}`,
  ]
    .filter(Boolean)
    .join("\n");
}
