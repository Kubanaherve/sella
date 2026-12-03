import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, animate, motion, useInView, useReducedMotion, type Transition } from "framer-motion";
import {
  ArrowRight,
  Boxes,
  Building2,
  Calculator,
  ChevronDown,
  FileText,
  KeyRound,
  Mail,
  MapPin,
  Menu,
  MessageCircle,
  Play,
  Receipt,
  ShieldCheck,
  Store,
  WifiOff,
  X,
  Zap,
} from "lucide-react";
import { BrandMark } from "@/components/BrandMark";
import { Seo } from "@/components/marketing/Seo";
import { PricingCards } from "@/components/marketing/PricingCards";
import { DownloadCenter } from "@/components/marketing/DownloadCenter";
import { DeviceShowcase, ScreensGallery, WorkflowSwitcher } from "@/components/landing/DeviceFrames";
import { LANDING_COPY, landingLang, type LandingCopy, type LandingLang } from "@/components/landing/landingCopy";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useAppLanguage } from "@/i18n/useAppLanguage";
import { setAppLanguage } from "@/lib/appLanguage";
import { COMPANY } from "@/lib/company";
import { isNativeApp } from "@/lib/platform";

const SPRING: Transition = { type: "spring", damping: 18, stiffness: 140 };
const DISPLAY = "font-['Sora',Inter,sans-serif]";
const PROMO_VIDEO = "/media/sella-promo.mp4";

/** Example week shown in the metrics band. Sums to 184,800 RWF. */
const WEEK_RWF = [28_400, 33_100, 41_800, 36_200, 45_300] as const;
const WEEK_TOTAL = WEEK_RWF.reduce((sum, n) => sum + n, 0);
const WEEK_MAX = Math.max(...WEEK_RWF);

const formatNumber = (n: number) => new Intl.NumberFormat("en-US").format(Math.round(n));

/**
 * The tour button shows only when the promo video really exists. Vercel
 * rewrites unknown paths to index.html, so a 200 alone proves nothing:
 * the response must also be a video.
 */
function usePromoVideo(): boolean {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch(PROMO_VIDEO, { method: "HEAD", signal: controller.signal })
      .then((res) => {
        const type = res.headers.get("content-type") || "";
        setAvailable(res.ok && type.startsWith("video/"));
      })
      .catch(() => setAvailable(false));
    return () => controller.abort();
  }, []);
  return available;
}

/* ───────────────────────────── Navbar ───────────────────────────── */

function LanguagePill({ lang, label }: { lang: LandingLang; label: string }) {
  const reduce = useReducedMotion();
  const options: LandingLang[] = ["en", "rw"];
  return (
    <div role="group" aria-label={label} className="relative inline-flex rounded-full border border-white/15 bg-white/5 p-0.5">
      {options.map((option) => {
        const selected = option === lang;
        return (
          <button
            key={option}
            type="button"
            aria-pressed={selected}
            onClick={() => setAppLanguage(option)}
            className={`relative h-8 min-w-[2.6rem] rounded-full px-2.5 text-[11px] font-bold uppercase tracking-wide transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] ${
              selected ? "text-[#040816]" : "text-slate-300 hover:text-white"
            }`}
          >
            {selected && (
              <motion.span
                layoutId="landing-lang-pill"
                className="absolute inset-0 rounded-full bg-white"
                transition={reduce ? { duration: 0 } : SPRING}
              />
            )}
            <span className="relative">{option}</span>
          </button>
        );
      })}
    </div>
  );
}

