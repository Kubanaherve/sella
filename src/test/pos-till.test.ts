/**
 * Rapid POS till: money engine, scan gating, ESC/POS, receipt model, today
 * metrics, visual matching decisions, invoice numbers and the charge flow
 * (idempotent, offline-queued, validation).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const createSaleOrder = vi.fn();
let cloud = true;
vi.mock("@/db/api", () => ({
  createSaleOrder: (...a: unknown[]) => createSaleOrder(...a),
  usesCloudBackend: () => cloud,
}));
vi.mock("@/db/outbox", () => ({ getOutboxItem: vi.fn(async () => null) }));
vi.mock("@/integrations/supabase/client", () => ({
  getSupabase: () => {
    throw new Error("no backend in tests");
  },
}));

import { allocateWhole, centsToText, computeBill, includedTaxCents, settle, type BillLine } from "@/lib/pos/pricing";
import { gtinCheckValid, normalizeScan, ScanGate, stripAffixes, upcEToUpcA } from "@/lib/pos/scanCodes";
import { EscPos, twoCols, wrap, toAscii } from "@/lib/pos/escpos";
import { buildEscposReceipt, buildReceiptModel, toReceiptData } from "@/lib/pos/receiptModel";
import { computeTodayMetrics, kigaliDayStart } from "@/lib/pos/salesMetrics";
import { cosine, decide, rank } from "@/lib/pos/visualDescriptor";
import { clearPosStoreForTests, emptyBill, getBill, nextInvoiceNo, saveBill, type PosBill } from "@/services/pos/posStore";
import { BillValidationError, chargeBill, holdBill, resumeBill } from "@/services/pos/billingService";
import { parseOAuthCallback } from "@/lib/oauth";

function line(p: Partial<BillLine> & { unitPrice: number; quantity: number }): BillLine {
  return {
    key: p.key ?? crypto.randomUUID(),
    kind: p.kind ?? "product",
    productId: p.kind === "custom" ? null : p.productId ?? "p1",
    name: p.name ?? "Item",
    unitPrice: p.unitPrice,
    quantity: p.quantity,
    taxType: p.taxType ?? "B",
    sku: null,
    barcode: null,
    imageUrl: null,
    stock: null,
    unit: null,
    note: p.note ?? null,
    source: p.source ?? "camera",
    addedAt: new Date().toISOString(),
  } as BillLine;
}

describe("pricing engine (integer RWF, VAT included)", () => {
  it("sums lines and extracts 18% VAT from inclusive prices in centimes", () => {
    const t = computeBill([line({ unitPrice: 1180, quantity: 2 }), line({ unitPrice: 500, quantity: 1, taxType: "A" })], { vatRegistered: true });
    expect(t.subtotal).toBe(2860);
    expect(t.total).toBe(2860);
    expect(t.units).toBe(3);
    const b = t.taxes.find((x) => x.code === "B")!;
    expect(b.taxable).toBe(2360);
    expect(b.taxCents).toBe(36000); // 2360 * 18 / 118 = 360.00
    expect(t.taxes.find((x) => x.code === "A")!.taxCents).toBe(0);
    expect(centsToText(t.taxCents)).toBe("360.00");
  });

  it("hides VAT rows for shops that are not VAT registered", () => {
    const t = computeBill([line({ unitPrice: 1000, quantity: 1 })], { vatRegistered: false });
    expect(t.vatShown).toBe(false);
    expect(t.taxes).toEqual([]);
  });

  it("splits a discount across lines without losing a franc and caps it at the subtotal", () => {
    expect(allocateWhole([300, 300, 300], 100)).toEqual([34, 33, 33]);
    expect(allocateWhole([1, 1, 1], 100).reduce((a, b) => a + b, 0)).toBe(3);
    const t = computeBill([line({ unitPrice: 333, quantity: 1 }), line({ unitPrice: 667, quantity: 1 })], { discount: 5000 });
    expect(t.discount).toBe(1000);
    expect(t.total).toBe(0);
  });

  it("drops zero-quantity lines and floors fractional quantities", () => {
    const t = computeBill([line({ unitPrice: 100, quantity: 0 }), line({ unitPrice: 100, quantity: 2.7 })]);
    expect(t.lineCount).toBe(1);
    expect(t.total).toBe(200);
  });

  it("includedTaxCents is 0 for exempt rates and amounts", () => {
    expect(includedTaxCents(1000, 0)).toBe(0);
    expect(includedTaxCents(0, 18)).toBe(0);
    expect(includedTaxCents(118, 18)).toBe(1800);
  });

  it("settles cash with change, credit with an upfront part, and digital methods in full", () => {
    expect(settle(2500, "cash", 5000)).toMatchObject({ paid: 2500, remaining: 0, changeDue: 2500, status: "paid" });
    expect(settle(2500, "cash", null)).toMatchObject({ paid: 2500, changeDue: 0 });
    expect(settle(2500, "credit", 1000)).toMatchObject({ paid: 1000, remaining: 1500, status: "partial" });
    expect(settle(2500, "credit", 0)).toMatchObject({ paid: 0, remaining: 2500, status: "credit" });
    expect(settle(2500, "momo")).toMatchObject({ paid: 2500, remaining: 0, status: "paid" });
  });
});

describe("scan codes", () => {
  it("validates GS1 check digits and expands UPC-E", () => {
    expect(gtinCheckValid("4006381333931")).toBe(true);
    expect(gtinCheckValid("4006381333932")).toBe(false);
    expect(upcEToUpcA("04252614")).toBe("042100005264");
  });

  it("rejects camera misreads with a bad check digit, keeps keyboard shop codes, strips AIM ids", () => {
    expect(normalizeScan("4006381333932", "ean_13")).toBeNull();
    expect(normalizeScan("]E04006381333931", "ean_13")).toBe("4006381333931");
    expect(normalizeScan("12345678", "unknown")).toBe("12345678");
    expect(normalizeScan("\u0002ABC-1\r", "code_128")).toBe("ABC-1");
    expect(normalizeScan("   ", "unknown")).toBeNull();
  });

  it("strips configured scanner prefix and suffix", () => {
    expect(stripAffixes("#123456*", "#", "*")).toBe("123456");
    expect(stripAffixes("123456", "#", "*")).toBe("123456");
  });

  it("needs agreeing frames, then ignores the same item until it leaves the view", () => {
    const g = new ScanGate({ confirmFrames: 2, cooldownMs: 1000, goneMs: 500 });
    expect(g.push(["A"], 0)).toBeNull();
    expect(g.push(["A"], 100)).toBe("A");
    // Held in view: never added again, even after the cooldown.
    for (let t = 200; t <= 3000; t += 100) expect(g.push(["A"], t)).toBeNull();
    // Lifted away, then presented again: a second unit.
    g.empty(3100);
    g.empty(3700);
    expect(g.push(["A"], 3800)).toBeNull();
    expect(g.push(["A"], 3900)).toBe("A");
  });

  it("a different product is accepted straight after another", () => {
    const g = new ScanGate({ confirmFrames: 1 });
    expect(g.push(["A"], 0)).toBe("A");
    expect(g.push(["B"], 50)).toBe("B");
  });
});

describe("ESC/POS", () => {
  it("wraps to the paper's columns and folds to ASCII", () => {
    expect(toAscii("Café – 5×")).toBe("Cafe - 5x");
    for (const l of wrap("A very long product description that needs wrapping", 12)) expect(l.length).toBeLessThanOrEqual(12);
    expect(twoCols("Total", "1,000 FRW", 32)[0]).toHaveLength(32);
  });

  it("starts with ESC @ and ends with a cut when asked", () => {
    const bytes = new EscPos(58).init().line("x").cut().bytes();
    expect(Array.from(bytes.slice(0, 2))).toEqual([0x1b, 0x40]);
    expect(Array.from(bytes.slice(-4))).toEqual([0x1d, 0x56, 66, 3]);
  });
});

function completedBill(over: Partial<PosBill> = {}): PosBill {
  const lines = [line({ name: "Sugar 1kg", unitPrice: 1500, quantity: 2 }), line({ kind: "custom", name: "Repair", note: "zip", unitPrice: 2000, quantity: 1 })];
  const totals = computeBill(lines, { vatRegistered: true });
  return {
    ...emptyBill("owner-1", true),
    status: "completed",
    lines,
    totals,
    invoice_no: "S-261215-ABCD-0001",
    payment: { method: "credit", amount: 2000, reference: null, dueDate: "2026-12-22" },
    customer: { name: "Aline", phone: "+250788000000", id: null },
    paid: 2000,
    remaining: 3000,
    cash_tendered: 2000,
    payment_status: "partial",
    sync: "queued",
    completed_at: "2026-12-15T08:00:00.000Z",
    ...over,
  } as PosBill;
}

describe("receipt model", () => {
  it("builds one model for screen, printer and PDF, with the payment QR only when money is owed", () => {
    const m = buildReceiptModel(completedBill(), { name: "Boutique Aline" }, { paymentQr: { payload: "MOMOPAY:123456", label: "Pay with MoMo" } });
    expect(m.statusLabel).toBe("PART PAID");
    expect(m.remaining).toBe(3000);
    expect(m.qr?.payload).toBe("MOMOPAY:123456");
    expect(m.offline).toBe(true);

    const paid = buildReceiptModel(completedBill({ remaining: 0, paid: 5000, payment_status: "paid", payment: { method: "cash", amount: null, reference: null, dueDate: null } }), { name: "X" }, { paymentQr: { payload: "MOMOPAY:1", label: "" } });
    expect(paid.qr).toBeNull();

    const text = new TextDecoder().decode(buildEscposReceipt(m, { paper: 58, qrMode: "off", cut: true }));
    expect(text).toContain("S-261215-ABCD-0001");
    expect(text).toContain("Repair - zip");
    expect(text).toContain("PART PAID");

    const rd = toReceiptData(m, completedBill());
    expect(rd.total).toBe(5000);
    expect(rd.remaining).toBe(3000);
    expect(rd.lines).toHaveLength(2);
    expect(rd.taxes?.[0]).toMatchObject({ rate: 18 });
  });

  it("refuses to build a receipt for a bill that was not charged", () => {
    expect(() => buildReceiptModel({ ...completedBill(), status: "active" }, { name: "X" })).toThrow();
  });
});

describe("today's metrics (Kigali business day)", () => {
  const now = new Date("2026-12-15T10:00:00.000Z"); // 12:00 Kigali
  it("counts distinct bills, units and compares with yesterday at the same time", () => {
    const rows = [
      { debt_id: "d1", quantity: 2, sale_price: 1000, created_at: "2026-12-15T07:00:00Z" },
      { debt_id: "d1", quantity: 1, sale_price: 500, created_at: "2026-12-15T07:00:00Z" },
      { debt_id: "d2", quantity: 1, sale_price: 1500, created_at: "2026-12-15T09:00:00Z" },
      { debt_id: "y1", quantity: 1, sale_price: 2000, created_at: "2026-12-14T08:00:00Z" },
      { debt_id: "y2", quantity: 1, sale_price: 9999, created_at: "2026-12-14T15:00:00Z" }, // later than now-24h: excluded
    ];
    const m = computeTodayMetrics(rows, [{ id: "q", total: 1000, units: 1, completed_at: "2026-12-15T09:30:00Z" }], now);
    expect(m.total).toBe(5000);
    expect(m.bills).toBe(3);
    expect(m.units).toBe(5);
    expect(m.average).toBe(1667);
    expect(m.previousSameTime).toBe(2000);
    expect(m.changePct).toBe(150);
  });

  it("starts the day at midnight Kigali (22:00 UTC)", () => {
    expect(kigaliDayStart(now).toISOString()).toBe("2026-12-14T22:00:00.000Z");
  });

  it("gives no percentage when yesterday had nothing", () => {
    expect(computeTodayMetrics([], [], now).changePct).toBeNull();
  });
});

describe("visual matching decisions", () => {
  it("ranks by best view per product and never resolves near-ties", () => {
    const refs = [
      { product_id: "a", vector: [1, 0] },
      { product_id: "a", vector: [0.8, 0.6] },
      { product_id: "b", vector: [0, 1] },
    ];
    const r = rank([1, 0], refs);
    expect(r[0]).toEqual({ productId: "a", score: 1 });
    expect(decide(r, 0.86)?.productId).toBe("a");
    expect(decide([{ productId: "a", score: 0.9 }, { productId: "b", score: 0.88 }], 0.86)).toBeNull();
    expect(decide([{ productId: "a", score: 0.8 }], 0.86)).toBeNull();
    expect(cosine([0.6, 0.8], [0.6, 0.8])).toBeCloseTo(1);
  });
});

describe("invoice numbers and the charge flow", () => {
  const ctx = { ownerKey: "owner-1", shopName: "Shop", isCashier: false, cashierName: "Owner", cashierUserId: null, shopId: null };

  beforeEach(async () => {
    await clearPosStoreForTests();
    createSaleOrder.mockReset();
    cloud = true;
  });

  it("numbers invoices per day without repeats, even concurrently", async () => {
    const day = new Date("2026-12-15T10:00:00Z");
    const nos = await Promise.all(Array.from({ length: 20 }, () => nextInvoiceNo("owner-1", day)));
    expect(new Set(nos).size).toBe(20);
    for (const n of nos) expect(n).toMatch(/^S-261215-[2-9A-Z]{4}-\d{4}$/);
    const otherDay = await nextInvoiceNo("owner-1", new Date("2026-12-16T10:00:00Z"));
    expect(otherDay).toMatch(/-0001$/);
  });

  async function activeBill(over: Partial<PosBill> = {}): Promise<PosBill> {
    const b: PosBill = {
      ...emptyBill("owner-1", false),
      lines: [line({ unitPrice: 1000, quantity: 2, productId: "p1" }), line({ kind: "custom", name: "Service", unitPrice: 500, quantity: 1 })],
      payment: { method: "cash", amount: 5000, reference: null, dueDate: null },
      ...over,
    };
    await saveBill(b);
    return b;
  }

  it("sends one sale with the till number, custom lines and change, and freezes the receipt", async () => {
    createSaleOrder.mockResolvedValue({ paid: 2500, remaining: 0, changeDue: 2500, cashTendered: 5000, receiptNumber: "S-x", debt: { id: "debt-1" }, queuedOffline: false });
    const b = await activeBill();
    const [r1, r2] = await Promise.all([chargeBill(b.id, ctx), chargeBill(b.id, ctx)]);
    expect(createSaleOrder).toHaveBeenCalledTimes(1);
    expect(r1.id).toBe(r2.id);
    const input = createSaleOrder.mock.calls[0][0];
    expect(input.amount).toBe(2500);
    expect(input.receiptNumber).toMatch(/^S-\d{6}-/);
    expect(input.payments).toEqual([{ method: "cash", amount: 5000 }]);
    expect(input.changeGiven).toBe(2500);
    expect(input.items[1]).toMatchObject({ inventory_item_id: null, custom: true, item_name: "Service" });
    expect(r1).toMatchObject({ status: "completed", sync: "synced", server_sale_id: "debt-1", payment_status: "paid" });
    // A second tap after completion does not send again.
    await chargeBill(b.id, ctx);
    expect(createSaleOrder).toHaveBeenCalledTimes(1);
  });

  it("keeps the same idempotency key and invoice number when a charge fails and is retried", async () => {
    createSaleOrder.mockRejectedValueOnce(new Error("network down"));
    const b = await activeBill();
    await expect(chargeBill(b.id, ctx)).rejects.toThrow("network down");
    const failed = await getBill("owner-1", b.id);
    expect(failed?.status).toBe("active");
    expect(failed?.last_error).toBe("network down");
    createSaleOrder.mockResolvedValueOnce({ paid: 2500, remaining: 0, changeDue: 0, cashTendered: 2500, receiptNumber: "OFF-1", queuedOffline: true, outboxId: 7 });
    const done = await chargeBill(b.id, ctx);
    const [a, c] = createSaleOrder.mock.calls.map((x) => x[0]);
    expect(c.idempotencyKey).toBe(a.idempotencyKey);
    expect(c.receiptNumber).toBe(a.receiptNumber);
    expect(done).toMatchObject({ sync: "queued", outbox_id: 7, server_sale_id: null });
  });

  it("refuses credit without the customer's name and phone, and short cash", async () => {
    const credit = await activeBill({ payment: { method: "credit", amount: 0, reference: null, dueDate: null } });
    await expect(chargeBill(credit.id, ctx)).rejects.toBeInstanceOf(BillValidationError);
    const short = await activeBill({ payment: { method: "cash", amount: 1000, reference: null, dueDate: null } });
    await expect(chargeBill(short.id, ctx)).rejects.toThrow(/less than the total|ntahagije/);
    expect(createSaleOrder).not.toHaveBeenCalled();
  });

  it("ignores an owner discount for cashiers", async () => {
    createSaleOrder.mockResolvedValue({ paid: 2500, remaining: 0, changeDue: 0, cashTendered: 2500, receiptNumber: "R", queuedOffline: false, debt: { id: "d" } });
    const b = await activeBill({ discount: 1000, payment: { method: "momo", amount: null, reference: "TX1", dueDate: null } });
    await chargeBill(b.id, { ...ctx, isCashier: true, cashierUserId: "u1" });
    const input = createSaleOrder.mock.calls[0][0];
    expect(input.amount).toBe(2500);
    expect(input.discountAmount).toBe(0);
    expect(input.payments).toEqual([{ method: "momo", amount: 2500, referenceNumber: "TX1" }]);
  });

  it("holds and resumes bills without losing the open cart", async () => {
    const first = await activeBill();
    await holdBill("owner-1", first.id, "Table 3");
    const second = await activeBill();
    const resumed = await resumeBill("owner-1", first.id);
    expect(resumed.status).toBe("active");
    expect((await getBill("owner-1", second.id))?.status).toBe("held");
    await expect(resumeBill("other-owner", second.id)).rejects.toBeInstanceOf(BillValidationError);
  });
});

describe("OAuth callback parsing", () => {
  it("reads tokens from the native deep link hash and errors from the query", () => {
    expect(parseOAuthCallback("com.sella.app://auth-callback#access_token=a&refresh_token=r")).toMatchObject({ accessToken: "a", refreshToken: "r" });
    expect(parseOAuthCallback("https://sella.app/auth/callback?error=access_denied&error_description=Cancelled").error).toBe("Cancelled");
    expect(parseOAuthCallback("com.sella.app://auth-callback?code=xyz").code).toBe("xyz");
  });
});
