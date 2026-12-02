import { useState } from "react";
import { MarketingIntro, MarketingShell } from "@/components/marketing/MarketingShell";
import { Seo } from "@/components/marketing/Seo";
import { useTranslation } from "@/i18n";
import { COMPANY } from "@/lib/company";
import { formatRwf, trialLengthDays } from "@/lib/plans";
import { getAnnualPriceRwf, getMonthlyPriceRwf } from "@/lib/entitlements";

export default function FaqPage() {
  const days = trialLengthDays();
  const { t } = useTranslation();
  const items = [
    {
      q: "WEB-248",
      a: "WEB-249",
    },
    {
      q: "WEB-250",
      a: "WEB-251",
    },
    {
      q: "WEB-252",
      a: "WEB-253",
    },
    {
      q: "WEB-254",
      a: "WEB-255",
    },
    {
      q: "WEB-256",
      a: "WEB-257",
    },
    {
      q: "WEB-258",
      a: "WEB-259",
    },
    {
      q: "WEB-260",
      a: "WEB-261",
    },
    {
      q: "WEB-262",
      a: "WEB-263",
    },
  ];

  return (
    <MarketingShell>
      <Seo
        title={t("WEB-264")}
        description={t("WEB-265")}
        path="/faq"
      />
      <MarketingIntro kicker={t("WEB-237")} title={t("WEB-266")} lede={t("WEB-267")} />
      <div className="max-w-3xl mx-auto px-4 pb-16 space-y-2">
        {items.map((item) => (
          <FaqItem
            key={item.q}
            question={t(item.q)}
            answer={t(item.a, {
              days,
              monthly: formatRwf(getMonthlyPriceRwf()),
              annual: formatRwf(getAnnualPriceRwf()),
              company: COMPANY.legalName,
              email: COMPANY.businessEmail,
            })}
          />
        ))}
      </div>
    </MarketingShell>
  );
}

function FaqItem({ question, answer }: { question: string; answer: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white/80 dark:bg-white/[0.04]">
      <button type="button" className="w-full text-left px-4 py-4 font-semibold text-sm" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {question}
      </button>
      {open && <p className="px-4 pb-4 text-sm text-slate-600 dark:text-white/70 leading-relaxed">{answer}</p>}
    </div>
  );
}
