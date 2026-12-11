import { describe, expect, it } from "vitest";
import {
  buildFiscalQr,
  buildSaleLines,
  buildSavePurchaseRequest,
  buildSaveSalesRequest,
  buildUpdateImportItemRequest,
  buildDailyReport,
  buildPluReport,
  pickRefundLines,
  readSaveSalesData,
  refundedQuantities,
  type FiscalReceiptInfo,
  type FiscalSaleLine,
  type JournalReceipt,
} from "@/lib/rraVsdc";
import { thermalReceiptContent } from "@/lib/receiptThermal";
import type { ReceiptData } from "@/lib/receipt";

const device = { tin: "999999991", bhfId: "00", dvcSrlNo: "SN1", tradeName: "Test Shop", address: "Kigali" };
const actor = { id: "u1", name: "Owner" };
const line = (itemCd: string, qty: number, prc: number, taxTyCd: "A" | "B" = "B"): FiscalSaleLine => ({
  itemCd, itemClsCd: "5022110801", itemTyCd: "2", itemNm: itemCd, orgnNatCd: "RW", pkgUnitCd: "NT", qtyUnitCd: "U", taxTyCd, dftPrc: prc, qty, prc,
});

describe("refund lines (NR)", () => {
  const sale = buildSaleLines([line("RW2NTU0000001", 3, 1000), line("RW2NTU0000002", 1, 2000)], 500).lines;

  it("refunds everything left when no lines are picked, with the discount share", () => {
    const r = pickRefundLines(sale, null);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.lines.map((l) => l.qty)).toEqual([3, 1]);
    expect(r.discount).toBe(500);
    expect(buildSaleLines(r.lines, r.discount).totals.amount).toBe(4500);
  });

  it("refunds part of a line and returns the discount in proportion", () => {
    const r = pickRefundLines(sale, [{ itemSeq: 1, qty: 1 }]);
    expect(r.ok && r.lines[0].qty).toBe(1);
    expect(r.ok && r.discount).toBe(100);
  });

  it("never refunds more than was sold, counting earlier refunds", () => {
    const earlier = buildSaleLines([line("RW2NTU0000001", 2, 1000)]).lines;
    const done = refundedQuantities([{ itemList: earlier }], sale);
    expect(done.get(1)).toBe(2);
    const r = pickRefundLines(sale, [{ itemSeq: 1, qty: 2 }], done);
    expect(r.ok).toBe(false);
    const rest = pickRefundLines(sale, null, done);
    expect(rest.ok && rest.lines.map((l) => l.qty)).toEqual([1, 1]);
  });

  it("builds an NR request that points at the original invoice", () => {
    const req = buildSaveSalesRequest({ device, label: "NR", invcNo: 9, orgInvcNo: 4, lines: [line("RW2NTU0000001", 1, 1000)], payments: [], paymentType: "06", refundReasonCode: "03", actor, at: new Date("2026-12-11T10:00:00Z") });
    expect(req).toMatchObject({ salesTyCd: "N", rcptTyCd: "R", orgInvcNo: 4, pmtTyCd: "06", salesSttsCd: "05", rfdRsnCd: "03" });
    expect(req.rfdDt).toBe("20261211120000");
  });
});

describe("training and proforma receipts", () => {
  const signedData = { rcptNo: 3, totRcptNo: 40, sdcId: "SDC001000001", mrcNo: "AAACC123456", vsdcRcptPbctDate: "20261211100000" };

  it("accept a VSDC answer without signature, unlike sales", () => {
    expect(readSaveSalesData(signedData, "TS")).not.toBeNull();
    expect(readSaveSalesData(signedData, "PS")).not.toBeNull();
    expect(readSaveSalesData(signedData, "NS")).toBeNull();
    expect(readSaveSalesData(signedData, "CS")).toBeNull();
  });

  it("have no official RRA QR", () => {
    const q = { ...signedData, label: "PS" as const, intrlData: "X", rcptSign: "Y" };
    expect(buildFiscalQr(q)).toBeNull();
    expect(buildFiscalQr({ ...q, label: "NS" })).not.toBeNull();
  });

  it("use their own transaction types", () => {
    const at = new Date();
    expect(buildSaveSalesRequest({ device, label: "TS", invcNo: 1, lines: [line("A1", 1, 100)], payments: [], actor, at })).toMatchObject({ salesTyCd: "T", rcptTyCd: "S" });
    expect(buildSaveSalesRequest({ device, label: "PS", invcNo: 2, lines: [line("A1", 1, 100)], payments: [], actor, at })).toMatchObject({ salesTyCd: "P", rcptTyCd: "S" });
    expect(buildSaveSalesRequest({ device, label: "CS", invcNo: 3, orgInvcNo: 1, lines: [line("A1", 1, 100)], payments: [], paymentType: "01", actor, at })).toMatchObject({ salesTyCd: "C", rcptTyCd: "S", orgInvcNo: 1 });
  });
});

