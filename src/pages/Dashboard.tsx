import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { labels, formatCurrency } from "@/lib/kinyarwanda";
import {
  buildDebtAlerts,
  notifyDebtAlerts,
  notifyIfInactiveForTenHours,
  recordAppActivity,
} from "@/lib/debtAlerts";
import { useAuth } from "@/contexts/AuthContext";
import { getDashboardStats, listActiveDebts, listRecentSales } from "@/db/api";
import {
  Bell,
  ChevronRight,
  ArrowUpRight,
  ArrowDownRight,
  Users,
  MessageCircle,
  Receipt,
  HandCoins,
  Plus,
  ScanLine,
  Wallet,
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
import { StatCard, StatGrid } from "@/components/ui/stat-card";
import { cn } from "@/lib/utils";
import { useAppLanguage } from "@/i18n/useAppLanguage";
import { ClosingShiftCard } from "@/components/pro/ClosingShiftCard";
import { BusinessGlanceButton, BusinessGlanceDialog, claimGlanceForToday } from "@/components/dashboard/BusinessGlance";
import { useProAccess } from "@/hooks/useProAccess";
import { useCashierMode } from "@/hooks/useCashierMode";
import { OwnerOnboardingCard } from "@/components/onboarding/OwnerOnboardingCard";
import { isCashierModeActive } from "@/lib/cashierMode";
import { listInventory } from "@/db/api";
import { listShopStaff } from "@/lib/staff";
import { ui } from "@/lib/uiLang";
import { PosDashboardPanel } from "@/components/pos/PosDashboardPanel";
import { SellWizard } from "@/components/sale/SellWizard";
import { BookUser, ShoppingBasket } from "lucide-react";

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

type RecentSale = {
  id: string;
  item_name: string;
  quantity: number;
  sale_price: number;
  payment_method: string | null;
  payment_status?: string | null;
  client_name: string | null;
  created_at: string;
};

type CollectRow = {
  id: string;
  name: string;
  amount: number;
  created_at: string;
};

const METHOD_LABEL: Record<string, [string, string]> = {
  cash: ["Cash", "Cash"],
  momo: ["MoMo", "MoMo"],
  mtn_momo: ["MoMo", "MoMo"],
  airtel: ["Airtel", "Airtel"],
  airtel_money: ["Airtel", "Airtel"],
  bank: ["Banki", "Bank"],
  split: ["Bivanze", "Split"],
};

function saleTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Africa/Kigali",
    });
  } catch {
    return "";
  }
}

