import { useCallback, useEffect, useState } from "react";
import { Banknote, HandCoins, Smartphone, TrendingUp } from "lucide-react";
import { getClosingShift } from "@/db/api";
import type { ClosingShift } from "@/lib/closingShift";
import { formatCurrency } from "@/lib/kinyarwanda";
import { useAppLanguage } from "@/i18n/useAppLanguage";
import { useCashierMode } from "@/hooks/useCashierMode";
import { useProAccess } from "@/hooks/useProAccess";
import { ProLockCard } from "@/components/pro/ProLockCard";
import { ui } from "@/lib/uiLang";
import { cn } from "@/lib/utils";

const REFRESH_EVENTS = ["paymentMade", "newDebtAdded", "sella:outbox-synced", "inventoryUpdated"];

/**
 * End-of-Day Cash Box: the 10-second Closing Shift Audit.
 * Pro only, and hidden while a cashier is signed in so margins stay private.
 */
export function ClosingShiftCard() {
  useAppLanguage();
  const pro = useProAccess();
  const { isCashierMode } = useCashierMode();
  const [shift, setShift] = useState<ClosingShift | null>(null);

  const load = useCallback(async () => {
    try {
      setShift(await getClosingShift());
    } catch (error) {
      console.error("Closing shift error:", error);
    }
  }, []);

  useEffect(() => {
    if (!pro || isCashierMode) return;
    void load();
    for (const name of REFRESH_EVENTS) window.addEventListener(name, load);
    return () => {
      for (const name of REFRESH_EVENTS) window.removeEventListener(name, load);
    };
  }, [pro, isCashierMode, load]);

  if (isCashierMode) return null;
  if (!pro) return <ProLockCard feature={ui("Agasanduku k'amafaranga ya buri joro", "End-of-Day Cash Box")} />;

  const cells = [
    {
      key: "cash",
      icon: Banknote,
      label: ui("Cash mu gikurura", "Cash in Drawer"),
      value: shift?.cashInDrawer ?? 0,
      tone: "text-foreground",
    },
    {
      key: "momo",
      icon: Smartphone,
      label: ui("MoMo yakiriwe", "MoMo Collected"),
      value: shift?.momoCollected ?? 0,
      tone: "text-foreground",
    },
    {
      key: "ideni",
      icon: HandCoins,
      label: ui("Ideni rishya ryatanzwe", "New Ideni Given"),
      value: shift?.newIdeniGiven ?? 0,
      tone: "text-rose-700 dark:text-rose-300",
    },
    {
      key: "profit",
      icon: TrendingUp,
      label: ui("Inyungu nyayo", "Net Profit"),
      value: shift?.netProfit ?? 0,
      // Money owed or lost is the only figure that gets a colour.
      tone: (shift?.netProfit ?? 0) < 0 ? "text-rose-700 dark:text-rose-300" : "text-primary",
    },
  ];

  return (
    <section className="glass-card relative rounded-2xl p-3.5 sm:p-4" aria-label={ui("Agasanduku k'amafaranga ya buri joro", "End-of-Day Cash Box")}>
      <div className="relative z-10 mb-3 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-foreground">
          {ui("Agasanduku k'amafaranga ya buri joro", "End-of-Day Cash Box")}
        </h2>
        <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">Pro</span>
      </div>
      <div className="relative z-10 grid grid-cols-1 gap-2.5 min-[360px]:grid-cols-2 sm:gap-3">
        {cells.map(({ key, icon: Icon, label, value, tone }) => (
          <div
            key={key}
            className="rounded-xl border border-slate-200/80 bg-card/60 p-3 dark:border-white/10"
          >
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Icon size={13} aria-hidden="true" />
              <span className="leading-tight">{label}</span>
            </p>
            <p className={cn("mt-1 whitespace-nowrap text-lg font-bold tabular-nums min-[400px]:text-xl sm:text-2xl", tone)}>
              {formatCurrency(value)}
            </p>
          </div>
        ))}
      </div>
      <p className="relative z-10 mt-2.5 text-xs text-muted-foreground">
        {ui(
          "Inyungu = igurisha − igiciro cy'ibicuruzwa, nyuma yo kugabanya no gusubiza.",
          "Profit = sales − cost of goods, after discounts and returns."
        )}
      </p>
    </section>
  );
}
