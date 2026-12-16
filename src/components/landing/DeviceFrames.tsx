import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  AnimatePresence,
  LayoutGroup,
  motion,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
  type MotionValue,
  type Transition,
} from "framer-motion";
import { Banknote, CheckCircle2, ChevronLeft, ChevronRight, FileText, KeyRound, Maximize2, WifiOff, X } from "lucide-react";
import type { LandingCopy } from "@/components/landing/landingCopy";
import { EASE_OUT, usePointerParallax } from "@/components/landing/motionKit";

/**
 * Device frames, product screenshots and the scroll stories built on them.
 *
 * Performance rules (budget Android phones):
 * - Only `transform` and `opacity` are animated.
 * - Every loop and pointer effect stops when the visitor prefers reduced motion.
 * - Screens ship as a 540w + 1080w WebP pair (desktop: 1440w + 2880w) through srcSet,
 *   so phones download the small file and retina/zoomed views get the sharp one.
 */

export type ScreenKey = "dashboard" | "newSale" | "checkout" | "ideniSaved" | "debts" | "stock" | "addProduct" | "sales";

/**
 * Real screens captured from the running app (local data mode, a seeded Kigali
 * shop written through the app's own data layer). Phones: 360×665 at 3×;
 * desktop: 1440×900 at 2×. Re-capture at the same sizes when the UI changes.
 */
const SCREEN_BASE: Record<ScreenKey, string> = {
  dashboard: "/showcase/dashboard",
  newSale: "/showcase/new-sale",
  checkout: "/showcase/checkout",
  ideniSaved: "/showcase/ideni-saved",
  debts: "/showcase/debts",
  stock: "/showcase/stock",
  addProduct: "/showcase/add-product",
  sales: "/showcase/sales",
};

export function screenSrc(key: ScreenKey) {
  const base = SCREEN_BASE[key];
  return { src: `${base}-540.webp`, srcSet: `${base}-540.webp 540w, ${base}.webp 1080w` };
}

const DESKTOP_SRC = "/showcase/desktop-1440.webp";
const DESKTOP_SRCSET = "/showcase/desktop-1440.webp 1440w, /showcase/desktop.webp 2880w";

const SPRING: Transition = { type: "spring", damping: 18, stiffness: 140 };
const LEVITATE: Transition = { duration: 3, ease: "easeInOut", repeat: Infinity, repeatType: "mirror" };

/* ───────────────────────────── iPhone 16 Pro ───────────────────────────── */

type IPhoneFrameProps = {
  screens: { key: ScreenKey; alt: string }[];
  active: ScreenKey;
  className?: string;
  eager?: boolean;
  /** CSS width the frame renders at, for srcSet selection. */
  sizes?: string;
  /** @deprecated No-op: zooming cropped the screenshot edges. */
  drift?: boolean;
};

