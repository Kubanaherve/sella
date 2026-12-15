/**
 * ESC/POS byte encoder for 58 mm (32 columns) and 80 mm (48 columns) thermal
 * printers. Pure: builds a Uint8Array, never touches a device.
 *
 * Only commands from the common Epson ESC/POS subset that clone printers
 * (Xprinter, Goojprt, Seznik, MUNBYN, Rongta, HOIN …) implement are used:
 *   ESC @ init · ESC a align · ESC E bold · GS ! size · ESC d feed ·
 *   GS v 0 raster image · GS ( k QR (optional) · GS V cut (optional).
 * Text is sent as plain ASCII: accents are folded and anything else becomes
 * "?", so no printer code page can garble a receipt.
 */

export type PaperWidth = 58 | 80;

export const COLUMNS: Record<PaperWidth, number> = { 58: 32, 80: 48 };
/** Printable dots per line at 203 dpi. */
export const DOTS: Record<PaperWidth, number> = { 58: 384, 80: 576 };

const ESC = 0x1b;
const GS = 0x1d;

/** Fold to printable ASCII (é → e, ’ → ', – → -, FRW stays FRW). */
export function toAscii(text: string): string {
  return String(text ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[‘’ʼ]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/…/g, "...")
    .replace(/×/g, "x")
    .replace(/[^\x20-\x7e\n]/g, "?");
}

/** Hard-wrap to `width` columns, breaking on spaces where possible. */
export function wrap(text: string, width: number): string[] {
  const out: string[] = [];
  for (const para of toAscii(text).split("\n")) {
    let line = "";
    for (const word of para.split(/\s+/).filter(Boolean)) {
      let w = word;
      while (w.length > width) {
        if (line) {
          out.push(line);
          line = "";
        }
        out.push(w.slice(0, width));
        w = w.slice(width);
      }
      if (!line) line = w;
      else if (line.length + 1 + w.length <= width) line += ` ${w}`;
      else {
        out.push(line);
        line = w;
      }
    }
    out.push(line);
  }
  return out;
}

/** Left text and right text on one line; the left side wraps above if needed. */
export function twoCols(left: string, right: string, width: number): string[] {
  const r = toAscii(right);
  const room = width - r.length - 1;
  if (room < 4) return [...wrap(left, width), r.padStart(width)];
  const leftLines = wrap(left, room);
  const last = leftLines.pop() ?? "";
  return [...leftLines, `${last.padEnd(room)} ${r}`];
}

export class EscPos {
  private chunks: number[] = [];
  constructor(readonly paper: PaperWidth) {}

  get columns(): number {
    return COLUMNS[this.paper];
  }

  raw(bytes: ArrayLike<number>): this {
    for (let i = 0; i < bytes.length; i++) this.chunks.push(bytes[i] & 0xff);
    return this;
  }

  init(): this {
    return this.raw([ESC, 0x40]);
  }

  align(a: "left" | "center" | "right"): this {
    return this.raw([ESC, 0x61, a === "left" ? 0 : a === "center" ? 1 : 2]);
  }

  bold(on: boolean): this {
    return this.raw([ESC, 0x45, on ? 1 : 0]);
  }

  /** 1–2× width and height. Double width halves the columns. */
  size(w: 1 | 2, h: 1 | 2): this {
    return this.raw([GS, 0x21, ((w - 1) << 4) | (h - 1)]);
  }

  text(s: string): this {
    const a = toAscii(s);
    for (let i = 0; i < a.length; i++) this.chunks.push(a.charCodeAt(i));
    return this;
  }

  line(s = ""): this {
    return this.text(s).raw([0x0a]);
  }

  lines(rows: string[]): this {
    for (const r of rows) this.line(r);
    return this;
  }

  rule(ch = "-"): this {
    return this.line(ch.repeat(this.columns));
  }

  feed(n = 1): this {
    return this.raw([ESC, 0x64, Math.max(0, Math.min(255, n))]);
  }

  /** Partial cut with a short feed. Printers without a cutter ignore it. */
  cut(): this {
    return this.raw([GS, 0x56, 0x42, 0x03]);
  }

  /** Native QR (GS ( k, model 2). Some cheap printers lack it: use rasterQr. */
  nativeQr(data: string, moduleSize = 6): this {
    const bytes = Array.from(new TextEncoder().encode(data));
    const len = bytes.length + 3;
    const pL = len & 0xff;
    const pH = (len >> 8) & 0xff;
    return this.raw([GS, 0x28, 0x6b, 4, 0, 0x31, 0x41, 0x32, 0]) // model 2
      .raw([GS, 0x28, 0x6b, 3, 0, 0x31, 0x43, Math.max(1, Math.min(16, moduleSize))])
      .raw([GS, 0x28, 0x6b, 3, 0, 0x31, 0x45, 0x31]) // error level M
      .raw([GS, 0x28, 0x6b, pL, pH, 0x31, 0x50, 0x30, ...bytes])
      .raw([GS, 0x28, 0x6b, 3, 0, 0x31, 0x51, 0x30]);
  }

  /**
   * Raster bit image (GS v 0). `bits[y][x]` true = black. Width is padded to
   * whole bytes. Sent in bands of 24 rows so small printer buffers keep up.
   */
  raster(bits: boolean[][]): this {
    const h = bits.length;
    if (!h) return this;
    const w = bits[0].length;
    const bytesPerRow = Math.ceil(w / 8);
    const band = 24;
    for (let y0 = 0; y0 < h; y0 += band) {
      const rows = Math.min(band, h - y0);
      this.raw([GS, 0x76, 0x30, 0, bytesPerRow & 0xff, (bytesPerRow >> 8) & 0xff, rows & 0xff, (rows >> 8) & 0xff]);
      for (let y = y0; y < y0 + rows; y++) {
        for (let bx = 0; bx < bytesPerRow; bx++) {
          let b = 0;
          for (let bit = 0; bit < 8; bit++) {
            const x = bx * 8 + bit;
            if (x < w && bits[y][x]) b |= 0x80 >> bit;
          }
          this.chunks.push(b);
        }
      }
    }
    return this;
  }

  /** A QR matrix (true = dark module) scaled up and centred as a raster image. */
  rasterQr(modules: boolean[][], scale = 6): this {
    const n = modules.length;
    const quiet = 2;
    const size = (n + quiet * 2) * scale;
    const maxDots = DOTS[this.paper] - 16;
    const s = size > maxDots ? Math.max(2, Math.floor(maxDots / (n + quiet * 2))) : scale;
    const dim = (n + quiet * 2) * s;
    const bits: boolean[][] = [];
    for (let y = 0; y < dim; y++) {
      const row: boolean[] = new Array(dim).fill(false);
      const my = Math.floor(y / s) - quiet;
      if (my >= 0 && my < n) {
        for (let x = 0; x < dim; x++) {
          const mx = Math.floor(x / s) - quiet;
          row[x] = mx >= 0 && mx < n ? modules[my][mx] : false;
        }
      }
      bits.push(row);
    }
    return this.align("center").raster(bits);
  }

  bytes(): Uint8Array {
    return Uint8Array.from(this.chunks);
  }
}
