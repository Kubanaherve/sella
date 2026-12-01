/**
 * Centralized Sella launch / splash design contract.
 * All platforms should derive from these values — do not fork brand styles.
 */
import { BRAND } from "@/lib/brand";
import { MOTION_EASE } from "@/lib/motion";

export const LAUNCH = {
  /** Pure black launch field — Android, iOS, web, PWA, Electron */
  background: BRAND.colors.launchBlack,
  /** Official white S-bag mark (SVG pack + inline LaunchMark) */
  markPublicPath: BRAND.publicLaunchMark,
  /** In-app CSS size (px). Native Android uses a padded 108dp adaptive slot. */
  markSizePx: 80,
  /** Position: true center on every platform */
  position: "center" as const,
  /** Shared motion easing */
  ease: MOTION_EASE,
  /** Logo reveal (opacity + scale) */
  revealMs: 520,
  /** Hold after reveal before exit fade */
  holdMs: 120,
  /** Exit fade */
  exitMs: 280,
  /** Total entrance budget (reveal + hold + exit) */
  totalMs: 920,
  /** Reduced-motion: static mark, short hold */
  reducedTotalMs: 280,
  /** Starting scale for restrained entrance */
  scaleFrom: 0.96,
  scaleTo: 1,
  /** Accessibility */
  a11y: {
    respectReducedMotion: true,
    decorative: true,
  },
} as const;

export type LaunchSpec = typeof LAUNCH;
