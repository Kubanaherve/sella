import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion, type Transition } from "framer-motion";
import { Banknote, CheckCircle2, FileText, KeyRound, WifiOff } from "lucide-react";
import type { LandingCopy } from "@/components/landing/landingCopy";

/**
 * Device frames and motion for the landing page.
 *
 * Performance rules (budget Android phones):
 * - Only `transform` and `opacity` are animated.
 * - Every loop stops when the visitor prefers reduced motion.
 * - Screenshots are 540×960 WebP files in /public/showcase (~30 KB each).
 */

export type ScreenKey = "dashboard" | "newSale" | "checkout" | "debts" | "stock" | "sales";

/**
 * Real screens captured from the running app (local data mode, a seeded
 * Kigali shop written through the app's own data layer). Phone shots are
 * 390×720 @2x, exported at 540×997; the laptop shot is the desktop app at
 * 1440×900. Re-capture with the same sizes when the UI changes.
 */
export const SHOWCASE_SCREENS: Record<ScreenKey, string> = {
  dashboard: "/showcase/dashboard.webp",
  newSale: "/showcase/new-sale.webp",
  checkout: "/showcase/checkout.webp",
  debts: "/showcase/debts.webp",
  stock: "/showcase/stock.webp",
  sales: "/showcase/sales.webp",
};

export const DESKTOP_SCREEN = "/showcase/desktop.webp";

const SPRING: Transition = { type: "spring", damping: 18, stiffness: 140 };
const LEVITATE: Transition = {
  duration: 3,
  ease: "easeInOut",
  repeat: Infinity,
  repeatType: "mirror",
};

/* ───────────────────────────── iPhone 16 Pro ───────────────────────────── */

type IPhoneFrameProps = {
  /** One screen, or several that cross-fade when `active` changes. */
  screens: { key: string; src: string; alt: string }[];
  active: string;
  className?: string;
  eager?: boolean;
};

export function IPhoneFrame({ screens, active, className = "", eager = false }: IPhoneFrameProps) {
  return (
    <div className={`relative select-none ${className}`}>
      {/* Side buttons (titanium) */}
      <span aria-hidden className="absolute -left-[3px] top-[18%] h-[5%] w-[3px] rounded-l bg-[#8B9099]" />
      <span aria-hidden className="absolute -left-[3px] top-[26%] h-[9%] w-[3px] rounded-l bg-[#8B9099]" />
      <span aria-hidden className="absolute -left-[3px] top-[37%] h-[9%] w-[3px] rounded-l bg-[#8B9099]" />
      <span aria-hidden className="absolute -right-[3px] top-[30%] h-[13%] w-[3px] rounded-r bg-[#8B9099]" />

      {/* Titanium band */}
      <div className="relative rounded-[14%/6.6%] bg-[linear-gradient(145deg,#C9CDD3_0%,#6E737C_28%,#2E3138_55%,#8D929A_100%)] p-[1.6%] shadow-[0_40px_80px_-24px_rgba(2,6,23,0.75),0_18px_36px_-18px_rgba(26,111,255,0.35)]">
        {/* Black glass bezel */}
        <div className="relative rounded-[12.6%/5.9%] bg-black p-[3.2%]">
          {/* Screen */}
          <div className="relative aspect-[9/17.6] overflow-hidden rounded-[10.4%/5%] bg-[#F4F6FA]">
            {/* Status bar */}
            <div className="relative z-10 flex h-[7%] items-center justify-between bg-[#F4F6FA] px-[9%] text-[9px] font-semibold text-slate-900 sm:text-[10px]">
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
            {/* Dynamic Island */}
            <span
              aria-hidden
              className="absolute left-1/2 top-[1.4%] z-20 h-[3.6%] w-[31%] -translate-x-1/2 rounded-full bg-black"
            />
            {/* Screenshots */}
            <div className="absolute inset-x-0 bottom-0 top-[7%]">
              {screens.map((screen) => (
                <img
                  key={screen.key}
                  src={screen.src}
                  alt={screen.key === active ? screen.alt : ""}
                  aria-hidden={screen.key !== active}
                  width={540}
                  height={997}
                  loading={eager ? "eager" : "lazy"}
                  decoding="async"
                  draggable={false}
                  className={`absolute inset-0 h-full w-full object-cover object-top transition-opacity duration-500 ease-out ${
                    screen.key === active ? "opacity-100" : "opacity-0"
                  }`}
                />
              ))}
            </div>
            {/* Home indicator */}
            <span
              aria-hidden
              className="absolute bottom-[1.2%] left-1/2 z-20 h-[0.6%] w-[34%] -translate-x-1/2 rounded-full bg-slate-900/80"
            />
          </div>
        </div>
        {/* Specular glass reflection: 1px top/left rim + soft diagonal sheen */}
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 rounded-[14%/6.6%] border-l border-t border-white/60"
        />
        <span
          aria-hidden
          className="pointer-events-none absolute inset-[1.6%] rounded-[12.6%/5.9%] bg-[linear-gradient(125deg,rgba(255,255,255,0.18)_0%,rgba(255,255,255,0)_32%)]"
        />
      </div>
    </div>
  );
}

