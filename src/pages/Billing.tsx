import { useEffect, useState, useCallback } from "react";
import { visibleEmail } from "@/lib/shopIdentity";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { signInPath } from "@/lib/checkoutIntent";
import { RefreshCw, Download, Loader2, ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { isNativeApp } from "@/lib/platform";
import { formatRwf } from "@/lib/plans";
import { accessLabel, hasProFeatures, hasWriteAccess } from "@/lib/entitlements";
import { listMyPayments, type BillingHistoryRow } from "@/services/billing";
import { downloadInvoicePdf } from "@/lib/invoicePdf";
import { buildSubscriptionReceipt } from "@/lib/subscriptionReceipt";
import { AccountStatusModal } from "@/components/AccountStatusModal";
import { AccountHeader } from "@/components/account/AccountHeader";
import { WebMomoCheckout } from "@/components/payments/WebMomoCheckout";
import { notify } from "@/lib/notify";
import { ui } from "@/lib/uiLang";
import { getAppLanguage } from "@/lib/appLanguage";

function dateLocale(): string {
  return getAppLanguage() === "en" ? "en-GB" : "fr-RW";
}

function paymentStatusLabel(status: string): { label: string; className: string } {
  if (status === "completed")
    return { label: ui("Byishyuwe", "Paid"), className: "bg-emerald-50 text-emerald-800 border-emerald-200" };
  if (status === "pending")
    return { label: ui("Bitegerejwe", "Pending"), className: "bg-amber-50 text-amber-800 border-amber-200" };
  return { label: ui("Byanze", "Failed"), className: "bg-red-50 text-red-800 border-red-200" };
}

export default function BillingPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { user, profile, subscription, refreshSubscription, mode } = useAuth();
  const returnPath = signInPath({
    product: params.get("product") === "pro" ? "pro" : "normal",
    interval: params.get("interval") === "annual" ? "annual" : "monthly",
  });

  // Mobile wrapper isolation
  const isWrapper = isNativeApp();
  const [modalOpen, setModalOpen] = useState(isWrapper);

  // Subscription history
  const [payments, setPayments] = useState<BillingHistoryRow[] | null>(null);
  const [loadingPayments, setLoadingPayments] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const isPro = hasProFeatures(subscription);
  const isEntitled = hasWriteAccess(subscription);
  const statusDescription = accessLabel(subscription);

  const loadHistory = useCallback(async () => {
    if (mode !== "cloud") return;
    setLoadingPayments(true);
    try {
      const data = await listMyPayments();
      setPayments(data);
    } catch {
      /* ignore */
    } finally {
      setLoadingPayments(false);
    }
  }, [mode]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const handleDownloadReceipt = async (row: BillingHistoryRow) => {
    if (downloadingId) return;
    setDownloadingId(row.id);
    try {
      const shopName =
        (profile && "business_name" in profile && profile.business_name) || "Valued Merchant";
      const ownerName =
        (profile && "owner_name" in profile && profile.owner_name) || "";
      const shopPhone =
        (profile && "phone" in profile && profile.phone) || "";

      await downloadInvoicePdf(
        buildSubscriptionReceipt(row, { shopName, ownerName, phone: shopPhone }, getAppLanguage() === "en" ? "en" : "rw")
      );
      notify.success(ui("Inyemezabuguzi yamanitswe", "Electronic receipt downloaded"));
    } catch {
      notify.error(ui("Ntibashoboye gutegura PDF y'inyemezabuguzi", "Failed to generate receipt PDF"));
    } finally {
      setDownloadingId(null);
    }
  };

  // If inside mobile wrapper, strictly show Store-Compliant Isolation modal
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
              "Kwishyura n'ubwiyunge ku telefone bikorwa mu buryo bwizewe ukoresheje umurongo w'urubuga (sella.app).",
              "Subscription changes for the mobile app are managed securely in your browser (sella.app). No in-app purchase here."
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
        <section className="bg-card rounded-2xl border border-border p-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-6">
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
                void loadHistory();
                notify.success(ui("Imiterere ya konti yavuguruwe", "Account status refreshed"));
              }}
              className="h-10 text-xs border-border bg-card hover:bg-background text-foreground"
            >
              <RefreshCw size={14} className="mr-1.5" />
              {ui("Ongera usuzume", "Refresh Status")}
            </Button>
          </div>
        </section>

        <WebMomoCheckout />

        {/* Subscription payment history: a stacked list reads well at phone width. */}
        <section className="bg-card rounded-2xl border border-border p-4 sm:p-6 shadow-xs space-y-3">
          <div className="pb-3 border-b border-border">
            <h2 className="text-base font-bold text-foreground">
              {ui("Amateka yo kwishyura ifatabuguzi", "Subscription payment history")}
            </h2>
            <p className="text-xs text-muted-foreground">
              {ui(
                "Ubwishyu bwose bwa Sella bwakozwe n'iri duka.",
                "Every Sella payment made for this shop."
              )}
            </p>
          </div>

          {loadingPayments ? (
            <div className="py-8 text-center text-xs text-muted-foreground flex items-center justify-center gap-2" role="status">
              <Loader2 size={16} className="animate-spin" aria-hidden="true" />
              <span>{ui("Birimo gufungura…", "Loading payment history…")}</span>
            </div>
          ) : !payments || payments.length === 0 ? (
            <div className="py-8 text-center text-xs text-muted-foreground">
              {ui(
                "Nta bwishyu burabaho. Nyuma yo kwishyura, referansi yabwo izagaragara hano.",
                "No payments yet. After you pay, the reference will appear here."
              )}
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {payments.map((p) => {
                const status = paymentStatusLabel(p.status);
                return (
                  <li key={p.id} className="py-3 flex items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-3">
                        <p className="text-sm font-semibold text-foreground tabular-nums">
                          {formatRwf(p.amount)}
                        </p>
                        <p className="text-xs text-muted-foreground shrink-0">
                          {new Date(p.created_at).toLocaleDateString(dateLocale(), {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                          })}
                        </p>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
                        <span className="uppercase">{p.payment_method.replace(/_/g, " ")}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono break-all">{p.reference_id || p.id.slice(0, 8)}</span>
                        <span
                          className={`px-2 py-0.5 rounded-full font-semibold border ${status.className}`}
                        >
                          {status.label}
                        </span>
                      </div>
                    </div>
                    {p.status === "completed" && (
                      <button
                        type="button"
                        onClick={() => handleDownloadReceipt(p)}
                        disabled={downloadingId === p.id}
                        className="shrink-0 min-h-11 min-w-11 px-3 inline-flex items-center justify-center gap-1 rounded-xl border border-border text-xs font-semibold text-foreground hover:bg-background"
                        aria-label={ui("Kurura inyemezabwishyu", "Download receipt")}
                      >
                        {downloadingId === p.id ? (
                          <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                        ) : (
                          <Download size={14} aria-hidden="true" />
                        )}
                        <span>PDF</span>
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}
