import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  ChevronRight,
  HandCoins,
  Lock,
  Minus,
  Package,
  Sparkles,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { getBusinessSummary } from "@/db/api";
import {
  healthTone,
  trendOf,
  type BusinessSummary,
  type SummaryPeriod,
  type Trend,
} from "@/lib/businessSummary";
import { calendarDateKeyInKigali } from "@/lib/dates";
import { hapticLight } from "@/lib/haptics";
import { ui } from "@/lib/uiLang";
import { cn } from "@/lib/utils";
import { useAppLanguage } from "@/i18n/useAppLanguage";

const REFRESH_EVENTS = ["paymentMade", "newDebtAdded", "sella:outbox-synced", "inventoryUpdated"];
const AUTO_OPEN_KEY = "sella:glance:auto-open";
const LAST_SHOWN_KEY = "sella:glance:last-shown";

const PERIODS: { key: SummaryPeriod; rw: string; en: string; vsRw: string; vsEn: string }[] = [
  { key: "today", rw: "Uyu munsi", en: "Today", vsRw: "ugereranyije n'ejo", vsEn: "vs yesterday" },
  { key: "week", rw: "Iminsi 7", en: "7 days", vsRw: "ugereranyije n'iminsi 7 ishize", vsEn: "vs the 7 days before" },
  { key: "month", rw: "Iminsi 30", en: "30 days", vsRw: "ugereranyije n'iminsi 30 ishize", vsEn: "vs the 30 days before" },
];

const TREND_TEXT: Record<Trend["direction"], string> = {
  up: "text-emerald-700 dark:text-emerald-300",
  down: "text-rose-700 dark:text-rose-300",
  flat: "text-muted-foreground",
  new: "text-emerald-700 dark:text-emerald-300",
};

const money = (n: number) => Math.round(n || 0).toLocaleString("en-US");

/** Owner preference: open the summary the first time Sella is opened each day. */
export function glanceAutoOpenEnabled(): boolean {
  try {
    return localStorage.getItem(AUTO_OPEN_KEY) !== "off";
  } catch {
    return true;
  }
}

/** True once per Kigali day per account; marks the day as shown. */
export function claimGlanceForToday(userKey: string | null | undefined): boolean {
  if (!glanceAutoOpenEnabled()) return false;
  const key = `${LAST_SHOWN_KEY}:${userKey || "local"}`;
  const today = calendarDateKeyInKigali();
  try {
    if (localStorage.getItem(key) === today) return false;
    localStorage.setItem(key, today);
  } catch {
    return false;
  }
  return true;
}

const TONE = {
  good: {
    hero: "from-emerald-600 to-emerald-700 dark:from-emerald-700 dark:to-emerald-900",
    chip: "bg-white/20 text-white",
    word: ["Uri mu nzira nziza", "You're on a good track"],
  },
  warn: {
    hero: "from-amber-500 to-amber-600 dark:from-amber-600 dark:to-amber-800",
    chip: "bg-white/20 text-white",
    word: ["Byagabanutse gato", "A little lower than before"],
  },
  bad: {
    hero: "from-rose-600 to-rose-700 dark:from-rose-700 dark:to-rose-900",
    chip: "bg-white/20 text-white",
    word: ["Witondere: biri hasi", "Careful: this is down"],
  },
  neutral: {
    hero: "from-slate-600 to-slate-700 dark:from-slate-700 dark:to-slate-900",
    chip: "bg-white/15 text-white",
    word: ["Nta byo kugereranya biraboneka", "Nothing to compare yet"],
  },
} as const;

function TrendChip({ trend, vs, className }: { trend: Trend; vs: string; className?: string }) {
  const Icon = trend.direction === "up" || trend.direction === "new" ? ArrowUpRight : trend.direction === "down" ? ArrowDownRight : Minus;
  const text =
    trend.direction === "new"
      ? ui("Bishya", "New")
      : `${trend.percent && trend.percent > 0 ? "+" : ""}${trend.percent ?? 0}%`;
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums", className)}>
      <Icon size={12} strokeWidth={2.6} aria-hidden />
      {text}
      {vs && <span className="font-normal opacity-80">{vs}</span>}
    </span>
  );
}

