import { FormEvent, useState } from "react";
import { MarketingIntro, MarketingShell } from "@/components/marketing/MarketingShell";
import { Seo } from "@/components/marketing/Seo";
import { useTranslation } from "@/i18n";
import { COMPANY } from "@/lib/company";

export default function ContactPage() {
  const { t } = useTranslation();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [notice, setNotice] = useState("");

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (name.trim().length < 2 || message.trim().length < 10 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setNotice(t("WEB-223"));
      return;
    }
    const subject = t("WEB-224", { name: name.trim() });
    const body = `${message.trim()}\n\n${t("WEB-268")}: ${name.trim()}\n${t("WEB-232")}: ${email.trim()}`;
    setNotice(t("WEB-225"));
    window.location.href = `mailto:${COMPANY.businessEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  };

  return (
    <MarketingShell>
      <Seo
        title={t("WEB-226", { company: COMPANY.legalName })}
        description={t("WEB-227", { company: COMPANY.legalName })}
        path="/contact"
      />
      <MarketingIntro
        kicker={t("WEB-228")}
        title={t("WEB-229")}
        lede={t("WEB-230", { email: COMPANY.businessEmail })}
      />
      <form onSubmit={onSubmit} className="max-w-xl mx-auto px-4 pb-20 space-y-3">
        <label className="block text-xs font-semibold" htmlFor="contact-name">
          {t("WEB-231")}
        </label>
        <input id="contact-name" value={name} onChange={(e) => setName(e.target.value)} className="w-full h-11 rounded-2xl border border-slate-200 dark:border-white/15 bg-white dark:bg-slate-950 px-4 text-sm" />
        <label className="block text-xs font-semibold" htmlFor="contact-email">
          {t("WEB-232")}
        </label>
        <input id="contact-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full h-11 rounded-2xl border border-slate-200 dark:border-white/15 bg-white dark:bg-slate-950 px-4 text-sm" />
        <label className="block text-xs font-semibold" htmlFor="contact-message">
          {t("WEB-233")}
        </label>
        <textarea id="contact-message" value={message} onChange={(e) => setMessage(e.target.value)} rows={6} className="w-full rounded-2xl border border-slate-200 dark:border-white/15 bg-white dark:bg-slate-950 px-4 py-3 text-sm" />
        <button type="submit" className="h-12 px-5 rounded-2xl bg-[#1A6FFF] text-white text-sm font-bold">
          {t("WEB-234")}
        </button>
        <p className="text-xs text-slate-500 dark:text-white/55" role="status">
          {notice || t("WEB-235", { email: COMPANY.businessEmail })}
        </p>
      </form>
    </MarketingShell>
  );
}
