import { Link } from "react-router-dom";
import { MarketingIntro, MarketingShell } from "@/components/marketing/MarketingShell";
import { Seo } from "@/components/marketing/Seo";
import { useTranslation } from "@/i18n";

const BENEFITS = [
  { title: "WEB-172", body: "WEB-173" },
  { title: "WEB-174", body: "WEB-175" },
  { title: "WEB-176", body: "WEB-177" },
  { title: "WEB-178", body: "WEB-179" },
  { title: "WEB-180", body: "WEB-181" },
  { title: "WEB-182", body: "WEB-183" },
];

export default function BenefitsPage() {
  const { t } = useTranslation();

  return (
    <MarketingShell>
      <Seo
        title={t("WEB-184")}
        description={t("WEB-185")}
        path="/benefits"
      />
      <MarketingIntro
        kicker={t("WEB-186")}
        title={t("WEB-187")}
        lede={t("WEB-188")}
      />
      <div className="max-w-3xl mx-auto px-4 pb-16 space-y-4">
        {BENEFITS.map((item, index) => (
          <article key={item.title} className="rounded-3xl border border-slate-200/80 dark:border-white/10 bg-white/80 dark:bg-white/[0.04] p-6">
            <p className="text-xs font-bold text-[#1A6FFF]">0{index + 1}</p>
            <h2 className="text-xl font-bold mt-1">{t(item.title)}</h2>
            <p className="text-sm text-slate-600 dark:text-white/70 mt-2 leading-relaxed">{t(item.body)}</p>
          </article>
        ))}
        <p className="text-sm text-center pt-4">
          <Link to="/how-it-works" className="font-semibold text-[#1A6FFF]">
            {t("WEB-189")}
          </Link>
        </p>
      </div>
    </MarketingShell>
  );
}
