/**
 * Charging, holding and reconciling till bills.
 *
 * The sale is recorded only through `createSaleOrder` (server RPC in cloud
 * mode, Dexie in local mode): that is the path that moves stock, writes
 * sales/payments/debts and queues offline sales in the outbox. This module
 * adds what the till needs around it:
 *
 * - The idempotency key and invoice number are written to the bill *before*
 *   the sale is sent and reused on every retry, so a double tap, a lost
 *   response or an offline replay returns the same sale instead of a second one.
 * - A completed bill keeps a frozen snapshot (lines, prices, VAT, payment)
 *   for the receipt, PDF and printer, online or not.
 * - Queued offline bills are marked synced only when their outbox row is done.
 */
import { createSaleOrder, usesCloudBackend } from "@/db/api";
import { ui } from "@/lib/uiLang";
import { getOutboxItem } from "@/db/outbox";
import { getSupabase } from "@/integrations/supabase/client";
import { computeBill, settle, type BillTotals } from "@/lib/pos/pricing";
import type { SalePaymentSlice } from "@/db/types";
import {
  getBill,
  listBills,
  loadActiveBill,
  nextInvoiceNo,
  posDb,
  saveBill,
  type PosBill,
} from "@/services/pos/posStore";

const SESSION_KEY = "sella_session_profile_id";

/** The signed-in user the till belongs to (same key as the outbox). */
export async function posOwnerKey(): Promise<string | null> {
  if (usesCloudBackend()) {
    try {
      const { data } = await getSupabase().auth.getSession();
      return data.session?.user?.id ?? null;
    } catch {
      return null;
    }
  }
  try {
    return localStorage.getItem(SESSION_KEY);
  } catch {
    return null;
  }
}

export type ChargeContext = {
  ownerKey: string;
  shopName: string;
  isCashier: boolean;
  cashierName: string | null;
  cashierUserId: string | null;
  shopId: string | null;
};

export class BillValidationError extends Error {
  constructor(
    message: string,
    readonly field?: "lines" | "customer" | "phone" | "payment" | "reference"
  ) {
    super(message);
    this.name = "BillValidationError";
  }
}

/** Totals exactly as the server will charge them (cashiers cannot discount). */
export function billTotals(bill: PosBill, isCashier: boolean): BillTotals {
  return computeBill(bill.lines, { discount: isCashier ? 0 : bill.discount, vatRegistered: bill.vat_registered });
}

export function validateForCharge(bill: PosBill, isCashier: boolean): BillTotals {
  const totals = billTotals(bill, isCashier);
  if (!totals.lineCount) throw new BillValidationError(ui("Banza ushyire ibintu kuri fagitire", "Add items to the bill first"), "lines");
  if (totals.total <= 0) throw new BillValidationError(ui("Igiteranyo kigomba kurenga 0", "The bill total must be more than 0"), "lines");
  const pay = bill.payment;
  if (!pay) throw new BillValidationError(ui("Hitamo uko umukiriya yishyura", "Choose how the customer pays"), "payment");
  const s = settle(totals.total, pay.method, pay.amount);
  if (pay.method === "cash" && (pay.amount ?? 0) > 0 && (pay.amount ?? 0) < totals.total) {
    throw new BillValidationError(ui("Amafaranga yatanzwe ntahagije. Hitamo Ideni ku kwishyura igice.", "Cash given is less than the total. Use Credit for a part payment."), "payment");
  }
  if (s.remaining > 0) {
    if (!bill.customer?.name?.trim()) throw new BillValidationError(ui("Ideni risaba izina ry'umukiriya", "Credit needs the customer's name"), "customer");
    if (!bill.customer?.phone?.trim()) throw new BillValidationError(ui("Ideni risaba telefone y'umukiriya", "Credit needs the customer's phone number"), "phone");
  }
  return totals;
}

function paymentSlices(bill: PosBill, total: number): SalePaymentSlice[] {
  const pay = bill.payment!;
  const ref = pay.reference?.trim() || null;
  switch (pay.method) {
    case "cash": {
      const tendered = pay.amount && pay.amount > 0 ? pay.amount : total;
      return [{ method: "cash", amount: tendered }];
    }
    case "momo":
    case "airtel":
    case "card":
      return [{ method: pay.method, amount: total, referenceNumber: ref }];
    case "credit": {
      const up = Math.max(0, Math.min(pay.amount ?? 0, total));
      return up > 0 ? [{ method: "cash", amount: up }] : [];
    }
  }
}

