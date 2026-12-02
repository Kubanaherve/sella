import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { ui } from "@/lib/uiLang";

/** Sticky header for the account pages (Settings, Billing): back, title, one action. */
export function AccountHeader({ title, right }: { title: string; right?: ReactNode }) {
  return (
    <header className="border-b border-border bg-card sticky top-0 z-30">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 sm:gap-4 min-w-0">
          <Link
            to="/dashboard"
            className="inline-flex items-center justify-center gap-1.5 min-h-11 min-w-11 -ml-2 px-2 rounded-lg text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
            aria-label={ui("Subira ku Dashboard", "Back to Dashboard")}
          >
            <ArrowLeft size={18} aria-hidden="true" />
            <span className="sr-only sm:not-sr-only">{ui("Subira ku Dashboard", "Back to Dashboard")}</span>
          </Link>
          <span className="hidden sm:inline text-border" aria-hidden="true">/</span>
          <span className="text-sm font-bold text-foreground truncate">{title}</span>
        </div>
        {right && <div className="flex items-center gap-3 text-xs shrink-0">{right}</div>}
      </div>
    </header>
  );
}
