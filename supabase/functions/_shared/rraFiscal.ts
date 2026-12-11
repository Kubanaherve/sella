/**
 * RRA fiscalisation core for SELLA (CIS for VSDC).
 *
 * Pure TypeScript, no Deno or browser APIs: the edge function `rra-vsdc` runs
 * it on the server and the app imports it for receipts and tests.
 *
 * Sources:
 * - RRA VSDC API Documentation v1.0.5 (16/05/2023) — field names, code tables.
 * - Technical Specification of CIS for VSDC v1.0 (March 2018) — receipt rules.
 *
 * Rules kept here:
 * - SELLA never creates an SDC signature, internal data, receipt number or MRC.
 *   Those come only from the VSDC response.
 * - Prices are tax-inclusive (RRA receipt example: TOTAL B-18.00% 5340.00,
 *   TOTAL TAX B 814.58). Tax = amount × rate / (100 + rate), rounded to 2 dp.
 */

// ─── Code tables (VSDC API §4) ────────────────────────────────────────────

export type TaxType = "A" | "B" | "C" | "D";

/** §4.1 Tax type. Rates are the defaults; the VSDC code list is authoritative. */
export const TAX_TYPES: Record<TaxType, { name: string; rate: number }> = {
  A: { name: "A-EX", rate: 0 },
  B: { name: "B-18.00%", rate: 18 },
  C: { name: "C", rate: 0 },
  D: { name: "D", rate: 0 },
};

export const TAX_TYPE_CODES = Object.keys(TAX_TYPES) as TaxType[];

export function isTaxType(v: unknown): v is TaxType {
  return v === "A" || v === "B" || v === "C" || v === "D";
}

/** §4.3 Product type. */
export const PRODUCT_TYPES = {
  "1": "Raw Material",
  "2": "Finished Product",
  "3": "Service (no stock)",
} as const;
export type ProductType = keyof typeof PRODUCT_TYPES;

/** §4.5 Packaging unit. */
export const PACKAGING_UNITS: Record<string, string> = {
  AM: "Ampoule", BA: "Barrel", BC: "Bottlecrate", BE: "Bundle", BF: "Balloon, non-protected",
  BG: "Bag", BJ: "Bucket", BK: "Basket", BL: "Bale", BQ: "Bottle, protected cylindrical",
  BR: "Bar", BV: "Bottle, bulbous", BZ: "Bag", CA: "Can", CH: "Chest", CJ: "Coffin", CL: "Coil",
  CR: "Wooden Box, Wooden Case", CS: "Cassette", CT: "Carton", CTN: "Container", CY: "Cylinder",
  DR: "Drum", GT: "Extra Countable Item", HH: "Hand Baggage", IZ: "Ingots", JR: "Jar", JU: "Jug",
  JY: "Jerry CAN Cylindrical", KZ: "Canester", LZ: "Logs, in bundle/bunch/truss", NT: "Net",
  OU: "Non-Exterior Packaging Unit", PD: "Poddon", PG: "Plate", PI: "Pipe", PO: "Pilot",
  PU: "Traypack", RL: "Reel", RO: "Roll", RZ: "Rods, in bundle/bunch/truss", SK: "Skeletoncase",
  TY: "Tank, cylindrical", VG: "Bulk, gas", VL: "Bulk, liquid", VO: "Bulk, solid, large particles",
  VQ: "Bulk, gas (liquefied)", VR: "Bulk, solid, granular particles", VT: "Extra Bulk Item",
  VY: "Bulk, fine particles", ML: "Mills", TN: "TAN",
};

/** §4.6 Unit of quantity. */
export const QUANTITY_UNITS: Record<string, string> = {
  "4B": "Pair", AV: "Cap", BA: "Barrel", BE: "Bundle", BG: "Bag", BL: "Block", BLL: "Barrel (petroleum)",
  BX: "Box", CA: "Can", CEL: "Cell", CMT: "Centimetre", CR: "Carat", DR: "Drum", DZ: "Dozen",
  GLL: "Gallon", GRM: "Gram", GRO: "Gross", KG: "Kilogram", KTM: "Kilometre", KWT: "Kilowatt",
  L: "Litre", LBR: "Pound", LK: "Link", LTR: "Litre", M: "Metre", M2: "Square metre", M3: "Cubic metre",
  MGM: "Milligram", MTR: "Metre", MWT: "Megawatt hour", NO: "Number", NX: "Part per thousand",
  PA: "Packet", PG: "Plate", PR: "Pair", RL: "Reel", RO: "Roll", SET: "Set", ST: "Sheet",
  TNE: "Tonne", TU: "Tube", U: "Pieces/item", YRD: "Yard",
};

/** SELLA stock unit → RRA quantity unit (§4.6). Unknown units count as pieces. */
const SELLA_UNIT_TO_QTY: Record<string, string> = {
  pcs: "U", kg: "KG", g: "GRM", tonne: "TNE", litre: "L", ml: "U", metre: "M", sqm: "M2",
  box: "BX", bag: "BG", roll: "RO", pair: "PR", portion: "U", pack: "PA", crate: "BX",
  bottle: "U", can: "CA", bundle: "BE", set: "SET", other: "U",
};

export function qtyUnitForSellaUnit(unit: string | null | undefined): string {
  return SELLA_UNIT_TO_QTY[String(unit ?? "").trim().toLowerCase()] ?? "U";
}

