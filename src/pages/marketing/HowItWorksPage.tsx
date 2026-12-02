import { Link } from "react-router-dom";
import { MarketingIntro, MarketingShell } from "@/components/marketing/MarketingShell";
import { Seo } from "@/components/marketing/Seo";
import { useTranslation } from "@/i18n";
import { trialLengthDays } from "@/lib/plans";

export default function HowItWorksPage() {
  const days = trialLengthDays();
  const { t } = useTranslation();
  const steps = [
    { title: "WEB-190", body: "WEB-191" },
    { title: "WEB-192", body: "WEB-193" },
    { title: "WEB-194", body: "WEB-195" },
    { title: "WEB-196", body: "WEB-197" },
  ];

  return (
    <MarketingShell>
      <Seo
        title={t("WEB-198")}
        description={t("WEB-199")}
        path="/how-it-works"
      />
      <MarketingIntro
        kicker={t("WEB-145")}
        title={t("WEB-200")}
        lede={t("WEB-201")}
      />
      <ol className="max-w-3xl mx-auto px-4 pb-16 space-y-4">
        {steps.map((step, index) => (
          <li key={step.title} className="rounded-3xl border border-slate-200/80 dark:border-white/10 bg-white/80 dark:bg-white/[0.04] p-6 flex gap-4">
            <span className="w-9 h-9 rounded-full bg-[#1A6FFF]/15 text-[#1A6FFF] font-black text-sm inline-flex items-center justify-center shrink-0">
              {index + 1}
            </span>
            <div>
              <h2 className="text-lg font-bold">{t(step.title)}</h2>
              <p className="text-sm text-slate-600 dark:text-white/70 mt-1 leading-relaxed">
                {t(step.body, { days })}
              </p>
            </div>
          </li>
        ))}
      </ol>
      <p className="text-center pb-16">
        <Link to="/login" className="inline-flex h-12 px-6 rounded-2xl bg-[#1A6FFF] text-white text-sm font-bold items-center">
          {t("WEB-202")}
        </Link>
      </p>
    </MarketingShell>
  );
}
