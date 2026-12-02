import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { labels, formatCurrency, formatDateRw } from "@/lib/kinyarwanda";
import {
  buildDebtAlerts,
  notifyDebtAlerts,
  notifyIfInactiveForTenHours,
  recordAppActivity,
} from "@/lib/debtAlerts";
import { useAuth } from "@/contexts/AuthContext";
import { getDashboardStats, listActiveDebts } from "@/db/api";
import {
  Plus,
  List,
  TrendingUp,
  Package,
  Bell,
  ChevronRight,
  ArrowUpRight,
  ArrowDownRight,
  Users,
  MessageCircle,
} from "lucide-react";
import { toast } from "sonner";
import { BRAND } from "@/lib/brand";
import { accessLabel, hasProFeatures } from "@/lib/entitlements";
import { isNativeApp } from "@/lib/platform";
import { useAccountStatus } from "@/contexts/AccountStatusContext";
import { WriteGate } from "@/components/WriteGate";
import { hapticLight } from "@/lib/haptics";
import { hourInKigali } from "@/lib/dates";
import { personName } from "@/lib/rememberedAccounts";
import { ListPageSkeleton } from "@/components/ListPageSkeleton";
import { cn } from "@/lib/utils";
import { useAppLanguage } from "@/i18n/useAppLanguage";
import { ClosingShiftCard } from "@/components/pro/ClosingShiftCard";
import { ui } from "@/lib/uiLang";

interface DashboardStats {
  totalUnpaid: number;
  totalCustomers: number;
  totalSales: number;
  moneyCollected: number;
  salesVolume: number;
  todaySales: number;
  todayCollected: number;
  todaySalesVolume: number;
  todayDebt: number;
  weekCollected: number;
  weekSalesVolume: number;
  weekDebt: number;
  targetMoney: number;
}

type Period = "today" | "week";

function statsCacheKey(userKey: string | null | undefined): string {
  return userKey ? `dashboard_stats_cache:${userKey}` : "dashboard_stats_cache";
}

const loadCachedStats = (userKey?: string | null): DashboardStats | null => {
  const cached = localStorage.getItem(statsCacheKey(userKey));
  if (!cached) return null;
  try {
    return JSON.parse(cached) as DashboardStats;
  } catch {
    return null;
  }
};

function greetingForHour(hour: number): string {
  if (hour < 12) return labels.goodMorning;
  if (hour < 17) return labels.goodAfternoon;
  return labels.goodEvening;
}

function formatMoneyParts(amount: number): { main: string; suffix: string } {
  const main = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(Math.round(amount || 0));
  return { main, suffix: "FRW" };
}

