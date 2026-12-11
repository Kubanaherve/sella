import { useEffect, useState, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { PageEnter, EASE_OUT } from "@/components/landing/motionKit";
import { Link } from "react-router-dom";
import { Menu, X } from "lucide-react";
import { BrandMark } from "@/components/BrandMark";
import { APP_LANGUAGES, t, type CatalogueId } from "@/i18n";
import { useAppLanguage } from "@/i18n/useAppLanguage";
import { setAppLanguage, type AppLanguage } from "@/lib/appLanguage";
import { COMPANY } from "@/lib/company";
import { isNativeApp } from "@/lib/platform";

const LINKS = [
  { href: "/#register", id: "WEB-001" },
  { href: "/pricing", id: "WEB-002" },
  { href: "/download", id: "WEB-003" },
  { href: "/support", id: "WEB-049" },
] as const;

export function PublicShell({ children }: { children: ReactNode }) {
  const lang = useAppLanguage();
  const [open, setOpen] = useState(false);
  const native = isNativeApp();
  const reduce = useReducedMotion();

  useEffect(() => {
    const root = document.documentElement;
    root.classList.add("sella-marketing");
    return () => root.classList.remove("sella-marketing");
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div className="sella-public min-h-screen overflow-x-clip" dir={lang === "ar" ? "rtl" : "ltr"}>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:bg-white focus:px-3 focus:py-2">
        {lang === "rw" ? "Simbuka ku birimo" : "Skip to content"}
      </a>
      <header className="sella-safe-top sticky top-0 z-30 border-b border-[#E6E6E6] bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-2 px-3 sm:px-4">
          <Link to="/" className="flex shrink-0 items-center gap-2" aria-label="Sella" onClick={() => setOpen(false)}>
            <BrandMark variant="icon" size="sm" framed={false} />
            <span className="text-[15px] font-semibold tracking-tight">Sella</span>
          </Link>
          <nav className="hidden items-center gap-6 text-[13px] text-[#4B4B4B] md:flex" aria-label={t("WEB-001" as CatalogueId)}>
            {LINKS.map((item) => (
              <Link key={item.href} to={item.href} className="transition-colors hover:text-[#141414]">
                {t(item.id as CatalogueId)}
              </Link>
            ))}
          </nav>
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <label className="sr-only" htmlFor="site-lang">{t("WEB-051" as CatalogueId)}</label>
            <select
              id="site-lang"
              value={lang}
              onChange={(event) => setAppLanguage(event.target.value as AppLanguage)}
              className="h-10 w-[116px] shrink-0 rounded-md border border-[#E6E6E6] bg-white px-1.5 text-[12px] sm:h-11 sm:w-[124px] sm:px-2 sm:text-[13px]"
            >
              {APP_LANGUAGES.map((item) => (
                <option key={item.id} value={item.id}>{item.label}</option>
              ))}
            </select>
            {!native && (
              <Link to="/login" className="hidden h-10 shrink-0 items-center px-2 text-[13px] font-medium transition-colors hover:text-brand-deep sm:inline-flex">
                {t("WEB-004" as CatalogueId)}
              </Link>
            )}
            {!native && (
              <Link to="/signup" className="sella-cta hidden h-10 shrink-0 items-center rounded-md bg-brand-deep px-3 text-[13px] font-semibold text-white hover:bg-brand sm:inline-flex">
                {t("WEB-005" as CatalogueId)}
              </Link>
            )}
            <button
              type="button"
              className="inline-flex h-11 min-h-11 w-11 min-w-11 shrink-0 items-center justify-center rounded-lg border border-[#E6E6E6] md:hidden"
              aria-expanded={open}
              aria-controls="public-mobile-menu"
              aria-label={open ? t("WEB-053" as CatalogueId) : t("WEB-052" as CatalogueId)}
              onClick={() => setOpen((value) => !value)}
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
                  {open ? <X size={18} /> : <Menu size={18} />}
                </motion.span>
              </AnimatePresence>
            </button>
          </div>
        </div>
        <AnimatePresence initial={false}>
          {open && (
            <motion.nav
              id="public-mobile-menu"
              initial={reduce ? { opacity: 0 } : { opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, y: -6 }}
              transition={{ duration: 0.28, ease: EASE_OUT }}
              className="grid gap-0.5 border-t border-[#E6E6E6] bg-white px-3 py-3 text-sm md:hidden"
            >
              {LINKS.map((item, i) => (
                <motion.div
                  key={item.href}
                  initial={reduce ? false : { opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.28, ease: EASE_OUT, delay: reduce ? 0 : 0.04 * i }}
                >
                  <Link to={item.href} className="block rounded-lg px-2 py-3" onClick={() => setOpen(false)}>
                    {t(item.id as CatalogueId)}
                  </Link>
                </motion.div>
              ))}
              {!native && (
                <Link to="/login" className="rounded-lg px-2 py-3" onClick={() => setOpen(false)}>{t("WEB-004" as CatalogueId)}</Link>
              )}
              {!native && (
                <Link
                  to="/signup"
                  className="mt-1 flex min-h-11 items-center justify-center rounded-xl bg-brand-deep font-semibold text-white"
                  onClick={() => setOpen(false)}
                >
                  {t("WEB-005" as CatalogueId)}
                </Link>
              )}
            </motion.nav>
          )}
        </AnimatePresence>
      </header>
      <main id="main"><PageEnter>{children}</PageEnter></main>
      <footer className="border-t border-[#E6E6E6]">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 text-[13px] text-[#4B4B4B] sm:flex-row sm:justify-between">
          <p className="min-w-0">
            <span className="font-semibold text-[#141414]">Sella</span>
            <span className="mt-1 block max-w-sm break-words">{COMPANY.legalName}, Kigali. {COMPANY.businessEmail}</span>
          </p>
          <div className="flex flex-wrap gap-x-5 gap-y-1">
            <Link to="/privacy" className="inline-flex min-h-6 items-center transition-colors hover:text-[#141414]">{t("MISC-011" as CatalogueId)}</Link>
            <Link to="/terms" className="inline-flex min-h-6 items-center transition-colors hover:text-[#141414]">{t("MISC-010" as CatalogueId)}</Link>
            <Link to="/support" className="inline-flex min-h-6 items-center transition-colors hover:text-[#141414]">{t("WEB-049" as CatalogueId)}</Link>
            <Link to="/delete-account" className="inline-flex min-h-6 items-center transition-colors hover:text-[#141414]">{t("WEB-050" as CatalogueId)}</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
