import { describe, expect, it } from "vitest";
import { qrModules, rwf, thermalReceiptContent, titleFontPt } from "@/lib/receiptThermal";
import type { ReceiptData } from "@/lib/receipt";

const base: ReceiptData = {
  shopName: "Tengamara",
  shopPhone: "0796580545",
  shopAddress: "Kigali",
  servedBy: "Kanamugire Frialliard",
  receiptNumber: "R-1",
  createdAt: "2026-12-05T10:00:00",
  customerName: "",
  lines: [{ name: "Fyik", quantity: 1, unitPrice: 556 }],
  total: 556,
  paid: 556,
  remaining: 0,
  payments: [{ method: "momo", amount: 556 }],
  paymentStatus: "paid",
};

describe("thermal receipt content", () => {
  it("prints the reference rows", () => {
    const c = thermalReceiptContent(base);
    expect(c.title).toBe("TENGAMARA");
    expect(c.shop.map((r) => r.value)).toEqual(["2026-12-05 10:00", "R-1", "Kigali", "0796580545"]);
    expect(c.client.map((r) => r.value)).toEqual(["N/A", "N/A"]);
    expect(c.items[0]).toEqual({ name: "Fyik", priceQty: "RWF 556   X 1.0", amount: "RWF 556" });
    expect(c.totals.map((r) => r.value)).toEqual(["1", "RWF 556"]);
    expect(c.servedBy).toBe("Kanamugire Frialliard");
  });

  it("adds total and balance rows on credit", () => {
    const c = thermalReceiptContent({ ...base, paid: 200, remaining: 356, payments: [{ method: "cash", amount: 200 }], paymentStatus: "partial" });
    expect(c.totals.map((r) => r.value)).toEqual(["1", "RWF 556", "RWF 200", "RWF 356"]);
  });

  it("formats money and fits titles", () => {
    expect(rwf(18300)).toBe("RWF 18,300");
    expect(titleFontPt(2)).toBe(20);
    expect(titleFontPt(4.5)).toBe(15.5);
    expect(titleFontPt(10)).toBe(14);
  });

  it("builds a scannable QR matrix", () => {
    const qr = qrModules("Sella R-1");
    expect(qr.size).toBeGreaterThanOrEqual(21);
    expect(qr.dark(0, 0)).toBe(true);
  });
});