/** §4.8 Transaction type and §4.9 receipt type, combined into CIS receipt labels. */
export type ReceiptLabel = "NS" | "NR" | "CS" | "CR" | "TS" | "TR" | "PS";

export const RECEIPT_LABELS: Record<ReceiptLabel, { salesTyCd: "N" | "C" | "T" | "P"; rcptTyCd: "S" | "R"; name: string; official: boolean }> = {
  NS: { salesTyCd: "N", rcptTyCd: "S", name: "Normal Sale", official: true },
  NR: { salesTyCd: "N", rcptTyCd: "R", name: "Normal Refund", official: true },
  CS: { salesTyCd: "C", rcptTyCd: "S", name: "Copy of Sale", official: false },
  CR: { salesTyCd: "C", rcptTyCd: "R", name: "Copy of Refund", official: false },
  TS: { salesTyCd: "T", rcptTyCd: "S", name: "Training Sale", official: false },
  TR: { salesTyCd: "T", rcptTyCd: "R", name: "Training Refund", official: false },
  PS: { salesTyCd: "P", rcptTyCd: "S", name: "Proforma", official: false },
};

/** Labels that carry internal data and a receipt signature. Training and proforma do not (CIS spec 6.3.6). */
export const SIGNED_LABELS: readonly ReceiptLabel[] = ["NS", "NR", "CS", "CR"];

export const isRefundLabel = (label: ReceiptLabel) => RECEIPT_LABELS[label].rcptTyCd === "R";

/** Watermark / banner words for non-official receipts (CIS spec 11). */
export function receiptDesignation(label: ReceiptLabel): string | null {
  if (label === "CS" || label === "CR") return "COPY";
  if (label === "TS" || label === "TR") return "TRAINING";
  if (label === "PS") return "PROFORMA";
  return null;
}

export const NOT_OFFICIAL_RECEIPT = "THIS IS NOT AN OFFICIAL RECEIPT";

/** §4.10 Payment method. */
export const PAYMENT_TYPES = {
  "01": "CASH",
  "02": "CREDIT",
  "03": "CASH/CREDIT",
  "04": "BANK CHECK",
  "05": "DEBIT&CREDIT CARD",
  "06": "MOBILE MONEY",
  "07": "OTHER",
} as const;
export type PaymentTypeCode = keyof typeof PAYMENT_TYPES;

/** §4.16 Refund reason. */
export const REFUND_REASONS: Record<string, string> = {
  "01": "Missing Quantity", "02": "Missing Item", "03": "Damaged", "04": "Wasted",
  "05": "Raw Material Shortage", "06": "Refund", "07": "Wrong Customer TIN",
  "08": "Wrong Customer name", "09": "Wrong Amount/price", "10": "Wrong Quantity",
  "11": "Wrong Item(s)", "12": "Wrong tax type", "13": "Other reason",
};

/** §4.15 Stock in/out type (the ones SELLA sends). */
export const STOCK_IO = { importIn: "01", purchaseIn: "02", returnIn: "03", adjustmentIn: "06", sale: "11", returnOut: "12", discard: "15", adjustmentOut: "16" } as const;

/** §4.14 API response codes. */
export const RESULT_CODES: Record<string, string> = {
  "000": "It is succeeded",
  "001": "There is no search result",
  "881": "Purchase code is mandatory",
  "882": "Purchase code is invalid",
  "883": "Purchase code already used",
  "884": "Invalid customer TIN was provided",
  "891": "An error occurred while the request URL was created",
  "892": "An error occurred while the request header data was created",
  "893": "An error occurred while the request body data was created",
  "894": "A server communication error occurred",
  "895": "Request method not allowed",
  "896": "Request status error",
  "899": "Client error",
  "900": "There is no header information",
  "901": "It is not a valid device",
  "902": "This device is already installed",
  "903": "Only a VSDC device can be verified",
  "910": "Request parameter error",
  "911": "There is no request full text",
  "912": "Request method error",
  "921": "Sales or sales invoice data which is declared cannot be received",
  "922": "Sales invoice data can be received after receiving the sales data",
  "990": "The maximum number of views is exceeded",
  "991": "There is an error during registration",
  "992": "There is an error during modification",
  "993": "There is an error during deletion",
  "994": "There is an overlapped data",
  "995": "There is no downloaded file",
  "999": "Unknown error. Please ask the administrator",
};

export type VsdcEnvelope<T = unknown> = { resultCd: string; resultMsg?: string; resultDt?: string; data?: T | null };

export function interpretResult(env: Partial<VsdcEnvelope> | null | undefined): { ok: boolean; code: string; message: string } {
  const code = String(env?.resultCd ?? "").trim() || "999";
  const message = String(env?.resultMsg ?? "").trim() || RESULT_CODES[code] || RESULT_CODES["999"];
  // 001 "no search result" is a successful empty lookup.
  return { ok: code === "000" || code === "001", code, message };
}

// ─── Endpoints (VSDC API §3.2.1) ──────────────────────────────────────────

