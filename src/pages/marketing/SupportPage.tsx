import { Link } from "react-router-dom";
import { MarketingIntro, MarketingShell } from "@/components/marketing/MarketingShell";
import { Seo } from "@/components/marketing/Seo";
import { useTranslation } from "@/i18n";
import { COMPANY } from "@/lib/company";

export default function SupportPage() {
  const { t } = useTranslation();
  const links = [
    { to: "/docs", title: "WEB-151", body: "WEB-236" },
    { to: "/faq", title: "WEB-237", body: "WEB-238" },
    { to: "/login", title: "WEB-239", body: "WEB-240" },
    { to: "/delete-account", title: "WEB-152", body: "WEB-241" },
    { to: "/privacy", title: "MISC-011", body: "WEB-242" },
    { to: "/contact", title: "WEB-221", body: "WEB-243" },
  ];

  return (
    <MarketingShell>
      <Seo
        title={t("WEB-244")}
        description={t("WEB-245", { company: COMPANY.legalName })}
        path="/support"
      />
      <MarketingIntro
        kicker={t("WEB-049")}
        title={t("WEB-246")}
        lede={t("WEB-247")}
      />
      <div className="max-w-3xl mx-auto px-4 pb-16 grid sm:grid-cols-2 gap-4">
        {links.map((item) => (
          <Link key={item.to} to={item.to} className="rounded-3xl border border-slate-200/80 dark:border-white/10 bg-white/80 dark:bg-white/[0.04] p-5 hover:border-[#1A6FFF] transition-colors">
            <h2 className="font-bold">{t(item.title)}</h2>
            <p className="text-sm text-slate-600 dark:text-white/65 mt-2 leading-relaxed">
              {item.to === "/contact" ? t(item.body, { email: COMPANY.businessEmail }) : t(item.body)}
            </p>
          </Link>
        ))}
      </div>
    </MarketingShell>
  );
}
