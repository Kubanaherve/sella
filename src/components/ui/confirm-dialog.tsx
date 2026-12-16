/**
 * App-wide confirmation dialog: `await confirmAction({...})` resolves true on
 * Confirm, false on Cancel / Escape / backdrop. Replaces window.confirm so every
 * important action explains itself with the same look.
 *
 * Destructive actions use tone "danger"; `requireText` makes the person type a
 * word (e.g. RESET) before the confirm button unlocks.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AlertTriangle, HelpCircle, Trash2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ui } from "@/lib/uiLang";
import { cn } from "@/lib/utils";

export type ConfirmOptions = {
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "default" | "danger" | "warning";
  /** The person must type this exact text to enable Confirm. */
  requireText?: string;
};

type Pending = ConfirmOptions & { resolve: (ok: boolean) => void };

let current: Pending | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function confirmAction(opts: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    // A second request replaces the first one, which counts as cancelled.
    current?.resolve(false);
    current = { ...opts, resolve };
    emit();
  });
}

function settle(ok: boolean) {
  const p = current;
  current = null;
  emit();
  p?.resolve(ok);
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function ConfirmHost() {
  const pending = useSyncExternalStore(subscribe, () => current, () => null);
  const [typed, setTyped] = useState("");
  const confirmRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setTyped("");
  }, [pending]);

  if (!pending) return null;
  const tone = pending.tone ?? "default";
  const locked = Boolean(pending.requireText) && typed.trim() !== pending.requireText;
  const Icon = tone === "danger" ? Trash2 : tone === "warning" ? AlertTriangle : HelpCircle;

  return (
    <Dialog open onOpenChange={(open) => (!open ? settle(false) : undefined)}>
      <DialogContent
        className="max-w-sm gap-0 p-5 [&>button:last-child]:hidden"
        onOpenAutoFocus={(e) => {
          // Focus Cancel for destructive actions so Enter never deletes by accident.
          if (tone === "danger") return;
          e.preventDefault();
          confirmRef.current?.focus();
        }}
      >
        <div className="flex items-start gap-3">
          <span
            className={cn(
              "flex h-10 w-10 shrink-0 items-center justify-center rounded-full",
              tone === "danger" && "bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300",
              tone === "warning" && "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300",
              tone === "default" && "bg-primary/10 text-primary"
            )}
            aria-hidden="true"
          >
            <Icon size={19} strokeWidth={2.1} />
          </span>
          <div className="min-w-0 flex-1 pt-0.5">
            <DialogTitle className="text-[16px] font-semibold leading-snug">{pending.title}</DialogTitle>
            {pending.description ? (
              <DialogDescription className="mt-1 text-[14px] leading-relaxed text-muted-foreground">
                {pending.description}
              </DialogDescription>
            ) : (
              <DialogDescription className="sr-only">{pending.title}</DialogDescription>
            )}
          </div>
        </div>

        {pending.requireText ? (
          <label className="mt-4 block text-[13px] text-muted-foreground">
            {ui(`Andika ${pending.requireText} kugira ngo wemeze`, `Type ${pending.requireText} to confirm`)}
            <Input
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoCapitalize="characters"
              autoComplete="off"
              className="mt-1.5 h-11 font-mono tracking-wider"
              aria-label={ui(`Andika ${pending.requireText}`, `Type ${pending.requireText}`)}
            />
          </label>
        ) : null}

        <div className="mt-5 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => settle(false)}
            className="h-11 rounded-xl border border-border bg-background text-[14px] font-semibold text-foreground transition-colors hover:bg-muted"
          >
            {pending.cancelLabel ?? ui("Oya, reka", "Cancel")}
          </button>
          <button
            ref={confirmRef}
            type="button"
            disabled={locked}
            onClick={() => settle(true)}
            className={cn(
              "h-11 rounded-xl text-[14px] font-semibold text-white transition-opacity disabled:opacity-40",
              tone === "danger" ? "bg-red-600 hover:bg-red-700" : tone === "warning" ? "bg-amber-600 hover:bg-amber-700" : "bg-primary hover:opacity-90"
            )}
          >
            {pending.confirmLabel ?? ui("Yego, komeza", "Confirm")}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
