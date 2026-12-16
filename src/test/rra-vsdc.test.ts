import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  allocateDiscount,
  buildFiscalQr,
  buildItemCode,
  buildSaleLines,
  buildSaveItemRequest,
  buildSaveSalesRequest,
  groupOfFour,
  includedTax,
  interpretResult,
  isMrc,
  paymentTypeFor,
  qtyUnitForSellaUnit,
  readInitInfo,
  readSaveSalesData,
  receiptCounter,
  receiptDesignation,
  splitVsdcDateTime,
  VSDC_PATHS,
  vsdcDateTime,
  type FiscalDevice,
  type FiscalReceiptInfo,
  type FiscalSaleLine,
} from "@/lib/rraVsdc";
import { CIS_VERSION, thermalReceiptContent } from "@/lib/receiptThermal";
import type { ReceiptData } from "@/lib/receipt";

const device: FiscalDevice = { tin: "999999991", bhfId: "00", dvcSrlNo: "dvc999999991", tradeName: "Test Shop", topMsg: "Welcome", btmMsg: "Thank you" };
const actor = { id: "11999", name: "Test VSDC" };

const line = (over: Partial<FiscalSaleLine> = {}): FiscalSaleLine => ({
  itemCd: "RW1NTXU0000001",
  itemClsCd: "5059690800",
  itemTyCd: "1",
  itemNm: "OutDoorUnit",
  orgnNatCd: "RW",
  pkgUnitCd: "NT",
  qtyUnitCd: "U",
  taxTyCd: "B",
  dftPrc: 200000,
  qty: 1,
  prc: 200000,
  ...over,
});

describe("RRA VSDC API v1.0.5 paths", () => {
  it("uses the documented endpoints", () => {
    expect(VSDC_PATHS.init).toBe("/initializer/selectInitInfo");
    expect(VSDC_PATHS.saveItems).toBe("/items/saveItems");
    expect(VSDC_PATHS.saveSales).toBe("/trnsSales/saveSales");
    expect(VSDC_PATHS.saveStockItems).toBe("/stock/saveStockItems");
    expect(VSDC_PATHS.saveStockMaster).toBe("/stockMaster/saveStockMaster");
    expect(Object.keys(VSDC_PATHS)).toHaveLength(20);
  });
});

describe("tax (tax-inclusive prices)", () => {
  it("matches the RRA sample receipt: TOTAL B-18.00% 5340.00 → TAX B 814.58", () => {
    expect(includedTax(5340, 18)).toBe(814.58);
    expect(includedTax(1000, 0)).toBe(0);
  });

  it("totals the saveSales sample (200000 + 50000 at B)", () => {
    const { taxes, totals, lines } = buildSaleLines([line(), line({ itemCd: "RW1NTXU0000002", itemNm: "NetworkCable", prc: 50000, dftPrc: 50000 })]);
    expect(taxes.B.taxable).toBe(250000);
    expect(taxes.B.rate).toBe(18);
    expect(taxes.B.tax).toBe(38135.59);
    expect(totals).toEqual({ taxable: 250000, tax: 38135.59, amount: 250000 });
    expect(lines[0]).toMatchObject({ itemSeq: 1, splyAmt: 200000, taxblAmt: 200000, taxAmt: 30508.47, totAmt: 200000 });
  });

  it("spreads a basket discount so the lines add up to the paid total", () => {
    expect(allocateDiscount([3000, 1000], 400)).toEqual([300, 100]);
    const parts = allocateDiscount([333, 333, 334], 100);
    expect(parts.reduce((s, v) => s + v, 0)).toBe(100);
    const { totals, lines } = buildSaleLines([line({ prc: 3000 }), line({ prc: 1000, taxTyCd: "A" })], 400);
    expect(totals.amount).toBe(3600);
    expect(lines[0]).toMatchObject({ dcAmt: 300, dcRt: 10, totAmt: 2700 });
  });
});

describe("item code (§4.17)", () => {
  it("builds RW2NTBA0000012 from the spec example", () => {
    expect(buildItemCode({ productType: "2", pkgUnit: "NT", qtyUnit: "BA", seq: 12 })).toBe("RW2NTBA0000012");
  });
  it("rejects unknown units and bad sequences", () => {
    expect(() => buildItemCode({ productType: "2", pkgUnit: "ZZ", qtyUnit: "U", seq: 1 })).toThrow();
    expect(() => buildItemCode({ productType: "2", pkgUnit: "NT", qtyUnit: "U", seq: 0 })).toThrow();
  });
  it("maps SELLA units to RRA quantity units", () => {
    expect(qtyUnitForSellaUnit("kg")).toBe("KG");
    expect(qtyUnitForSellaUnit("pcs")).toBe("U");
    expect(qtyUnitForSellaUnit("unknown")).toBe("U");
  });
});

