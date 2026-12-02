import { unzipSync, strFromU8 } from "fflate";

/**
 * Minimal reader for the first worksheet of an .xlsx file.
 *
 * Replaces the `xlsx` (SheetJS 0.18.5) package, which has unpatched prototype
 * pollution and ReDoS advisories on npm. An .xlsx file is a zip of XML parts;
 * this reads shared strings and one sheet and returns rows of cell text keyed
 * by the header row. Formulas return their cached value. Legacy binary .xls is
 * not supported.
 */

const MAX_UNZIPPED_BYTES = 50 * 1024 * 1024;
const MAX_ROWS = 20000;
const MAX_COLS = 200;

export class XlsxReadError extends Error {}

function parseXml(text: string): Document {
  const doc = new DOMParser().parseFromString(text, "application/xml");
  if (doc.getElementsByTagName("parsererror").length) {
    throw new XlsxReadError("The Excel file is damaged or not a real .xlsx file.");
  }
  return doc;
}

/** Elements by local name, ignoring namespace prefixes. */
function byName(node: Document | Element, name: string): Element[] {
  return Array.from(node.getElementsByTagNameNS("*", name));
}

function childByName(node: Element, name: string): Element | undefined {
  return Array.from(node.children).find((c) => c.localName === name);
}

/** "A" → 0, "Z" → 25, "AA" → 26. */
export function columnIndex(ref: string): number {
  const letters = ref.replace(/[^A-Z]/gi, "").toUpperCase();
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

function textOf(si: Element): string {
  // A shared string is either <t> or rich-text runs <r><t/></r>; skip phonetic <rPh>.
  return byName(si, "t")
    .filter((t) => t.parentElement?.localName !== "rPh")
    .map((t) => t.textContent ?? "")
    .join("");
}

function firstSheetPath(files: Record<string, Uint8Array>): string {
  const workbook = files["xl/workbook.xml"];
  const rels = files["xl/_rels/workbook.xml.rels"];
  if (workbook && rels) {
    const sheet = byName(parseXml(strFromU8(workbook)), "sheet")[0];
    const rid =
      sheet?.getAttributeNS(
        "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
        "id"
      ) || sheet?.getAttribute("r:id");
    if (rid) {
      const rel = byName(parseXml(strFromU8(rels)), "Relationship").find(
        (r) => r.getAttribute("Id") === rid
      );
      const target = rel?.getAttribute("Target");
      if (target) {
        const path = target.startsWith("/") ? target.slice(1) : `xl/${target.replace(/^\.\//, "")}`;
        if (files[path]) return path;
      }
    }
  }
  const fallback = Object.keys(files)
    .filter((p) => /^xl\/worksheets\/sheet\d+\.xml$/.test(p))
    .sort((a, b) => Number(a.match(/\d+/)?.[0]) - Number(b.match(/\d+/)?.[0]))[0];
  if (!fallback) throw new XlsxReadError("Excel file has no sheets");
  return fallback;
}

/** Returns rows as objects keyed by the first row's header text. */
export function readFirstSheet(data: ArrayBuffer | Uint8Array): Record<string, string>[] {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  // Zip files start with "PK". Legacy .xls (OLE) starts with D0 CF 11 E0.
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf) {
    throw new XlsxReadError("Old .xls files are not supported. Save the file as .xlsx or CSV and try again.");
  }
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
    throw new XlsxReadError("This is not an .xlsx file. Save it as .xlsx or CSV and try again.");
  }

  let total = 0;
  const files = unzipSync(bytes, {
    filter: (f) => {
      const wanted =
        f.name === "xl/workbook.xml" ||
        f.name === "xl/_rels/workbook.xml.rels" ||
        f.name === "xl/sharedStrings.xml" ||
        f.name.startsWith("xl/worksheets/");
      if (wanted) {
        total += f.originalSize;
        if (total > MAX_UNZIPPED_BYTES) throw new XlsxReadError("Excel file is too large");
      }
      return wanted;
    },
  });

  const shared = files["xl/sharedStrings.xml"]
    ? byName(parseXml(strFromU8(files["xl/sharedStrings.xml"])), "si").map(textOf)
    : [];

  const sheet = parseXml(strFromU8(files[firstSheetPath(files)]));
  const grid: string[][] = [];
  for (const row of byName(sheet, "row")) {
    if (grid.length >= MAX_ROWS) break;
    const cells: string[] = [];
    let next = 0;
    for (const c of Array.from(row.children).filter((e) => e.localName === "c")) {
      const ref = c.getAttribute("r");
      const col = ref ? columnIndex(ref) : next;
      next = col + 1;
      if (col < 0 || col >= MAX_COLS) continue;
      const type = c.getAttribute("t");
      const v = childByName(c, "v")?.textContent ?? "";
      let value: string;
      if (type === "s") value = shared[Number(v)] ?? "";
      else if (type === "inlineStr") value = textOf(childByName(c, "is") ?? c);
      else if (type === "b") value = v === "1" ? "TRUE" : v === "0" ? "FALSE" : v;
      else if (type === "e") value = "";
      else value = v;
      cells[col] = value.trim();
    }
    grid.push(Array.from(cells, (x) => x ?? ""));
  }

  const headerRow = grid.findIndex((r) => r.some((x) => x));
  if (headerRow === -1) return [];
  const raw = grid[headerRow];
  const headers: string[] = [];
  raw.forEach((h, i) => {
    let name = h || `Column ${i + 1}`;
    // Keep duplicate headers distinct ("Price", "Price_1") as SheetJS did.
    let k = 1;
    while (headers.includes(name)) name = `${h || `Column ${i + 1}`}_${k++}`;
    headers[i] = name;
  });

  const rows: Record<string, string>[] = [];
  for (const r of grid.slice(headerRow + 1)) {
    if (!r.some((x) => x)) continue;
    // Plain objects with no prototype: header text can never reach Object.prototype.
    const out: Record<string, string> = Object.create(null);
    headers.forEach((h, i) => (out[h] = r[i] ?? ""));
    rows.push(out);
  }
  return rows;
}
