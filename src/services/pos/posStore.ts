/**
 * The till's own durable store (IndexedDB via Dexie), next to the main Sella
 * database and the sync outbox. It holds what the sale RPC does not keep:
 *
 * - the active cart (survives app close, reload, phone restart),
 * - held bills (Save),
 * - completed invoices with their full snapshot (lines, VAT, payment),
 *   so the receipt can be reopened, shared and printed offline,
 * - the per-device invoice counter,
 * - visual-match reference descriptors.
 *
 * Rows are keyed by `owner_key` (the signed-in user, as in the outbox) so a
 * second account on the same phone never sees another shop's bills.
 * The sale itself is still recorded only by `createSaleOrder` (server RPC or
 * local Dexie), which is what moves stock and money.
 */
import Dexie, { type Table } from "dexie";
import type { BillLine, BillTotals, PayMethod } from "@/lib/pos/pricing";

export type BillStatus = "active" | "held" | "completed" | "void";
export type BillSync = "device" | "queued" | "synced" | "conflict" | "failed";

export type BillCustomer = {
  id?: string | null;
  name: string;
  phone: string | null;
};

export type BillPayment = {
  method: PayMethod;
  /** Cash handed over, or the up-front part of a credit sale. */
  amount: number | null;
  reference: string | null;
  dueDate: string | null;
};

export type PosBill = {
  id: string;
  owner_key: string;
  status: BillStatus;
  lines: BillLine[];
  discount: number;
  customer: BillCustomer | null;
  payment: BillPayment | null;
  /** Shop VAT setting used for this bill (kept so an old receipt prints as it was). */
  vat_registered: boolean;
  /** Set before the sale is sent, kept on retry: the server replays instead of selling twice. */
  idempotency_key: string | null;
  invoice_no: string | null;
  totals: BillTotals | null;
  paid: number;
  remaining: number;
  change_due: number;
  cash_tendered: number;
  payment_status: "paid" | "partial" | "credit" | null;
  sync: BillSync | null;
  outbox_id: string | null;
  server_receipt_no: string | null;
  server_sale_id: string | null;
  cashier_name: string | null;
  shop_name: string | null;
  held_label: string | null;
  last_error: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
};

export type InvoiceCounter = { id: string; owner_key: string; day: string; seq: number };

export type VisualRef = {
  id: string;
  owner_key: string;
  product_id: string;
  /** "image" = built from the product photo, "taught" = captured at the till. */
  origin: "image" | "taught";
  source_key: string;
  vector: number[];
  created_at: string;
};

class PosDB extends Dexie {
  bills!: Table<PosBill, string>;
  counters!: Table<InvoiceCounter, string>;
  visual_refs!: Table<VisualRef, string>;

  constructor() {
    super("sella_pos");
    this.version(1).stores({
      bills: "id, owner_key, status, completed_at, updated_at, invoice_no, idempotency_key, outbox_id, sync",
      counters: "id, owner_key, day",
      visual_refs: "id, owner_key, product_id, origin",
    });
  }
}

export const posDb = new PosDB();

export function emptyBill(owner_key: string, vat_registered: boolean): PosBill {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    owner_key,
    status: "active",
    lines: [],
    discount: 0,
    customer: null,
    payment: null,
    vat_registered,
    idempotency_key: null,
    invoice_no: null,
    totals: null,
    paid: 0,
    remaining: 0,
    change_due: 0,
    cash_tendered: 0,
    payment_status: null,
    sync: null,
    outbox_id: null,
    server_receipt_no: null,
    server_sale_id: null,
    cashier_name: null,
    shop_name: null,
    held_label: null,
    last_error: null,
    created_at: now,
    updated_at: now,
    completed_at: null,
  };
}

/** The one active cart for this user, created if missing. */
export async function loadActiveBill(owner_key: string, vat_registered: boolean): Promise<PosBill> {
  return posDb.transaction("rw", posDb.bills, async () => {
    const rows = await posDb.bills.where("owner_key").equals(owner_key).filter((b) => b.status === "active").toArray();
    if (rows.length) {
      rows.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
      return rows[0];
    }
    const bill = emptyBill(owner_key, vat_registered);
    await posDb.bills.put(bill);
    return bill;
  });
}

export async function saveBill(bill: PosBill): Promise<void> {
  await posDb.bills.put({ ...bill, updated_at: new Date().toISOString() });
}

export async function getBill(owner_key: string, id: string): Promise<PosBill | undefined> {
  const b = await posDb.bills.get(id);
  return b && b.owner_key === owner_key ? b : undefined;
}

export async function listBills(
  owner_key: string,
  status: BillStatus,
  limit = 50
): Promise<PosBill[]> {
  const rows = await posDb.bills.where("owner_key").equals(owner_key).filter((b) => b.status === status).toArray();
  const key = (b: PosBill) => b.completed_at || b.updated_at;
  return rows.sort((a, b) => key(b).localeCompare(key(a))).slice(0, limit);
}

/** Kigali date "YYMMDD". */
export function invoiceDay(d = new Date()): string {
  const k = new Date(d.getTime() + 2 * 3600_000);
  return `${String(k.getUTCFullYear()).slice(2)}${String(k.getUTCMonth() + 1).padStart(2, "0")}${String(k.getUTCDate()).padStart(2, "0")}`;
}

const DEVICE_KEY = "sella_pos_device_tag_v1";
const ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

/** 4-character tag fixed for this install: keeps invoice numbers unique across the shop's devices. */
export function deviceTag(): string {
  try {
    const have = localStorage.getItem(DEVICE_KEY);
    if (have && /^[2-9A-Z]{4}$/.test(have)) return have;
  } catch {
    /* fall through */
  }
  const bytes = crypto.getRandomValues(new Uint8Array(4));
  const tag = Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
  try {
    localStorage.setItem(DEVICE_KEY, tag);
  } catch {
    /* private mode */
  }
  return tag;
}

/**
 * Next invoice number for this user on this device: `S-YYMMDD-TAG-0001`.
 * Day sequence is incremented inside one IndexedDB transaction, so two taps or
 * two tabs never get the same number. The device tag separates devices; the
 * server's unique (shop, receipt_number) index is the final guard.
 */
export async function nextInvoiceNo(owner_key: string, now = new Date()): Promise<string> {
  const day = invoiceDay(now);
  const id = `${owner_key}:${day}`;
  const seq = await posDb.transaction("rw", posDb.counters, async () => {
    const row = await posDb.counters.get(id);
    const next = (row?.seq ?? 0) + 1;
    await posDb.counters.put({ id, owner_key, day, seq: next });
    return next;
  });
  return `S-${day}-${deviceTag()}-${String(seq).padStart(4, "0")}`;
}

export async function clearPosStoreForTests(): Promise<void> {
  await Promise.all([posDb.bills.clear(), posDb.counters.clear(), posDb.visual_refs.clear()]);
}
