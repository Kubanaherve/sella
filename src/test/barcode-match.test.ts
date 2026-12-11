import { describe, expect, it } from "vitest";
import { barcodeVariants, findByBarcode } from "@/lib/barcode";

const items = [
  { id: "a", barcode: "6001234567890", sku: null },
  { id: "b", barcode: "012345678905", sku: "RICE-25" },
  { id: "c", barcode: "96385074", sku: null },
  { id: "d", barcode: null, sku: "abc-1" },
];

describe("barcode lookup", () => {
  it("matches EAN-13 and EAN-8 exactly", () => {
    expect(findByBarcode(items, "6001234567890")?.id).toBe("a");
    expect(findByBarcode(items, " 96385074 ")?.id).toBe("c");
  });

  it("treats UPC-A and its EAN-13 form as the same product", () => {
    expect(findByBarcode(items, "012345678905")?.id).toBe("b");
    expect(findByBarcode(items, "0012345678905")?.id).toBe("b");
    expect(barcodeVariants("123456789012")).toEqual(["123456789012", "0123456789012"]);
  });

  it("matches SKUs case-insensitively", () => {
    expect(findByBarcode(items, "RICE-25")?.id).toBe("b");
    expect(findByBarcode(items, "ABC-1")?.id).toBe("d");
  });

  it("returns nothing for unknown or empty codes", () => {
    expect(findByBarcode(items, "9999999")).toBeUndefined();
    expect(findByBarcode(items, "   ")).toBeUndefined();
  });
});
