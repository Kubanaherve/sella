import { useEffect, useState, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { PageEnter, EASE_OUT } from "@/components/landing/motionKit";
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
  const reduce = useReducedMotion();

  useEffect(() => {
    const root = document.documentElement;
    root.classList.add("sella-marketing", "sella-smooth-scroll");
    return () => {
      root.classList.remove("sella-marketing", "sella-smooth-scroll");
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div className="relative min-h-screen overflow-x-clip bg-[#F8FAFC] text-slate-900 selection:bg-brand selection:text-white dark:bg-[#030712] dark:text-slate-100">
      <a href="#main" className="skip-link">
        {t("WEB-146")}
      </a>
      <div className="liquid-orb liquid-orb--blue -left-32 -top-32 h-[min(500px,70vw)] w-[min(500px,70vw)]" aria-hidden="true" />
      <div className="liquid-orb liquid-orb--cyan -right-40 top-[28%] h-[min(420px,60vw)] w-[min(420px,60vw)]" aria-hidden="true" />

      <header className="sella-safe-top sticky top-0 z-50 border-b border-slate-200/80 bg-white/80 backdrop-blur-xl dark:border-white/10 dark:bg-slate-950/70">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-2 px-4 sm:h-16 sm:gap-3 sm:px-6">
          <Link to="/" className="flex min-w-0 items-center gap-2" onClick={() => setOpen(false)}>
            <BrandMark variant="icon" size="sm" framed={false} />
            <span className="text-lg font-black tracking-tight sm:text-xl">Sella</span>
          </Link>

          <nav className="hidden items-center gap-5 text-xs font-semibold text-slate-600 dark:text-white/70 lg:flex">
            {NAV.map((item) => (
              <Link key={item.href} to={item.href} className="transition-colors hover:text-slate-900 dark:hover:text-white">
                {t(item.id)}
              </Link>
            ))}
          </nav>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <label className="sr-only" htmlFor="marketing-language">
              {t("WEB-051")}
            </label>
            <select
              id="marketing-language"
              value={lang}
              onChange={(event) => setLang(event.target.value as (typeof APP_LANGUAGES)[number]["id"])}
              className="h-10 w-[88px] rounded-lg border border-slate-200 bg-white px-1.5 text-xs font-semibold dark:border-white/10 dark:bg-slate-950 sm:h-11 sm:w-[96px] sm:px-2"
            >
              {APP_LANGUAGES.map((language) => (
                <option key={language.id} value={language.id}>
                  {language.label}
                </option>
              ))}
            </select>
            <Link to="/login" className="hidden rounded-lg px-3 py-1.5 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-white/5 sm:inline">
              {t("WEB-004")}
            </Link>
            <Link
              to="/login"
              className="hidden h-9 items-center rounded-xl bg-brand px-4 text-xs font-bold text-white shadow-lg shadow-blue-500/20 transition-colors hover:bg-[#3B82F6] sm:inline-flex"
            >
              {t("WEB-147")}
            </Link>
            <button
              type="button"
              className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-slate-200 dark:border-white/10 lg:hidden"
              aria-expanded={open}
              aria-controls="marketing-mobile-menu"
              aria-label={open ? t("WEB-053") : t("WEB-052")}
              onClick={() => setOpen((v) => !v)}
            >
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={open ? "x" : "menu"}
                  initial={reduce ? false : { rotate: -90, opacity: 0 }}
                  animate={{ rotate: 0, opacity: 1 }}
                  exit={reduce ? undefined : { rotate: 90, opacity: 0 }}
                  transition={{ duration: 0.18 }}
                  className="flex"
                >
                  {open ? <X size={16} /> : <Menu size={16} />}
                </motion.span>
              </AnimatePresence>
            </button>
          </div>
        </div>

        <AnimatePresence initial={false}>
          {open && (
            <motion.nav
              id="marketing-mobile-menu"
              initial={reduce ? { opacity: 0 } : { opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, y: -6 }}
              transition={{ duration: 0.28, ease: EASE_OUT }}
              className="grid gap-0.5 border-t border-slate-200/80 bg-white/95 px-3 py-3 dark:border-white/10 dark:bg-slate-950/95 lg:hidden"
            >
              {NAV.map((item, i) => (
                <motion.div
                  key={item.href}
                  initial={reduce ? false : { opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.3, ease: EASE_OUT, delay: reduce ? 0 : 0.04 * i }}
                >
                  <Link
                    to={item.href}
                    onClick={() => setOpen(false)}
                    className="block rounded-xl px-3 py-3 text-sm font-semibold hover:bg-slate-100 dark:hover:bg-white/5"
                  >
                    {t(item.id)}
                  </Link>
                </motion.div>
              ))}
              <Link to="/about" onClick={() => setOpen(false)} className="rounded-xl px-3 py-3 text-sm font-semibold">
                {t("WEB-148")}
              </Link>
              <Link
                to="/login"
                onClick={() => setOpen(false)}
                className="mt-1 flex min-h-11 items-center justify-center rounded-xl bg-brand text-sm font-bold text-white"
              >
                {t("WEB-149")}
              </Link>
            </motion.nav>
          )}
        </AnimatePresence>
      </header>

      <main id="main" className="relative z-10">
        <PageEnter>{children}</PageEnter>
      </main>

      <footer className="relative z-10 border-t border-slate-200/80 px-4 py-10 sm:px-6 sm:py-12 dark:border-white/10">
        <div className="mx-auto grid max-w-7xl gap-8 md:grid-cols-[1.2fr_2fr]">
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <BrandMark variant="icon" size="xs" framed={false} />
              <span className="font-bold">Sella</span>
            </div>
            <p className="max-w-xs text-xs leading-relaxed text-slate-500 dark:text-white/50">
              {t("WEB-150", { company: COMPANY.legalName })}
            </p>
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-white/50 sm:gap-x-5">
            {MARKETING_PATHS.map((path) => (
              <Link key={path} to={path} className="inline-flex min-h-6 items-center capitalize transition-colors hover:text-slate-900 dark:hover:text-white">
                {t(FOOTER_LABELS[path])}
              </Link>
            ))}
            <Link to="/docs" className="transition-colors hover:text-slate-900 dark:hover:text-white">
              {t("WEB-151")}
            </Link>
            <Link to="/privacy" className="transition-colors hover:text-slate-900 dark:hover:text-white">
              {t("MISC-011")}
            </Link>
            <Link to="/terms" className="transition-colors hover:text-slate-900 dark:hover:text-white">
              {t("MISC-010")}
            </Link>
            <Link to="/delete-account" className="transition-colors hover:text-slate-900 dark:hover:text-white">
              {t("WEB-152")}
            </Link>
            <a href={`mailto:${COMPANY.businessEmail}`} className="break-all transition-colors hover:text-slate-900 dark:hover:text-white">
              {COMPANY.businessEmail}
            </a>
          </div>
        </div>
        <p className="mx-auto mt-8 max-w-7xl text-[11px] text-slate-400 dark:text-white/40">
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
    <header className="mx-auto max-w-3xl space-y-3 px-4 pb-6 pt-10 text-center sm:pb-8 sm:pt-14">
      <p className="text-[11px] font-bold uppercase tracking-widest text-brand sm:text-xs">{kicker}</p>
      <h1 className="text-[1.75rem] font-black tracking-tight text-balance sm:text-4xl md:text-5xl">{title}</h1>
      <p className="text-sm leading-relaxed text-slate-600 text-pretty dark:text-white/65 sm:text-base">{lede}</p>
    </header>
  );
}
