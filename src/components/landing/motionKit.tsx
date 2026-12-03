import {
  createElement,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { useLocation } from "react-router-dom";
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
  type MotionValue,
  type Transition,
} from "framer-motion";

/**
 * Sella website motion kit. One system (Framer Motion), shared timing.
 *
 * Rules every piece follows:
 * - Animate transform and opacity only (no layout, no filter animation).
 * - Pointer effects run only on a fine pointer (mouse/trackpad); touch gets tap feedback.
 * - prefers-reduced-motion turns every effect into a static, fully readable state.
 * - Listeners and rAF loops are cleaned up on unmount.
 */

export const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];
export const SPRING: Transition = { type: "spring", damping: 18, stiffness: 140 };
export const SOFT_SPRING = { damping: 22, stiffness: 160, mass: 0.6 };

/** True on devices with a mouse or trackpad that can hover. */
export function useFinePointer(): boolean {
  const [fine, setFine] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(hover: hover) and (pointer: fine)");
    const update = () => setFine(mq.matches);
    update();
    mq.addEventListener?.("change", update);
    return () => mq.removeEventListener?.("change", update);
  }, []);
  return fine;
}

/* ───────────── Text ───────────── */

type RevealTextProps = {
  text: string;
  className?: string;
  wordClassName?: string;
  delay?: number;
  stagger?: number;
  /** Animate on mount (hero) instead of on scroll into view. */
  immediate?: boolean;
};

/** Word-by-word mask reveal. Screen readers get the sentence once. */
export function RevealText({ text, className, wordClassName, delay = 0, stagger = 0.045, immediate = false }: RevealTextProps) {
  const reduce = useReducedMotion();
  const words = text.split(" ");
  const trigger = immediate ? { animate: "show" } : { whileInView: "show", viewport: { once: true, margin: "-60px" } };
  return (
    <motion.span
      className={className}
      aria-label={text}
      initial={reduce ? false : "hidden"}
      {...trigger}
      transition={{ staggerChildren: stagger, delayChildren: delay }}
    >
      {words.map((word, i) => (
        <span key={`${word}-${i}`} aria-hidden className="inline-block overflow-hidden pb-[0.08em] align-bottom">
          <motion.span
            className={`inline-block will-change-transform ${wordClassName ?? ""}`}
            variants={{ hidden: { y: "105%", opacity: 0 }, show: { y: "0%", opacity: 1 } }}
            transition={{ duration: 0.75, ease: EASE_OUT }}
          >
            {word}
            {i < words.length - 1 ? " " : ""}
          </motion.span>
        </span>
      ))}
    </motion.span>
  );
}

/* ───────────── Blocks ───────────── */

type RevealProps = {
  children: ReactNode;
  className?: string;
  delay?: number;
  y?: number;
  as?: "div" | "li" | "section" | "article";
  style?: CSSProperties;
};

/** Rise-and-fade when scrolled into view (once). */
export function Reveal({ children, className, delay = 0, y = 26, as = "div", style }: RevealProps) {
  const reduce = useReducedMotion();
  const Tag = motion[as] as typeof motion.div;
  return createElement(
    Tag,
    {
      className,
      style,
      initial: reduce ? false : { opacity: 0, y },
      whileInView: { opacity: 1, y: 0 },
      viewport: { once: true, margin: "-70px" },
      transition: { duration: 0.8, ease: EASE_OUT, delay: reduce ? 0 : delay },
    },
    children
  );
}

/** Moves children by `offset` px against the scroll while the block crosses the viewport. */
export function Parallax({ children, offset = 40, className }: { children: ReactNode; offset?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const y = useTransform(scrollYProgress, [0, 1], [offset, -offset]);
  return (
    <motion.div ref={ref} className={className} style={reduce ? undefined : { y }}>
      {children}
    </motion.div>
  );
}

/* ───────────── Pointer ───────────── */

/** Button wrapper that leans toward the cursor (max ~8px). Touch: no effect. */
export function Magnetic({ children, strength = 0.22, className }: { children: ReactNode; strength?: number; className?: string }) {
  const fine = useFinePointer();
  const reduce = useReducedMotion();
  const x = useSpring(0, SOFT_SPRING);
  const y = useSpring(0, SOFT_SPRING);
  const active = fine && !reduce;

  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!active) return;
    const r = e.currentTarget.getBoundingClientRect();
    x.set(Math.max(-8, Math.min(8, (e.clientX - (r.left + r.width / 2)) * strength)));
    y.set(Math.max(-8, Math.min(8, (e.clientY - (r.top + r.height / 2)) * strength)));
  };
  const reset = () => {
    x.set(0);
    y.set(0);
  };

  return (
    <motion.div
      className={`inline-flex ${className ?? ""}`}
      style={active ? { x, y } : undefined}
      onPointerMove={onMove}
      onPointerLeave={reset}
      whileTap={reduce ? undefined : { scale: 0.97 }}
    >
      {children}
    </motion.div>
  );
}

/**
 * Tactile card: soft 3D tilt (≤5°), a spotlight that follows the cursor,
 * lift on hover. On touch it presses in on tap instead.
 */
