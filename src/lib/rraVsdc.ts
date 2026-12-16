/**
 * RRA EBM fiscalisation — app side.
 *
 * Every SELLA sale is fiscalised through the shop's RRA VSDC device by the
 * `rra-vsdc` server function. The communication key stays on the server; the
 * app only asks for status and for a sale to be signed, then prints what the
 * VSDC returned. Pure rules (tax, codes, QR, receipt layout data) live in
 * supabase/functions/_shared/rraFiscal.ts and are shared with the server.
 */

import { getSupabase, isCloudMode } from "@/integrations/supabase/client";
import { parseEdgeError } from "@/lib/edgeError";
import type { FiscalReceiptInfo } from "../../supabase/functions/_shared/rraFiscal";

export * from "../../supabase/functions/_shared/rraFiscal";

export type FiscalStatus = {
  configured: boolean;
  active: boolean;
  status?: "pending" | "active" | "suspended";
  environment?: "sandbox" | "production";
  tin?: string;
  bhfId?: string;
  sdcId?: string | null;
  mrcNo?: string | null;
  tradeName?: string | null;
  defaultItemClassCode?: string | null;
  initializedAt?: string | null;
};

export const FISCAL_STATUS_NONE: FiscalStatus = { configured: false, active: false };

export type FiscalizeResult =
  | { ok: true; fiscal: FiscalReceiptInfo; qr: string | null }
  | { ok: false; message: string; code?: string; retry: boolean };

async function call<T>(body: Record<string, unknown>): Promise<{ data: T | null; error: { message: string; code?: string; status?: number } | null }> {
  const { data, error } = await getSupabase().functions.invoke("rra-vsdc", { body });
  if (error) {
    const parsed = await parseEdgeError(error, "RRA EBM service unavailable");
    return { data: null, error: { message: parsed.message, code: parsed.code, status: parsed.status } };
  }
  return { data: data as T, error: null };
}

/** The shop's RRA EBM device. Local (offline demo) mode has none. */
export async function getFiscalStatus(): Promise<FiscalStatus> {
  if (!isCloudMode()) return FISCAL_STATUS_NONE;
  const { data, error } = await call<FiscalStatus>({ action: "status" });
  if (error || !data) throw new Error(error?.message || "RRA EBM status unavailable");
  return data;
}

/** Ask the VSDC to sign a recorded sale. Safe to repeat: a signed sale returns its receipt. */
export async function fiscalizeSale(input: { debtId: string; customerTin?: string | null; customerMobile?: string | null; purchaseCode?: string | null }): Promise<FiscalizeResult> {
  const { data, error } = await call<{ ok: true; fiscal: FiscalReceiptInfo; qr: string | null }>({
    action: "fiscalize",
    debt_id: input.debtId,
    customer_tin: input.customerTin || null,
    customer_mobile: input.customerMobile || null,
    purchase_code: input.purchaseCode || null,
  });
  if (error || !data?.ok) {
    const code = error?.code;
    const retry = code !== "ITEM_CLASS" && code !== "UNLISTED_ITEM" && code !== "DEVICE_NOT_ACTIVE";
    return { ok: false, message: error?.message || "RRA EBM did not sign this sale", code, retry };
  }
  return data;
}

export type ItemClass = { itemClsCd: string; itemClsNm: string; itemClsLvl?: number; taxTyCd?: string | null; useYn?: string };

/** RRA item classification list for choosing a product's class. */
export async function fetchItemClasses(): Promise<ItemClass[]> {
  const { data, error } = await call<{ ok: true; items: ItemClass[] }>({ action: "item_classes" });
  if (error || !data) throw new Error(error?.message || "RRA item classes unavailable");
  return data.items ?? [];
}

export * from "../../supabase/functions/_shared/rraReports";

import type { ImportItem, ReceiptLabel, RefundPick, SupplierSale } from "../../supabase/functions/_shared/rraFiscal";
import type { DailyReport, JournalReceipt } from "../../supabase/functions/_shared/rraReports";

export type IssuedReceipt =
  | { ok: true; receiptId: string; fiscal: FiscalReceiptInfo; qr: string | null; restocked?: boolean }
  | { ok: false; message: string; code?: string };

async function issue(body: Record<string, unknown>, fallback: string): Promise<IssuedReceipt> {
  const { data, error } = await call<{ ok: true; receipt_id: string; fiscal: FiscalReceiptInfo; qr: string | null; restocked?: boolean }>(body);
  if (error || !data?.ok) return { ok: false, message: error?.message || fallback, code: error?.code };
  return { ok: true, receiptId: data.receipt_id, fiscal: data.fiscal, qr: data.qr, restocked: data.restocked };
}

