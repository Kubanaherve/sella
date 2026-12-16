/**
 * Visual product matching for the till (Engine B).
 *
 * Four separate steps, kept separate on purpose:
 *  1. Region: the cashier holds the product inside the scan frame. There is
 *     no object detector here, so no bounding box is invented — the frame
 *     itself is highlighted when a match is offered.
 *  2. Description: `describe()` turns the region into an appearance vector.
 *  3. Catalogue identification: nearest reference views of the shop's own
 *     products (their photo + views learnt from verified barcode scans).
 *  4. Registration: only the till adds to the bill — after the cashier taps
 *     the suggestion, or (auto mode) after the same confident answer held
 *     for several consecutive frames. Look-alikes never resolve silently.
 *
 * Swap the engine for a learned model by implementing `VisualEngine`.
 */
import type { InventoryItem } from "@/db/types";
import { centreSquare, decide, describe, rank, type Candidate, type Pixels } from "@/lib/pos/visualDescriptor";
import { posDb, type VisualRef } from "@/services/pos/posStore";

export interface VisualEngine {
  readonly name: string;
  /** Vector for a region, or null when the region is blank (nothing presented). */
  embed(region: Pixels): number[] | null;
}

/** Below this mean gradient the region is a plain surface: nothing is presented. */
const MIN_TEXTURE = 6;

export const appearanceEngine: VisualEngine = {
  name: "appearance-v1",
  embed(region) {
    const d = describe(centreSquare(region));
    return d.texture < MIN_TEXTURE ? null : d.vector;
  },
};

const MAX_TAUGHT_PER_PRODUCT = 6;

export type VisualMatch = {
  candidates: Array<Candidate & { item: InventoryItem }>;
  /** A single confident answer, or null (show candidates, never add). */
  confident: (Candidate & { item: InventoryItem }) | null;
};

export class VisualRecognitionService {
  private refs: VisualRef[] = [];
  private items = new Map<string, InventoryItem>();

  constructor(
    private readonly ownerKey: string,
    private readonly engine: VisualEngine = appearanceEngine
  ) {}

  get referenceCount(): number {
    return this.refs.length;
  }

  get productCount(): number {
    return new Set(this.refs.map((r) => r.product_id)).size;
  }

  /** Load stored views and build missing ones from product photos (in the background). */
  async load(products: readonly InventoryItem[], onProgress?: () => void): Promise<void> {
    this.items = new Map(products.map((p) => [p.id, p]));
    const stored = await posDb.visual_refs.where("owner_key").equals(this.ownerKey).toArray();
    this.refs = stored.filter((r) => this.items.has(r.product_id));
    onProgress?.();
    const haveImage = new Set(this.refs.filter((r) => r.origin === "image").map((r) => r.source_key));
    for (const p of products) {
      const url = p.image_url?.trim();
      if (!url || haveImage.has(`${p.id}|${url}`)) continue;
      const pixels = await loadImagePixels(url).catch(() => null);
      if (!pixels) continue;
      const vector = this.engine.embed(pixels);
      if (!vector) continue;
      const ref: VisualRef = {
        id: crypto.randomUUID(),
        owner_key: this.ownerKey,
        product_id: p.id,
        origin: "image",
        source_key: `${p.id}|${url}`,
        vector,
        created_at: new Date().toISOString(),
      };
      // An old photo of the same product is replaced.
      const old = this.refs.filter((r) => r.product_id === p.id && r.origin === "image");
      if (old.length) await posDb.visual_refs.bulkDelete(old.map((o) => o.id));
      await posDb.visual_refs.put(ref);
      this.refs = [...this.refs.filter((r) => !(r.product_id === p.id && r.origin === "image")), ref];
      onProgress?.();
    }
  }

  /** Learn how a product looks at this till (called after a verified barcode scan or a confirmed suggestion). */
  async teach(productId: string, region: Pixels): Promise<boolean> {
    if (!this.items.has(productId)) return false;
    const vector = this.engine.embed(region);
    if (!vector) return false;
    const mine = this.refs
      .filter((r) => r.product_id === productId && r.origin === "taught")
      .sort((a, b) => a.created_at.localeCompare(b.created_at));
    const drop = mine.length >= MAX_TAUGHT_PER_PRODUCT ? mine.slice(0, mine.length - MAX_TAUGHT_PER_PRODUCT + 1) : [];
    if (drop.length) await posDb.visual_refs.bulkDelete(drop.map((d) => d.id));
    const ref: VisualRef = {
      id: crypto.randomUUID(),
      owner_key: this.ownerKey,
      product_id: productId,
      origin: "taught",
      source_key: `taught|${Date.now()}`,
      vector,
      created_at: new Date().toISOString(),
    };
    await posDb.visual_refs.put(ref);
    const dropIds = new Set(drop.map((d) => d.id));
    this.refs = [...this.refs.filter((r) => !dropIds.has(r.id)), ref];
    return true;
  }

  match(region: Pixels, threshold: number): VisualMatch | null {
    if (!this.refs.length) return null;
    const q = this.engine.embed(region);
    if (!q) return null;
    const ranked = rank(q, this.refs, 3)
      .map((c) => ({ ...c, item: this.items.get(c.productId)! }))
      .filter((c) => c.item && c.item.quantity > 0);
    // Candidates shown to the cashier must still be plausible.
    const shown = ranked.filter((c) => c.score >= threshold - 0.12);
    if (!shown.length) return null;
    const conf = decide(ranked, threshold);
    return { candidates: shown, confident: conf ? { ...conf, item: this.items.get(conf.productId)! } : null };
  }
}

/** Decode an image URL to pixels (CORS-enabled hosts and data: URLs only). */
async function loadImagePixels(url: string): Promise<Pixels | null> {
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.decoding = "async";
  img.src = url;
  await img.decode();
  const n = 96;
  const canvas = document.createElement("canvas");
  canvas.width = n;
  canvas.height = n;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  const side = Math.min(img.naturalWidth, img.naturalHeight);
  ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, n, n);
  const d = ctx.getImageData(0, 0, n, n); // throws on a tainted (non-CORS) image
  return { width: n, height: n, data: d.data };
}