function Navbar({ copy, lang, native }: { copy: LandingCopy; lang: LandingLang; native: boolean }) {
  const [open, setOpen] = useState(false);
  const links: { href: string; label: string; route?: boolean }[] = [
    { href: "#features", label: copy.nav.features },
    { href: "#demo", label: copy.nav.demo },
    { href: "#pricing", label: copy.nav.pricing },
    { href: "#downloads", label: copy.nav.downloads },
    { href: "/support", label: copy.nav.support, route: true },
  ];

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <header className="sticky top-0 z-50 border-b border-white/10 bg-[#040816]/75 backdrop-blur-xl supports-[backdrop-filter]:bg-[#040816]/60">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
        <Link to="/" className="flex shrink-0 items-center gap-2.5" aria-label="Sella">
          <BrandMark variant="icon" size="sm" framed={false} />
          <span className={`${DISPLAY} text-lg font-bold tracking-tight text-white`}>Sella</span>
        </Link>

        <nav aria-label="Main" className="hidden items-center gap-6 text-[13px] font-medium text-slate-300 lg:flex">
          {links.map((link) =>
            link.route ? (
              <Link key={link.href} to={link.href} className="transition-colors hover:text-white">
                {link.label}
              </Link>
            ) : (
              <a key={link.href} href={link.href} className="transition-colors hover:text-white">
                {link.label}
              </a>
            )
          )}
        </nav>

        <div className="flex shrink-0 items-center gap-2">
          <div className="hidden sm:block">
            <LanguagePill lang={lang} label={copy.nav.language} />
          </div>
          {!native && (
            <Link
              to="/login"
              className="hidden px-2 text-[13px] font-semibold text-slate-200 transition-colors hover:text-white md:inline-flex"
            >
              {copy.nav.signIn}
            </Link>
          )}
          {!native && (
            <Link
              to="/signup"
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#1A6FFF] px-3.5 text-xs font-bold text-white shadow-[0_0_0_1px_rgba(59,130,246,0.6),0_8px_24px_-6px_rgba(26,111,255,0.85)] transition-colors hover:bg-[#3B82F6] sm:px-4"
            >
              <span className="hidden sm:inline">{copy.nav.trial}</span>
              <span className="sm:hidden">{copy.nav.trialShort}</span>
              <ArrowRight size={13} />
            </Link>
          )}
          <button
            type="button"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-white/15 text-white lg:hidden"
            aria-expanded={open}
            aria-controls="landing-mobile-menu"
            aria-label={open ? copy.nav.closeMenu : copy.nav.openMenu}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>
      </div>

      <AnimatePresence initial={false}>
        {open && (
          <motion.nav
            id="landing-mobile-menu"
            aria-label="Mobile"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.18 }}
            className="border-t border-white/10 bg-[#040816]/95 px-4 pb-4 pt-2 lg:hidden"
          >
            <div className="flex items-center justify-between border-b border-white/10 py-3 sm:hidden">
              <span className="text-xs font-semibold text-slate-400">{copy.nav.language}</span>
              <LanguagePill lang={lang} label={copy.nav.language} />
            </div>
            {links.map((link) =>
              link.route ? (
                <Link
                  key={link.href}
                  to={link.href}
                  onClick={() => setOpen(false)}
                  className="block py-3 text-sm font-medium text-slate-200"
                >
                  {link.label}
                </Link>
              ) : (
                <a
                  key={link.href}
                  href={link.href}
                  onClick={() => setOpen(false)}
                  className="block py-3 text-sm font-medium text-slate-200"
                >
                  {link.label}
                </a>
              )
            )}
            {!native && (
              <Link
                to="/login"
                onClick={() => setOpen(false)}
                className="mt-2 flex min-h-11 items-center justify-center rounded-xl border border-white/15 text-sm font-semibold text-white"
              >
                {copy.nav.signIn}
              </Link>
            )}
          </motion.nav>
        )}
      </AnimatePresence>
    </header>
  );
}

/* ───────────────────────────── Hero ───────────────────────────── */

