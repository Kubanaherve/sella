import { Link } from "react-router-dom";
import { MarketingIntro, MarketingShell } from "@/components/marketing/MarketingShell";
import { Seo } from "@/components/marketing/Seo";
import { useTranslation } from "@/i18n";

const FEATURES = [
  { title: "WEB-158", body: "WEB-159" },
  { title: "WEB-160", body: "WEB-161" },
  { title: "WEB-162", body: "WEB-163" },
  { title: "WEB-164", body: "WEB-165" },
  { title: "WEB-166", body: "WEB-167" },
  { title: "WEB-168", body: "WEB-169" },
];

export default function FeaturesPage() {
  const { t } = useTranslation();

  return (
    <MarketingShell>
      <Seo
        title={t("WEB-153")}
        description={t("WEB-154")}
        path="/features"
      />
      <MarketingIntro
        kicker={t("WEB-155")}
        title={t("WEB-156")}
        lede={t("WEB-157")}
      />
      <div className="max-w-5xl mx-auto px-4 pb-16 grid md:grid-cols-2 gap-4">
        {FEATURES.map((feature) => (
          <article key={feature.title} className="feature-glow-card space-y-2">
            <h2 className="text-lg font-bold">{t(feature.title)}</h2>
            <p className="text-sm text-slate-600 dark:text-white/70 leading-relaxed">{t(feature.body)}</p>
          </article>
        ))}
      </div>
      <p className="text-center pb-16 text-sm">
        <Link to="/pricing" className="text-[#1A6FFF] font-semibold">
          {t("WEB-170")}
        </Link>
        <span className="text-slate-400"> · </span>
        <Link to="/download" className="text-[#1A6FFF] font-semibold">
          {t("WEB-171")}
        </Link>
      </p>
    </MarketingShell>
  );
}