describe("saveItems / saveSales requests", () => {
  it("builds a complete saveItems body", () => {
    const req = buildSaveItemRequest(device, line(), actor);
    expect(req).toMatchObject({ tin: "999999991", bhfId: "00", itemCd: "RW1NTXU0000001", itemClsCd: "5059690800", taxTyCd: "B", isrcAplcbYn: "N", useYn: "Y", regrId: "11999" });
  });

  it("builds a normal sale with every required field", () => {
    const req = buildSaveSalesRequest({
      device,
      label: "NS",
      invcNo: 15,
      lines: [line()],
      payments: [{ method: "cash", amount: 200000 }],
      customer: { tin: "999999992", name: "RRA", mobile: "0788000000" },
      actor,
      at: new Date("2021-07-09T10:03:00Z"),
    });
    expect(req).toMatchObject({
      invcNo: 15,
      orgInvcNo: 0,
      custTin: "999999992",
      salesTyCd: "N",
      rcptTyCd: "S",
      pmtTyCd: "01",
      salesSttsCd: "02",
      cfmDt: "20210709120300",
      salesDt: "20210709",
      totItemCnt: 1,
      taxRtB: 18,
      prchrAcptcYn: "N",
      receipt: { custTin: "999999992", rptNo: 15, topMsg: "Welcome", btmMsg: "Thank you" },
    });
    expect(req.itemList).toHaveLength(1);
  });

  it("marks refunds with receipt type R and a reason", () => {
    const req = buildSaveSalesRequest({ device, label: "NR", invcNo: 16, orgInvcNo: 15, lines: [line()], payments: [], actor, at: new Date(), refundReasonCode: "03" });
    expect(req).toMatchObject({ salesTyCd: "N", rcptTyCd: "R", salesSttsCd: "05", orgInvcNo: 15, rfdRsnCd: "03" });
  });

  it("maps SELLA payments to RRA payment codes", () => {
    expect(paymentTypeFor([{ method: "cash", amount: 100 }], 100)).toBe("01");
    expect(paymentTypeFor([{ method: "momo", amount: 100 }], 100)).toBe("06");
    expect(paymentTypeFor([], 100)).toBe("02");
    expect(paymentTypeFor([{ method: "cash", amount: 40 }], 100)).toBe("03");
  });
});

describe("VSDC responses", () => {
  it("accepts only complete SDC data", () => {
    const sample = { rcptNo: 27, totRcptNo: 41, intrlData: "GZGGIZLYTJSSD7YLYLGIIG6FCY", rcptSign: "TQZMKL57AGBMSTXY", vsdcRcptPbctDate: "20211027162114", sdcId: "SDC010000005", mrcNo: "WIS01006230" };
    expect(readSaveSalesData(sample)).toEqual(sample);
    expect(readSaveSalesData({ ...sample, rcptSign: "" })).toBeNull();
    expect(readSaveSalesData({ ...sample, vsdcRcptPbctDate: "2021" })).toBeNull();
    expect(readSaveSalesData(null)).toBeNull();
  });

  it("reads device initialisation", () => {
    const info = readInitInfo({ info: { sdcId: "SDC010000005", mrcNo: "WIS01006230", cmcKey: "KEY", lastSaleInvcNo: 7 } });
    expect(info).toMatchObject({ sdcId: "SDC010000005", mrcNo: "WIS01006230", cmcKey: "KEY", lastSaleInvcNo: 7 });
    expect(isMrc("WIS01006230")).toBe(true);
  });

  it("explains result codes", () => {
    expect(interpretResult({ resultCd: "000" }).ok).toBe(true);
    expect(interpretResult({ resultCd: "901" })).toEqual({ ok: false, code: "901", message: "It is not a valid device" });
    expect(interpretResult(null).ok).toBe(false);
  });
});

