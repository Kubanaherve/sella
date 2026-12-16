// RRA VSDC bridge for SELLA (CIS for VSDC).
//
// Actions (POST JSON { action, ... }):
//   status           — the shop's fiscal device, without secrets (owner or cashier).
//   fiscalize        — sign one sale (NS) with the VSDC and store the fiscal receipt.
//   copy             — reprint a signed NS or NR as a COPY (CS / CR).
//   refund           — owner: return goods of a signed sale and issue the refund receipt (NR).
//   training         — training receipt (TS) from a basket; no sale, no stock.
//   training_refund  — training refund (TR) of a training receipt.
//   proforma         — proforma / advance receipt (PS) from a basket; no sale, no stock.
//   z_report         — owner: close the day with a numbered, final Z report.
//   codes            — sync the RRA code tables (Codes API).
//   customer         — look up a taxpayer by TIN (Customer API).
//   notices          — RRA notices for this branch (Notice API).
//   rra_items        — items RRA holds for this branch (Select Item API).
//   item_classes     — RRA item classification list.
//   imports / import_decide       — owner: imported items from customs, approve or cancel.
//   purchases / purchase_decide   — owner: supplier sales to this TIN, accept or reject.
//   initialize       — supplier only: run device initialisation and activate it.
//
// The communication key (cmcKey) never leaves this function. SELLA never makes
// up SDC data: a receipt is "signed" only with a complete VSDC response.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { corsHeaders, json } from "../_shared/cors.ts";
import { adminClient } from "../_shared/supabaseAdmin.ts";
import {
  buildFiscalQr,
  buildItemCode,
  buildSaleLines,
  buildSaveItemRequest,
  buildSavePurchaseRequest,
  buildSaveSalesRequest,
  buildSaveStockItemsRequest,
  buildSaveStockMasterRequest,
  buildUpdateImportItemRequest,
  interpretResult,
  isItemClassCode,
  isRefundLabel,
  isTaxType,
  isTin,
  linesFromBuilt,
  pickRefundLines,
  qtyUnitForSellaUnit,
  readInitInfo,
  readSaveSalesData,
  refundedQuantities,
  REFUND_REASONS,
  STOCK_IO,
  VSDC_PATHS,
  type Actor,
  type BuiltSaleLine,
  type FiscalDevice,
  type FiscalReceiptInfo,
  type FiscalSaleLine,
  type ImportItem,
  type PaymentTypeCode,
  type ProductType,
  type ReceiptLabel,
  type RefundPick,
  type SupplierSale,
  type VsdcEnvelope,
  vsdcDateTime,
} from "../_shared/rraFiscal.ts";
import { buildDailyReport, type JournalReceipt } from "../_shared/rraReports.ts";

type Sb = ReturnType<typeof adminClient>;
/** The signed-in person: RRA actor fields plus their account id. */
type Who = Actor & { uid: string };

const TIMEOUT_MS = Number(Deno.env.get("RRA_VSDC_TIMEOUT_MS") ?? "15000");
/** Keep in step with CIS_VERSION in src/lib/receiptThermal.ts and package.json. */
const CIS_VERSION = "SELLA 1.2.0";
const ALL_SINCE = "20180101000000";

type DeviceRow = {
  user_id: string;
  environment: string;
  status: string;
  tin: string;
  bhf_id: string;
  dvc_srl_no: string;
  vsdc_base_url: string;
  sdc_id: string | null;
  mrc_no: string | null;
  dvc_id: string | null;
  trade_name: string | null;
  address: string | null;
  top_msg: string | null;
  btm_msg: string | null;
  default_item_class_code: string | null;
  last_request_dates: Record<string, string> | null;
  pending_imports: ImportItem[] | null;
  pending_purchases: SupplierSale[] | null;
  codes_synced_at: string | null;
  initialized_at: string | null;
};

type ReceiptRow = Record<string, unknown> & {
  id: string;
  receipt_label: ReceiptLabel;
  invc_no: number;
  status: string;
  debt_id: string | null;
  request: Record<string, unknown> & { itemList?: BuiltSaleLine[]; pmtTyCd?: string; custNm?: string | null; custTin?: string | null; prcOrdCd?: string | null; receipt?: { custMblNo?: string | null } };
  summary: Record<string, unknown> | null;
  attempts: number;
  stock_reported_at: string | null;
};

function toDevice(r: DeviceRow): FiscalDevice {
  return {
    tin: r.tin,
    bhfId: r.bhf_id,
    dvcSrlNo: r.dvc_srl_no,
    sdcId: r.sdc_id,
    mrcNo: r.mrc_no,
    tradeName: r.trade_name,
    address: r.address,
    topMsg: r.top_msg,
    btmMsg: r.btm_msg,
    defaultItemClassCode: r.default_item_class_code,
  };
}

async function vsdc<T>(row: DeviceRow, cmcKey: string | null, path: string, body: unknown) {
  const url = `${row.vsdc_base_url.replace(/\/$/, "")}${path}`;
  const headers: Record<string, string> = { "Content-Type": "application/json", tin: row.tin, bhfId: row.bhf_id };
  if (cmcKey) headers.cmcKey = cmcKey;
  let lastError = "";
  for (let attempt = 1; attempt <= 2; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(url, { method: "POST", headers, body: JSON.stringify(body), signal: ctrl.signal });
      const env = (await res.json().catch(() => null)) as VsdcEnvelope<T> | null;
      if (!env) return { ok: false as const, code: "894", message: `VSDC returned HTTP ${res.status} without JSON` };
      const r = interpretResult(env);
      return r.ok ? { ok: true as const, code: r.code, message: r.message, data: (env.data ?? null) as T | null } : { ok: false as const, code: r.code, message: r.message };
    } catch (e) {
      lastError = e instanceof Error ? e.message : String(e);
    } finally {
      clearTimeout(timer);
    }
  }
  return { ok: false as const, code: "894", message: `VSDC not reachable: ${lastError}` };
}

async function loadDevice(sb: Sb, ownerId: string) {
  const { data, error } = await sb.from("fiscal_devices").select("*").eq("user_id", ownerId).maybeSingle();
  if (error) throw error;
  return data as DeviceRow | null;
}

async function loadCmcKey(sb: Sb, ownerId: string) {
  const { data, error } = await sb.from("fiscal_device_secrets").select("cmc_key").eq("user_id", ownerId).maybeSingle();
  if (error) throw error;
  return (data?.cmc_key as string | undefined) ?? null;
}

/** The shop's active device and key, or the error response to send. */
async function activeDevice(sb: Sb, ownerId: string): Promise<{ row: DeviceRow; cmcKey: string } | Response> {
  const row = await loadDevice(sb, ownerId);
  if (!row || row.status !== "active") return json({ error: "RRA EBM device is not active for this shop yet.", code: "DEVICE_NOT_ACTIVE" }, 409);
  const cmcKey = await loadCmcKey(sb, ownerId);
  if (!cmcKey) return json({ error: "RRA EBM device has no communication key. Run initialisation again.", code: "NO_CMC_KEY" }, 409);
  return { row, cmcKey };
}