/* ───────────────────────────── MacBook Pro ───────────────────────────── */

export function MacBookFrame({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`relative select-none ${className}`}>
      {/* Lid */}
      <div className="relative mx-auto w-[86%] rounded-t-[3.2%/5%] border border-[#3A3F48] bg-[#0B0D12] p-[1.4%] pb-[2%] shadow-[0_40px_80px_-30px_rgba(2,6,23,0.85)]">
        {/* Camera notch */}
        <span
          aria-hidden
          className="absolute left-1/2 top-0 z-20 h-[3.2%] w-[11%] -translate-x-1/2 rounded-b-md bg-[#0B0D12]"
        />
        <div className="relative aspect-[16/10] overflow-hidden rounded-[0.6%/1%] bg-[#EEF2F8]">{children}</div>
        {/* Rim highlight */}
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 rounded-t-[3.2%/5%] border-l border-t border-white/25"
        />
        <span
          aria-hidden
          className="pointer-events-none absolute inset-[1.4%] bg-[linear-gradient(120deg,rgba(255,255,255,0.12)_0%,rgba(255,255,255,0)_30%)]"
        />
      </div>
      {/* Aluminium deck */}
      <div className="relative h-[clamp(8px,1.9vw,14px)] w-full rounded-b-[40%/100%] bg-[linear-gradient(180deg,#D7DBE1_0%,#A6ACB5_55%,#6C727B_100%)] shadow-[0_18px_30px_-12px_rgba(2,6,23,0.7)]">
        <span aria-hidden className="absolute left-1/2 top-0 h-[45%] w-[14%] -translate-x-1/2 rounded-b-md bg-[#8E949D]" />
        <span aria-hidden className="absolute inset-x-0 top-0 h-px bg-white/70" />
      </div>
    </div>
  );
}

/** The real desktop app (sidebar, search, dashboard) at 1440×900. */
function LaptopScreen({ copy }: { copy: LandingCopy }) {
  return (
    <img
      src={DESKTOP_SCREEN}
      alt={copy.showcaseAlt.laptop}
      width={1600}
      height={1000}
      loading="eager"
      decoding="async"
      draggable={false}
      className="h-full w-full object-cover object-left-top"
    />
  );
}

/* ───────────────────────────── Glass callout pill ───────────────────────────── */

type PillTone = "blue" | "green" | "emerald" | "amber";

const PILL_ICON_TONE: Record<PillTone, string> = {
  blue: "bg-[#1A6FFF] text-white",
  green: "bg-[#25D366] text-white",
  emerald: "bg-emerald-500 text-white",
  amber: "bg-amber-400 text-slate-900",
};

