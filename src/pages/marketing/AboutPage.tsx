import { Link } from "react-router-dom";
import { MarketingIntro, MarketingShell } from "@/components/marketing/MarketingShell";
import { Seo } from "@/components/marketing/Seo";
import { useTranslation } from "@/i18n";
import { COMPANY } from "@/lib/company";

export default function AboutPage() {
  const { t } = useTranslation();

  return (
    <MarketingShell>
      <Seo
        title={t("WEB-213", { company: COMPANY.legalName })}
        description={t("WEB-214", { company: COMPANY.legalName })}
        path="/about"
      />
      <MarketingIntro
        kicker={t("WEB-215")}
        title={COMPANY.legalName}
        lede={t("WEB-216")}
      />
      <article className="max-w-3xl mx-auto px-4 pb-16 space-y-4 text-sm leading-relaxed text-slate-700 dark:text-white/75">
        <p>
          {t("WEB-217", { company: COMPANY.legalName, country: COMPANY.country })}
        </p>
        <p>
          {t("WEB-218")}
        </p>
        <p>{t("WEB-219", { founder: COMPANY.founderName })}</p>
        <p>
          {t("WEB-220")}{" "}
          <a className="text-[#1A6FFF] font-semibold" href={`mailto:${COMPANY.businessEmail}`}>
            {COMPANY.businessEmail}
          </a>
          .
        </p>
        <p>
          <Link to="/contact" className="text-[#1A6FFF] font-semibold">
            {t("WEB-221")}
          </Link>
          <span> · </span>
          <Link to="/support" className="text-[#1A6FFF] font-semibold">
            {t("WEB-049")}
          </Link>
        </p>
      </article>
    </MarketingShell>
  );
}
