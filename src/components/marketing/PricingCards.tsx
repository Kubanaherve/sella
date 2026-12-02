import { useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, ShieldCheck, Store, Users, ArrowRight } from "lucide-react";
import { useTranslation } from "@/i18n";
import { useAppLanguage } from "@/i18n/useAppLanguage";
import type { AppLanguage } from "@/lib/appLanguage";
import { COMPANY } from "@/lib/company";
import { getAnnualPriceRwf, getMonthlyPriceRwf } from "@/lib/entitlements";
import { formatRwf, trialLengthDays } from "@/lib/plans";
import {
  NORMAL_FEATURES,
  PRO_EXTRAS,
  PRO_FEATURES,
  planCopy,
  planLimitCopy,
  type PlanCopy,
  type PlanFeature,
} from "@/lib/planCatalog";
import { isNativeApp } from "@/lib/platform";
import { accountHost } from "@/lib/site";

type Msg = (map: { en: string; rw: string; zh: string; ar: string }) => string;

function PriceBlock({ price, yearly, msg }: { price: number; yearly: boolean; msg: Msg }) {
  return (
    <div>
      <div className="text-2xl sm:text-3xl font-extrabold text-slate-900 tabular-nums">
        {formatRwf(price)}
      </div>
      <p className="text-xs text-slate-500 mt-1">
        {yearly
          ? msg({
              rw: "Ku mwaka wose (Ahwanye n'amezi 10)",
              en: "Per year (costs 10 monthly payments)",
              zh: "按年计费（享10个月优惠价）",
              ar: "سنوياً (تكلفة 10 أشهر فقط)",
            })
          : msg({
              rw: "Buri kwezi",
              en: "Per month",
              zh: "按月计费",
              ar: "شهرياً",
            })}
      </p>
    </div>
  );
}

function LimitBox({
  shops,
  staff,
  lang,
  accent = false,
}: {
  shops: PlanCopy;
  staff: PlanCopy;
  lang: string;
  accent?: boolean;
}) {
  const icon = accent ? "text-[#0B3FCC]" : "text-slate-600";
  return (
    <div
      className={`p-3 rounded-xl border text-xs space-y-1.5 text-slate-800 ${
        accent ? "bg-blue-50/60 border-blue-200/80" : "bg-slate-50 border-slate-200/80"
      }`}
    >
      <div className="flex items-center gap-2 font-medium">
        <Store size={14} className={`${icon} shrink-0`} />
        <span>{planCopy(shops, lang)}</span>
      </div>
      <div className="flex items-center gap-2 font-medium">
        <Users size={14} className={`${icon} shrink-0`} />
        <span>{planCopy(staff, lang)}</span>
      </div>
    </div>
  );
}

function FeatureList({
  features,
  lang,
  muted = false,
}: {
  features: readonly PlanFeature[];
  lang: string;
  muted?: boolean;
}) {
  return (
    <ul className={`space-y-2 text-sm ${muted ? "text-slate-600" : "text-slate-700"}`}>
      {features.map((feature) => (
        <li key={feature.id} className="flex items-start gap-2">
          <CheckCircle2 size={14} className="text-emerald-600 shrink-0 mt-1" />
          <span>{planCopy(feature, lang)}</span>
        </li>
      ))}
    </ul>
  );
}

