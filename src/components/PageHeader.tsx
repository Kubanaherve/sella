import { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { ui } from "@/lib/uiLang";

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  backTo?: string | number;
  right?: ReactNode;
  /** Hide back when shown inside a primary tab */
  hideBack?: boolean;
}

export function PageHeader({
  title,
  subtitle,
  backTo = -1,
  right,
  hideBack = false,
}: PageHeaderProps) {
  const navigate = useNavigate();

  return (
    <header className="sella-app-header">
      <div className="flex items-center gap-3 min-w-0">
        {!hideBack && (
          <button
            type="button"
            aria-label={ui("Subira inyuma", "Back")}
            onClick={() => {
              if (typeof backTo === "number") navigate(backTo);
              else navigate(backTo);
            }}
            className="w-11 h-11 rounded-2xl bg-primary/10 dark:bg-white/10 flex items-center justify-center shrink-0 active:scale-95 transition-transform border border-primary/10 dark:border-white/10"
          >
            <ArrowLeft size={18} className="text-primary" />
          </button>
        )}
        <div className="min-w-0">
          <h1 className="line-clamp-2 text-lg font-bold leading-tight tracking-tight sm:text-xl">{title}</h1>
          {subtitle && (
            <p className="mt-0.5 line-clamp-2 text-xs leading-snug text-muted-foreground">{subtitle}</p>
          )}
        </div>
      </div>
      {right && (
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 max-w-[55%]">
          {right}
        </div>
      )}
    </header>
  );
}