function Hero({ copy, native }: { copy: LandingCopy; native: boolean }) {
  const reduce = useReducedMotion();
  const hasVideo = usePromoVideo();
  const [tourOpen, setTourOpen] = useState(false);
  const rise = (delay: number) =>
    reduce
      ? {}
      : {
          initial: { opacity: 0, y: 16 },
          animate: { opacity: 1, y: 0 },
          transition: { ...SPRING, delay },
        };

  return (
    <section className="relative overflow-hidden bg-[linear-gradient(180deg,#040816_0%,#0A1A44_100%)] text-white">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_50%_at_75%_30%,rgba(26,111,255,0.28),transparent_70%),radial-gradient(40%_40%_at_10%_90%,rgba(59,130,246,0.18),transparent_70%)]"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-[0.07] [background-image:linear-gradient(rgba(255,255,255,0.6)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.6)_1px,transparent_1px)] [background-size:48px_48px] [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_75%)]"
      />

      <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-4 pb-16 pt-12 sm:px-6 md:pb-24 md:pt-20 lg:grid-cols-[1fr_1.05fr] lg:gap-8">
        <div className="min-w-0 space-y-6">
          <motion.div
            {...rise(0)}
            className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-medium text-slate-200"
          >
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full rounded-full bg-[#3B82F6] opacity-75 motion-safe:animate-ping" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-[#3B82F6]" />
            </span>
            {copy.hero.eyebrow}
          </motion.div>

          <motion.h1
            {...rise(0.06)}
            className={`${DISPLAY} max-w-xl text-[2.15rem] font-extrabold leading-[1.08] tracking-[-0.03em] sm:text-5xl lg:text-[3.4rem]`}
          >
            {copy.hero.titleA}{" "}
            <span className="bg-[linear-gradient(90deg,#60A5FA,#1A6FFF)] bg-clip-text text-transparent">{copy.hero.titleB}</span>
          </motion.h1>

          <motion.p {...rise(0.12)} className="max-w-lg text-base leading-relaxed text-slate-300 sm:text-lg">
            {copy.hero.pitch}
          </motion.p>

          <motion.div {...rise(0.18)} className="flex flex-col gap-3 sm:flex-row sm:items-center">
            {native ? (
              <a
                href="#demo"
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#1A6FFF] px-6 text-sm font-bold text-white transition-colors hover:bg-[#3B82F6]"
              >
                {copy.hero.seeDemo}
                <ArrowRight size={16} />
              </a>
            ) : (
              <Link
                to="/signup"
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#1A6FFF] px-6 text-sm font-bold text-white shadow-[0_0_0_1px_rgba(96,165,250,0.5),0_16px_40px_-12px_rgba(26,111,255,0.95)] transition-[background-color,transform] hover:bg-[#3B82F6] active:scale-[0.98]"
              >
                {copy.hero.primary}
                <ArrowRight size={16} />
              </Link>
            )}
            {hasVideo ? (
              <button
                type="button"
                onClick={() => setTourOpen(true)}
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-5 text-sm font-semibold text-white transition-colors hover:bg-white/10"
              >
                <Play size={15} className="fill-current text-[#60A5FA]" />
                {copy.hero.tour}
              </button>
            ) : (
              !native && (
                <a
                  href="#demo"
                  className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-5 text-sm font-semibold text-white transition-colors hover:bg-white/10"
                >
                  <Play size={15} className="fill-current text-[#60A5FA]" />
                  {copy.hero.seeDemo}
                </a>
              )
            )}
          </motion.div>

          {!native && (
            <motion.p {...rise(0.24)} className="text-xs text-slate-400">
              {copy.hero.noCard}
            </motion.p>
          )}
        </div>

        <div className="min-w-0">
          <DeviceShowcase copy={copy} />
        </div>
      </div>

      {hasVideo && (
        <Dialog open={tourOpen} onOpenChange={setTourOpen}>
          <DialogContent className="max-w-3xl border-white/10 bg-black p-0 sm:rounded-2xl">
            <DialogTitle className="sr-only">{copy.hero.tour}</DialogTitle>
            <video
              src={PROMO_VIDEO}
              controls
              autoPlay
              playsInline
              className="aspect-video w-full rounded-2xl bg-black"
            />
          </DialogContent>
        </Dialog>
      )}
    </section>
  );
}

