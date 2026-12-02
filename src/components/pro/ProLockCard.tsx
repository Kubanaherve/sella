import { Link } from "react-router-dom";
import { Lock } from "lucide-react";
import { isNativeApp, isStoreBuild } from "@/lib/platform";
import { useAppLanguage } from "@/i18n/useAppLanguage";
import { ui } from "@/lib/uiLang";

/**
 * Shown in place of a Pro tool on a Normal plan.
 * Store builds (VITE_IS_STORE_BUILD=true) and native shells never show an upgrade
 * link or payment button. They only explain that the tool belongs to Pro.
 */
export function ProLockCard({ feature }: { feature: string }) {
  useAppLanguage();
  const hideUpgrade = isStoreBuild() || isNativeApp();
  return (
    <div className="rounded-2xl border border-border bg-muted/40 p-3.5 sm:p-4">
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <Lock size={16} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-foreground">
            {feature}
            <span className="ml-2 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
              Pro
            </span>
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {ui(
              "Iyi serivisi iri muri gahunda ya Pro. Igerageza ry'iminsi 7 ririmo ibya Pro byose.",
              "This tool is part of the Pro plan. The 7-day trial includes everything in Pro."
            )}
          </p>
          {hideUpgrade ? null : (
            <Link
              to="/subscribe?product=pro"
              className="mt-3 inline-flex min-h-11 items-center justify-center rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground"
            >
              {ui("Reba gahunda ya Pro", "View the Pro plan")}
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
