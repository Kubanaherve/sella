/**
 * Sella motion system — shared timings & easing.
 * Prefer transform/opacity only. Respect prefers-reduced-motion at call sites.
 */

export const MOTION_EASE = "cubic-bezier(0.22, 1, 0.36, 1)" as const;

/** Target durations (ms) */
export const MOTION = {
  micro: 150,
  button: 140,
  nav: 220,
  card: 240,
  modal: 200,
  /** Full launch entrance budget (see LAUNCH_TIMING / launchBrand) */
  splashMax: 920,
  splashExit: 280,
} as const;

export const MOTION_CSS = {
  ease: MOTION_EASE,
  micro: `${MOTION.micro}ms`,
  button: `${MOTION.button}ms`,
  nav: `${MOTION.nav}ms`,
  card: `${MOTION.card}ms`,
  modal: `${MOTION.modal}ms`,
} as const;

export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Shared launch entrance (ms from mount):
 * black field → logo opacity/scale in → settle → fade out.
 */
export const LAUNCH_TIMING = {
  revealStart: 40,
  revealEnd: 560,
  exitStart: 680,
  done: 920,
  reducedDone: 280,
} as const;

/** @deprecated Use LAUNCH_TIMING — kept for any stray imports during migration */
export const SPLASH_TIMING = LAUNCH_TIMING;
