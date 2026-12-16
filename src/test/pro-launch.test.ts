import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import enLocale from "@/i18n/locales/en.json";
import rwLocale from "@/i18n/locales/rw.json";
import catalogue from "@/i18n/catalogue.json";
import { publicRows } from "@/i18n/publicCopy";
import {
  NORMAL_FEATURES,
  PLAN_LIMITS,
  PRO_EXTRAS,
  PRO_FEATURES,
  UNLIMITED,
  isProFeature,
  planCopy,
} from "@/lib/planCatalog";
import { commercialPlans, proFeatureList } from "@/lib/plans";
import { buildDebtReminderText, dueContext, formatReminderAmount } from "@/lib/debtReminderText";
import { buildClosingShift } from "@/lib/closingShift";
import {
  dishCapacity,
  planDeduction,
  sanitizeRecipes,
  KITCHEN_UNIT_VALUES,
  type Recipe,
} from "@/lib/kitchen";
import { INVENTORY_UNITS, normalizeUnit } from "@/lib/inventoryUnits";
import { isSlowMover, slowMoverCutoffIso } from "@/lib/slowMovers";
import { stampInnerMarkup, stampPdfHeight, STAMP_COLORS } from "@/lib/receiptStamp";
import { buildEbmCopyText, ebmShouldOffer, sanitizeEbmPrefs, saveBuyerTin } from "@/lib/ebm";
import { sanitizeBranding, wrapLines } from "@/lib/receiptBranding";
import { whatsAppChatUrl } from "@/lib/whatsappPdfShare";
import type { ReceiptData } from "@/lib/receipt";
import { isStoreBuild } from "@/lib/platform";

afterEach(() => vi.unstubAllEnvs());