export function IPhoneFrame({ screens, active, className = "", eager = false, sizes = "(min-width: 640px) 280px, 62vw" }: IPhoneFrameProps) {
  return (
    <div className={`relative select-none ${className}`}>
      <span aria-hidden className="absolute -left-[3px] top-[18%] h-[5%] w-[3px] rounded-l bg-[#8B9099]" />
      <span aria-hidden className="absolute -left-[3px] top-[26%] h-[9%] w-[3px] rounded-l bg-[#8B9099]" />
      <span aria-hidden className="absolute -left-[3px] top-[37%] h-[9%] w-[3px] rounded-l bg-[#8B9099]" />
      <span aria-hidden className="absolute -right-[3px] top-[30%] h-[13%] w-[3px] rounded-r bg-[#8B9099]" />

      <div className="relative rounded-[14%/6.6%] bg-[linear-gradient(145deg,#C9CDD3_0%,#6E737C_28%,#2E3138_55%,#8D929A_100%)] p-[1.6%] shadow-[0_40px_80px_-24px_rgba(2,6,23,0.75),0_18px_36px_-18px_rgba(26,111,255,0.35)]">
        <div className="relative rounded-[12.6%/5.9%] bg-black p-[3.2%]">
          {/* Height = status bar + the screenshot at its own 1080×1994 ratio, so
              the capture is never cropped (no object-cover, no zoom). */}
          <div className="relative flex flex-col overflow-hidden rounded-[10.4%/5%] bg-[#F4F6FA]">
            <div className="relative z-10 flex aspect-[9/1.25] items-center justify-between bg-[#F4F6FA] px-[9%] text-[8px] font-semibold text-slate-900 min-[400px]:text-[9px] sm:text-[10px]">
              <span className="tabular-nums">9:41</span>
              <span aria-hidden className="flex items-center gap-[3px]">
                <span className="h-[5px] w-[3px] rounded-[1px] bg-slate-900" />
                <span className="h-[7px] w-[3px] rounded-[1px] bg-slate-900" />
                <span className="h-[9px] w-[3px] rounded-[1px] bg-slate-900" />
                <span className="ml-1 h-[8px] w-[15px] rounded-[3px] border border-slate-900 p-[1px]">
                  <span className="block h-full w-[70%] rounded-[1px] bg-slate-900" />
                </span>
              </span>
            </div>
            <span aria-hidden className="absolute left-1/2 top-[1.4%] z-20 h-[3.6%] w-[31%] -translate-x-1/2 rounded-full bg-black" />
            <div className="relative aspect-[1080/1994] w-full overflow-hidden">
              {screens.map((screen) => {
                const on = screen.key === active;
                const { src, srcSet } = screenSrc(screen.key);
                return (
                  <img
                    key={screen.key}
                    src={src}
                    srcSet={srcSet}
                    sizes={sizes}
                    alt={on ? screen.alt : ""}
                    aria-hidden={!on}
                    width={1080}
                    height={1994}
                    loading={eager ? "eager" : "lazy"}
                    decoding="async"
                    draggable={false}
                    className={`absolute inset-0 h-full w-full object-contain object-top transition-opacity duration-700 ease-out ${
                      on ? "opacity-100" : "opacity-0"
                    }`}
                  />
                );
              })}
            </div>
            <span aria-hidden className="absolute bottom-[0.8%] left-1/2 z-20 h-[0.5%] w-[34%] -translate-x-1/2 rounded-full bg-slate-900/50" />
          </div>
        </div>
        <span aria-hidden className="pointer-events-none absolute inset-0 rounded-[14%/6.6%] border-l border-t border-white/60" />
        <span aria-hidden className="pointer-events-none absolute inset-[1.6%] rounded-[12.6%/5.9%] bg-[linear-gradient(125deg,rgba(255,255,255,0.18)_0%,rgba(255,255,255,0)_32%)]" />
      </div>
    </div>
  );
}

/* ───────────────────────────── MacBook Pro ───────────────────────────── */

export function MacBookFrame({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`relative select-none ${className}`}>
      <div className="relative mx-auto w-[86%] rounded-t-[3.2%/5%] border border-[#3A3F48] bg-[#0B0D12] p-[1.4%] pb-[2%] shadow-[0_40px_80px_-30px_rgba(2,6,23,0.85)]">
        <span aria-hidden className="absolute left-1/2 top-0 z-20 h-[3.2%] w-[11%] -translate-x-1/2 rounded-b-md bg-[#0B0D12]" />
        <div className="relative aspect-[16/10] overflow-hidden rounded-[0.6%/1%] bg-[#EEF2F8]">{children}</div>
        <span aria-hidden className="pointer-events-none absolute inset-0 rounded-t-[3.2%/5%] border-l border-t border-white/25" />
        <span aria-hidden className="pointer-events-none absolute inset-[1.4%] bg-[linear-gradient(120deg,rgba(255,255,255,0.12)_0%,rgba(255,255,255,0)_30%)]" />
      </div>
      <div className="relative h-[clamp(8px,1.9vw,14px)] w-full rounded-b-[40%/100%] bg-[linear-gradient(180deg,#D7DBE1_0%,#A6ACB5_55%,#6C727B_100%)] shadow-[0_18px_30px_-12px_rgba(2,6,23,0.7)]">
        <span aria-hidden className="absolute left-1/2 top-0 h-[45%] w-[14%] -translate-x-1/2 rounded-b-md bg-[#8E949D]" />
        <span aria-hidden className="absolute inset-x-0 top-0 h-px bg-white/70" />
      </div>
    </div>
  );
}

/* ───────────────────────────── Focus field ─────────────────────────────
 * Hover one graphic: it eases forward and grows, everything else recedes
 * (smaller, dimmer, nudged away), nearer items reacting first. Only for
 * real hover devices — touch would leave a card stuck "forward".
 */