export function SpotlightCard({
  children,
  className,
  glow = "rgba(26,111,255,0.14)",
}: {
  children: ReactNode;
  className?: string;
  glow?: string;
}) {
  const fine = useFinePointer();
  const reduce = useReducedMotion();
  const active = fine && !reduce;
  const rx = useSpring(0, SOFT_SPRING);
  const ry = useSpring(0, SOFT_SPRING);
  const sx = useMotionValue(-400);
  const sy = useMotionValue(-400);
  const lightOpacity = useSpring(0, { damping: 30, stiffness: 200 });

  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!active) return;
    const r = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width;
    const py = (e.clientY - r.top) / r.height;
    ry.set((px - 0.5) * 6);
    rx.set((0.5 - py) * 6);
    sx.set(e.clientX - r.left - 200);
    sy.set(e.clientY - r.top - 200);
  };

  return (
    <motion.div
      className={`group relative [transform-style:preserve-3d] ${className ?? ""}`}
      style={active ? { rotateX: rx, rotateY: ry, transformPerspective: 1100 } : undefined}
      onPointerMove={onMove}
      onPointerEnter={() => active && lightOpacity.set(1)}
      onPointerLeave={() => {
        rx.set(0);
        ry.set(0);
        lightOpacity.set(0);
      }}
      whileHover={active ? { y: -4 } : undefined}
      whileTap={reduce ? undefined : { scale: 0.985 }}
      transition={SPRING}
    >
      {children}
      {active && (
        <motion.span
          aria-hidden
          className="pointer-events-none absolute left-0 top-0 h-[400px] w-[400px] rounded-full"
          style={{
            x: sx,
            y: sy,
            opacity: lightOpacity,
            background: `radial-gradient(closest-side, ${glow}, transparent)`,
          }}
        />
      )}
    </motion.div>
  );
}

/** Window-level pointer position as -0.5…0.5 springs (fine pointer only). */
export function usePointerParallax(): { px: MotionValue<number>; py: MotionValue<number> } {
  const fine = useFinePointer();
  const reduce = useReducedMotion();
  const px = useSpring(0, { damping: 30, stiffness: 90 });
  const py = useSpring(0, { damping: 30, stiffness: 90 });
  useEffect(() => {
    if (!fine || reduce) return;
    let frame = 0;
    const onMove = (e: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        px.set(e.clientX / window.innerWidth - 0.5);
        py.set(e.clientY / window.innerHeight - 0.5);
      });
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onMove);
    };
  }, [fine, reduce, px, py]);
  return { px, py };
}

/* ───────────── Page-level ───────────── */

/** Thin reading-progress line. */
export function ScrollProgress({ className }: { className?: string }) {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, { damping: 30, stiffness: 200, restDelta: 0.001 });
  return (
    <motion.div
      aria-hidden
      className={`pointer-events-none h-[2px] origin-left bg-[linear-gradient(90deg,#1A6FFF,#5AC8FA)] ${className ?? ""}`}
      style={{ scaleX }}
    />
  );
}

const PUBLIC_PATH =
  /^\/($|features|benefits|how-it-works|pricing|download|about|contact|support|faq|privacy|terms|delete-account|docs|install|login|signup|forgot-password|marketplace)(\/|$)/;

/**
 * Connects public pages: a blue glass sheet sweeps up over the outgoing page,
 * the new page mounts and scrolls to the top underneath it, and the sheet
 * leaves upward. ~0.8s, transform only, never blocks clicks.
 * Also fixes route changes keeping the old scroll position.
 */
export function SiteTransition() {
  const location = useLocation();
  const reduce = useReducedMotion();
  const prev = useRef(location.pathname);
  const [run, setRun] = useState(0);

  useEffect(() => {
    const from = prev.current;
    const to = location.pathname;
    prev.current = to;
    if (from === to) return;
    if (location.hash) return; // in-page anchors keep native smooth scroll
    const publicHop = PUBLIC_PATH.test(from) && PUBLIC_PATH.test(to);
    if (!publicHop || reduce) {
      window.scrollTo({ top: 0, left: 0, behavior: "auto" });
      return;
    }
    setRun((n) => n + 1);
    const t = window.setTimeout(() => window.scrollTo({ top: 0, left: 0, behavior: "auto" }), 340);
    return () => window.clearTimeout(t);
  }, [location.pathname, location.hash, reduce]);

  return (
    <AnimatePresence>
      {run > 0 && (
        <motion.div
          key={run}
          aria-hidden
          className="pointer-events-none fixed inset-0 z-[200] flex items-center justify-center bg-[linear-gradient(160deg,#0A1A44_0%,#040816_60%)]"
          initial={{ y: "100%" }}
          animate={{ y: ["100%", "0%", "0%", "-100%"] }}
          transition={{ duration: 0.85, times: [0, 0.38, 0.58, 1], ease: EASE_OUT }}
          onAnimationComplete={() => setRun(0)}
        >
          <motion.span
            className="font-['Sora',Inter,sans-serif] text-3xl font-bold tracking-tight text-white/90"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: [0, 1, 1, 0], y: [10, 0, 0, -10] }}
            transition={{ duration: 0.85, times: [0, 0.38, 0.6, 0.9] }}
          >
            Sella
          </motion.span>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Entrance for a whole page body (marketing shells). */
export function PageEnter({ children }: { children: ReactNode }) {
  const reduce = useReducedMotion();
  const { pathname } = useLocation();
  return (
    <motion.div
      key={pathname}
      initial={reduce ? false : { opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.7, ease: EASE_OUT, delay: reduce ? 0 : 0.28 }}
    >
      {children}
    </motion.div>
  );
}

/** Which section id is in the middle of the viewport. */
export function useActiveSection(ids: string[]): string | null {
  const [active, setActive] = useState<string | null>(null);
  const key = ids.join(",");
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const els = key
      .split(",")
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => !!el);
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) if (entry.isIntersecting) setActive(entry.target.id);
      },
      { rootMargin: "-45% 0px -50% 0px" }
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [key]);
  return active;
}
