import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { ui } from "@/lib/uiLang";
import { cn } from "@/lib/utils";

/** Bottom sheet for the till: Escape / backdrop close, focus moves in and back. */
export function PosSheet({
  open,
  onClose,
  title,
  children,
  footer,
  tall = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  tall?: boolean;
}) {
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  const opener = useRef<Element | null>(null);

  useEffect(() => {
    if (!open) return;
    opener.current = document.activeElement;
    const t = window.setTimeout(() => {
      const first = panel.current?.querySelector<HTMLElement>("[data-autofocus], input, button:not([data-close])");
      (first ?? panel.current)?.focus();
    }, 30);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("keydown", onKey);
      (opener.current as HTMLElement | null)?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[120] flex items-end justify-center sm:items-center" role="presentation">
      <button
        type="button"
        aria-label={ui("Funga", "Close")}
        data-close
        tabIndex={-1}
        className="absolute inset-0 bg-slate-950/55 backdrop-blur-[2px] animate-in fade-in duration-150"
        onClick={onClose}
      />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        tabIndex={-1}
        className={cn(
          "relative flex w-full max-w-lg flex-col rounded-t-[28px] bg-white text-slate-900 shadow-2xl outline-none sm:rounded-[28px]",
          "dark:bg-slate-900 dark:text-white animate-in slide-in-from-bottom-6 duration-200",
          tall ? "h-[min(88dvh,760px)]" : "max-h-[88dvh]"
        )}
      >
        <div className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-slate-300 dark:bg-white/20 sm:hidden" aria-hidden />
        <div className="flex items-center justify-between gap-3 px-5 pb-2 pt-3">
          <h2 id={id} className="text-[17px] font-semibold tracking-tight">
            {title}
          </h2>
          <button
            type="button"
            data-close
            onClick={onClose}
            aria-label={ui("Funga", "Close")}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-600 active:scale-95 dark:bg-white/10 dark:text-white/80"
          >
            <X size={18} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-4">{children}</div>
        {footer ? (
          <div className="border-t border-slate-100 px-5 pb-[max(env(safe-area-inset-bottom),14px)] pt-3 dark:border-white/10">
            {footer}
          </div>
        ) : (
          <div className="pb-[max(env(safe-area-inset-bottom),8px)]" />
        )}
      </div>
    </div>
  );
}
