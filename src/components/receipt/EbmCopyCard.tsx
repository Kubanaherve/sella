import { useState } from "react";
import { Check, ClipboardCopy } from "lucide-react";
import { Input } from "@/components/ui/input";
import { useEbmPrefs } from "@/hooks/useEbmPrefs";
import { useAppLanguage } from "@/i18n/useAppLanguage";
import {
  buildEbmCopyText,
  ebmItemsText,
  ebmShouldOffer,
  saveBuyerTin,
  savedBuyerTin,
} from "@/lib/ebm";
import { copyText } from "@/lib/clipboard";
import { formatCurrency } from "@/lib/kinyarwanda";
import { notify } from "@/lib/notify";
import { cleanTin, isValidTin } from "@/lib/receiptBranding";
import type { ReceiptData } from "@/lib/receipt";
import { toRwf } from "@/lib/money";
import { ui } from "@/lib/uiLang";

function CopyRow({
  label,
  value,
  onCopied,
}: {
  label: string;
  value: string;
  onCopied: () => void;
}) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      disabled={!value}
      onClick={async () => {
        if (await copyText(value)) {
          setDone(true);
          onCopied();
          window.setTimeout(() => setDone(false), 1600);
        } else {
          notify.error(ui("Gukoporora byanze", "Copy failed"));
        }
      }}
      className="flex min-h-11 w-full items-center justify-between gap-3 rounded-xl border border-border bg-card px-3 text-left text-sm disabled:opacity-50"
    >
      <span className="min-w-0">
        <span className="block text-xs text-muted-foreground">{label}</span>
        <span className="block truncate font-medium text-foreground tabular-nums">{value || "-"}</span>
      </span>
      {done ? (
        <Check size={16} className="shrink-0 text-emerald-600" />
      ) : (
        <ClipboardCopy size={16} className="shrink-0 text-primary" />
      )}
    </button>
  );
}

/**
 * Post-sale card for RRA's EBM 2.1 app (Sella Pro).
 * Off: nothing shows. Ask per sale: a one-line question first. Always: the card opens by itself.
 */
export function EbmCopyCard({ data }: { data: ReceiptData }) {
  useAppLanguage();
  const { prefs, save, mode } = useEbmPrefs();
  const offer = ebmShouldOffer(mode);
  const [asked, setAsked] = useState(false);
  const [typed, setTyped] = useState<string | null>(null);
  const [remember, setRemember] = useState(true);

  if (offer === "hidden") return null;

  const tin = typed ?? savedBuyerTin(prefs, data.customerName, data.customerPhone);
  const open = offer === "card" || asked;

  const persistTin = async () => {
    if (remember && isValidTin(tin) && tin !== savedBuyerTin(prefs, data.customerName, data.customerPhone)) {
      await save(saveBuyerTin(prefs, data.customerName, data.customerPhone, tin));
    }
  };

  if (!open) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-card p-3.5">
        <p className="min-w-0 text-sm font-medium text-foreground">
          {ui("Ukeneye fagitire ya EBM kuri iri gurisha?", "Need an EBM invoice for this sale?")}
        </p>
        <button
          type="button"
          onClick={() => setAsked(true)}
          className="min-h-11 shrink-0 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground"
        >
          {ui("Yego", "Yes")}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-2.5 rounded-2xl border border-border bg-card p-3.5">
      <div>
        <p className="text-sm font-semibold text-foreground">
          {ui("Kopora kuri RRA EBM 2.1", "Copy for RRA EBM 2.1")}
        </p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {ui(
            "Sella ntisinya fagitire. Kopora hanyuma uyishyire muri porogaramu ya RRA EBM 2.1.",
            "Sella does not sign invoices. Copy, then paste into the RRA EBM 2.1 app."
          )}
        </p>
      </div>

      <label className="block space-y-1.5">
        <span className="text-xs font-medium text-muted-foreground">
          {ui("TIN y'umuguzi (imibare 9)", "Buyer TIN (9 digits)")}
        </span>
        <Input
          inputMode="numeric"
          value={tin}
          placeholder="123456789"
          aria-invalid={tin.length > 0 && !isValidTin(tin)}
          onChange={(e) => setTyped(cleanTin(e.target.value))}
          onBlur={() => void persistTin()}
        />
      </label>
      <label className="flex min-h-11 items-center gap-2 text-sm text-foreground">
        <input
          type="checkbox"
          checked={remember}
          onChange={(e) => setRemember(e.target.checked)}
          className="h-4 w-4 accent-[hsl(var(--primary))]"
        />
        {ui("Bika TIN y'uyu mukiriya", "Remember this customer's TIN")}
      </label>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <CopyRow label={ui("TIN y'umuguzi", "Buyer TIN")} value={isValidTin(tin) ? tin : ""} onCopied={() => void persistTin()} />
        <CopyRow label={ui("Total", "Total")} value={String(toRwf(data.total))} onCopied={() => undefined} />
      </div>
      <CopyRow
        label={`${ui("Ibicuruzwa", "Items")} · ${formatCurrency(data.total)}`}
        value={ebmItemsText(data)}
        onCopied={() => undefined}
      />
      <button
        type="button"
        onClick={async () => {
          await persistTin();
          if (await copyText(buildEbmCopyText(data, tin))) {
            notify.success(ui("Byakoporowe. Shyira muri EBM 2.1.", "Copied. Paste it into EBM 2.1."));
          } else {
            notify.error(ui("Gukoporora byanze", "Copy failed"));
          }
        }}
        className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground"
      >
        <ClipboardCopy size={16} />
        {ui("Kopora byose", "Copy all")}
      </button>
    </div>
  );
}