export const VSDC_PATHS = {
  init: "/initializer/selectInitInfo",
  codes: "/code/selectCodes",
  itemClasses: "/itemClass/selectItemsClass",
  customer: "/customers/selectCustomer",
  branches: "/branches/selectBranches",
  notices: "/notices/selectNotices",
  saveBranchCustomer: "/branches/saveBrancheCustomers",
  saveBranchUser: "/branches/saveBrancheUsers",
  saveBranchInsurance: "/branches/saveBrancheInsurances",
  items: "/items/selectItems",
  saveItems: "/items/saveItems",
  saveItemComposition: "/items/saveItemComposition",
  importItems: "/imports/selectImportItems",
  updateImportItems: "/imports/updateImportItems",
  saveSales: "/trnsSales/saveSales",
  purchases: "/trnsPurchase/selectTrnsPurchaseSales",
  savePurchases: "/trnsPurchase/savePurchases",
  stockItems: "/stock/selectStockItems",
  saveStockItems: "/stock/saveStockItems",
  saveStockMaster: "/stockMaster/saveStockMaster",
} as const;

// ─── Numbers, dates ───────────────────────────────────────────────────────

export function round2(n: number): number {
  const v = Math.round((Number(n) + Number.EPSILON) * 100) / 100;
  return Object.is(v, -0) ? 0 : v;
}

/** Tax included in a tax-inclusive amount. */
export function includedTax(amount: number, rate: number): number {
  if (!(rate > 0)) return 0;
  return round2((amount * rate) / (100 + rate));
}

/** Kigali is UTC+2 all year. Dates sent to the VSDC are local Kigali time. */
function kigaliParts(d: Date) {
  const k = new Date(d.getTime() + 2 * 3600_000);
  const p = (n: number) => String(n).padStart(2, "0");
  return {
    y: String(k.getUTCFullYear()),
    mo: p(k.getUTCMonth() + 1),
    d: p(k.getUTCDate()),
    h: p(k.getUTCHours()),
    mi: p(k.getUTCMinutes()),
    s: p(k.getUTCSeconds()),
  };
}

/** yyyyMMddHHmmss in Kigali time. */
export function vsdcDateTime(d: Date): string {
  const t = kigaliParts(d);
  return `${t.y}${t.mo}${t.d}${t.h}${t.mi}${t.s}`;
}

/** yyyyMMdd in Kigali time. */
export function vsdcDate(d: Date): string {
  return vsdcDateTime(d).slice(0, 8);
}

/** "20211027162114" → { date: "27/10/2021", time: "16:21:14", qrDate: "27102021", qrTime: "162114" }. */
export function splitVsdcDateTime(v: string): { date: string; time: string; qrDate: string; qrTime: string } | null {
  const m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/.exec(String(v ?? "").trim());
  if (!m) return null;
  const [, y, mo, d, h, mi, s] = m;
  return { date: `${d}/${mo}/${y}`, time: `${h}:${mi}:${s}`, qrDate: `${d}${mo}${y}`, qrTime: `${h}${mi}${s}` };
}

// ─── Identity checks ──────────────────────────────────────────────────────

export const isTin = (v: unknown) => /^\d{9}$/.test(String(v ?? ""));
export const isBranchId = (v: unknown) => /^\d{2}$/.test(String(v ?? ""));
/** MRC for POS systems: BBBCCNNNNNN, 11 characters (CIS spec 3.2.1). */
export const isMrc = (v: unknown) => /^[A-Z0-9]{11}$/.test(String(v ?? ""));
export const isItemClassCode = (v: unknown) => /^\d{10}$/.test(String(v ?? ""));

// ─── Item code (§4.17) ────────────────────────────────────────────────────

/** RW + product type + packaging unit + quantity unit + 7-digit sequence, e.g. RW2NTBA0000012. */
export function buildItemCode(p: { origin?: string; productType: ProductType; pkgUnit: string; qtyUnit: string; seq: number }): string {
  const origin = (p.origin || "RW").toUpperCase().slice(0, 2);
  if (!(p.seq >= 1 && p.seq <= 9_999_999)) throw new Error("Item sequence out of range");
  if (!PACKAGING_UNITS[p.pkgUnit]) throw new Error(`Unknown packaging unit ${p.pkgUnit}`);
  if (!QUANTITY_UNITS[p.qtyUnit]) throw new Error(`Unknown quantity unit ${p.qtyUnit}`);
  return `${origin}${p.productType}${p.pkgUnit}${p.qtyUnit}${String(p.seq).padStart(7, "0")}`;
}

// ─── Device ───────────────────────────────────────────────────────────────

export type FiscalDevice = {
  tin: string;
  bhfId: string;
  dvcSrlNo: string;
  sdcId?: string | null;
  mrcNo?: string | null;
  tradeName?: string | null;
  address?: string | null;
  topMsg?: string | null;
  btmMsg?: string | null;
  defaultItemClassCode?: string | null;
};

export type InitInfo = {
  sdcId: string | null;
  mrcNo: string | null;
  dvcId: string | null;
  cmcKey: string | null;
  lastSaleInvcNo: number;
  lastSaleRcptNo: number;
  lastTrainInvcNo: number;
  lastProfrmInvcNo: number;
  lastCopyInvcNo: number;
  tradeName: string | null;
  address: string | null;
};

