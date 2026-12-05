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
  if (!pro) return <ProLockCard feature={ui("Gufunga umunsi", "End of day")} />;

  const cells = [
    {
      key: "cash",
      icon: Banknote,
      label: ui("Cash", "Cash"),
      value: shift?.cashInDrawer ?? 0,
      tone: "text-foreground",
    },
    {
      key: "momo",
      icon: Smartphone,
      label: ui("MoMo", "MoMo"),
      value: shift?.momoCollected ?? 0,
      tone: "text-foreground",
    },
    {
      key: "ideni",
      icon: HandCoins,
      label: ui("Ideni rishya", "New Ideni"),
      value: shift?.newIdeniGiven ?? 0,
      tone: "text-rose-700 dark:text-rose-300",
    },
    {
      key: "profit",
      icon: TrendingUp,
      label: ui("Inyungu", "Profit"),
      value: shift?.netProfit ?? 0,
      // Money owed or lost is the only figure that gets a colour.
      tone: (shift?.netProfit ?? 0) < 0 ? "text-rose-700 dark:text-rose-300" : "text-primary",
    },
  ];

  return (
    <section className="glass-card relative rounded-2xl !p-0" aria-label={ui("Gufunga umunsi", "End of day")}>
      <div className="relative z-10 flex items-center justify-between gap-2 border-b border-border px-3.5 py-2.5">
        <h2 className="sella-card-title">
          {ui("Gufunga umunsi", "End of day")}
        </h2>
        <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">Pro</span>
      </div>
      <div className="relative z-10 grid grid-cols-2 gap-px bg-border">
        {cells.map(({ key, icon: Icon, label, value, tone }) => (
          <div
            key={key}
            className="min-w-0 bg-card px-3.5 py-2.5"
          >
            <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <Icon size={13} aria-hidden="true" />
              <span className="truncate leading-tight">{label}</span>
            </p>
            <p className={cn("mt-0.5 truncate whitespace-nowrap text-[15px] font-semibold tabular-nums sm:text-lg", tone)}>
              {formatCurrency(value)}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}
