import React, { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, ChevronRight, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { ui } from "@/lib/uiLang";
import { useSlideSteps } from "@/components/flow/useSlideSteps";
import "@/components/flow/stepFlow.css";

/**
 * The sign-in card. It stays on screen while its steps slide through it:
 * forward steps come in from the right, Back brings the last one in from the
 * left, and the card eases to each step's height.
 */
export type AuthStepCardProps = {
  stepKey: string;
  /** Where the step sits in its flow; higher slides in from the right. */
  rank: number;
  /** 0-based step and the number of steps, for the progress dots. */
  progress?: { index: number; total: number };
  onBack?: () => void;
  icon?: React.ReactNode;
  title: string;
  hint?: React.ReactNode;
  children?: React.ReactNode;
  primary?: {
    label: React.ReactNode;
    onClick: () => void;
    disabled?: boolean;
    busy?: boolean;
    tone?: "blue" | "green";
  };
  /** Changing this number shakes the card. */
  shake?: number;
};

export function AuthStepCard({ stepKey, rank, progress, onBack, icon, title, hint, children, primary, shake }: AuthStepCardProps) {
  const { dir, bodyRef, cardRef, ghostHostRef } = useSlideSteps(stepKey, rank, "ac-body");
  const titleId = useId();
  const [shaking, setShaking] = useState(false);
  const firstStep = useRef(stepKey);

  useEffect(() => {
    if (!shake) return;
    setShaking(true);
    const t = window.setTimeout(() => setShaking(false), 340);
    return () => window.clearTimeout(t);
  }, [shake]);

  // A new step lets go of the old step's box at once, then puts the cursor in
  // its own first box (not on the first screen, so the keyboard never jumps up unasked).
  useLayoutEffect(() => {
    const active = document.activeElement as HTMLElement | null;
    if (active && active !== document.body && !bodyRef.current?.contains(active)) active.blur();
  }, [stepKey, bodyRef]);
  useEffect(() => {
    if (stepKey === firstStep.current) return;
    const t = window.setTimeout(() => {
      const el = bodyRef.current?.querySelector<HTMLElement>(
        "[data-autofocus], input:not([type=hidden]):not([type=checkbox]):not([readonly])"
      );
      el?.focus({ preventScroll: true });
    }, 200);
    return () => window.clearTimeout(t);
  }, [stepKey, bodyRef]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (primary && !primary.disabled && !primary.busy) primary.onClick();
  };

  const showHead = Boolean(onBack || progress);

  return (
    <form
      ref={cardRef as React.RefObject<HTMLFormElement>}
      onSubmit={submit}
      noValidate
      aria-labelledby={titleId}
      className={cn("ac-card", shaking && "sf-shake")}
    >
      <div ref={ghostHostRef} className="sf-ghost-host" aria-hidden />
      {showHead ? (
        <div className="ac-head">
          {onBack ? (
            <button type="button" onClick={onBack} className="ac-back" aria-label={ui("Subira inyuma", "Go back")}>
              <ArrowLeft size={17} />
            </button>
          ) : (
            <span className="h-9 w-9" aria-hidden />
          )}
          {progress ? (
            <div
              className="flex flex-1 items-center justify-center gap-1"
              role="img"
              aria-label={ui(`Intambwe ${progress.index + 1} kuri ${progress.total}`, `Step ${progress.index + 1} of ${progress.total}`)}
            >
              {Array.from({ length: progress.total }, (_, i) => (
                <span key={i} className="sf-dot" data-state={i < progress.index ? "done" : i === progress.index ? "now" : "todo"} />
              ))}
            </div>
          ) : (
            <span className="flex-1" />
          )}
          <span className="w-9 text-right text-[11px] font-medium tabular-nums text-slate-400">
            {progress ? `${progress.index + 1}/${progress.total}` : ""}
          </span>
        </div>
      ) : null}

      <div ref={bodyRef} key={stepKey} className={cn("ac-body", !showHead && "pt-6", dir === "next" ? "sf-step-next" : "sf-step-back")}>
        <div className="mb-4 flex items-start gap-3">
          {icon ? <span className="ac-icon">{icon}</span> : null}
          <div className="min-w-0 pt-0.5">
            <h1 id={titleId} className="text-[18px] font-bold leading-tight tracking-[-0.02em] text-slate-900 dark:text-white">
              {title}
            </h1>
            {hint ? <p className="mt-1 text-[13px] leading-snug text-slate-500 dark:text-slate-400">{hint}</p> : null}
          </div>
        </div>
        {children}
        {primary ? (
          <button
            type="submit"
            disabled={primary.disabled || primary.busy}
            className={cn("ac-primary", primary.tone === "green" && "ac-primary-green")}
          >
            {primary.busy ? <Loader2 size={17} className="animate-spin" aria-hidden /> : null}
            {primary.label}
          </button>
        ) : null}
      </div>
    </form>
  );
}

/** A tappable row inside the sign-in card: icon, words, and an arrow. */
export function AuthChoice({
  icon,
  title,
  hint,
  onClick,
  trailing,
  tone = "blue",
}: {
  /** Colour of the small icon tile. */
  tone?: "blue" | "green" | "violet" | "amber" | "slate";
  icon: React.ReactNode;
  title: React.ReactNode;
  hint?: React.ReactNode;
  onClick: () => void;
  trailing?: React.ReactNode;
}) {
  return (
    <div className="relative">
      <button type="button" onClick={onClick} className="ac-choice">
        <span className="ac-choice-icon" data-tone={tone}>{icon}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[14.5px] font-semibold text-slate-900 dark:text-white">{title}</span>
          {hint ? <span className="block truncate text-[12px] text-slate-500 dark:text-slate-400">{hint}</span> : null}
        </span>
        {trailing ? <span className="w-8" aria-hidden /> : <ChevronRight size={18} className="shrink-0 text-slate-300" aria-hidden />}
      </button>
      {trailing}
    </div>
  );
}
