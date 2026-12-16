import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, Loader2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { ui } from "@/lib/uiLang";
import { useSlideSteps } from "./useSlideSteps";
import "./stepFlow.css";

/**
 * One small card in the centre of a blurred screen, used for every step-by-step
 * flow (adding a product, making a sale). Each step slides in from the side it
 * came from; Back and Next sit at the bottom of the card.
 */
export type StepCardProps = {
  open: boolean;
  onClose: () => void;
  /** 0-based index of the step on screen. */
  step: number;
  total: number;
  title: string;
  hint?: string;
  icon?: React.ReactNode;
  children: React.ReactNode;
  onBack?: () => void;
  onNext: () => void;
  nextLabel?: string;
  nextDisabled?: boolean;
  busy?: boolean;
  /** Colour of the Next button. */
  tone?: "blue" | "green" | "amber";
  wide?: boolean;
  /** Changing this number shakes the card (e.g. after a missing field). */
  shake?: number;
  footerExtra?: React.ReactNode;
  labelledBy?: string;
};

const TONES = {
  blue: "bg-blue-600 hover:bg-blue-700 shadow-blue-600/25",
  green: "bg-emerald-600 hover:bg-emerald-700 shadow-emerald-600/25",
  amber: "bg-amber-500 hover:bg-amber-600 shadow-amber-500/25",
} as const;

export function StepCard({
  open,
  onClose,
  step,
  total,
  title,
  hint,
  icon,
  children,
  onBack,
  onNext,
  nextLabel,
  nextDisabled,
  busy,
  tone = "blue",
  wide,
  shake,
  footerExtra,
}: StepCardProps) {
  const { dir, bodyRef, cardRef, ghostHostRef } = useSlideSteps(step, step);
  const [shaking, setShaking] = useState(false);
  // Stay on screen briefly after closing, to fade out.
  const [mounted, setMounted] = useState(open);

  useEffect(() => {
    if (open) {
      setMounted(true);
      return;
    }
    const t = window.setTimeout(() => setMounted(false), 200);
    return () => window.clearTimeout(t);
  }, [open]);

  useEffect(() => {
    if (!shake) return;
    setShaking(true);
    const t = window.setTimeout(() => setShaking(false), 340);
    return () => window.clearTimeout(t);
  }, [shake]);

  // Lock the page behind the card and close on Escape.
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  // Put the cursor in the first field of each new step. The old field lets go
  // at once, so fast typing never lands in a box from the previous card.
  useLayoutEffect(() => {
    const active = document.activeElement as HTMLElement | null;
    if (open && active && active !== document.body && !bodyRef.current?.contains(active)) active.blur();
  }, [open, step, bodyRef]);
  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => {
      const el = bodyRef.current?.querySelector<HTMLElement>("[data-autofocus], input:not([type=hidden]):not([readonly])");
      el?.focus({ preventScroll: true });
    }, 180);
    return () => window.clearTimeout(t);
  }, [open, step, bodyRef]);

  if (!open && !mounted) return null;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nextDisabled && !busy) onNext();
  };

  return createPortal(
    <div
      className={cn("sf-backdrop", !open && "sf-closing")}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onSubmit={submit}
        ref={cardRef as React.RefObject<HTMLFormElement>}
        className={cn("sf-card", wide && "sf-wide", shaking && "sf-shake")}
      >
        <div ref={ghostHostRef} className="sf-ghost-host" aria-hidden />
        <div className="flex items-center gap-2 px-4 pb-2 pt-3.5">
          <div className="flex flex-1 items-center gap-1" aria-label={ui(`Intambwe ${step + 1} kuri ${total}`, `Step ${step + 1} of ${total}`)}>
            {Array.from({ length: total }, (_, i) => (
              <span key={i} className="sf-dot" data-state={i < step ? "done" : i === step ? "now" : "todo"} />
            ))}
            <span className="ml-1.5 text-[11px] font-medium tabular-nums text-slate-400">
              {step + 1}/{total}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={ui("Funga", "Close")}
            className="grid h-8 w-8 place-items-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
          >
            <X size={17} />
          </button>
        </div>

        <div ref={bodyRef} key={step} className={cn("sf-body", dir === "next" ? "sf-step-next" : "sf-step-back")}>
          <div className="mb-3 flex items-start gap-2.5">
            {icon ? (
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-500/15">
                {icon}
              </span>
            ) : null}
            <div className="min-w-0">
              <h2 className="text-[15px] font-semibold leading-snug tracking-[-0.01em]">{title}</h2>
              {hint ? <p className="mt-0.5 text-[12.5px] leading-snug text-slate-500">{hint}</p> : null}
            </div>
          </div>
          {children}
        </div>

        <div className="mt-1 border-t border-slate-100 px-4 pb-4 pt-3 dark:border-slate-800">
          {footerExtra}
          <div className="flex gap-2">
            {onBack ? (
              <button
                type="button"
                onClick={onBack}
                className="flex h-11 items-center justify-center gap-1 rounded-2xl border border-slate-200 px-4 text-[13.5px] font-semibold text-slate-600 transition hover:bg-slate-50 active:scale-[0.98] dark:border-slate-700 dark:text-slate-300"
              >
                <ArrowLeft size={15} />
                {ui("Subira", "Back")}
              </button>
            ) : null}
            <button
              type="submit"
              disabled={nextDisabled || busy}
              className={cn(
                "flex h-11 flex-1 items-center justify-center gap-1.5 rounded-2xl text-[14px] font-semibold text-white shadow-lg transition active:scale-[0.98] disabled:opacity-45 disabled:shadow-none",
                TONES[tone]
              )}
            >
              {busy ? <Loader2 size={16} className="animate-spin" /> : null}
              {nextLabel ?? ui("Komeza", "Next")}
            </button>
          </div>
        </div>
      </form>
    </div>,
    document.body
  );
}

