/** Official Sella prices. Checkout, webhooks, and the UI all use these figures. */

export type ProductPlan = "normal" | "pro";
export type BillingInterval = "monthly" | "annual";

export const PLAN_AMOUNT_RWF: Record<ProductPlan, Record<BillingInterval, number>> = {
  normal: { monthly: 27000, annual: 270000 },
  pro: { monthly: 48500, annual: 485000 },
};

/** Pro has no staff-PIN cap. Keep in sync with enforce_cashier_plan_limit() in Supabase. */
export const UNLIMITED = Number.POSITIVE_INFINITY;

export const PLAN_LIMITS: Record<ProductPlan, { shops: number; cashiers: number }> = {
  normal: { shops: 1, cashiers: 1 },
  pro: { shops: 3, cashiers: UNLIMITED },
};

/** English and Kinyarwanda copy for one feature line. */
export type PlanCopy = { en: string; rw: string };

export type PlanFeatureId =
  | "offline_pos"
  | "whatsapp_pdf_receipt"
  | "whatsapp_ideni_reminder"
  | "stock_tracking"
  | "standard_receipts"
  | "bilingual_ui"
  | "rra_ebm"
  | "branded_receipts"
  | "multi_cashier_pin"
  | "kitchen_recipes"
  | "net_profit_closing"
  | "multi_shop"
  | "bulk_import"
  | "shop_assistant"
  | "priority_support";

export type PlanFeature = { id: PlanFeatureId } & PlanCopy;

/**
 * Single source of truth for what each plan includes. The pricing page, the
 * subscribe screen, the account card, and the in-app Pro gates all read this
 * list. Change a feature here and every screen follows.
 */
export const NORMAL_FEATURES: readonly PlanFeature[] = [
  {
    id: "offline_pos",
    en: "Unlimited offline-first POS checkout: Cash, MoMo, and Ideni credit, synced in the background",
    rw: "Kugurisha bitagira umupaka no mu gihe nta interineti: Cash, MoMo n'Ideni, bihuzwa inyuma",
  },
  {
    id: "whatsapp_pdf_receipt",
    en: "1-tap PDF receipt to the client on WhatsApp",
    rw: "Kohereza resi ya PDF ku mukiriya kuri WhatsApp ukanze rimwe",
  },
  {
    id: "whatsapp_ideni_reminder",
    en: "1-tap WhatsApp Ideni reminders with the exact unpaid balance",
    rw: "Kwibutsa Ideni kuri WhatsApp ukanze rimwe, hamwe n'amafaranga asigaye nyayo",
  },
  {
    id: "stock_tracking",
    en: "Stock tracking, low-stock alerts, and a slow-mover filter (30+ days unsold)",
    rw: "Gukurikirana stock, ibimenyetso bya stock iri gushira, n'akayunguruzo k'ibidacuruzwa (iminsi 30+)",
  },
  {
    id: "standard_receipts",
    en: "Standard Sella digital and PDF receipts",
    rw: "Resi za Sella za digital na PDF",
  },
  {
    id: "rra_ebm",
    en: "RRA EBM on every sale: VSDC-signed receipt with SDC info and the RRA QR code",
    rw: "RRA EBM kuri buri gurisha: resi isinywe na VSDC, ifite amakuru ya SDC na QR ya RRA",
  },
  {
    id: "bilingual_ui",
    en: "Full English and Kinyarwanda interface",
    rw: "Porogaramu yose mu Cyongereza no mu Kinyarwanda",
  },
];

export const PRO_FEATURES: readonly PlanFeature[] = [
  {
    id: "branded_receipts",
    en: "Custom branded receipts with your official company stamp",
    rw: "Resi zifite izina ry'iduka ryawe n'ikashe yemewe y'ikigo",
  },
  {
    id: "multi_cashier_pin",
    en: "Multi-cashier 4-digit PIN anti-theft control: unlimited staff, roles, and a who-sold-what audit trail",
    rw: "Abakozi benshi bafite PIN y'imibare 4 irinda ubujura: abakozi batagira umupaka, inshingano n'amateka y'uwagurishije icyo ari cyo",
  },
  {
    id: "kitchen_recipes",
    en: "17-unit kitchen and recipe auto-deduction (crates, bottles, kg, litres, portions)",
    rw: "Igikoni n'ibisobanuro by'ibiryo bikuramo stock ubwabyo, ibipimo 17 (amakarito, amacupa, kg, litiro, ibyokurya)",
  },
  {
    id: "net_profit_closing",
    en: "True net profit and a 10-second closing-shift audit",
    rw: "Inyungu nyayo n'igenzura ryo gufunga umunsi mu masegonda 10",
  },
];

/** Pro extras that already ship with the plan. */
export const PRO_EXTRAS: readonly PlanFeature[] = [
  {
    id: "multi_shop",
    en: "Up to 3 shops on one owner account",
    rw: "Amaduka agera kuri 3 kuri konti imwe ya nyir'iduka",
  },
  {
    id: "bulk_import",
    en: "Excel and CSV import for products and customers",
    rw: "Kwinjiza ibicuruzwa n'abakiliya muri Excel cyangwa CSV",
  },
  {
    id: "shop_assistant",
    en: "Ask the Shop assistant",
    rw: "Umufasha w'iduka (Baza Iduka)",
  },
  {
    id: "priority_support",
    en: "Priority support",
    rw: "Ubufasha bwihutirwa",
  },
];

export type PlanLimitCopy = {
  shops: PlanCopy;
  staff: PlanCopy;
};

/** Headline limits shown above the feature list. Derived from PLAN_LIMITS. */
export function planLimitCopy(product: ProductPlan): PlanLimitCopy {
  const { shops, cashiers } = PLAN_LIMITS[product];
  return {
    shops: {
      en: shops === 1 ? "1 shop" : `Up to ${shops} shops`,
      rw: shops === 1 ? "Iduka 1" : `Amaduka agera kuri ${shops}`,
    },
    staff:
      cashiers === UNLIMITED
        ? { en: "Owner + unlimited staff PINs", rw: "Nyir'iduka + abakozi batagira umupaka (PIN)" }
        : {
            en: `Owner + ${cashiers} cashier PIN`,
            rw: `Nyir'iduka + umukozi ${cashiers} (PIN)`,
          },
  };
}

export function planCopy(copy: PlanCopy, lang: string): string {
  return lang === "rw" ? copy.rw : copy.en;
}

const PRO_ONLY_IDS: ReadonlySet<PlanFeatureId> = new Set(
  [...PRO_FEATURES, ...PRO_EXTRAS].map((f) => f.id)
);

/** True when a feature needs the Pro plan (a live trial also unlocks it). */
export function isProFeature(id: PlanFeatureId): boolean {
  return PRO_ONLY_IDS.has(id);
}

export const TRIAL_DAYS = 7;

export function isProductPlan(value: unknown): value is ProductPlan {
  return value === "normal" || value === "pro";
}

export function isBillingInterval(value: unknown): value is BillingInterval {
  return value === "monthly" || value === "annual";
}

export function planAmountRwf(product: ProductPlan, interval: BillingInterval): number {
  return PLAN_AMOUNT_RWF[product][interval];
}

export function officialPlanAmounts(): readonly number[] {
  return [27000, 270000, 48500, 485000];
}

export function amountMatchesPlan(
  amount: number,
  product: ProductPlan,
  interval: BillingInterval
): boolean {
  return Math.round(amount) === planAmountRwf(product, interval);
}