function CalloutPill({
  icon,
  label,
  tone,
  index,
  className,
}: {
  icon: ReactNode;
  label: string;
  tone: PillTone;
  index: number;
  className: string;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={`absolute z-30 ${className}`}
      initial={reduce ? false : { opacity: 0, y: 14, scale: 0.94 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ ...SPRING, delay: reduce ? 0 : 0.45 + index * 0.16 }}
    >
      <div className="flex max-w-[11.5rem] items-center gap-2 rounded-full border border-white/20 bg-[#0A1A44]/70 py-1.5 pl-1.5 pr-3 text-[11px] font-semibold leading-tight text-white shadow-[0_10px_30px_-10px_rgba(2,6,23,0.8),inset_0_1px_0_rgba(255,255,255,0.25)] backdrop-blur-md sm:max-w-none sm:text-xs">
        <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${PILL_ICON_TONE[tone]}`}>
          {icon}
        </span>
        <span className="tabular-nums">{label}</span>
      </div>
    </motion.div>
  );
}

/* ───────────────────────────── Hero showcase ───────────────────────────── */

const HERO_CYCLE: ScreenKey[] = ["dashboard", "newSale", "checkout", "debts"];

/** Floating MacBook + iPhone with four glass callouts. Used in the hero. */
export function DeviceShowcase({ copy }: { copy: LandingCopy }) {
  const reduce = useReducedMotion();
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (reduce) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") setIndex((i) => (i + 1) % HERO_CYCLE.length);
    }, 3600);
    return () => window.clearInterval(timer);
  }, [reduce]);

  const phoneScreens = HERO_CYCLE.map((key) => ({
    key,
    src: SHOWCASE_SCREENS[key],
    alt: copy.showcaseAlt[key],
  }));

  return (
    <div className="relative mx-auto w-full max-w-[560px] px-2 pb-6 pt-4 sm:px-0">
      {/* Glow */}
      <div
        aria-hidden
        className="pointer-events-none absolute left-1/2 top-1/2 h-[70%] w-[80%] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(26,111,255,0.45),rgba(26,111,255,0))]"
      />

      <motion.div
        className="relative"
        animate={reduce ? undefined : { y: [-6, 6] }}
        transition={LEVITATE}
        style={{ willChange: reduce ? undefined : "transform" }}
      >
        {/* Laptop: from 640px up */}
        <div className="hidden sm:block">
          <MacBookFrame className="w-full">
            <LaptopScreen copy={copy} />
          </MacBookFrame>
        </div>

        {/* Phone: centred on small screens, overlapping the laptop from 640px */}
        <div className="relative mx-auto w-[min(62vw,240px)] sm:absolute sm:-bottom-6 sm:right-[-2%] sm:mx-0 sm:w-[34%]">
          <IPhoneFrame screens={phoneScreens} active={HERO_CYCLE[index]} eager />
        </div>
      </motion.div>

      <CalloutPill
        index={0}
        tone="blue"
        icon={<WifiOff size={13} />}
        label={copy.pills.offline}
        className="left-0 top-[6%] sm:-left-4 sm:top-[2%]"
      />
      <CalloutPill
        index={1}
        tone="emerald"
        icon={<Banknote size={13} />}
        label={copy.pills.collected}
        className="right-0 top-[14%] sm:left-[34%] sm:right-auto sm:top-[-7%]"
      />
      <CalloutPill
        index={2}
        tone="green"
        icon={<FileText size={13} />}
        label={copy.pills.receipt}
        className="bottom-[22%] left-0 sm:-left-6 sm:bottom-[18%]"
      />
      <CalloutPill
        index={3}
        tone="amber"
        icon={<KeyRound size={13} />}
        label={copy.pills.pin}
        className="bottom-[2%] right-0 sm:bottom-[-6%] sm:right-[30%]"
      />
    </div>
  );
}

/* ───────────────────────────── Workflow switcher ───────────────────────────── */

const WORKFLOW_SCREEN: Record<string, ScreenKey> = {
  pos: "newSale",
  ideni: "debts",
  stock: "stock",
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
                className={`relative min-h-11 rounded-xl px-2 py-2 text-left text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A6FFF]/50 sm:text-sm lg:px-4 lg:py-3 ${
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
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#1A6FFF] lg:hidden">{current.label}</p>
              <h3 className="font-['Sora',Inter,sans-serif] text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
                {current.title}
              </h3>
              <ul className="space-y-3">
                {current.points.map((point) => (
                  <li key={point} className="flex items-start gap-3 text-sm leading-relaxed text-slate-600">
                    <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-[#1A6FFF]" />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            </motion.div>
          </AnimatePresence>
        </div>
      </div>

      <div className="relative mx-auto w-[min(70vw,280px)]">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-[-12%] rounded-full bg-[radial-gradient(closest-side,rgba(26,111,255,0.22),rgba(26,111,255,0))]"
        />
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={screenKey} {...fade} transition={reduce ? { duration: 0.15 } : SPRING}>
            <IPhoneFrame
              screens={[{ key: screenKey, src: SHOWCASE_SCREENS[screenKey], alt: copy.showcaseAlt[screenKey] }]}
              active={screenKey}
            />
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}

/* ───────────────────────────── Real screens gallery ───────────────────────────── */

/** One captioned phone per feature. Scroll-snaps on touch, arrow keys on desktop. */
export function ScreensGallery({ copy }: { copy: LandingCopy }) {
  const reduce = useReducedMotion();
  return (
    <div className="relative -mx-4 sm:mx-0">
      <ul
        className="flex snap-x snap-mandatory gap-5 overflow-x-auto scroll-px-4 px-4 pb-6 pt-2 [scrollbar-width:thin] sm:scroll-px-0 sm:px-0 sm:[mask-image:linear-gradient(90deg,black_82%,transparent)]"
        aria-label={copy.gallery.title}
        tabIndex={0}
      >
        {copy.gallery.items.map((item, i) => (
          <motion.li
            key={item.key}
            className="w-[68vw] max-w-[232px] shrink-0 snap-start sm:w-[232px]"
            initial={reduce ? false : { opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-40px" }}
            transition={{ ...SPRING, delay: reduce ? 0 : Math.min(i, 4) * 0.06 }}
          >
            <IPhoneFrame
              screens={[{ key: item.key, src: SHOWCASE_SCREENS[item.key as ScreenKey], alt: item.title }]}
              active={item.key}
            />
            <p className="mt-4 text-sm font-bold text-slate-900">{item.title}</p>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">{item.body}</p>
          </motion.li>
        ))}
      </ul>
    </div>
  );
}