const inFlight = new Map<string, Promise<PosBill>>();

/**
 * Record the sale for this bill. Safe to call twice: concurrent calls share one
 * attempt, and a completed bill is returned as it is.
 */
export function chargeBill(billId: string, ctx: ChargeContext): Promise<PosBill> {
  const running = inFlight.get(billId);
  if (running) return running;
  const p = doCharge(billId, ctx).finally(() => inFlight.delete(billId));
  inFlight.set(billId, p);
  return p;
}

async function doCharge(billId: string, ctx: ChargeContext): Promise<PosBill> {
  const found = await getBill(ctx.ownerKey, billId);
  if (!found) throw new BillValidationError("This bill is no longer on this device");
  if (found.status === "completed") return found;

  const totals = validateForCharge(found, ctx.isCashier);

  // Fix the key and number once, durably, before anything leaves the device.
  let bill = found;
  if (!bill.idempotency_key || !bill.invoice_no) {
    bill = {
      ...bill,
      idempotency_key: bill.idempotency_key || crypto.randomUUID(),
      invoice_no: bill.invoice_no || (await nextInvoiceNo(ctx.ownerKey)),
    };
    await saveBill(bill);
  }

  const s = settle(totals.total, bill.payment!.method, bill.payment!.amount);
  const customerName = bill.customer?.name?.trim() || "";
  try {
    const result = await createSaleOrder({
      idempotencyKey: bill.idempotency_key,
      receiptNumber: bill.invoice_no,
      clientName: customerName || undefined,
      phone: bill.customer?.phone?.trim() || undefined,
      dueDate: s.remaining > 0 ? bill.payment!.dueDate || undefined : undefined,
      amount: totals.total,
      discountAmount: totals.discount,
      payments: paymentSlices(bill, totals.total),
      changeGiven: s.changeDue,
      cashierUserId: ctx.isCashier ? ctx.cashierUserId : null,
      cashierName: ctx.isCashier ? ctx.cashierName : null,
      shopId: ctx.shopId,
      items: totals.lines.map((l) =>
        l.kind === "custom"
          ? { inventory_item_id: null, custom: true, item_name: l.name, quantity: l.quantity, unit_price: l.unitPrice }
          : { inventory_item_id: l.productId, item_name: l.name, quantity: l.quantity, unit_price: l.unitPrice }
      ),
    });

    const now = new Date().toISOString();
    const cloud = usesCloudBackend();
    const done: PosBill = {
      ...bill,
      status: "completed",
      totals,
      paid: result.paid,
      remaining: result.remaining,
      change_due: result.changeDue,
      cash_tendered: result.cashTendered ?? s.cashTendered,
      payment_status: result.remaining <= 0 ? "paid" : result.paid > 0 ? "partial" : "credit",
      sync: !cloud ? "device" : result.queuedOffline ? "queued" : "synced",
      outbox_id: result.outboxId ?? null,
      server_receipt_no: result.receiptNumber,
      server_sale_id: result.queuedOffline ? null : result.debt?.id ?? null,
      cashier_name: ctx.cashierName,
      shop_name: ctx.shopName,
      last_error: null,
      completed_at: now,
    };
    await posDb.transaction("rw", posDb.bills, async () => {
      const again = await posDb.bills.get(bill.id);
      if (again?.status === "completed") return;
      await posDb.bills.put({ ...done, updated_at: now });
    });
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("newDebtAdded", {
          detail: { amount: totals.total, isPaid: done.remaining <= 0, queuedOffline: done.sync === "queued" },
        })
      );
      window.dispatchEvent(new CustomEvent("sella:pos-bill-completed", { detail: { id: done.id } }));
    }
    return (await posDb.bills.get(bill.id)) ?? done;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    // The key stays on the bill: the next tap retries the same sale.
    await saveBill({ ...bill, last_error: msg.slice(0, 300) });
    throw err;
  }
}

