import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Check, Loader2, Package, Plus, ScanLine, Sparkles, Tag, Wallet, Layers, X } from "lucide-react";
import { toast } from "sonner";
import { addInventoryItem } from "@/db/api";
import type { InventoryItem, InventoryUnit } from "@/db/types";
import { StepCard, StepField, MoneyInput, QuantityStepper } from "@/components/flow/StepCard";
import { CameraScanner, cameraScanSupported } from "@/components/sale/CameraScanner";
import { findByBarcode, isDuplicateBarcodeError } from "@/lib/barcode";
import { useFiscalStatus } from "@/hooks/useFiscal";
import { userErrorMessage } from "@/lib/userError";
import { formatCurrency } from "@/lib/kinyarwanda";
import { ui } from "@/lib/uiLang";
import { playPosSound } from "@/lib/posSound";
import { cn } from "@/lib/utils";
import { canLookUp, lookUpProduct } from "@/services/productLookup";

/**
 * Adding a product in three small cards: name (with an optional barcode scan),
 * prices, then quantity. Everything else (category, description, RRA codes)
 * stays in the full product sheet for people who want it.
 */

const UNITS: { value: InventoryUnit; rw: string; en: string }[] = [
  { value: "pcs", rw: "Ibice", en: "Pieces" },
  { value: "kg", rw: "Kg", en: "Kg" },
  { value: "litre", rw: "Litiro", en: "Litres" },
  { value: "box", rw: "Amakarito", en: "Boxes" },
  { value: "bag", rw: "Imifuka", en: "Bags" },
  { value: "bottle", rw: "Amacupa", en: "Bottles" },
];

type Draft = {
  name: string;
  barcode: string;
  selling: string;
  cost: string;
  quantity: number;
  unit: InventoryUnit;
  taxType: "A" | "B" | "C" | "D";
};

const EMPTY: Draft = { name: "", barcode: "", selling: "", cost: "", quantity: 1, unit: "pcs", taxType: "B" };

type Props = {
  open: boolean;
  onClose: () => void;
  onSaved: (item: InventoryItem) => void;
  /** Existing products, to warn about a repeated name or barcode. */
  inventory: InventoryItem[];
  /** Pre-fill the barcode (e.g. after scanning an unknown code). */
  initialBarcode?: string;
  /** Open a product that already has the scanned barcode. */
  onOpenExisting?: (item: InventoryItem) => void;
};