async function counter(sb: Sb, ownerId: string, name: "INVOICE" | "ITEM" | "STOCK_IO" | "PURCHASE" | "Z_REPORT") {
  const { data, error } = await sb.rpc("next_fiscal_counter", { p_user_id: ownerId, p_counter: name });
  if (error) throw error;
  return Number(data);
}

function publicStatus(row: DeviceRow | null) {
  if (!row) return { configured: false, active: false };
  return {
    configured: true,
    active: row.status === "active",
    status: row.status,
    environment: row.environment,
    tin: row.tin,
    bhfId: row.bhf_id,
    sdcId: row.sdc_id,
    mrcNo: row.mrc_no,
    tradeName: row.trade_name,
    address: row.address,
    defaultItemClassCode: row.default_item_class_code,
    codesSyncedAt: row.codes_synced_at,
    initializedAt: row.initialized_at,
  };
}

type InvRow = {
  id: string;
  item_name: string;
  selling_price: number;
  quantity: number;
  barcode: string | null;
  unit: string | null;
  rra_tax_type: string;
  rra_product_type: string;
  rra_item_class_code: string | null;
  rra_pkg_unit: string;
  rra_qty_unit: string | null;
  rra_origin_country: string;
  rra_item_code: string | null;
  rra_registered_at: string | null;
};

/** Registers every product that RRA does not know yet (VSDC §3.3.4). */
async function ensureItemsRegistered(sb: Sb, ownerId: string, row: DeviceRow, cmcKey: string, items: InvRow[], actor: Actor) {
  const device = toDevice(row);
  for (const it of items) {
    if (it.rra_item_code && it.rra_registered_at) continue;
    const cls = it.rra_item_class_code || row.default_item_class_code;
    if (!isItemClassCode(cls)) {
      return { ok: false as const, code: "ITEM_CLASS", message: `Choose the RRA item class for "${it.item_name}" in Stock first.` };
    }
    const productType = (["1", "2", "3"].includes(it.rra_product_type) ? it.rra_product_type : "2") as ProductType;
    const qtyUnit = it.rra_qty_unit || qtyUnitForSellaUnit(it.unit);
    const code = it.rra_item_code || buildItemCode({ origin: it.rra_origin_country, productType, pkgUnit: it.rra_pkg_unit, qtyUnit, seq: await counter(sb, ownerId, "ITEM") });
    const req = buildSaveItemRequest(device, {
      itemCd: code,
      itemClsCd: cls!,
      itemTyCd: productType,
      itemNm: it.item_name,
      orgnNatCd: it.rra_origin_country || "RW",
      pkgUnitCd: it.rra_pkg_unit,
      qtyUnitCd: qtyUnit,
      taxTyCd: isTaxType(it.rra_tax_type) ? it.rra_tax_type : "B",
      bcd: it.barcode,
      dftPrc: Number(it.selling_price) || 0,
    }, actor);
    const res = await vsdc(row, cmcKey, VSDC_PATHS.saveItems, req);
    if (!res.ok) return { ok: false as const, code: res.code, message: `RRA did not accept item "${it.item_name}": ${res.message}` };
    const { error } = await sb.from("inventory_items")
      .update({ rra_item_code: code, rra_registered_at: new Date().toISOString(), rra_qty_unit: qtyUnit, rra_item_class_code: cls })
      .eq("id", it.id).eq("user_id", ownerId);
    if (error) throw error;
    it.rra_item_code = code;
    it.rra_registered_at = new Date().toISOString();
    it.rra_qty_unit = qtyUnit;
    it.rra_item_class_code = cls;
  }
  return { ok: true as const };
}

function saleLineFor(it: InvRow, qty: number, prc: number, name?: string): FiscalSaleLine {
  return {
    itemCd: it.rra_item_code!,
    itemClsCd: it.rra_item_class_code!,
    itemTyCd: it.rra_product_type as ProductType,
    itemNm: name ?? it.item_name,
    orgnNatCd: it.rra_origin_country,
    pkgUnitCd: it.rra_pkg_unit,
    qtyUnitCd: it.rra_qty_unit || "U",
    taxTyCd: isTaxType(it.rra_tax_type) ? it.rra_tax_type : "B",
    bcd: it.barcode,
    dftPrc: Number(it.selling_price) || 0,
    qty,
    prc,
  };
}

/** Stock movement for receipt lines, then the stock master of each product (VSDC §3.1 sequence). */
async function reportStockLines(sb: Sb, ownerId: string, row: DeviceRow, cmcKey: string, lines: BuiltSaleLine[], sarTyCd: string, actor: Actor) {
  const device = toDevice(row);
  const codes = lines.map((l) => l.itemCd).filter(Boolean);
  if (!codes.length) return true;
  const { data: inv } = await sb.from("inventory_items").select("rra_item_code, quantity, rra_product_type").eq("user_id", ownerId).in("rra_item_code", codes);
  const services = new Set((inv ?? []).filter((r) => r.rra_product_type === "3").map((r) => r.rra_item_code));
  const stockLines = lines.filter((l) => !services.has(l.itemCd));
  if (!stockLines.length) return true;
  const io = buildSaveStockItemsRequest({ device, sarNo: await counter(sb, ownerId, "STOCK_IO"), sarTyCd, lines: stockLines, actor, at: new Date() });
  const r = await vsdc(row, cmcKey, VSDC_PATHS.saveStockItems, io);
  if (!r.ok) return false;
  for (const it of inv ?? []) {
    if (services.has(it.rra_item_code)) continue;
    const m = await vsdc(row, cmcKey, VSDC_PATHS.saveStockMaster, buildSaveStockMasterRequest(device, it.rra_item_code as string, Number(it.quantity) || 0, actor));
    if (!m.ok) return false;
  }
  return true;
}

async function reportStock(sb: Sb, ownerId: string, row: DeviceRow, cmcKey: string, receipt: ReceiptRow, sarTyCd: string, actor: Actor) {
  const ok = await reportStockLines(sb, ownerId, row, cmcKey, receipt.request.itemList ?? [], sarTyCd, actor);
  if (ok) await sb.from("fiscal_receipts").update({ stock_reported_at: new Date().toISOString() }).eq("id", receipt.id);
  return ok;
}