/* ───────────────────────────── Metrics band ───────────────────────────── */

function CountUp({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: "-60px" });
  const reduce = useReducedMotion();

  useEffect(() => {
    const el = ref.current;
    if (!el || !inView) return;
    if (reduce) {
      el.textContent = formatNumber(value);
      return;
    }
    const controls = animate(0, value, {
      duration: 1.6,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (v) => {
        el.textContent = formatNumber(v);
      },
    });
    return () => controls.stop();
  }, [inView, reduce, value]);

  return (
    <span ref={ref} className="tabular-nums">
      {reduce ? formatNumber(value) : "0"}
    </span>
  );
}

const BADGE_ICONS = [WifiOff, Boxes, KeyRound, MapPin];

function MetricsBand({ copy }: { copy: LandingCopy }) {
  const reduce = useReducedMotion();
  return (
    <section aria-labelledby="metrics-title" className="relative border-t border-white/5 bg-[#040816] text-white">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 md:py-20 lg:grid-cols-[1fr_1.1fr] lg:items-center">
        <div className="space-y-5">
          <p className="text-xs font-bold uppercase tracking-wider text-[#60A5FA]">{copy.metrics.eyebrow}</p>
          <h2 id="metrics-title" className={`${DISPLAY} text-2xl font-bold tracking-tight sm:text-3xl`}>
            {copy.metrics.title}
          </h2>
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
            <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">{copy.metrics.exampleLabel}</p>
            <p className="mt-2 flex items-baseline gap-2">
              <span className={`${DISPLAY} text-4xl font-extrabold sm:text-5xl`}>
                <CountUp value={WEEK_TOTAL} />
              </span>
              <span className="text-sm font-semibold text-slate-400">{copy.metrics.collected}</span>
            </p>
            <div className="mt-6 flex h-32 items-end gap-2.5 sm:gap-4" aria-hidden>
              {WEEK_RWF.map((amount, i) => (
                <div key={i} className="flex h-full flex-1 flex-col items-center justify-end gap-2">
                  <motion.div
                    className="w-full origin-bottom rounded-t-md bg-[linear-gradient(180deg,#3B82F6,#1A6FFF)] shadow-[0_0_20px_-4px_rgba(26,111,255,0.7)]"
                    style={{ height: `${(amount / WEEK_MAX) * 100}%` }}
                    initial={reduce ? false : { scaleY: 0, opacity: 0.4 }}
                    whileInView={{ scaleY: 1, opacity: 1 }}
                    viewport={{ once: true, margin: "-40px" }}
                    transition={{ ...SPRING, delay: reduce ? 0 : 0.15 + i * 0.09 }}
                  />
                  <span className="text-[10px] font-medium text-slate-400">{copy.metrics.days[i]}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <ul className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2">
          {copy.metrics.badges.map((badge, i) => {
            const Icon = BADGE_ICONS[i];
            return (
              <motion.li
                key={badge.title}
                initial={reduce ? false : { opacity: 0, y: 14 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ ...SPRING, delay: reduce ? 0 : i * 0.08 }}
                className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#1A6FFF]/15 text-[#60A5FA]">
                  <Icon size={18} />
                </span>
                <p className="mt-4 text-sm font-bold text-white">{badge.title}</p>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">{badge.body}</p>
              </motion.li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

/* ───────────────────────────── Bento features ───────────────────────────── */

const UNIT_CHIPS = ["pcs", "kg", "L", "ml", "crate", "bottle", "box", "bag", "pack", "portion", "can", "bundle"];

function SectionHeading({ eyebrow, title, subtitle, id }: { eyebrow: string; title: string; subtitle?: string; id: string }) {
  return (
    <div className="mx-auto max-w-2xl space-y-3 text-center">
      <p className="text-xs font-bold uppercase tracking-wider text-[#1A6FFF]">{eyebrow}</p>
      <h2 id={id} className={`${DISPLAY} text-2xl font-bold tracking-tight text-slate-900 sm:text-[2.1rem] sm:leading-tight`}>
        {title}
      </h2>
      {subtitle && <p className="text-sm leading-relaxed text-slate-600 sm:text-base">{subtitle}</p>}
    </div>
  );
}

function BentoCard({
  title,
  body,
  icon,
  pro,
  proLabel,
  className = "",
  children,
  index,
}: {
  title: string;
  body: string;
  icon: ReactNode;
  pro?: boolean;
  proLabel: string;
  className?: string;
  children?: ReactNode;
  index: number;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.article
      initial={reduce ? false : { opacity: 0, y: 18 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ ...SPRING, delay: reduce ? 0 : (index % 3) * 0.07 }}
      className={`group relative flex flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-shadow hover:shadow-[0_20px_40px_-24px_rgba(15,23,42,0.25)] ${className}`}
    >
      <div className="flex items-start justify-between gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1A6FFF]/10 text-[#1A6FFF]">{icon}</span>
        {pro && (
          <span className="rounded-full border border-[#1A6FFF]/30 bg-[#1A6FFF]/5 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#1A6FFF]">
            {proLabel}
          </span>
        )}
      </div>
      <h3 className="mt-5 text-base font-bold text-slate-900 sm:text-lg">{title}</h3>
      <p className="mt-2 text-sm leading-relaxed text-slate-600">{body}</p>
      {children && <div className="mt-6">{children}</div>}
    </motion.article>
  );
}

function FeatureBento({ copy }: { copy: LandingCopy }) {
  const [stock, ideni, receipt, pin, close, ebm] = copy.features.items;
  const pro = copy.features.pro;
  return (
    <section id="features" aria-labelledby="features-title" className="scroll-mt-20 bg-[#F8FAFC] py-16 md:py-24">
      <div className="mx-auto max-w-6xl space-y-12 px-4 sm:px-6">
        <SectionHeading id="features-title" eyebrow={copy.features.eyebrow} title={copy.features.title} subtitle={copy.features.subtitle} />

        <div className="grid grid-cols-1 gap-4 md:grid-cols-6">
          <BentoCard index={0} title={stock.title} body={stock.body} icon={<Boxes size={20} />} pro proLabel={pro} className="md:col-span-4">
            <div className="flex flex-wrap gap-1.5" aria-hidden>
              {UNIT_CHIPS.map((unit) => (
                <span key={unit} className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[11px] text-slate-600">
                  {unit}
                </span>
              ))}
              <span className="rounded-lg bg-[#1A6FFF] px-2 py-1 font-mono text-[11px] font-bold text-white">+5</span>
            </div>
          </BentoCard>

          <BentoCard index={1} title={ideni.title} body={ideni.body} icon={<MessageCircle size={20} />} proLabel={pro} className="md:col-span-2">
            <div className="rounded-2xl bg-[#E7FBEF] p-3 text-[12px] leading-snug text-slate-800" aria-hidden>
              <p className="font-semibold text-[#128C4A]">WhatsApp</p>
              <p className="mt-1">Mwiriwe Mukamana 🙏 · Ideni: <span className="font-bold tabular-nums">24,000 FRW</span></p>
            </div>
          </BentoCard>

          <BentoCard index={2} title={receipt.title} body={receipt.body} icon={<FileText size={20} />} proLabel={pro} className="md:col-span-2" />
          <BentoCard index={3} title={pin.title} body={pin.body} icon={<KeyRound size={20} />} pro proLabel={pro} className="md:col-span-2">
            <div className="flex gap-2" aria-hidden>
              {[0, 1, 2, 3].map((n) => (
                <span key={n} className="flex h-10 w-9 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-lg text-slate-900">
                  •
                </span>
              ))}
            </div>
          </BentoCard>
          <BentoCard index={4} title={close.title} body={close.body} icon={<Calculator size={20} />} pro proLabel={pro} className="md:col-span-2" />

          <BentoCard index={5} title={ebm.title} body={ebm.body} icon={<Receipt size={20} />} pro proLabel={pro} className="md:col-span-6">
            <div className="inline-flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1 text-xs font-semibold" aria-hidden>
              {copy.features.ebmModes.map((mode, i) => (
                <span
                  key={mode}
                  className={`rounded-lg px-3 py-1.5 ${i === 1 ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"}`}
                >
                  {mode}
                </span>
              ))}
            </div>
          </BentoCard>
        </div>
      </div>
    </section>
  );
}

/* ───────────────────────────── Steps ───────────────────────────── */

const STEP_ICONS = [Store, Boxes, Zap];

function Steps({ copy }: { copy: LandingCopy }) {
  const reduce = useReducedMotion();
  return (
    <section aria-labelledby="steps-title" className="border-y border-slate-200 bg-white py-16 md:py-20">
      <div className="mx-auto max-w-6xl space-y-10 px-4 sm:px-6">
        <SectionHeading id="steps-title" eyebrow={copy.steps.eyebrow} title={copy.steps.title} />
        <ol className="relative grid grid-cols-1 gap-4 md:grid-cols-3 md:gap-6">
          <span aria-hidden className="absolute left-[16%] right-[16%] top-7 hidden h-px bg-[linear-gradient(90deg,transparent,#BFD3FF,transparent)] md:block" />
          {copy.steps.items.map((step, i) => {
            const Icon = STEP_ICONS[i];
            return (
              <motion.li
                key={step.title}
                initial={reduce ? false : { opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ ...SPRING, delay: reduce ? 0 : i * 0.1 }}
                className="relative flex gap-4 rounded-2xl border border-slate-200 bg-[#F8FAFC] p-5 md:flex-col md:items-center md:bg-transparent md:border-transparent md:text-center"
              >
                <span className="relative flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[linear-gradient(135deg,#0B3FCC,#1A6FFF)] text-white shadow-[0_12px_24px_-10px_rgba(26,111,255,0.8)]">
                  <Icon size={22} />
                  <span className="absolute -right-1.5 -top-1.5 flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-[#040816] text-[11px] font-bold tabular-nums">
                    {i + 1}
                  </span>
                </span>
                <div>
                  <h3 className="text-base font-bold text-slate-900">{step.title}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-slate-600">{step.body}</p>
                </div>
              </motion.li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}

/* ───────────────────────────── FAQ ───────────────────────────── */

function Faq({ copy }: { copy: LandingCopy }) {
  const reduce = useReducedMotion();
  const [open, setOpen] = useState<number | null>(0);
  return (
    <section aria-labelledby="faq-title" className="bg-[#F8FAFC] py-16 md:py-24">
      <div className="mx-auto max-w-3xl space-y-10 px-4 sm:px-6">
        <SectionHeading id="faq-title" eyebrow={copy.faq.eyebrow} title={copy.faq.title} />
        <div className="divide-y divide-slate-200 overflow-hidden rounded-3xl border border-slate-200 bg-white">
          {copy.faq.items.map((item, i) => {
            const expanded = open === i;
            const panelId = `faq-panel-${i}`;
            return (
              <div key={item.q}>
                <h3>
                  <button
                    type="button"
                    aria-expanded={expanded}
                    aria-controls={panelId}
                    onClick={() => setOpen(expanded ? null : i)}
                    className="flex min-h-14 w-full items-center justify-between gap-4 px-5 py-4 text-left text-sm font-semibold text-slate-900 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1A6FFF]/40 sm:px-6 sm:text-base"
                  >
                    <span>{item.q}</span>
                    <motion.span
                      animate={{ rotate: expanded ? 180 : 0 }}
                      transition={reduce ? { duration: 0 } : SPRING}
                      className="shrink-0 text-slate-400"
                    >
                      <ChevronDown size={18} />
                    </motion.span>
                  </button>
                </h3>
                <AnimatePresence initial={false}>
                  {expanded && (
                    <motion.div
                      id={panelId}
                      role="region"
                      initial={reduce ? { opacity: 0 } : { height: 0, opacity: 0 }}
                      animate={reduce ? { opacity: 1 } : { height: "auto", opacity: 1 }}
                      exit={reduce ? { opacity: 0 } : { height: 0, opacity: 0 }}
                      transition={reduce ? { duration: 0.12 } : { type: "spring", damping: 26, stiffness: 220 }}
                      className="overflow-hidden"
                    >
                      <p className="px-5 pb-5 text-sm leading-relaxed text-slate-600 sm:px-6">{item.a}</p>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

/* ───────────────────────────── Closing CTA & footer ───────────────────────────── */

function ClosingCta({ copy }: { copy: LandingCopy }) {
  return (
    <section className="relative overflow-hidden bg-[linear-gradient(135deg,#0A1A44_0%,#040816_100%)] text-white">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(50%_80%_at_50%_0%,rgba(26,111,255,0.35),transparent_70%)]"
      />
      <div className="relative mx-auto flex max-w-4xl flex-col items-center gap-5 px-4 py-16 text-center sm:px-6 md:py-20">
        <h2 className={`${DISPLAY} text-2xl font-bold tracking-tight sm:text-4xl`}>{copy.cta.title}</h2>
        <p className="max-w-md text-sm text-slate-300 sm:text-base">{copy.cta.body}</p>
        <Link
          to="/signup"
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#1A6FFF] px-6 text-sm font-bold text-white shadow-[0_0_0_1px_rgba(96,165,250,0.5),0_16px_40px_-12px_rgba(26,111,255,0.95)] transition-colors hover:bg-[#3B82F6]"
        >
          {copy.cta.button}
          <ArrowRight size={16} />
        </Link>
      </div>
    </section>
  );
}

function Footer({ copy }: { copy: LandingCopy }) {
  const linkClass = "text-slate-400 transition-colors hover:text-white";
  return (
    <footer className="border-t border-white/10 bg-[#040816] text-sm text-slate-400">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div className="space-y-4">
          <div className="flex items-center gap-2.5">
            <BrandMark variant="icon" size="sm" framed={false} />
            <span className={`${DISPLAY} text-lg font-bold text-white`}>Sella</span>
          </div>
          <p className="max-w-xs leading-relaxed">{copy.footer.tagline}</p>
        </div>

        <div className="space-y-3">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-200">{copy.footer.product}</p>
          <ul className="space-y-2">
            <li><a href="#features" className={linkClass}>{copy.nav.features}</a></li>
            <li><a href="#demo" className={linkClass}>{copy.nav.demo}</a></li>
            <li><a href="#pricing" className={linkClass}>{copy.nav.pricing}</a></li>
            <li><a href="#downloads" className={linkClass}>{copy.nav.downloads}</a></li>
          </ul>
        </div>

        <div className="space-y-3">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-200">{copy.footer.legal}</p>
          <ul className="space-y-2">
            <li><Link to="/privacy" className={linkClass}>{copy.footer.privacy}</Link></li>
            <li><Link to="/terms" className={linkClass}>{copy.footer.terms}</Link></li>
            <li><Link to="/delete-account" className={linkClass}>{copy.footer.deleteAccount}</Link></li>
            <li><Link to="/support" className={linkClass}>{copy.footer.support}</Link></li>
          </ul>
        </div>

        <div className="space-y-3">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-200">{copy.footer.company}</p>
          <address className="space-y-2 not-italic">
            <p className="flex items-start gap-2 text-slate-300">
              <Building2 size={15} className="mt-0.5 shrink-0 text-[#60A5FA]" />
              {COMPANY.registeredName}
            </p>
            <p className="flex items-start gap-2">
              <MapPin size={15} className="mt-0.5 shrink-0 text-[#60A5FA]" />
              {COMPANY.address}
            </p>
            <p className="flex items-start gap-2">
              <Mail size={15} className="mt-0.5 shrink-0 text-[#60A5FA]" />
              <a href={`mailto:${COMPANY.businessEmail}`} className={`${linkClass} break-all`}>
                {COMPANY.businessEmail}
              </a>
            </p>
          </address>
        </div>
      </div>

      <div className="border-t border-white/10">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-6 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>
            © {new Date().getFullYear()} {COMPANY.registeredName}. {copy.footer.rights}
          </p>
          <p className="flex items-center gap-1.5">
            <ShieldCheck size={13} className="text-emerald-500" />
            {copy.footer.madeIn}
          </p>
        </div>
      </div>
    </footer>
  );
}

/* ───────────────────────────── Page ───────────────────────────── */

export default function LandingPage() {
  const appLang = useAppLanguage();
  const lang = landingLang(appLang);
  const copy = LANDING_COPY[lang];
  const native = isNativeApp();

  return (
    <div lang={lang} dir="ltr" className="min-h-screen overflow-x-hidden bg-[#040816] font-sans text-slate-900 antialiased selection:bg-[#1A6FFF] selection:text-white">
      <Seo title={copy.seoTitle} description={copy.seoDescription} path="/" />

      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[60] focus:rounded-lg focus:bg-[#1A6FFF] focus:px-4 focus:py-2 focus:font-semibold focus:text-white"
      >
        {copy.skip}
      </a>

      <Navbar copy={copy} lang={lang} native={native} />

      <main id="main-content">
        <Hero copy={copy} native={native} />
        <MetricsBand copy={copy} />
        <FeatureBento copy={copy} />

        <section id="demo" aria-labelledby="demo-title" className="scroll-mt-20 bg-white py-16 md:py-24">
          <div className="mx-auto max-w-6xl space-y-12 px-4 sm:px-6">
            <SectionHeading id="demo-title" eyebrow={copy.workflow.eyebrow} title={copy.workflow.title} subtitle={copy.workflow.subtitle} />
            <WorkflowSwitcher copy={copy} />
          </div>
        </section>

        <section aria-labelledby="gallery-title" className="overflow-hidden border-t border-slate-200 bg-[#F8FAFC] py-16 md:py-24">
          <div className="mx-auto max-w-6xl space-y-10 px-4 sm:px-6">
            <SectionHeading id="gallery-title" eyebrow={copy.gallery.eyebrow} title={copy.gallery.title} subtitle={copy.gallery.subtitle} />
            <ScreensGallery copy={copy} />
          </div>
        </section>

        <Steps copy={copy} />

        <section id="pricing" aria-labelledby="pricing-title" className="scroll-mt-20 bg-white py-16 md:py-24">
          <div className="mx-auto max-w-6xl space-y-10 px-4 sm:px-6">
            <SectionHeading id="pricing-title" eyebrow={copy.pricing.eyebrow} title={copy.pricing.title} subtitle={copy.pricing.subtitle} />
            <PricingCards />
          </div>
        </section>

        <section id="downloads" aria-labelledby="downloads-title" className="scroll-mt-20 border-t border-slate-200 bg-[#F8FAFC] py-16 md:py-24">
          <div className="mx-auto max-w-6xl space-y-12 px-4 sm:px-6">
            <SectionHeading id="downloads-title" eyebrow={copy.downloads.eyebrow} title={copy.downloads.title} subtitle={copy.downloads.subtitle} />
            <DownloadCenter />
          </div>
        </section>

        <Faq copy={copy} />
        {!native && <ClosingCta copy={copy} />}
      </main>

      <Footer copy={copy} />
    </div>
  );
}