/** Save the current cart as a held bill and start a fresh one. */
export async function holdBill(ownerKey: string, billId: string, label: string | null): Promise<PosBill> {
  return posDb.transaction("rw", posDb.bills, async () => {
    const bill = await posDb.bills.get(billId);
    if (!bill || bill.owner_key !== ownerKey) throw new BillValidationError("Bill not found");
    if (bill.status === "completed") throw new BillValidationError("This bill is already paid");
    if (!bill.lines.length) throw new BillValidationError("Nothing to save: the bill is empty", "lines");
    const now = new Date().toISOString();
    // Held bills keep their key: if a charge attempt already reached the server,
    // resuming and charging replays that sale instead of making another.
    const held: PosBill = {
      ...bill,
      status: "held",
      held_label: label?.trim() || bill.customer?.name || null,
      updated_at: now,
    };
    await posDb.bills.put(held);
    return held;
  });
}

/** Make a held bill the active cart again. The current cart, if not empty, is held first. */
export async function resumeBill(ownerKey: string, heldId: string): Promise<PosBill> {
  return posDb.transaction("rw", posDb.bills, async () => {
    const held = await posDb.bills.get(heldId);
    if (!held || held.owner_key !== ownerKey || held.status !== "held") {
      throw new BillValidationError("This saved bill is no longer available");
    }
    const actives = await posDb.bills
      .where("owner_key")
      .equals(ownerKey)
      .filter((b) => b.status === "active")
      .toArray();
    const now = new Date().toISOString();
    for (const a of actives) {
      if (a.lines.length) await posDb.bills.put({ ...a, status: "held", held_label: a.customer?.name || null, updated_at: now });
      else await posDb.bills.delete(a.id);
    }
    const resumed: PosBill = { ...held, status: "active", updated_at: now };
    await posDb.bills.put(resumed);
    return resumed;
  });
}

export async function discardHeld(ownerKey: string, heldId: string): Promise<void> {
  await posDb.transaction("rw", posDb.bills, async () => {
    const held = await posDb.bills.get(heldId);
    if (!held || held.owner_key !== ownerKey || held.status !== "held") return;
    await posDb.bills.put({ ...held, status: "void", updated_at: new Date().toISOString() });
  });
}

/** Start a new empty active bill after a charge. */
export async function startNextBill(ownerKey: string, vat: boolean): Promise<PosBill> {
  return loadActiveBill(ownerKey, vat);
}

/**
 * Bring queued offline bills up to date with their outbox rows.
 * done → synced; conflict → conflict (receipt kept, owner reviews in Sync conflicts);
 * cancelled → failed. Returns how many changed.
 */
export async function reconcileQueuedBills(ownerKey: string): Promise<number> {
  const queued = (await listBills(ownerKey, "completed", 500)).filter(
    (b) => b.sync === "queued" || b.sync === "conflict" || b.sync === "failed"
  );
  let changed = 0;
  for (const b of queued) {
    if (!b.outbox_id) continue;
    const item = await getOutboxItem(b.outbox_id);
    if (!item) continue;
    let next: PosBill["sync"] = b.sync;
    if (item.status === "done") next = "synced";
    else if (item.status === "conflict") next = "conflict";
    else if (item.status === "cancelled" || (item.status === "resolved" && item.resolution_action === "void")) next = "failed";
    else if (item.status === "pending" || item.status === "syncing" || item.status === "failed") next = "queued";
    if (next !== b.sync) {
      await saveBill({ ...b, sync: next, last_error: item.last_error ?? null });
      changed += 1;
    }
  }
  if (changed && typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("sella:pos-bills-reconciled"));
  }
  return changed;
}

let reconcilerOn = false;

/** Call once (POS screens): reconcile on start and whenever the outbox reports. */
export function startBillReconciler(): void {
  if (reconcilerOn || typeof window === "undefined") return;
  reconcilerOn = true;
  const run = () => {
    void posOwnerKey().then((k) => (k ? reconcileQueuedBills(k) : 0)).catch(() => 0);
  };
  window.addEventListener("sella:outbox-synced", run);
  window.addEventListener("sella:outbox-stock-conflict", run);
  window.addEventListener("online", () => window.setTimeout(run, 4000));
  run();
}
