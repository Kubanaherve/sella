/**
 * Centralized user feedback. Prefer this over raw sonner toast() so durations,
 * stacking, and critical persistence stay consistent across the app.
 */
import { toast } from "sonner";
import { prefersReducedMotion } from "@/lib/motion";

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
  error: 6500,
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
  dismiss(id?: string | number) {
    toast.dismiss(id);
  },
} as const;
