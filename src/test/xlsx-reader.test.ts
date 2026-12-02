import ExcelJS from "exceljs";
import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { columnIndex, readFirstSheet, XlsxReadError } from "@/lib/xlsxReader";
import { parseInventoryFile } from "@/lib/inventoryImport";

async function workbook(build: (ws: ExcelJS.Worksheet, wb: ExcelJS.Workbook) => void) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Stock");
  build(ws, wb);
  return new Uint8Array(await wb.xlsx.writeBuffer());
}

function handmade(sheetXml: string, extra: Record<string, string> = {}) {
  return zipSync({
    "[Content_Types].xml": strToU8("<Types/>"),
    "xl/worksheets/sheet1.xml": strToU8(
      `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${sheetXml}</sheetData></worksheet>`
    ),
    ...Object.fromEntries(Object.entries(extra).map(([k, v]) => [k, strToU8(v)])),
  });
}

describe("columnIndex", () => {
  it("maps cell references to zero-based columns", () => {
    expect(columnIndex("A1")).toBe(0);
    expect(columnIndex("Z9")).toBe(25);
    expect(columnIndex("AA10")).toBe(26);
    expect(columnIndex("AB2")).toBe(27);
  });
});

describe("readFirstSheet", () => {
  it("reads a workbook written by a spreadsheet app", async () => {
    const bytes = await workbook((ws) => {
      ws.addRow(["Product name", "Selling price", "Stock qty", "Barcode", "In stock"]);
      ws.addRow(["Isukari 1kg", 1500, 20, "6001234567890", true]);
      ws.addRow(["Amata 500ml", 800.5, 0, "", false]);
    });
    expect(readFirstSheet(bytes)).toEqual([
      { "Product name": "Isukari 1kg", "Selling price": "1500", "Stock qty": "20", Barcode: "6001234567890", "In stock": "TRUE" },
      { "Product name": "Amata 500ml", "Selling price": "800.5", "Stock qty": "0", Barcode: "", "In stock": "FALSE" },
    ]);
  });

  it("uses the first sheet, cached formula results and rich text", async () => {
    const bytes = await workbook((ws, wb) => {
      ws.addRow(["Name", "Qty", "Total"]);
      ws.addRow([{ richText: [{ text: "Ama" }, { text: "zi", font: { bold: true } }] }, 3, { formula: "B2*2", result: 6 }]);
      wb.addWorksheet("Other").addRow(["ignored"]);
    });
    expect(readFirstSheet(bytes)).toEqual([{ Name: "Amazi", Qty: "3", Total: "6" }]);
  });

  it("handles inline strings, skipped cells, blank rows and duplicate headers", () => {
    const bytes = handmade(
      `<row r="1"><c r="A1" t="inlineStr"><is><t>Price</t></is></c><c r="C1" t="inlineStr"><is><t>Price</t></is></c></row>` +
        `<row r="2"/>` +
        `<row r="3"><c r="A3"><v>100</v></c><c r="C3"><v>200</v></c></row>`
    );
    expect(readFirstSheet(bytes)).toEqual([{ Price: "100", "Column 2": "", Price_1: "200" }]);
  });

  it("cannot pollute Object.prototype through header names", () => {
    const bytes = handmade(
      `<row r="1"><c r="A1" t="inlineStr"><is><t>__proto__</t></is></c><c r="B1" t="inlineStr"><is><t>constructor</t></is></c></row>` +
        `<row r="2"><c r="A2" t="inlineStr"><is><t>polluted</t></is></c><c r="B2"><v>1</v></c></row>`
    );
    const rows = readFirstSheet(bytes);
    expect(rows[0]["__proto__"]).toBe("polluted");
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(Object.prototype, "polluted")).toBe(false);
  });

  it("rejects legacy .xls and non-zip files with a clear message", () => {
    const xls = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    expect(() => readFirstSheet(xls)).toThrow(/Old \.xls files are not supported/);
    expect(() => readFirstSheet(strToU8("name,price\nx,1"))).toThrow(XlsxReadError);
  });

  it("rejects a zip with no worksheet", () => {
    const bytes = zipSync({ "hello.txt": strToU8("hi") });
    expect(() => readFirstSheet(bytes)).toThrow(/no sheets/);
  });
});

describe("parseInventoryFile with .xlsx", () => {
  it("returns headers, rows and a suggested mapping", async () => {
    const bytes = await workbook((ws) => {
      ws.addRow(["Product name", "Selling price", "Stock qty"]);
      ws.addRow(["Isukari 1kg", 1500, 20]);
    });
    const file = new File([bytes], "stock.xlsx");
    const parsed = await parseInventoryFile(file);
    expect(parsed.headers).toEqual(["Product name", "Selling price", "Stock qty"]);
    expect(parsed.rows).toEqual([{ "Product name": "Isukari 1kg", "Selling price": "1500", "Stock qty": "20" }]);
    expect(parsed.suggestedMapping["Product name"]).toBe("item_name");
  });
});