/** Reads the selectInitInfo response (`data.info`), tolerating either nesting. */
export function readInitInfo(data: unknown): InitInfo {
  const root = (data && typeof data === "object" ? data : {}) as Record<string, unknown>;
  const info = (root.info && typeof root.info === "object" ? root.info : root) as Record<string, unknown>;
  const s = (k: string) => (info[k] == null || info[k] === "" ? null : String(info[k]));
  const n = (k: string) => (Number.isFinite(Number(info[k])) ? Number(info[k]) : 0);
  return {
    sdcId: s("sdcId"),
    mrcNo: s("mrcNo"),
    dvcId: s("dvcId"),
    cmcKey: s("cmcKey"),
    lastSaleInvcNo: n("lastSaleInvcNo"),
    lastSaleRcptNo: n("lastSaleRcptNo"),
    lastTrainInvcNo: n("lastTrainInvcNo"),
    lastProfrmInvcNo: n("lastProfrmInvcNo"),
    lastCopyInvcNo: n("lastCopyInvcNo"),
    tradeName: s("taxprNm") ?? s("bhfNm"),
    address: s("locDesc") ?? s("prvncNm"),
  };
}

// ─── Items ────────────────────────────────────────────────────────────────

export type FiscalItem = {
  itemCd: string;
  itemClsCd: string;
  itemTyCd: ProductType;
  itemNm: string;
  orgnNatCd: string;
  pkgUnitCd: string;
  qtyUnitCd: string;
  taxTyCd: TaxType;
  bcd?: string | null;
  dftPrc: number;
};

export type Actor = { id: string; name: string };

const actorFields = (a: Actor) => {
  const id = (a.id || "SELLA").slice(0, 20);
  const name = (a.name || "SELLA").slice(0, 60);
  return { regrId: id, regrNm: name, modrId: id, modrNm: name };
};

export function buildSaveItemRequest(device: FiscalDevice, item: FiscalItem, actor: Actor) {
  return {
    tin: device.tin,
    bhfId: device.bhfId,
    itemCd: item.itemCd,
    itemClsCd: item.itemClsCd,
    itemTyCd: item.itemTyCd,
    itemNm: item.itemNm.slice(0, 200),
    itemStdNm: null,
    orgnNatCd: item.orgnNatCd,
    pkgUnitCd: item.pkgUnitCd,
    qtyUnitCd: item.qtyUnitCd,
    taxTyCd: item.taxTyCd,
    btchNo: null,
    bcd: item.bcd ? item.bcd.slice(0, 20) : null,
    dftPrc: round2(item.dftPrc),
    grpPrcL1: null,
    grpPrcL2: null,
    grpPrcL3: null,
    grpPrcL4: null,
    grpPrcL5: null,
    addInfo: null,
    sftyQty: null,
    isrcAplcbYn: "N",
    useYn: "Y",
    ...actorFields(actor),
  };
}

// ─── Sales ────────────────────────────────────────────────────────────────

export type FiscalSaleLine = FiscalItem & { qty: number; prc: number };

export type FiscalPayment = { method: string; amount: number };