export function AddProductWizard({ open, onClose, onSaved, inventory, initialBarcode, onOpenExisting }: Props) {
  const [step, setStep] = useState(0);
  const [d, setD] = useState<Draft>({ ...EMPTY, barcode: initialBarcode ?? "" });
  const [showBarcodeBox, setShowBarcodeBox] = useState(Boolean(initialBarcode));
  const [scanOpen, setScanOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<InventoryItem | null>(null);
  const [shake, setShake] = useState(0);
  const [touched, setTouched] = useState(false);
  const canScan = useMemo(() => cameraScanSupported(), []);
  // Name filled in from the open product database after a scan.
  const [lookup, setLookup] = useState<"idle" | "looking" | "found" | "none">("idle");
  const lookedUp = useRef<string | null>(null);

  const fillFromCode = useCallback(async (code: string) => {
    if (!canLookUp(code) || lookedUp.current === code) return;
    lookedUp.current = code;
    setLookup("looking");
    const found = await lookUpProduct(code);
    if (lookedUp.current !== code) return;
    if (!found) {
      setLookup("none");
      return;
    }
    setD((p) => {
      if (p.name.trim()) return p;
      const withSize = found.size && !found.name.toLowerCase().includes(found.size.toLowerCase()) ? `${found.name} ${found.size}` : found.name;
      return { ...p, name: withSize.slice(0, 80) };
    });
    setLookup("found");
  }, []);

  // A code typed by hand (or pre-filled) is looked up once it is complete.
  useEffect(() => {
    const code = d.barcode.trim();
    if (open && canLookUp(code) && !findByBarcode(inventory, code)) void fillFromCode(code);
  }, [open, d.barcode, inventory, fillFromCode]);
  const { status: fiscal } = useFiscalStatus();
  const ebmOn = fiscal.active;

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((p) => ({ ...p, [k]: v }));

  const reset = useCallback(() => {
    setStep(0);
    setD({ ...EMPTY });
    setShowBarcodeBox(false);
    setSaved(null);
    setTouched(false);
    setLookup("idle");
    lookedUp.current = null;
  }, []);

  const close = useCallback(() => {
    reset();
    onClose();
  }, [reset, onClose]);

  const sameName = useMemo(() => {
    const n = d.name.trim().toLowerCase();
    return n ? inventory.find((i) => i.item_name.trim().toLowerCase() === n) : undefined;
  }, [d.name, inventory]);
  const sameBarcode = useMemo(
    () => (d.barcode.trim() ? findByBarcode(inventory, d.barcode.trim()) : undefined),
    [d.barcode, inventory]
  );

  const selling = Number(d.selling || 0);
  const cost = Number(d.cost || 0);
  const profit = selling - cost;

  const nameError = touched && !d.name.trim() ? ui("Andika izina ry'igicuruzwa", "Type the product name") : null;
  const barcodeError = sameBarcode ? ui(`Iyi barcode ni iya ${sameBarcode.item_name}`, `This barcode belongs to ${sameBarcode.item_name}`) : null;
  const sellError = touched && step === 1 && selling <= 0 ? ui("Andika igiciro cyo kugurisha", "Type the selling price") : null;
  const costError = touched && step === 1 && d.cost === "" ? ui("Andika igiciro waguzeho (0 niba ntacyo)", "Type what you paid (0 if nothing)") : null;

  const bump = () => {
    setTouched(true);
    setShake((n) => n + 1);
  };

  const next = async () => {
    if (step === 0) {
      // A USB scanner typed into the name box: that is the barcode, not a name.
      const typed = d.name.trim();
      if (/^\d{8,14}$/.test(typed) && !d.barcode.trim()) {
        const owner = findByBarcode(inventory, typed);
        playPosSound(owner ? "duplicate" : "scan");
        setD((p) => ({ ...p, name: "", barcode: typed }));
        setShowBarcodeBox(true);
        if (!owner) void fillFromCode(typed);
        return;
      }
      if (!typed || sameBarcode) return bump();
      setTouched(false);
      setStep(1);
      return;
    }
    if (step === 1) {
      if (selling <= 0 || d.cost === "") return bump();
      setTouched(false);
      setStep(2);
      return;
    }
    if (saved) {
      reset();
      return;
    }
    setSaving(true);
    try {
      const item = await addInventoryItem({
        item_name: d.name.trim(),
        selling_price: selling,
        cost_price: cost,
        quantity: d.quantity,
        unit: d.unit,
        barcode: d.barcode.trim() || null,
        ...(ebmOn ? { rra_tax_type: d.taxType } : {}),
      });
      playPosSound("success");
      setSaved(item);
      onSaved(item);
    } catch (e) {
      if (isDuplicateBarcodeError(e)) {
        setStep(0);
        toast.error(ui("Iyi barcode isanzwe ku kindi gicuruzwa", "That barcode is already on another product"));
      } else {
        toast.error(userErrorMessage(e));
      }
    } finally {
      setSaving(false);
    }
  };

  const titles = [
    { t: ui("Igicuruzwa ni iki?", "What is the product?"), h: ui("Andika izina abakiriya bazi.", "Type the name your customers know."), i: <Package size={18} /> },
    { t: ui("Ibiciro", "Prices"), h: ui("Igiciro ugurishaho n'icyo waguzeho.", "What you sell it for and what you paid."), i: <Wallet size={18} /> },
    { t: ui("Ufite bingahe?", "How many do you have?"), h: ui("Umubare uri mu iduka ubu.", "The number in the shop right now."), i: <Layers size={18} /> },
  ];

  if (saved) {
    return (
      <StepCard
        open={open}
        onClose={close}
        step={2}
        total={3}
        title={ui("Byabitswe!", "Saved!")}
        icon={<Check size={18} />}
        onNext={reset}
        nextLabel={ui("Ongeraho ikindi", "Add another")}
        tone="green"
        footerExtra={
          <button type="button" onClick={close} className="mb-2 h-10 w-full rounded-2xl text-[13px] font-semibold text-slate-500 hover:bg-slate-50">
            {ui("Ndangije", "Done")}
          </button>
        }
      >
        <div className="mb-2 rounded-2xl bg-emerald-50 p-3.5 dark:bg-emerald-500/10">
          <p className="text-[14px] font-semibold">{saved.item_name}</p>
          <p className="mt-0.5 text-[12.5px] text-slate-600 dark:text-slate-300">
            {formatCurrency(saved.selling_price)} · {saved.quantity} {ui("mu iduka", "in stock")}
          </p>
        </div>
        <p className="text-[12px] text-slate-500">{ui("Ubu ushobora kukigurisha.", "You can sell it now.")}</p>
      </StepCard>
    );
  }

  return (
    <>
      <StepCard
        open={open && !scanOpen}
        onClose={close}
        step={step}
        total={3}
        title={titles[step].t}
        hint={titles[step].h}
        icon={titles[step].i}
        onBack={step > 0 ? () => setStep(step - 1) : undefined}
        onNext={() => void next()}
        nextLabel={step === 2 ? ui("Bika igicuruzwa", "Save product") : undefined}
        tone={step === 2 ? "green" : "blue"}
        busy={saving}
        shake={shake}
      >
        {step === 0 ? (
          <>
            <StepField label={ui("Izina", "Name")} error={nameError} htmlFor="apw-name">
              <div className="relative">
                <input
                  id="apw-name"
                  className="sf-input sf-icon-r"
                  placeholder={ui("Urugero: Isukari 1 kg", "e.g. Sugar 1 kg")}
                  value={d.name}
                  maxLength={80}
                  autoComplete="off"
                  aria-invalid={Boolean(nameError) || undefined}
                  onChange={(e) => set("name", e.target.value)}
                />
                <button
                  type="button"
                  onClick={() => (canScan ? setScanOpen(true) : setShowBarcodeBox(true))}
                  aria-label={ui("Soma barcode", "Scan barcode")}
                  title={ui("Soma barcode", "Scan barcode")}
                  className="absolute right-1.5 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-xl text-blue-600 transition hover:bg-blue-50"
                >
                  <ScanLine size={18} />
                </button>
              </div>
            </StepField>
            {sameName ? (
              <p className="-mt-1.5 mb-3 rounded-xl bg-amber-50 px-3 py-2 text-[12px] text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">
                {ui(`"${sameName.item_name}" isanzwe iri muri stock. Ushobora gukomeza niba ari ikindi.`, `"${sameName.item_name}" is already in stock. Carry on if this is a different one.`)}
              </p>
            ) : null}
            {d.barcode || showBarcodeBox ? (
              <StepField label={ui("Barcode (si ngombwa)", "Barcode (optional)")} error={barcodeError} htmlFor="apw-barcode">
                <div className="relative">
                  <input
                    id="apw-barcode"
                    className="sf-input sf-icon-r font-mono tracking-wide"
                    inputMode="numeric"
                    placeholder="6 001234 567890"
                    value={d.barcode}
                    aria-invalid={Boolean(barcodeError) || undefined}
                    onChange={(e) => set("barcode", e.target.value.trim().slice(0, 40))}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      set("barcode", "");
                      setShowBarcodeBox(false);
                    }}
                    aria-label={ui("Kuraho barcode", "Remove barcode")}
                    className="absolute right-1.5 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-slate-400 hover:bg-slate-100"
                  >
                    <X size={15} />
                  </button>
                </div>
              </StepField>
            ) : null}
            {sameBarcode && onOpenExisting ? (
              <button
                type="button"
                onClick={() => {
                  reset();
                  onOpenExisting(sameBarcode);
                }}
                className="-mt-1.5 mb-3 flex w-full items-center justify-between rounded-xl bg-blue-50 px-3 py-2 text-left text-[12.5px] font-medium text-blue-700 dark:bg-blue-500/10 dark:text-blue-300"
              >
                <span className="truncate">{ui(`Fungura ${sameBarcode.item_name} wongere stock`, `Open ${sameBarcode.item_name} to add stock`)}</span>
                <ArrowRight size={15} className="shrink-0" />
              </button>
            ) : null}
            {lookup === "looking" ? (
              <p className="-mt-1.5 mb-3 flex items-center gap-1.5 text-[12px] text-slate-500">
                <Loader2 size={13} className="animate-spin" /> {ui("Turimo gushaka izina…", "Looking up the name…")}
              </p>
            ) : lookup === "found" ? (
              <p className="-mt-1.5 mb-3 flex items-center gap-1.5 text-[12px] text-emerald-600">
                <Sparkles size={13} /> {ui("Izina ryujujwe na Open Food Facts. Rihindure niba bikenewe.", "Name filled in from Open Food Facts. Change it if needed.")}
              </p>
            ) : null}
            {d.barcode || showBarcodeBox ? null : (
              <button
                type="button"
                onClick={() => setShowBarcodeBox(true)}
                className="mb-2 inline-flex items-center gap-1 text-[12px] font-medium text-slate-500 hover:text-blue-600"
              >
                <Plus size={13} />
                {ui("Andika barcode n'intoki", "Type a barcode instead")}
              </button>
            )}
          </>
        ) : null}

        {step === 1 ? (
          <>
            <StepField label={ui("Igiciro cyo kugurisha (kimwe)", "Selling price (each)")} error={sellError} htmlFor="apw-sell">
              <MoneyInput id="apw-sell" value={d.selling} onChange={(v) => set("selling", v)} invalid={Boolean(sellError)} />
            </StepField>
            <StepField label={ui("Igiciro waguzeho (kimwe)", "Cost price (each)")} error={costError} htmlFor="apw-cost">
              <MoneyInput id="apw-cost" value={d.cost} onChange={(v) => set("cost", v)} invalid={Boolean(costError)} />
            </StepField>
            {selling > 0 && d.cost !== "" ? (
              <div
                className={cn(
                  "mb-2 flex items-center justify-between rounded-xl px-3 py-2 text-[12.5px] font-medium",
                  profit >= 0 ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300" : "bg-red-50 text-red-600 dark:bg-red-500/10"
                )}
              >
                <span>{profit >= 0 ? ui("Inyungu kuri kimwe", "Profit on each") : ui("Urahomba kuri kimwe", "Loss on each")}</span>
                <span className="tabular-nums">{formatCurrency(Math.abs(profit))}</span>
              </div>
            ) : null}
          </>
        ) : null}

        {step === 2 ? (
          <>
            <div className="mb-4 mt-1">
              <QuantityStepper value={d.quantity} onChange={(n) => set("quantity", n)} min={0} />
            </div>
            <div className="mb-3 grid grid-cols-3 gap-1.5">
              {UNITS.map((u) => (
                <button
                  key={u.value}
                  type="button"
                  aria-pressed={d.unit === u.value}
                  onClick={() => set("unit", u.value)}
                  className={cn(
                    "h-8 rounded-full border px-2 text-[12px] font-medium transition",
                    d.unit === u.value
                      ? "border-blue-600 bg-blue-600 text-white"
                      : "border-slate-200 text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:text-slate-300"
                  )}
                >
                  {ui(u.rw, u.en)}
                </button>
              ))}
            </div>
            {ebmOn ? (
              <div className="mb-2 flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 dark:bg-slate-800/60">
                <span className="flex items-center gap-1.5 text-[12px] text-slate-600 dark:text-slate-300">
                  <Tag size={13} /> {ui("Umusoro (EBM)", "Tax (EBM)")}
                </span>
                <select
                  value={d.taxType}
                  onChange={(e) => set("taxType", e.target.value as Draft["taxType"])}
                  className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-[12.5px] dark:border-slate-700 dark:bg-slate-900"
                >
                  <option value="B">B · VAT 18%</option>
                  <option value="A">A · {ui("Gisonewe", "Exempt")}</option>
                  <option value="C">C · 0%</option>
                  <option value="D">D</option>
                </select>
              </div>
            ) : null}
            <div className="mb-1 rounded-2xl border border-slate-100 p-3 text-[12.5px] dark:border-slate-800">
              <div className="flex justify-between gap-2">
                <span className="truncate font-semibold">{d.name.trim()}</span>
                <span className="shrink-0 tabular-nums">{formatCurrency(selling)}</span>
              </div>
              <div className="mt-0.5 flex justify-between text-slate-500">
                <span>{ui("Waguzeho", "Cost")} {formatCurrency(cost)}</span>
                {d.barcode ? <span className="font-mono">{d.barcode}</span> : null}
              </div>
            </div>
          </>
        ) : null}
      </StepCard>

      {scanOpen ? (
        <CameraScanner
          open={scanOpen}
          onClose={() => setScanOpen(false)}
          onScan={(code) => {
            const owner = findByBarcode(inventory, code);
            // Bright beep: read. Low double tone: this code is already on a product.
            playPosSound(owner ? "duplicate" : "scan");
            set("barcode", code);
            setShowBarcodeBox(true);
            if (!owner) void fillFromCode(code);
          }}
        />
      ) : null}
    </>
  );
}
