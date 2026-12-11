import { useState } from "react";
import { Trash2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { ShieldCheck, Clock3 } from "lucide-react";
import { useEbmPrefs } from "@/hooks/useEbmPrefs";
import { useFiscalStatus } from "@/hooks/useFiscal";
import { useAppLanguage } from "@/i18n/useAppLanguage";
import { ebmBuyerKey, removeBuyerTin, saveBuyerTin } from "@/lib/ebm";
import { notify } from "@/lib/notify";
import { cleanTin, isValidTin } from "@/lib/receiptBranding";
import { ui } from "@/lib/uiLang";

/** Settings: RRA EBM device status and the buyer TINs printed on fiscal receipts. */
export function EbmSettingsEditor() {
  useAppLanguage();
  const { prefs, save } = useEbmPrefs();
  const { status } = useFiscalStatus();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [tin, setTin] = useState("");

  const title = ui("RRA EBM — inyemezabuguzi za RRA", "RRA EBM — fiscal receipts");
  const env = status.environment === "production" ? ui("Ikora", "Production") : ui("Igerageza", "Sandbox");

  const buyers = Object.entries(prefs.buyers);

  const add = async () => {
    if (!isValidTin(tin) || !ebmBuyerKey(name, phone)) {
      notify.error(
        ui("Andika izina cyangwa telefone, na TIN y'imibare 9.", "Enter a name or phone, and a 9-digit TIN.")
      );
      return;
    }
    await save(saveBuyerTin(prefs, name || phone, phone, tin));
    setName("");
    setPhone("");
    setTin("");
    notify.success(ui("TIN yabitswe", "Buyer TIN saved"));
  };

  return (
    <section id="ebm" className="space-y-3" aria-labelledby="ebm-title">
      <h2 id="ebm-title" className="text-sm font-semibold text-foreground">
        {title}
      </h2>
      <div className="sella-list-card space-y-3 p-3.5 sm:p-4">
        {status.active ? (
          <>
            <div className="flex items-center gap-2">
              <ShieldCheck size={18} className="text-emerald-600" />
              <p className="text-sm font-semibold text-foreground">
                {ui("EBM irakora · buri gurisha risinywa na RRA", "EBM active · every sale is signed by RRA")}
              </p>
            </div>
            <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-sm">
              <dt className="text-muted-foreground">TIN</dt>
              <dd className="font-mono tabular-nums">{status.tin}</dd>
              <dt className="text-muted-foreground">{ui("Ishami", "Branch")}</dt>
              <dd className="font-mono">{status.bhfId}</dd>
              <dt className="text-muted-foreground">SDC ID</dt>
              <dd className="font-mono">{status.sdcId}</dd>
              <dt className="text-muted-foreground">MRC</dt>
              <dd className="font-mono">{status.mrcNo}</dd>
              <dt className="text-muted-foreground">{ui("Uburyo", "Mode")}</dt>
              <dd>{env}</dd>
            </dl>
          </>
        ) : (
          <>
            <div className="flex items-center gap-2">
              <Clock3 size={18} className="text-amber-600" />
              <p className="text-sm font-semibold text-foreground">
                {status.configured
                  ? ui("EBM yanditswe · itegereje gutangizwa na RRA", "EBM registered · waiting for RRA initialisation")
                  : ui("EBM irategurwa kuri iri duka", "EBM activation in progress for this shop")}
              </p>
            </div>
            <p className="text-sm text-muted-foreground">
              {ui(
                "SELLA ikorana na RRA EBM: buri gurisha risinywa na VSDC ya RRA mbere y'uko resi isohoka. Iyo RRA imaze gutanga TIN, ishami n'imashini by'iri duka, KUBANA Friend TECHNOLOGIES LTD irabishyiramo maze EBM igatangira ako kanya.",
                "SELLA works with RRA EBM: every sale is signed by the RRA VSDC before its receipt is issued. Once RRA issues this shop's TIN, branch and device details, KUBANA Friend TECHNOLOGIES LTD enters them and EBM starts immediately."
              )}
            </p>
          </>
        )}
      </div>

      <div className="sella-list-card space-y-3 p-3.5 sm:p-4">
        <p className="text-sm font-semibold text-foreground">
          {ui("TIN z'abaguzi zabitswe", "Saved buyer TINs")}
        </p>
        {buyers.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {ui("Nta TIN irabikwa. Izibikwa nyuma y'igurisha zizagaragara hano.", "None yet. TINs saved after a sale show up here.")}
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {buyers.map(([key, b]) => (
              <li key={key} className="flex min-h-11 items-center justify-between gap-3 py-1.5">
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-foreground">
                    {b.name || key.replace(/^[pn]:/, "")}
                  </span>
                  <span className="block text-xs text-muted-foreground tabular-nums">{b.tin}</span>
                </span>
                <button
                  type="button"
                  aria-label={ui("Siba", "Remove")}
                  onClick={() => void save(removeBuyerTin(prefs, key))}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-destructive"
                >
                  <Trash2 size={16} />
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <Field label={ui("Izina ry'umuguzi", "Buyer name")}>
            <Input
              value={name}
              maxLength={60}
              placeholder={ui("Andika izina ry'umuguzi", "Enter buyer's name")}
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          <Field label={ui("Telefone", "Phone")}>
            <Input
              value={phone}
              inputMode="tel"
              placeholder="0788 123 456"
              onChange={(e) => setPhone(e.target.value)}
            />
          </Field>
          <Field label={ui("TIN (imibare 9)", "TIN (9 digits)")}>
            <Input
              value={tin}
              inputMode="numeric"
              placeholder="123456789"
              onChange={(e) => setTin(cleanTin(e.target.value))}
            />
          </Field>
        </div>
        <button
          type="button"
          onClick={() => void add()}
          className="inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-border bg-card px-4 text-sm font-semibold text-foreground"
        >
          {ui("Ongeraho TIN", "Add buyer TIN")}
        </button>
      </div>
    </section>
  );
}
