import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Check, ShieldCheck, Sparkles, Store, Users } from "lucide-react";
import { useAppLanguage } from "@/i18n/useAppLanguage";
import { COMPANY } from "@/lib/company";
import { formatRwf } from "@/lib/plans";
import {
  NORMAL_FEATURES,
  PRO_EXTRAS,
  PRO_FEATURES,
  TRIAL_DAYS,
  planAmountRwf,
  planCopy,
  planLimitCopy,
  type BillingInterval,
  type PlanFeature,
  type ProductPlan,
} from "@/lib/planCatalog";
import { isNativeApp, isStoreBuild } from "@/lib/platform";

/**
 * Sella Normal vs Sella Pro.
 *
 * Prices come from `@/lib/planCatalog`, which a test keeps identical to
 * `supabase/functions/_shared/planCatalog.ts` (the figures the payment
 * webhooks charge). Nothing here is typed by hand.
 *
 * Store builds (`VITE_IS_STORE_BUILD=true`) and native shells show the plan
 * comparison only: no prices, no checkout links, no pointer to the website.
 * Google Play and App Store billing rules forbid steering to outside payment.
 */

type Copy = { en: string; rw: string };
const pick = (copy: Copy, lang: string) => (lang === "rw" ? copy.rw : copy.en);

const TEXT = {
  monthly: { en: "Monthly", rw: "Buri kwezi" },
  yearly: { en: "Yearly", rw: "Ku mwaka" },
  save: { en: "2 months free", rw: "Amezi 2 ku buntu" },
  cadence: { en: "Billing period", rw: "Igihe cy'ubwishyu" },
  perMonth: { en: "per month", rw: "buri kwezi" },
  perYear: { en: "per year", rw: "ku mwaka" },
  trialTitle: { en: `${TRIAL_DAYS} days free with full Pro access`, rw: `Iminsi ${TRIAL_DAYS} ku buntu ufite Pro yose` },
  trialBody: {
    en: "No card needed. Choose a plan when the trial ends.",
    rw: "Nta karita isabwa. Hitamo ifatabuguzi igerageza rirangiye.",
  },
  trialCta: { en: `Start ${TRIAL_DAYS}-Day Free Trial`, rw: `Tangira iminsi ${TRIAL_DAYS} ku buntu` },
  normalName: { en: "Sella Normal", rw: "Sella Isanzwe" },
  normalTag: { en: "For one shop and one cashier", rw: "Ku iduka rimwe n'umukozi umwe" },
  proName: { en: "Sella Pro", rw: "Sella Pro" },
  proTag: { en: "For growing shops, kitchens and teams", rw: "Ku maduka akura, ibikoni n'amakipe" },
  popular: { en: "Most popular", rw: "Ihitwamo cyane" },
  everythingNormal: { en: "Everything in Normal, plus:", rw: "Ibya Isanzwe byose, wongeyeho:" },
  alsoPro: { en: "Also included", rw: "Biri no muri Pro" },
  chooseNormal: { en: "Choose Normal", rw: "Hitamo Isanzwe" },
  choosePro: { en: "Choose Pro", rw: "Hitamo Pro" },
  momo: {
    en: "Pay with MTN MoMo on the website. Amounts in whole Rwandan francs, no hidden fees.",
    rw: "Ishyura na MTN MoMo ku rubuga. Amafaranga y'u Rwanda yuzuye, nta mafaranga yihishe.",
  },
  storeNote: {
    en: "Your current plan and its features are shown in Account.",
    rw: "Ifatabuguzi ufite n'ibyo rikubiyemo bigaragara muri Konti.",
  },
} satisfies Record<string, Copy>;

