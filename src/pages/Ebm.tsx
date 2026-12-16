import { lazy, Suspense, useMemo, useState } from "react";
import { BarChart3, Building2, Eye, GraduationCap, Mail, MessageCircle, Receipt, ShieldAlert, ShieldCheck, Truck } from "lucide-react";
import { COMPANY } from "@/lib/company";
import { PageHeader } from "@/components/PageHeader";
import { useAuth } from "@/contexts/AuthContext";
import { useCashierMode } from "@/hooks/useCashierMode";
import { useFiscalStatus } from "@/hooks/useFiscal";
import { useEbmPrefs } from "@/hooks/useEbmPrefs";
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

            {isOwner ? <EbmModeCard /> : null}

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

/** Owner's choice: sign every sale with RRA, or only when the customer asks for an EBM receipt. */
function EbmModeCard() {
  const { prefs, save } = useEbmPrefs();
  const options = [
    {
      key: "always" as const,
      rw: "Buri gurisha",
      en: "Every sale",
      hintRw: "Ku maduka yanditse kuri TVA: buri gurisha risinywa na RRA.",
      hintEn: "For VAT-registered shops: RRA signs every sale.",
    },
    {
      key: "ask" as const,
      rw: "Iyo umukiriya ayisabye",
      en: "Only when the customer asks",
      hintRw: "Mu kugurisha hagaragara \"EBM?\"; ni ho gusa isinywa.",
      hintEn: "The sale asks \"EBM?\"; only then is it signed.",
    },
  ];
  return (
    <section className="rounded-2xl border border-border bg-card p-3.5">
      <h2 className="text-[13.5px] font-semibold">{ui("Ni ryari fagitire ya EBM itangwa?", "When is an EBM receipt given?")}</h2>
      <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
        {options.map((o) => (
          <button
            key={o.key}
            type="button"
            aria-pressed={prefs.mode === o.key}
            onClick={() => save({ ...prefs, mode: o.key })}
            className={cn(
              "rounded-xl border p-3 text-left transition-colors",
              prefs.mode === o.key ? "border-primary bg-primary/5" : "border-border hover:bg-muted/50",
            )}
          >
            <span className="block text-[13px] font-semibold">{ui(o.rw, o.en)}</span>
            <span className="mt-0.5 block text-[12px] text-muted-foreground">{ui(o.hintRw, o.hintEn)}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

function NotActive({ configured }: { configured: boolean }) {
  const message = encodeURIComponent(
    ui(
      "Muraho Sella, ndashaka gufungura EBM ya RRA ku iduka ryanjye. TIN: ___ · Branch ID: ___ · Nimero y'igikoresho (serial): ___",
      "Hello Sella, I would like to activate RRA EBM for my shop. TIN: ___ · Branch ID: ___ · Device serial: ___",
    ),
  );
  const waNumber = COMPANY.phone.replace(/\D/g, "");
  const steps: Array<[string, string]> = [
    [
      "Saba RRA kwandikisha iduka kuri EBM (VSDC). Uzahabwa TIN, Branch ID na nimero y'igikoresho (serial).",
      "Ask RRA to register your shop for EBM (VSDC). You will receive your TIN, Branch ID and a device serial number.",
    ],
    [
      "Twoherereze ayo makuru kuri WhatsApp cyangwa imeyili. Ntukoherereze undi muntu urufunguzo rwa EBM (cmcKey).",
      "Send those details to Sella by WhatsApp or email. Never share the EBM key (cmcKey) with anyone else.",
    ],
    [
      "Sella ifatanya na RRA gutangiza igikoresho. Iyo birangiye, iyi paji irafunguka kandi buri resi isinywa na RRA.",
      "Sella initialises the device with RRA. When it is done, this page opens and every receipt is signed by RRA.",
    ],
  ];
  return (
    <div className="space-y-3">
      <div role="status" className="rounded-2xl border border-emerald-500/25 bg-emerald-500/10 p-4 text-sm">
        <p className="flex items-center gap-2 font-semibold text-foreground">
          <ShieldCheck size={17} className="text-emerald-600" aria-hidden />
          {ui("EBM si itegeko kugira ngo ukoreshe Sella", "EBM is optional in Sella")}
        </p>
        <p className="mt-1.5 text-muted-foreground">
          {ui(
            "Kugurisha, resi, sitoki n'amadeni byose bikora nta EBM. Resi zisanzwe zisigaramo umwanya wa RRA urimo ubusa kugeza EBM ikora.",
            "Sales, receipts, stock and credit all work without EBM. Ordinary receipts keep an empty RRA box until EBM is active.",
          )}
        </p>
      </div>

      <section className="rounded-2xl border border-border bg-card p-4 text-sm" aria-labelledby="ebm-setup">
        <h2 id="ebm-setup" className="flex items-center gap-2 font-semibold text-foreground">
          <ShieldAlert size={17} className="text-amber-600" aria-hidden />
          {configured
            ? ui("EBM yawe iri gutangizwa", "Your EBM is being set up")
            : ui("Niba RRA igusaba EBM", "If RRA requires EBM for your shop")}
        </h2>
        {configured ? (
          <p className="mt-1.5 text-muted-foreground">
            {ui(
              "Twakiriye amakuru y'igikoresho cyawe. Iyi paji irafunguka igihe RRA izaba yemeje igikoresho. Ntacyo ukeneye guhindura mu igurisha.",
              "We have your device details. This page opens as soon as RRA confirms the device. Nothing changes in how you sell meanwhile.",
            )}
          </p>
        ) : (
          <>
            <p className="mt-1.5 text-muted-foreground">
              {ui(
                "Amaduka yanditse ku musoro wa TVA (VAT) cyangwa yasabwe na RRA agomba gutanga resi za EBM. Dore uko bikorwa:",
                "Shops registered for VAT, or asked by RRA, must issue EBM receipts. Here is how to switch it on:",
              )}
            </p>
            <ol className="mt-3 space-y-2.5">
              {steps.map(([rw, en], i) => (
                <li key={i} className="flex gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">{i + 1}</span>
                  <span className="text-foreground/90">{ui(rw, en)}</span>
                </li>
              ))}
            </ol>
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              <a
                href={`https://wa.me/${waNumber}?text=${message}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#1FA855] px-4 text-sm font-semibold text-white"
              >
                <MessageCircle size={16} aria-hidden /> {ui("Saba gufungura kuri WhatsApp", "Request activation on WhatsApp")}
              </a>
              <a
                href={`mailto:${COMPANY.businessEmail}?subject=${encodeURIComponent("RRA EBM activation")}&body=${message}`}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border px-4 text-sm font-semibold text-foreground"
              >
                <Mail size={16} aria-hidden /> {ui("Ohereza imeyili", "Send an email")}
              </a>
            </div>
          </>
        )}
        <p className="mt-3 text-xs text-muted-foreground">
          {ui(
            "EBM ikenera konti yo kuri interineti. Kuri iyi telefone gusa (nta konti), Sella ikora nta EBM.",
            "EBM needs an online account. On a device-only shop, Sella works without EBM.",
          )}
        </p>
      </section>
    </div>
  );
}