async function ask<T>(body: Record<string, unknown>, fallback: string): Promise<T> {
  const { data, error } = await call<T & { ok?: boolean }>(body);
  if (error || !data) throw new Error(error?.message || fallback);
  return data;
}

/** COPY of a signed sale (CS) or refund (CR). Issued through the VSDC like every receipt. */
export const copyReceipt = (receiptId: string) => issue({ action: "copy", receipt_id: receiptId }, "RRA EBM did not issue the copy");

/** Owner: return goods of a signed sale and issue the refund receipt (NR). Lines null = everything left. */
export const refundSale = (p: { debtId: string; lines: RefundPick[] | null; reasonCode: string; description: string; recipient: string; restock: boolean }) =>
  issue(
    { action: "refund", debt_id: p.debtId, lines: p.lines, reason_code: p.reasonCode, description: p.description, recipient: p.recipient, restock: p.restock },
    "RRA EBM did not issue the refund receipt",
  );

export type BasketInput = { lines: { inventory_item_id: string; qty: number; price?: number }[]; customerName?: string | null; customerTin?: string | null; customerMobile?: string | null };

const basketBody = (b: BasketInput) => ({ lines: b.lines, customer_name: b.customerName || null, customer_tin: b.customerTin || null, customer_mobile: b.customerMobile || null });

/** Training mode receipt (TS): practice only, no sale and no stock movement. */
export const trainingReceipt = (b: BasketInput) => issue({ action: "training", ...basketBody(b) }, "RRA EBM did not issue the training receipt");
/** Training refund (TR) of a training receipt. */
export const trainingRefund = (receiptId: string) => issue({ action: "training_refund", receipt_id: receiptId }, "RRA EBM did not issue the training refund");
/** Proforma / advance receipt (PS): a quote, no sale and no stock movement. */
export const proformaReceipt = (b: BasketInput) => issue({ action: "proforma", ...basketBody(b) }, "RRA EBM did not issue the proforma");

/** Owner: close the day with a numbered Z report (stored, final). */
export const closeDayZReport = () => ask<{ ok: true; report: DailyReport }>({ action: "z_report" }, "Z report failed").then((r) => r.report);

export type RraCustomer = { tin: string; taxprNm?: string; taxprSttsCd?: string; prvncNm?: string; dstrtNm?: string; sctrNm?: string; locDesc?: string };
/** Taxpayer name for a TIN (Customer API). */
export const lookupCustomer = (tin: string) => ask<{ ok: true; found: boolean; customer: RraCustomer | null }>({ action: "customer", tin }, "RRA customer lookup failed");

export type RraNotice = { noticeNo: number; title: string; cont: string; dtlUrl?: string; regrNm?: string; regDt?: string };
export const fetchNotices = () => ask<{ ok: true; items: RraNotice[] }>({ action: "notices", all: true }, "RRA notices unavailable").then((r) => r.items);

export type RraItem = { itemCd: string; itemClsCd: string; itemNm: string; taxTyCd: string; dftPrc?: number; useYn?: string };
export const fetchRraItems = () => ask<{ ok: true; items: RraItem[] }>({ action: "rra_items" }, "RRA items unavailable").then((r) => r.items);

/** Owner: download the RRA code tables (Codes API) and keep them with the device. */
export const syncCodes = () => ask<{ ok: true; classes: number; syncedAt: string }>({ action: "codes" }, "RRA codes unavailable");

export type ImportRow = ImportItem & { decided: "3" | "4" | null };
export const fetchImports = () => ask<{ ok: true; items: ImportRow[] }>({ action: "imports" }, "RRA imports unavailable").then((r) => r.items);
export const decideImport = (p: { item: ImportItem; approve: boolean; inventoryItemId?: string | null; remark?: string | null }) =>
  ask<{ ok: true }>({ action: "import_decide", item: p.item, approve: p.approve, inventory_item_id: p.inventoryItemId ?? null, remark: p.remark ?? null }, "RRA did not accept the import decision");

export type PurchaseRow = SupplierSale & { decided: "02" | "04" | null };
export const fetchPurchases = () => ask<{ ok: true; items: PurchaseRow[] }>({ action: "purchases" }, "RRA purchases unavailable").then((r) => r.items);
export const decidePurchase = (p: { sale: SupplierSale; accept: boolean; mapping: Record<number, string> }) =>
  ask<{ ok: true }>({ action: "purchase_decide", sale: p.sale, accept: p.accept, mapping: p.mapping }, "RRA did not accept the purchase decision");