describe("receipt (CIS spec 7.24–7.25, 11)", () => {
  it("formats dates in Kigali time", () => {
    expect(vsdcDateTime(new Date("2026-12-09T22:30:05Z"))).toBe("20261210003005");
    expect(splitVsdcDateTime("20120525110735")).toEqual({ date: "25/05/2012", time: "11:07:35", qrDate: "25052012", qrTime: "110735" });
  });

  it("groups internal data and signature by four", () => {
    expect(groupOfFour("TE68SLA234J5EAV3N56988LJQ7")).toBe("TE68-SLA2-34J5-EAV3-N569-88LJ-Q7");
    expect(receiptCounter(168, 258, "NS")).toBe("168/258 NS");
  });

  it("builds the QR only from VSDC data", () => {
    const base = { vsdcRcptPbctDate: "20120525110735", sdcId: "SDC001000001", rcptNo: 168, totRcptNo: 258, label: "NS" as const, intrlData: "TE68SLA2", rcptSign: "V249J39C" };
    expect(buildFiscalQr(base)).toBe("25052012#110735#SDC001000001#168/258NS#TE68SLA2#V249J39C");
    expect(buildFiscalQr({ ...base, rcptSign: "" })).toBeNull();
  });

  it("labels copies, training and proforma as not official", () => {
    expect(receiptDesignation("NS")).toBeNull();
    expect(receiptDesignation("CS")).toBe("COPY");
    expect(receiptDesignation("TR")).toBe("TRAINING");
    expect(receiptDesignation("PS")).toBe("PROFORMA");
  });

  const sale: ReceiptData = {
    shopName: "Test Shop",
    receiptNumber: "R-1",
    createdAt: "2026-12-09T10:00:00Z",
    customerName: "Walk-in customer",
    lines: [{ name: "Gouda", quantity: 1, unitPrice: 5340 }],
    total: 5340,
    paid: 5340,
    remaining: 0,
    payments: [{ method: "cash", amount: 5340 }],
    paymentStatus: "paid",
  };

  it("prints no SDC block without a VSDC response", () => {
    const c = thermalReceiptContent(sale);
    expect(c.fiscal).toBeUndefined();
    expect(c.items[0].amount).not.toMatch(/ B$/);
  });

  it("prints tax totals, SDC information, MRC and the RRA QR on a signed sale", () => {
    const fiscal: FiscalReceiptInfo = {
      label: "NS", invcNo: 152, sdcId: "SDC001000001", mrcNo: "AAACC123456", rcptNo: 168, totRcptNo: 258,
      intrlData: "TE68SLA234J5EAV3N56988LJQ7", rcptSign: "V249J39CFJ48HE2W", vsdcRcptPbctDate: "20120525110735", tin: "999999991",
      taxes: { A: { taxable: 0, rate: 0, tax: 0 }, B: { taxable: 5340, rate: 18, tax: 814.58 }, C: { taxable: 0, rate: 0, tax: 0 }, D: { taxable: 0, rate: 0, tax: 0 } },
      totalTax: 814.58, lineTaxTypes: ["B"], itemCount: 1,
    };
    const c = thermalReceiptContent({ ...sale, fiscal, fiscalQr: "25052012#110735#SDC001000001#168/258NS#X#Y" });
    expect(c.fiscal?.tinLine).toBe("TIN: 999999991");
    expect(c.items[0].amount).toMatch(/ B$/);
    expect(c.totals.map((r) => r.label)).toEqual(expect.arrayContaining(["TOTAL B-18.00%", "TOTAL TAX B", "TOTAL TAX"]));
    expect(c.totals.map((r) => r.label)).not.toContain("TOTAL A-EX");
    expect(c.fiscal?.sdcRows).toEqual(expect.arrayContaining([{ label: "SDC ID", value: "SDC001000001" }, { label: "Receipt Number", value: "168/258 NS" }]));
    expect(c.fiscal?.cisRows).toEqual(expect.arrayContaining([{ label: "MRC", value: "AAACC123456" }]));
    expect(c.fiscal?.internalData).toBe("TE68-SLA2-34J5-EAV3-N569-88LJ-Q7");
    expect(c.qrText).toBe("25052012#110735#SDC001000001#168/258NS#X#Y");
    expect(c.fiscal?.notOfficial).toBeNull();
  });

  it("prints the CIS version and counts receipt lines, not units, on a signed sale", () => {
    const fiscal: FiscalReceiptInfo = {
      label: "NS", invcNo: 1, sdcId: "SDC001000001", mrcNo: "AAACC123456", rcptNo: 1, totRcptNo: 1,
      intrlData: "X", rcptSign: "Y", vsdcRcptPbctDate: "20261211100000", tin: "999999991",
      taxes: { A: { taxable: 0, rate: 0, tax: 0 }, B: { taxable: 3000, rate: 18, tax: 457.63 }, C: { taxable: 0, rate: 0, tax: 0 }, D: { taxable: 0, rate: 0, tax: 0 } },
      totalTax: 457.63, lineTaxTypes: ["B", "B"], itemCount: 2,
    };
    const lines = [{ name: "Soda", quantity: 3, unitPrice: 500 }, { name: "Bread", quantity: 1, unitPrice: 1500 }];
    const signed = thermalReceiptContent({ ...sale, lines, total: 3000, paid: 3000, fiscal, fiscalQr: "q" });
    expect(signed.totals[0].value).toBe("2");
    expect(signed.fiscal?.cisRows).toEqual(expect.arrayContaining([{ label: "CIS Version", value: CIS_VERSION }]));
    expect(CIS_VERSION).toBe(`SELLA ${JSON.parse(readFileSync(resolve(process.cwd(), "package.json"), "utf8")).version}`);
    // A plain receipt still counts units sold.
    expect(thermalReceiptContent({ ...sale, lines, total: 3000, paid: 3000 }).totals[0].value).toBe("4");
  });
});