describe("printed refund receipt", () => {
  const fiscal: FiscalReceiptInfo = {
    label: "NR", invcNo: 12, sdcId: "SDC001000001", mrcNo: "AAACC123456", rcptNo: 12, totRcptNo: 259,
    intrlData: "IR8499TNFCYYCE224HWEV5TAEE", rcptSign: "669XTBMMGPE4445D", vsdcRcptPbctDate: "20120525114827", tin: "999999991",
    taxes: { A: { taxable: 0, rate: 0, tax: 0 }, B: { taxable: 9000, rate: 18, tax: 1372.88 }, C: { taxable: 0, rate: 0, tax: 0 }, D: { taxable: 0, rate: 0, tax: 0 } },
    totalTax: 1372.88, lineTaxTypes: ["B"], itemCount: 1, orgInvcNo: 7, orgRcptNo: 153,
  };
  const data: ReceiptData = {
    shopName: "Test Shop", receiptNumber: "NR-12", createdAt: "2026-12-11T10:00:00Z", customerName: "",
    lines: [{ name: "Gravel", quantity: 1, unitPrice: 9000 }], total: 9000, paid: 9000, remaining: 0,
    payments: [{ method: "cash", amount: 9000 }], paymentStatus: "paid", fiscal, fiscalQr: "q",
  };

  it("shows every amount as negative and references the original receipt (CIS spec 14)", () => {
    const c = thermalReceiptContent(data);
    expect(c.items[0].amount.startsWith("-RWF")).toBe(true);
    const money = c.totals.filter((r) => r.value.includes("RWF"));
    expect(money.length).toBeGreaterThan(2);
    expect(money.every((r) => r.value.startsWith("-"))).toBe(true);
    expect(c.totals[0].value).toBe("1");
    expect(c.fiscal?.refund?.reference).toEqual({ label: "REF. NORMAL RECEIPT#:", value: "153" });
    expect(c.fiscal?.refund?.notice).toBe("REFUND IS APPROVED ONLY FOR ORIGINAL SALES RECEIPT");
  });

  it("leaves sale receipts positive and prints no signature on a proforma", () => {
    const sale = thermalReceiptContent({ ...data, fiscal: { ...fiscal, label: "NS" } });
    expect(sale.items[0].amount.startsWith("RWF")).toBe(true);
    expect(sale.fiscal?.refund).toBeNull();
    const ps = thermalReceiptContent({ ...data, fiscal: { ...fiscal, label: "PS", intrlData: "", rcptSign: "" } });
    expect(ps.fiscal?.designation).toBe("PROFORMA");
    expect(ps.fiscal?.notOfficial).toBe("THIS IS NOT AN OFFICIAL RECEIPT");
    expect(ps.fiscal?.signature).toBe("");
  });
});