/** SELLA payment slices → one RRA payment type (§4.10). */
export function paymentTypeFor(payments: FiscalPayment[], total: number): PaymentTypeCode {
  const paid = payments.reduce((s, p) => s + Math.max(0, Number(p.amount) || 0), 0);
  if (paid <= 0) return "02";
  if (paid + 0.005 < total) return "03";
  const byMethod = new Map<string, number>();
  for (const p of payments) byMethod.set(p.method, (byMethod.get(p.method) ?? 0) + Math.max(0, Number(p.amount) || 0));
  const top = [...byMethod.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "cash";
  if (top === "cash") return "01";
  if (top === "momo" || top === "airtel") return "06";
  if (top === "card") return "05";
  if (top === "cheque") return "04";
  return "07";
}

export type TaxSummary = Record<TaxType, { taxable: number; rate: number; tax: number }>;

export type BuiltSaleLine = {
  itemSeq: number;
  itemCd: string;
  itemClsCd: string;
  itemNm: string;
  bcd: string | null;
  pkgUnitCd: string;
  pkg: number;
  qtyUnitCd: string;
  qty: number;
  prc: number;
  splyAmt: number;
  dcRt: number;
  dcAmt: number;
  isrccCd: null;
  isrccNm: null;
  isrcRt: null;
  isrcAmt: null;
  taxTyCd: TaxType;
  taxblAmt: number;
  taxAmt: number;
  totAmt: number;
};

/**
 * Spreads a basket discount over the lines in proportion to their value, so
 * each line carries its own dcAmt and the line totals add up to the receipt total.
 */
export function allocateDiscount(lineTotals: number[], discount: number): number[] {
  const gross = lineTotals.reduce((s, v) => s + v, 0);
  const d = Math.min(Math.max(0, round2(discount)), round2(gross));
  if (!(d > 0) || !(gross > 0)) return lineTotals.map(() => 0);
  const shares = lineTotals.map((v) => round2((v / gross) * d));
  const drift = round2(d - shares.reduce((s, v) => s + v, 0));
  if (drift !== 0) {
    const largest = lineTotals.indexOf(Math.max(...lineTotals));
    shares[largest] = round2(shares[largest] + drift);
  }
  return shares;
}

export function buildSaleLines(lines: FiscalSaleLine[], discount = 0): { lines: BuiltSaleLine[]; taxes: TaxSummary; totals: { taxable: number; tax: number; amount: number } } {
  const supply = lines.map((l) => round2(l.prc * l.qty));
  const dc = allocateDiscount(supply, discount);
  const taxes: TaxSummary = {
    A: { taxable: 0, rate: TAX_TYPES.A.rate, tax: 0 },
    B: { taxable: 0, rate: TAX_TYPES.B.rate, tax: 0 },
    C: { taxable: 0, rate: TAX_TYPES.C.rate, tax: 0 },
    D: { taxable: 0, rate: TAX_TYPES.D.rate, tax: 0 },
  };
  const built = lines.map((l, i): BuiltSaleLine => {
    const tot = round2(supply[i] - dc[i]);
    const rate = TAX_TYPES[l.taxTyCd].rate;
    const tax = includedTax(tot, rate);
    taxes[l.taxTyCd].taxable = round2(taxes[l.taxTyCd].taxable + tot);
    return {
      itemSeq: i + 1,
      itemCd: l.itemCd,
      itemClsCd: l.itemClsCd,
      itemNm: l.itemNm.slice(0, 200),
      bcd: l.bcd ? l.bcd.slice(0, 20) : null,
      pkgUnitCd: l.pkgUnitCd,
      pkg: l.qty,
      qtyUnitCd: l.qtyUnitCd,
      qty: l.qty,
      prc: round2(l.prc),
      splyAmt: supply[i],
      dcRt: supply[i] > 0 ? round2((dc[i] / supply[i]) * 100) : 0,
      dcAmt: dc[i],
      isrccCd: null,
      isrccNm: null,
      isrcRt: null,
      isrcAmt: null,
      taxTyCd: l.taxTyCd,
      taxblAmt: tot,
      taxAmt: tax,
      totAmt: tot,
    };
  });
  // Tax per rate is computed on the rate total (as on the RRA receipt), not summed per line.
  for (const t of TAX_TYPE_CODES) taxes[t].tax = includedTax(taxes[t].taxable, taxes[t].rate);
  const amount = round2(built.reduce((s, l) => s + l.totAmt, 0));
  const tax = round2(TAX_TYPE_CODES.reduce((s, t) => s + taxes[t].tax, 0));
  return { lines: built, taxes, totals: { taxable: amount, tax, amount } };
}

export type SaleRequestInput = {
  device: FiscalDevice;
  label: ReceiptLabel;
  invcNo: number;
  orgInvcNo?: number;
  lines: FiscalSaleLine[];
  discount?: number;
  payments: FiscalPayment[];
  customer?: { tin?: string | null; name?: string | null; mobile?: string | null; purchaseCode?: string | null };
  refundReasonCode?: string | null;
  /** Keep the original receipt's payment type (copies and refunds). */
  paymentType?: PaymentTypeCode | null;
  actor: Actor;
  at: Date;
  remark?: string | null;
};

export function buildSaveSalesRequest(input: SaleRequestInput) {
  const kind = RECEIPT_LABELS[input.label];
  const { lines, taxes, totals } = buildSaleLines(input.lines, input.discount ?? 0);
  if (!lines.length) throw new Error("A fiscal receipt needs at least one item");
  const custTin = input.customer?.tin && isTin(input.customer.tin) ? input.customer.tin : null;
  const now = vsdcDateTime(input.at);
  const refund = kind.rcptTyCd === "R";
  const msg = (v: string | null | undefined, max: number) => (v ? v.slice(0, max) : "");
  return {
    tin: input.device.tin,
    bhfId: input.device.bhfId,
    invcNo: input.invcNo,
    orgInvcNo: input.orgInvcNo ?? 0,
    custTin,
    prcOrdCd: input.customer?.purchaseCode || null,
    custNm: input.customer?.name ? input.customer.name.slice(0, 60) : null,
    salesTyCd: kind.salesTyCd,
    rcptTyCd: kind.rcptTyCd,
    pmtTyCd: input.paymentType ?? paymentTypeFor(input.payments, totals.amount),
    salesSttsCd: refund ? "05" : "02",
    cfmDt: now,
    salesDt: vsdcDate(input.at),
    stockRlsDt: now,
    cnclReqDt: null,
    cnclDt: null,
    rfdDt: refund ? now : null,
    rfdRsnCd: refund ? input.refundReasonCode || "06" : null,
    totItemCnt: lines.length,
    taxblAmtA: taxes.A.taxable, taxblAmtB: taxes.B.taxable, taxblAmtC: taxes.C.taxable, taxblAmtD: taxes.D.taxable,
    taxRtA: taxes.A.rate, taxRtB: taxes.B.rate, taxRtC: taxes.C.rate, taxRtD: taxes.D.rate,
    taxAmtA: taxes.A.tax, taxAmtB: taxes.B.tax, taxAmtC: taxes.C.tax, taxAmtD: taxes.D.tax,
    totTaxblAmt: totals.taxable,
    totTaxAmt: totals.tax,
    totAmt: totals.amount,
    prchrAcptcYn: "N",
    remark: input.remark ? input.remark.slice(0, 400) : null,
    ...actorFields(input.actor),
    receipt: {
      custTin,
      custMblNo: input.customer?.mobile ? input.customer.mobile.slice(0, 20) : null,
      rptNo: input.invcNo,
      trdeNm: msg(input.device.tradeName, 20),
      adrs: msg(input.device.address, 200),
      topMsg: msg(input.device.topMsg, 20),
      btmMsg: msg(input.device.btmMsg, 20),
      prchrAcptcYn: "N",
    },
    itemList: lines,
  };
}

export type SaveSalesData = {
  rcptNo: number;
  totRcptNo: number;
  intrlData: string;
  rcptSign: string;
  vsdcRcptPbctDate: string;
  sdcId: string;
  mrcNo: string;
};

/**
 * Accepts the saveSales `data` only if every SDC field is present. Never fills gaps.
 * Training and proforma receipts carry no internal data or signature (CIS spec 6.3.6).
 */
export function readSaveSalesData(data: unknown, label: ReceiptLabel = "NS"): SaveSalesData | null {
  const d = (data && typeof data === "object" ? data : {}) as Record<string, unknown>;
  const str = (k: string) => (typeof d[k] === "string" || typeof d[k] === "number" ? String(d[k]).trim() : "");
  const out = {
    rcptNo: Number(d.rcptNo),
    totRcptNo: Number(d.totRcptNo),
    intrlData: str("intrlData"),
    rcptSign: str("rcptSign"),
    vsdcRcptPbctDate: str("vsdcRcptPbctDate"),
    sdcId: str("sdcId"),
    mrcNo: str("mrcNo"),
  };
  if (!(out.rcptNo > 0) || !(out.totRcptNo > 0)) return null;
  if (!out.sdcId || !out.mrcNo) return null;
  if (SIGNED_LABELS.includes(label) && (!out.intrlData || !out.rcptSign)) return null;
  if (!splitVsdcDateTime(out.vsdcRcptPbctDate)) return null;
  return out;
}

// ─── Stock (§3.3.8) ───────────────────────────────────────────────────────

export function buildSaveStockItemsRequest(p: {
  device: FiscalDevice;
  sarNo: number;
  sarTyCd: string;
  lines: BuiltSaleLine[];
  actor: Actor;
  at: Date;
  customer?: { tin?: string | null; name?: string | null };
}) {
  const taxable = round2(p.lines.reduce((s, l) => s + l.taxblAmt, 0));
  const tax = round2(p.lines.reduce((s, l) => s + l.taxAmt, 0));
  return {
    tin: p.device.tin,
    bhfId: p.device.bhfId,
    sarNo: p.sarNo,
    orgSarNo: p.sarNo,
    regTyCd: "A",
    custTin: p.customer?.tin && isTin(p.customer.tin) ? p.customer.tin : null,
    custNm: p.customer?.name ? p.customer.name.slice(0, 100) : null,
    custBhfId: null,
    sarTyCd: p.sarTyCd,
    ocrnDt: vsdcDate(p.at),
    totItemCnt: p.lines.length,
    totTaxblAmt: taxable,
    totTaxAmt: tax,
    totAmt: taxable,
    remark: null,
    ...actorFields(p.actor),
    itemList: p.lines.map((l) => ({
      itemSeq: l.itemSeq,
      itemCd: l.itemCd,
      itemClsCd: l.itemClsCd,
      itemNm: l.itemNm,
      bcd: l.bcd,
      pkgUnitCd: l.pkgUnitCd,
      pkg: l.pkg,
      qtyUnitCd: l.qtyUnitCd,
      qty: l.qty,
      itemExprDt: null,
      prc: l.prc,
      splyAmt: l.splyAmt,
      totDcAmt: l.dcAmt,
      taxblAmt: l.taxblAmt,
      taxTyCd: l.taxTyCd,
      taxAmt: l.taxAmt,
      totAmt: l.totAmt,
    })),
  };
}

export function buildSaveStockMasterRequest(device: FiscalDevice, itemCd: string, remainingQty: number, actor: Actor) {
  return { tin: device.tin, bhfId: device.bhfId, itemCd, rsdQty: round2(Math.max(0, remainingQty)), ...actorFields(actor) };
}

// ─── Receipt (CIS spec 7.24–7.25) ─────────────────────────────────────────

/** Splits internal data / signature into dash-separated groups of four. */
export function groupOfFour(v: string): string {
  return String(v ?? "").replace(/[\s-]/g, "").match(/.{1,4}/g)?.join("-") ?? "";
}

/** Receipt counter "A/B RT". */
export function receiptCounter(rcptNo: number, totRcptNo: number, label: ReceiptLabel): string {
  return `${rcptNo}/${totRcptNo} ${label}`;
}

/**
 * Official receipt QR (CIS spec 7.24.7):
 * ddmmyyyy#hhmmss#sdc number#sdc receipt number#internal data#receipt signature.
 * Returns null unless every part came from the VSDC.
 */
export function buildFiscalQr(s: { vsdcRcptPbctDate: string; sdcId: string; rcptNo: number; totRcptNo: number; label: ReceiptLabel; intrlData: string; rcptSign: string }): string | null {
  const when = splitVsdcDateTime(s.vsdcRcptPbctDate);
  // Training and proforma receipts have no signature, so no official QR.
  if (!SIGNED_LABELS.includes(s.label)) return null;
  if (!when || !s.sdcId || !(s.rcptNo > 0) || !(s.totRcptNo > 0) || !s.intrlData || !s.rcptSign) return null;
  return [when.qrDate, when.qrTime, s.sdcId, `${s.rcptNo}/${s.totRcptNo}${s.label}`, s.intrlData, s.rcptSign].join("#");
}

/** What a printed fiscal receipt needs, stored with the sale. */
export type FiscalReceiptInfo = {
  label: ReceiptLabel;
  invcNo: number;
  sdcId: string;
  mrcNo: string;
  rcptNo: number;
  totRcptNo: number;
  intrlData: string;
  rcptSign: string;
  vsdcRcptPbctDate: string;
  tin: string;
  customerTin?: string | null;
  taxes: TaxSummary;
  totalTax: number;
  lineTaxTypes: TaxType[];
  itemCount: number;
  /** CIS invoice number of the receipt a refund or copy refers to. */
  orgInvcNo?: number | null;
  /** VSDC receipt number of the original sale (REF. NORMAL RECEIPT#, CIS spec 14.1). */
  orgRcptNo?: number | null;
  /** Purchase code the client gave for a sale to a VAT-registered buyer. */
  purchaseCode?: string | null;
};

// ─── Refunds (CIS spec 14) ────────────────────────────────────────────────

/** Turns lines of a stored saveSales request back into sale lines. */
export function linesFromBuilt(built: BuiltSaleLine[]): FiscalSaleLine[] {
  return built.map((l) => ({
    itemCd: l.itemCd,
    itemClsCd: l.itemClsCd,
    itemTyCd: "2",
    itemNm: l.itemNm,
    orgnNatCd: l.itemCd.slice(0, 2) || "RW",
    pkgUnitCd: l.pkgUnitCd,
    qtyUnitCd: l.qtyUnitCd,
    taxTyCd: l.taxTyCd,
    bcd: l.bcd,
    dftPrc: l.prc,
    qty: l.qty,
    prc: l.prc,
  }));
}

export type RefundPick = { itemSeq: number; qty: number };

/**
 * Lines and discount of a refund. `picks` null refunds everything still
 * refundable. A line can never be refunded beyond what was sold; the original
 * discount is returned in proportion to the quantity.
 */
export function pickRefundLines(
  original: BuiltSaleLine[],
  picks: RefundPick[] | null,
  alreadyRefunded: Map<number, number> = new Map(),
): { ok: true; lines: FiscalSaleLine[]; discount: number } | { ok: false; message: string } {
  const all = linesFromBuilt(original);
  const wanted = picks ?? original.map((l) => ({ itemSeq: l.itemSeq, qty: l.qty - (alreadyRefunded.get(l.itemSeq) ?? 0) }));
  const lines: FiscalSaleLine[] = [];
  let discount = 0;
  for (const p of wanted) {
    if (!(p.qty > 0)) continue;
    const i = original.findIndex((l) => l.itemSeq === p.itemSeq);
    if (i < 0) return { ok: false, message: `Line ${p.itemSeq} is not on the original receipt.` };
    const left = round2(original[i].qty - (alreadyRefunded.get(p.itemSeq) ?? 0));
    if (p.qty > left + 1e-9) return { ok: false, message: `Only ${left} of "${original[i].itemNm}" can still be refunded.` };
    lines.push({ ...all[i], qty: p.qty });
    discount = round2(discount + (original[i].qty > 0 ? (original[i].dcAmt * p.qty) / original[i].qty : 0));
  }
  if (!lines.length) return { ok: false, message: "Nothing left to refund on this receipt." };
  return { ok: true, lines, discount };
}

/** Quantity already refunded per line, from earlier refund requests. */
export function refundedQuantities(refundRequests: { itemList?: BuiltSaleLine[] }[], original: BuiltSaleLine[]): Map<number, number> {
  const byCode = new Map<string, number>();
  for (const r of refundRequests) for (const l of r.itemList ?? []) byCode.set(l.itemCd, round2((byCode.get(l.itemCd) ?? 0) + l.qty));
  const out = new Map<number, number>();
  for (const l of original) {
    const done = Math.min(l.qty, byCode.get(l.itemCd) ?? 0);
    if (done > 0) {
      out.set(l.itemSeq, done);
      byCode.set(l.itemCd, round2((byCode.get(l.itemCd) ?? 0) - done));
    }
  }
  return out;
}

// ─── Purchases (§3.3.7) ───────────────────────────────────────────────────

/** A sale another taxpayer declared to this TIN (selectTrnsPurchaseSales `saleList`). */
export type SupplierSale = {
  spplrTin?: string | null;
  /** The buyer's purchase code the supplier put on the sale (CIS requirement 38). */
  prcOrdCd?: string | null;
  spplrNm?: string | null;
  spplrBhfId?: string | null;
  spplrInvcNo?: number | null;
  rcptTyCd?: string | null;
  pmtTyCd?: string | null;
  cfmDt?: string | null;
  salesDt?: string | null;
  totItemCnt?: number;
  totTaxblAmt?: number;
  totTaxAmt?: number;
  totAmt?: number;
  remark?: string | null;
  itemList?: Array<{
    itemSeq: number; itemCd?: string | null; itemClsCd: string; itemNm: string; bcd?: string | null;
    pkgUnitCd?: string | null; pkg?: number; qtyUnitCd: string; qty: number; prc: number; splyAmt?: number;
    dcRt?: number; dcAmt?: number; taxTyCd: string; taxblAmt?: number; taxAmt?: number; totAmt?: number;
  }>;
};

/** Accept ("02") or reject ("04") a supplier sale as this shop's purchase. */
export function buildSavePurchaseRequest(p: {
  device: FiscalDevice;
  invcNo: number;
  sale: SupplierSale;
  accept: boolean;
  /** Supplier line → this shop's own RRA item code, when the product is in stock. */
  itemCodes?: Record<number, string | null>;
  actor: Actor;
  at: Date;
}) {
  const items = p.sale.itemList ?? [];
  const lines: FiscalSaleLine[] = items.map((l) => ({
    itemCd: p.itemCodes?.[l.itemSeq] || l.itemCd || "",
    itemClsCd: l.itemClsCd,
    itemTyCd: "2",
    itemNm: l.itemNm,
    orgnNatCd: "RW",
    pkgUnitCd: l.pkgUnitCd || "NT",
    qtyUnitCd: l.qtyUnitCd,
    taxTyCd: isTaxType(l.taxTyCd) ? l.taxTyCd : "B",
    bcd: l.bcd ?? null,
    dftPrc: l.prc,
    qty: l.qty,
    prc: l.prc,
  }));
  const discount = items.reduce((s, l) => s + (Number(l.dcAmt) || 0), 0);
  const { lines: built, taxes, totals } = buildSaleLines(lines, discount);
  const now = vsdcDateTime(p.at);
  return {
    tin: p.device.tin,
    bhfId: p.device.bhfId,
    invcNo: p.invcNo,
    orgInvcNo: 0,
    spplrTin: p.sale.spplrTin ?? null,
    spplrBhfId: p.sale.spplrBhfId ?? null,
    spplrNm: p.sale.spplrNm ?? null,
    spplrInvcNo: p.sale.spplrInvcNo ?? null,
    regTyCd: "A",
    pchsTyCd: "N",
    rcptTyCd: p.sale.rcptTyCd === "R" ? "R" : "P",
    pmtTyCd: (p.sale.pmtTyCd && p.sale.pmtTyCd in PAYMENT_TYPES ? p.sale.pmtTyCd : "01") as PaymentTypeCode,
    pchsSttsCd: p.accept ? "02" : "04",
    cfmDt: now,
    pchsDt: (p.sale.salesDt && /^\d{8}$/.test(p.sale.salesDt) ? p.sale.salesDt : vsdcDate(p.at)),
    wrhsDt: p.accept ? now : "",
    cnclReqDt: "",
    cnclDt: p.accept ? "" : now,
    rfdDt: "",
    totItemCnt: built.length,
    taxblAmtA: taxes.A.taxable, taxblAmtB: taxes.B.taxable, taxblAmtC: taxes.C.taxable, taxblAmtD: taxes.D.taxable,
    taxRtA: taxes.A.rate, taxRtB: taxes.B.rate, taxRtC: taxes.C.rate, taxRtD: taxes.D.rate,
    taxAmtA: taxes.A.tax, taxAmtB: taxes.B.tax, taxAmtC: taxes.C.tax, taxAmtD: taxes.D.tax,
    totTaxblAmt: totals.taxable,
    totTaxAmt: totals.tax,
    totAmt: totals.amount,
    remark: p.sale.remark ? String(p.sale.remark).slice(0, 400) : null,
    ...actorFields(p.actor),
    itemList: built.map((l, i) => ({
      itemSeq: l.itemSeq,
      itemCd: l.itemCd || null,
      itemClsCd: l.itemClsCd,
      itemNm: l.itemNm,
      bcd: l.bcd,
      spplrItemClsCd: items[i]?.itemClsCd ?? null,
      spplrItemCd: items[i]?.itemCd ?? null,
      spplrItemNm: items[i]?.itemNm ?? null,
      pkgUnitCd: l.pkgUnitCd,
      pkg: l.pkg,
      qtyUnitCd: l.qtyUnitCd,
      qty: l.qty,
      prc: l.prc,
      splyAmt: l.splyAmt,
      dcRt: l.dcRt,
      dcAmt: l.dcAmt,
      taxblAmt: l.taxblAmt,
      taxTyCd: l.taxTyCd,
      taxAmt: l.taxAmt,
      totAmt: l.totAmt,
      itemExprDt: null,
    })),
  };
}

// ─── Imports (§3.3.6) ─────────────────────────────────────────────────────

/** An imported item declared at customs for this TIN (selectImportItems `itemList`). */
export type ImportItem = {
  taskCd: string;
  dclDe: string;
  itemSeq: number;
  dclNo?: string | null;
  hsCd: string;
  itemNm: string;
  imptItemsttsCd?: string | null;
  orgnNatCd?: string | null;
  exptNatCd?: string | null;
  pkg?: number;
  pkgUnitCd?: string | null;
  qty: number;
  qtyUnitCd?: string | null;
  totWt?: number;
  netWt?: number;
  spplrNm?: string | null;
  agntNm?: string | null;
  invcFcurAmt?: number;
  invcFcurCd?: string | null;
  invcFcurExcrt?: number;
};

export const IMPORT_STATUS = { unsent: "1", waiting: "2", approved: "3", cancelled: "4" } as const;

/** Approve ("3") or cancel ("4") an imported item, linking it to this shop's item code. */
export function buildUpdateImportItemRequest(p: { device: FiscalDevice; item: ImportItem; itemClsCd: string; itemCd: string; approve: boolean; remark?: string | null; actor: Actor }) {
  const a = actorFields(p.actor);
  return {
    tin: p.device.tin,
    bhfId: p.device.bhfId,
    taskCd: p.item.taskCd,
    dclDe: p.item.dclDe,
    itemSeq: p.item.itemSeq,
    hsCd: p.item.hsCd,
    itemClsCd: p.itemClsCd,
    itemCd: p.itemCd,
    imptItemSttsCd: p.approve ? IMPORT_STATUS.approved : IMPORT_STATUS.cancelled,
    remark: p.remark ? p.remark.slice(0, 400) : null,
    modrNm: a.modrNm,
    modrId: a.modrId,
  };
}
