import { BRAND } from "@/lib/brand";
/**
 * Official digital company stamp for Sella Pro receipts.
 *
 * The same markup draws the stamp in the Settings preview, the receipt popup,
 * the thermal print slip, and the exported PDF, so all of them stay sharp.
 * Vector stamps carry no raster data. An uploaded transparent PNG is placed
 * as an image.
 */

export type StampShape = "circle" | "rect";
export type StampSeal = "PAID" | "APPROVED" | "PAID / APPROVED";
export type StampColor = "blue" | "navy" | "red";

export type StampSpec = {
  shape: StampShape;
  shopName: string;
  tin: string;
  location: string;
  seal: StampSeal;
  color: StampColor;
  /** Transparent PNG data URL. When set it replaces the generated stamp. */
  image?: string | null;
};

export const STAMP_COLORS: Record<StampColor, string> = {
  blue: BRAND.colors.blueDeep,
  navy: "#10156C",
  red: "#C21F2E",
};

export const STAMP_VIEWBOX: Record<StampShape, { w: number; h: number }> = {
  circle: { w: 200, h: 200 },
  rect: { w: 272, h: 152 },
};

const FONT = "Outfit,Sora,Arial,Helvetica,sans-serif";

function esc(value: string): string {
  return value.replace(/[<>&"']/g, (ch) =>
    ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[ch] as string
  );
}

/** Rough text width for bold caps so long shop names shrink instead of overflowing. */
function capsWidth(value: string, size: number, spacing = 0): number {
  return value.length * (size * 0.66 + spacing);
}

function fitSize(value: string, max: number, min: number, room: number, spacing = 0): number {
  let size = max;
  while (size > min && capsWidth(value, size, spacing) > room) size -= 0.5;
  return size;
}

function clip(value: string, limit: number): string {
  const v = value.trim();
  if (v.length <= limit) return v;
  return `${v.slice(0, Math.max(1, limit - 1)).trimEnd()}…`;
}

export function stampSealLines(seal: StampSeal): string[] {
  return seal === "PAID / APPROVED" ? ["PAID", "APPROVED"] : [seal];
}

function circleInner(spec: StampSpec, uid: string, ink: string): string {
  const name = clip(spec.shopName.toUpperCase() || "SHOP", 30);
  const nameSize = fitSize(name, 15, 8.5, 178, 1.2);
  const bottom = clip(
    [spec.location.toUpperCase(), spec.tin ? `TIN ${spec.tin}` : ""].filter(Boolean).join(" · "),
    34
  );
  const bottomSize = fitSize(bottom, 11.5, 8, 170, 1);
  const lines = stampSealLines(spec.seal);
  const center =
    lines.length === 2
      ? `<text x="100" y="98" text-anchor="middle" font-family="${FONT}" font-size="25" font-weight="800" letter-spacing="1.5" fill="${ink}">${esc(lines[0])}</text>` +
        `<path d="M64 106H136" stroke="${ink}" stroke-width="1.4"/>` +
        `<text x="100" y="124" text-anchor="middle" font-family="${FONT}" font-size="14" font-weight="800" letter-spacing="2.4" fill="${ink}">${esc(lines[1])}</text>`
      : `<text x="100" y="109" text-anchor="middle" font-family="${FONT}" font-size="${lines[0].length > 6 ? 17 : 26}" font-weight="800" letter-spacing="1.6" fill="${ink}">${esc(lines[0])}</text>`;
  return (
    `<circle cx="100" cy="100" r="95" fill="none" stroke="${ink}" stroke-width="3.4"/>` +
    `<circle cx="100" cy="100" r="89" fill="none" stroke="${ink}" stroke-width="1"/>` +
    `<circle cx="100" cy="100" r="57" fill="none" stroke="${ink}" stroke-width="1.6"/>` +
    `<path id="${uid}top" d="M34 100A66 66 0 0 1 166 100" fill="none"/>` +
    `<path id="${uid}bot" d="M22 100A78 78 0 0 0 178 100" fill="none"/>` +
    `<text font-family="${FONT}" font-size="${nameSize}" font-weight="800" letter-spacing="1.2" fill="${ink}"><textPath href="#${uid}top" xlink:href="#${uid}top" startOffset="50%" text-anchor="middle">${esc(name)}</textPath></text>` +
    `<text font-family="${FONT}" font-size="${bottomSize}" font-weight="700" letter-spacing="1" fill="${ink}"><textPath href="#${uid}bot" xlink:href="#${uid}bot" startOffset="50%" text-anchor="middle">${esc(bottom)}</textPath></text>` +
    `<text x="26" y="106" text-anchor="middle" font-family="${FONT}" font-size="14" fill="${ink}">★</text>` +
    `<text x="174" y="106" text-anchor="middle" font-family="${FONT}" font-size="14" fill="${ink}">★</text>` +
    center
  );
}

function rectInner(spec: StampSpec, ink: string): string {
  const name = clip(spec.shopName.toUpperCase() || "SHOP", 34);
  const nameSize = fitSize(name, 16, 9, 224, 1);
  const lines = stampSealLines(spec.seal);
  const sealText = lines.join(" / ");
  const sealSize = fitSize(sealText, 24, 14, 200, 1.4);
  const foot = clip(
    [spec.location.toUpperCase(), spec.tin ? `TIN ${spec.tin}` : ""].filter(Boolean).join(" · "),
    40
  );
  const footSize = fitSize(foot, 11.5, 8, 224, 0.8);
  return (
    `<rect x="3" y="3" width="254" height="126" rx="11" fill="none" stroke="${ink}" stroke-width="3.4"/>` +
    `<rect x="9" y="9" width="242" height="114" rx="7" fill="none" stroke="${ink}" stroke-width="1"/>` +
    `<text x="130" y="34" text-anchor="middle" font-family="${FONT}" font-size="${nameSize}" font-weight="800" letter-spacing="1" fill="${ink}">${esc(name)}</text>` +
    `<path d="M24 43H236" stroke="${ink}" stroke-width="1.2"/>` +
    `<text x="130" y="${72 + sealSize * 0.18}" text-anchor="middle" font-family="${FONT}" font-size="${sealSize}" font-weight="800" letter-spacing="1.4" fill="${ink}">${esc(sealText)}</text>` +
    `<path d="M24 90H236" stroke="${ink}" stroke-width="1.2"/>` +
    `<text x="130" y="109" text-anchor="middle" font-family="${FONT}" font-size="${footSize}" font-weight="700" letter-spacing="0.8" fill="${ink}">${esc(foot)}</text>`
  );
}

/**
 * Inner stamp markup in its own viewBox. `uid` must contain a digit so the
 * PDF page id rewriter (letters only) leaves the textPath links alone.
 */
export function stampInnerMarkup(spec: StampSpec, uid = "stamp1"): string {
  const ink = STAMP_COLORS[spec.color] ?? STAMP_COLORS.blue;
  if (spec.image) {
    const { w, h } = STAMP_VIEWBOX[spec.shape];
    return `<image href="${spec.image}" xlink:href="${spec.image}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="xMidYMid meet"/>`;
  }
  const tilt = spec.shape === "circle" ? -11 : -5;
  const { w, h } = STAMP_VIEWBOX[spec.shape];
  const body =
    spec.shape === "circle"
      ? circleInner(spec, uid, ink)
      : `<g transform="translate(6 10)">${rectInner(spec, ink)}</g>`;
  return `<g opacity="0.92" transform="rotate(${tilt} ${w / 2} ${h / 2})">${body}</g>`;
}

/** Standalone `<svg>` string (print slip, tests, in-app preview). */
export function stampSvgString(spec: StampSpec, uid = "stamp1"): string {
  const { w, h } = STAMP_VIEWBOX[spec.shape];
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${w} ${h}" width="100%" height="100%">${stampInnerMarkup(spec, uid)}</svg>`;
}

/** Nested `<svg>` for the receipt PDF artboard, placed at x/y with a target width. */
export function stampPdfMarkup(
  spec: StampSpec,
  at: { x: number; y: number; width: number }
): string {
  const { w, h } = STAMP_VIEWBOX[spec.shape];
  const height = (at.width * h) / w;
  return `<svg x="${at.x}" y="${at.y}" width="${at.width}" height="${height}" viewBox="0 0 ${w} ${h}" overflow="visible">${stampInnerMarkup(spec, "stamp1")}</svg>`;
}

export function stampPdfHeight(shape: StampShape, width: number): number {
  const { w, h } = STAMP_VIEWBOX[shape];
  return (width * h) / w;
}
