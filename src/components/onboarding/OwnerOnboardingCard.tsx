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
      desc: shopCode
        ? ui(
            `Shop Code yawe ni ${shopCode} — uyibike yo guha abakozi.`,
            `Your Shop Code is ${shopCode} — keep it for inviting cashiers.`
          )
        : ui("Umwirondoro w'iduka urabitswe.", "Your business details are saved."),
      actionLabel: ui("Reba konti", "Shop settings"),
      onAction: () => navigate("/settings"),
      icon: Sparkles,
    },
    {
      id: "inventory",
      done: hasInventory,
      title: ui("Ongeraho igicuruzwa cya mbere & stock", "Add your first product & opening stock"),
      desc: ui(
        "Shyiramo ibicuruzwa kimwe kimwe cyangwa uzane dosiye ya CSV/Excel.",
        "Add items individually or import a CSV/Excel catalog."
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
      title: ui("Kora igurisha rya mbere & resi", "Complete your first sale & receipt"),
      desc: ui(
        "Hitamo Cash, MoMo cyangwa Ideni, uhite ukurura PDF cyangwa wohereze kuri WhatsApp.",
        "Record Cash, MoMo, or Credit (Ideni), then download or share the PDF receipt."
      ),
      actionLabel: ui("Gurisha", "New sale"),
      onAction: () => navigate("/new-sale"),
      icon: ShoppingCart,
    },
    {
      id: "staff",
      done: hasStaff,
      title: ui("Ongeraho umukozi & PIN ye (si ngombwa)", "Invite staff with a 4-digit PIN (optional)"),
      desc: ui(
        "Abakozi bacuruza kuri POS gusa — ibiciro byo kurangura n'igenamiterere birinzwe.",
        "Cashiers use POS & debt repayments — stock edits and settings stay owner-only."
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
      className="glass-card rounded-3xl p-4 sm:p-5 border border-primary/20 space-y-4 sella-card-enter"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-primary bg-primary/10 px-2.5 py-0.5 rounded-full">
            <span>
              {ui(
                `Gutangira · ${completedCount}/${steps.length}`,
                `Quick Setup · ${completedCount}/${steps.length}`
              )}
            </span>
          </div>
          <h2 className="text-base font-bold text-foreground">
            {ui("Tangira gukoresha Sella mu minota 2", "Set up your shop in 2 minutes")}
          </h2>
          <p className="text-xs text-muted-foreground">
            {ui(
              "Kurikira izi ntambwe cyangwa uzihishe igihe ushakiye.",
              "Follow these steps to get selling right away, or skip anytime."
            )}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {shopCode && (
            <button
              type="button"
              onClick={() => void copyCode()}
              className="min-h-10 px-2.5 rounded-xl border border-border bg-card text-xs font-mono font-bold text-primary inline-flex items-center gap-1 hover:bg-muted/50"
              title={ui("Koporora Shop Code", "Copy Shop Code")}
            >
              <span>{shopCode}</span>
              {copiedCode ? <Check size={12} className="text-emerald-600" /> : <Copy size={12} />}
            </button>
          )}
          <button
            type="button"
            onClick={handleDismiss}
            className="min-h-10 min-w-10 rounded-xl border border-border bg-card/80 text-muted-foreground hover:text-foreground inline-flex items-center justify-center"
            aria-label={ui("Hisha ubufasha bwo gutangira", "Hide setup guide")}
            title={ui("Hisha", "Skip setup")}
          >
            <X size={16} />
          </button>
        </div>
      </div>

      {/* Progress bar */}
      <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
        <div
          className="h-full bg-primary transition-all duration-300"
          style={{ width: `${Math.round((completedCount / steps.length) * 100)}%` }}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {steps.map((step) => (
          <div
            key={step.id}
            className={cn(
              "rounded-2xl border p-3 transition-colors flex flex-col justify-between gap-2.5",
              step.done
                ? "border-emerald-200/80 dark:border-emerald-500/25 bg-emerald-50/50 dark:bg-emerald-500/10"
                : "border-border bg-card/90"
            )}
          >
            <div className="flex items-start gap-2.5">
              {step.done ? (
                <CheckCircle2 size={18} className="text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <Circle size={18} className="text-muted-foreground shrink-0 mt-0.5" />
              )}
              <div className="min-w-0">
                <p className="text-xs font-bold text-foreground leading-snug">{step.title}</p>
                <p className="text-[11px] text-muted-foreground mt-0.5 leading-relaxed">
                  {step.desc}
                </p>
              </div>
            </div>

            {!step.done && (
              <div className="flex flex-wrap items-center gap-2 pl-6">
                <button
                  type="button"
                  onClick={step.onAction}
                  className="inline-flex min-h-9 items-center gap-1 rounded-xl bg-primary px-3 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
                >
                  <span>{step.actionLabel}</span>
                  <ArrowRight size={12} />
                </button>
                {step.secondaryLabel && step.onSecondary && (
                  <button
                    type="button"
                    onClick={step.onSecondary}
                    className="inline-flex min-h-9 items-center rounded-xl border border-border bg-background px-2.5 text-xs font-semibold text-foreground hover:bg-muted"
                  >
                    {step.secondaryLabel}
                  </button>
                )}
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-muted-foreground">
        <button
          type="button"
          onClick={() => navigate("/docs")}
          className="inline-flex items-center gap-1.5 font-semibold text-primary hover:underline min-h-9"
        >
          <BookOpen size={13} />
          <span>{ui("Soma amabwiriza yose ya Sella", "Read full Sella self-service guide")}</span>
        </button>
        <button
          type="button"
          onClick={handleDismiss}
          className="text-xs text-muted-foreground hover:text-foreground underline min-h-9"
        >
          {ui("Hisha iki gice", "Hide guide")}
        </button>
      </div>
    </section>
  );
}
