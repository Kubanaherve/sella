import { useMemo, useRef, useState } from "react";
import { ImagePlus, Loader2, Trash2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ProLockCard } from "@/components/pro/ProLockCard";
import { StampPreview } from "@/components/receipt/StampPreview";
import { useAuth } from "@/contexts/AuthContext";
import { useReceiptBranding } from "@/hooks/useReceiptBranding";
import { useAppLanguage } from "@/i18n/useAppLanguage";
import { notify } from "@/lib/notify";
import {
  brandingToPdfParts,
  cleanTin,
  isValidTin,
  stampImageToPngDataUrl,
  stampSpecFor,
  type ReceiptBranding,
} from "@/lib/receiptBranding";
import { STAMP_COLORS, type StampColor, type StampSeal, type StampShape } from "@/lib/receiptStamp";
import { ui } from "@/lib/uiLang";
import { Field as SharedField } from "@/components/ui/field";
import { cn } from "@/lib/utils";

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactElement }) {
  return (
    <SharedField label={label} hint={hint} labelClassName="text-sm text-foreground">
      {children}
    </SharedField>
  );
}

function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { id: T; label: string }[];
  onChange: (next: T) => void;
  label: string;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={value === o.id}
          onClick={() => onChange(o.id)}
          className={cn(
            "min-h-11 rounded-xl border px-3 text-sm font-medium transition-colors",
            value === o.id
              ? "border-primary bg-primary/10 text-primary"
              : "border-border bg-card text-foreground"
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Settings -> Receipt Branding (Pro): header, footer, and official company stamp. */
export function ReceiptBrandingEditor() {
  useAppLanguage();
  const { profile } = useAuth();
  const { branding, save, pro } = useReceiptBranding();
  const [draft, setDraft] = useState<ReceiptBranding>(branding);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const shopName =
    (profile && "business_name" in profile && profile.business_name
      ? String(profile.business_name)
      : "") || "Sella Shop";

  // Pick up the server copy once it arrives, unless the owner already started typing.
  const [seen, setSeen] = useState(branding);
  if (branding !== seen) {
    setSeen(branding);
    if (!dirty) setDraft(branding);
  }

  const update = (patch: Partial<ReceiptBranding>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setDirty(true);
  };

  const spec = useMemo(() => stampSpecFor(draft, shopName), [draft, shopName]);
  const parts = useMemo(() => brandingToPdfParts(draft, shopName), [draft, shopName]);

  const onPickImage = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      const dataUrl = await stampImageToPngDataUrl(file);
      update({ stampImage: dataUrl, stampMode: "upload" });
    } catch (err) {
      const reason = err instanceof Error ? err.message : "";
      notify.error(
        reason === "too-large"
          ? ui("Ifoto ni nini cyane. Hitamo iri munsi ya 4 MB.", "That image is too large. Pick one under 4 MB.")
          : ui("Iyi foto ntishoboye gusomwa. Gerageza PNG.", "That image could not be read. Try a PNG.")
      );
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const onSave = async () => {
    if (draft.tin && !isValidTin(draft.tin)) {
      notify.error(ui("TIN igomba kuba imibare 9.", "The TIN must be 9 digits."));
      return;
    }
    setBusy(true);
    try {
      await save(draft);
      setDirty(false);
      notify.success(ui("Resi zawe zivuguruwe", "Receipt branding saved"));
    } finally {
      setBusy(false);
    }
  };

  const title = ui("Isura ya resi (Pro)", "Receipt Branding (Pro)");

  if (!pro) {
    return (
      <section id="branding" className="space-y-3" aria-labelledby="branding-title">
        <h2 id="branding-title" className="text-sm font-semibold text-foreground">
          {title}
        </h2>
        <ProLockCard feature={ui("Isura ya resi n'ikashe", "Receipt branding and company stamp")} />
      </section>
    );
  }

  return (
    <section id="branding" className="space-y-3" aria-labelledby="branding-title">
      <h2 id="branding-title" className="text-sm font-semibold text-foreground">
        {title}
      </h2>

      <div className="sella-list-card space-y-3 p-3.5 sm:p-4">
        <p className="text-sm font-semibold text-foreground">
          {ui("Umutwe wa resi", "Receipt header")}
        </p>
        <Field label={ui("Intego y'ubucuruzi (tagline)", "Business tagline")}>
          <Input
            value={draft.tagline}
            maxLength={60}
            placeholder={ui("Urugero: Ibyiza ku giciro gito", "e.g. Fresh, fast, fair prices")}
            onChange={(e) => update({ tagline: e.target.value })}
          />
        </Field>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field
            label="TIN"
            hint={ui("Imibare 9 ya RRA", "9-digit RRA tax number")}
          >
            <Input
              inputMode="numeric"
              value={draft.tin}
              placeholder="123456789"
              onChange={(e) => update({ tin: cleanTin(e.target.value) })}
            />
          </Field>
          <Field label={ui("Telefone", "Phone")}>
            <Input
              inputMode="tel"
              value={draft.phone}
              maxLength={24}
              placeholder="+250 78 000 0000"
              onChange={(e) => update({ phone: e.target.value })}
            />
          </Field>
        </div>
        <Field label={ui("Aderesi", "Address")}>
          <Input
            value={draft.address}
            maxLength={80}
            placeholder={ui("Kigali, Nyarugenge", "Kigali, Nyarugenge")}
            onChange={(e) => update({ address: e.target.value })}
          />
        </Field>
      </div>

      <div className="sella-list-card space-y-3 p-3.5 sm:p-4">
        <p className="text-sm font-semibold text-foreground">
          {ui("Ibuzeho bya resi", "Receipt footer")}
        </p>
        <Field
          label={ui("Ubutumwa bwo gushimira cyangwa amategeko yo gusubiza", "Thank-you note or return policy")}
          hint={`${draft.footer.length}/160`}
        >
          <Textarea
            value={draft.footer}
            maxLength={160}
            rows={3}
            placeholder={ui(
              "Murakoze! Ibicuruzwa bisubizwa mu minsi 3 hamwe na resi.",
              "Thank you! Goods can be returned within 3 days with this receipt."
            )}
            onChange={(e) => update({ footer: e.target.value })}
          />
        </Field>
      </div>

      <div className="sella-list-card space-y-3 p-3.5 sm:p-4">
        <p className="text-sm font-semibold text-foreground">
          {ui("Ikashe y'ikigo (Official stamp)", "Official digital company stamp")}
        </p>
        <Segmented
          label={ui("Ubwoko bw'ikashe", "Stamp type")}
          value={draft.stampMode}
          onChange={(stampMode) => {
            if (stampMode === "upload" && !draft.stampImage) {
              fileRef.current?.click();
              return;
            }
            update({ stampMode });
          }}
          options={[
            { id: "off", label: ui("Nta kashe", "No stamp") },
            { id: "auto", label: ui("Kora ikashe", "Auto-generate") },
            { id: "upload", label: ui("Shyiramo PNG", "Upload PNG") },
          ]}
        />

        {draft.stampMode === "auto" ? (
          <div className="space-y-3">
            <Segmented<StampShape>
              label={ui("Imiterere", "Shape")}
              value={draft.stampShape}
              onChange={(stampShape) => update({ stampShape })}
              options={[
                { id: "circle", label: ui("Uruziga", "Circular") },
                { id: "rect", label: ui("Urukiramende", "Rectangular") },
              ]}
            />
            <Segmented<StampSeal>
              label={ui("Ikimenyetso", "Seal")}
              value={draft.stampSeal}
              onChange={(stampSeal) => update({ stampSeal })}
              options={[
                { id: "PAID", label: "PAID" },
                { id: "APPROVED", label: "APPROVED" },
                { id: "PAID / APPROVED", label: "PAID / APPROVED" },
              ]}
            />
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label={ui("Ibara", "Colour")}>
              {(Object.keys(STAMP_COLORS) as StampColor[]).map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={c}
                  aria-pressed={draft.stampColor === c}
                  onClick={() => update({ stampColor: c })}
                  className={cn(
                    "flex h-11 w-11 items-center justify-center rounded-xl border",
                    draft.stampColor === c ? "border-primary" : "border-border"
                  )}
                >
                  <span className="h-5 w-5 rounded-full" style={{ background: STAMP_COLORS[c] }} />
                </button>
              ))}
            </div>
            <Field
              label={ui("Aho iduka riherereye", "Location on the stamp")}
              hint={ui("Izina ry'iduka na TIN bifatwa ku makuru yawe.", "Shop name and TIN come from your details above.")}
            >
              <Input
                value={draft.stampLocation}
                maxLength={24}
                placeholder={ui("Urugero: Kigali", "e.g. Kigali")}
                onChange={(e) => update({ stampLocation: e.target.value })}
              />
            </Field>
          </div>
        ) : null}

        {draft.stampMode === "upload" ? (
          <div className="space-y-3">
            <Segmented<StampShape>
              label={ui("Imiterere", "Shape")}
              value={draft.stampShape}
              onChange={(stampShape) => update({ stampShape })}
              options={[
                { id: "circle", label: ui("Uruziga", "Square / round") },
                { id: "rect", label: ui("Urukiramende", "Wide") },
              ]}
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => fileRef.current?.click()}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-card px-3 text-sm font-medium text-foreground disabled:opacity-50"
              >
                {busy ? <Loader2 size={16} className="animate-spin" /> : <ImagePlus size={16} />}
                {draft.stampImage
                  ? ui("Hindura ifoto", "Replace image")
                  : ui("Hitamo PNG igaragara", "Choose a transparent PNG")}
              </button>
              {draft.stampImage ? (
                <button
                  type="button"
                  onClick={() => update({ stampImage: null, stampMode: "off" })}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-card px-3 text-sm font-medium text-destructive"
                >
                  <Trash2 size={16} />
                  {ui("Kuraho", "Remove")}
                </button>
              ) : null}
            </div>
          </div>
        ) : null}

        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/webp,image/jpeg"
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={(e) => void onPickImage(e.target.files?.[0])}
        />
      </div>

      <div className="sella-list-card space-y-3 p-3.5 sm:p-4" aria-label={ui("Uko resi izaba imeze", "Live receipt preview")}>
        <p className="text-sm font-semibold text-foreground">
          {ui("Uko resi izaba imeze", "Live receipt preview")}
        </p>
        <div className="mx-auto w-full max-w-sm rounded-xl bg-white p-3.5 text-slate-900 shadow-sm ring-1 ring-slate-200/80">
          <p className="truncate text-sm font-bold">{shopName}</p>
          {parts.headline ? (
            <p className="truncate text-xs font-semibold text-blue-700">{parts.headline}</p>
          ) : null}
          {parts.detail ? <p className="text-xs text-slate-600">{parts.detail}</p> : null}
          <div className="my-3 space-y-1 border-y border-dashed border-slate-300 py-2 text-xs">
            <div className="flex justify-between"><span>{ui("Isabune", "Soap")} × 2</span><span className="tabular-nums">3,000 RWF</span></div>
            <div className="flex justify-between"><span>{ui("Isukari", "Sugar")} × 1</span><span className="tabular-nums">1,800 RWF</span></div>
            <div className="flex justify-between font-bold"><span>Total</span><span className="tabular-nums">4,800 RWF</span></div>
          </div>
          <div className="flex items-end justify-between gap-3">
            <p className="min-w-0 flex-1 text-xs text-slate-600">
              {draft.footer || ui("Murakoze guhaha!", "Thank you for shopping with us!")}
            </p>
            {spec ? <StampPreview spec={spec} width={spec.shape === "circle" ? 96 : 120} /> : null}
          </div>
        </div>
      </div>

      <button
        type="button"
        disabled={busy || !dirty}
        onClick={() => void onSave()}
        className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50"
      >
        {busy ? <Loader2 size={16} className="animate-spin" /> : null}
        {ui("Bika impinduka", "Save branding")}
      </button>
    </section>
  );
}
