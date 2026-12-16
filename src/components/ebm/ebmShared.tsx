import type { ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ReceiptLabel } from "@/lib/rraVsdc";

export const LABEL_TONE: Record<ReceiptLabel, string> = {
  NS: "bg-primary/10 text-primary",
  NR: "bg-rose-500/12 text-rose-700 dark:text-rose-300",
  CS: "bg-slate-500/12 text-slate-700 dark:text-slate-300",
  CR: "bg-slate-500/12 text-slate-700 dark:text-slate-300",
  TS: "bg-amber-500/15 text-amber-800 dark:text-amber-300",
  TR: "bg-amber-500/15 text-amber-800 dark:text-amber-300",
  PS: "bg-violet-500/12 text-violet-700 dark:text-violet-300",
};

export function LabelBadge({ label }: { label: ReceiptLabel }) {
  return (
    <span className={cn("inline-flex h-6 min-w-9 items-center justify-center rounded-md px-1.5 text-[11px] font-bold tracking-wide", LABEL_TONE[label])}>
      {label}
    </span>
  );
}

export function Panel({ title, action, children, className }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-2xl border border-border bg-card p-3.5 sm:p-4", className)}>
      {(title || action) && (
        <div className="mb-3 flex items-center justify-between gap-2">
          {title ? <h2 className="text-sm font-semibold text-foreground">{title}</h2> : <span />}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Busy({ text }: { text: string }) {
  return (
    <p role="status" className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
      <Loader2 size={16} className="animate-spin" aria-hidden /> {text}
    </p>
  );
}

export function Empty({ text }: { text: string }) {
  return <p className="py-6 text-center text-sm text-muted-foreground">{text}</p>;
}

export function KeyRows({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="divide-y divide-border text-sm">
      {rows.map(([k, v]) => (
        <div key={k} className="flex items-baseline justify-between gap-3 py-1.5">
          <dt className="min-w-0 text-muted-foreground">{k}</dt>
          <dd className="min-w-0 truncate text-right font-medium tabular-nums text-foreground">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export const fmt = (n: number) => Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 });

export function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}
