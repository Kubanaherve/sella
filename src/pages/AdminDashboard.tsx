import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Activity,
  ArrowLeft,
  Bell,
  Boxes,
  CheckCircle2,
  Smartphone,
  Sparkles,
  TriangleAlert,
  UserPlus,
  CreditCard,
  Crown,
  Loader2,
  Lock,
  Receipt,
  RefreshCw,
  Search,
  ShieldCheck,
  Store,
  Timer,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/contexts/AuthContext";
import { getSupabase } from "@/integrations/supabase/client";
import { COMPANY } from "@/lib/company";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

/* ── Data ── */

type PayStats = {
  totalCollected: number;
  successful: number;
  pending: number;
  failed: number;
  mtn: number;
  airtel: number;
  card: number;
  expiring7d: number;
  notifs: number;
  notifsUnread: number;
};

const emptyPay: PayStats = {
  totalCollected: 0,
  successful: 0,
  pending: 0,
  failed: 0,
  mtn: 0,
  airtel: 0,
  card: 0,
  expiring7d: 0,
  notifs: 0,
  notifsUnread: 0,
};

/** One row of public.admin_business_overview(). */
export type BusinessRow = {
  user_id: string;
  business_name: string | null;
  owner_name: string | null;
  phone_normalized: string | null;
  email: string | null;
  shop_code: string | null;
  business_category: string | null;
  created_at: string;
  is_superadmin: boolean;
  sub_status: string | null;
  plan_tier: string | null;
  product_plan: string | null;
  payment_provider: string | null;
  trial_ends_at: string | null;
  current_period_end: string | null;
  total_sales: number;
  sales_last_24h: number;
  sales_last_7d: number;
  sales_last_30d: number;
  last_activity_at: string | null;
  products_count: number;
  debts_count: number;
  staff_count: number;
};

type SecurityCheck = { id: string; label: string; ok: boolean; detail?: string | null };
type SecurityReport = {
  generated_at: string;
  checks: SecurityCheck[];
  superadmins: { business_name: string | null; phone: string | null; created_at: string }[];
  locked_now: { bucket: string; attempts: number; locked_until: string }[];
  failed_pin_24h: number;
  phones_with_failures_24h: number;
  email_codes_24h: number;
  devices: { platform: string; count: number; last_seen: string | null }[];
};

type RecentPayment = { user_id: string; amount: number; payment_method: string | null; created_at: string };

type ViewId = "shops" | "growth" | "security";

type FilterId = "all" | "today" | "week" | "paid" | "trial" | "risk";

const DAY = 86_400_000;

function daysLeft(row: BusinessRow, now: number): number | null {
  const end = row.current_period_end || row.trial_ends_at;
  if (!end) return null;
  return Math.ceil((new Date(end).getTime() - now) / DAY);
}

function isTrial(row: BusinessRow) {
  return row.sub_status === "trialing" || row.plan_tier === "trial";
}

function isPaidActive(row: BusinessRow, now: number) {
  const left = daysLeft(row, now);
  return row.sub_status === "active" && !isTrial(row) && (left === null || left > 0);
}

function isAtRisk(row: BusinessRow, now: number) {
  const left = daysLeft(row, now);
  if (row.sub_status === "expired" || row.sub_status === "past_due") return true;
  return left !== null && left <= 3;
}

function activeWithin(row: BusinessRow, ms: number, now: number) {
  if (!row.last_activity_at) return false;
  return now - new Date(row.last_activity_at).getTime() <= ms;
}

export function matchesFilter(row: BusinessRow, f: FilterId, now: number): boolean {
  switch (f) {
    case "today":
      return row.sales_last_24h > 0 || activeWithin(row, DAY, now);
    case "week":
      return activeWithin(row, 7 * DAY, now);
    case "paid":
      return isPaidActive(row, now);
    case "trial":
      return isTrial(row) && (daysLeft(row, now) ?? 1) > 0;
    case "risk":
      return isAtRisk(row, now);
    default:
      return true;
  }
}

