import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, animate, motion, useInView, useMotionValueEvent, useReducedMotion, useScroll, useTransform, type Transition } from "framer-motion";
import {
  ArrowRight,
  ArrowUp,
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
import { DeviceShowcase, ScreensGallery, StoryScroll, WorkflowSwitcher } from "@/components/landing/DeviceFrames";
import { EASE_OUT, Magnetic, RevealText, ScrollProgress, SpotlightCard, useActiveSection } from "@/components/landing/motionKit";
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
  const [scrolled, setScrolled] = useState(false);
  const reduce = useReducedMotion();
  const links: { href: string; id?: string; label: string; route?: boolean }[] = [
    { href: "#features", id: "features", label: copy.nav.features },
    { href: "#demo", id: "demo", label: copy.nav.demo },
    { href: "#pricing", id: "pricing", label: copy.nav.pricing },
    { href: "#downloads", id: "downloads", label: copy.nav.downloads },
    { href: "/support", label: copy.nav.support, route: true },
  ];
  const active = useActiveSection(["features", "demo", "pricing", "downloads"]);
  const { scrollY } = useScroll();
  useMotionValueEvent(scrollY, "change", (y) => setScrolled(y > 12));

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <header
      className={`sella-safe-top sticky top-0 z-50 border-b backdrop-blur-xl transition-[background-color,border-color,box-shadow] duration-500 ${
        scrolled
          ? "border-white/10 bg-[#040816]/85 shadow-[0_10px_30px_-20px_rgba(0,0,0,0.9)]"
          : "border-transparent bg-[#040816]/40"
      }`}
    >
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
        <Link to="/" className="group flex shrink-0 items-center gap-2.5" aria-label="Sella">
          <span className="transition-transform duration-500 ease-out group-hover:rotate-[-8deg] group-hover:scale-105">
            <BrandMark variant="icon" size="sm" framed={false} />
          </span>
          <span className={`${DISPLAY} text-lg font-bold tracking-tight text-white`}>Sella</span>
        </Link>

        <nav aria-label="Main" className="hidden items-center gap-1 text-[13px] font-medium text-slate-300 lg:flex">
          {links.map((link) => {
            const isActive = !!link.id && active === link.id;
            const cls = `relative rounded-full px-3 py-1.5 transition-colors hover:text-white ${isActive ? "text-white" : ""}`;
            const inner = (
              <>
                {isActive && (
                  <motion.span
                    layoutId="landing-nav-active"
                    className="absolute inset-0 rounded-full bg-white/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]"
                    transition={reduce ? { duration: 0 } : SPRING}
                  />
                )}
                <span className="relative">{link.label}</span>
              </>
            );
            return link.route ? (
              <Link key={link.href} to={link.href} className={cls}>{inner}</Link>
            ) : (
              <a key={link.href} href={link.href} className={cls} aria-current={isActive ? "true" : undefined}>{inner}</a>
            );
          })}
        </nav>

        <div className="flex shrink-0 items-center gap-2">
          <div className="hidden sm:block">
            <LanguagePill lang={lang} label={copy.nav.language} />
          </div>
          {!native && (
            <Link to="/login" className="hidden px-2 text-[13px] font-semibold text-slate-200 transition-colors hover:text-white md:inline-flex">
              {copy.nav.signIn}
            </Link>
          )}
          {!native && (
            <Magnetic>
              <Link
                to="/signup"
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-brand px-3.5 text-xs font-bold text-white shadow-[0_0_0_1px_rgba(59,130,246,0.6),0_8px_24px_-6px_rgba(26,111,255,0.85)] transition-colors hover:bg-[#3B82F6] sm:px-4"
              >
                <span className="hidden sm:inline">{copy.nav.trial}</span>
                <span className="sm:hidden">{copy.nav.trialShort}</span>
                <ArrowRight size={13} />
              </Link>
            </Magnetic>
          )}
          <button
            type="button"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-white/15 text-white lg:hidden"
            aria-expanded={open}
            aria-controls="landing-mobile-menu"
            aria-label={open ? copy.nav.closeMenu : copy.nav.openMenu}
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
                {open ? <X size={18} /> : <Menu size={18} />}
              </motion.span>
            </AnimatePresence>
          </button>
        </div>
      </div>

      <ScrollProgress className="absolute inset-x-0 bottom-0" />

      <AnimatePresence initial={false}>
        {open && (
          <motion.nav
            id="landing-mobile-menu"
            aria-label="Mobile"
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: -12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: -10, scale: 0.98 }}
            transition={SPRING}
            className="origin-top border-t border-white/10 bg-[#040816]/95 px-4 pb-4 pt-2 lg:hidden"
          >
            <motion.ul initial="hidden" animate="show" transition={{ staggerChildren: reduce ? 0 : 0.04, delayChildren: 0.05 }}>
              <li className="flex items-center justify-between border-b border-white/10 py-3 sm:hidden">
                <span className="text-xs font-semibold text-slate-400">{copy.nav.language}</span>
                <LanguagePill lang={lang} label={copy.nav.language} />
              </li>
              {links.map((link) => (
                <motion.li
                  key={link.href}
                  variants={{ hidden: { opacity: 0, x: -12 }, show: { opacity: 1, x: 0 } }}
                  transition={{ duration: 0.35, ease: EASE_OUT }}
                >
                  {link.route ? (
                    <Link to={link.href} onClick={() => setOpen(false)} className="block py-3 text-sm font-medium text-slate-200">{link.label}</Link>
                  ) : (
                    <a href={link.href} onClick={() => setOpen(false)} className="block py-3 text-sm font-medium text-slate-200">{link.label}</a>
                  )}
                </motion.li>
              ))}
              {!native && (
                <motion.li variants={{ hidden: { opacity: 0 }, show: { opacity: 1 } }}>
                  <Link to="/login" onClick={() => setOpen(false)} className="mt-2 flex min-h-11 items-center justify-center rounded-xl border border-white/15 text-sm font-semibold text-white">
                    {copy.nav.signIn}
                  </Link>
                </motion.li>
              )}
            </motion.ul>
          </motion.nav>
        )}
      </AnimatePresence>
    </header>
  );
}

