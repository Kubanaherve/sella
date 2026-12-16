import { useState, useCallback, useEffect } from "react";
import { RefreshCw, Lock } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { accessLabel, hasWriteAccess } from "@/lib/entitlements";
import { useAppLanguage } from "@/i18n/useAppLanguage";
import { notify } from "@/lib/notify";
import { ui } from "@/lib/uiLang";
import { hapticLight } from "@/lib/haptics";
import { isNativeApp } from "@/lib/platform";

export interface AccountStatusModalProps {
  open: boolean;
  onClose: () => void;
  featureName?: string;
  actionRequired?: boolean;
}

/**
 * Plan status inside the phone apps.
 *
 * The iOS and Android apps sell nothing. Apple (3.1.1, 3.1.3(f)) and Google
 * Play (Payments policy) do not allow an app to point people to another way
 * of paying, so this window shows the plan status and a refresh, and never
 * says where or how to pay: no prices, links, web addresses or payment methods.
 */
export function AccountStatusModal({
  open,
  onClose,
}: AccountStatusModalProps) {
  const { subscription, refreshSubscription, profile } = useAuth();
  const lang = useAppLanguage();
  const rw = lang === "rw";
  const [isRefreshing, setIsRefreshing] = useState(false);
  const statusText = accessLabel(subscription);
  // The website may link to checkout; the phone apps never do.
  const web = !isNativeApp();

  const shopName =
    profile && "business_name" in profile && profile.business_name
      ? String(profile.business_name)
      : null;

  const handleRefresh = useCallback(async () => {
    setIsRefreshing(true);
    void hapticLight();
    try {
      await refreshSubscription();
      notify.success(ui("Imiterere ya konti yavuguruwe", "Account status updated"));
    } catch {
      notify.error(ui("Ntibashoboye kugera kuri seriveri y'iyanama", "Unable to reach authentication server"));
    } finally {
      setIsRefreshing(false);
    }
  }, [refreshSubscription]);

  return (
    <Dialog open={open} onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent className="sm:max-w-[420px] p-0 overflow-hidden border border-border bg-card shadow-none rounded-2xl">
        {/* Top Minimalist Brand Banner */}
        <div className="p-6 pb-4 border-b border-neutral-100 dark:border-neutral-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border border-border bg-background text-foreground">
              <Lock className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <DialogTitle className="text-base font-semibold tracking-tight text-foreground">
                {rw ? "Ifatabuguzi rya Sella" : "Sella plan"}
              </DialogTitle>
              <DialogDescription className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5 truncate">
                {shopName || "Shop account"}
              </DialogDescription>
            </div>
          </div>
        </div>

        {/* Content Body */}
        <div className="p-6 pt-4 space-y-4 text-left">
          {/* Status Badge Block */}
          <div className="p-3.5 rounded-xl border border-neutral-200/80 dark:border-neutral-800 bg-neutral-50/70 dark:bg-neutral-800/40 flex items-center justify-between gap-3">
            <span className="text-xs font-medium text-muted-foreground">{rw ? "Uko konti ihagaze" : "Account status"}</span>
            <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full border border-border text-foreground">
              {statusText}
            </span>
          </div>

          {web ? (
            <p className="text-sm leading-relaxed text-foreground">
              {rw
                ? "Ongera ifatabuguzi kugira ngo ukomeze kwandika ibicuruzwa n'ububiko."
                : "Renew the plan to keep recording sales and stock."}
            </p>
          ) : (
            <p className="text-sm leading-relaxed text-foreground">
              {rw
                ? "Iyo ifatabuguzi ry'iri duka ryongerewe, iduka rihita rifunguka kuri iyi telefone. Kanda \"Reba uko bihagaze\" kugira ngo bivugururwe ubu."
                : "When this shop's plan is renewed, the shop unlocks on this phone. Tap Check status to update it now."}
            </p>
          )}
        </div>

        {/* Modal Actions */}
        <div className="p-4 bg-neutral-50/80 dark:bg-neutral-800/30 border-t border-neutral-100 dark:border-neutral-800 flex items-center justify-end gap-2.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleRefresh}
            disabled={isRefreshing}
            className="text-xs min-h-11 gap-1.5 border-border"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin" : ""}`}
            />
            {isRefreshing ? (rw ? "Tegereza…" : "Checking…") : rw ? "Reba uko bihagaze" : "Check status"}
          </Button>

          {web ? (
            <Button asChild size="sm" className="text-xs min-h-11 px-4 font-semibold">
              <a href="/subscribe">{rw ? "Ongera ifatabuguzi" : "Renew plan"}</a>
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              onClick={onClose}
              className="text-xs min-h-11 px-4 font-semibold"
            >
              {rw ? "Funga" : "Done"}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
