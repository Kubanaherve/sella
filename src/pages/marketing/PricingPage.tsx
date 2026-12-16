import { PublicShell } from "@/components/marketing/PublicShell";
import { PricingCards } from "@/components/marketing/PricingCards";
import { Seo } from "@/components/marketing/Seo";
import { t, type CatalogueId } from "@/i18n";
import { useTranslation } from "@/i18n";
import { formatRwf } from "@/lib/plans";
import { getMonthlyPriceRwf, SUBSCRIPTION_GRACE_DAYS } from "@/lib/entitlements";
import { ShieldCheck, HelpCircle } from "lucide-react";

export default function PricingPage() {
  const { t: translate } = useTranslation();
  const monthlyPrice = formatRwf(getMonthlyPriceRwf("normal"));
  const proPrice = formatRwf(getMonthlyPriceRwf("pro"));

  return (
    <PublicShell>
      <Seo
        title={translate("WEB-203")}
        description={translate("WEB-204", { normal: monthlyPrice, pro: proPrice })}
        path="/pricing"
      />

      <div className="mx-auto max-w-5xl space-y-8 px-4 py-8 sm:space-y-12 sm:py-12 md:py-16">
        <div className="max-w-2xl space-y-3">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50/70 px-3 py-1 text-[11px] font-semibold text-brand-deep sm:text-xs">
            <ShieldCheck size={14} />
            <span>{translate("WEB-205")}</span>
          </div>

          <h1 className="text-[1.75rem] font-extrabold tracking-tight text-balance text-slate-900 sm:text-4xl">
            {t("WEB-002" as CatalogueId)}
          </h1>

          <p className="text-sm leading-relaxed text-pretty text-slate-600 sm:text-base">
            {translate("WEB-206")}
          </p>
        </div>

        {/* Pricing Cards */}
        <PricingCards />

        {/* Billing Details & Grace Period Explanation */}
        <div className="border-t border-slate-200 pt-10 grid grid-cols-1 md:grid-cols-2 gap-8 text-xs text-slate-600 leading-relaxed">
          <div className="space-y-2">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <HelpCircle size={16} className="text-brand-deep" />
              <span>{translate("WEB-207")}</span>
            </h3>
            <p>
              {translate("WEB-208")}
            </p>
          </div>

          <div className="space-y-2">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <ShieldCheck size={16} className="text-emerald-600" />
              <span>{translate("WEB-209", { days: SUBSCRIPTION_GRACE_DAYS })}</span>
            </h3>
            <p>
              {translate("WEB-210", { days: SUBSCRIPTION_GRACE_DAYS })}
            </p>
          </div>
        </div>
      </div>
    </PublicShell>
  );
}
