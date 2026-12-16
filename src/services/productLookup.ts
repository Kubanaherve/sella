/**
 * Optional product details for a scanned retail barcode, from Open Food Facts
 * (free, open database of packaged food, drinks and household products).
 *
 * Rules:
 * - Only EAN-13 / EAN-8 / UPC-A codes with a valid check digit are looked up.
 * - Online only, 4 s timeout, never throws: no answer means "type it yourself".
 * - Only fields the database actually has are returned; nothing is guessed.
 *   Category is not filled: the database's categories do not match a shop's.
 * - Answers (including "not found") are remembered on the device for 7 days.
 */
import { gtinCheckValid } from "@/lib/pos/scanCodes";

export type ProductLookup = {
  name: string;
  brand: string | null;
  /** Package size as printed, e.g. "500 ml", "1 kg". */
  size: string | null;
  imageUrl: string | null;
  source: "Open Food Facts";
};

const CACHE_KEY = "sella_product_lookup_v2";
const TTL_MS = 7 * 24 * 60 * 60 * 1000;
const TIMEOUT_MS = 4000;

type CacheEntry = { at: number; value: ProductLookup | null };

function readCache(): Record<string, CacheEntry> {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY) || "{}") as Record<string, CacheEntry>;
  } catch {
    return {};
  }
}

function writeCache(code: string, value: ProductLookup | null) {
  try {
    const all = readCache();
    all[code] = { at: Date.now(), value };
    // Keep the newest 300 answers.
    const keys = Object.keys(all).sort((a, b) => all[b].at - all[a].at);
    for (const k of keys.slice(300)) delete all[k];
    localStorage.setItem(CACHE_KEY, JSON.stringify(all));
  } catch {
    /* storage full or blocked: lookups still work, just not remembered */
  }
}

export function canLookUp(code: string): boolean {
  return /^\d{8}$|^\d{12,13}$/.test(code) && gtinCheckValid(code);
}

function clean(v: unknown, max = 120): string | null {
  if (typeof v !== "string") return null;
  const t = v.replace(/\s+/g, " ").trim();
  return t ? t.slice(0, max) : null;
}

/** Company names ("COCA-COLA SERVICES SA/NV") and brands already in the name are left out. */
const COMPANY = /\b(s\.?a\.?|n\.?v\.?|ltd|limited|inc|gmbh|plc|llc|services|company|group|corp(oration)?)\b|\//i;
function brandAdds(brand: string | null, name: string): brand is string {
  if (!brand || brand.length > 20 || COMPANY.test(brand)) return false;
  const first = brand.toLowerCase().split(/[\s-]+/)[0];
  return !name.toLowerCase().includes(first);
}

export function parseOpenFoodFacts(json: unknown): ProductLookup | null {
  const root = json as { status?: number; product?: Record<string, unknown> } | null;
  if (!root || root.status !== 1 || !root.product) return null;
  const p = root.product;
  const name = clean(p.product_name) ?? clean(p.product_name_en) ?? clean(p.product_name_fr) ?? clean(p.generic_name);
  if (!name) return null;
  const brand = clean(String(p.brands ?? "").split(",")[0]);
  const size = clean(p.quantity, 40);
  const img = clean(p.image_front_small_url, 400) ?? clean(p.image_front_url, 400);
  return {
    name: brandAdds(brand, name) ? `${brand} ${name}` : name,
    brand,
    size,
    imageUrl: img && /^https:\/\//.test(img) ? img : null,
    source: "Open Food Facts",
  };
}

export async function lookUpProduct(code: string): Promise<ProductLookup | null> {
  if (!canLookUp(code)) return null;
  const cached = readCache()[code];
  if (cached && Date.now() - cached.at < TTL_MS) return cached.value;
  if (typeof navigator !== "undefined" && navigator.onLine === false) return null;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(
      `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=product_name,product_name_en,product_name_fr,generic_name,brands,quantity,image_front_small_url,image_front_url`,
      { signal: ctrl.signal, headers: { Accept: "application/json" } }
    );
    if (res.status === 404) {
      writeCache(code, null);
      return null;
    }
    if (!res.ok) return null;
    const value = parseOpenFoodFacts(await res.json());
    writeCache(code, value);
    return value;
  } catch {
    return null; // offline, slow or blocked: the person types the details
  } finally {
    clearTimeout(timer);
  }
}