/* ───────────────────────────── Hero ───────────────────────────── */

/** Slow-drifting light behind the hero. Pre-blurred gradients, transform only. */
function Aurora() {
  const reduce = useReducedMotion();
  const blob = (cls: string, anim: { x: number[]; y: number[]; scale: number[] }, duration: number) => (
    <motion.span
      aria-hidden
      className={`pointer-events-none absolute rounded-full ${cls}`}
      animate={reduce ? undefined : anim}
      transition={{ duration, repeat: Infinity, repeatType: "mirror", ease: "easeInOut" }}
    />
  );
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      {blob("left-[55%] top-[-10%] h-[620px] w-[620px] bg-[radial-gradient(closest-side,rgba(26,111,255,0.38),transparent)]", { x: [0, -80, 40], y: [0, 60, -20], scale: [1, 1.15, 0.95] }, 22)}
      {blob("left-[-10%] top-[45%] h-[520px] w-[520px] bg-[radial-gradient(closest-side,rgba(90,200,250,0.18),transparent)]", { x: [0, 90, 10], y: [0, -50, 30], scale: [1, 0.9, 1.1] }, 26)}
      {blob("left-[30%] top-[70%] h-[420px] w-[420px] bg-[radial-gradient(closest-side,rgba(59,130,246,0.22),transparent)]", { x: [0, 60, -60], y: [0, -40, 0], scale: [0.9, 1.1, 1] }, 19)}
    </div>
  );
}