const FOCUS_EASE: Transition = { duration: 0.75, ease: [0.22, 0.61, 0.36, 1] };
const focusTransition = (delay = 0): Transition => ({ ...FOCUS_EASE, delay });

function useCanHover(): boolean {
  const reduce = useReducedMotion();
  const [canHover, setCanHover] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(hover: hover) and (pointer: fine)");
    const sync = () => setCanHover(mq.matches);
    sync();
    mq.addEventListener?.("change", sync);
    return () => mq.removeEventListener?.("change", sync);
  }, []);
  return canHover && !reduce;
}

const REST = { scale: 1, x: 0, y: 0, opacity: 1, filter: "brightness(1)" };

/* ───────────────────────────── Glass callout pill ───────────────────────────── */

type PillTone = "blue" | "green" | "emerald" | "amber";
const PILL_ICON_TONE: Record<PillTone, string> = {
  blue: "bg-brand text-white",
  green: "bg-[#25D366] text-white",
  emerald: "bg-emerald-500 text-white",
  amber: "bg-amber-400 text-slate-900",
};

type FocusProps = {
  target: typeof REST;
  delay: number;
  zIndex: number;
  onEnter?: () => void;
};

function CalloutPill({ icon, label, tone, index, className, depth, focus }: { icon: ReactNode; label: string; tone: PillTone; index: number; className: string; depth?: { x: MotionValue<number>; y: MotionValue<number> }; focus: FocusProps }) {
  const reduce = useReducedMotion();
  return (
    <motion.div className={`absolute ${className}`} style={{ ...depth, zIndex: focus.zIndex }} onPointerEnter={focus.onEnter}>
      <motion.div initial={false} animate={focus.target} transition={focusTransition(focus.delay)}>
        <motion.div
          initial={reduce ? false : { opacity: 0, y: 14, scale: 0.94 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ ...SPRING, delay: reduce ? 0 : 0.9 + index * 0.16 }}
          className="flex max-w-[200px] items-center gap-2 rounded-full border border-white/20 bg-[#0A1A44]/70 py-1.5 pl-1.5 pr-3 text-[11px] font-semibold leading-tight text-white shadow-[0_10px_30px_-10px_rgba(2,6,23,0.8),inset_0_1px_0_rgba(255,255,255,0.25)] backdrop-blur-md sm:max-w-none sm:text-xs"
        >
          <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${PILL_ICON_TONE[tone]}`}>{icon}</span>
          <span className="tabular-nums">{label}</span>
        </motion.div>
      </motion.div>
    </motion.div>
  );
}

/* ───────────────────────────── Hero showcase ───────────────────────────── */

const HERO_CYCLE: ScreenKey[] = ["dashboard", "newSale", "checkout", "ideniSaved"];

type HeroLayer = "laptop" | "phone" | 0 | 1 | 2 | 3;

/** Outward direction for each pill (away from the device stack's centre). */
const PILL_AWAY: [number, number][] = [
  [-1, -0.6],
  [0.4, -1],
  [-1, 0.4],
  [0.5, 1],
];

function laptopTarget(focus: HeroLayer | null): typeof REST {
  if (focus === "laptop") return { ...REST, scale: 1.035, x: -6, y: -6, filter: "brightness(1.04)" };
  if (focus === "phone") return { ...REST, scale: 0.95, x: -16, y: -8, filter: "brightness(0.68)" };
  if (focus !== null) return { ...REST, scale: 0.985, filter: "brightness(0.88)" };
  return REST;
}

function phoneTarget(focus: HeroLayer | null): typeof REST {
  if (focus === "phone") return { ...REST, scale: 1.08, x: -6, y: -12 };
  if (focus === "laptop") return { ...REST, scale: 0.9, x: 22, y: 16, filter: "brightness(0.66)" };
  if (focus !== null) return { ...REST, scale: 0.98, filter: "brightness(0.9)" };
  return REST;
}

function pillTarget(i: number, focus: HeroLayer | null): typeof REST {
  if (focus === null) return REST;
  if (focus === i) return { ...REST, scale: 1.12 };
  const [dx, dy] = PILL_AWAY[i];
  const push = typeof focus === "number" ? 8 : 12;
  return { ...REST, x: dx * push, y: dy * push, scale: 0.94, opacity: 0.72 };
}

/**
 * Floating MacBook + iPhone. Layers move at different depths with the cursor
 * (laptop least, pills most) and the phone cycles real screens.
 */
export function DeviceShowcase({ copy }: { copy: LandingCopy }) {
  const reduce = useReducedMotion();
  const [index, setIndex] = useState(0);
  const { px, py } = usePointerParallax();
  const back = { x: useTransform(px, (v) => v * -10), y: useTransform(py, (v) => v * -10) };
  const front = { x: useTransform(px, (v) => v * 18), y: useTransform(py, (v) => v * 18) };
  const float = { x: useTransform(px, (v) => v * 30), y: useTransform(py, (v) => v * 30) };
  const tilt = useTransform(px, (v) => v * 6);
  const canHover = useCanHover();
  const [focus, setFocusRaw] = useState<HeroLayer | null>(null);
  const setFocus = (layer: HeroLayer | null) => {
    if (canHover) setFocusRaw(layer);
  };
  const laptopFront = focus === "laptop";
  const pillFocus = (i: number): FocusProps => ({
    target: pillTarget(i, focus),
    delay: focus === null || focus === i ? 0 : 0.04 + i * 0.025,
    zIndex: focus === i ? 50 : 30,
    onEnter: () => setFocus(i as HeroLayer),
  });

  useEffect(() => {
    if (reduce) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") setIndex((i) => (i + 1) % HERO_CYCLE.length);
    }, 3600);
    return () => window.clearInterval(timer);
  }, [reduce]);

  const phoneScreens = HERO_CYCLE.map((key) => ({ key, alt: copy.showcaseAlt[key] }));

  return (
    <div
      className="relative mx-auto w-full max-w-[580px] px-2 pb-6 pt-4 [perspective:1400px] sm:px-0"
      onPointerLeave={() => setFocus(null)}
    >
      <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 h-[70%] w-[80%] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(26,111,255,0.45),rgba(26,111,255,0))]" />

      <motion.div
        className="relative"
        style={reduce ? undefined : { rotateY: tilt }}
        initial={reduce ? false : { opacity: 0, y: 40, rotateX: 12, scale: 0.94 }}
        animate={{ opacity: 1, y: 0, rotateX: 0, scale: 1 }}
        transition={{ duration: 1.2, ease: EASE_OUT, delay: 0.25 }}
      >
        <motion.div animate={reduce ? undefined : { y: [-6, 6] }} transition={LEVITATE}>
          <motion.div
            className="relative hidden sm:block"
            style={{ ...(reduce ? {} : back), zIndex: laptopFront ? 25 : 10 }}
            onPointerEnter={() => setFocus("laptop")}
          >
            <motion.div
              initial={false}
              animate={laptopTarget(focus)}
              transition={focusTransition(focus === "phone" ? 0.05 : 0)}
            >
              <MacBookFrame className="w-full">
                <img
                  src={DESKTOP_SRC}
                  srcSet={DESKTOP_SRCSET}
                  sizes="(min-width: 1024px) 500px, 80vw"
                  alt={copy.showcaseAlt.laptop}
                  width={2880}
                  height={1800}
                  loading="eager"
                  decoding="async"
                  draggable={false}
                  className="h-full w-full object-cover object-left-top"
                />
              </MacBookFrame>
            </motion.div>
          </motion.div>
          <motion.div
            className="relative mx-auto w-[min(58vw,220px)] sm:absolute sm:-bottom-6 sm:right-[-2%] sm:mx-0 sm:w-[34%]"
            style={{ ...(reduce ? {} : front), zIndex: laptopFront ? 5 : 20 }}
            onPointerEnter={() => setFocus("phone")}
          >
            <motion.div
              initial={false}
              animate={phoneTarget(focus)}
              transition={focusTransition(focus === "laptop" ? 0.05 : 0)}
            >
              <IPhoneFrame screens={phoneScreens} active={HERO_CYCLE[index]} eager sizes="(min-width: 640px) 200px, 52vw" />
            </motion.div>
          </motion.div>
        </motion.div>
      </motion.div>

      {/* Hide floating pills on the narrowest phones — they crowd the hero. */}
      <CalloutPill index={0} tone="blue" icon={<WifiOff size={13} />} label={copy.pills.offline} depth={reduce ? undefined : float} focus={pillFocus(0)} className="hidden left-0 top-[6%] min-[400px]:block sm:-left-4 sm:top-[2%]" />
      <CalloutPill index={1} tone="emerald" icon={<Banknote size={13} />} label={copy.pills.collected} depth={reduce ? undefined : float} focus={pillFocus(1)} className="hidden right-0 top-[14%] min-[400px]:block sm:left-[34%] sm:right-auto sm:top-[-7%]" />
      <CalloutPill index={2} tone="green" icon={<FileText size={13} />} label={copy.pills.receipt} depth={reduce ? undefined : front} focus={pillFocus(2)} className="hidden bottom-[22%] left-0 min-[400px]:block sm:-left-6 sm:bottom-[18%]" />
      <CalloutPill index={3} tone="amber" icon={<KeyRound size={13} />} label={copy.pills.pin} depth={reduce ? undefined : float} focus={pillFocus(3)} className="hidden bottom-[2%] right-0 min-[400px]:block sm:bottom-[-6%] sm:right-[30%]" />
    </div>
  );
}

/* ───────────────────────────── Workflow switcher ───────────────────────────── */

const WORKFLOW_SCREEN: Record<string, ScreenKey> = {
  pos: "newSale",
  ideni: "ideniSaved",
  stock: "addProduct",
};

/** Stripe-style tab switcher: three live workflows beside a phone. */
export function WorkflowSwitcher({ copy }: { copy: LandingCopy }) {
  const reduce = useReducedMotion();
  const tabs = copy.workflow.tabs;
  const [active, setActive] = useState(tabs[0].id);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const baseId = useId();
  const current = tabs.find((tab) => tab.id === active) ?? tabs[0];
  const screenKey = WORKFLOW_SCREEN[current.id] ?? "dashboard";

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const i = tabs.findIndex((tab) => tab.id === active);
    let next = -1;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") next = (i + 1) % tabs.length;
    if (event.key === "ArrowLeft" || event.key === "ArrowUp") next = (i - 1 + tabs.length) % tabs.length;
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = tabs.length - 1;
    if (next < 0) return;
    event.preventDefault();
    setActive(tabs[next].id);
    tabRefs.current[next]?.focus();
  };

  const fade = reduce
    ? { initial: false as const, animate: { opacity: 1 }, exit: { opacity: 0 } }
    : {
        initial: { opacity: 0, scale: 0.97, y: 8 },
        animate: { opacity: 1, scale: 1, y: 0 },
        exit: { opacity: 0, scale: 0.98, y: -6 },
      };

  return (
    <div className="grid items-center gap-10 lg:grid-cols-[1.05fr_0.95fr] lg:gap-14">
      <div className="min-w-0 space-y-6">
        <div
          role="tablist"
          aria-label={copy.workflow.title}
          onKeyDown={onKeyDown}
          className="grid grid-cols-3 gap-1 rounded-2xl border border-slate-200 bg-white p-1 shadow-[0_1px_2px_rgba(15,23,42,0.04)] lg:grid-cols-1 lg:gap-1.5 lg:p-1.5"
        >
          {tabs.map((tab, i) => {
            const selected = tab.id === active;
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  tabRefs.current[i] = el;
                }}
                type="button"
                role="tab"
                id={`${baseId}-tab-${tab.id}`}
                aria-selected={selected}
                aria-controls={`${baseId}-panel`}
                tabIndex={selected ? 0 : -1}
                onClick={() => setActive(tab.id)}
                className={`relative min-h-11 rounded-xl px-2 py-2 text-left text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 sm:text-sm lg:px-4 lg:py-3 ${
                  selected ? "text-white" : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {selected && (
                  <motion.span
                    layoutId={`${baseId}-pill`}
                    className="absolute inset-0 rounded-xl bg-[linear-gradient(135deg,#0B3FCC,#1A6FFF)] shadow-[0_8px_20px_-8px_rgba(26,111,255,0.7)]"
                    transition={reduce ? { duration: 0 } : SPRING}
                  />
                )}
                <span className="relative flex items-center gap-2">
                  <span
                    className={`hidden h-6 w-6 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold tabular-nums lg:flex ${
                      selected ? "bg-white/20 text-white" : "bg-slate-100 text-slate-700"
                    }`}
                  >
                    {i + 1}
                  </span>
                  <span className="block w-full text-center lg:hidden">{tab.short}</span>
                  <span className="hidden lg:inline">{tab.label}</span>
                </span>
              </button>
            );
          })}
        </div>

        <div
          id={`${baseId}-panel`}
          role="tabpanel"
          aria-labelledby={`${baseId}-tab-${current.id}`}
          className="relative min-h-[11rem]"
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={current.id} {...fade} transition={reduce ? { duration: 0.15 } : SPRING} className="space-y-4">
              <p className="text-[11px] font-bold uppercase tracking-wider text-brand lg:hidden">{current.label}</p>
              <h3 className="font-['Sora',Inter,sans-serif] text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
                {current.title}
              </h3>
              <ul className="space-y-3">
                {current.points.map((point) => (
                  <li key={point} className="flex items-start gap-3 text-sm leading-relaxed text-slate-600">
                    <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-brand" />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            </motion.div>
          </AnimatePresence>
        </div>
      </div>

      <div className="relative mx-auto w-[min(56vw,220px)] sm:w-[min(70vw,280px)]">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-[-12%] rounded-full bg-[radial-gradient(closest-side,rgba(26,111,255,0.22),rgba(26,111,255,0))]"
        />
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={screenKey} {...fade} transition={reduce ? { duration: 0.15 } : SPRING}>
            <IPhoneFrame screens={[{ key: screenKey, alt: copy.showcaseAlt[screenKey] }]} active={screenKey} drift />
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}

/* ───────────────────────────── Sticky story ───────────────────────────── */

type StoryStep = { key: string; title: string; body: string };

function StoryStepBlock({ step, index, textRef, copy }: { step: StoryStep; index: number; textRef: (el: HTMLDivElement | null) => void; copy: LandingCopy }) {
  const reduce = useReducedMotion();
  const key = step.key as ScreenKey;
  return (
    <li className="flex min-h-0 flex-col justify-center py-5 sm:py-8 lg:min-h-[78vh] lg:py-0">
      <motion.div
        ref={textRef}
        initial={reduce ? false : { opacity: 0, y: 30 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, margin: "-80px" }}
        transition={{ duration: 0.8, ease: EASE_OUT }}
        className="max-w-md"
      >
        <span className="font-mono text-xs font-semibold text-brand">0{index + 1}</span>
        <h3 className="mt-3 font-['Sora',Inter,sans-serif] text-2xl font-bold tracking-tight text-white sm:text-3xl">{step.title}</h3>
        <p className="mt-3 text-base leading-relaxed text-slate-300">{step.body}</p>
      </motion.div>
      {/* Phones: each step carries its own screen, no sticky layer */}
      <div className="mx-auto mt-6 w-[min(52vw,205px)] sm:mt-8 sm:w-[min(64vw,250px)] lg:hidden">
        <IPhoneFrame screens={[{ key, alt: copy.showcaseAlt[key] }]} active={key} sizes="(min-width: 640px) 250px, 52vw" />
      </div>
    </li>
  );
}

/**
 * Desktop: the phone stays pinned (CSS sticky — native scrolling is never
 * hijacked) while the steps scroll past; the screen changes per step.
 */
export function StoryScroll({ copy }: { copy: LandingCopy }) {
  const steps = copy.story.steps;
  const [active, setActive] = useState(0);
  const reduce = useReducedMotion();
  const railRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: railRef, offset: ["start center", "end center"] });
  const fill = useSpring(scrollYProgress, { damping: 30, stiffness: 160 });
  const key = steps[active].key as ScreenKey;
  const textRefs = useRef<(HTMLDivElement | null)[]>([]);

  // Active step = the one whose text is nearest the viewport centre.
  // Works for slow scrolls, fast flicks and anchor jumps alike.
  const pick = () => {
    const mid = window.innerHeight / 2;
    let best = 0;
    let bestDist = Infinity;
    textRefs.current.forEach((el, i) => {
      if (!el) return;
      const r = el.getBoundingClientRect();
      const d = Math.abs(r.top + r.height / 2 - mid);
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    });
    setActive((cur) => (cur === best ? cur : best));
  };
  const { scrollY } = useScroll();
  useMotionValueEvent(scrollY, "change", pick);
  useEffect(pick, []);

  return (
    <div ref={railRef} className="relative grid gap-6 lg:grid-cols-[1fr_1fr] lg:gap-16">
      <div className="relative hidden lg:block">
        <div className="sticky top-[14vh] flex h-[72vh] items-center justify-center">
          <div aria-hidden className="absolute inset-0 rounded-full bg-[radial-gradient(closest-side,rgba(26,111,255,0.35),transparent)]" />
          <div className="relative w-[min(30vh,280px)]" style={{ width: "min(36vh, 290px)" }}>
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.div
                key={key}
                initial={reduce ? { opacity: 0 } : { opacity: 0, y: 40, scale: 0.94, rotateX: 8 }}
                animate={{ opacity: 1, y: 0, scale: 1, rotateX: 0 }}
                exit={reduce ? { opacity: 0 } : { opacity: 0, y: -30, scale: 0.97 }}
                transition={{ duration: 0.7, ease: EASE_OUT }}
                style={{ transformPerspective: 1200 }}
              >
                <IPhoneFrame screens={[{ key, alt: copy.showcaseAlt[key] }]} active={key} sizes="290px" drift />
              </motion.div>
            </AnimatePresence>
          </div>
          {/* Progress rail */}
          <div aria-hidden className="absolute left-0 top-1/2 h-48 w-px -translate-y-1/2 bg-white/10">
            <motion.div className="h-full w-full origin-top bg-brand" style={{ scaleY: reduce ? 1 : fill }} />
            {steps.map((s, i) => (
              <span
                key={s.key}
                className={`absolute -left-[3px] h-[7px] w-[7px] rounded-full transition-colors duration-300 ${i <= active ? "bg-[#5AC8FA]" : "bg-white/20"}`}
                style={{ top: `${(i / (steps.length - 1)) * 100}%` }}
              />
            ))}
          </div>
        </div>
      </div>
      <ol className="relative">
        {steps.map((step, i) => (
          <StoryStepBlock
            key={step.key}
            step={step}
            index={i}
            copy={copy}
            textRef={(el) => {
              textRefs.current[i] = el;
            }}
          />
        ))}
      </ol>
    </div>
  );
}

