import { useEffect, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { PosSheet } from "@/components/pos/PosSheet";
import { parseMoneyText } from "@/lib/money";
import { formatCurrency } from "@/lib/kinyarwanda";
import { ui } from "@/lib/uiLang";
import type { TaxCode } from "@/lib/pos/pricing";
import { cn } from "@/lib/utils";

const TAX_CHOICES: Array<{ code: TaxCode; label: string }> = [
  { code: "B", label: "B · 18% VAT" },
  { code: "A", label: "A · Exempt" },
  { code: "C", label: "C · 0%" },
  { code: "D", label: "D · 0%" },
];

export type AmountDraft = { name: string; note: string; unitPrice: number; quantity: number; taxType: TaxCode };

/** Custom amount line (no product, no stock). Also used to edit one. */
export function AmountSheet({
  open,
  onClose,
  onConfirm,
  initial,
  defaultTax,
  showTax,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: (d: AmountDraft) => void;
  initial?: AmountDraft | null;
  defaultTax: TaxCode;
  showTax: boolean;
}) {
  const [amount, setAmount] = useState("");
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [qty, setQty] = useState(1);
  const [tax, setTax] = useState<TaxCode>(defaultTax);

  useEffect(() => {
    if (!open) return;
    setAmount(initial ? String(initial.unitPrice) : "");
    setName(initial?.name ?? "");
    setNote(initial?.note ?? "");
    setQty(initial?.quantity ?? 1);
    setTax(initial?.taxType ?? defaultTax);
  }, [open, initial, defaultTax]);

  const unit = parseMoneyText(amount) ?? 0;
  const valid = unit > 0 && qty >= 1;
  const submit = () => {
    if (!valid) return;
    onConfirm({ name: name.trim() || ui("Amafaranga yihariye", "Custom amount"), note: note.trim(), unitPrice: unit, quantity: qty, taxType: tax });
  };

  return (
    <PosSheet
      open={open}
      onClose={onClose}
      title={initial ? ui("Hindura amafaranga", "Edit amount") : ui("Andika amafaranga", "Custom amount")}
      footer={
        <button type="button" className="sella-btn-confirm" disabled={!valid} onClick={submit}>
          {initial ? ui("Bika", "Save") : ui("Shyira kuri fagitire", "Add to bill")} · {formatCurrency(unit * qty)}
        </button>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <label className="block">
          <span className="text-xs font-medium text-slate-500">{ui("Igiciro kimwe (FRW)", "Unit amount (FRW)")}</span>
          <input
            data-autofocus
            inputMode="numeric"
            autoComplete="off"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0"
            className="mt-1 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-3xl font-semibold tabular-nums tracking-tight outline-none focus:border-[#1A6FFF] focus:bg-white dark:border-white/10 dark:bg-white/5"
          />
        </label>
        <label className="block">
          <span className="text-xs font-medium text-slate-500">{ui("Icyo ari cyo", "Description")}</span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={120}
            placeholder={ui("Urugero: Gutwara ibintu", "e.g. Delivery, Service, Bag")}
            className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-3 text-[15px] outline-none focus:border-[#1A6FFF] dark:border-white/10 dark:bg-white/5"
          />
        </label>
        <label className="block">
          <span className="text-xs font-medium text-slate-500">{ui("Icyitonderwa (si ngombwa)", "Note (optional)")}</span>
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={80}
            className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-3 text-[15px] outline-none focus:border-[#1A6FFF] dark:border-white/10 dark:bg-white/5"
          />
        </label>
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm font-medium">{ui("Umubare", "Quantity")}</span>
          <div className="flex items-center gap-2">
            <button type="button" aria-label={ui("Gabanya", "Decrease")} onClick={() => setQty((q) => Math.max(1, q - 1))} className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 dark:bg-white/10">
              <Minus size={18} />
            </button>
            <span className="w-10 text-center text-lg font-semibold tabular-nums" aria-live="polite">
              {qty}
            </span>
            <button type="button" aria-label={ui("Ongera", "Increase")} onClick={() => setQty((q) => Math.min(999, q + 1))} className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 dark:bg-white/10">
              <Plus size={18} />
            </button>
          </div>
        </div>
        {showTax ? (
          <fieldset>
            <legend className="text-xs font-medium text-slate-500">{ui("Ubwoko bw'umusoro (RRA)", "Tax type (RRA)")}</legend>
            <div className="mt-1.5 grid grid-cols-2 gap-2">
              {TAX_CHOICES.map((t) => (
                <button
                  key={t.code}
                  type="button"
                  aria-pressed={tax === t.code}
                  onClick={() => setTax(t.code)}
                  className={cn(
                    "min-h-11 rounded-xl border px-3 text-sm font-medium",
                    tax === t.code ? "border-[#1A6FFF] bg-[#1A6FFF]/10 text-[#0B3FCC] dark:text-white" : "border-slate-200 dark:border-white/10"
                  )}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-xs text-slate-500">{ui("Igiciro kirimo umusoro.", "The amount already includes the tax.")}</p>
          </fieldset>
        ) : null}
        <p className="text-xs text-slate-500">
          {ui("Ntibikura ku bubiko. Byandikwa ku igurisha nk'umurongo wihariye.", "Does not move stock. Recorded on the sale as its own line.")}
        </p>
      </form>
    </PosSheet>
  );
}