function receiptInfo(r: Record<string, unknown>): FiscalReceiptInfo {
  const summary = (r.summary ?? {}) as Record<string, unknown>;
  const request = (r.request ?? {}) as Record<string, unknown>;
  return {
    label: r.receipt_label as FiscalReceiptInfo["label"],
    invcNo: Number(r.invc_no),
    sdcId: String(r.sdc_id ?? ""),
    mrcNo: String(r.mrc_no ?? ""),
    rcptNo: Number(r.rcpt_no),
    totRcptNo: Number(r.tot_rcpt_no),
    intrlData: String(r.intrl_data ?? ""),
    rcptSign: String(r.rcpt_sign ?? ""),
    vsdcRcptPbctDate: String(r.vsdc_rcpt_pbct_date ?? ""),
    tin: String(summary.tin ?? ""),
    customerTin: (r.customer_tin as string | null) ?? null,
    taxes: summary.taxes as FiscalReceiptInfo["taxes"],
    totalTax: Number(summary.totalTax ?? 0),
    lineTaxTypes: (summary.lineTaxTypes ?? []) as FiscalReceiptInfo["lineTaxTypes"],
    itemCount: Number(summary.itemCount ?? 0),
    orgInvcNo: Number(r.org_invc_no) > 0 ? Number(r.org_invc_no) : null,
    orgRcptNo: summary.orgRcptNo != null ? Number(summary.orgRcptNo) : null,
    purchaseCode: (request.prcOrdCd as string | null) ?? null,
  };
}

function summaryFor(row: DeviceRow, lines: FiscalSaleLine[], discount: number, extra: Record<string, unknown> = {}) {
  const built = buildSaleLines(lines, discount);
  return {
    tin: row.tin,
    taxes: built.taxes,
    totalTax: built.totals.tax,
    lineTaxTypes: lines.map((l) => l.taxTyCd),
    itemCount: lines.length,
    ...extra,
  };
}

/**
 * Sends a stored receipt request to the VSDC and records the answer.
 * The receipt row must already exist (status pending). Returns the response to send.
 */
async function sendReceipt(sb: Sb, row: DeviceRow, cmcKey: string, receipt: ReceiptRow) {
  const res = await vsdc(row, cmcKey, VSDC_PATHS.saveSales, receipt.request);
  const signed = res.ok ? readSaveSalesData(res.data, receipt.receipt_label) : null;
  const attempts = Number(receipt.attempts ?? 0) + 1;
  if (!signed) {
    const code = res.ok ? "INCOMPLETE" : res.code;
    const message = res.ok ? "VSDC answered without complete SDC data." : res.message;
    await sb.from("fiscal_receipts").update({ attempts, last_result_cd: code, last_result_msg: message }).eq("id", receipt.id);
    return { ok: false as const, response: json({ error: `RRA EBM did not sign this receipt: ${message}`, code, retry: true, receipt_id: receipt.id }, 502) };
  }
  const { data: saved, error } = await sb.from("fiscal_receipts").update({
    status: "signed",
    attempts,
    last_result_cd: "000",
    last_result_msg: res.message,
    rcpt_no: signed.rcptNo,
    tot_rcpt_no: signed.totRcptNo,
    intrl_data: signed.intrlData || null,
    rcpt_sign: signed.rcptSign || null,
    sdc_id: signed.sdcId,
    mrc_no: signed.mrcNo,
    vsdc_rcpt_pbct_date: signed.vsdcRcptPbctDate,
    signed_at: new Date().toISOString(),
  }).eq("id", receipt.id).select("*").single();
  if (error) throw error;
  return { ok: true as const, saved: saved as ReceiptRow };
}

function signedResponse(saved: ReceiptRow, extra: Record<string, unknown> = {}) {
  const info = receiptInfo(saved);
  return json({ ok: true, receipt_id: saved.id, fiscal: info, qr: buildFiscalQr(info), ...extra });
}

async function insertReceipt(sb: Sb, values: Record<string, unknown>) {
  const { data, error } = await sb.from("fiscal_receipts").insert({ status: "pending", ...values }).select("*").single();
  if (error) throw error;
  return data as ReceiptRow;
}

// ─── Normal sale (NS) ─────────────────────────────────────────────────────

async function fiscalize(sb: Sb, ownerId: string, actor: Who, body: Record<string, unknown>) {
  const debtId = String(body.debt_id ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(debtId)) return json({ error: "debt_id is required" }, 400);
  const dev = await activeDevice(sb, ownerId);
  if (dev instanceof Response) return dev;
  const { row, cmcKey } = dev;

  // Already signed: return it (and finish its stock report if that failed earlier).
  const { data: existingRaw } = await sb.from("fiscal_receipts").select("*").eq("user_id", ownerId).eq("debt_id", debtId).eq("receipt_label", "NS").maybeSingle();
  const existing = existingRaw as ReceiptRow | null;
  if (existing?.status === "signed") {
    if (!existing.stock_reported_at) await reportStock(sb, ownerId, row, cmcKey, existing, STOCK_IO.sale, actor).catch(() => false);
    return signedResponse(existing);
  }

  const { data: debt, error: debtErr } = await sb.from("debts").select("id, user_id, client_id, discount_amount, total_amount").eq("id", debtId).eq("user_id", ownerId).maybeSingle();
  if (debtErr) throw debtErr;
  if (!debt) return json({ error: "Sale not found" }, 404);
  const [{ data: lines }, { data: pays }, { data: client }] = await Promise.all([
    sb.from("debt_items").select("inventory_item_id, item_name, quantity, unit_price").eq("debt_id", debtId).eq("user_id", ownerId),
    sb.from("payments").select("amount, payment_method").eq("debt_id", debtId).eq("user_id", ownerId),
    sb.from("clients").select("name, phone").eq("id", debt.client_id).maybeSingle(),
  ]);
  if (!lines?.length) return json({ error: "Sale has no items" }, 422);
  if (lines.some((l) => !l.inventory_item_id)) {
    return json({ error: "Every line on a fiscal receipt must be a product from Stock.", code: "UNLISTED_ITEM" }, 422);
  }
  const ids = [...new Set(lines.map((l) => l.inventory_item_id as string))];
  const { data: invRows, error: invErr } = await sb.from("inventory_items").select("*").eq("user_id", ownerId).in("id", ids);
  if (invErr) throw invErr;
  const inv = new Map((invRows as InvRow[]).map((r) => [r.id, r]));

  const reg = await ensureItemsRegistered(sb, ownerId, row, cmcKey, [...inv.values()], actor);
  if (!reg.ok) return json({ error: reg.message, code: reg.code }, 422);

  const saleLines = lines.map((l) => saleLineFor(inv.get(l.inventory_item_id as string)!, Number(l.quantity), Number(l.unit_price), l.item_name));
  const customerTin = isTin(body.customer_tin) ? String(body.customer_tin) : null;
  const purchaseCode = customerTin && typeof body.purchase_code === "string" && body.purchase_code.trim() ? body.purchase_code.trim().slice(0, 20) : null;
  const walkIn = !client?.name || /walk.?in|umukiriya wanyuze/i.test(client.name);
  const invcNo = existing?.invc_no ? Number(existing.invc_no) : await counter(sb, ownerId, "INVOICE");
  const discount = Number(debt.discount_amount) || 0;
  const request = buildSaveSalesRequest({
    device: toDevice(row),
    label: "NS",
    invcNo,
    lines: saleLines,
    discount,
    payments: (pays ?? []).map((p) => ({ method: p.payment_method, amount: Number(p.amount) })),
    customer: {
      tin: customerTin,
      name: walkIn ? null : client?.name,
      mobile: typeof body.customer_mobile === "string" ? body.customer_mobile : client?.phone ?? null,
      purchaseCode,
    },
    actor,
    at: new Date(),
  });
  const summary = summaryFor(row, saleLines, discount);

  let receipt: ReceiptRow;
  if (!existing) {
    receipt = await insertReceipt(sb, { user_id: ownerId, debt_id: debtId, receipt_label: "NS", invc_no: invcNo, request, summary, customer_tin: customerTin, created_by: actor.uid });
  } else {
    await sb.from("fiscal_receipts").update({ request, summary, customer_tin: customerTin }).eq("id", existing.id);
    receipt = { ...existing, request, summary } as ReceiptRow;
  }

  const sent = await sendReceipt(sb, row, cmcKey, receipt);
  if (!sent.ok) return sent.response;
  await reportStock(sb, ownerId, row, cmcKey, sent.saved, STOCK_IO.sale, actor).catch((e) => console.error("stock report", e));
  return signedResponse(sent.saved);
}

