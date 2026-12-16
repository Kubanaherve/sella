import { NavLink, Outlet, useLocation, useNavigationType } from "react-router-dom";
import { ConsentGate } from "@/components/ConsentGate";
import {
  Home,
  List,
  TrendingUp,
  Package,
  MoreHorizontal,
  ShieldCheck,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { hapticLight } from "@/lib/haptics";
import { useAuth } from "@/contexts/AuthContext";
import { OfflineBanner } from "@/components/OfflineBanner";
import { PageTransition } from "@/components/PageTransition";
import { labels } from "@/lib/kinyarwanda";
import { useAppLanguage } from "@/i18n/useAppLanguage";
import { useEffect } from "react";
import type React from "react";
import { startOutboxSyncListener } from "@/services/outboxSync";
import { useDesktopLayout } from "@/hooks/useDesktopLayout";
import { DesktopShell } from "@/components/desktop/DesktopShell";

export function AppShell() {
  const desktop = useDesktopLayout();
  if (desktop) return <DesktopShell />;
  return <MobileAppShell />;
}

function MobileAppShell() {
  useAppLanguage();
  const { isSuperAdmin } = useAuth();
  const tabs = [
    { to: "/dashboard", label: labels.home, icon: Home },
    { to: "/debts", label: labels.debtsTab, icon: List },
    { to: "/sales", label: labels.salesTab, icon: TrendingUp },
    { to: "/inventory", label: labels.stockTab, icon: Package },
    ...(isSuperAdmin ? [{ to: "/admin", label: "Admin", icon: ShieldCheck }] : []),
    { to: "/more", label: labels.moreTab, icon: MoreHorizontal },
  ];
  const location = useLocation();
  const navigationType = useNavigationType();
  // Which tab owns this screen (deeper screens like /clients keep "More" lit only via NavLink rules).
  const activeIndex = tabs.findIndex(
    (t) => location.pathname === t.to || location.pathname.startsWith(`${t.to}/`)
  );

  useEffect(() => {
    startOutboxSyncListener();
  }, []);

  // A new screen opens at its top; Back (POP) keeps the browser's own position.
  useEffect(() => {
    if (navigationType === "POP") return;
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }, [location.pathname, navigationType]);

  const immersive =
    location.pathname.startsWith("/add-debt") ||
    location.pathname.startsWith("/new-sale") ||
    location.pathname.startsWith("/sale-form") ||
    location.pathname === "/pos" ||
    location.pathname.startsWith("/pos/") ||
    location.pathname === "/inventory/receive" ||
    location.pathname.startsWith("/subscribe");

  // No floating button: it covered the amount column in the dashboard lists.
  // Each screen keeps its own primary action; the dashboard has "New sale" under the hero.
  return (
    <div className="sella-app-shell">
      <OfflineBanner />
      <ConsentGate />
      <div
        className={cn(
          "sella-app-content",
          immersive && "sella-app-content-immersive"
        )}
      >
        <PageTransition>
          <Outlet />
        </PageTransition>
      </div>

      {!immersive && <div className="sella-tabbar-scrim" aria-hidden="true" />}
      {!immersive && (
        <nav
          className="sella-tabbar"
          aria-label="Main"
          style={
            {
              gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))`,
              "--tab-count": tabs.length,
              "--tab-index": Math.max(0, activeIndex),
            } as React.CSSProperties
          }
        >
          {activeIndex >= 0 && <span className="sella-tab-indicator" aria-hidden="true" />}
          {tabs.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              onClick={() => void hapticLight()}
              className={({ isActive }) =>
                cn("sella-tab", isActive && "sella-tab-active")
              }
            >
              <Icon size={20} strokeWidth={1.9} aria-hidden />
              <span className="truncate max-w-full leading-tight">{label}</span>
            </NavLink>
          ))}
        </nav>
      )}
    </div>
  );
}