function Hero({ copy, native }: { copy: LandingCopy; native: boolean }) {
  const reduce = useReducedMotion();
  const hasVideo = usePromoVideo();
  const [tourOpen, setTourOpen] = useState(false);
  const sectionRef = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: sectionRef, offset: ["start start", "end start"] });
  // As the hero leaves: copy lifts and fades, devices sink and settle back.
  const copyY = useTransform(scrollYProgress, [0, 1], [0, -90]);
  const copyOpacity = useTransform(scrollYProgress, [0, 0.7], [1, 0]);
  const deviceY = useTransform(scrollYProgress, [0, 1], [0, 120]);
  const deviceScale = useTransform(scrollYProgress, [0, 1], [1, 0.92]);

  const rise = (delay: number) =>
    reduce ? {} : { initial: { opacity: 0, y: 18 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.8, ease: EASE_OUT, delay } };

  return (
    <section ref={sectionRef} className="relative overflow-hidden bg-[linear-gradient(180deg,#040816_0%,#0A1A44_100%)] text-white">
      <Aurora />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-[0.07] [background-image:linear-gradient(rgba(255,255,255,0.6)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.6)_1px,transparent_1px)] [background-size:48px_48px] [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_75%)]"
      />

      <div className="relative mx-auto grid max-w-6xl items-center gap-8 px-4 pb-8 pt-6 sm:gap-12 sm:px-6 sm:pb-16 sm:pt-12 md:pb-24 md:pt-20 lg:min-h-[calc(100svh-4rem)] lg:grid-cols-[1fr_1.05fr] lg:gap-8">
        <motion.div className="min-w-0 space-y-5 sm:space-y-6" style={reduce ? undefined : { y: copyY, opacity: copyOpacity }}>
          <motion.div {...rise(0)} className="inline-flex max-w-full items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-[11px] font-medium text-slate-200 sm:text-xs">
            <span className="relative flex h-2 w-2 shrink-0">
              <span className="absolute inline-flex h-full w-full rounded-full bg-[#3B82F6] opacity-75 motion-safe:animate-ping" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-[#3B82F6]" />
            </span>
            <span className="truncate">{copy.hero.eyebrow}</span>
          </motion.div>

          <h1 className={`${DISPLAY} max-w-xl text-[1.85rem] font-extrabold leading-[1.08] tracking-[-0.03em] text-balance min-[380px]:text-[2rem] min-[400px]:text-[2.15rem] sm:text-5xl lg:text-[3.4rem]`}>
            <RevealText text={copy.hero.titleA} immediate delay={0.1} />{" "}
            <RevealText
              text={copy.hero.titleB}
              immediate
              delay={0.1 + copy.hero.titleA.split(" ").length * 0.045}
              wordClassName="bg-[linear-gradient(90deg,#60A5FA,#1A6FFF)] bg-clip-text text-transparent"
            />
          </h1>

          <motion.p {...rise(0.55)} className="max-w-lg text-[0.95rem] leading-relaxed text-slate-300 text-pretty sm:text-lg">
            {copy.hero.pitch}
          </motion.p>

          <motion.div {...rise(0.7)} className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:gap-3">
            {native ? (
              <a href="#demo" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-brand px-6 text-sm font-bold text-white transition-colors hover:bg-[#3B82F6]">
                {copy.hero.seeDemo}
                <ArrowRight size={16} />
              </a>
            ) : (
              <Magnetic className="w-full sm:w-auto">
                <Link
                  to="/signup"
                  className="group relative inline-flex min-h-12 w-full items-center justify-center gap-2 overflow-hidden rounded-xl bg-brand px-6 text-sm font-bold text-white shadow-[0_0_0_1px_rgba(96,165,250,0.5),0_16px_40px_-12px_rgba(26,111,255,0.95)] transition-colors hover:bg-[#3B82F6] sm:w-auto"
                >
                  <span aria-hidden className="absolute inset-y-0 left-[-40%] w-1/3 -skew-x-12 bg-white/25 opacity-0 transition-[transform,opacity] duration-700 ease-out group-hover:translate-x-[420%] group-hover:opacity-100" />
                  <span className="relative">{copy.hero.primary}</span>
                  <ArrowRight size={16} className="relative transition-transform duration-300 group-hover:translate-x-1" />
                </Link>
              </Magnetic>
            )}
            {hasVideo ? (
              <button type="button" onClick={() => setTourOpen(true)} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-5 text-sm font-semibold text-white transition-colors hover:bg-white/10">
                <Play size={15} className="fill-current text-[#60A5FA]" />
                {copy.hero.tour}
              </button>
            ) : (
              !native && (
                <a href="#story" className="group inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-5 text-sm font-semibold text-white transition-colors hover:bg-white/10">
                  <Play size={15} className="fill-current text-[#60A5FA] transition-transform duration-300 group-hover:scale-110" />
                  {copy.hero.seeDemo}
                </a>
              )
            )}
          </motion.div>

          {!native && (
            <motion.p {...rise(0.85)} className="text-xs text-slate-400">
              {copy.hero.noCard}
            </motion.p>
          )}
        </motion.div>

        <motion.div className="min-w-0" style={reduce ? undefined : { y: deviceY, scale: deviceScale }}>
          <DeviceShowcase copy={copy} />
        </motion.div>
      </div>

      {/* Scroll cue */}
      <motion.a
        href="#story"
        aria-label={copy.hero.seeDemo}
        className="absolute bottom-6 left-1/2 hidden -translate-x-1/2 lg:flex"
        initial={reduce ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 1.6, duration: 0.8 }}
        style={reduce ? undefined : { opacity: copyOpacity }}
      >
        <span className="flex h-9 w-6 justify-center rounded-full border border-white/25 pt-1.5">
          <motion.span
            className="h-1.5 w-1 rounded-full bg-white/70"
            animate={reduce ? undefined : { y: [0, 10, 0], opacity: [1, 0.2, 1] }}
            transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
          />
        </span>
      </motion.a>

      {hasVideo && (
        <Dialog open={tourOpen} onOpenChange={setTourOpen}>
          <DialogContent className="max-w-3xl border-white/10 bg-black p-0 sm:rounded-2xl">
            <DialogTitle className="sr-only">{copy.hero.tour}</DialogTitle>
            <video src={PROMO_VIDEO} controls autoPlay playsInline className="aspect-video w-full rounded-2xl bg-black" />
          </DialogContent>
        </Dialog>
      )}

      {/* Dark → night-blue hand-off into the metrics band */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-[linear-gradient(180deg,transparent,#040816)]" />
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

const WEEK_BEST = (WEEK_RWF as readonly number[]).indexOf(WEEK_MAX);
const WEEK_AVG = Math.round(WEEK_TOTAL / WEEK_RWF.length);
const WEEK_TREND_PCT = Math.round(((WEEK_RWF[WEEK_RWF.length - 1] - WEEK_RWF[0]) / WEEK_RWF[0]) * 100);
const formatK = (n: number) => `${(n / 1000).toFixed(1)}k`;

function MetricsBand({ copy }: { copy: LandingCopy }) {
  const reduce = useReducedMotion();
  const m = copy.metrics;
  return (
    <section aria-labelledby="metrics-title" className="relative overflow-hidden border-t border-white/5 bg-[#040816] text-white">
      {/* Soft light pooled under the chart */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 45% 55% at 22% 70%, rgba(26,111,255,0.12) 0%, rgba(4,8,22,0) 70%)",
        }}
      />
      <div className="relative mx-auto grid max-w-6xl gap-4 px-4 py-11 sm:px-6 sm:py-14 md:py-20 lg:grid-cols-[1.15fr_1fr] lg:gap-5">
        <header className="max-w-2xl space-y-3 pb-4 lg:col-span-2 lg:pb-6">
          <p className="text-xs font-bold uppercase tracking-wider text-[#60A5FA]">{m.eyebrow}</p>
          <h2 id="metrics-title" className={`${DISPLAY} text-2xl font-bold tracking-tight text-balance sm:text-3xl md:text-4xl`}>
            {m.title}
          </h2>
        </header>

        {/* ── Weekly chart card ── */}
        <figure className="relative flex flex-col rounded-3xl border border-white/10 bg-[linear-gradient(180deg,rgba(255,255,255,0.045),rgba(255,255,255,0.015))] p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.07)] sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">{m.exampleLabel}</p>
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/20 bg-emerald-400/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
              <ArrowUp size={11} strokeWidth={2.75} />
              +{WEEK_TREND_PCT}% <span className="font-medium text-emerald-300/70">{m.trend}</span>
            </span>
          </div>

          <p className="mt-3 flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <span className={`${DISPLAY} text-[2.15rem] font-extrabold leading-none tracking-tight min-[380px]:text-[2.6rem] sm:text-6xl`}>
              <CountUp value={WEEK_TOTAL} />
            </span>
            <span className="text-sm font-semibold text-slate-400">{m.collected}</span>
          </p>
          <p className="mt-2 text-xs text-slate-500">
            {m.avgPerDay} <span className="font-semibold tabular-nums text-slate-300">{formatNumber(WEEK_AVG)} RWF</span>
          </p>

          <figcaption className="sr-only">
            {m.days.map((d, i) => `${d}: ${formatNumber(WEEK_RWF[i])} RWF`).join(", ")}
          </figcaption>

          <div className="relative mt-6 flex-1" aria-hidden>
            {/* Gridlines */}
            <div className="pointer-events-none absolute inset-x-0 top-6 bottom-7 flex flex-col justify-between">
              {[0, 1, 2, 3].map((g) => (
                <span key={g} className="block border-t border-dashed border-white/[0.06]" />
              ))}
            </div>

            <div className="relative flex h-44 items-end gap-2 sm:h-48 sm:gap-4">
              {WEEK_RWF.map((amount, i) => {
                const best = i === WEEK_BEST;
                return (
                  <div key={i} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end">
                    <motion.span
                      className={`mb-1.5 whitespace-nowrap text-[10px] font-semibold tabular-nums sm:text-[11px] ${best ? "text-white" : "text-slate-500"}`}
                      initial={reduce ? false : { opacity: 0, y: 6 }}
                      whileInView={{ opacity: 1, y: 0 }}
                      viewport={{ once: true, margin: "-40px" }}
                      transition={{ duration: 0.4, delay: reduce ? 0 : 0.45 + i * 0.09 }}
                    >
                      {formatK(amount)}
                    </motion.span>
                    <div className="relative w-full max-w-[56px] flex-1">
                      <motion.div
                        className={`absolute inset-x-0 bottom-0 origin-bottom rounded-[10px] ${
                          best
                            ? "bg-[linear-gradient(180deg,#60A5FA_0%,#1A6FFF_55%,#0B3FCC_100%)] shadow-[0_0_28px_-6px_rgba(59,130,246,0.85)]"
                            : "bg-[linear-gradient(180deg,rgba(59,130,246,0.55),rgba(26,111,255,0.28))]"
                        }`}
                        style={{ height: `${(amount / WEEK_MAX) * 100}%` }}
                        initial={reduce ? false : { scaleY: 0 }}
                        whileInView={{ scaleY: 1 }}
                        viewport={{ once: true, margin: "-40px" }}
                        transition={{ ...SPRING, delay: reduce ? 0 : 0.15 + i * 0.09 }}
                      >
                        <span className="absolute inset-x-1.5 top-1 h-px rounded-full bg-white/40" />
                      </motion.div>
                    </div>
                    <span className={`mt-2 truncate text-[10px] font-medium sm:text-[11px] ${best ? "text-[#93C5FD]" : "text-slate-500"}`}>
                      {m.days[i]}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
          <p className="mt-3 flex items-center gap-1.5 text-[11px] text-slate-500">
            <span className="h-2 w-2 rounded-full bg-[#3B82F6] shadow-[0_0_8px_rgba(59,130,246,0.9)]" />
            {m.bestDay}: <span className="font-semibold text-slate-300">{m.days[WEEK_BEST]}</span>
          </p>
        </figure>

        {/* ── Trust badges ── */}
        <ul className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 lg:auto-rows-fr lg:gap-4">
          {m.badges.map((badge, i) => {
            const Icon = BADGE_ICONS[i];
            return (
              <motion.li
                key={badge.title}
                initial={reduce ? false : { opacity: 0, y: 14 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ ...SPRING, delay: reduce ? 0 : i * 0.08 }}
                className="group relative flex items-start gap-4 overflow-hidden rounded-2xl border border-white/10 bg-white/[0.025] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] transition-colors duration-300 hover:border-[#3B82F6]/35 hover:bg-white/[0.045] min-[420px]:flex-col min-[420px]:gap-0 min-[420px]:rounded-3xl min-[420px]:p-5 sm:p-6"
              >
                <span
                  aria-hidden
                  className="pointer-events-none absolute -right-10 -top-10 h-28 w-28 rounded-full bg-brand/10 blur-2xl transition-opacity duration-300 group-hover:opacity-100 lg:opacity-60"
                />
                <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#3B82F6]/25 bg-[linear-gradient(135deg,rgba(59,130,246,0.25),rgba(26,111,255,0.08))] text-[#93C5FD]">
                  <Icon size={18} />
                </span>
                <div className="relative min-w-0 min-[420px]:mt-auto min-[420px]:pt-5">
                  <p className="text-[15px] font-bold text-white">{badge.title}</p>
                  <p className="mt-1 text-[13px] leading-relaxed text-slate-400">{badge.body}</p>
                </div>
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

function SectionHeading({ eyebrow, title, subtitle, id, dark = false }: { eyebrow: string; title: string; subtitle?: string; id: string; dark?: boolean }) {
  const reduce = useReducedMotion();
  return (
    <div className="mx-auto max-w-2xl space-y-3 text-center">
      <motion.p
        initial={reduce ? false : { opacity: 0, y: 8 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true }}
        transition={{ duration: 0.6, ease: EASE_OUT }}
        className={`text-xs font-bold uppercase tracking-wider ${dark ? "text-[#5AC8FA]" : "text-brand"}`}
      >
        {eyebrow}
      </motion.p>
      <h2 id={id} className={`${DISPLAY} text-[1.6rem] font-bold leading-tight tracking-tight sm:text-[2.1rem] sm:leading-tight ${dark ? "text-white" : "text-slate-900"}`}>
        <RevealText text={title} />
      </h2>
      {subtitle && (
        <motion.p
          initial={reduce ? false : { opacity: 0, y: 10 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.7, ease: EASE_OUT, delay: 0.25 }}
          className={`text-sm leading-relaxed sm:text-base ${dark ? "text-slate-300" : "text-slate-600"}`}
        >
          {subtitle}
        </motion.p>
      )}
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
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 28 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: 0.8, ease: EASE_OUT, delay: reduce ? 0 : (index % 3) * 0.08 }}
      className={className}
    >
      <SpotlightCard className="h-full">
        <article className="relative flex h-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-[border-color,box-shadow] duration-500 group-hover:border-brand/35 group-hover:shadow-[0_30px_60px_-30px_rgba(11,63,204,0.35)] sm:rounded-3xl sm:p-6">
          {/* Lit top edge on hover */}
          <span aria-hidden className="pointer-events-none absolute inset-x-6 top-0 h-px bg-[linear-gradient(90deg,transparent,#1A6FFF,transparent)] opacity-0 transition-opacity duration-500 group-hover:opacity-100" />
          <div className="relative flex items-start justify-between gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand/10 text-brand transition-[transform,background-color,color] duration-500 ease-out group-hover:-rotate-6 group-hover:scale-110 group-hover:bg-brand group-hover:text-white group-active:scale-95">
              {icon}
            </span>
            {pro && (
              <span className="rounded-full border border-brand/30 bg-brand/5 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-brand">
                {proLabel}
              </span>
            )}
          </div>
          <h3 className="relative mt-4 text-[0.95rem] font-bold text-slate-900 sm:mt-5 sm:text-lg">{title}</h3>
          <p className="relative mt-2 text-sm leading-relaxed text-slate-600 text-pretty">{body}</p>
          {children && <div className="relative mt-5 sm:mt-6">{children}</div>}
        </article>
      </SpotlightCard>
    </motion.div>
  );
}

function FeatureBento({ copy }: { copy: LandingCopy }) {
  const [stock, ideni, receipt, pin, close, ebm] = copy.features.items;
  const pro = copy.features.pro;
  return (
    <section id="features" aria-labelledby="features-title" className="scroll-mt-20 bg-[#F8FAFC] py-11 sm:py-16 md:py-24">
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
              <span className="rounded-lg bg-brand px-2 py-1 font-mono text-[11px] font-bold text-white">+5</span>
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

          <BentoCard index={5} title={ebm.title} body={ebm.body} icon={<Receipt size={20} />} proLabel={pro} className="md:col-span-6">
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
    <section aria-labelledby="steps-title" className="border-y border-slate-200 bg-white py-11 sm:py-16 md:py-20">
      <div className="mx-auto max-w-6xl space-y-7 px-4 sm:space-y-10 sm:px-6">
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
    <section aria-labelledby="faq-title" className="bg-[#F8FAFC] py-11 sm:py-16 md:py-24">
      <div className="mx-auto max-w-3xl space-y-7 px-4 sm:space-y-10 sm:px-6">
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
                    className="flex min-h-14 w-full items-center justify-between gap-4 px-5 py-4 text-left text-sm font-semibold text-slate-900 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand/40 sm:px-6 sm:text-base"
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
      <div className="relative mx-auto flex max-w-4xl flex-col items-center gap-4 px-4 py-10 text-center sm:gap-5 sm:px-6 sm:py-16 md:py-20">
        <h2 className={`${DISPLAY} text-[1.55rem] font-bold tracking-tight text-balance sm:text-4xl`}>{copy.cta.title}</h2>
        <p className="max-w-md text-sm leading-relaxed text-slate-300 text-pretty sm:text-base">{copy.cta.body}</p>
        <Magnetic className="w-full sm:w-auto">
          <Link
            to="/signup"
            className="group relative inline-flex min-h-12 w-full items-center justify-center gap-2 overflow-hidden rounded-xl bg-brand px-6 text-sm font-bold text-white shadow-[0_0_0_1px_rgba(96,165,250,0.5),0_16px_40px_-12px_rgba(26,111,255,0.95)] transition-colors hover:bg-[#3B82F6] sm:w-auto"
          >
            <span aria-hidden className="absolute inset-y-0 left-[-40%] w-1/3 -skew-x-12 bg-white/25 opacity-0 transition-[transform,opacity] duration-700 ease-out group-hover:translate-x-[420%] group-hover:opacity-100" />
            <span className="relative">{copy.cta.button}</span>
            <ArrowRight size={16} className="relative transition-transform duration-300 group-hover:translate-x-1" />
          </Link>
        </Magnetic>
      </div>
    </section>
  );
}

function Footer({ copy }: { copy: LandingCopy }) {
  const reduce = useReducedMotion();
  const linkClass = "group inline-flex items-center gap-1.5 text-slate-400 transition-colors hover:text-white";
  const dot = <span aria-hidden className="h-1 w-1 rounded-full bg-brand opacity-0 transition-opacity duration-300 group-hover:opacity-100" />;
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end end"] });
  // The giant wordmark rises into place as the page ends.
  const markY = useTransform(scrollYProgress, [0, 1], [80, 0]);
  const markOpacity = useTransform(scrollYProgress, [0, 0.8], [0, 1]);

  return (
    <footer ref={ref} className="relative overflow-hidden border-t border-white/10 bg-[#040816] text-sm text-slate-400">
      <div aria-hidden className="pointer-events-none absolute left-1/2 top-0 h-px w-2/3 -translate-x-1/2 bg-[linear-gradient(90deg,transparent,rgba(90,200,250,0.6),transparent)]" />
      <div className="relative mx-auto grid max-w-6xl gap-8 px-4 pb-8 pt-12 sm:gap-10 sm:px-6 sm:pb-10 sm:pt-16 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div className="space-y-4">
          <div className="flex items-center gap-2.5">
            <BrandMark variant="icon" size="sm" framed={false} />
            <span className={`${DISPLAY} text-lg font-bold text-white`}>Sella</span>
          </div>
          <p className="max-w-xs leading-relaxed text-pretty">{copy.footer.tagline}</p>
          <p className="text-xs font-semibold text-slate-300">{copy.footer.productBy}</p>
        </div>

        <nav aria-label={copy.footer.product} className="space-y-3">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-200">{copy.footer.product}</p>
          <ul className="grid grid-cols-2 gap-x-4 gap-y-2 sm:block sm:space-y-2 md:block">
            <li><a href="#features" className={linkClass}>{dot}{copy.nav.features}</a></li>
            <li><a href="#demo" className={linkClass}>{dot}{copy.nav.demo}</a></li>
            <li><a href="#pricing" className={linkClass}>{dot}{copy.nav.pricing}</a></li>
            <li><a href="#downloads" className={linkClass}>{dot}{copy.nav.downloads}</a></li>
          </ul>
        </nav>

        <nav aria-label={copy.footer.legal} className="space-y-3">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-200">{copy.footer.legal}</p>
          <ul className="grid grid-cols-2 gap-x-4 gap-y-2 sm:block sm:space-y-2 md:block">
            <li><Link to="/privacy" className={linkClass}>{dot}{copy.footer.privacy}</Link></li>
            <li><Link to="/terms" className={linkClass}>{dot}{copy.footer.terms}</Link></li>
            <li><Link to="/delete-account" className={linkClass}>{dot}{copy.footer.deleteAccount}</Link></li>
            <li><Link to="/support" className={linkClass}>{dot}{copy.footer.support}</Link></li>
          </ul>
        </nav>

        <div className="space-y-3">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-200">{copy.footer.company}</p>
          <address className="space-y-2 not-italic">
            <p className="flex items-start gap-2 text-slate-300">
              <Building2 size={15} className="mt-0.5 shrink-0 text-[#60A5FA]" />
              <span className="min-w-0 break-words">{COMPANY.registeredName}</span>
            </p>
            <p className="flex items-start gap-2">
              <MapPin size={15} className="mt-0.5 shrink-0 text-[#60A5FA]" />
              <span className="min-w-0 break-words text-pretty">{COMPANY.address}</span>
            </p>
            <p className="flex items-start gap-2">
              <Mail size={15} className="mt-0.5 shrink-0 text-[#60A5FA]" />
              <a href={`mailto:${COMPANY.businessEmail}`} className="min-w-0 break-all text-slate-400 transition-colors hover:text-white">
                {COMPANY.businessEmail}
              </a>
            </p>
          </address>
        </div>
      </div>

      {/* Closing composition: the wordmark settles as the last thing on the page */}
      <div aria-hidden className="relative mx-auto max-w-6xl select-none overflow-hidden px-4 sm:px-6">
        <motion.p
          style={reduce ? undefined : { y: markY, opacity: markOpacity }}
          className={`${DISPLAY} bg-[linear-gradient(180deg,rgba(255,255,255,0.16)_0%,rgba(26,111,255,0.12)_60%,transparent_100%)] bg-clip-text text-center text-[22vw] font-extrabold leading-[0.8] tracking-[-0.06em] text-transparent sm:text-[26vw] md:text-[15rem]`}
        >
          Sella
        </motion.p>
      </div>

      <div className="relative border-t border-white/10">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-6 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>{copy.footer.copyright}</p>
          <div className="flex items-center gap-4">
            <p className="flex items-center gap-1.5">
              <ShieldCheck size={13} className="text-emerald-500" />
              {copy.footer.madeIn}
            </p>
            <Magnetic>
              <a
                href="#main-content"
                onClick={(e) => {
                  e.preventDefault();
                  window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
                }}
                aria-label={copy.footer.backToTop}
                className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-white/5 text-white transition-colors hover:bg-white/15"
              >
                <ArrowUp size={16} />
              </a>
            </Magnetic>
          </div>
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

  // Smooth in-page anchor scrolling on this page only (CSS honours reduced motion).
  useEffect(() => {
    const root = document.documentElement;
    root.classList.add("sella-smooth-scroll", "sella-marketing");
    return () => root.classList.remove("sella-smooth-scroll", "sella-marketing");
  }, []);

  return (
    <div lang={lang} dir="ltr" className="min-h-screen overflow-x-clip bg-[#040816] font-sans text-slate-900 antialiased selection:bg-brand selection:text-white">
      <Seo title={copy.seoTitle} description={copy.seoDescription} path="/" />

      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[60] focus:rounded-lg focus:bg-brand focus:px-4 focus:py-2 focus:font-semibold focus:text-white"
      >
        {copy.skip}
      </a>

      <Navbar copy={copy} lang={lang} native={native} />

      <main id="main-content">
        <Hero copy={copy} native={native} />
        <MetricsBand copy={copy} />

        <section id="story" aria-labelledby="story-title" className="relative scroll-mt-16 bg-[#040816] pt-11 text-white sm:pt-16 md:pt-24">
          <div className="mx-auto max-w-6xl space-y-7 px-4 sm:space-y-10 sm:px-6 lg:space-y-0">
            <SectionHeading id="story-title" dark eyebrow={copy.story.eyebrow} title={copy.story.title} />
            <StoryScroll copy={copy} />
          </div>
          {/* Night → day: the page lightens into the feature grid */}
          <div aria-hidden className="h-32 bg-[linear-gradient(180deg,#040816_0%,#0A1A44_45%,#F8FAFC_100%)] md:h-48" />
        </section>

        <FeatureBento copy={copy} />

        <section id="demo" aria-labelledby="demo-title" className="scroll-mt-20 bg-white py-11 sm:py-16 md:py-24">
          <div className="mx-auto max-w-6xl space-y-12 px-4 sm:px-6">
            <SectionHeading id="demo-title" eyebrow={copy.workflow.eyebrow} title={copy.workflow.title} subtitle={copy.workflow.subtitle} />
            <WorkflowSwitcher copy={copy} />
          </div>
        </section>

        <section aria-labelledby="gallery-title" className="overflow-hidden border-t border-slate-200 bg-[#F8FAFC] py-11 sm:py-16 md:py-24">
          <div className="mx-auto max-w-6xl space-y-7 px-4 sm:space-y-10 sm:px-6">
            <SectionHeading id="gallery-title" eyebrow={copy.gallery.eyebrow} title={copy.gallery.title} subtitle={copy.gallery.subtitle} />
            <ScreensGallery copy={copy} />
          </div>
        </section>

        <Steps copy={copy} />

        <section id="pricing" aria-labelledby="pricing-title" className="scroll-mt-20 bg-white py-11 sm:py-16 md:py-24">
          <div className="mx-auto max-w-6xl space-y-7 px-4 sm:space-y-10 sm:px-6">
            <SectionHeading id="pricing-title" eyebrow={copy.pricing.eyebrow} title={copy.pricing.title} subtitle={copy.pricing.subtitle} />
            <PricingCards />
          </div>
        </section>

        <section id="downloads" aria-labelledby="downloads-title" className="scroll-mt-20 border-t border-slate-200 bg-[#F8FAFC] py-11 sm:py-16 md:py-24">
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