// ─── Journal (read-only, row-level security) ──────────────────────────────

export type JournalRow = JournalReceipt & {
  id: string;
  debt_id: string | null;
  org_receipt_id: string | null;
  org_invc_no: number;
  rcpt_no: number | null;
  tot_rcpt_no: number | null;
  sdc_id: string | null;
  mrc_no: string | null;
  intrl_data: string | null;
  rcpt_sign: string | null;
  vsdc_rcpt_pbct_date: string | null;
  customer_tin: string | null;
  summary: Record<string, unknown> | null;
  refund_log: { reason?: string; description?: string; recipient?: string; recordedBy?: string; amount?: number } | null;
  last_result_cd: string | null;
  last_result_msg: string | null;
  attempts: number;
};

/** Signed and pending fiscal receipts of the shop, newest first. */
export async function listJournal(p: { from?: Date; to?: Date; labels?: ReceiptLabel[]; limit?: number } = {}): Promise<JournalRow[]> {
  let q = getSupabase().from("fiscal_receipts").select("*").order("created_at", { ascending: false }).limit(p.limit ?? 500);
  if (p.from) q = q.gte("created_at", p.from.toISOString());
  if (p.to) q = q.lte("created_at", p.to.toISOString());
  if (p.labels?.length) q = q.in("receipt_label", p.labels);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data ?? []) as JournalRow[];
}

export type ZReportRow = { id: string; z_no: number; period_start: string | null; period_end: string; report: DailyReport; created_at: string };

export async function listZReports(limit = 60): Promise<ZReportRow[]> {
  const { data, error } = await getSupabase().from("fiscal_z_reports").select("*").order("z_no", { ascending: false }).limit(limit);
  if (error) throw new Error(error.message);
  return (data ?? []) as ZReportRow[];
}

/** Rebuilds what a printed receipt needs from a journal row. */
export function journalReceiptInfo(r: JournalRow): FiscalReceiptInfo {
  const s = (r.summary ?? {}) as Record<string, unknown>;
  return {
    label: r.receipt_label,
    invcNo: Number(r.invc_no),
    sdcId: r.sdc_id ?? "",
    mrcNo: r.mrc_no ?? "",
    rcptNo: Number(r.rcpt_no),
    totRcptNo: Number(r.tot_rcpt_no),
    intrlData: r.intrl_data ?? "",
    rcptSign: r.rcpt_sign ?? "",
    vsdcRcptPbctDate: r.vsdc_rcpt_pbct_date ?? "",
    tin: String(s.tin ?? ""),
    customerTin: r.customer_tin,
    taxes: s.taxes as FiscalReceiptInfo["taxes"],
    totalTax: Number(s.totalTax ?? 0),
    lineTaxTypes: (s.lineTaxTypes ?? []) as FiscalReceiptInfo["lineTaxTypes"],
    itemCount: Number(s.itemCount ?? 0),
    orgInvcNo: Number(r.org_invc_no) > 0 ? Number(r.org_invc_no) : null,
    orgRcptNo: s.orgRcptNo != null ? Number(s.orgRcptNo) : null,
    purchaseCode: ((r.request as Record<string, unknown>)?.prcOrdCd as string | null) ?? null,
  };
}

export async function getJournalReceipt(id: string): Promise<JournalRow | null> {
  const { data, error } = await getSupabase().from("fiscal_receipts").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return (data as JournalRow | null) ?? null;
}

/** Auditor view (CIS spec 7.26): counters and record counts, read-only. */
export async function getAuditOverview() {
  const sb = getSupabase();
  const head = (table: string) => sb.from(table).select("*", { count: "exact", head: true });
  const [counters, z, purchases, imports, device] = await Promise.all([
    sb.from("fiscal_counters").select("counter, last_value, updated_at"),
    head("fiscal_z_reports"),
    head("fiscal_purchases"),
    head("fiscal_imports"),
    sb.from("fiscal_devices").select("environment, status, tin, bhf_id, dvc_srl_no, sdc_id, mrc_no, trade_name, address, codes_synced_at, initialized_at, updated_at").maybeSingle(),
  ]);
  return {
    counters: (counters.data ?? []) as { counter: string; last_value: number; updated_at: string }[],
    zReports: z.count ?? 0,
    purchases: purchases.count ?? 0,
    imports: imports.count ?? 0,
    device: device.data as Record<string, string | null> | null,
  };
}