function Tile({
  icon: Icon,
  label,
  value,
  sub,
  tone = "slate",
  subTone,
  onClick,
}: {
  icon: typeof Wallet;
  label: string;
  value: string;
  sub?: React.ReactNode;
  tone?: "green" | "red" | "amber" | "slate" | "blue";
  /** Colour of the small line under the value (warnings). */
  subTone?: "red" | "amber";
  onClick?: () => void;
}) {
  const toneClass = {
    green: "text-emerald-700 dark:text-emerald-300",
    red: "text-rose-700 dark:text-rose-300",
    amber: "text-amber-700 dark:text-amber-300",
    slate: "text-foreground",
    blue: "text-primary",
  }[tone];
  const iconClass = {
    green: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
    red: "bg-rose-500/12 text-rose-700 dark:text-rose-300",
    amber: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
    slate: "bg-muted text-muted-foreground",
    blue: "bg-primary/10 text-primary",
  }[tone];
  const body = (
    <>
      <span className="flex items-center gap-1.5 text-[11px] font-medium leading-tight text-muted-foreground">
        <span className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded-lg", iconClass)} aria-hidden>
          <Icon size={13} strokeWidth={2.3} />
        </span>
        <span className="min-w-0">{label}</span>
        {onClick && <ChevronRight size={13} className="ml-auto shrink-0 opacity-60" aria-hidden />}
      </span>
      <span className={cn("mt-auto block truncate pt-1.5 text-lg font-semibold tabular-nums leading-tight", toneClass)}>{value}</span>
      {sub && (
        <span
          className={cn(
            "mt-0.5 block truncate text-[11px]",
            subTone === "red" ? "font-medium text-rose-700 dark:text-rose-300" : subTone === "amber" ? "font-medium text-amber-700 dark:text-amber-300" : "text-muted-foreground"
          )}
        >
          {sub}
        </span>
      )}
    </>
  );
  const base = "flex min-w-0 flex-col rounded-2xl border border-border bg-card p-3 text-left shadow-[0_1px_2px_rgba(15,23,42,0.04)]";
  return onClick ? (
    <button
      type="button"
      onClick={onClick}
      className={cn(base, "transition-[transform,background-color] duration-150 hover:bg-card active:scale-[0.98] motion-reduce:transition-none")}
    >
      {body}
    </button>
  ) : (
    <div className={base}>{body}</div>
  );
}