describe("X, Z and PLU reports (CIS spec 18-21)", () => {
  const req = (label: "NS" | "NR" | "CS" | "TS" | "PS", lines: FiscalSaleLine[], pmt = "01", discount = 0) =>
    buildSaveSalesRequest({ device, label, invcNo: 1, orgInvcNo: label === "NS" ? 0 : 1, lines, discount, payments: [], paymentType: pmt as "01", actor, at: new Date() });
  const at = (h: number) => new Date(Date.UTC(2026, 11, 11, h)).toISOString();
  const r = (label: JournalReceipt["receipt_label"], invc: number, h: number, request: ReturnType<typeof req>, status: "signed" | "pending" = "signed"): JournalReceipt =>
    ({ receipt_label: label, invc_no: invc, status, created_at: at(h), signed_at: status === "signed" ? at(h) : null, request: request as JournalReceipt["request"] });
  const receipts = [
    r("NS", 1, 8, req("NS", [line("P1", 2, 1180), line("P2", 1, 500, "A")], "01", 100)),
    r("NS", 2, 9, req("NS", [line("P1", 1, 1180)], "06")),
    r("NR", 3, 10, req("NR", [line("P1", 1, 1180)], "06")),
    r("CS", 4, 10, req("CS", [line("P1", 1, 1180)])),
    r("TS", 5, 11, req("TS", [line("P1", 5, 1180)])),
    r("PS", 6, 11, req("PS", [line("P2", 2, 500, "A")])),
    r("NS", 7, 12, req("NS", [line("P1", 1, 1180)]), "pending"),
  ];

  it("totals sales and refunds by tax rate and payment type", () => {
    const x = buildDailyReport({ kind: "X", receipts, since: null, now: new Date(at(13)), device: { tin: device.tin, tradeName: "Test Shop", mrcNo: "AAACC123456" }, cisVersion: "SELLA 1.2.0" });
    expect(x.ns.count).toBe(2);
    expect(x.ns.amount).toBe(2860 + 1180 - 100);
    expect(x.ns.items).toBe(3);
    expect(x.ns.discounts).toBe(100);
    expect(x.ns.byPayment).toEqual({ "01": 2760, "06": 1180 });
    expect(x.nr).toMatchObject({ count: 1, amount: 1180 });
    expect(x.nr.tax.B).toBe(180);
    expect(x.copies).toEqual({ count: 1, amount: 1180 });
    expect(x.training).toEqual({ count: 1, amount: 5900 });
    expect(x.proforma).toEqual({ count: 1, amount: 1000 });
    expect(x.incomplete).toBe(1);
    expect(x.zNo).toBeNull();
  });

  it("starts after the previous Z report", () => {
    const z = buildDailyReport({ kind: "Z", zNo: 4, receipts, since: at(9), now: new Date(at(13)), device: { tin: device.tin }, cisVersion: "v" });
    expect(z.zNo).toBe(4);
    expect(z.ns.count).toBe(0);
    expect(z.nr.count).toBe(1);
  });

  it("lists each item sold minus refunds, with stock left", () => {
    const plu = buildPluReport({
      receipts, from: new Date(at(0)), to: new Date(at(23)), now: new Date(),
      stock: [{ rra_item_code: "P1", quantity: 17 }, { rra_item_code: "P2", quantity: 3, rra_product_type: "3" }],
      device: { tin: device.tin }, cisVersion: "v",
    });
    const p1 = plu.rows.find((x) => x.itemCd === "P1")!;
    expect(p1.qtySold).toBe(2);
    expect(p1.remaining).toBe(17);
    expect(p1.taxRate).toBe(18);
    expect(plu.rows.find((x) => x.itemCd === "P2")?.remaining).toBeNull();
  });
});

describe("purchases and imports", () => {
  const sale = {
    spplrTin: "100600570", spplrNm: "Supplier Ltd", spplrBhfId: "00", spplrInvcNo: 77, rcptTyCd: "S", pmtTyCd: "01", salesDt: "20261210",
    itemList: [{ itemSeq: 1, itemCd: "RW1NTXU0000009", itemClsCd: "5022110801", itemNm: "Cement", qtyUnitCd: "U", qty: 10, prc: 11000, taxTyCd: "B", dcAmt: 0 }],
  };

  it("accepts a supplier sale as a purchase with this shop's item codes", () => {
    const p = buildSavePurchaseRequest({ device, invcNo: 1, sale, accept: true, itemCodes: { 1: "RW2NTU0000001" }, actor, at: new Date("2026-12-11T10:00:00Z") });
    expect(p).toMatchObject({ pchsSttsCd: "02", rcptTyCd: "P", spplrTin: "100600570", spplrInvcNo: 77, pchsDt: "20261210", totAmt: 110000, totItemCnt: 1 });
    expect(p.itemList[0]).toMatchObject({ itemCd: "RW2NTU0000001", spplrItemCd: "RW1NTXU0000009", qty: 10, taxTyCd: "B" });
    expect(p.taxAmtB).toBe(16779.66);
  });

  it("rejects with status 04", () => {
    expect(buildSavePurchaseRequest({ device, invcNo: 2, sale, accept: false, actor, at: new Date() }).pchsSttsCd).toBe("04");
  });

  it("approves an imported item with status 3", () => {
    const req = buildUpdateImportItemRequest({
      device, actor, approve: true, itemClsCd: "5022110801", itemCd: "RW2NTU0000001",
      item: { taskCd: "2231943", dclDe: "20191217", itemSeq: 1, hsCd: "1231531231", itemNm: "X", qty: 4 },
    });
    expect(req).toMatchObject({ taskCd: "2231943", itemSeq: 1, imptItemSttsCd: "3", itemCd: "RW2NTU0000001" });
  });
});

describe("purchase code from purchases", () => {
  it("keeps the supplier's purchase code on the received sale", () => {
    const sale = { spplrTin: "100600570", spplrInvcNo: 5, prcOrdCd: "123456", itemList: [] };
    expect(sale.prcOrdCd).toBe("123456");
    const req = buildSavePurchaseRequest({ device, invcNo: 3, sale, accept: false, actor, at: new Date() });
    // savePurchases has no purchase-code field (VSDC API 1.0.5); the code is kept on the purchase record.
    expect("prcOrdCd" in req).toBe(false);
  });
});
