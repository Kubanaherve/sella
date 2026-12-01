import { useEffect, useRef, useState } from "react";
import { LaunchMark } from "@/components/LaunchMark";
import { LAUNCH } from "@/lib/launchBrand";
import { LAUNCH_TIMING, prefersReducedMotion } from "@/lib/motion";

type Props = {
  onDone: () => void;
  minMs?: number;
};

type Phase = "in" | "out";

/**
 * Shared in-app launch entrance: pure black + official white mark.
 * Opacity + scale only. Does not block auth/POS after onDone.
 */
export function SellaSplash({ onDone, minMs }: Props) {
  const reduced = prefersReducedMotion();
  const budget = minMs ?? (reduced ? LAUNCH.reducedTotalMs : LAUNCH.totalMs);
  const [phase, setPhase] = useState<Phase>("in");
  const [revealed, setRevealed] = useState(reduced);
  const doneRef = useRef(false);

  useEffect(() => {
    const finish = () => {
      if (doneRef.current) return;
      doneRef.current = true;
      onDone();
    };

    const timers: number[] = [];
    const at = (ms: number, fn: () => void) => {
      timers.push(window.setTimeout(fn, ms));
    };

    if (reduced) {
      setRevealed(true);
      at(Math.min(LAUNCH_TIMING.reducedDone, budget), finish);
      return () => timers.forEach((id) => window.clearTimeout(id));
    }

    at(LAUNCH_TIMING.revealStart, () => setRevealed(true));
    at(Math.min(LAUNCH_TIMING.exitStart, Math.max(0, budget - LAUNCH.exitMs)), () =>
      setPhase("out")
    );
    at(Math.min(LAUNCH_TIMING.done, budget), finish);

    return () => timers.forEach((id) => window.clearTimeout(id));
  }, [budget, onDone, reduced]);

  return (
    <div
      className={`sella-launch-splash fixed inset-0 z-[200] flex items-center justify-center ${
        phase === "out" ? "sella-launch-splash--out" : ""
      }`}
      style={{ backgroundColor: LAUNCH.background }}
      aria-hidden={phase === "out"}
    >
      <div
        className={`sella-launch-splash__mark${revealed ? " sella-launch-splash__mark--in" : ""}`}
      >
        <LaunchMark size={LAUNCH.markSizePx} />
      </div>
    </div>
  );
}