// ─── Copy (CS / CR) ───────────────────────────────────────────────────────

async function loadReceipt(sb: Sb, ownerId: string, id: unknown) {
  if (!/^[0-9a-f-]{36}$/i.test(String(id ?? ""))) return null;
  const { data, error } = await sb.from("fiscal_receipts").select("*").eq("user_id", ownerId).eq("id", String(id)).maybeSingle();
  if (error) throw error;
  return data as ReceiptRow | null;
}

async function copyReceipt(sb: Sb, ownerId: string, actor: Who, body: Record<string, unknown>) {
  const dev = await activeDevice(sb, ownerId);
  if (dev instanceof Response) return dev;
  const { row, cmcKey } = dev;
  const original = await loadReceipt(sb, ownerId, body.receipt_id);
  if (!original || original.status !== "signed") return json({ error: "Only a signed receipt can be copied." }, 404);
  if (original.receipt_label !== "NS" && original.receipt_label !== "NR") return json({ error: "Only normal sale and refund receipts have copies." }, 422);
  const label: ReceiptLabel = original.receipt_label === "NS" ? "CS" : "CR";

  // A copy whose signing failed earlier is sent again rather than duplicated.
  const { data: pendingRaw } = await sb.from("fiscal_receipts").select("*").eq("user_id", ownerId).eq("org_receipt_id", original.id).eq("receipt_label", label).eq("status", "pending").limit(1).maybeSingle();
  let receipt = pendingRaw as ReceiptRow | null;
  if (!receipt) {
    const lines = (original.request.itemList ?? []) as BuiltSaleLine[];
    const discount = lines.reduce((s, l) => s + (Number(l.dcAmt) || 0), 0);
    const saleLines = linesFromBuilt(lines);
    const invcNo = await counter(sb, ownerId, "INVOICE");
    const request = buildSaveSalesRequest({
      device: toDevice(row),
      label,
      invcNo,
      orgInvcNo: Number(original.invc_no),
      lines: saleLines,
      discount,
      payments: [],
      paymentType: (original.request.pmtTyCd as PaymentTypeCode) ?? "01",
      customer: { tin: original.request.custTin ?? null, name: original.request.custNm ?? null, mobile: original.request.receipt?.custMblNo ?? null, purchaseCode: original.request.prcOrdCd ?? null },
      refundReasonCode: (original.request.rfdRsnCd as string | null) ?? null,
      actor,
      at: new Date(),
    });
    const origSummary = (original.summary ?? {}) as Record<string, unknown>;
    receipt = await insertReceipt(sb, {
      user_id: ownerId,
      debt_id: original.debt_id,
      receipt_label: label,
      invc_no: invcNo,
      org_invc_no: Number(original.invc_no),
      org_receipt_id: original.id,
      request,
      summary: { ...summaryFor(row, saleLines, discount), orgRcptNo: label === "CR" ? origSummary.orgRcptNo ?? null : original.rcpt_no },
      customer_tin: original.request.custTin ?? null,
      refund_log: original.refund_log ?? null,
      created_by: actor.uid,
    });
  }
  const sent = await sendReceipt(sb, row, cmcKey, receipt);
  if (!sent.ok) return sent.response;
  return signedResponse(sent.saved);
}

// ─── Refund (NR) ──────────────────────────────────────────────────────────

const PAY_METHOD_FOR_TYPE: Record<string, string> = { "01": "cash", "06": "momo", "05": "bank", "04": "bank", "07": "cash", "02": "cash", "03": "cash" };