export function PricingCards() {
  const lang = useAppLanguage();
  const { t } = useTranslation();
  const [yearly, setYearly] = useState(false);
  const native = isNativeApp();

  const period = yearly ? "annual" : "monthly";
  const days = trialLengthDays();

  const normalMonthly = getMonthlyPriceRwf("normal");
  const normalAnnual = getAnnualPriceRwf("normal");
  const normalPrice = yearly ? normalAnnual : normalMonthly;

  const proMonthly = getMonthlyPriceRwf("pro");
  const proAnnual = getAnnualPriceRwf("pro");
  const proPrice = yearly ? proAnnual : proMonthly;

  const msg = (map: { en: string; rw: string; zh: string; ar: string }) => {
    return map[lang as keyof typeof map] || (lang === "rw" ? map.rw : map.en);
  };

  if (native) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-700 space-y-2 max-w-md mx-auto text-center">
        <p className="font-semibold text-slate-900">
          {msg({
            rw: "Kwishyura no gucunga ifatabuguzi",
            en: "Subscription Management",
            zh: "订阅管理",
            ar: "إدارة الاشتراكات",
          })}
        </p>
        <p className="text-slate-600 text-xs leading-relaxed">
          {msg({
            rw: `Gucunga ifatabuguzi bikorwa binyuze ku rubuga rwa interineti muri browser yawe kuri ${accountHost()}.`,
            en: `Subscriptions are managed securely via your web browser at ${accountHost()}.`,
            zh: `您可以通过网页浏览器在 ${accountHost()} 安全管理订阅。`,
            ar: `تتم إدارة الاشتراكات بأمان عبر متصفح الويب الخاص بك على ${accountHost()}.`,
          })}
        </p>
      </div>
    );
  }

  return (
    <div className="w-full space-y-8 text-slate-900 font-sans">
      {/* Monthly / Yearly Billing Selector */}
      <div className="flex flex-col items-center justify-center space-y-2">
        <div
          className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-100 p-1"
          role="group"
          aria-label={msg({
            rw: "Guhitamo igihe cy'ubwishyu",
            en: "Billing cadence",
            zh: "计费周期",
            ar: "دورة الفوترة",
          })}
        >
          <button
            type="button"
            onClick={() => setYearly(false)}
            className={`min-h-11 px-4 rounded-lg text-xs font-semibold transition-all ${
              !yearly
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
            aria-pressed={!yearly}
          >
            {msg({
              rw: "Kuri buri kwezi (Monthly)",
              en: "Monthly billing",
              zh: "按月计费",
              ar: "الدفع الشهري",
            })}
          </button>
          <button
            type="button"
            onClick={() => setYearly(true)}
            className={`min-h-11 px-4 rounded-lg text-xs font-semibold transition-all inline-flex items-center gap-1.5 ${
              yearly
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
            aria-pressed={yearly}
          >
            <span>
              {msg({
                rw: "Ku mwaka (Yearly)",
                en: "Yearly billing",
                zh: "按年计费",
                ar: "الدفع السنوي",
              })}
            </span>
            <span className="text-[11px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
              {msg({
                rw: "Iminsi 60 y'ubuntu",
                en: "Save 2 months",
                zh: "立省2个月",
                ar: "وفر شهرين مجاناً",
              })}
            </span>
          </button>
        </div>

        <p className="text-xs text-slate-500 text-center">
          {yearly
            ? msg({
                rw: "Ifatabuguzi ry'umwaka ringana n'amezi 10 — amezi 2 ni ubuntu.",
                en: "An annual subscription costs 10 monthly payments — 2 months free.",
                zh: "按年订阅仅需支付10个月费用 — 享2个月免费。",
                ar: "تكلفة الاشتراك السنوي تعادل 10 أشهر فقط — شهران مجاناً.",
              })
            : msg({
                rw: "Kwishyura buri minsi 30 binyuze kuri MTN Mobile Money.",
                en: "The website asks for the payment on MTN MoMo. Cash, Airtel, and bank are for sales at the counter.",
                zh: "网站订阅通过 MTN MoMo 支付。现金、Airtel 和银行适用于柜台销售。",
                ar: "يتم سداد اشتراك الموقع عبر MTN MoMo. الدفع النقدي وAirtel والبنكي مخصص لمبيعات الصندوق.",
              })}
        </p>
      </div>

      {/* 3 Pricing Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-6 items-stretch">
        {/* ── CARD 1: TRIAL ── */}
        <article className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-6 flex flex-col justify-between shadow-xs">
          <div className="space-y-4">
            <span className="inline-flex text-xs font-bold uppercase tracking-wider text-slate-600 bg-slate-100 px-2.5 py-1 rounded-md">
              {msg({
                rw: "Igerageza (Trial)",
                en: "Free Trial",
                zh: "免费试用",
                ar: "تجربة مجانية",
              })}
            </span>

            <div>
              <div className="text-2xl sm:text-3xl font-extrabold text-slate-900 tabular-nums">
                {formatRwf(0)}
              </div>
              <p className="text-xs text-slate-500 mt-1">
                {msg({
                  rw: `Iminsi ${days} yose ku buntu`,
                  en: `${days} days of complete access`,
                  zh: `完全免费畅享 ${days} 天`,
                  ar: `${days} أيام من الوصول الكامل مجاناً`,
                })}
              </p>
            </div>

            <LimitBox
              shops={{ en: "1 shop", rw: "Iduka 1" }}
              staff={{
                en: "Full Pro access during the trial",
                rw: "Ibya Pro byose mu gihe cy'igerageza",
              }}
              lang={lang}
            />

            <FeatureList features={NORMAL_FEATURES} lang={lang} />
          </div>

          <div className="pt-6">
            <Link
              to="/signup"
              className="w-full min-h-11 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-900 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
            >
              <span>
                {msg({
                  rw: "Tangira iminsi 7 ku buntu",
                  en: "Start 7-Day Free Trial",
                  zh: "立即开启7天免费试用",
                  ar: "ابدأ تجربة مجانية لمدة 7 أيام",
                })}
              </span>
              <ArrowRight size={14} />
            </Link>
          </div>
        </article>

        {/* ── CARD 2: NORMAL PLAN ── */}
        <article className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-6 flex flex-col justify-between shadow-xs">
          <div className="space-y-4">
            <span className="inline-flex text-xs font-bold uppercase tracking-wider text-[#0B3FCC] bg-blue-50 px-2.5 py-1 rounded-md border border-blue-200">
              {msg({
                rw: "Isanzwe (Normal)",
                en: "Normal Plan",
                zh: "标准版 (Normal)",
                ar: "الخطة العادية",
              })}
            </span>

            <PriceBlock price={normalPrice} yearly={yearly} msg={msg} />

            <LimitBox {...planLimitCopy("normal")} lang={lang} />

            <FeatureList features={NORMAL_FEATURES} lang={lang} />
          </div>

          <div className="pt-6">
            <Link
              to={`/subscribe?product=normal&interval=${period}`}
              className="w-full min-h-11 rounded-xl bg-[#0B3FCC] hover:bg-[#0932A3] text-white font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors shadow-xs"
            >
              <span>
                {msg({
                  rw: "Hitamo Isanzwe (Normal)",
                  en: "Choose Normal",
                  zh: "选择标准版",
                  ar: "اختر الخطة العادية",
                })}
              </span>
              <ArrowRight size={14} />
            </Link>
          </div>
        </article>

        {/* ── CARD 3: PRO PLAN ── */}
        <article className="rounded-2xl border-2 border-[#0B3FCC] bg-white p-4 sm:p-6 flex flex-col justify-between shadow-md relative">
          <div className="absolute -top-3 right-6 bg-[#0B3FCC] text-white text-xs font-bold uppercase tracking-wider px-3 py-1 rounded-full shadow-xs">
            {msg({
              rw: "Amahitamo ya benshi",
              en: "Most Popular",
              zh: "最受欢迎",
              ar: "الأكثر طلباً",
            })}
          </div>

          <div className="space-y-4">
            <span className="inline-flex text-xs font-bold uppercase tracking-wider text-[#0B3FCC] bg-blue-50 px-2.5 py-1 rounded-md border border-blue-200">
              {t("WEB-269")}
            </span>

            <PriceBlock price={proPrice} yearly={yearly} msg={msg} />

            <LimitBox {...planLimitCopy("pro")} lang={lang} accent />

            <p className="text-sm font-semibold text-slate-900 flex items-start gap-2">
              <CheckCircle2 size={14} className="text-emerald-600 shrink-0 mt-1" />
              <span>
                {msg({
                  rw: "Ibyiza byose byo muri Isanzwe (Normal)",
                  en: "Everything in Normal",
                  zh: "包含标准版所有功能",
                  ar: "جميع ميزات الخطة العادية",
                })}
              </span>
            </p>
            <FeatureList features={PRO_FEATURES} lang={lang} />
            <div className="border-t border-slate-200/80 pt-3">
              <p className="text-xs font-semibold text-slate-600 mb-2">
                {msg({
                  rw: "Biri no muri Pro",
                  en: "Also in Pro",
                  zh: "Pro 还包含",
                  ar: "ويشمل Pro أيضاً",
                })}
              </p>
              <FeatureList features={PRO_EXTRAS} lang={lang} muted />
            </div>
          </div>

          <div className="pt-6">
            <Link
              to={`/subscribe?product=pro&interval=${period}`}
              className="w-full min-h-11 rounded-xl bg-[#0B3FCC] hover:bg-[#0932A3] text-white font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors shadow-xs"
            >
              <span>
                {msg({
                  rw: "Hitamo Sella Pro",
                  en: "Choose Sella Pro",
                  zh: "升级 Sella Pro",
                  ar: "اختر Sella Pro",
                })}
              </span>
              <ArrowRight size={14} />
            </Link>
          </div>
        </article>
      </div>

      {/* Assurance Footer Banner */}
      <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/80 text-xs text-slate-600 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <ShieldCheck size={16} className="text-emerald-600 shrink-0" />
          <span>
            {msg({
              rw: "Ibihano byose byishyurwa muri RWF yuzuye. Nta mafaranga y'ihishwa.",
              en: "All amounts in whole Rwandan Francs (RWF). No hidden currency conversion fees.",
              zh: "所有费用均以卢旺达法郎 (RWF) 结算，无任何隐藏汇率手续费。",
              ar: "جميع المبالغ بالفرنك الرواندي (RWF). لا توجد رسوم تحويل خفية.",
            })}
          </span>
        </div>
        <div className="text-[11px] text-slate-500 font-mono">
          {t("WEB-270", { company: COMPANY.legalName })}
        </div>
      </div>
    </div>
  );
}
