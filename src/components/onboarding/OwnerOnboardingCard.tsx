import { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  CheckCircle2,
  Circle,
  Copy,
  Check,
  Package,
  ShoppingCart,
  Users,
  BookOpen,
  X,
  ArrowRight,
  Sparkles,
} from "lucide-react";
import { ui } from "@/lib/uiLang";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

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
  const [copiedCode, setCopiedCode] = useState(false);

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
      title: ui("Ongeraho abakozi (si ngombwa)", "Add cashiers (optional)"),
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

  const copyCode = async () => {
    if (!shopCode) return;
    try {
      await navigator.clipboard.writeText(shopCode);
      setCopiedCode(true);
      toast.success(ui("Shop Code yakoporowe!", "Shop Code copied!"));
      window.setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      /* ignore */
    }
  };

  return (
    <section
      aria-label={ui("Intambwe zo gutangira", "Getting started checklist")}
      className="sella-group sella-card-enter !border-primary/20"
    >
      <div className="space-y-2.5 px-3.5 pb-3 pt-3">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="sella-overline !text-primary">
              {ui(
                `Gutangira · ${completedCount}/${steps.length}`,
                `Quick setup · ${completedCount}/${steps.length}`
              )}
            </p>
            <h2 className="sella-section-title mt-0.5">
              {ui("Tangira mu minota 2", "Set up in 2 minutes")}
            </h2>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {shopCode && (
              <button
                type="button"
                onClick={() => void copyCode()}
                className="!min-h-8 h-8 px-2 rounded-lg bg-muted text-[11px] font-mono font-semibold text-primary hidden min-[360px]:inline-flex items-center gap-1"
                title={ui("Koporora Shop Code", "Copy Shop Code")}
              >
                <span>{shopCode}</span>
                {copiedCode ? <Check size={12} className="text-emerald-600" /> : <Copy size={12} />}
              </button>
            )}
            <button
              type="button"
              onClick={handleDismiss}
              className="!min-h-8 h-8 w-8 rounded-lg text-muted-foreground hover:text-foreground inline-flex items-center justify-center"
              aria-label={ui("Hisha ubufasha bwo gutangira", "Hide setup guide")}
              title={ui("Hisha", "Skip setup")}
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Progress bar */}
        <div className="h-1 w-full rounded-full bg-muted overflow-hidden">
          <div
            className="h-full bg-primary transition-all duration-300"
            style={{ width: `${Math.round((completedCount / steps.length) * 100)}%` }}
          />
        </div>

        {/* Finished steps: one quiet line, so the open step stands out */}
        {completedCount > 0 && (
          <ul className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
            {steps
              .filter((step) => step.done)
              .map((step) => (
                <li key={step.id} className="inline-flex items-center gap-1">
                  <CheckCircle2 size={13} className="shrink-0 text-emerald-600" />
                  {step.doneTitle}
                </li>
              ))}
          </ul>
        )}
      </div>

      {steps
        .filter((step) => !step.done)
        .map((step) => (
          <div key={step.id} className="flex items-start gap-2.5 px-3.5 py-3">
            <Circle size={16} className="text-muted-foreground/70 shrink-0 mt-0.5" />
            <div className="min-w-0 flex-1">
              <p className="sella-card-title !text-[13px]">{step.title}</p>
              <p className="sella-caption mt-0.5">{step.desc}</p>
              {step.secondaryLabel && step.onSecondary && (
                <button
                  type="button"
                  onClick={step.onSecondary}
                  className="!min-h-7 mt-1 text-xs font-medium text-primary"
                >
                  {step.secondaryLabel}
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={step.onAction}
              className="!min-h-8 h-8 shrink-0 inline-flex items-center gap-1 rounded-lg bg-primary px-2.5 text-xs font-medium text-primary-foreground hover:bg-primary/90"
            >
              <span className="max-w-[7.5rem] truncate">{step.actionLabel}</span>
              <ArrowRight size={12} />
            </button>
          </div>
        ))}

      <button
        type="button"
        onClick={() => navigate("/docs")}
        className="flex w-full items-center gap-1.5 px-3.5 !min-h-10 text-xs font-medium text-primary"
      >
        <BookOpen size={13} />
        <span>{ui("Ubufasha", "Help guide")}</span>
      </button>
    </section>
  );
}
