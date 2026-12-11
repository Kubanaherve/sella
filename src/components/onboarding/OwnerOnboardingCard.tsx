import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Package, ShoppingCart, Users, X, ArrowRight, Sparkles } from "lucide-react";
import { ui } from "@/lib/uiLang";

interface OwnerOnboardingCardProps {
  shopKey: string;
  shopCode?: string | null;
  hasInventory: boolean;
  hasSales: boolean;
  hasStaff: boolean;
}

function dismissKey(shopKey: string): string {
  return `sella_onboarding_dismissed:${shopKey || "default"}`;
}

export function isOnboardingDismissed(shopKey: string): boolean {
  try {
    return localStorage.getItem(dismissKey(shopKey)) === "1";
  } catch {
    return false;
  }
}

export function dismissOnboarding(shopKey: string): void {
  try {
    localStorage.setItem(dismissKey(shopKey), "1");
  } catch {
    /* ignore */
  }
}

export function OwnerOnboardingCard({
  shopKey,
  shopCode,
  hasInventory,
  hasSales,
  hasStaff,
}: OwnerOnboardingCardProps) {
  const navigate = useNavigate();
  const [dismissed, setDismissed] = useState(() => isOnboardingDismissed(shopKey));

  const steps = [
    {
      id: "shop",
      done: true,
      title: ui("Iduka ryawe ryanditswe", "Your shop profile is ready"),
      doneTitle: ui("Iduka", "Shop profile"),
      desc: shopCode
        ? ui(
            `Kode y'iduka: ${shopCode}`,
            `Shop code: ${shopCode}`
          )
        : ui("Byabitswe.", "Saved."),
      actionLabel: ui("Reba konti", "Shop settings"),
      onAction: () => navigate("/settings"),
      icon: Sparkles,
    },
    {
      id: "inventory",
      done: hasInventory,
      title: ui("Ongeraho ibicuruzwa", "Add your products"),
      doneTitle: ui("Ibicuruzwa", "Products"),
      desc: ui(
        "Kimwe kimwe cyangwa uzane dosiye.",
        "One by one, or import a file."
      ),
      actionLabel: ui("Fungura ububiko", "Add stock"),
      onAction: () => navigate("/inventory"),
      secondaryLabel: ui("Zana CSV/Excel", "Import file"),
      onSecondary: () => navigate("/import-inventory"),
      icon: Package,
    },
    {
      id: "sale",
      done: hasSales,
      title: ui("Kora igurisha rya mbere", "Make your first sale"),
      doneTitle: ui("Igurisha rya mbere", "First sale"),
      desc: ui(
        "Cash, MoMo cyangwa Ideni — resi ihita iboneka.",
        "Cash, MoMo or credit — the receipt is instant."
      ),
      actionLabel: ui("Gurisha", "New sale"),
      onAction: () => navigate("/new-sale"),
      icon: ShoppingCart,
    },
    {
      id: "staff",
      done: hasStaff,
      title: ui("Ongeraho abakozi", "Add cashiers"),
      doneTitle: ui("Abakozi", "Cashiers"),
      desc: ui(
        "Bacuruza gusa — ibindi bikomeza kuba ibyawe.",
        "They sell; stock and settings stay yours."
      ),
      actionLabel: ui("Abakozi", "Manage staff"),
      onAction: () => navigate("/staff"),
      icon: Users,
    },
  ];

  const completedCount = steps.filter((s) => s.done).length;
  const allCoreDone = hasInventory && hasSales;

  if (dismissed || (allCoreDone && hasStaff)) {
    return null;
  }

  const handleDismiss = () => {
    dismissOnboarding(shopKey);
    setDismissed(true);
  };

  // One thing at a time: only the next open step is shown.
  const next = steps.find((step) => !step.done);
  if (!next) return null;
  const NextIcon = next.icon;

  return (
    <section
      aria-label={ui("Intambwe zo gutangira", "Getting started")}
      className="sella-group sella-card-enter !border-primary/20"
    >
      <div className="flex items-center gap-3 px-3.5 py-3">
        <span className="sella-row-icon">
          <NextIcon size={17} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="sella-overline !text-primary whitespace-nowrap">
            {ui(`Gutangira · ${completedCount}/${steps.length}`, `Setup · ${completedCount}/${steps.length}`)}
          </p>
          <p className="sella-card-title line-clamp-2 break-words">{next.title}</p>
        </div>
        <button
          type="button"
          onClick={next.onAction}
          className="!min-h-9 h-9 shrink-0 inline-flex items-center gap-1 rounded-xl bg-primary px-3 text-xs font-semibold text-primary-foreground active:scale-95"
        >
          <span className="max-w-[6.5rem] truncate">{next.actionLabel}</span>
          <ArrowRight size={13} />
        </button>
        <button
          type="button"
          onClick={handleDismiss}
          className="-mr-1.5 !min-h-9 h-9 w-8 shrink-0 rounded-lg text-muted-foreground inline-flex items-center justify-center"
          aria-label={ui("Hisha", "Hide setup")}
        >
          <X size={16} />
        </button>
      </div>
      <div className="h-[3px] w-full bg-muted" aria-hidden>
        <div
          className="h-full bg-primary transition-all duration-300"
          style={{ width: `${Math.round((completedCount / steps.length) * 100)}%` }}
        />
      </div>
    </section>
  );
}
