import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * One summary number on a soft glass card. Used for every page's figures so
 * they share size, weight, spacing and tone. Pass `onClick` to make it a
 * button (e.g. a filter); `pressed` marks it as the active filter.
 * Styles: `.sella-stat-card*` in index.css.
 */
export interface StatCardProps {
  label: string;
  value: ReactNode;
  /** Small suffix after the value, e.g. "FRW". */
  unit?: string;
  sub?: ReactNode;
  icon?: LucideIcon;
  tone?: "blue" | "amber" | "red" | "green" | "slate";
  /** Colour the value as an alert (only with tone "red"). */
  alert?: boolean;
  onClick?: () => void;
  pressed?: boolean;
  /** Span both columns of a two-column grid. */
  wide?: boolean;
  className?: string;
  /** Full value for screen readers / hover when the visible one may truncate. */
  title?: string;
  "aria-label"?: string;
}

export function StatCard({
  label,
  value,
  unit,
  sub,
  icon: Icon,
  tone = "blue",
  alert = false,
  onClick,
  pressed,
  wide,
  className,
  title,
  "aria-label": ariaLabel,
}: StatCardProps) {
  // Long figures (e.g. 27,006,396,750 FRW) step down a size instead of truncating.
  const chars = typeof value === "string" || typeof value === "number" ? String(value).length + (unit?.length ?? 0) : 0;
  const size = chars > 15 ? "is-xlong" : chars > 11 ? "is-long" : undefined;
  const body = (
    <>
      <span className="sella-stat-card__label">
        {Icon && (
          <span className="sella-stat-card__icon" aria-hidden="true">
            <Icon size={13} strokeWidth={2.2} />
          </span>
        )}
        <span>{label}</span>
      </span>
      <span className={cn("sella-stat-card__value", size, alert && "is-alert")} title={title}>
        {value}
        {unit && <span className="sella-stat-card__unit">{unit}</span>}
      </span>
      {sub != null && sub !== false && <span className="sella-stat-card__sub">{sub}</span>}
    </>
  );
  const classes = cn("sella-stat-card", `tone-${tone}`, wide && "span-2", className);
  if (onClick) {
    return (
      <button type="button" onClick={onClick} aria-pressed={pressed} aria-label={ariaLabel} className={classes}>
        {body}
      </button>
    );
  }
  return (
    <div className={classes} aria-label={ariaLabel}>
      {body}
    </div>
  );
}

export function StatGrid({
  children,
  columns = 2,
  wideSecond,
  className,
  label,
}: {
  children: ReactNode;
  columns?: 2 | 3;
  /** Two columns where the second card holds the longer figure (a money total). */
  wideSecond?: boolean;
  className?: string;
  label?: string;
}) {
  return (
    <section
      className={cn("sella-stat-grid", columns === 3 && "cols-3", wideSecond && "wide-2nd", className)}
      aria-label={label}
    >
      {children}
    </section>
  );
}
