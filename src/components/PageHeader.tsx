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
      <div className="flex items-center gap-2 min-w-0">
        {!hideBack && (
          <button
            type="button"
            aria-label={ui("Subira inyuma", "Back")}
            onClick={() => {
              if (typeof backTo === "number") navigate(backTo);
              else navigate(backTo);
            }}
            className="-ml-1 w-10 h-10 rounded-xl flex items-center justify-center shrink-0 active:scale-95 active:bg-muted transition-transform"
          >
            <ArrowLeft size={20} className="text-foreground" />
          </button>
        )}
        <div className="min-w-0">
          <h1 className="sella-title truncate">{title}</h1>
          {subtitle && (
            <p className="sella-caption truncate">{subtitle}</p>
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