export function BusinessGlanceDialog({
  open,
  onOpenChange,
  showProfit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Pro owners see profit and buying costs; others see money in. */
  showProfit: boolean;
}) {
  useAppLanguage();
  const navigate = useNavigate();
  const [period, setPeriod] = useState<SummaryPeriod>("today");
  const [data, setData] = useState<BusinessSummary | null>(null);
  const [failed, setFailed] = useState(false);
  const [autoOpen, setAutoOpen] = useState(glanceAutoOpenEnabled);

  const load = useCallback(async () => {
    try {
      setData(await getBusinessSummary());
      setFailed(false);
    } catch (error) {
      console.error("Business summary error:", error);
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    void load();
    for (const name of REFRESH_EVENTS) window.addEventListener(name, load);
    return () => {
      for (const name of REFRESH_EVENTS) window.removeEventListener(name, load);
    };
  }, [open, load]);

  const go = (path: string) => {
    onOpenChange(false);
    navigate(path);
  };

  const meta = PERIODS.find((p) => p.key === period)!;
  const vs = ui(meta.vsRw, meta.vsEn);
  const cur = data?.periods[period].current;
  const prev = data?.periods[period].previous;
  const headline = showProfit ? cur?.profit ?? 0 : cur?.moneyIn ?? 0;
  const trend = trendOf(headline, showProfit ? prev?.profit ?? 0 : prev?.moneyIn ?? 0);
  const tone = data ? healthTone(showProfit ? headline : headline > 0 ? 1 : 0, trend) : "neutral";
  const look = TONE[tone];
  const moneyTrend = trendOf(cur?.moneyIn ?? 0, prev?.moneyIn ?? 0);
  const margin = cur && cur.sales > 0 ? Math.round((cur.profit / cur.sales) * 100) : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md gap-3 !p-4 sm:!p-5">
        <div className="relative z-10 pr-10">
          <DialogTitle className="flex items-center gap-2 text-base font-semibold">
            <Sparkles size={16} className="text-primary" aria-hidden />
            {ui("Uko ubucuruzi buhagaze", "Your business at a glance")}
          </DialogTitle>
          <DialogDescription className="mt-0.5 text-xs">
            {showProfit
              ? ui("Inyungu, amafaranga yinjiye, sitoki n'amadeni.", "Profit, money in, stock and debts.")
              : ui("Amafaranga yinjiye, sitoki n'amadeni.", "Money in, stock and debts.")}
          </DialogDescription>
        </div>

        <div
          className="relative z-10 grid grid-cols-3 rounded-full border border-border bg-muted/60 p-0.5"
          role="group"
          aria-label={ui("Igihe", "Period")}
        >
          {PERIODS.map((p) => (
            <button
              key={p.key}
              type="button"
              aria-pressed={period === p.key}
              onClick={() => {
                void hapticLight();
                setPeriod(p.key);
              }}
              className={cn(
                "!min-h-9 h-9 rounded-full text-xs font-medium transition-colors duration-150",
                period === p.key ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
              )}
            >
              {ui(p.rw, p.en)}
            </button>
          ))}
        </div>

        {failed && !data ? (
          <div className="relative z-10 rounded-2xl border border-border p-4 text-center text-sm text-muted-foreground">
            {ui("Ntibyashobotse kuzana imibare.", "Could not load your figures.")}{" "}
            <button type="button" className="font-semibold text-primary underline-offset-2 hover:underline" onClick={() => void load()}>
              {ui("Ongera ugerageze", "Try again")}
            </button>
          </div>
        ) : (
          <div className={cn("relative z-10 space-y-3 transition-opacity duration-200", data ? "opacity-100" : "opacity-60")} aria-busy={!data}>
            <section
              className={cn("rounded-2xl bg-gradient-to-br p-4 text-white shadow-sm transition-colors duration-300", look.hero)}
              aria-live="polite"
            >
              <p className="flex items-center gap-1.5 text-xs font-medium text-white/85">
                {showProfit ? <TrendingUp size={14} aria-hidden /> : <Wallet size={14} aria-hidden />}
                {showProfit ? ui("Inyungu", "Profit") : ui("Amafaranga yinjiye", "Money in")} · {ui(meta.rw, meta.en)}
              </p>
              <p className="mt-1.5 flex items-baseline gap-1.5 leading-none">
                <span className="text-[2rem] font-semibold tracking-tight tabular-nums sm:text-[2.25rem]">
                  {data ? `${headline < 0 ? "−" : ""}${money(Math.abs(headline))}` : "—"}
                </span>
                <span className="text-sm font-semibold text-white/75">FRW</span>
              </p>
              <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                {data && <TrendChip trend={trend} vs={vs} className={look.chip} />}
                <span className="text-[11px] font-medium text-white/85">{ui(look.word[0], look.word[1])}</span>
              </div>
              {showProfit && cur && cur.sales > 0 && (
                <p className="mt-2 text-[11px] text-white/80 tabular-nums">
                  {ui("Wagurishije", "Sales")} {money(cur.sales)} − {ui("ikiguzi", "cost")} {money(cur.costOfGoods)}
                  {margin !== null && ` · ${ui("inyungu", "margin")} ${margin}%`}
                </p>
              )}
            </section>

            <div className="grid grid-cols-2 gap-2">
              {showProfit ? (
                <Tile
                  icon={Wallet}
                  tone="blue"
                  label={ui("Amafaranga yinjiye", "Money in")}
                  value={`${money(cur?.moneyIn ?? 0)} FRW`}
                  sub={<TrendChip trend={moneyTrend} vs="" className={cn("!px-0", TREND_TEXT[moneyTrend.direction])} />}
                />
              ) : (
                <Tile
                  icon={Lock}
                  label={ui("Inyungu", "Profit")}
                  value="Pro"
                  sub={ui("Iri muri gahunda ya Pro", "Part of the Pro plan")}
                />
              )}
              <Tile
                icon={BarChart3}
                label={ui("Igurisha", "Sales")}
                value={`${money(cur?.sales ?? 0)} FRW`}
                sub={ui(`${cur?.salesCount ?? 0} igurisha · ${cur?.unitsSold ?? 0} ibintu`, `${cur?.salesCount ?? 0} sales · ${cur?.unitsSold ?? 0} items`)}
                onClick={() => go("/sales")}
              />
              <Tile
                icon={Package}
                tone="slate"
                subTone={data && data.stock.out > 0 ? "red" : data && data.stock.low > 0 ? "amber" : undefined}
                label={ui("Sitoki isigaye", "Stock left")}
                value={ui(`${money(data?.stock.units ?? 0)} ibintu`, `${money(data?.stock.units ?? 0)} items`)}
                sub={
                  data && (data.stock.low > 0 || data.stock.out > 0)
                    ? ui(`${data.stock.low} bike · ${data.stock.out} byashize`, `${data.stock.low} low · ${data.stock.out} out`)
                    : showProfit
                      ? ui(`Agaciro ${money(data?.stock.sellValue ?? 0)} FRW`, `Worth ${money(data?.stock.sellValue ?? 0)} FRW`)
                      : ui(`Ibicuruzwa ${data?.stock.products ?? 0}`, `${data?.stock.products ?? 0} products`)
                }
                onClick={() => go(data && (data.stock.out > 0 || data.stock.low > 0) ? `/inventory?status=${data.stock.out > 0 ? "out" : "low"}` : "/inventory")}
              />
              <Tile
                icon={HandCoins}
                tone={data && data.owed > 0 ? "red" : "green"}
                label={ui("Amadeni bakurimo", "Owed to you")}
                value={`${money(data?.owed ?? 0)} FRW`}
                sub={ui(`Abantu ${data?.debtorCount ?? 0}`, `${data?.debtorCount ?? 0} customers`)}
                onClick={() => go("/debts")}
              />
            </div>

            {showProfit && cur && cur.linesWithoutCost > 0 && (
              <p className="rounded-xl bg-amber-500/10 px-3 py-2 text-[11px] leading-snug text-amber-800 dark:text-amber-200">
                {ui(
                  `Ibintu ${cur.linesWithoutCost} byagurishijwe nta giciro cyo kugura bifite: inyungu igaragara iri hejuru y'iy'ukuri. Shyiramo igiciro waguze muri Stock.`,
                  `${cur.linesWithoutCost} sold line(s) have no buying price, so profit shows higher than it really is. Add buying prices in Inventory.`
                )}
              </p>
            )}
          </div>
        )}

        <label className="relative z-10 flex cursor-pointer items-center justify-between gap-3 border-t border-border pt-3 text-xs text-muted-foreground">
          {ui("Bigaragare iyo mfunguye Sella", "Show this when I open Sella")}
          <Switch
            className="!min-h-6"
            checked={autoOpen}
            onCheckedChange={(on) => {
              setAutoOpen(on);
              try {
                localStorage.setItem(AUTO_OPEN_KEY, on ? "on" : "off");
              } catch {
                /* private mode: the choice lasts this visit */
              }
            }}
            aria-label={ui("Bigaragare iyo mfunguye Sella", "Show this when I open Sella")}
          />
        </label>
      </DialogContent>
    </Dialog>
  );
}

/** Dashboard launcher: a quiet row that opens the summary. */
export function BusinessGlanceButton({ onClick }: { onClick: () => void }) {
  useAppLanguage();
  return (
    <button
      type="button"
      onClick={() => {
        void hapticLight();
        onClick();
      }}
      className="glass-card group flex w-full items-center gap-3 rounded-2xl !p-3 text-left transition-transform duration-150 active:scale-[0.99] motion-reduce:transition-none"
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-700 dark:text-emerald-300" aria-hidden>
        <TrendingUp size={17} strokeWidth={2.3} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-foreground">
          {ui("Uko ubucuruzi buhagaze", "Your business at a glance")}
        </span>
        <span className="block truncate text-xs text-muted-foreground">
          {ui("Inyungu, amafaranga, sitoki, amadeni", "Profit, money, stock, debts")}
        </span>
      </span>
      <ChevronRight size={16} className="shrink-0 text-muted-foreground transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden />
    </button>
  );
}