/* ───────────────────────────── Gallery + lightbox ───────────────────────────── */

function Lightbox({ items, index, onClose, onStep, copy }: { items: LandingCopy["gallery"]["items"]; index: number; onClose: () => void; onStep: (d: number) => void; copy: LandingCopy }) {
  const reduce = useReducedMotion();
  const closeRef = useRef<HTMLButtonElement>(null);
  const item = items[index];
  const key = item.key as ScreenKey;

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const opener = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") onStep(1);
      if (e.key === "ArrowLeft") onStep(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
      opener?.focus?.();
    };
  }, [onClose, onStep]);

  return createPortal(
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label={item.title}
      className="fixed inset-0 z-[150] flex items-center justify-center p-4"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reduce ? 0.1 : 0.3 }}
    >
      <button type="button" aria-label={copy.gallery.close} onClick={onClose} className="absolute inset-0 cursor-zoom-out bg-[#040816]/85 backdrop-blur-sm" />
      <div className="relative flex w-full max-w-4xl flex-col items-center gap-6 md:flex-row md:items-center md:justify-center md:gap-12">
        <motion.div layoutId={reduce ? undefined : `shot-${item.key}`} className="relative w-[min(46vh,78vw,340px)]" transition={SPRING}>
          <IPhoneFrame screens={[{ key, alt: copy.showcaseAlt[key] }]} active={key} sizes="(min-width: 768px) 340px, 78vw" eager />
        </motion.div>
        <motion.div
          key={item.key}
          initial={reduce ? false : { opacity: 0, x: 16 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.5, ease: EASE_OUT, delay: 0.15 }}
          className="relative max-w-xs text-center md:text-left"
        >
          <p className="font-mono text-xs text-[#5AC8FA]">{String(index + 1).padStart(2, "0")} / {String(items.length).padStart(2, "0")}</p>
          <h3 className="mt-2 font-['Sora',Inter,sans-serif] text-2xl font-bold text-white">{item.title}</h3>
          <p className="mt-2 text-sm leading-relaxed text-slate-300">{item.body}</p>
          <div className="mt-5 flex justify-center gap-2 md:justify-start">
            <button type="button" onClick={() => onStep(-1)} aria-label={copy.gallery.prev} className="flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-white/5 text-white transition-colors hover:bg-white/15">
              <ChevronLeft size={18} />
            </button>
            <button type="button" onClick={() => onStep(1)} aria-label={copy.gallery.next} className="flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-white/5 text-white transition-colors hover:bg-white/15">
              <ChevronRight size={18} />
            </button>
          </div>
        </motion.div>
        <button ref={closeRef} type="button" onClick={onClose} aria-label={copy.gallery.close} className="absolute -top-2 right-0 flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white transition-colors hover:bg-white/20 md:-right-4 md:-top-6">
          <X size={18} />
        </button>
      </div>
    </motion.div>,
    document.body
  );
}

