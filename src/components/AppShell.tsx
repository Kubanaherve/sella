import { NavLink, Outlet, useLocation, useNavigate, useNavigationType } from "react-router-dom";
import {
  Home,
  List,
  TrendingUp,
  Package,
  MoreHorizontal,
  Plus,
  ShieldCheck,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { hapticLight } from "@/lib/haptics";
import { useAuth } from "@/contexts/AuthContext";
import { OfflineBanner } from "@/components/OfflineBanner";
import { PageTransition } from "@/components/PageTransition";
import { labels } from "@/lib/kinyarwanda";
import { useAppLanguage } from "@/i18n/useAppLanguage";
import { useEffect, useState } from "react";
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
  const { canWrite, isSuperAdmin } = useAuth();
  const tabs = [
    { to: "/dashboard", label: labels.home, icon: Home },
    { to: "/debts", label: labels.debtsTab, icon: List },
    { to: "/sales", label: labels.salesTab, icon: TrendingUp },
    { to: "/inventory", label: labels.stockTab, icon: Package },
    ...(isSuperAdmin ? [{ to: "/admin", label: "Admin", icon: ShieldCheck }] : []),
    { to: "/more", label: labels.moreTab, icon: MoreHorizontal },
  ];
  const location = useLocation();
  const navigate = useNavigate();
  const navigationType = useNavigationType();
  const [fabOpen, setFabOpen] = useState(false);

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
    location.pathname.startsWith("/subscribe");

  // Quick-add is a shortcut for the home screen only; settings, forms and
  // lists keep their own primary actions so nothing floats over the content.
  const showFabOn = location.pathname === "/dashboard";
  const hideFab = immersive || !showFabOn;

  return (
    <div className="sella-app-shell">
      <OfflineBanner />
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

      {!hideFab && canWrite && (
        <div className="sella-fab-wrap">
          {fabOpen && (
            <div className="sella-fab-menu">
              <button
                type="button"
                className="sella-fab-menu-item"
                onClick={() => {
                  setFabOpen(false);
                  void hapticLight();
                  navigate("/new-sale");
                }}
              >
                {labels.newSale}
              </button>
              <button
                type="button"
                className="sella-fab-menu-item"
                onClick={() => {
                  setFabOpen(false);
                  void hapticLight();
                  navigate("/sales");
                }}
              >
                {labels.viewSales}
              </button>
            </div>
          )}
          <button
            type="button"
            aria-label={labels.quickActions}
            className={cn("sella-fab", fabOpen && "rotate-45")}
            onClick={() => {
              void hapticLight();
              setFabOpen((v) => !v);
            }}
          >
            <Plus size={28} strokeWidth={2.5} />
          </button>
        </div>
      )}

      {!immersive && (
        <nav
          className="sella-tabbar"
          aria-label="Main"
          style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}
        >
          {tabs.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              onClick={() => void hapticLight()}
              className={({ isActive }) =>
                cn("sella-tab", isActive && "sella-tab-active")
              }
            >
              <Icon size={21} strokeWidth={2.2} aria-hidden />
              <span className="truncate max-w-full leading-tight">{label}</span>
            </NavLink>
          ))}
        </nav>
      )}
    </div>
  );
}