/** A labelled text box for step cards. */
export function StepField({
  label,
  hint,
  error,
  children,
  htmlFor,
}: {
  label: string;
  hint?: string;
  error?: string | null;
  children: React.ReactNode;
  htmlFor?: string;
}) {
  return (
    <div className="mb-3">
      <label htmlFor={htmlFor} className="mb-1.5 block text-[12px] font-medium text-slate-600 dark:text-slate-400">
        {label}
      </label>
      {children}
      {error ? (
        <p className="mt-1 text-[11.5px] font-medium text-red-500">{error}</p>
      ) : hint ? (
        <p className="mt-1 text-[11.5px] text-slate-400">{hint}</p>
      ) : null}
    </div>
  );
}

/** Whole-franc money box: digits only, shown with thousands spaces and "FRW". */
export function MoneyInput({
  id,
  value,
  onChange,
  placeholder,
  invalid,
}: {
  id?: string;
  value: string;
  onChange: (digits: string) => void;
  placeholder?: string;
  invalid?: boolean;
}) {
  const shown = value ? Number(value).toLocaleString("en-US").replace(/,/g, " ") : "";
  return (
    <div className="relative">
      <input
        id={id}
        className="sf-input sf-money tabular-nums"
        inputMode="numeric"
        autoComplete="off"
        placeholder={placeholder ?? "0"}
        value={shown}
        aria-invalid={invalid || undefined}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, "").replace(/^0+(?=\d)/, "").slice(0, 10))}
      />
      <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-[12px] font-semibold text-slate-400">
        FRW
      </span>
    </div>
  );
}

/** Big − number + control for quantities. */
export function QuantityStepper({
  value,
  onChange,
  min = 0,
  max,
}: {
  value: number;
  onChange: (n: number) => void;
  min?: number;
  max?: number;
}) {
  const clamp = (n: number) => Math.max(min, max != null ? Math.min(max, n) : n);
  return (
    <div className="flex items-center justify-center gap-3">
      <button
        type="button"
        aria-label={ui("Gabanya", "Less")}
        onClick={() => onChange(clamp(value - 1))}
        disabled={value <= min}
        className="grid h-12 w-12 place-items-center rounded-2xl bg-slate-100 text-[22px] font-semibold text-slate-700 transition active:scale-95 disabled:opacity-40 dark:bg-slate-800 dark:text-slate-200"
      >
        −
      </button>
      <input
        className="sf-input sf-big h-12 w-24 text-center tabular-nums"
        inputMode="numeric"
        value={String(value)}
        onChange={(e) => onChange(clamp(Number(e.target.value.replace(/\D/g, "").slice(0, 6)) || 0))}
        aria-label={ui("Umubare", "Quantity")}
      />
      <button
        type="button"
        aria-label={ui("Ongeraho", "More")}
        onClick={() => onChange(clamp(value + 1))}
        disabled={max != null && value >= max}
        className="grid h-12 w-12 place-items-center rounded-2xl bg-blue-600 text-[22px] font-semibold text-white shadow-md shadow-blue-600/25 transition active:scale-95 disabled:opacity-40"
      >
        +
      </button>
    </div>
  );
}