function FeatureRows({ features, lang, dark = false }: { features: readonly PlanFeature[]; lang: string; dark?: boolean }) {
  return (
    <ul className="space-y-2.5">
      {features.map((feature) => (
        <li key={feature.id} className={`flex items-start gap-2.5 text-sm leading-snug ${dark ? "text-slate-200" : "text-slate-700"}`}>
          <span
            className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full ${
              dark ? "bg-brand text-white" : "bg-brand/10 text-brand"
            }`}
          >
            <Check size={10} strokeWidth={3} />
          </span>
          <span>{planCopy(feature, lang)}</span>
        </li>
      ))}
    </ul>
  );
}

function Limits({ product, lang, dark = false }: { product: ProductPlan; lang: string; dark?: boolean }) {
  const limits = planLimitCopy(product);
  const box = dark ? "border-white/10 bg-white/5 text-slate-100" : "border-slate-200 bg-slate-50 text-slate-800";
  const icon = dark ? "text-[#60A5FA]" : "text-brand";
  return (
    <div className={`grid grid-cols-1 gap-1.5 rounded-xl border p-3 text-xs font-medium sm:grid-cols-2 ${box}`}>
      <span className="flex items-center gap-2">
        <Store size={14} className={`shrink-0 ${icon}`} />
        {planCopy(limits.shops, lang)}
      </span>
      <span className="flex items-center gap-2">
        <Users size={14} className={`shrink-0 ${icon}`} />
        {planCopy(limits.staff, lang)}
      </span>
    </div>
  );
}

function Price({ product, interval, lang, dark = false }: { product: ProductPlan; interval: BillingInterval; lang: string; dark?: boolean }) {
  return (
    <div className="flex items-baseline gap-2">
      <span className={`text-3xl font-extrabold tracking-tight tabular-nums sm:text-4xl ${dark ? "text-white" : "text-slate-900"}`}>
        {formatRwf(planAmountRwf(product, interval))}
      </span>
      <span className={`text-xs ${dark ? "text-slate-400" : "text-slate-500"}`}>
        {pick(interval === "annual" ? TEXT.perYear : TEXT.perMonth, lang)}
      </span>
    </div>
  );
}

export function PricingCards() {
  const lang = useAppLanguage();
  const [interval, setBilling] = useState<BillingInterval>("monthly");
  // isNativeApp() already includes the store flag; both are named for clarity.
  const paymentsHidden = isStoreBuild() || isNativeApp();

  const cadenceButton = (value: BillingInterval, label: Copy, badge?: Copy) => {
    const selected = interval === value;
    return (
      <button
        type="button"
        onClick={() => setBilling(value)}
        aria-pressed={selected}
        className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg px-4 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
          selected ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
        }`}
      >
        {pick(label, lang)}
        {badge && (
          <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
            {pick(badge, lang)}
          </span>
        )}
      </button>
    );
  };

  return (
    <div className="w-full space-y-8">
      {!paymentsHidden && (
        <div className="flex flex-col items-center gap-4">
          <div
            role="group"
            aria-label={pick(TEXT.cadence, lang)}
            className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-100 p-1"
          >
            {cadenceButton("monthly", TEXT.monthly)}
            {cadenceButton("annual", TEXT.yearly, TEXT.save)}
          </div>

          <div className="flex w-full max-w-3xl flex-col items-start justify-between gap-3 rounded-2xl border border-brand/20 bg-brand/[0.04] p-3.5 sm:flex-row sm:items-center sm:p-4">
            <div className="flex min-w-0 items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand text-white">
                <Sparkles size={16} />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-bold text-slate-900 text-pretty">{pick(TEXT.trialTitle, lang)}</p>
                <p className="text-xs text-slate-600 text-pretty">{pick(TEXT.trialBody, lang)}</p>
              </div>
            </div>
            <Link
              to="/signup"
              className="inline-flex min-h-11 w-full shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 text-xs font-bold text-slate-900 transition-colors hover:bg-slate-50 sm:w-auto"
            >
              {pick(TEXT.trialCta, lang)}
              <ArrowRight size={14} />
            </Link>
          </div>
        </div>
      )}

      <div className="mx-auto grid max-w-4xl grid-cols-1 items-stretch gap-4 sm:gap-5 md:grid-cols-2">
        {/* ── Normal ── */}
        <article className="flex flex-col rounded-3xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-7">
          <div className="flex-1 space-y-4 sm:space-y-5">
            <div>
              <h3 className="text-lg font-bold text-slate-900">{pick(TEXT.normalName, lang)}</h3>
              <p className="text-xs text-slate-500">{pick(TEXT.normalTag, lang)}</p>
            </div>
            {!paymentsHidden && <Price product="normal" interval={interval} lang={lang} />}
            <Limits product="normal" lang={lang} />
            <FeatureRows features={NORMAL_FEATURES} lang={lang} />
          </div>
          {!paymentsHidden && (
            <Link
              to={`/subscribe?product=normal&interval=${interval}`}
              className="mt-5 sm:mt-7 inline-flex min-h-12 w-full items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white text-sm font-bold text-slate-900 transition-colors hover:bg-slate-50"
            >
              {pick(TEXT.chooseNormal, lang)}
              <ArrowRight size={15} />
            </Link>
          )}
        </article>

        {/* ── Pro ── */}
        <article className="relative flex flex-col overflow-hidden rounded-3xl border border-brand/50 bg-[linear-gradient(160deg,#0A1A44_0%,#040816_70%)] p-5 text-white shadow-[0_30px_60px_-30px_rgba(26,111,255,0.6)] sm:p-7">
          <span
            aria-hidden
            className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-[radial-gradient(closest-side,rgba(26,111,255,0.45),rgba(26,111,255,0))]"
          />
          <div className="relative flex-1 space-y-4 sm:space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-white">{pick(TEXT.proName, lang)}</h3>
                <p className="text-xs text-slate-400">{pick(TEXT.proTag, lang)}</p>
              </div>
              <span className="shrink-0 rounded-full bg-brand px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-white">
                {pick(TEXT.popular, lang)}
              </span>
            </div>
            {!paymentsHidden && <Price product="pro" interval={interval} lang={lang} dark />}
            <Limits product="pro" lang={lang} dark />
            <p className="text-sm font-semibold text-white">{pick(TEXT.everythingNormal, lang)}</p>
            <FeatureRows features={PRO_FEATURES} lang={lang} dark />
            <div className="border-t border-white/10 pt-4">
              <p className="mb-2.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">{pick(TEXT.alsoPro, lang)}</p>
              <FeatureRows features={PRO_EXTRAS} lang={lang} dark />
            </div>
          </div>
          {!paymentsHidden && (
            <Link
              to={`/subscribe?product=pro&interval=${interval}`}
              className="relative mt-5 sm:mt-7 inline-flex min-h-12 w-full items-center justify-center gap-1.5 rounded-xl bg-brand text-sm font-bold text-white shadow-[0_10px_30px_-10px_rgba(26,111,255,0.9)] transition-colors hover:bg-[#3B82F6]"
            >
              {pick(TEXT.choosePro, lang)}
              <ArrowRight size={15} />
            </Link>
          )}
        </article>
      </div>

      <div className="mx-auto flex max-w-4xl flex-col gap-2 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
        <span className="flex items-center gap-2">
          <ShieldCheck size={15} className="shrink-0 text-emerald-600" />
          {pick(paymentsHidden ? TEXT.storeNote : TEXT.momo, lang)}
        </span>
        <span className="text-[11px] font-medium tracking-wide">{COMPANY.registeredName}</span>
      </div>
    </div>
  );
}