const DashboardPage = () => {
  const navigate = useNavigate();
  const { openAccountStatusModal } = useAccountStatus();
  const location = useLocation();
  const {
    profile,
    isAuthenticated,
    isLoading: authLoading,
    subscription,
    canWrite,
    mode,
  } = useAuth();

  const shopName =
    profile && "business_name" in profile && profile.business_name
      ? String(profile.business_name)
      : null;
  const displayName =
    personName(
      profile && "owner_name" in profile ? profile.owner_name : null,
      profile && "display_name" in profile ? profile.display_name : null,
      shopName
    ) || "User";
  const shopCode =
    profile && "shop_code" in profile && profile.shop_code
      ? String(profile.shop_code)
      : null;

  const cacheUserKey =
    (profile && "user_id" in profile && profile.user_id) ||
    (profile && "id" in profile && profile.id) ||
    null;
  const cached = loadCachedStats(cacheUserKey);
  const [stats, setStats] = useState<DashboardStats>(
    cached || {
      totalUnpaid: 0,
      totalCustomers: 0,
      totalSales: 0,
      moneyCollected: 0,
      salesVolume: 0,
      todaySales: 0,
      todayCollected: 0,
      todaySalesVolume: 0,
      todayDebt: 0,
      weekCollected: 0,
      weekSalesVolume: 0,
      weekDebt: 0,
      targetMoney: 0,
    }
  );
  const [loading, setLoading] = useState(!cached);
  const [period, setPeriod] = useState<Period>("today");

  const fetchStats = useCallback(async () => {
    try {
      const newStats = await getDashboardStats();
      const next: DashboardStats = {
        totalUnpaid: newStats.totalUnpaid,
        totalCustomers: newStats.totalCustomers,
        totalSales: newStats.totalSales,
        moneyCollected: newStats.moneyCollected ?? newStats.totalSales,
        salesVolume: newStats.salesVolume ?? 0,
        todaySales: newStats.todaySales,
        todayCollected: newStats.todayCollected ?? newStats.todaySales,
        todaySalesVolume: newStats.todaySalesVolume ?? 0,
        todayDebt: newStats.todayDebt,
        weekCollected: newStats.weekCollected ?? newStats.todayCollected ?? 0,
        weekSalesVolume: newStats.weekSalesVolume ?? newStats.todaySalesVolume ?? 0,
        weekDebt: newStats.weekDebt ?? newStats.todayDebt ?? 0,
        targetMoney: newStats.targetMoney,
      };
      setStats(next);
      localStorage.setItem(statsCacheKey(cacheUserKey), JSON.stringify(next));

      const debts = await listActiveDebts();
      await notifyDebtAlerts(
        buildDebtAlerts(
          debts.map((d) => ({
            id: d.id,
            name: d.client_name,
            phone: d.client_phone,
            amount: d.remaining_balance,
            created_at: d.created_at,
            due_date: d.due_date,
            is_paid: false,
          }))
        )
      );
    } catch (error) {
      console.error("Fetch stats error:", error);
      toast.error(labels.couldNotLoadStats);
    } finally {
      setLoading(false);
    }
  }, [cacheUserKey]);

  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      navigate("/");
      return;
    }
    if (isAuthenticated) fetchStats();
  }, [isAuthenticated, authLoading, navigate, fetchStats, location.pathname]);

  useEffect(() => {
    if (!isAuthenticated) return;
    notifyIfInactiveForTenHours();
    recordAppActivity();
    const refresh = () => {
      recordAppActivity();
      fetchStats();
    };
    window.addEventListener("paymentMade", refresh);
    window.addEventListener("newDebtAdded", refresh);
    window.addEventListener("sella:outbox-synced", refresh);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") refresh();
    });
    return () => {
      window.removeEventListener("paymentMade", refresh);
      window.removeEventListener("newDebtAdded", refresh);
      window.removeEventListener("sella:outbox-synced", refresh);
    };
  }, [isAuthenticated, fetchStats]);

  const periodMoney =
    period === "today" ? stats.todayCollected : stats.weekCollected;
  const periodSales =
    period === "today" ? stats.todaySalesVolume : stats.weekSalesVolume;
  const periodDebt = period === "today" ? stats.todayDebt : stats.weekDebt;
  const moneyParts = formatMoneyParts(periodMoney);

  const language = useAppLanguage();
  const dateLabel = useMemo(() => {
    const now = new Date();
    if (period === "week") {
      const start = new Date(now);
      start.setDate(start.getDate() - 6);
      const fmt = (date: Date) =>
        language === "rw"
          ? formatDateRw(date)
          : date.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
      return `${fmt(start)} – ${fmt(now)}`;
    }
    if (language === "rw") return formatDateRw(now, { weekday: true });
    const options =
      { weekday: "short" as const, day: "numeric" as const, month: "short" as const };
    return now.toLocaleDateString("en-GB", options);
  }, [period, language]);

  const greeting = greetingForHour(hourInKigali());

  const shortcuts = [
    {
      icon: Plus,
      label: labels.newSale,
      path: "/new-sale",
      tone: "bg-card border border-slate-200/80 dark:border-white/10 text-foreground",
      iconTone: "bg-primary/10 text-primary",
    },
    {
      icon: List,
      label: labels.debtList,
      path: "/debts",
      tone: "bg-card border border-slate-200/80 dark:border-white/10 text-foreground",
      iconTone: "bg-primary/10 text-primary",
    },
    {
      icon: TrendingUp,
      label: labels.salesTab,
      path: "/sales",
      tone: "bg-card border border-slate-200/80 dark:border-white/10 text-foreground",
      iconTone: "bg-primary/10 text-primary",
    },
    {
      icon: Package,
      label: labels.inventoryTitle,
      path: "/inventory",
      tone: "bg-card border border-slate-200/80 dark:border-white/10 text-foreground",
      iconTone: "bg-primary/10 text-primary",
    },
  ];

  return (
    <div className="sella-page">
      <header className="sella-app-header">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-full bg-primary flex items-center justify-center text-primary-foreground text-sm font-bold shrink-0">
            {String(displayName).charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-foreground truncate">
              {greeting}, {displayName}
            </p>
            <p className="text-xs text-muted-foreground truncate">
              {shopName || BRAND.name}
              {shopCode ? ` · ${shopCode}` : ""}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            void hapticLight();
            navigate("/inbox");
          }}
          className="w-11 h-11 rounded-xl bg-primary/10 flex items-center justify-center"
          aria-label={ui("Ubutumwa", "Inbox")}
        >
          <Bell size={18} className="text-primary" />
        </button>
      </header>

      <main className="sella-page-body space-y-4 sella-dash">
        {mode === "cloud" && (
          <button
            type="button"
            onClick={() => {
              if (isNativeApp()) {
                openAccountStatusModal("POS & Sales");
                return;
              }
              navigate("/billing");
            }}
            className="w-full rounded-2xl border border-slate-200/80 dark:border-white/10 bg-card p-3.5 text-left text-xs transition-colors hover:bg-muted/50 flex items-center justify-between gap-3"
          >
            <div className="space-y-0.5 min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-foreground tracking-tight">
                  {hasProFeatures(subscription) ? ui("Umunyamuryango wa Pro", "Pro Member") : ui("Gahunda isanzwe", "Normal Plan")}
                </span>
                <span
                  className={cn(
                    "text-xs font-semibold px-2 py-0.5 rounded-full border",
                    hasProFeatures(subscription)
                      ? "bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 border-emerald-500/20"
                      : canWrite
                      ? "bg-amber-500/10 text-amber-900 dark:text-amber-300 border-amber-500/20"
                      : "bg-red-500/10 text-red-900 dark:text-red-300 border-red-500/20"
                  )}
                >
                  {hasProFeatures(subscription) ? ui("Pro irakora", "Pro Active") : accessLabel(subscription)}
                </span>
              </div>
              <p className="text-neutral-500 dark:text-neutral-400">
                {hasProFeatures(subscription)
                  ? isNativeApp()
                    ? ui("Ibya Pro byose bifunguye · Kanda urebe konti", "All Pro tools unlocked · Tap to view your account")
                    : ui("Ibya Pro byose bifunguye · Kanda ucunge Billing", "All Pro tools unlocked · Tap to manage Billing")
                  : isNativeApp()
                  ? ui("Kanda urebe uko konti ihagaze", "Tap to view account status")
                  : ui("Zamura kuri Pro ukoresheje MTN Mobile Money", "Upgrade to Pro with MTN Mobile Money")}
              </p>
            </div>
            <ChevronRight className="w-4 h-4 text-neutral-400 shrink-0" />
          </button>
        )}

        {!canWrite && mode === "cloud" && (
          <WriteGate actionLabel={ui("Gukora cyangwa guhindura", "Making or changing records")} />
        )}

        {loading && !cached ? (
          <ListPageSkeleton rows={4} />
        ) : (
          <div className="sella-dash-grid">
            {/* Hero money card — bold centered take */}
            <section className="glass-card relative rounded-3xl px-4 pt-4 pb-5 sella-card-enter sella-dash-hero">
              <div className="relative z-10 mb-5 flex items-center justify-between gap-2 max-[379px]:justify-center">
                <div className="hidden items-center gap-1.5 rounded-full bg-primary/10 border border-white/60 px-2.5 py-1 min-w-0 max-w-[55%] backdrop-blur-sm min-[380px]:inline-flex">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary shrink-0" />
                  <span className="text-xs font-semibold text-primary truncate">
                    {shopName || BRAND.name}
                  </span>
                </div>

                <div
                  className="inline-flex shrink-0 rounded-full bg-slate-100 dark:bg-white/10 p-0.5 border border-slate-200/70 dark:border-white/10"
                  role="group"
                  aria-label={ui("Igihe", "Period")}
                >
                  <button
                    type="button"
                    onClick={() => {
                      void hapticLight();
                      setPeriod("today");
                    }}
                    className={cn(
                      "min-h-10 whitespace-nowrap px-2.5 py-1.5 rounded-full text-xs font-semibold transition-all sm:px-3",
                      period === "today"
                        ? "bg-white text-foreground shadow-sm dark:bg-white/20 dark:text-white dark:shadow-[0_2px_8px_rgba(0,0,0,0.3)]"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {labels.today}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void hapticLight();
                      setPeriod("week");
                    }}
                    className={cn(
                      "min-h-10 whitespace-nowrap px-2.5 py-1.5 rounded-full text-xs font-semibold transition-all sm:px-3",
                      period === "week"
                        ? "bg-white text-foreground shadow-sm dark:bg-white/20 dark:text-white dark:shadow-[0_2px_8px_rgba(0,0,0,0.3)]"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {labels.week}
                  </button>
                </div>
              </div>

              <div className="text-center px-1">
                <p className="text-sm text-muted-foreground font-medium">
                  {period === "today" ? labels.moneyInToday : labels.moneyInWeek}
                </p>
                <p className="mt-1.5 text-xs text-muted-foreground/80">
                  {dateLabel}
                </p>
                <p className="mt-3 leading-none tracking-tight">
                  <span className="sella-dash-figure text-[2.65rem] sm:text-[2.85rem] font-bold text-foreground tabular-nums">
                    {moneyParts.main}
                  </span>
                  <span className="ml-1.5 text-base font-bold text-muted-foreground align-top">
                    {moneyParts.suffix}
                  </span>
                </p>
                <div className="mt-3 inline-flex items-center rounded-full bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200/50 dark:border-emerald-500/25 px-3 py-1 backdrop-blur-sm">
                  <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                    {labels.salesValue}: {formatCurrency(periodSales)}
                  </span>
                </div>
              </div>

              {periodSales + periodDebt > 0 && (
                <div className="sella-meter mt-5" aria-hidden>
                  <span
                    style={{
                      width: `${Math.round(
                        (periodSales / (periodSales + periodDebt)) * 100
                      )}%`,
                    }}
                  />
                </div>
              )}

              <div className="mt-6 grid grid-cols-2 gap-3 border-t border-border pt-4">
                <div className="text-center px-1">
                  <div className="inline-flex items-center justify-center gap-1 text-emerald-600 dark:text-emerald-400 mb-1">
                    <ArrowUpRight size={14} strokeWidth={2.5} />
                    <span className="text-sm font-bold tabular-nums text-foreground">
                      {formatCurrency(periodSales)}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">{labels.salesValue}</p>
                </div>
                <div className="text-center px-1 border-l border-border">
                  <div className="inline-flex items-center justify-center gap-1 text-rose-600 dark:text-rose-400 mb-1">
                    <ArrowDownRight size={14} strokeWidth={2.5} />
                    <span className="text-sm font-bold tabular-nums text-foreground">
                      {formatCurrency(periodDebt)}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {period === "today" ? labels.creditToday : labels.creditWeek}
                  </p>
                </div>
              </div>
            </section>

            <div className="sella-dash-side space-y-4">
            <div className="grid grid-cols-2 gap-3 sella-stagger">
              <div className="sella-stat sella-card-enter">
                <p className="text-xs text-muted-foreground mb-1">
                  {labels.totalUnpaid}
                </p>
                <p className="whitespace-nowrap text-lg font-bold tabular-nums text-rose-600 dark:text-rose-400 min-[360px]:text-xl sm:text-2xl">
                  {formatCurrency(stats.totalUnpaid)}
                </p>
              </div>
              <div className="sella-stat sella-card-enter">
                <div className="flex items-center gap-1.5 mb-1">
                  <Users size={12} className="text-primary" />
                  <p className="text-xs text-muted-foreground">{labels.customers}</p>
                </div>
                <p className="text-xl sm:text-2xl font-bold text-primary tabular-nums">
                  {stats.totalCustomers}
                </p>
              </div>
            </div>

            <ClosingShiftCard />

            <button
              type="button"
              onClick={() => {
                void hapticLight();
                navigate("/assistant");
              }}
              className="w-full rounded-2xl border border-slate-200/80 dark:border-white/10 bg-card px-3.5 sm:px-4 py-3.5 flex items-center gap-3 text-left sella-press"
            >
              <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                <MessageCircle size={18} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-foreground">{labels.assistantRow}</p>
                <p className="line-clamp-2 text-xs leading-snug text-muted-foreground">
                  {labels.assistantHint}
                </p>
              </div>
              <ChevronRight size={16} className="text-primary shrink-0" />
            </button>

            <div>
              <div className="flex items-center justify-between mb-2.5 px-0.5">
                <p className="text-sm font-semibold text-foreground">{labels.quickActions}</p>
                <button
                  type="button"
                  className="text-xs text-primary font-medium inline-flex items-center gap-0.5"
                  onClick={() => navigate("/more")}
                >
                  {labels.more} <ChevronRight size={12} />
                </button>
              </div>
              <div className="grid grid-cols-4 gap-2 sella-shortcut-grid">
                {shortcuts.map((item) => (
                  <button
                    key={item.path}
                    type="button"
                    onClick={() => {
                      void hapticLight();
                      navigate(item.path);
                    }}
                    className={cn(
                      "flex flex-col items-center gap-2 rounded-2xl p-3 active:scale-[0.97] transition-transform",
                      item.tone
                    )}
                  >
                    <div
                      className={cn(
                        "w-11 h-11 rounded-2xl flex items-center justify-center",
                        item.iconTone
                      )}
                    >
                      <item.icon size={20} strokeWidth={2.25} />
                    </div>
                    <span className="text-xs font-semibold text-center leading-tight">
                      {item.label}
                    </span>
                  </button>
                ))}
              </div>
            </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

export default DashboardPage;