async function refund(sb: Sb, userSb: Sb, ownerId: string, actor: Who, body: Record<string, unknown>) {
  const debtId = String(body.debt_id ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(debtId)) return json({ error: "debt_id is required" }, 400);
  const dev = await activeDevice(sb, ownerId);
  if (dev instanceof Response) return dev;
  const { row, cmcKey } = dev;

  const { data: origRaw } = await sb.from("fiscal_receipts").select("*").eq("user_id", ownerId).eq("debt_id", debtId).eq("receipt_label", "NS").maybeSingle();
  const original = origRaw as ReceiptRow | null;
  if (!original || original.status !== "signed") return json({ error: "Only a sale with a signed RRA receipt can be refunded here.", code: "NOT_SIGNED" }, 422);

  // A refund recorded earlier whose receipt RRA did not sign yet: send it again.
  const { data: pendingRaw } = await sb.from("fiscal_receipts").select("*").eq("user_id", ownerId).eq("debt_id", debtId).eq("receipt_label", "NR").eq("status", "pending").limit(1).maybeSingle();
  if (pendingRaw) {
    const sent = await sendReceipt(sb, row, cmcKey, pendingRaw as ReceiptRow);
    if (!sent.ok) return sent.response;
    return signedResponse(sent.saved, { resent: true });
  }

  const reasonCode = String(body.reason_code ?? "");
  if (!REFUND_REASONS[reasonCode]) return json({ error: "Choose a refund reason." }, 400);
  const description = String(body.description ?? "").trim().slice(0, 300);
  const recipient = String(body.recipient ?? "").trim().slice(0, 100);
  if (!description || !recipient) return json({ error: "The refund log needs a description and the name of the person refunded." }, 400);

  const { data: earlier } = await sb.from("fiscal_receipts").select("request").eq("user_id", ownerId).eq("debt_id", debtId).eq("receipt_label", "NR").eq("status", "signed");
  const origLines = (original.request.itemList ?? []) as BuiltSaleLine[];
  const done = refundedQuantities((earlier ?? []).map((e) => e.request as { itemList?: BuiltSaleLine[] }), origLines);
  const picks = Array.isArray(body.lines)
    ? (body.lines as RefundPick[]).map((p) => ({ itemSeq: Number(p.itemSeq), qty: Number(p.qty) }))
    : null;
  const pick = pickRefundLines(origLines, picks, done);
  if (!pick.ok) return json({ error: pick.message, code: "REFUND_LINES" }, 422);

  const built = buildSaleLines(pick.lines, pick.discount);
  const pmtTyCd = (original.request.pmtTyCd as PaymentTypeCode) ?? "01";
  const amount = Math.round(built.totals.amount);

  // Record the return in the books first (owner only; checks and restocking live in the database).
  const { data: ret, error: retErr } = await userSb.rpc("process_sale_return", {
    p_payload: {
      debt_id: debtId,
      amount,
      payment_method: PAY_METHOD_FOR_TYPE[pmtTyCd] ?? "cash",
      reason: `${REFUND_REASONS[reasonCode]}: ${description}`.slice(0, 300),
      restock: body.restock !== false,
    },
  });
  if (retErr) return json({ error: retErr.message, code: "RETURN_REJECTED" }, 422);
  const returned = ret as { id: string; restock: boolean };

  const invcNo = await counter(sb, ownerId, "INVOICE");
  const request = buildSaveSalesRequest({
    device: toDevice(row),
    label: "NR",
    invcNo,
    orgInvcNo: Number(original.invc_no),
    lines: pick.lines,
    discount: pick.discount,
    payments: [],
    paymentType: pmtTyCd,
    customer: { tin: original.request.custTin ?? null, name: original.request.custNm ?? null, mobile: original.request.receipt?.custMblNo ?? null },
    refundReasonCode: reasonCode,
    actor,
    at: new Date(),
    remark: description,
  });
  const receipt = await insertReceipt(sb, {
    user_id: ownerId,
    debt_id: debtId,
    receipt_label: "NR",
    invc_no: invcNo,
    org_invc_no: Number(original.invc_no),
    org_receipt_id: original.id,
    refund_id: returned.id,
    refund_log: { reasonCode, reason: REFUND_REASONS[reasonCode], description, recipient, recordedBy: actor.name, at: new Date().toISOString(), amount },
    request,
    summary: { ...summaryFor(row, pick.lines, pick.discount), orgRcptNo: original.rcpt_no },
    customer_tin: original.request.custTin ?? null,
    created_by: actor.uid,
  });

  const sent = await sendReceipt(sb, row, cmcKey, receipt);
  if (!sent.ok) return sent.response;
  if (returned.restock) await reportStock(sb, ownerId, row, cmcKey, sent.saved, STOCK_IO.returnIn, actor).catch((e) => console.error("stock report", e));
  return signedResponse(sent.saved, { refund_id: returned.id, restocked: returned.restock });
}

// ─── Training (TS / TR) and proforma (PS) ─────────────────────────────────

type BasketLine = { inventory_item_id: string; qty: number; price?: number };

async function basketLines(sb: Sb, ownerId: string, row: DeviceRow, cmcKey: string, raw: unknown, actor: Actor) {
  const basket = (Array.isArray(raw) ? raw : []) as BasketLine[];
  const clean = basket.filter((b) => /^[0-9a-f-]{36}$/i.test(String(b.inventory_item_id)) && Number(b.qty) > 0);
  if (!clean.length) return { ok: false as const, response: json({ error: "Add at least one product." }, 400) };
  const ids = [...new Set(clean.map((b) => b.inventory_item_id))];
  const { data: invRows, error } = await sb.from("inventory_items").select("*").eq("user_id", ownerId).in("id", ids);
  if (error) throw error;
  const inv = new Map((invRows as InvRow[]).map((r) => [r.id, r]));
  if (inv.size !== ids.length) return { ok: false as const, response: json({ error: "A product was not found in Stock." }, 404) };
  const reg = await ensureItemsRegistered(sb, ownerId, row, cmcKey, [...inv.values()], actor);
  if (!reg.ok) return { ok: false as const, response: json({ error: reg.message, code: reg.code }, 422) };
  const lines = clean.map((b) => {
    const it = inv.get(b.inventory_item_id)!;
    const price = Number(b.price) > 0 ? Number(b.price) : Number(it.selling_price) || 0;
    return saleLineFor(it, Number(b.qty), price);
  });
  if (lines.some((l) => !(l.prc > 0))) return { ok: false as const, response: json({ error: "Every product needs a price above zero." }, 422) };
  return { ok: true as const, lines };
}

async function basketReceipt(sb: Sb, ownerId: string, actor: Who, body: Record<string, unknown>, label: "TS" | "PS") {
  const dev = await activeDevice(sb, ownerId);
  if (dev instanceof Response) return dev;
  const { row, cmcKey } = dev;
  const b = await basketLines(sb, ownerId, row, cmcKey, body.lines, actor);
  if (!b.ok) return b.response;
  const customerTin = isTin(body.customer_tin) ? String(body.customer_tin) : null;
  const discount = Math.max(0, Number(body.discount) || 0);
  const invcNo = await counter(sb, ownerId, "INVOICE");
  const request = buildSaveSalesRequest({
    device: toDevice(row),
    label,
    invcNo,
    lines: b.lines,
    discount,
    payments: [],
    paymentType: "01",
    customer: { tin: customerTin, name: typeof body.customer_name === "string" ? body.customer_name : null, mobile: typeof body.customer_mobile === "string" ? body.customer_mobile : null },
    actor,
    at: new Date(),
  });
  const receipt = await insertReceipt(sb, {
    user_id: ownerId, receipt_label: label, invc_no: invcNo, request,
    summary: summaryFor(row, b.lines, discount), customer_tin: customerTin, created_by: actor.uid,
  });
  const sent = await sendReceipt(sb, row, cmcKey, receipt);
  if (!sent.ok) return sent.response;
  return signedResponse(sent.saved);
}

async function trainingRefund(sb: Sb, ownerId: string, actor: Who, body: Record<string, unknown>) {
  const dev = await activeDevice(sb, ownerId);
  if (dev instanceof Response) return dev;
  const { row, cmcKey } = dev;
  const original = await loadReceipt(sb, ownerId, body.receipt_id);
  if (!original || original.status !== "signed" || original.receipt_label !== "TS") return json({ error: "Choose a signed training receipt." }, 404);
  const { data: already } = await sb.from("fiscal_receipts").select("id").eq("user_id", ownerId).eq("org_receipt_id", original.id).eq("receipt_label", "TR").limit(1);
  if (already?.length) return json({ error: "This training receipt was already refunded." }, 409);
  const lines = (original.request.itemList ?? []) as BuiltSaleLine[];
  const pick = pickRefundLines(lines, null);
  if (!pick.ok) return json({ error: pick.message }, 422);
  const invcNo = await counter(sb, ownerId, "INVOICE");
  const request = buildSaveSalesRequest({
    device: toDevice(row), label: "TR", invcNo, orgInvcNo: Number(original.invc_no), lines: pick.lines, discount: pick.discount,
    payments: [], paymentType: "01", refundReasonCode: "06", actor, at: new Date(),
    customer: { tin: original.request.custTin ?? null, name: original.request.custNm ?? null },
  });
  const receipt = await insertReceipt(sb, {
    user_id: ownerId, receipt_label: "TR", invc_no: invcNo, org_invc_no: Number(original.invc_no), org_receipt_id: original.id,
    request, summary: { ...summaryFor(row, pick.lines, pick.discount), orgRcptNo: original.rcpt_no }, created_by: actor.uid,
  });
  const sent = await sendReceipt(sb, row, cmcKey, receipt);
  if (!sent.ok) return sent.response;
  return signedResponse(sent.saved);
}

