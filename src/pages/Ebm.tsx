import { lazy, Suspense, useMemo, useState } from "react";
import { BarChart3, Building2, Eye, GraduationCap, Receipt, ShieldAlert, ShieldCheck, Truck } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { useAuth } from "@/contexts/AuthContext";
import { useCashierMode } from "@/hooks/useCashierMode";
import { useFiscalStatus } from "@/hooks/useFiscal";
import { ui } from "@/lib/uiLang";
import { cn } from "@/lib/utils";
import { Busy } from "@/components/ebm/ebmShared";
import type { ShopIdentity } from "@/lib/ebmPrint";

const JournalTab = lazy(() => import("@/components/ebm/JournalTab").then((m) => ({ default: m.JournalTab })));
const PracticeTab = lazy(() => import("@/components/ebm/PracticeTab").then((m) => ({ default: m.PracticeTab })));
const ReportsTab = lazy(() => import("@/components/ebm/ReportsTab").then((m) => ({ default: m.ReportsTab })));
const SupplyTab = lazy(() => import("@/components/ebm/SupplyTab").then((m) => ({ default: m.SupplyTab })));
const ServicesTab = lazy(() => import("@/components/ebm/ServicesTab").then((m) => ({ default: m.ServicesTab })));
const AuditorTab = lazy(() => import("@/components/ebm/AuditorTab").then((m) => ({ default: m.AuditorTab })));

type TabKey = "journal" | "practice" | "reports" | "supply" | "services" | "auditor";

/** RRA EBM workspace: receipts journal, refunds, copies, training, proforma, reports, purchases, imports, auditor view. */
export default function EbmPage() {
  const { profile } = useAuth();
  const { isCashierMode } = useCashierMode();
  const { status, loading } = useFiscalStatus();
  const isOwner = !isCashierMode;
  const [tab, setTab] = useState<TabKey>("journal");
  const [reloadKey, setReloadKey] = useState(0);

  const shop: ShopIdentity = useMemo(
    () => ({
      name: status.tradeName || profile?.business_name || "Shop",
      phone: profile && "phone" in profile ? profile.phone : null,
      address: profile && "store_address" in profile ? ((profile as { store_address?: string | null }).store_address ?? null) : null,
    }),
    [profile, status.tradeName],
  );

  const tabs: { key: TabKey; icon: typeof Receipt; rw: string; en: string; hide?: boolean }[] = [
    { key: "journal", icon: Receipt, rw: "Resi", en: "Receipts" },
    { key: "practice", icon: GraduationCap, rw: "Imyitozo & Proforma", en: "Training & proforma" },
    { key: "reports", icon: BarChart3, rw: "Raporo X/Z/PLU", en: "X/Z/PLU reports" },
    { key: "supply", icon: Truck, rw: "Ibyaguzwe", en: "Purchases & imports", hide: !isOwner },
    { key: "services", icon: Building2, rw: "Serivisi za RRA", en: "RRA services" },
    { key: "auditor", icon: Eye, rw: "Umugenzuzi", en: "Auditor view", hide: !isOwner },
  ];

  return (
    <div className="min-h-dvh bg-background pb-24 lg:pb-8">
      <PageHeader title="RRA EBM" subtitle={ui("Resi za RRA, raporo n'igenzura", "RRA receipts, reports and audit")} />
      <div className="mx-auto w-full max-w-4xl space-y-3 px-4 pt-3">
        {loading ? (
          <Busy text={ui("Turimo kureba EBM…", "Checking the EBM…")} />
        ) : !status.active ? (
          <NotActive configured={status.configured} />
        ) : (
          <>
            <div className="flex items-center gap-2.5 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-sm">
              <ShieldCheck size={17} className="shrink-0 text-emerald-600" aria-hidden />
              <p className="min-w-0 truncate">
                <span className="font-semibold">{status.tradeName}</span>
                <span className="text-muted-foreground tabular-nums"> · TIN {status.tin} · SDC {status.sdcId ?? "—"} · MRC {status.mrcNo ?? "—"}</span>
                {status.environment === "sandbox" && <span className="ml-1.5 rounded bg-amber-500/20 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:text-amber-300">SANDBOX</span>}
              </p>
            </div>

            <nav className="-mx-4 overflow-x-auto px-4" aria-label={ui("Ibice bya EBM", "EBM sections")}>
              <div className="flex w-max gap-1.5 pb-1">
                {tabs
                  .filter((t) => !t.hide)
                  .map(({ key, icon: Icon, rw, en }) => (
                    <button
                      key={key}
                      type="button"
                      aria-current={tab === key ? "page" : undefined}
                      onClick={() => setTab(key)}
                      className={cn(
                        "inline-flex !min-h-10 h-10 items-center gap-2 rounded-xl border px-3.5 text-sm font-medium transition-colors",
                        tab === key ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground hover:text-foreground",
                      )}
                    >
                      <Icon size={15} aria-hidden /> {ui(rw, en)}
                    </button>
                  ))}
              </div>
            </nav>

            <Suspense fallback={<Busy text={ui("Biraza…", "Loading…")} />}>
              {tab === "journal" && <JournalTab shop={shop} isOwner={isOwner} reloadKey={reloadKey} />}
              {tab === "practice" && <PracticeTab shop={shop} onIssued={() => setReloadKey((k) => k + 1)} />}
              {tab === "reports" && <ReportsTab status={status} isOwner={isOwner} reloadKey={reloadKey} />}
              {tab === "supply" && <SupplyTab isOwner={isOwner} />}
              {tab === "services" && <ServicesTab isOwner={isOwner} />}
              {tab === "auditor" && <AuditorTab status={status} />}
            </Suspense>
          </>
        )}
      </div>
    </div>
  );
}

function NotActive({ configured }: { configured: boolean }) {
  return (
    <div role="status" className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm">
      <p className="flex items-center gap-2 font-semibold text-foreground">
        <ShieldAlert size={17} className="text-amber-600" aria-hidden />
        {configured ? ui("EBM ntirakora", "EBM is not active yet") : ui("Nta EBM ihujwe n'iri duka", "No EBM connected to this shop")}
      </p>
      <p className="mt-1.5 text-muted-foreground">
        {ui(
          "Resi za RRA, gusubiza (NR), kopi, imyitozo, proforma na raporo za X/Z/PLU bikora iyo igikoresho cya VSDC cy'iduka cyatangijwe na RRA. Konti yo kuri internet irakenewe.",
          "RRA receipts, refunds (NR), copies, training, proforma and the X/Z/PLU reports work once the shop's VSDC device has been initialised with RRA. An online account is needed.",
        )}
      </p>
    </div>
  );
}
