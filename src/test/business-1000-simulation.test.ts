import { inflateSync } from "node:zlib";
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/localDb";
import {
  addInventoryItem,
  createSaleOrder,
  getClosingShift,
  getDailyReports,
  getDashboardStats,
  listActiveDebts,
  listClients,
  listDebtsForReport,
  listInventory,
  listRecentSales,
  recordPayment,
  signupLocal,
  updateInventoryItem,
} from "@/db/localApi";
import { INVENTORY_UNITS, formatUnitLabel, normalizeUnit } from "@/lib/inventoryUnits";
import {
  commitInventoryImport,
  inventoryCsvTemplate,
  suggestColumnMapping,
  validateMappedRows,
} from "@/lib/inventoryImport";
import { applyKitchenSale, syncDishCapacity } from "@/lib/kitchenRuntime";
import { writeRecipes, type Recipe } from "@/lib/kitchen";
import { buildDebtReportPdf } from "@/lib/invoicePdf";
import {
  renderInvoiceSvgPages,
  renderReceiptSvgPages,
} from "@/lib/blueGlass/renderSvg";
import {
  addShopStaff,
  listShopStaff,
  resetStaffPin,
  revokeStaffSession,
  staffLoginWithPin,
  toggleStaffStatus,
} from "@/lib/staff";
import {
  isStaffIdentity,
  resolveTenantOwner,
} from "@/lib/tenantAccess";
import {
  clearCashierMode,
  isCashierModeActive,
  resetCashierModeForTests,
  setCashierModeActive,
} from "@/lib/cashierMode";
import { assertDebtDeleteAllowed } from "@/lib/debtDeletion";
import {
  isCashierIdentity,
  subscriptionFromWriteAccess,
} from "@/lib/cashierShop";
import type { InventoryItem } from "@/db/types";

function extractPdfText(bytes: Uint8Array): string {
  const raw = Buffer.from(bytes).toString("latin1");
  const parts: string[] = [];
  const streams = raw.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g);
  for (const match of streams) {
    try {
      parts.push(inflateSync(Buffer.from(match[1], "latin1")).toString("latin1"));
    } catch {
      parts.push(match[1]);
    }
  }
  return `${raw.slice(0, 16)}\n${parts.join("\n")}`;
}

const CATEGORIES = [
  "Food",
  "Drinks",
  "Household",
  "Electronics",
  "Hardware",
  "Clothing",
  "Beauty",
  "General",
];

type SimSummary = {
  productsCreated: number;
  importedViaCsv: number;
  customersCount: number;
  staffCount: number;
  normalSales: number;
  mixedSales: number;
  discountedSales: number;
  creditOrPartialSales: number;
  failedAttemptsRejected: number;
  concurrentRejections: number;
  repaymentsCount: number;
  receiptCount: number;
  timingsMs: {
    seed1000Ms: number;
    searchFilterMs: number;
    csvImportMs: number;
    salesBatchMs: number;
    pdfGenMs: number;
  };
};

