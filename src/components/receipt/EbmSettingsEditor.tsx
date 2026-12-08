import { useState } from "react";
import { Trash2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { ProLockCard } from "@/components/pro/ProLockCard";
import { useEbmPrefs } from "@/hooks/useEbmPrefs";
import { useAppLanguage } from "@/i18n/useAppLanguage";
import { ebmBuyerKey, removeBuyerTin, saveBuyerTin, type EbmMode } from "@/lib/ebm";
import { notify } from "@/lib/notify";
import { cleanTin, isValidTin } from "@/lib/receiptBranding";
import { ui } from "@/lib/uiLang";
import { cn } from "@/lib/utils";

/** Settings: RRA EBM 2.1 quick-copy helper (Pro). Off / Ask per sale / Always. */
export function EbmSettingsEditor() {
  useAppLanguage();
  const { prefs, save, pro } = useEbmPrefs();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [tin, setTin] = useState("");

  const title = ui("RRA EBM 2.1 ubufasha (Pro)", "RRA EBM 2.1 Quick-Copy Helper (Pro)");

  if (!pro) {
    return (
      <section id="ebm" className="space-y-3" aria-labelledby="ebm-title">
        <h2 id="ebm-title" className="text-sm font-semibold text-foreground">
          {title}
        </h2>
        <ProLockCard feature={ui("Ubufasha bwa RRA EBM 2.1", "RRA EBM 2.1 quick-copy helper")} />
      </section>
    );
  }

  const modes: { id: EbmMode; label: string }[] = [
    { id: "off", label: ui("Zimya", "Off") },
    { id: "ask", label: ui("Baza buri gurisha", "Ask per sale") },
    { id: "always", label: ui("Buri gihe", "Always") },
  ];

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
        <p className="text-sm text-muted-foreground">
          {ui(
            "Nyuma y'igurisha, Sella itegura TIN y'umuguzi, ibicuruzwa na total ngo ubikopore muri RRA EBM 2.1. Sella ntisinya fagitire.",
            "After a sale, Sella lays out the buyer TIN, items, and total so you can copy them into RRA EBM 2.1. Sella never signs the invoice."
          )}
        </p>
        <div role="group" aria-label={title} className="flex flex-wrap gap-2">
          {modes.map((m) => (
            <button
              key={m.id}
              type="button"
              aria-pressed={prefs.mode === m.id}
              onClick={() => void save({ ...prefs, mode: m.id })}
              className={cn(
                "min-h-11 rounded-xl border px-3 text-sm font-medium transition-colors",
                prefs.mode === m.id
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border bg-card text-foreground"
              )}
            >
              {m.label}
            </button>
          ))}
        </div>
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