/** One captioned phone per feature; tap to open a zoomed preview. */
export function ScreensGallery({ copy }: { copy: LandingCopy }) {
  const reduce = useReducedMotion();
  const listRef = useRef<HTMLUListElement>(null);
  const { scrollXProgress } = useScroll({ container: listRef });
  const progress = useSpring(scrollXProgress, { damping: 30, stiffness: 200 });
  const [open, setOpen] = useState<number | null>(null);
  const canHover = useCanHover();
  const [hovered, setHovered] = useState<number | null>(null);
  const items = copy.gallery.items;
  const shotTarget = (i: number): typeof REST => {
    if (hovered === null) return REST;
    if (hovered === i) return { ...REST, scale: 1.05 };
    const d = i - hovered;
    const push = Math.max(4, 18 - (Math.abs(d) - 1) * 6);
    return { ...REST, x: Math.sign(d) * push, scale: 0.94, opacity: 0.62 };
  };
  const step = (d: number) => setOpen((i) => (i === null ? i : (i + d + items.length) % items.length));

  return (
    <LayoutGroup>
      <div className="relative -mx-4 sm:mx-0">
        <ul
          ref={listRef}
          onPointerLeave={() => setHovered(null)}
          className="flex snap-x snap-mandatory gap-5 overflow-x-auto scroll-px-4 px-4 pb-6 pt-2 [scrollbar-width:none] [@media(hover:hover)_and_(pointer:fine)]:pt-8 sm:scroll-px-0 sm:px-0 sm:[mask-image:linear-gradient(90deg,black_82%,transparent)] [&::-webkit-scrollbar]:hidden"
          aria-label={copy.gallery.title}
          tabIndex={0}
        >
          {items.map((item, i) => {
            const key = item.key as ScreenKey;
            return (
              <motion.li
                key={item.key}
                className="relative w-[min(58vw,210px)] max-w-[210px] shrink-0 snap-start sm:w-[232px] sm:max-w-[232px]"
                style={{ zIndex: hovered === i ? 10 : 1 }}
                initial={reduce ? false : { opacity: 0, y: 24 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: "-40px" }}
                transition={{ duration: 0.7, ease: EASE_OUT, delay: reduce ? 0 : Math.min(i, 4) * 0.07 }}
                onPointerEnter={() => canHover && setHovered(i)}
              >
                <motion.div
                  initial={false}
                  animate={shotTarget(i)}
                  transition={focusTransition(hovered === null || hovered === i ? 0 : 0.03 * Math.abs(i - hovered))}
                  style={{ transformOrigin: i === 0 ? "0% 100%" : "50% 100%" }}
                >
                <button
                  type="button"
                  onClick={() => setOpen(i)}
                  aria-label={`${copy.gallery.open}: ${item.title}`}
                  className="group block w-full cursor-zoom-in rounded-[2rem] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-4"
                >
                  <motion.div
                    layoutId={reduce || open === i ? undefined : `shot-${item.key}`}
                    whileTap={reduce ? undefined : { scale: 0.97 }}
                    transition={SPRING}
                    className="relative"
                  >
                    <IPhoneFrame screens={[{ key, alt: copy.showcaseAlt[key] }]} active={key} sizes="232px" />
                    <span className="absolute bottom-[8%] right-[10%] z-30 flex h-9 w-9 items-center justify-center rounded-full bg-[#0A1A44]/80 text-white opacity-0 backdrop-blur-md transition-opacity duration-300 group-hover:opacity-100 group-focus-visible:opacity-100">
                      <Maximize2 size={15} />
                    </span>
                  </motion.div>
                  <p className="mt-4 text-sm font-bold text-slate-900">{item.title}</p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">{item.body}</p>
                </button>
                </motion.div>
              </motion.li>
            );
          })}
        </ul>
        <div aria-hidden className="mx-4 h-[3px] overflow-hidden rounded-full bg-slate-200 sm:mx-0 sm:max-w-xs">
          <motion.div className="h-full origin-left rounded-full bg-brand" style={{ scaleX: progress }} />
        </div>
      </div>
      <AnimatePresence>{open !== null && <Lightbox items={items} index={open} onClose={() => setOpen(null)} onStep={step} copy={copy} />}</AnimatePresence>
    </LayoutGroup>
  );
}