// ─── Z report ─────────────────────────────────────────────────────────────

async function zReport(sb: Sb, ownerId: string, actor: Who) {
  const row = await loadDevice(sb, ownerId);
  if (!row || row.status !== "active") return json({ error: "RRA EBM device is not active yet.", code: "DEVICE_NOT_ACTIVE" }, 409);
  const { data: last } = await sb.from("fiscal_z_reports").select("z_no, period_end").eq("user_id", ownerId).order("z_no", { ascending: false }).limit(1).maybeSingle();
  const since = (last?.period_end as string | undefined) ?? null;
  // Receipts signed after the last Z; a retry can sign a receipt days after it was created.
  let q = sb.from("fiscal_receipts").select("receipt_label, invc_no, status, created_at, signed_at, request").eq("user_id", ownerId);
  if (since) q = q.gte("created_at", new Date(new Date(since).getTime() - 30 * 86_400_000).toISOString());
  const { data: receipts, error } = await q;
  if (error) throw error;
  const zNo = await counter(sb, ownerId, "Z_REPORT");
  const report = buildDailyReport({
    kind: "Z", zNo, receipts: (receipts ?? []) as JournalReceipt[], since, now: new Date(),
    device: { tradeName: row.trade_name, tin: row.tin, mrcNo: row.mrc_no }, cisVersion: CIS_VERSION,
  });
  const { data: saved, error: insErr } = await sb.from("fiscal_z_reports").insert({
    user_id: ownerId, z_no: zNo, period_start: since, period_end: report.periodEnd, report, created_by: actor.uid,
  }).select("*").single();
  if (insErr) throw insErr;
  return json({ ok: true, report: saved.report, id: saved.id });
}

// ─── Lookups: codes, customer, notices, items, item classes ───────────────

async function lastReqDt(row: DeviceRow, key: string, body: Record<string, unknown>) {
  if (/^\d{14}$/.test(String(body.last_req_dt ?? ""))) return String(body.last_req_dt);
  return row.last_request_dates?.[key] || ALL_SINCE;
}

async function lookup(sb: Sb, ownerId: string, body: Record<string, unknown>, path: string, key: string, listKey: string) {
  const dev = await activeDevice(sb, ownerId);
  if (dev instanceof Response) return dev;
  const { row, cmcKey } = dev;
  const since = body.all ? ALL_SINCE : await lastReqDt(row, key, body);
  const res = await vsdc<Record<string, unknown[]>>(row, cmcKey, path, { tin: row.tin, bhfId: row.bhf_id, lastReqDt: since });
  if (!res.ok) return json({ error: res.message, code: res.code }, 502);
  return json({ ok: true, items: res.data?.[listKey] ?? [] });
}

async function syncCodes(sb: Sb, ownerId: string) {
  const dev = await activeDevice(sb, ownerId);
  if (dev instanceof Response) return dev;
  const { row, cmcKey } = dev;
  const res = await vsdc<{ clsList?: unknown[] }>(row, cmcKey, VSDC_PATHS.codes, { tin: row.tin, bhfId: row.bhf_id, lastReqDt: ALL_SINCE });
  if (!res.ok) return json({ error: res.message, code: res.code }, 502);
  const list = res.data?.clsList ?? [];
  const now = new Date().toISOString();
  const { error } = await sb.from("fiscal_devices").update({ codes: list, codes_synced_at: now, updated_at: now }).eq("user_id", ownerId);
  if (error) throw error;
  return json({ ok: true, classes: list.length, codes: list, syncedAt: now });
}

async function customerLookup(sb: Sb, ownerId: string, body: Record<string, unknown>) {
  if (!isTin(body.tin)) return json({ error: "A TIN has 9 digits." }, 400);
  const dev = await activeDevice(sb, ownerId);
  if (dev instanceof Response) return dev;
  const { row, cmcKey } = dev;
  const res = await vsdc<{ custList?: Record<string, unknown>[] }>(row, cmcKey, VSDC_PATHS.customer, { tin: row.tin, bhfId: row.bhf_id, custmTin: String(body.tin) });
  if (!res.ok) return json({ error: res.message, code: res.code }, 502);
  const c = res.data?.custList?.[0] ?? null;
  return json({ ok: true, found: Boolean(c), customer: c });
}

// ─── Inbox: imports and purchases waiting for the owner ───────────────────

/**
 * Asks RRA only for what is new since the last request: the request date moves
 * forward and never back (CIS requirement 67). Items not yet decided are kept on
 * the device row, so nothing is lost between requests.
 */
async function refreshInbox<T>(
  sb: Sb, ownerId: string, row: DeviceRow, cmcKey: string,
  kind: "imports" | "purchases", path: string, listKey: "itemList" | "saleList", keyOf: (x: T) => string,
): Promise<{ ok: true; items: T[] } | { ok: false; response: Response }> {
  const dates = row.last_request_dates ?? {};
  const prev = /^\d{14}$/.test(dates[kind] ?? "") ? dates[kind] : ALL_SINCE;
  const res = await vsdc<Record<string, T[]>>(row, cmcKey, path, { tin: row.tin, bhfId: row.bhf_id, lastReqDt: prev });
  // RRA answers 001 when there is nothing new since the last request date.
  if (!res.ok && res.code !== "001") return { ok: false, response: json({ error: res.message, code: res.code }, 502) };
  const column = kind === "imports" ? "pending_imports" : "pending_purchases";
  const pending = new Map<string, T>(((row[column] ?? []) as T[]).map((x) => [keyOf(x), x]));
  for (const x of (res.ok ? res.data?.[listKey] ?? [] : []) as T[]) pending.set(keyOf(x), x);
  const now = vsdcDateTime(new Date());
  const next = now > prev ? now : prev;
  const items = [...pending.values()];
  const { error } = await sb.from("fiscal_devices")
    .update({ [column]: items, last_request_dates: { ...dates, [kind]: next }, updated_at: new Date().toISOString() })
    .eq("user_id", ownerId);
  if (error) throw error;
  return { ok: true, items };
}