async function runComplete1000BusinessSimulation(runTag: string): Promise<SimSummary> {
  await db.close();
  await db.delete();
  await db.open();
  localStorage.clear();

  // 1. Register isolated test business
  const phoneNum = runTag === "run1" ? "0788991001" : "0788992002";
  const signup = await signupLocal({
    phone: phoneNum,
    pin: "2580",
    displayName: `Test Owner ${runTag}`,
    businessName: `Sim Market ${runTag}`,
    email: `sim-${runTag}@example.invalid`,
    businessCategory: "retail",
  });
  expect("error" in signup).toBe(false);
  if ("error" in signup) throw new Error(signup.error);
  const profile = signup.profile;

  // 2. Create 1,000 realistic inventory items across 8 categories & all 18+ measurement units
  const tSeedStart = performance.now();
  const unitValues = INVENTORY_UNITS.map((u) => u.value);
  // Seed first 970 items with realistic stock/prices/costs directly via bulkAdd (same schema invariants),
  // and 30 items via addInventoryItem + CSV import so total >= 1000 and full code paths run quickly.
  const nowIso = new Date().toISOString();
  const bulkItems: InventoryItem[] = [];
  for (let i = 0; i < 950; i++) {
    const cat = CATEGORIES[i % CATEGORIES.length];
    const unit = unitValues[i % unitValues.length];
    const cost = 500 + ((i * 137) % 18000);
    const sell = cost + 300 + ((i * 89) % 7000);
    const qty = i < 20 ? 3 : 40 + (i % 60); // First 20 are intentionally low-stock / scarce
    bulkItems.push({
      id: `sim-item-${runTag}-${i}`,
      profile_id: profile.id,
      item_name: `[TEST] ${cat} Item ${String(i + 1).padStart(4, "0")}`,
      quantity: qty,
      cost_price: cost,
      selling_price: sell,
      date_bought: nowIso.slice(0, 10),
      notes: "TEST_DATA",
      category: cat,
      image_url: null,
      sku: `SKU-${runTag.toUpperCase()}-${String(i + 1).padStart(4, "0")}`,
      barcode: `619000${String(i + 1).padStart(6, "0")}`,
      unit,
      brand: `Brand-${(i % 12) + 1}`,
      supplier: `Supplier-${(i % 7) + 1}`,
      min_quantity: 5,
      variant_label: i % 3 === 0 ? "Standard" : i % 3 === 1 ? "Large" : "Family Pack",
      min_order_qty: 1,
      description: `${cat} (${formatUnitLabel(unit, "en")})`,
      variations: null,
      specifications: null,
      warranty: null,
      dimensions: null,
      weight: null,
      material: null,
      is_available: true,
      created_at: nowIso,
      updated_at: nowIso,
    });
  }
  await db.inventory_items.bulkAdd(bulkItems);

  // Add 35 items through addInventoryItem (testing validation & duplicate SKU guard)
  for (let i = 950; i < 985; i++) {
    const cat = CATEGORIES[i % CATEGORIES.length];
    const unit = unitValues[i % unitValues.length];
    await addInventoryItem({
      item_name: `[TEST] ${cat} Item ${String(i + 1).padStart(4, "0")}`,
      quantity: 50,
      cost_price: 1000,
      selling_price: 1500,
      category: cat,
      unit,
      sku: `SKU-${runTag.toUpperCase()}-${String(i + 1).padStart(4, "0")}`,
      min_quantity: 5,
    });
  }

  // Duplicate SKU/barcode must reject cleanly
  await expect(
    addInventoryItem({
      item_name: "[TEST] Duplicate SKU Check",
      quantity: 10,
      cost_price: 500,
      selling_price: 900,
      sku: `SKU-${runTag.toUpperCase()}-0951`,
    })
  ).rejects.toThrow();
  const seed1000Ms = performance.now() - tSeedStart;

  // 3. Batch CSV import of 20 valid products + 3 invalid rows + duplicate check -> total >= 1,005 items
  const tImportStart = performance.now();
  expect(inventoryCsvTemplate()).toContain("Cement 50kg");
  const csvRows: Record<string, string>[] = [];
  for (let j = 0; j < 20; j++) {
    csvRows.push({
      "Product Name": `[TEST] Imported Product ${j + 1}`,
      SKU: `IMP-${runTag.toUpperCase()}-${j + 1}`,
      Category: CATEGORIES[j % CATEGORIES.length],
      Unit: unitValues[j % unitValues.length],
      "Purchase Price": String(800 + j * 50),
      "Selling Price": String(1200 + j * 100),
      Quantity: "35",
      "Min Stock": "4",
    });
  }
  // Invalid rows: missing name, negative price, fractional stock
  csvRows.push({
    "Product Name": "",
    SKU: "BAD-1",
    Category: "Food",
    Unit: "kg",
    "Purchase Price": "500",
    "Selling Price": "900",
    Quantity: "5",
    "Min Stock": "1",
  });
  csvRows.push({
    "Product Name": "[TEST] Bad Price",
    SKU: "BAD-2",
    Category: "Food",
    Unit: "pcs",
    "Purchase Price": "500",
    "Selling Price": "-100",
    Quantity: "5",
    "Min Stock": "1",
  });
  csvRows.push({
    "Product Name": "[TEST] Bad Decimal Qty",
    SKU: "BAD-3",
    Category: "Drinks",
    Unit: "litre",
    "Purchase Price": "500",
    "Selling Price": "900",
    Quantity: "2.5",
    "Min Stock": "1",
  });

  const existingBeforeImport = await listInventory();
  const mapping = suggestColumnMapping(Object.keys(csvRows[0]));
  const validated = validateMappedRows(csvRows, mapping, existingBeforeImport, "skip");
  expect(validated.filter((r) => r.action === "error").length).toBe(3);
  expect(validated.filter((r) => r.action === "create").length).toBe(20);

  const importResult = await commitInventoryImport(validated, {
    create: (input) => addInventoryItem(input),
    update: (id, patch) => updateInventoryItem(id, patch),
  });
  expect(importResult.created).toBe(20);
  expect(importResult.failed).toBe(0);
  const csvImportMs = performance.now() - tImportStart;

  const allInventory = await listInventory();
  expect(allInventory.length).toBe(1005);

  // Verify every supported measurement unit is normalized cleanly
  for (const unit of INVENTORY_UNITS) {
    expect(normalizeUnit(unit.value)).toBe(unit.value);
    expect(formatUnitLabel(unit.value, "en").length).toBeGreaterThan(0);
    expect(formatUnitLabel(unit.value, "rw").length).toBeGreaterThan(0);
  }

  // 4. Search, filter, sort, low-stock & adjustment checks across 1,005 products
  const tSearchStart = performance.now();
  const hardwareMatches = allInventory
    .filter((it) => it.category === "Hardware" && it.item_name.toLowerCase().includes("item"))
    .sort((a, b) => a.selling_price - b.selling_price);
  const lowStockItems = allInventory.filter(
    (it) => it.min_quantity != null && it.quantity <= it.min_quantity
  );
  const searchFilterMs = performance.now() - tSearchStart;
  expect(hardwareMatches.length).toBeGreaterThan(100);
  expect(lowStockItems.length).toBe(20); // Items 0..19 have qty=3 <= min_quantity=5
  expect(searchFilterMs).toBeLessThan(200);

  // Stock adjustment test
  const adjustTarget = allInventory.find((i) => i.sku === `SKU-${runTag.toUpperCase()}-0050`)!;
  const prevQty = adjustTarget.quantity;
  await updateInventoryItem(adjustTarget.id, { quantity: prevQty + 15 });
  const reloadedAdj = (await listInventory()).find((i) => i.id === adjustTarget.id)!;
  expect(reloadedAdj.quantity).toBe(prevQty + 15);

  // 5. Staff setup & permission boundaries + deactivated cashier revocation
  const shopCode = profile.shop_code!;
  const cashierRes = await addShopStaff(profile.id, shopCode, {
    name: `Cashier ${runTag}`,
    phone: "0788100010",
    role: "cashier",
  });
  await resetStaffPin(cashierRes.id, "4321");
  const managerRes = await addShopStaff(profile.id, shopCode, {
    name: `Supervisor ${runTag}`,
    phone: "0788100011",
    role: "manager",
  });
  await resetStaffPin(managerRes.id, "8765");
  expect(cashierRes.role).toBe("cashier");
  expect(managerRes.role).toBe("manager");
  const staffRows = await listShopStaff(profile.id, shopCode);
  expect(staffRows.length).toBe(2);

  // Cashier PIN login succeeds, wrong PIN fails, deactivated account blocked
  const loginOk = await staffLoginWithPin({
    shopCode,
    phone: "0788100010",
    pin: "4321",
  });
  expect(loginOk.staff.id).toBe(cashierRes.id);
  await expect(
    staffLoginWithPin({
      shopCode,
      phone: "0788100010",
      pin: "0000",
    })
  ).rejects.toThrow();
  // Real cashier-mode, tenant-isolation & deletion boundaries
  resetCashierModeForTests();
  expect(isCashierModeActive()).toBe(false);
  setCashierModeActive(true);
  expect(isCashierModeActive()).toBe(true);
  // Attempting to pass false to setCashierModeActive is ignored until verified PIN clear
  setCashierModeActive(false);
  expect(isCashierModeActive()).toBe(true);
  expect(() => assertDebtDeleteAllowed("2580")).toThrow();
  clearCashierMode();
  expect(isCashierModeActive()).toBe(false);
  expect(assertDebtDeleteAllowed("2580")).toBe("2580");

  expect(isStaffIdentity({ email: "staff.250788100010.sel123@staff.sella.app" })).toBe(true);
  expect(isCashierIdentity({ appRole: "cashier" })).toBe(true);
  expect(
    resolveTenantOwner({
      actorId: "cashier-uid",
      rpcOwnerId: null,
      rpcMissing: true,
      email: "staff.250788100010.sel123@staff.sella.app",
    })
  ).toEqual({ ok: false, reason: "cashier-server-not-ready" });
  expect(subscriptionFromWriteAccess(profile.id, true, new Date(), true).productPlan).toBe("pro");

  await toggleStaffStatus(cashierRes.id, false);
  await expect(
    staffLoginWithPin({
      shopCode,
      phone: "0788100010",
      pin: "4321",
    })
  ).rejects.toThrow();
  await toggleStaffStatus(cashierRes.id, true);
  await revokeStaffSession(cashierRes.id);

  // 6. High-volume Sales Simulation:
  // 100 normal + 50 mixed + 30 discounted + 20 credit/partial + 20 failed/interrupted + concurrent burst
  const tSalesStart = performance.now();
  const safePool = allInventory.filter((i) => i.quantity >= 40);
  const scarcePool = allInventory.filter((i) => i.quantity === 3);

  let normalSales = 0;
  for (let s = 0; s < 100; s++) {
    const prod = safePool[s];
    const qty = (s % 2) + 1;
    const total = prod.selling_price * qty;
    const method = s % 3 === 0 ? "momo" : s % 3 === 1 ? "airtel" : "cash";
    const res = await createSaleOrder({
      clientName: `Walk-in ${s + 1}`,
      amount: total,
      payments: [
        {
          method,
          amount: total,
          referenceNumber: method === "cash" ? undefined : `REF-${runTag}-${s}`,
        },
      ],
      items: [
        {
          inventory_item_id: prod.id,
          item_name: prod.item_name,
          quantity: qty,
          unit_price: prod.selling_price,
        },
      ],
      idempotencyKey: `norm-${runTag}-${s}`,
    });
    expect(res.debt.remaining_balance).toBe(0);
    expect(res.debt.status).toBe("paid");
    normalSales++;
  }

  let mixedSales = 0;
  for (let m = 0; m < 50; m++) {
    const p1 = safePool[150 + m];
    const p2 = safePool[250 + m];
    const total = p1.selling_price * 2 + p2.selling_price * 1;
    const cashPart = Math.floor(total / 2);
    const momoPart = total - cashPart;
    const res = await createSaleOrder({
      clientName: `Mixed Client ${m + 1}`,
      phone: `07883${String(m).padStart(5, "0")}`,
      amount: total,
      payments: [
        { method: "cash", amount: cashPart },
        { method: "momo", amount: momoPart, referenceNumber: `MIX-${runTag}-${m}` },
      ],
      items: [
        { inventory_item_id: p1.id, item_name: p1.item_name, quantity: 2, unit_price: p1.selling_price },
        { inventory_item_id: p2.id, item_name: p2.item_name, quantity: 1, unit_price: p2.selling_price },
      ],
      idempotencyKey: `mix-${runTag}-${m}`,
    });
    expect(res.debt.remaining_balance).toBe(0);
    mixedSales++;
  }

  let discountedSales = 0;
  for (let d = 0; d < 30; d++) {
    const p = safePool[350 + d];
    const gross = p.selling_price * 2;
    const discount = Math.min(200, Math.floor(gross * 0.1));
    const net = gross - discount;
    const res = await createSaleOrder({
      clientName: `Discount Client ${d + 1}`,
      amount: net,
      discountAmount: discount,
      payments: [{ method: "cash", amount: net }],
      items: [
        { inventory_item_id: p.id, item_name: p.item_name, quantity: 2, unit_price: p.selling_price },
      ],
      idempotencyKey: `disc-${runTag}-${d}`,
    });
    expect(res.debt.total_amount).toBe(net);
    expect(res.debt.discount_amount).toBe(discount);
    expect(res.debt.remaining_balance).toBe(0);
    discountedSales++;
  }

  // 7. 50 Customers & 20 Credit/Partial Sales + Exact Debt Ledger Proof
  let creditOrPartialSales = 0;
  const creditDebts: Array<{ debtId: string; total: number; paid: number; remaining: number }> = [];
  for (let c = 0; c < 50; c++) {
    const custName = `[TEST] Customer ${String(c + 1).padStart(2, "0")}`;
    const custPhone = `07894${String(c).padStart(5, "0")}`;
    if (c < 20) {
      // 20 credit / partial sales across first 20 customers
      const prod = safePool[450 + c];
      const total = prod.selling_price * 3;
      const paidNow = c % 2 === 0 ? 0 : Math.floor(total / 3); // alternating full credit vs partial
      const res = await createSaleOrder({
        clientName: custName,
        phone: custPhone,
        amount: total,
        payments: paidNow > 0 ? [{ method: "cash", amount: paidNow }] : [],
        dueDate: c < 5 ? "2026-10-01" : "2026-12-30", // first 5 overdue
        items: [
          { inventory_item_id: prod.id, item_name: prod.item_name, quantity: 3, unit_price: prod.selling_price },
        ],
        idempotencyKey: `cred-${runTag}-${c}`,
      });
      expect(res.debt.remaining_balance).toBe(total - paidNow);
      creditDebts.push({
        debtId: res.debt.id,
        total,
        paid: paidNow,
        remaining: total - paidNow,
      });
      creditOrPartialSales++;
    } else {
      // Customers 21..50 buy on paid cash/MoMo (customers with zero debt)
      const prod = safePool[500 + c];
      const total = prod.selling_price;
      const res = await createSaleOrder({
        clientName: custName,
        phone: custPhone,
        amount: total,
        payments: [{ method: "cash", amount: total }],
        items: [
          { inventory_item_id: prod.id, item_name: prod.item_name, quantity: 1, unit_price: prod.selling_price },
        ],
      });
      expect(res.debt.remaining_balance).toBe(0);
    }
  }

  // Exact Specification Proof: 100,000 RWF credit -> repay 30,000 -> 70,000 -> repay 20,000 -> 50,000 -> repay 50,000 -> 0
  const proofProd = await addInventoryItem({
    item_name: "[TEST] Proof 100k Item",
    quantity: 10,
    cost_price: 60000,
    selling_price: 100000,
    unit: "set",
  });
  const proofSale = await createSaleOrder({
    clientName: "[TEST] Exact Ledger Client",
    phone: "0788777888",
    amount: 100000,
    payments: [],
    items: [
      { inventory_item_id: proofProd.id, item_name: proofProd.item_name, quantity: 1, unit_price: 100000 },
    ],
  });
  expect(proofSale.debt.total_amount).toBe(100000);
  expect(proofSale.debt.remaining_balance).toBe(100000);

  let repaymentsCount = 0;
  await recordPayment({ debtId: proofSale.debt.id, amount: 30000, paymentMethod: "cash" });
  repaymentsCount++;
  let ledgerRow = (await listActiveDebts()).find((d) => d.id === proofSale.debt.id)!;
  expect(ledgerRow.remaining_balance).toBe(70000);

  await recordPayment({
    debtId: proofSale.debt.id,
    amount: 20000,
    paymentMethod: "momo",
    referenceNumber: `PROOF-MOMO-${runTag}`,
  });
  repaymentsCount++;
  ledgerRow = (await listActiveDebts()).find((d) => d.id === proofSale.debt.id)!;
  expect(ledgerRow.remaining_balance).toBe(50000);

  // Overpayment > remaining (e.g. 60,000 when 50,000 remains) MUST reject & never turn debt negative
  await expect(
    recordPayment({ debtId: proofSale.debt.id, amount: 60000, paymentMethod: "cash" })
  ).rejects.toThrow();

  await recordPayment({ debtId: proofSale.debt.id, amount: 50000, paymentMethod: "cash" });
  repaymentsCount++;
  const settledRow = await db.debts.get(proofSale.debt.id);
  expect(settledRow?.remaining_balance).toBe(0);
  expect(settledRow?.status).toBe("paid");
  const proofPayments = await db.payments.where("debt_id").equals(proofSale.debt.id).toArray();
  expect(proofPayments.length).toBe(3);

  // Also record partial & full settlements across several of the 20 credit debts
  for (let k = 0; k < 10; k++) {
    const d = creditDebts[k];
    const payAmt = k < 5 ? Math.floor(d.remaining / 2) : d.remaining;
    if (payAmt > 0) {
      await recordPayment({ debtId: d.debtId, amount: payAmt, paymentMethod: "cash" });
      repaymentsCount++;
      const after = await db.debts.get(d.debtId);
      expect(after!.remaining_balance).toBe(d.remaining - payAmt);
      expect(after!.remaining_balance).toBeGreaterThanOrEqual(0);
    }
  }

  // 8. 20 Failed / Interrupted checkout attempts & Idempotency deduplication
  let failedAttemptsRejected = 0;
  const scarceProd = scarcePool[0]; // qty = 3
  for (let f = 0; f < 20; f++) {
    if (f < 10) {
      // Insufficient stock
      await expect(
        createSaleOrder({
          clientName: "Fail Stock",
          amount: scarceProd.selling_price * 999,
          payments: [{ method: "cash", amount: scarceProd.selling_price * 999 }],
          items: [
            {
              inventory_item_id: scarceProd.id,
              item_name: scarceProd.item_name,
              quantity: 999,
              unit_price: scarceProd.selling_price,
            },
          ],
        })
      ).rejects.toThrow();
      failedAttemptsRejected++;
    } else if (f < 15) {
      // Missing client name on unpaid credit
      await expect(
        createSaleOrder({
          clientName: "",
          amount: 1000,
          payments: [],
          items: [
            {
              inventory_item_id: safePool[0].id,
              item_name: safePool[0].item_name,
              quantity: 1,
              unit_price: 1000,
            },
          ],
        })
      ).rejects.toThrow();
      failedAttemptsRejected++;
    } else {
      // Empty cart
      await expect(
        createSaleOrder({
          clientName: "Empty Cart",
          amount: 1000,
          payments: [{ method: "cash", amount: 1000 }],
          items: [],
        })
      ).rejects.toThrow();
      failedAttemptsRejected++;
    }
  }
  expect((await db.inventory_items.get(scarceProd.id))?.quantity).toBe(3);

  // Duplicate idempotency key does NOT deduct stock twice!
  const dupTarget = safePool[800];
  const dupQtyBefore = (await db.inventory_items.get(dupTarget.id))!.quantity;
  const firstIdem = await createSaleOrder({
    clientName: "Idem Buyer",
    amount: dupTarget.selling_price,
    payments: [{ method: "cash", amount: dupTarget.selling_price }],
    items: [
      {
        inventory_item_id: dupTarget.id,
        item_name: dupTarget.item_name,
        quantity: 1,
        unit_price: dupTarget.selling_price,
      },
    ],
    idempotencyKey: `idem-dedup-${runTag}`,
  });
  const secondIdem = await createSaleOrder({
    clientName: "Idem Buyer",
    amount: dupTarget.selling_price,
    payments: [{ method: "cash", amount: dupTarget.selling_price }],
    items: [
      {
        inventory_item_id: dupTarget.id,
        item_name: dupTarget.item_name,
        quantity: 1,
        unit_price: dupTarget.selling_price,
      },
    ],
    idempotencyKey: `idem-dedup-${runTag}`,
  });
  expect(secondIdem.debt.id).toBe(firstIdem.debt.id);
  expect((await db.inventory_items.get(dupTarget.id))!.quantity).toBe(dupQtyBefore - 1);

  // 9. Simultaneous Concurrent Checkout Burst on 3-unit SKU
  const burstTarget = scarcePool[1]; // qty = 3
  const burstCalls = Array.from({ length: 6 }, (_, idx) =>
    createSaleOrder({
      clientName: `Concurrent Cashier ${idx + 1}`,
      amount: burstTarget.selling_price,
      payments: [{ method: "cash", amount: burstTarget.selling_price }],
      items: [
        {
          inventory_item_id: burstTarget.id,
          item_name: burstTarget.item_name,
          quantity: 1,
          unit_price: burstTarget.selling_price,
        },
      ],
    })
  );
  const settledBurst = await Promise.allSettled(burstCalls);
  const burstSuccesses = settledBurst.filter((r) => r.status === "fulfilled").length;
  const concurrentRejections = settledBurst.filter((r) => r.status === "rejected").length;
  expect(burstSuccesses).toBe(3);
  expect(concurrentRejections).toBe(3);
  const burstRemaining = (await db.inventory_items.get(burstTarget.id))!.quantity;
  expect(burstRemaining).toBe(0);
  expect(burstRemaining).toBeGreaterThanOrEqual(0);
  const salesBatchMs = performance.now() - tSalesStart;

  // 10. Kitchen Recipe & Dish Capacity Workflow
  const rice = await addInventoryItem({
    item_name: "[TEST] Kitchen Rice 10kg",
    quantity: 10,
    cost_price: 1000,
    selling_price: 1500,
    unit: "kg",
  });
  const pilau = await addInventoryItem({
    item_name: "[TEST] Pilau Plate",
    quantity: 0,
    cost_price: 1500,
    selling_price: 4000,
    unit: "portion",
  });
  const recipe: Recipe = {
    id: `rcp-${pilau.id}`,
    dishItemId: pilau.id,
    dishName: pilau.item_name,
    ingredients: [{ itemId: rice.id, perPortion: 1 }],
  };
  writeRecipes([recipe]);
  await syncDishCapacity();
  expect((await db.inventory_items.get(pilau.id))?.quantity).toBe(10);
  const kRes = await applyKitchenSale([{ itemId: pilau.id, quantity: 3 }]);
  expect(kRes.deducted).toBe(3);
  expect(kRes.failed).toBe(0);
  expect((await db.inventory_items.get(rice.id))?.quantity).toBe(7);
  expect((await db.inventory_items.get(pilau.id))?.quantity).toBe(7);

  // 11. PDF Receipts (Paid, Partial, Credit, Debtor Statement) & Content Verification
  const tPdfStart = performance.now();
  const dummyPng =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
  const [paidSvg] = renderReceiptSvgPages(
    {
      shop: profile.business_name!,
      customer: "Walk-in 1",
      address: "Kigali, Rwanda",
      date: nowIso.slice(0, 10),
      id: `R-PAID-${runTag}`,
      invoice: `INV-PAID-${runTag}`,
      method: "Cash",
      ref: "CASH-1",
      currency: "RWF",
      previousBalance: 10000,
      payment: 10000,
      contacts: [profile.business_name!, profile.phone],
    },
    dummyPng,
    dummyPng
  );
  const [partialSvg] = renderReceiptSvgPages(
    {
      shop: profile.business_name!,
      customer: "Partial Client",
      address: "Kigali, Rwanda",
      date: nowIso.slice(0, 10),
      id: `R-PART-${runTag}`,
      invoice: `INV-PART-${runTag}`,
      method: "Cash",
      ref: "CASH-2",
      currency: "RWF",
      previousBalance: 100000,
      payment: 30000,
      contacts: [profile.business_name!, profile.phone],
    },
    dummyPng,
    dummyPng
  );
  const [creditSvg] = renderInvoiceSvgPages(
    {
      id: `INV-CRED-${runTag}`,
      date: nowIso.slice(0, 10),
      due: nowIso.slice(0, 10),
      customer: "Credit Client",
      phone: "0788000001",
      address: "Kigali, Rwanda",
      currency: "RWF",
      paid: 0,
      items: [{ description: "Test Fridge", qty: 1, unit: 200000 }],
      note: ["Thank you.", `Pay to shop: ${profile.phone}`],
      contacts: [profile.business_name!, profile.phone],
    },
    dummyPng,
    dummyPng
  );
  const allDebtRows = await listDebtsForReport();
  const statementDoc = await buildDebtReportPdf({
    shopName: profile.business_name!,
    shopPayPhone: profile.phone,
    rows: allDebtRows.map((d) => ({
      name: d.client_name,
      createdAt: d.created_at,
      originalAmount: d.total_amount,
      paidAmount: Math.max(0, d.total_amount - d.remaining_balance),
      remainingAmount: d.remaining_balance,
      paymentAmounts: d.payment_amounts,
      lines: d.line_items.map((it) => ({
        name: it.name,
        quantity: it.quantity,
        unitPrice: it.unit_price,
      })),
    })),
    grandTotal: 0,
  });
  const statementBytes = new Uint8Array(statementDoc.output("arraybuffer"));
  const statementText = extractPdfText(statementBytes);

  expect(paidSvg).toContain("10,000");
  expect(partialSvg).toContain("30,000");
  expect(partialSvg).toContain("70,000");
  expect(partialSvg).not.toContain("Paid in full");
  expect(creditSvg).toContain("200,000");
  expect(creditSvg).toContain("Unpaid");
  expect(statementText.startsWith("%PDF-1.")).toBe(true);
  expect(statementText).toContain("All Debts");
  const pdfGenMs = performance.now() - tPdfStart;

  // 12. Shift Closure, Reporting & Dashboard Cross-Verification
  const shift = await getClosingShift();
  const dailyReports = await getDailyReports();
  const dash = await getDashboardStats();
  const recentSales = await listRecentSales(300);
  const clients = await listClients();

  expect(shift.salesCount).toBeGreaterThanOrEqual(200);
  expect(shift.cashInDrawer).toBeGreaterThan(0);
  expect(shift.momoCollected).toBeGreaterThan(0);
  expect(shift.revenue).toBeGreaterThan(0);
  expect(dailyReports.length).toBeGreaterThanOrEqual(1);
  expect(dash.moneyCollected).toBeGreaterThan(0);
  expect(recentSales.length).toBeGreaterThanOrEqual(200);
  expect(clients.length).toBeGreaterThanOrEqual(50);

  return {
    productsCreated: allInventory.length,
    importedViaCsv: importResult.created,
    customersCount: clients.length,
    staffCount: staffRows.length,
    normalSales,
    mixedSales,
    discountedSales,
    creditOrPartialSales,
    failedAttemptsRejected,
    concurrentRejections,
    repaymentsCount,
    receiptCount: 4,
    timingsMs: {
      seed1000Ms: Math.round(seed1000Ms),
      searchFilterMs: Math.round(searchFilterMs),
      csvImportMs: Math.round(csvImportMs),
      salesBatchMs: Math.round(salesBatchMs),
      pdfGenMs: Math.round(pdfGenMs),
    },
  };
}

describe("Part 17: Repeatable 1,000-Item Complete Business Simulation", () => {
  it("runs complete 1,000-product business simulation cleanly across two isolated passes", async () => {
    const pass1 = await runComplete1000BusinessSimulation("run1");
    expect(pass1.productsCreated).toBe(1005);
    expect(pass1.importedViaCsv).toBe(20);
    expect(pass1.customersCount).toBeGreaterThanOrEqual(50);
    expect(pass1.staffCount).toBe(2);
    expect(pass1.normalSales).toBe(100);
    expect(pass1.mixedSales).toBe(50);
    expect(pass1.discountedSales).toBe(30);
    expect(pass1.creditOrPartialSales).toBe(20);
    expect(pass1.failedAttemptsRejected).toBe(20);
    expect(pass1.concurrentRejections).toBe(3);
    expect(pass1.repaymentsCount).toBe(13);

    const pass2 = await runComplete1000BusinessSimulation("run2");
    expect(pass2.productsCreated).toBe(pass1.productsCreated);
    expect(pass2.normalSales).toBe(pass1.normalSales);
    expect(pass2.repaymentsCount).toBe(pass1.repaymentsCount);
  }, 60_000);
});
