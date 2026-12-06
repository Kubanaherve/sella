/**
 * Centralized user feedback. Prefer this over raw sonner toast() so durations,
 * stacking, and critical persistence stay consistent across the app.
 */
import { toast } from "sonner";
import { prefersReducedMotion } from "@/lib/motion";
import { rawErrorText, userErrorMessage } from "@/lib/userError";

export type NotifyOptions = {
  description?: string;
  duration?: number;
  /** Keep until dismissed — for critical errors that need action */
  persistent?: boolean;
  id?: string | number;
  action?: {
    label: string;
    onClick: () => void;
  };
};

const DUR = {
  success: 3200,
  info: 4000,
  warning: 5200,
  error: 8000,
} as const;

function durationFor(
  kind: keyof typeof DUR,
  opts?: NotifyOptions
): number | undefined {
  if (opts?.persistent) return Infinity;
  if (typeof opts?.duration === "number") return opts.duration;
  return prefersReducedMotion() ? Math.min(DUR[kind], 2800) : DUR[kind];
}

function base(opts?: NotifyOptions) {
  return {
    description: opts?.description,
    duration: undefined as number | undefined,
    id: opts?.id,
    action: opts?.action,
  };
}

export const notify = {
  success(message: string, opts?: NotifyOptions) {
    const o = base(opts);
    o.duration = durationFor("success", opts);
    return toast.success(message, o);
  },
  error(message: string, opts?: NotifyOptions) {
    const o = base(opts);
    o.duration = durationFor("error", opts);
    return toast.error(message, o);
  },
  /** Show a clear toast from any thrown value (Postgrest, Auth, network, …). */
  fromError(err: unknown, fallback?: string, opts?: NotifyOptions) {
    const message = userErrorMessage(err, fallback);
    const raw = rawErrorText(err);
    const description =
      opts?.description ||
      (raw && raw !== message && raw.length <= 180 ? raw : undefined);
    console.error("[sella]", message, err);
    return notify.error(message, { ...opts, description });
  },
  info(message: string, opts?: NotifyOptions) {
    const o = base(opts);
    o.duration = durationFor("info", opts);
    return toast.info(message, o);
  },
  warning(message: string, opts?: NotifyOptions) {
    const o = base(opts);
    o.duration = durationFor("warning", opts);
    return toast.warning(message, o);
  },
  message(message: string, opts?: NotifyOptions) {
    const o = base(opts);
    o.duration = durationFor("info", opts);
    return toast.message(message, o);
  },
  /** Honest PDF/share outcome — never claims "sent" on download or cancel. */
  shareResult(
    result: "shared" | "downloaded" | "cancelled",
    copy: { shared: string; downloaded: string }
  ) {
    if (result === "cancelled") return;
    if (result === "shared") return notify.success(copy.shared);
    return notify.success(copy.downloaded);
  },
  /**
   * Outcome of a WhatsApp hand-off. Opening WhatsApp or closing the share
   * sheet is not delivery, so the copy says what the owner still has to do.
   */
  whatsAppOutcome(
    outcome: "opened" | "shared" | "fallback" | "cancelled",
    copy: { opened: string; shared: string; fallback: string }
  ) {
    if (outcome === "cancelled") return;
    if (outcome === "opened") return notify.info(copy.opened);
    if (outcome === "shared") return notify.success(copy.shared);
    return notify.info(copy.fallback);
  },
  dismiss(id?: string | number) {
    toast.dismiss(id);
  },
} as const;
