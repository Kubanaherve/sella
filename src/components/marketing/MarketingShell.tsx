import { useState, type ReactNode } from "react";
import { PageEnter } from "@/components/landing/motionKit";
import { Link } from "react-router-dom";
import { Menu, X } from "lucide-react";
import { BrandMark } from "@/components/BrandMark";
import { COMPANY } from "@/lib/company";
import { MARKETING_PATHS } from "@/lib/site";
import { APP_LANGUAGES, useTranslation } from "@/i18n";

const NAV = [
  { href: "/features", id: "WEB-143" },
  { href: "/benefits", id: "WEB-144" },
  { href: "/how-it-works", id: "WEB-145" },
  { href: "/pricing", id: "WEB-002" },
  { href: "/download", id: "WEB-003" },
  { href: "/support", id: "WEB-049" },
] as const;

const FOOTER_LABELS: Record<string, string> = {
  "/features": "WEB-143",
  "/benefits": "WEB-144",
  "/how-it-works": "WEB-145",
  "/pricing": "WEB-002",
  "/download": "WEB-003",
  "/about": "WEB-148",
  "/contact": "WEB-221",
  "/support": "WEB-049",
  "/faq": "WEB-237",
};

export function MarketingShell({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const { t, lang, setLang } = useTranslation();

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#030712] text-slate-900 dark:text-slate-100 relative overflow-x-hidden selection:bg-[#1A6FFF] selection:text-white">
      <a href="#main" className="skip-link">
        {t("WEB-146")}
      </a>
      <div className="liquid-orb liquid-orb--blue w-[500px] h-[500px] -top-32 -left-32" aria-hidden="true" />
      <div className="liquid-orb liquid-orb--cyan w-[420px] h-[420px] top-[28%] -right-40" aria-hidden="true" />

      <header className="sella-safe-top sticky top-0 z-50 border-b border-slate-200/80 dark:border-white/10 bg-white/80 dark:bg-slate-950/70 backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <Link to="/" className="flex items-center gap-2 min-w-0" onClick={() => setOpen(false)}>
            <BrandMark variant="icon" size="sm" framed={false} />
            <span className="font-black text-xl tracking-tight">Sella</span>
          </Link>

          <nav className="hidden lg:flex items-center gap-5 text-xs font-semibold text-slate-600 dark:text-white/70">
            {NAV.map((item) => (
              <Link key={item.href} to={item.href} className="hover:text-slate-900 dark:hover:text-white transition-colors">
                {t(item.id)}
              </Link>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <label className="sr-only" htmlFor="marketing-language">
              {t("WEB-051")}
            </label>
            <select
              id="marketing-language"
              value={lang}
              onChange={(event) => setLang(event.target.value as (typeof APP_LANGUAGES)[number]["id"])}
              className="h-11 w-[96px] rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-950 px-2 text-xs font-semibold"
            >
              {APP_LANGUAGES.map((language) => (
                <option key={language.id} value={language.id}>
                  {language.label}
                </option>
              ))}
            </select>
            <Link to="/login" className="hidden sm:inline text-xs font-semibold px-3 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/5">
              {t("WEB-004")}
            </Link>
            <Link
              to="/login"
              className="hidden sm:inline h-9 px-4 rounded-xl text-xs font-bold bg-[#1A6FFF] text-white shadow-lg shadow-blue-500/20 inline-flex items-center"
            >
              {t("WEB-147")}
            </Link>
            <button
              type="button"
              className="lg:hidden w-11 h-11 rounded-full border border-slate-200 dark:border-white/10 inline-flex items-center justify-center"
              aria-expanded={open}
              aria-label={open ? t("WEB-053") : t("WEB-052")}
              onClick={() => setOpen((v) => !v)}
            >
              {open ? <X size={16} /> : <Menu size={16} />}
            </button>
          </div>
        </div>
        {open && (
          <nav className="lg:hidden border-t border-slate-200/80 dark:border-white/10 px-4 py-3 grid gap-1 bg-white/95 dark:bg-slate-950/95">
            {NAV.map((item) => (
              <Link
                key={item.href}
                to={item.href}
                onClick={() => setOpen(false)}
                className="px-2 py-2.5 text-sm font-semibold rounded-lg hover:bg-slate-100 dark:hover:bg-white/5"
              >
                {t(item.id)}
              </Link>
            ))}
            <Link to="/about" onClick={() => setOpen(false)} className="px-2 py-2.5 text-sm font-semibold rounded-lg">
              {t("WEB-148")}
            </Link>
            <Link to="/login" onClick={() => setOpen(false)} className="px-2 py-2.5 text-sm font-bold text-[#1A6FFF]">
              {t("WEB-149")}
            </Link>
          </nav>
        )}
      </header>

      <main id="main" className="relative z-10">
        <PageEnter>{children}</PageEnter>
      </main>

      <footer className="relative z-10 border-t border-slate-200/80 dark:border-white/10 py-12 px-4 sm:px-6">
        <div className="max-w-7xl mx-auto grid gap-8 md:grid-cols-[1.2fr_2fr]">
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <BrandMark variant="icon" size="xs" framed={false} />
              <span className="font-bold">Sella</span>
            </div>
            <p className="text-xs text-slate-500 dark:text-white/50 max-w-xs leading-relaxed">
              {t("WEB-150", { company: COMPANY.legalName })}
            </p>
          </div>
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-slate-500 dark:text-white/50">
            {MARKETING_PATHS.map((path) => (
              <Link key={path} to={path} className="hover:text-slate-900 dark:hover:text-white capitalize">
                {t(FOOTER_LABELS[path])}
              </Link>
            ))}
            <Link to="/docs" className="hover:text-slate-900 dark:hover:text-white">
              {t("WEB-151")}
            </Link>
            <Link to="/privacy" className="hover:text-slate-900 dark:hover:text-white">
              {t("MISC-011")}
            </Link>
            <Link to="/terms" className="hover:text-slate-900 dark:hover:text-white">
              {t("MISC-010")}
            </Link>
            <Link to="/delete-account" className="hover:text-slate-900 dark:hover:text-white">
              {t("WEB-152")}
            </Link>
            <a href={`mailto:${COMPANY.businessEmail}`} className="hover:text-slate-900 dark:hover:text-white">
              {COMPANY.businessEmail}
            </a>
          </div>
        </div>
        <p className="max-w-7xl mx-auto mt-8 text-[11px] text-slate-400 dark:text-white/40">
          © {new Date().getFullYear()} {COMPANY.legalName}. All rights reserved.
        </p>
      </footer>
    </div>
  );
}

export function MarketingIntro({
  kicker,
  title,
  lede,
}: {
  kicker: string;
  title: string;
  lede: string;
}) {
  return (
    <header className="max-w-3xl mx-auto text-center px-4 pt-14 pb-8 space-y-3">
      <p className="text-xs font-bold uppercase tracking-widest text-[#1A6FFF]">{kicker}</p>
      <h1 className="text-4xl sm:text-5xl font-black tracking-tight">{title}</h1>
      <p className="text-sm sm:text-base text-slate-600 dark:text-white/65 leading-relaxed">{lede}</p>
    </header>
  );
}