describe("Normal vs Pro single source of truth", () => {
  it("lists the Normal features (RRA EBM included) and the Pro features, in both languages", () => {
    expect(NORMAL_FEATURES.map((f) => f.id)).toEqual([
      "offline_pos",
      "whatsapp_pdf_receipt",
      "whatsapp_ideni_reminder",
      "stock_tracking",
      "standard_receipts",
      "rra_ebm",
      "bilingual_ui",
    ]);
    expect(PRO_FEATURES.map((f) => f.id)).toEqual([
      "branded_receipts",
      "multi_cashier_pin",
      "kitchen_recipes",
      "net_profit_closing",
    ]);
    for (const f of [...NORMAL_FEATURES, ...PRO_FEATURES, ...PRO_EXTRAS]) {
      expect(f.en.length).toBeGreaterThan(10);
      expect(f.rw.length).toBeGreaterThan(10);
      expect(planCopy(f, "rw")).toBe(f.rw);
      expect(planCopy(f, "en")).toBe(f.en);
    }
    expect(isProFeature("kitchen_recipes")).toBe(true);
    expect(isProFeature("offline_pos")).toBe(false);
  });

  it("gives Pro unlimited staff PINs and Normal one cashier", () => {
    expect(PLAN_LIMITS.normal.cashiers).toBe(1);
    expect(PLAN_LIMITS.pro.cashiers).toBe(UNLIMITED);
  });

  it("feeds the plan text from the same catalog", () => {
    const plans = commercialPlans();
    expect(plans.find((p) => p.id === "normal")?.features).toEqual(NORMAL_FEATURES.map((f) => f.en));
    const pro = proFeatureList();
    expect(pro[0]).toMatch(/Everything in Normal/i);
    expect(pro).toHaveLength(1 + PRO_FEATURES.length + PRO_EXTRAS.length);
    expect(pro.join(" ")).toMatch(/unlimited/i);
  });

  it("mirrors the limits in the edge-function copy", async () => {
    const { readFileSync } = await import("node:fs");
    const edge = readFileSync("supabase/functions/_shared/planCatalog.ts", "utf8");
    expect(edge).toContain("UNLIMITED");
    expect(edge).toMatch(/pro:\s*\{\s*shops:\s*3,\s*cashiers:\s*UNLIMITED/);
    expect(edge).toMatch(/normal:\s*\{\s*shops:\s*1,\s*cashiers:\s*1/);
  });
});

describe("English and Kinyarwanda stay complete", () => {
  it("has the same keys and the same placeholders in en and rw", () => {
    expect(Object.keys(enLocale).sort()).toEqual(Object.keys(rwLocale).sort());
    const holes = (s: string) => (s.match(/\{[a-zA-Z]+\}/g) || []).sort().join(",");
    for (const key of Object.keys(enLocale) as Array<keyof typeof enLocale>) {
      expect((enLocale[key] as string).trim(), `en ${key}`).not.toBe("");
      expect((rwLocale[key] as string).trim(), `rw ${key}`).not.toBe("");
      expect(holes(rwLocale[key] as string), `placeholders ${key}`).toBe(holes(enLocale[key] as string));
    }
  });

  it("never leaves a catalogue or public row without en and rw", () => {
    const rows = { ...(catalogue as Record<string, { en?: string; rw?: string }>), ...publicRows } as Record<
      string,
      { en?: string; rw?: string }
    >;
    for (const [id, row] of Object.entries(rows)) {
      expect(row.en?.trim(), `en ${id}`).toBeTruthy();
      expect(row.rw?.trim(), `rw ${id}`).toBeTruthy();
    }
  });
});

describe("WhatsApp Ideni reminder text", () => {
  const base = {
    customerName: "Mukamana",
    shopName: "Duka Kigali",
    amount: 12500,
    payPhone: "0788123456",
    createdAt: "2026-11-20T08:00:00Z",
    now: new Date("2026-12-02T10:00:00Z"),
  };

  it("writes Kinyarwanda with the exact balance, due context and shop", () => {
    const text = buildDebtReminderText({ ...base, language: "rw", dueDate: "2026-11-28" });
    expect(text).toContain("Muraho neza Mukamana");
    expect(text).toContain("Duka Kigali");
    expect(text).toContain("12,500 RWF");
    expect(text).toContain("hashize iminsi 4");
    expect(text).toContain("0788123456");
    expect(text).not.toMatch(/\bPDF\b/);
  });

  it("writes English and handles upcoming, today and no due date", () => {
    expect(buildDebtReminderText({ ...base, language: "en", dueDate: "2026-12-10" })).toContain("due by 10 Dec 2026");
    expect(buildDebtReminderText({ ...base, language: "en", dueDate: "2026-12-02" })).toContain("due today");
    const since = buildDebtReminderText({ ...base, language: "en", dueDate: null });
    expect(since).toContain("open since 20 Nov 2026");
    expect(since).toContain("12,500 RWF");
    expect(since).toContain("Duka Kigali");
  });

  it("falls back to English for languages without a quick reminder and drops a missing pay line", () => {
    expect(buildDebtReminderText({ ...base, language: "fr", dueDate: null })).toContain("Hello Mukamana");
    expect(buildDebtReminderText({ ...base, language: "rw", dueDate: null, payPhone: "—" })).toContain("MoMo");
    expect(dueContext({ ...base, language: "rw", dueDate: "2026-11-29" })).toMatchObject({ kind: "overdue", days: 3 });
    expect(formatReminderAmount(1000)).toBe("1,000 RWF");
  });

  it("opens WhatsApp with the text already typed", () => {
    const url = whatsAppChatUrl("0788123456", "Muraho");
    expect(url).toBe("https://wa.me/250788123456?text=Muraho");
    expect(whatsAppChatUrl(null, "Hi")).toBe("https://wa.me/?text=Hi");
  });
});

describe("Closing Shift Audit", () => {
  const now = new Date("2026-12-02T12:00:00+02:00");
  const today = "2026-12-02T09:00:00+02:00";
  const yesterday = "2026-12-01T09:00:00+02:00";

  it("totals cash, mobile money, new credit and net profit for today only", () => {
    const shift = buildClosingShift({
      now,
      sales: [
        { sale_price: 1000, cost_price: 600, quantity: 3, created_at: today },
        { sale_price: 5000, cost_price: 1000, quantity: 1, created_at: yesterday },
      ],
      payments: [
        { amount: 2000, payment_method: "cash", created_at: today },
        { amount: 1500, payment_method: "momo", created_at: today },
        { amount: 500, payment_method: "airtel", debt_id: "d1", created_at: today },
        { amount: 9999, payment_method: "cash", created_at: yesterday },
      ],
      debts: [
        { id: "d1", total_amount: 3000, discount_amount: 0, created_at: today },
        { id: "d0", total_amount: 7000, created_at: yesterday },
      ],
    });
    expect(shift.cashInDrawer).toBe(2000);
    expect(shift.momoCollected).toBe(2000);
    expect(shift.newIdeniGiven).toBe(2500);
    expect(shift.revenue).toBe(3000);
    expect(shift.costOfGoods).toBe(1800);
    expect(shift.netProfit).toBe(1200);
    expect(shift.salesCount).toBe(1);
  });

  it("subtracts discounts, returns and cash handed back", () => {
    const shift = buildClosingShift({
      now,
      sales: [{ sale_price: 2000, cost_price: 1000, quantity: 2, created_at: today }],
      payments: [{ amount: 3000, payment_method: "cash", created_at: today }],
      debts: [{ id: "d", total_amount: 3000, discount_amount: 500, created_at: today }],
      refunds: [{ amount: 1000, cash_reversed: 1000, created_at: today }],
    });
    expect(shift.revenue).toBe(2500);
    expect(shift.netProfit).toBe(500);
    expect(shift.cashInDrawer).toBe(2000);
  });
});

describe("Kitchen recipes", () => {
  const recipe: Recipe = {
    id: "r1",
    dishItemId: "dish",
    dishName: "Brochette",
    ingredients: [
      { itemId: "meat", perPortion: 0.25 },
      { itemId: "oil", perPortion: 0.1 },
    ],
  };

  it("supports 17 kitchen units including crates and bottles", () => {
    expect(KITCHEN_UNIT_VALUES).toHaveLength(17);
    expect(KITCHEN_UNIT_VALUES).toEqual(expect.arrayContaining(["crate", "bottle", "kg", "litre", "portion"]));
    expect(KITCHEN_UNIT_VALUES).not.toContain("metre");
    expect(INVENTORY_UNITS.map((u) => u.value)).toContain("crate");
    expect(normalizeUnit("Crates")).toBe("crate");
  });

  it("carries fractions so whole stock only drops when a whole unit is used", () => {
    let carry = {};
    const first = planDeduction([recipe], [{ itemId: "dish", quantity: 3 }], carry);
    expect(first.deductions).toEqual({});
    expect(first.carry).toEqual({ meat: 0.75, oil: 0.3 });
    carry = first.carry;
    const second = planDeduction([recipe], [{ itemId: "dish", quantity: 2 }], carry);
    expect(second.deductions).toEqual({ meat: 1 });
    expect(second.carry.meat).toBeCloseTo(0.25, 6);
    expect(second.carry.oil).toBeCloseTo(0.5, 6);
  });

  it("never loses a fraction over many small sales", () => {
    let carry: Record<string, number> = {};
    let metTaken = 0;
    for (let i = 0; i < 40; i++) {
      const plan = planDeduction([recipe], [{ itemId: "dish", quantity: 1 }], carry);
      metTaken += plan.deductions.meat || 0;
      carry = plan.carry;
    }
    expect(metTaken + (carry.meat || 0)).toBeCloseTo(10, 5);
  });

  it("reports capacity from the scarcest ingredient and ignores non-dish sales", () => {
    expect(dishCapacity(recipe, { meat: 2, oil: 5 }, {})).toBe(8);
    expect(dishCapacity(recipe, { meat: 2, oil: 5 }, { meat: 0.5 })).toBe(6);
    expect(dishCapacity(recipe, { meat: 0, oil: 5 }, {})).toBe(0);
    expect(planDeduction([recipe], [{ itemId: "other", quantity: 5 }], {}).deductions).toEqual({});
  });

  it("drops invalid, duplicate and self-referencing recipe rows", () => {
    const clean = sanitizeRecipes([
      recipe,
      { ...recipe, id: "dup" },
      { id: "x", dishItemId: "d2", dishName: "X", ingredients: [{ itemId: "d2", perPortion: 1 }] },
      { id: "y", dishItemId: "d3", dishName: "Y", ingredients: [{ itemId: "a", perPortion: -1 }] },
      "junk",
    ]);
    expect(clean).toHaveLength(1);
    expect(clean[0].id).toBe("r1");
  });
});

describe("Slow movers", () => {
  const now = new Date("2026-12-02T12:00:00Z");
  const old = { id: "a", quantity: 4, date_bought: "2026-10-01" };

  it("flags in-stock items not sold in 30 days and spares new or sold items", () => {
    expect(isSlowMover(old, new Set(), now)).toBe(true);
    expect(isSlowMover(old, new Set(["a"]), now)).toBe(false);
    expect(isSlowMover({ ...old, quantity: 0 }, new Set(), now)).toBe(false);
    expect(isSlowMover({ ...old, date_bought: "2026-11-25" }, new Set(), now)).toBe(false);
    expect(slowMoverCutoffIso(now)).toBe("2026-11-02T12:00:00.000Z");
  });
});

describe("Receipt branding and stamp", () => {
  it("draws sharp vector stamps with the shop, TIN and seal", () => {
    const spec = {
      shape: "circle" as const,
      shopName: "Duka Kigali",
      tin: "123456789",
      location: "Kigali",
      seal: "PAID / APPROVED" as const,
      color: "blue" as const,
    };
    const svg = stampInnerMarkup(spec, "s1");
    expect(svg).toContain("DUKA KIGALI");
    expect(svg).toContain("123456789");
    expect(svg).toContain(STAMP_COLORS.blue);
    expect(stampPdfHeight("rect", 100)).toBeGreaterThan(0);
    expect(stampInnerMarkup({ ...spec, shopName: "<b>&" }, "s2")).not.toContain("<b>");
  });

  it("cleans branding input and wraps long footers", () => {
    const b = sanitizeBranding({ tagline: "x".repeat(300), tin: "12-34 5678 9", footer: "Merci" });
    expect(b.tagline.length).toBeLessThanOrEqual(80);
    expect(wrapLines("word ".repeat(60), 54, 3)).toHaveLength(3);
  });
});

describe("RRA EBM 2.1 quick-copy helper", () => {
  const receipt = {
    receiptNumber: "SEL-001",
    customerName: "Mukamana",
    total: 3000,
    lines: [{ name: "Isabune", quantity: 2, unitPrice: 1500 }],
    payments: [{ method: "cash", amount: 3000 }],
  } as unknown as ReceiptData;

  it("signs every sale by default, keeps the owner's 'only when asked' choice, and maps the modes", () => {
    expect(sanitizeEbmPrefs(undefined).mode).toBe("always");
    expect(sanitizeEbmPrefs({ mode: "always" }).mode).toBe("always");
    expect(sanitizeEbmPrefs({ mode: "ask" }).mode).toBe("ask");
    expect(sanitizeEbmPrefs({ mode: "off" }).mode).toBe("ask");
    expect(ebmShouldOffer("off")).toBe("hidden");
    expect(ebmShouldOffer("ask")).toBe("prompt");
    expect(ebmShouldOffer("always")).toBe("card");
  });

  it("keeps only valid 9-digit TINs and never invents a signature", () => {
    const prefs = saveBuyerTin(sanitizeEbmPrefs({ mode: "ask" }), "p:788123456", "Mukamana", "123456789");
    expect(Object.values(prefs.buyers)[0]?.tin).toBe("123456789");
    expect(Object.keys(sanitizeEbmPrefs({ buyers: { k: { tin: "123" } } }).buyers)).toHaveLength(0);
    const text = buildEbmCopyText(receipt, "123456789");
    expect(text).toContain("Buyer TIN: 123456789");
    expect(text).toContain("1. Isabune | Qty 2");
    expect(text).not.toMatch(/signature|SDC/i);
  });
});

describe("Store build keeps payments hidden", () => {
  beforeEach(() => vi.stubEnv("VITE_IS_NATIVE_APP", "false"));

  it("reads the store flag", () => {
    vi.stubEnv("VITE_IS_STORE_BUILD", "true");
    expect(isStoreBuild()).toBe(true);
    vi.stubEnv("VITE_IS_STORE_BUILD", "false");
    expect(isStoreBuild()).toBe(false);
  });
});