/** Takes a decided item out of the inbox. */
async function dropFromInbox(sb: Sb, ownerId: string, kind: "imports" | "purchases", key: string, keyOf: (x: never) => string) {
  const column = kind === "imports" ? "pending_imports" : "pending_purchases";
  const { data } = await sb.from("fiscal_devices").select(column).eq("user_id", ownerId).maybeSingle();
  const list = ((data as Record<string, unknown[]> | null)?.[column] ?? []) as never[];
  await sb.from("fiscal_devices").update({ [column]: list.filter((x) => keyOf(x) !== key) }).eq("user_id", ownerId);
}

const importKey = (i: ImportItem) => `${i.taskCd}#${i.itemSeq}`;
const purchaseKey = (s: SupplierSale) => `${s.spplrTin ?? ""}#${s.spplrInvcNo ?? ""}`;

// ─── Imports ──────────────────────────────────────────────────────────────

async function listImports(sb: Sb, ownerId: string) {
  const dev = await activeDevice(sb, ownerId);
  if (dev instanceof Response) return dev;
  const { row, cmcKey } = dev;
  const inbox = await refreshInbox<ImportItem>(sb, ownerId, row, cmcKey, "imports", VSDC_PATHS.importItems, "itemList", importKey);
  if (!inbox.ok) return inbox.response;
  const { data: done } = await sb.from("fiscal_imports").select("task_cd, item_seq").eq("user_id", ownerId);
  const decided = new Set((done ?? []).map((d) => `${d.task_cd}#${d.item_seq}`));
  return json({ ok: true, items: inbox.items.filter((i) => !decided.has(importKey(i))).map((i) => ({ ...i, decided: null })) });
}

async function decideImport(sb: Sb, ownerId: string, actor: Who, body: Record<string, unknown>) {
  const dev = await activeDevice(sb, ownerId);
  if (dev instanceof Response) return dev;
  const { row, cmcKey } = dev;
  const item = body.item as ImportItem | undefined;
  if (!item?.taskCd || !item.dclDe || !(Number(item.itemSeq) > 0)) return json({ error: "Choose an imported item." }, 400);
  const approve = body.approve === true;
  const { data: dup } = await sb.from("fiscal_imports").select("id").eq("user_id", ownerId).eq("task_cd", item.taskCd).eq("item_seq", item.itemSeq).maybeSingle();
  if (dup) return json({ error: "This imported item was already handled." }, 409);

  let inv: InvRow | null = null;
  if (approve) {
    const { data } = await sb.from("inventory_items").select("*").eq("user_id", ownerId).eq("id", String(body.inventory_item_id ?? "")).maybeSingle();
    inv = data as InvRow | null;
    if (!inv) return json({ error: "Choose the product in Stock that receives this import." }, 400);
    const reg = await ensureItemsRegistered(sb, ownerId, row, cmcKey, [inv], actor);
    if (!reg.ok) return json({ error: reg.message, code: reg.code }, 422);
  }
  const itemClsCd = inv?.rra_item_class_code || row.default_item_class_code || "";
  const request = buildUpdateImportItemRequest({
    device: toDevice(row), item, itemClsCd, itemCd: inv?.rra_item_code || "", approve,
    remark: typeof body.remark === "string" ? body.remark : null, actor,
  });
  const res = await vsdc(row, cmcKey, VSDC_PATHS.updateImportItems, request);
  if (!res.ok) return json({ error: res.message, code: res.code }, 502);
  await sb.from("fiscal_imports").insert({
    user_id: ownerId, task_cd: item.taskCd, dcl_de: item.dclDe, item_seq: item.itemSeq, status: approve ? "3" : "4",
    inventory_item_id: inv?.id ?? null, request, result_cd: res.code, created_by: actor.uid,
  });
  await dropFromInbox(sb, ownerId, "imports", importKey(item), importKey as (x: never) => string);
  if (approve && inv) {
    const qty = Number(item.qty) || 0;
    const { data: updated } = await sb.from("inventory_items").update({ quantity: (Number(inv.quantity) || 0) + qty, updated_at: new Date().toISOString() }).eq("id", inv.id).eq("user_id", ownerId).select("quantity").single();
    const line = buildSaleLines([saleLineFor(inv, qty, Number(inv.selling_price) || 0)]).lines;
    await reportStockLines(sb, ownerId, row, cmcKey, line, STOCK_IO.importIn, actor).catch((e) => console.error("import stock", e));
    return json({ ok: true, quantity: updated?.quantity ?? null });
  }
  return json({ ok: true });
}

// ─── Purchases ────────────────────────────────────────────────────────────

async function listPurchases(sb: Sb, ownerId: string) {
  const dev = await activeDevice(sb, ownerId);
  if (dev instanceof Response) return dev;
  const { row, cmcKey } = dev;
  const inbox = await refreshInbox<SupplierSale>(sb, ownerId, row, cmcKey, "purchases", VSDC_PATHS.purchases, "saleList", purchaseKey);
  if (!inbox.ok) return inbox.response;
  const { data: done } = await sb.from("fiscal_purchases").select("spplr_tin, spplr_invc_no").eq("user_id", ownerId);
  const decided = new Set((done ?? []).map((d) => `${d.spplr_tin ?? ""}#${d.spplr_invc_no ?? ""}`));
  return json({ ok: true, items: inbox.items.filter((s) => !decided.has(purchaseKey(s))).map((s) => ({ ...s, decided: null })) });
}