function daysSince(iso: string): number {
  const ms = Date.now() - new Date(iso).getTime();
  return Math.max(0, Math.floor(ms / 86_400_000));
}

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
  // Selling happens in small step cards over this screen. /dashboard?sell=1 (or =credit) opens them.
  const [sellOpen, setSellOpen] = useState<null | "paid" | "credit">(null);
  const [sellParams, setSellParams] = useSearchParams();
  useEffect(() => {
    const want = sellParams.get("sell");
    if (!want) return;
    setSellOpen(want === "credit" ? "credit" : "paid");
    sellParams.delete("sell");
    setSellParams(sellParams, { replace: true });
  }, [sellParams, setSellParams]);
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
  const [recent, setRecent] = useState<RecentSale[]>([]);
  const [collect, setCollect] = useState<CollectRow[]>([]);
  const [setupFlags, setSetupFlags] = useState({
    checked: false,
    hasInventory: true,
    hasSales: true,
    hasStaff: true,
  });

  // "Your business at a glance": opens by itself once a day for the owner.
  const proAccess = useProAccess();
  const { isCashierMode } = useCashierMode();
  const [glanceOpen, setGlanceOpen] = useState(false);
  useEffect(() => {
    if (!setupFlags.checked || isCashierMode) return;
    if (!setupFlags.hasSales && !setupFlags.hasInventory) return;
    const timer = window.setTimeout(() => {
      if (claimGlanceForToday(cacheUserKey ? String(cacheUserKey) : null)) setGlanceOpen(true);
    }, 450);
    return () => window.clearTimeout(timer);
  }, [setupFlags.checked, setupFlags.hasSales, setupFlags.hasInventory, isCashierMode, cacheUserKey]);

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

      const [debts, sales, invList, staffRows] = await Promise.all([
        listActiveDebts(),
        listRecentSales(6).catch(() => [] as RecentSale[]),
        listInventory().catch(() => []),
        cacheUserKey ? listShopStaff(String(cacheUserKey), shopCode).catch(() => []) : Promise.resolve([]),
      ]);
      setRecent(sales as RecentSale[]);
      setCollect(
        debts
          .filter((d) => (d.remaining_balance || 0) > 0)
          .sort((a, b) => (b.remaining_balance || 0) - (a.remaining_balance || 0))
          .slice(0, 3)
          .map((d) => ({
            id: d.id,
            name: d.client_name || "—",
            amount: d.remaining_balance || 0,
            created_at: d.created_at,
          }))
      );
      setSetupFlags({
        checked: true,
        hasInventory: invList.length > 0,
        hasSales: (next.salesVolume || 0) > 0 || (next.moneyCollected || 0) > 0 || (next.totalUnpaid || 0) > 0,
        hasStaff: staffRows.length > 0,
      });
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
  }, [cacheUserKey, shopCode]);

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
    // Named so cleanup removes it; the anonymous listener used to pile up
    // on every re-render and refetch the stats once per stale copy.
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("paymentMade", refresh);
      window.removeEventListener("newDebtAdded", refresh);
      window.removeEventListener("sella:outbox-synced", refresh);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [isAuthenticated, fetchStats]);

  const periodMoney =
    period === "today" ? stats.todayCollected : stats.weekCollected;
  const periodSales =
    period === "today" ? stats.todaySalesVolume : stats.weekSalesVolume;
  const periodDebt = period === "today" ? stats.todayDebt : stats.weekDebt;
  const moneyParts = formatMoneyParts(periodMoney);

  useAppLanguage();
  const greeting = greetingForHour(hourInKigali());


  return (
    <div className="sella-page">
      <header className="sella-app-header">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-full bg-primary flex items-center justify-center text-primary-foreground text-sm font-semibold shrink-0">
            {String(displayName).charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0">
            <h1 className="text-[15px] font-semibold leading-tight tracking-normal text-foreground truncate">
              {greeting}, {displayName}
            </h1>
            <p className="sella-caption truncate">
              {shopName || BRAND.name}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            void hapticLight();
            navigate("/inbox");
          }}
          className="w-10 h-10 rounded-full border border-border bg-card flex items-center justify-center active:scale-95 transition-transform"
          aria-label={ui("Ubutumwa", "Inbox")}
        >
          <Bell size={18} className="text-foreground" />
        </button>
      </header>

      <main className="sella-page-body space-y-4 sella-dash !pb-20">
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
            className="w-full rounded-2xl border border-slate-200/80 dark:border-white/10 bg-card px-3.5 py-2.5 text-left text-xs transition-colors hover:bg-muted/50 flex items-center justify-between gap-3"
          >
            <div className="space-y-0.5 min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-foreground tracking-tight">
                  {hasProFeatures(subscription) ? ui("Umunyamuryango wa Pro", "Pro Member") : ui("Gahunda isanzwe", "Normal Plan")}
                </span>
                <span
                  className={cn(
                    "text-[11px] font-semibold px-2 py-0.5 rounded-full border",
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
            </div>
            <ChevronRight className="w-4 h-4 text-neutral-400 shrink-0" />
          </button>
        )}

        {!canWrite && mode === "cloud" && (
          <WriteGate actionLabel={ui("Gukora cyangwa guhindura", "Making or changing records")} />
        )}

        {setupFlags.checked && !isCashierModeActive() && (
          <OwnerOnboardingCard
            shopKey={String(cacheUserKey || shopCode || "default")}
            shopCode={shopCode}
            hasInventory={setupFlags.hasInventory}
            hasSales={setupFlags.hasSales}
            hasStaff={setupFlags.hasStaff}
          />
        )}

        {loading && !cached ? (
          <ListPageSkeleton rows={4} />
        ) : (
          <div className="sella-dash-v2">
            <div className="sella-dash-col">
              {/* Hero: the app's blue glass, money first */}
              <section
                className="glass-card-dark relative overflow-hidden p-4 sm:p-5 sella-card-enter"
                style={{ order: 1 }}
                aria-labelledby="dash-money-label"
              >
                <div className="relative z-10">
                  <div className="flex items-center justify-between gap-3">
                    <p id="dash-money-label" className="min-w-0 truncate text-xs font-medium text-white/80">
                      {period === "today" ? labels.moneyInToday : labels.moneyInWeek}
                    </p>
                    <div
                      className="inline-flex shrink-0 rounded-full border border-white/15 bg-white/10 p-0.5 backdrop-blur-md"
                      role="group"
                      aria-label={ui("Igihe", "Period")}
                    >
                      {(["today", "week"] as const).map((value) => (
                        <button
                          key={value}
                          type="button"
                          aria-pressed={period === value}
                          onClick={() => {
                            void hapticLight();
                            setPeriod(value);
                          }}
                          className={cn(
                            "!min-h-8 h-8 whitespace-nowrap rounded-full px-3 text-xs font-medium transition-colors",
                            period === value ? "bg-white text-brand-deep shadow-sm" : "text-white/75 hover:text-white"
                          )}
                        >
                          {value === "today" ? labels.today : labels.week}
                        </button>
                      ))}
                    </div>
                  </div>

                  <p className="mt-3 flex items-baseline gap-2 leading-none">
                    <span className="sella-dash-figure text-[1.875rem] font-semibold tracking-tight text-white tabular-nums min-[360px]:text-[2rem] sm:text-[2.5rem]">
                      {moneyParts.main}
                    </span>
                    <span className="text-sm font-semibold text-white/70">{moneyParts.suffix}</span>
                  </p>

                  {periodSales + periodDebt > 0 && (
                    <div className="mt-3 h-1 overflow-hidden rounded-full bg-white/15" aria-hidden>
                      <span
                        className="block h-full rounded-full bg-white/90"
                        style={{ width: `${Math.round((periodSales / (periodSales + periodDebt)) * 100)}%` }}
                      />
                    </div>
                  )}

                  <dl className="mt-4 grid grid-cols-2 divide-x divide-white/15 rounded-xl bg-white/10 py-2.5">
                    <div className="min-w-0 px-3">
                      <dt className="flex items-center gap-1 truncate text-[11px] text-white/70">
                        <ArrowUpRight size={13} strokeWidth={2.5} aria-hidden />
                        {labels.salesValue}
                      </dt>
                      <dd className="mt-0.5 truncate text-[15px] font-semibold text-white tabular-nums">{formatCurrency(periodSales)}</dd>
                    </div>
                    <div className="min-w-0 px-3">
                      <dt className="flex items-center gap-1 truncate text-[11px] text-white/70">
                        <ArrowDownRight size={13} strokeWidth={2.5} aria-hidden />
                        {period === "today" ? labels.creditToday : labels.creditWeek}
                      </dt>
                      <dd className="mt-0.5 truncate text-[15px] font-semibold text-white tabular-nums">{formatCurrency(periodDebt)}</dd>
                    </div>
                  </dl>
                </div>
              </section>

              {/* Primary action: Sell opens the step cards; Ideni starts them on credit. */}
              {canWrite && (
                <div className="sella-dash-cta grid grid-cols-[1fr_auto] gap-2" style={{ order: 1 }}>
                  <button
                    type="button"
                    onClick={() => {
                      void hapticLight();
                      setSellOpen("paid");
                    }}
                    className="flex h-[52px] items-center justify-center gap-2 rounded-2xl bg-blue-600 text-[15px] font-semibold text-white shadow-lg shadow-blue-600/25 transition active:scale-[0.98]"
                  >
                    <ShoppingBasket size={19} aria-hidden />
                    {ui("Gurisha", "Sell")}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void hapticLight();
                      setSellOpen("credit");
                    }}
                    className="flex h-[52px] items-center justify-center gap-1.5 rounded-2xl border border-amber-200 bg-amber-50 px-4 text-[13.5px] font-semibold text-amber-700 transition active:scale-[0.98] dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300"
                  >
                    <BookUser size={17} aria-hidden />
                    {ui("Ideni", "Ideni")}
                  </button>
                </div>
              )}

              <div style={{ order: 2 }}>
                <PosDashboardPanel canWrite={canWrite} isCashier={isCashierMode} />
              </div>

              {/* Recent sales: real rows from the sales book */}
              <section className="sella-stat !p-0" style={{ order: 5 }} aria-labelledby="dash-recent">
                <div className="flex items-center justify-between gap-2 border-b border-border px-3.5 py-1.5">
                  <h2 id="dash-recent" className="sella-card-title flex items-center gap-2">
                    <Receipt size={15} className="text-primary" aria-hidden />
                    {ui("Ibyagurishijwe vuba", "Recent sales")}
                  </h2>
                  <button
                    type="button"
                    onClick={() => navigate("/sales")}
                    className="sella-section-link"
                  >
                    {ui("Byose", "All")} <ChevronRight size={12} />
                  </button>
                </div>
                {recent.length === 0 ? (
                  <div className="px-4 py-6 text-center">
                    <p className="sella-card-title">{ui("Nta gurisha riraba", "No sales yet")}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {ui("Igurisha rya mbere rizagaragara hano.", "Your first sale will show up here.")}
                    </p>
                  </div>
                ) : (
                  <ul className="divide-y divide-border">
                    {recent.map((sale) => {
                      // Every checkout links a ledger row (debt_id), even fully paid ones, so only the status says "credit".
                      const onCredit = sale.payment_status === "unpaid" || sale.payment_status === "partial";
                      const method = sale.payment_method ? METHOD_LABEL[sale.payment_method] : undefined;
                      return (
                        <li key={sale.id} className="flex items-center gap-3 px-3.5 py-2.5">
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium text-foreground">
                              {sale.item_name}
                              <span className="text-muted-foreground"> ×{sale.quantity}</span>
                            </p>
                            <p className="truncate text-xs text-muted-foreground">
                              {saleTime(sale.created_at)}
                              {sale.client_name && sale.client_name !== "Walk-in" ? ` · ${sale.client_name}` : ""}
                            </p>
                          </div>
                          <div className="shrink-0 text-right">
                            <p className="text-sm font-semibold text-foreground tabular-nums">
                              {formatCurrency(sale.sale_price * sale.quantity)}
                            </p>
                            <p className={cn("text-[11px] font-medium", onCredit ? "text-rose-700 dark:text-rose-300" : "text-muted-foreground")}>
                              {onCredit ? ui("Ideni", "Credit") : method ? ui(method[0], method[1]) : "Cash"}
                            </p>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            </div>

            <div className="sella-dash-col">
              <div style={{ order: 2 }}>
                {!isCashierMode && (
                  <div className="mb-3">
                    <BusinessGlanceButton onClick={() => setGlanceOpen(true)} />
                  </div>
                )}
                <StatGrid label={ui("Incamake", "Summary")}>
                  <StatCard
                    icon={Wallet}
                    tone="red"
                    alert={stats.totalUnpaid > 0}
                    label={labels.totalUnpaid}
                    value={Math.round(stats.totalUnpaid).toLocaleString("en-US")}
                    unit="FRW"
                    title={formatCurrency(stats.totalUnpaid)}
                    onClick={() => navigate("/debts")}
                    aria-label={`${labels.totalUnpaid}: ${formatCurrency(stats.totalUnpaid)}`}
                  />
                  <StatCard
                    icon={Users}
                    label={labels.customers}
                    value={stats.totalCustomers.toLocaleString("en-US")}
                    onClick={() => navigate("/clients")}
                    aria-label={`${labels.customers}: ${stats.totalCustomers}`}
                  />
                </StatGrid>
              </div>

              {/* Collect next: biggest open Ideni first */}
              {collect.length > 0 && (
              <section className="sella-stat !p-0" style={{ order: 4 }} aria-labelledby="dash-collect">
                <div className="flex items-center justify-between gap-2 border-b border-border px-3.5 py-1.5">
                  <h2 id="dash-collect" className="sella-card-title flex items-center gap-2">
                    <HandCoins size={15} className="text-primary" aria-hidden />
                    {ui("Ideni ryo kwishyuza", "Collect next")}
                  </h2>
                  <button
                    type="button"
                    onClick={() => navigate("/debts")}
                    className="sella-section-link"
                  >
                    {ui("Amadeni", "Debts")} <ChevronRight size={12} />
                  </button>
                </div>
                {(
                  <ul className="divide-y divide-border">
                    {collect.map((row) => {
                      const days = daysSince(row.created_at);
                      return (
                        <li key={row.id}>
                          <button
                            type="button"
                            onClick={() => navigate("/debts")}
                            className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-muted/50"
                          >
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                              {row.name.charAt(0).toUpperCase()}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-medium text-foreground">{row.name}</span>
                              <span className="block text-xs text-muted-foreground">
                                {days === 0 ? ui("Uyu munsi", "Today") : ui(`Iminsi ${days}`, `${days} day${days === 1 ? "" : "s"} ago`)}
                              </span>
                            </span>
                            <span className="shrink-0 text-sm font-semibold text-rose-700 tabular-nums dark:text-rose-300">
                              {formatCurrency(row.amount)}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
              )}

              <div style={{ order: 6 }}>
                <ClosingShiftCard />
              </div>

              <button
                type="button"
                style={{ order: 7 }}
                onClick={() => {
                  void hapticLight();
                  navigate("/assistant");
                }}
                className="sella-press sella-group sella-row"
              >
                <span className="sella-row-icon">
                  <MessageCircle size={17} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="sella-card-title">{labels.assistantRow}</p>
                  <p className="sella-caption truncate">{labels.assistantHint}</p>
                </div>
                <ChevronRight size={16} className="shrink-0 text-muted-foreground" />
              </button>
            </div>
          </div>
        )}
      </main>
      <BusinessGlanceDialog open={glanceOpen} onOpenChange={setGlanceOpen} showProfit={proAccess} />
      <SellWizard
        open={sellOpen !== null}
        startAsCredit={sellOpen === "credit"}
        onClose={() => setSellOpen(null)}
      />
    </div>
  );
};

export default DashboardPage;
