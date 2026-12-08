import { useEffect, useState, useCallback } from "react";
import { visibleEmail } from "@/lib/shopIdentity";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { signInPath } from "@/lib/checkoutIntent";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { isNativeApp } from "@/lib/platform";
import { accessLabel, hasProFeatures, hasWriteAccess } from "@/lib/entitlements";
import { BillingDocumentsSection } from "@/components/billing/BillingDocumentsSection";
import { SubscriptionDocumentsSuccess } from "@/components/billing/SubscriptionDocumentsSuccess";
import { AccountStatusModal } from "@/components/AccountStatusModal";
import { AccountHeader } from "@/components/account/AccountHeader";
import { WebMomoCheckout } from "@/components/payments/WebMomoCheckout";
import { notify } from "@/lib/notify";
import { ui } from "@/lib/uiLang";

export default function BillingPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  // Set by checkout once the server confirms a payment (see WebMomoCheckout).
  const paidPaymentId = params.get("paid");
  const { user, profile, subscription, refreshSubscription, mode } = useAuth();
  const returnPath = signInPath({
    product: params.get("product") === "pro" ? "pro" : "normal",
    interval: params.get("interval") === "annual" ? "annual" : "monthly",
  });

  // Mobile wrapper isolation
  const isWrapper = isNativeApp();
  const [modalOpen, setModalOpen] = useState(isWrapper);

  // Bumped to reload the billing history after "Refresh status" or a confirmed payment.
  const [historyKey, setHistoryKey] = useState(0);

  const isPro = hasProFeatures(subscription);
  const isEntitled = hasWriteAccess(subscription);
  const statusDescription = accessLabel(subscription);

  // A payment confirmed on this page must show up in the history below.
  const reloadHistory = useCallback(() => setHistoryKey((k) => k + 1), []);

  const showHistory = useCallback(() => {
    if (paidPaymentId) {
      const next = new URLSearchParams(params);
      next.delete("paid");
      setParams(next, { replace: true });
    }
    window.setTimeout(() => {
      document.getElementById("billing-history")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 50);
  }, [paidPaymentId, params, setParams]);

  // Phone apps show the plan status only; they never say where or how to pay.
  if (isWrapper) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <AccountStatusModal
          open={modalOpen}
          onClose={() => {
            setModalOpen(false);
            navigate("/dashboard");
          }}
          featureName="Sella Pro"
        />
        <div className="text-center space-y-3 max-w-sm">
          <p className="text-sm text-muted-foreground">
            {ui(
              "Reba uko ifatabuguzi ry'iri duka rihagaze.",
              "See the status of this shop's plan."
            )}
          </p>
          <Button
            type="button"
            onClick={() => setModalOpen(true)}
            className="bg-primary text-primary-foreground"
          >
            {ui("Reba imiterere ya konti", "Check Account Status")}
          </Button>
        </div>
      </div>
    );
  }

  const shopName =
    profile && "business_name" in profile && profile.business_name
      ? String(profile.business_name)
      : "My Shop";
  const shopCode =
    profile && "shop_code" in profile && profile.shop_code
      ? String(profile.shop_code)
      : null;
  const userEmail =
    visibleEmail(user?.email || (profile && "email" in profile ? (profile.email as string | null) : null)) || "—";

  return (
    <div className="min-h-screen bg-background text-foreground font-sans selection:bg-primary selection:text-primary-foreground">
      {/* Top Header */}
      <AccountHeader
        title={ui("Kwishyura n'ifatabuguzi", "Billing and subscription")}
        right={
          userEmail ? (
            <span className="hidden sm:inline font-semibold text-foreground bg-background px-2.5 py-1 rounded-md border border-border max-w-[14rem] truncate">
              {userEmail}
            </span>
          ) : null
        }
      />

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-8">
        {!user && !profile && (
          <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-blue-950">
            <div>
              <strong className="font-bold">{ui("Uri umucuruzi ku telefone?", "Existing merchant on mobile?")}</strong>{" "}
              {ui(
                "Injira ukoresheje telefone cyangwa email kugira ngo kwishyura bihuza n'iduka ryawe.",
                "Sign in with your phone number or email so your upgrade syncs to your shop."
              )}
            </div>
            <Link
              to={returnPath}
              className="px-4 py-2 bg-primary hover:bg-primary/90 text-primary-foreground font-semibold rounded-lg shrink-0 shadow-xs"
            >
              {ui("Injira mu iduka", "Sign In to Your Shop")}
            </Link>
          </div>
        )}

        {/* Account Status Card */}
        <section className="bg-card rounded-2xl border border-border p-4 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <h1 className="text-xl font-bold tracking-tight text-foreground min-w-0 break-words">{shopName}</h1>
              {shopCode && (
                <span className="text-xs font-mono whitespace-nowrap bg-background border border-border px-2 py-0.5 rounded text-muted-foreground">
                  {shopCode}
                </span>
              )}
            </div>
            <p className="text-sm text-muted-foreground">
              {ui("Imeyili yanditse:", "Registered email:")} <strong className="text-foreground">{userEmail}</strong>
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
            <div className="p-3 bg-background rounded-xl border border-border space-y-0.5 text-left">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {ui("Imiterere", "Current Status")}
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={`w-2 h-2 rounded-full ${
                    isPro ? "bg-emerald-500" : isEntitled ? "bg-amber-500" : "bg-red-500"
                  }`}
                />
                <span className="text-sm font-bold text-foreground">
                  {isPro
                    ? ui("Umukiriya wa Pro", "Pro Member")
                    : isEntitled
                      ? ui("Trial iracyakora", "Free Plan (Active Trial)")
                      : ui("Umwihariko warangiye", "Plan Expired")}
                </span>
              </div>
              <div className="text-xs text-muted-foreground">{statusDescription}</div>
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={async () => {
                await refreshSubscription();
                setHistoryKey((k) => k + 1);
                notify.success(ui("Imiterere ya konti yavuguruwe", "Account status refreshed"));
              }}
              className="h-10 text-xs border-border bg-card hover:bg-background text-foreground"
            >
              <RefreshCw size={14} className="mr-1.5" />
              {ui("Ongera usuzume", "Refresh Status")}
            </Button>
          </div>
        </section>

        {paidPaymentId && mode === "cloud" ? (
          <SubscriptionDocumentsSuccess
            paymentId={paidPaymentId}
            onViewHistory={showHistory}
            onDashboard={() => navigate("/dashboard")}
            onConfirmed={reloadHistory}
          />
        ) : (
          <WebMomoCheckout />
        )}

        {mode === "cloud" && (
          <div className="bg-card rounded-2xl border border-border p-4 sm:p-6 shadow-xs">
            <BillingDocumentsSection key={historyKey} id="billing-history" />
          </div>
        )}
      </main>
    </div>
  );
}