export function matchesSearch(row: BusinessRow, q: string): boolean {
  const needle = q.trim().toLowerCase();
  if (!needle) return true;
  const digits = needle.replace(/\D/g, "");
  const hay = [row.business_name, row.owner_name, row.email, row.shop_code]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  if (hay.includes(needle)) return true;
  // Phone: match 078… as well as +25078…
  if (digits.length >= 3) {
    const phone = (row.phone_normalized || "").replace(/\D/g, "");
    return phone.includes(digits.replace(/^0/, ""));
  }
  return false;
}

function relativeTime(iso: string | null, now: number): string {
  if (!iso) return "never";
  const diff = Math.max(0, now - new Date(iso).getTime());
  const m = Math.round(diff / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  if (d < 30) return `${d}d ago`;
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function rwf(n: number) {
  return `RWF ${Math.round(n).toLocaleString("en-US")}`;
}

/* ── Small pieces ── */

function Kpi({ icon, label, value, hint }: { icon: React.ReactNode; label: string; value: string | number; hint?: string }) {
  return (
    <div className="glass-card min-w-0 p-3.5">
      <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
        {icon}
        <span className="truncate">{label}</span>
      </div>
      <p className="mt-1 truncate text-xl font-bold tabular-nums text-foreground sm:text-[1.35rem]">{value}</p>
      {hint ? <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

function PlanBadge({ row, now }: { row: BusinessRow; now: number }) {
  const left = daysLeft(row, now);
  let label: string;
  let tone: string;
  if (row.plan_tier === "lifetime" || (left !== null && left > 3650)) {
    label = `Lifetime ${row.product_plan === "normal" ? "Normal" : "Pro"}`;
    tone = "bg-violet-500/12 text-violet-700 dark:text-violet-300";
  } else if (isAtRisk(row, now) && (left === null || left <= 0 || row.sub_status === "expired")) {
    label = "Expired";
    tone = "bg-red-500/12 text-red-700 dark:text-red-300";
  } else if (isTrial(row)) {
    label = `Trial · ${Math.max(0, left ?? 0)}d left`;
    tone = "bg-amber-500/12 text-amber-700 dark:text-amber-300";
  } else {
    label = `${row.product_plan === "normal" ? "Normal" : "Pro"} · ${Math.max(0, left ?? 0)}d left`;
    tone = left !== null && left <= 3 ? "bg-amber-500/12 text-amber-700 dark:text-amber-300" : "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300";
  }
  return <span className={cn("inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-semibold", tone)}>{label}</span>;
}

type ActionId = "extend" | "pro" | "unlock";

/* ── Page ── */

const FILTERS: { id: FilterId; label: string }[] = [
  { id: "all", label: "All" },
  { id: "today", label: "Active today" },
  { id: "week", label: "Active 7d" },
  { id: "paid", label: "Paid" },
  { id: "trial", label: "Trial" },
  { id: "risk", label: "Expired / at risk" },
];

const AdminDashboardPage = () => {
  const navigate = useNavigate();
  const { isSuperAdmin, isLoading } = useAuth();
  const [pay, setPay] = useState<PayStats>(emptyPay);
  const [rows, setRows] = useState<BusinessRow[]>([]);
  const [overviewError, setOverviewError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<FilterId>("all");
  const [unlockPhone, setUnlockPhone] = useState("");
  const [unlocking, setUnlocking] = useState(false);
  // Two-step actions: first tap arms, second tap within 3s confirms.
  const [armed, setArmed] = useState<{ id: string; action: ActionId } | null>(null);
  const [running, setRunning] = useState<{ id: string; action: ActionId } | null>(null);
  const armTimer = useRef<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [view, setView] = useState<ViewId>("shops");
  const [security, setSecurity] = useState<SecurityReport | null>(null);
  const [securityError, setSecurityError] = useState<string | null>(null);
  const [recentPaid, setRecentPaid] = useState<RecentPayment[]>([]);

  const clearRateLimit = useCallback(async (phone: string) => {
    const sb = getSupabase();
    const { data, error } = await sb.functions.invoke("admin-clear-rate-limit", { body: { phone } });
    if (error) throw error;
    if (data?.error) throw new Error(data.error);
    return (data?.message as string | undefined) || "Rate limits cleared";
  }, []);

  const handleClearRateLimit = async () => {
    const raw = unlockPhone.trim();
    if (!raw) {
      toast.error("Enter phone number");
      return;
    }
    setUnlocking(true);
    try {
      toast.success(await clearRateLimit(raw));
      setUnlockPhone("");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to clear rate limits");
    } finally {
      setUnlocking(false);
    }
  };

  const loadOverview = useCallback(async () => {
    const sb = getSupabase();
    const { data, error } = await sb.rpc("admin_business_overview");
    if (error) {
      setOverviewError(
        /admin_business_overview|function|schema cache/i.test(error.message)
          ? "Apply migration 20261205100000_admin_command_center.sql to see every shop."
          : error.message
      );
      return;
    }
    setOverviewError(null);
    setRows(
      ((data as BusinessRow[] | null) ?? []).map((r) => ({
        ...r,
        total_sales: Number(r.total_sales) || 0,
        sales_last_24h: Number(r.sales_last_24h) || 0,
        sales_last_7d: Number(r.sales_last_7d) || 0,
        sales_last_30d: Number(r.sales_last_30d) || 0,
        products_count: Number(r.products_count) || 0,
        debts_count: Number(r.debts_count) || 0,
        staff_count: Number(r.staff_count) || 0,
      }))
    );
  }, []);

  const loadPayments = useCallback(async () => {
    const sb = getSupabase();
    const { data: pays, error } = await sb
      .from("subscription_payments")
      .select("user_id, amount, status, payment_method, created_at")
      .order("created_at", { ascending: false })
      .limit(5000);
    if (error) throw error;

    const s: PayStats = { ...emptyPay };
    const monthAgo = Date.now() - 30 * DAY;
    setRecentPaid(
      (pays || [])
        .filter((p) => p.status === "completed" && new Date(p.created_at).getTime() >= monthAgo)
        .slice(0, 50)
        .map((p) => ({
          user_id: p.user_id,
          amount: Number(p.amount) || 0,
          payment_method: p.payment_method,
          created_at: p.created_at,
        }))
    );
    for (const p of pays || []) {
      const method = String(p.payment_method || "");
      if (p.status === "completed") {
        s.successful += 1;
        s.totalCollected += Number(p.amount) || 0;
      } else if (p.status === "pending" || p.status === "expired_pending") {
        s.pending += 1;
      } else {
        s.failed += 1;
      }
      if (method.includes("momo") || method.includes("mtn")) s.mtn += 1;
      if (method.includes("airtel")) s.airtel += 1;
      if (method.includes("card")) s.card += 1;
    }

    const t = Date.now();
    const { data: subs } = await sb.from("user_subscriptions").select("status, current_period_end").limit(5000);
    for (const sub of subs || []) {
      const end = sub.current_period_end ? new Date(sub.current_period_end).getTime() : 0;
      if (sub.status === "active" && end > t && end <= t + 7 * DAY) s.expiring7d += 1;
    }

    const { count: nCount } = await sb.from("billing_notifications").select("id", { count: "exact", head: true });
    const { count: nUnread } = await sb
      .from("billing_notifications")
      .select("id", { count: "exact", head: true })
      .is("read_at", null);
    s.notifs = nCount || 0;
    s.notifsUnread = nUnread || 0;
    setPay(s);
  }, []);

  const loadSecurity = useCallback(async () => {
    const { data, error } = await getSupabase().rpc("admin_security_report");
    if (error) {
      setSecurityError(
        /admin_security_report|function|schema cache/i.test(error.message)
          ? "Apply migration 20261205110000_admin_security_report.sql to see the security report."
          : error.message
      );
      return;
    }
    setSecurityError(null);
    setSecurity(data as SecurityReport);
  }, []);

  const load = useCallback(async () => {
    setBusy(true);
    setNow(Date.now());
    try {
      await Promise.all([loadOverview(), loadPayments(), loadSecurity()]);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to load stats");
    } finally {
      setBusy(false);
    }
  }, [loadOverview, loadPayments, loadSecurity]);

  useEffect(() => {
    if (!isLoading && !isSuperAdmin) navigate("/dashboard");
  }, [isLoading, isSuperAdmin, navigate]);

  useEffect(() => {
    if (isSuperAdmin) void load();
  }, [isSuperAdmin, load]);

  useEffect(
    () => () => {
      if (armTimer.current) window.clearTimeout(armTimer.current);
    },
    []
  );

  const kpis = useMemo(() => {
    const k = { total: rows.length, paid: 0, trials: 0, today: 0 };
    for (const r of rows) {
      if (isPaidActive(r, now)) k.paid += 1;
      if (matchesFilter(r, "trial", now)) k.trials += 1;
      if (matchesFilter(r, "today", now)) k.today += 1;
    }
    return k;
  }, [rows, now]);

  const counts = useMemo(() => {
    const c = {} as Record<FilterId, number>;
    for (const f of FILTERS) c[f.id] = rows.filter((r) => matchesFilter(r, f.id, now)).length;
    return c;
  }, [rows, now]);

  const growth = useMemo(() => {
    const since = (ms: number) => rows.filter((r) => now - new Date(r.created_at).getTime() <= ms);
    const byId = new Map(rows.map((r) => [r.user_id, r]));
    const trialsEnding = rows
      .filter((r) => isTrial(r))
      .map((r) => ({ row: r, left: daysLeft(r, now) }))
      .filter((x) => x.left !== null && x.left >= 0 && x.left <= 3)
      .sort((a, b) => (a.left ?? 0) - (b.left ?? 0));
    const paid7 = recentPaid.filter((p) => now - new Date(p.created_at).getTime() <= 7 * DAY);
    return {
      new24h: since(DAY).length,
      new7d: since(7 * DAY).length,
      new30d: since(30 * DAY).length,
      newest: [...rows].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 8),
      trialsEnding,
      paid7Count: paid7.length,
      paid7Total: paid7.reduce((n, p) => n + p.amount, 0),
      recentPaid: recentPaid.slice(0, 10).map((p) => ({ ...p, shop: byId.get(p.user_id) })),
    };
  }, [rows, recentPaid, now]);

  const failingChecks = security?.checks.filter((c) => !c.ok).length ?? 0;

  const visible = useMemo(
    () => rows.filter((r) => matchesFilter(r, filter, now) && matchesSearch(r, query)),
    [rows, filter, query, now]
  );

  const runAction = async (row: BusinessRow, action: ActionId) => {
    const key = { id: row.user_id, action };
    if (!armed || armed.id !== row.user_id || armed.action !== action) {
      setArmed(key);
      if (armTimer.current) window.clearTimeout(armTimer.current);
      armTimer.current = window.setTimeout(() => setArmed(null), 3000);
      return;
    }
    setArmed(null);
    setRunning(key);
    try {
      if (action === "unlock") {
        if (!row.phone_normalized) throw new Error("This shop has no phone");
        toast.success(await clearRateLimit(row.phone_normalized));
      } else {
        const plan = action === "pro" ? "pro" : row.product_plan === "normal" ? "normal" : "pro";
        const { error } = await getSupabase().rpc("admin_grant_subscription", {
          p_target_user_id: row.user_id,
          p_product_plan: plan,
          p_days: 30,
        });
        if (error) throw error;
        toast.success(`${row.business_name || "Shop"}: ${plan === "pro" ? "Pro" : "Normal"} +30 days`);
        await loadOverview();
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Action failed");
    } finally {
      setRunning(null);
    }
  };

  if (isLoading || !isSuperAdmin) return null;

  const actionLabel = (row: BusinessRow, action: ActionId, idle: string) => {
    if (running?.id === row.user_id && running.action === action) return <Loader2 size={14} className="animate-spin" />;
    if (armed?.id === row.user_id && armed.action === action) return "Tap to confirm";
    return idle;
  };

  return (
    <div className="min-h-screen sella-hero-bg pb-10">
      <header className="sella-app-header">
        <button
          onClick={() => navigate("/more")}
          className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0"
          aria-label="Back"
        >
          <ArrowLeft size={18} />
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="font-bold truncate">Command center · {COMPANY.productName}</h1>
          <p className="text-[11px] text-muted-foreground truncate">{COMPANY.legalName}</p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center"
          aria-label="Refresh"
        >
          <RefreshCw size={16} className={busy ? "animate-spin" : ""} />
        </button>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 p-4 lg:p-6">
        {/* KPI strip */}
        <section className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6 lg:gap-3">
          <Kpi icon={<Store size={13} />} label="Businesses" value={kpis.total} />
          <Kpi icon={<Crown size={13} />} label="Active paid" value={kpis.paid} />
          <Kpi icon={<Timer size={13} />} label="Active trials" value={kpis.trials} />
          <Kpi icon={<Activity size={13} />} label="Active today" value={kpis.today} hint="sales or edits in 24h" />
          <Kpi icon={<CreditCard size={13} />} label="Collected" value={rwf(pay.totalCollected)} />
          <Kpi icon={<Receipt size={13} />} label="Pending payments" value={pay.pending} />
        </section>

        {/* View switcher */}
        <div className="flex gap-1 rounded-2xl border border-border bg-card p-1" role="tablist" aria-label="Admin view">
          {(
            [
              { id: "shops", label: "Shops", icon: <Store size={14} /> },
              { id: "growth", label: "Growth", icon: <Sparkles size={14} /> },
              {
                id: "security",
                label: "Security",
                icon: failingChecks ? <TriangleAlert size={14} className="text-amber-500" /> : <ShieldCheck size={14} />,
              },
            ] as { id: ViewId; label: string; icon: React.ReactNode }[]
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={view === t.id}
              onClick={() => setView(t.id)}
              className={cn(
                "flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold transition-colors",
                view === t.id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
              )}
            >
              {t.icon}
              {t.label}
              {t.id === "security" && failingChecks ? (
                <span className="rounded-full bg-amber-500/15 px-1.5 text-[11px] tabular-nums text-amber-700 dark:text-amber-300">
                  {failingChecks}
                </span>
              ) : null}
            </button>
          ))}
        </div>

        {view === "shops" ? (
          <>
        {/* Businesses explorer */}
        <section className="space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p className="flex items-center gap-2 text-sm font-semibold">
              <Users size={16} /> Registered businesses
            </p>
            <div className="relative sm:w-80">
              <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Shop, owner, phone or SEL-code"
                className="input-glow h-10 pl-9 text-sm"
                aria-label="Search businesses"
              />
            </div>
          </div>

          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] lg:mx-0 lg:flex-wrap lg:px-0">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={cn(
                  "shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors",
                  filter === f.id
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card text-muted-foreground hover:text-foreground"
                )}
              >
                {f.label} <span className="tabular-nums opacity-70">{counts[f.id] ?? 0}</span>
              </button>
            ))}
          </div>

          {overviewError ? (
            <div className="glass-card p-4 text-sm text-muted-foreground">{overviewError}</div>
          ) : visible.length === 0 ? (
            <div className="glass-card p-6 text-center text-sm text-muted-foreground">
              {busy ? "Loading…" : "No businesses match."}
            </div>
          ) : (
            <ul className="grid gap-2.5 lg:grid-cols-2 lg:gap-3">
              {visible.map((row) => (
                <li key={row.user_id} className="glass-card flex min-w-0 flex-col gap-3 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 truncate font-semibold text-foreground">
                        <span className="truncate">{row.business_name || "Unnamed shop"}</span>
                        {row.is_superadmin ? <ShieldCheck size={14} className="shrink-0 text-primary" aria-label="Superadmin" /> : null}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        <span className="font-mono">{row.shop_code || "—"}</span>
                        {" · "}
                        {row.owner_name || "—"}
                        {row.phone_normalized ? ` · ${row.phone_normalized}` : ""}
                      </p>
                    </div>
                    <PlanBadge row={row} now={now} />
                  </div>

                  <div className="grid grid-cols-4 gap-2 text-center">
                    {[
                      { v: row.sales_last_24h, l: "today" },
                      { v: row.sales_last_7d, l: "7 days" },
                      { v: row.total_sales, l: "total" },
                      { v: relativeTime(row.last_activity_at, now), l: "last active" },
                    ].map((m) => (
                      <div key={m.l} className="min-w-0 rounded-xl bg-muted/60 px-1 py-2">
                        <p className="truncate text-sm font-bold tabular-nums text-foreground">{m.v}</p>
                        <p className="truncate text-[10px] text-muted-foreground">{m.l}</p>
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                    <span className="inline-flex items-center gap-1">
                      <Boxes size={12} /> {row.products_count} products
                    </span>
                    <span>{row.debts_count} debts</span>
                    <span>{row.staff_count} staff</span>
                    {row.payment_provider ? <span>via {row.payment_provider.replace(/_/g, " ")}</span> : null}
                    <span>joined {new Date(row.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</span>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-9 rounded-xl text-xs"
                      disabled={!!running}
                      onClick={() => void runAction(row, "extend")}
                    >
                      {actionLabel(row, "extend", "Extend 30d")}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-9 rounded-xl border-primary/30 bg-primary/10 text-xs text-primary hover:bg-primary/20"
                      disabled={!!running}
                      onClick={() => void runAction(row, "pro")}
                    >
                      {actionLabel(row, "pro", "Grant Pro")}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-9 gap-1 rounded-xl text-xs"
                      disabled={!!running || !row.phone_normalized}
                      onClick={() => void runAction(row, "unlock")}
                    >
                      {actionLabel(row, "unlock", "Unlock PIN")}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <div className="grid gap-6 lg:grid-cols-2">
          {/* Payments summary */}
          <section className="space-y-2">
            <p className="flex items-center gap-2 text-sm font-semibold">
              <CreditCard size={16} /> Payments
            </p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              <Kpi icon={null} label="Successful" value={pay.successful} />
              <Kpi icon={null} label="Pending" value={pay.pending} />
              <Kpi icon={null} label="Failed / rejected" value={pay.failed} />
              <Kpi icon={null} label="MTN-related" value={pay.mtn} />
              <Kpi icon={null} label="Airtel-related" value={pay.airtel} />
              <Kpi icon={null} label="Expiring ≤ 7 days" value={pay.expiring7d} hint="Reminders at 7/3/2/1/0 days" />
            </div>
            <Button variant="outline" className="w-full" onClick={() => navigate("/admin/payments")}>
              Open transaction ledger
            </Button>
          </section>

            {/* Notifications */}
            <section className="space-y-2">
              <p className="flex items-center gap-2 text-sm font-semibold">
                <Bell size={16} /> Billing notifications
              </p>
              <div className="grid grid-cols-2 gap-2">
                <Kpi icon={null} label="Total logged" value={pay.notifs} />
                <Kpi icon={null} label="Unread (all users)" value={pay.notifsUnread} />
              </div>
            </section>
        </div>
          </>
        ) : null}

        {view === "growth" ? (
          <div className="space-y-6">
            <section className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:gap-3">
              <Kpi icon={<UserPlus size={13} />} label="New shops 24h" value={growth.new24h} />
              <Kpi icon={<UserPlus size={13} />} label="New shops 7d" value={growth.new7d} />
              <Kpi icon={<UserPlus size={13} />} label="New shops 30d" value={growth.new30d} />
              <Kpi icon={<Crown size={13} />} label="Paid in 7d" value={growth.paid7Count} hint={rwf(growth.paid7Total)} />
            </section>

            <div className="grid gap-6 lg:grid-cols-2">
              <section className="space-y-2">
                <p className="flex items-center gap-2 text-sm font-semibold">
                  <UserPlus size={16} /> Newest sign-ups
                </p>
                <ul className="glass-card divide-y divide-border p-0">
                  {growth.newest.length === 0 ? (
                    <li className="p-4 text-sm text-muted-foreground">No shops yet.</li>
                  ) : (
                    growth.newest.map((r) => (
                      <li key={r.user_id} className="flex items-center justify-between gap-3 px-4 py-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold">{r.business_name || "Unnamed shop"}</p>
                          <p className="truncate text-xs text-muted-foreground">
                            {r.owner_name || "—"} · {r.phone_normalized || "no phone"} · {relativeTime(r.created_at, now)}
                          </p>
                        </div>
                        <PlanBadge row={r} now={now} />
                      </li>
                    ))
                  )}
                </ul>
              </section>

              <div className="space-y-6">
                <section className="space-y-2">
                  <p className="flex items-center gap-2 text-sm font-semibold">
                    <Timer size={16} /> Trials ending in 3 days
                  </p>
                  <ul className="glass-card divide-y divide-border p-0">
                    {growth.trialsEnding.length === 0 ? (
                      <li className="p-4 text-sm text-muted-foreground">No trials ending soon.</li>
                    ) : (
                      growth.trialsEnding.map(({ row, left }) => (
                        <li key={row.user_id} className="flex items-center justify-between gap-3 px-4 py-3">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold">{row.business_name || "Unnamed shop"}</p>
                            <p className="truncate text-xs text-muted-foreground">
                              {row.phone_normalized || "no phone"} · {row.sales_last_7d} sales this week
                            </p>
                          </div>
                          <span className="shrink-0 rounded-full bg-amber-500/12 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                            {left === 0 ? "ends today" : `${left}d left`}
                          </span>
                        </li>
                      ))
                    )}
                  </ul>
                </section>

                <section className="space-y-2">
                  <p className="flex items-center gap-2 text-sm font-semibold">
                    <Crown size={16} /> New paid subscriptions (30 days)
                  </p>
                  <ul className="glass-card divide-y divide-border p-0">
                    {growth.recentPaid.length === 0 ? (
                      <li className="p-4 text-sm text-muted-foreground">No payments in the last 30 days.</li>
                    ) : (
                      growth.recentPaid.map((p) => (
                        <li key={`${p.user_id}-${p.created_at}`} className="flex items-center justify-between gap-3 px-4 py-3">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold">{p.shop?.business_name || "Deleted shop"}</p>
                            <p className="truncate text-xs text-muted-foreground">
                              {(p.payment_method || "").replace(/_/g, " ") || "—"} · {relativeTime(p.created_at, now)}
                            </p>
                          </div>
                          <span className="shrink-0 text-sm font-bold tabular-nums">{rwf(p.amount)}</span>
                        </li>
                      ))
                    )}
                  </ul>
                </section>
              </div>
            </div>
          </div>
        ) : null}

        {view === "security" ? (
          <div className="space-y-6">
            {securityError ? (
              <div className="glass-card p-4 text-sm text-muted-foreground">{securityError}</div>
            ) : !security ? (
              <div className="glass-card p-6 text-center text-sm text-muted-foreground">Loading…</div>
            ) : (
              <>
                <section className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:gap-3">
                  <Kpi icon={<ShieldCheck size={13} />} label="Checks passing" value={`${security.checks.length - failingChecks}/${security.checks.length}`} />
                  <Kpi icon={<Lock size={13} />} label="Locked out now" value={security.locked_now.length} />
                  <Kpi icon={<TriangleAlert size={13} />} label="Wrong PINs 24h" value={security.failed_pin_24h} hint={`${security.phones_with_failures_24h} phone(s)`} />
                  <Kpi icon={<Bell size={13} />} label="Email codes 24h" value={security.email_codes_24h} />
                </section>

                <div className="grid gap-6 lg:grid-cols-2">
                  <section className="space-y-2">
                    <p className="flex items-center gap-2 text-sm font-semibold">
                      <ShieldCheck size={16} /> Security checks
                    </p>
                    <ul className="glass-card divide-y divide-border p-0">
                      {security.checks.map((c) => (
                        <li key={c.id} className="flex items-start gap-3 px-4 py-3">
                          {c.ok ? (
                            <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-emerald-600" aria-label="Pass" />
                          ) : (
                            <TriangleAlert size={18} className="mt-0.5 shrink-0 text-amber-500" aria-label="Needs attention" />
                          )}
                          <div className="min-w-0">
                            <p className="text-sm font-medium">{c.label}</p>
                            {c.detail ? <p className="text-xs text-muted-foreground">{c.detail}</p> : null}
                          </div>
                        </li>
                      ))}
                    </ul>
                    <p className="text-[11px] text-muted-foreground">
                      Checked {relativeTime(security.generated_at, now)}. Refresh with the button at the top.
                    </p>
                  </section>

                  <div className="space-y-6">
                    <section className="space-y-2">
                      <p className="flex items-center gap-2 text-sm font-semibold">
                        <Crown size={16} /> Accounts with admin rights
                      </p>
                      <ul className="glass-card divide-y divide-border p-0">
                        {security.superadmins.map((a) => (
                          <li key={`${a.phone}-${a.created_at}`} className="px-4 py-3">
                            <p className="text-sm font-semibold">{a.business_name || "Unnamed shop"}</p>
                            <p className="text-xs text-muted-foreground">
                              {a.phone || "no phone"} · since {relativeTime(a.created_at, now)}
                            </p>
                          </li>
                        ))}
                      </ul>
                    </section>

                    <section className="space-y-2">
                      <p className="flex items-center gap-2 text-sm font-semibold">
                        <Lock size={16} /> Locked out right now
                      </p>
                      <ul className="glass-card divide-y divide-border p-0">
                        {security.locked_now.length === 0 ? (
                          <li className="p-4 text-sm text-muted-foreground">Nobody is locked out.</li>
                        ) : (
                          security.locked_now.map((l) => (
                            <li key={l.bucket} className="flex items-center justify-between gap-3 px-4 py-3">
                              <div className="min-w-0">
                                <p className="truncate font-mono text-sm">{l.bucket.replace(/^[a-z-]+:/, "")}</p>
                                <p className="text-xs text-muted-foreground">
                                  {l.attempts} attempts · {l.bucket.split(":")[0]} · until{" "}
                                  {new Date(l.locked_until).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}
                                </p>
                              </div>
                            </li>
                          ))
                        )}
                      </ul>
                    </section>

            {/* Rate limits */}
            <section className="space-y-2">
              <p className="flex items-center gap-2 text-sm font-semibold">
                <Lock size={16} /> PIN lockouts
              </p>
              <div className="glass-card space-y-3 p-4">
                <p className="text-xs text-muted-foreground">
                  Clear the 15-minute lockout after too many wrong PIN attempts on a phone.
                </p>
                <label htmlFor="admin-unlock-phone" className="block text-xs font-medium text-muted-foreground">
                  Shop phone number
                </label>
                <div className="flex gap-2">
                  <Input
                    id="admin-unlock-phone"
                    type="tel"
                    inputMode="tel"
                    placeholder="0788 123 456 or +250 788 123 456"
                    value={unlockPhone}
                    onChange={(e) => setUnlockPhone(e.target.value)}
                    className="input-glow h-10 text-sm"
                  />
                  <Button
                    variant="outline"
                    className="h-10 whitespace-nowrap"
                    disabled={unlocking}
                    onClick={() => void handleClearRateLimit()}
                  >
                    {unlocking ? "Clearing…" : "Unlock"}
                  </Button>
                </div>
              </div>
            </section>

                    <section className="space-y-2">
                      <p className="flex items-center gap-2 text-sm font-semibold">
                        <Smartphone size={16} /> Devices with push enabled
                      </p>
                      <div className="glass-card p-4 text-sm">
                        {security.devices.length === 0 ? (
                          <p className="text-muted-foreground">No devices registered yet.</p>
                        ) : (
                          <ul className="space-y-1">
                            {security.devices.map((d) => (
                              <li key={d.platform} className="flex justify-between gap-3">
                                <span className="capitalize">{d.platform}</span>
                                <span className="tabular-nums text-muted-foreground">
                                  {d.count} · last {relativeTime(d.last_seen, now)}
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </section>
                  </div>
                </div>
              </>
            )}
          </div>
        ) : null}


        <div className="glass-card space-y-1 p-4 text-xs text-muted-foreground">
          <p>
            <strong>Merchant:</strong> {COMPANY.merchantBrand}
          </p>
          <p>
            <strong>Founder:</strong> {COMPANY.founderName}
          </p>
          <p>
            <strong>Email:</strong> {COMPANY.businessEmail}
          </p>
          <p>{COMPANY.supportNote}</p>
        </div>
      </main>
    </div>
  );
};

export default AdminDashboardPage;