async function decidePurchase(sb: Sb, ownerId: string, actor: Who, body: Record<string, unknown>) {
  const dev = await activeDevice(sb, ownerId);
  if (dev instanceof Response) return dev;
  const { row, cmcKey } = dev;
  const sale = body.sale as SupplierSale | undefined;
  if (!sale?.itemList?.length) return json({ error: "Choose a supplier invoice." }, 400);
  const accept = body.accept === true;
  if (sale.spplrInvcNo != null) {
    const { data: dup } = await sb.from("fiscal_purchases").select("id").eq("user_id", ownerId).eq("spplr_tin", sale.spplrTin ?? "").eq("spplr_invc_no", sale.spplrInvcNo).maybeSingle();
    if (dup) return json({ error: "This supplier invoice was already handled." }, 409);
  }
  const mapping = (body.mapping ?? {}) as Record<string, string>;
  const invById = new Map<string, InvRow>();
  if (accept) {
    const ids = [...new Set(Object.values(mapping).filter((v) => /^[0-9a-f-]{36}$/i.test(String(v))))];
    if (ids.length) {
      const { data } = await sb.from("inventory_items").select("*").eq("user_id", ownerId).in("id", ids);
      for (const r of (data ?? []) as InvRow[]) invById.set(r.id, r);
    }
    const missing = sale.itemList.find((l) => !invById.has(mapping[String(l.itemSeq)]));
    if (missing) return json({ error: `Choose the product in Stock for "${missing.itemNm}".`, code: "MAP_ITEMS" }, 400);
    const reg = await ensureItemsRegistered(sb, ownerId, row, cmcKey, [...invById.values()], actor);
    if (!reg.ok) return json({ error: reg.message, code: reg.code }, 422);
  }
  const itemCodes: Record<number, string | null> = {};
  for (const l of sale.itemList) itemCodes[l.itemSeq] = invById.get(mapping[String(l.itemSeq)])?.rra_item_code ?? null;
  const invcNo = await counter(sb, ownerId, "PURCHASE");
  const request = buildSavePurchaseRequest({ device: toDevice(row), invcNo, sale, accept, itemCodes, actor, at: new Date() });
  const res = await vsdc(row, cmcKey, VSDC_PATHS.savePurchases, request);
  if (!res.ok) return json({ error: res.message, code: res.code }, 502);
  await sb.from("fiscal_purchases").insert({
    user_id: ownerId, invc_no: invcNo, spplr_tin: sale.spplrTin ?? null, spplr_nm: sale.spplrNm ?? null,
    spplr_invc_no: sale.spplrInvcNo ?? null, prc_ord_cd: sale.prcOrdCd ?? null,
    status: accept ? "02" : "04", request, result_cd: res.code, created_by: actor.uid,
  });
  await dropFromInbox(sb, ownerId, "purchases", purchaseKey(sale), purchaseKey as (x: never) => string);
  if (accept) {
    for (const l of sale.itemList) {
      const inv = invById.get(mapping[String(l.itemSeq)])!;
      inv.quantity = (Number(inv.quantity) || 0) + Number(l.qty);
      await sb.from("inventory_items").update({ quantity: inv.quantity, updated_at: new Date().toISOString() }).eq("id", inv.id).eq("user_id", ownerId);
    }
    await reportStockLines(sb, ownerId, row, cmcKey, request.itemList as unknown as BuiltSaleLine[], STOCK_IO.purchaseIn, actor).catch((e) => console.error("purchase stock", e));
  }
  return json({ ok: true, invcNo });
}

// ─── Device initialisation (supplier) ─────────────────────────────────────

async function initialize(sb: Sb, body: Record<string, unknown>) {
  const target = String(body.user_id ?? "");
  const row = await loadDevice(sb, target);
  if (!row) return json({ error: "Register the device first (admin_register_fiscal_device)." }, 404);
  const res = await vsdc(row, null, VSDC_PATHS.init, { tin: row.tin, bhfId: row.bhf_id, dvcSrlNo: row.dvc_srl_no });
  if (!res.ok) return json({ error: `Initialisation failed: ${res.message}`, code: res.code }, 502);
  const info = readInitInfo(res.data);
  if (!info.sdcId || !info.mrcNo || !info.cmcKey) {
    return json({ error: "RRA answered without SDC ID, MRC or communication key. Check the device registration with RRA.", code: "INCOMPLETE_INIT" }, 502);
  }
  const now = new Date().toISOString();
  const { error: secErr } = await sb.from("fiscal_device_secrets").upsert({ user_id: target, cmc_key: info.cmcKey, updated_at: now });
  if (secErr) throw secErr;
  await sb.rpc("raise_fiscal_counter", { p_user_id: target, p_counter: "INVOICE", p_at_least: Math.max(info.lastSaleInvcNo, info.lastTrainInvcNo, info.lastProfrmInvcNo, info.lastCopyInvcNo) });
  const { data: updated, error } = await sb.from("fiscal_devices").update({
    sdc_id: info.sdcId,
    mrc_no: info.mrcNo,
    dvc_id: info.dvcId,
    trade_name: row.trade_name ?? info.tradeName,
    address: row.address ?? info.address,
    initialized_at: now,
    status: "active",
    updated_at: now,
  }).eq("user_id", target).select("*").single();
  if (error) throw error;
  return json({ ok: true, device: publicStatus(updated as DeviceRow) });
}

// ─── Entry ────────────────────────────────────────────────────────────────

const OWNER_ONLY = new Set(["refund", "z_report", "imports", "import_decide", "purchases", "purchase_decide", "codes"]);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const auth = req.headers.get("Authorization") || "";
    const jwt = auth.replace(/^Bearer\s+/i, "");
    if (!jwt) return json({ error: "Unauthorized" }, 401);
    const sb = adminClient();
    const { data: userData, error: userErr } = await sb.auth.getUser(jwt);
    if (userErr || !userData.user) return json({ error: "Unauthorized" }, 401);

    const userSb = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_ANON_KEY") ?? "", {
      global: { headers: { Authorization: `Bearer ${jwt}` } },
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: ownerId } = await userSb.rpc("sella_tenant_owner_id");
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const action = String(body.action ?? "");

    if (action === "initialize") {
      const { data: me } = await sb.from("profiles").select("is_superadmin").eq("user_id", userData.user.id).maybeSingle();
      if (!me?.is_superadmin) return json({ error: "Forbidden" }, 403);
      return await initialize(sb, body);
    }

    if (!ownerId) return json({ error: "No shop for this account" }, 403);
    const owner = ownerId as string;
    if (OWNER_ONLY.has(action) && owner !== userData.user.id) return json({ error: "Only the shop owner can do this.", code: "OWNER_ONLY" }, 403);
    const { data: prof } = await sb.from("profiles").select("display_name, owner_name").eq("user_id", userData.user.id).maybeSingle();
    const actor: Who = {
      id: userData.user.id.replace(/-/g, "").slice(0, 20),
      uid: userData.user.id,
      name: prof?.owner_name || prof?.display_name || "SELLA user",
    };

    switch (action) {
      case "status": return json(publicStatus(await loadDevice(sb, owner)));
      case "fiscalize": return await fiscalize(sb, owner, actor, body);
      case "copy": return await copyReceipt(sb, owner, actor, body);
      case "refund": return await refund(sb, userSb as unknown as Sb, owner, actor, body);
      case "training": return await basketReceipt(sb, owner, actor, body, "TS");
      case "training_refund": return await trainingRefund(sb, owner, actor, body);
      case "proforma": return await basketReceipt(sb, owner, actor, body, "PS");
      case "z_report": return await zReport(sb, owner, actor);
      case "codes": return await syncCodes(sb, owner);
      case "customer": return await customerLookup(sb, owner, body);
      case "notices": return await lookup(sb, owner, body, VSDC_PATHS.notices, "notices", "noticeList");
      case "rra_items": return await lookup(sb, owner, { ...body, all: true }, VSDC_PATHS.items, "items", "itemList");
      case "item_classes": return await lookup(sb, owner, { ...body, all: true }, VSDC_PATHS.itemClasses, "itemClasses", "itemClsList");
      case "imports": return await listImports(sb, owner);
      case "import_decide": return await decideImport(sb, owner, actor, body);
      case "purchases": return await listPurchases(sb, owner);
      case "purchase_decide": return await decidePurchase(sb, owner, actor, body);
      default: return json({ error: "Unknown action" }, 400);
    }
  } catch (e) {
    console.error(e);
    return json({ error: "RRA EBM service error. Please try again." }, 500);
  }
});
