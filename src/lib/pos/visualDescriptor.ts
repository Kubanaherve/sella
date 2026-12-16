/**
 * Appearance descriptor for catalogue matching (pure, no DOM).
 *
 * What this is: a classical image-retrieval feature — colour histogram (HSV),
 * coarse colour layout (4×4) and gradient-orientation histogram (4×4 cells ×
 * 8 bins, HOG-style) — compared by cosine similarity with reference views of
 * the shop's own products (their photo, plus views captured at the till when
 * a barcode scan proved which product was in front of the camera).
 *
 * What it is not: a trained detector or a classifier of every retail SKU. It
 * does not localise objects; it reads the region inside the scan frame. It
 * works best on packaging with distinctive colours and print, and on small
 * catalogues. The engine interface (`VisualEngine`) lets a learned embedding
 * model (e.g. a MobileNet/CLIP ONNX export) replace it without touching the till.
 */

export const DESCRIPTOR_SIZE = 32;
const H_BINS = 12;
const S_BINS = 3;
const V_BINS = 3;
const GRID = 4;
const ORIENT = 8;

export type Pixels = { width: number; height: number; data: Uint8ClampedArray | Uint8Array };

/** Nearest-neighbour resample of the centre square of `src` to N×N RGBA. */
export function centreSquare(src: Pixels, n = DESCRIPTOR_SIZE, cropFrac = 1): Uint8ClampedArray {
  const side = Math.floor(Math.min(src.width, src.height) * cropFrac);
  const x0 = Math.floor((src.width - side) / 2);
  const y0 = Math.floor((src.height - side) / 2);
  const out = new Uint8ClampedArray(n * n * 4);
  for (let y = 0; y < n; y++) {
    const sy = y0 + Math.min(side - 1, Math.floor(((y + 0.5) * side) / n));
    for (let x = 0; x < n; x++) {
      const sx = x0 + Math.min(side - 1, Math.floor(((x + 0.5) * side) / n));
      const si = (sy * src.width + sx) * 4;
      const di = (y * n + x) * 4;
      out[di] = src.data[si];
      out[di + 1] = src.data[si + 1];
      out[di + 2] = src.data[si + 2];
      out[di + 3] = 255;
    }
  }
  return out;
}

function l2(v: Float32Array): Float32Array {
  let s = 0;
  for (let i = 0; i < v.length; i++) s += v[i] * v[i];
  const n = Math.sqrt(s) || 1;
  for (let i = 0; i < v.length; i++) v[i] /= n;
  return v;
}

function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d > 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h /= 6;
    if (h < 0) h += 1;
  }
  return [h, max === 0 ? 0 : d / max, max];
}

export type DescriptorResult = {
  vector: number[];
  /** Mean gradient magnitude 0–255: low = blank wall / empty frame. */
  texture: number;
};

/** Descriptor of an N×N RGBA image (use `centreSquare` first). */
export function describe(rgba: Uint8ClampedArray, n = DESCRIPTOR_SIZE): DescriptorResult {
  const hist = new Float32Array(H_BINS * S_BINS * V_BINS);
  const layout = new Float32Array(GRID * GRID * 3);
  const hog = new Float32Array(GRID * GRID * ORIENT);
  const gray = new Float32Array(n * n);
  const cell = n / GRID;

  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = (y * n + x) * 4;
      const r = rgba[i], g = rgba[i + 1], b = rgba[i + 2];
      gray[y * n + x] = 0.299 * r + 0.587 * g + 0.114 * b;
      const [h, s, v] = rgbToHsv(r, g, b);
      const hb = Math.min(H_BINS - 1, Math.floor(h * H_BINS));
      const sb = Math.min(S_BINS - 1, Math.floor(s * S_BINS));
      const vb = Math.min(V_BINS - 1, Math.floor(v * V_BINS));
      hist[(hb * S_BINS + sb) * V_BINS + vb] += 1;
      const c = (Math.floor(y / cell) * GRID + Math.floor(x / cell)) * 3;
      layout[c] += r;
      layout[c + 1] += g;
      layout[c + 2] += b;
    }
  }

  let energy = 0;
  for (let y = 1; y < n - 1; y++) {
    for (let x = 1; x < n - 1; x++) {
      const gx = gray[y * n + x + 1] - gray[y * n + x - 1];
      const gy = gray[(y + 1) * n + x] - gray[(y - 1) * n + x];
      const mag = Math.sqrt(gx * gx + gy * gy);
      energy += mag;
      let ang = Math.atan2(gy, gx);
      if (ang < 0) ang += Math.PI; // unsigned orientation
      const ob = Math.min(ORIENT - 1, Math.floor((ang / Math.PI) * ORIENT));
      const c = (Math.floor(y / cell) * GRID + Math.floor(x / cell)) * ORIENT;
      hog[c + ob] += mag;
    }
  }
  const texture = energy / ((n - 2) * (n - 2));

  // Layout as colour relative to the mean, so a lighting change shifts less.
  let mr = 0, mg = 0, mb = 0;
  for (let i = 0; i < layout.length; i += 3) {
    mr += layout[i]; mg += layout[i + 1]; mb += layout[i + 2];
  }
  const cells = GRID * GRID;
  mr /= cells; mg /= cells; mb /= cells;
  for (let i = 0; i < layout.length; i += 3) {
    layout[i] -= mr; layout[i + 1] -= mg; layout[i + 2] -= mb;
  }

  // Square-root (Hellinger) the histograms: dominant bins dominate less.
  for (let i = 0; i < hist.length; i++) hist[i] = Math.sqrt(hist[i]);
  for (let i = 0; i < hog.length; i++) hog[i] = Math.sqrt(hog[i]);

  const parts: Array<[Float32Array, number]> = [
    [l2(hist), 0.45],
    [l2(layout), 0.2],
    [l2(hog), 0.35],
  ];
  const vec: number[] = [];
  for (const [p, w] of parts) for (let i = 0; i < p.length; i++) vec.push(p[i] * Math.sqrt(w));
  return { vector: Array.from(l2(Float32Array.from(vec))), texture };
}

export function cosine(a: readonly number[], b: readonly number[]): number {
  let s = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) s += a[i] * b[i];
  return s;
}

export type Candidate = { productId: string; score: number };

/** Best score per product over all its reference views, top `k`. */
export function rank(
  query: readonly number[],
  refs: ReadonlyArray<{ product_id: string; vector: readonly number[] }>,
  k = 3
): Candidate[] {
  const best = new Map<string, number>();
  for (const r of refs) {
    const s = cosine(query, r.vector);
    if (s > (best.get(r.product_id) ?? -1)) best.set(r.product_id, s);
  }
  return Array.from(best, ([productId, score]) => ({ productId, score }))
    .sort((a, b) => b.score - a.score)
    .slice(0, k);
}

/**
 * Decide from a ranking whether there is one confident answer.
 * Needs the top score over `threshold` and clear of the runner-up by `margin`,
 * so two look-alike products never resolve to either one silently.
 */
export function decide(c: readonly Candidate[], threshold: number, margin = 0.04): Candidate | null {
  if (!c.length || c[0].score < threshold) return null;
  if (c.length > 1 && c[0].score - c[1].score < margin) return null;
  return c[0];
}
