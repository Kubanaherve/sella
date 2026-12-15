import { Minus, Plus, ScanLine, Trash2 } from "lucide-react";
import type { BillLine } from "@/lib/pos/pricing";
import { Thumb } from "@/components/pos/ProductPickerSheet";
import { formatCurrency } from "@/lib/kinyarwanda";
import { ui } from "@/lib/uiLang";

export function LatestScanCard({
  line,
  pulseKey,
  onQty,
  onRemove,
  onEditCustom,
}: {
  line: BillLine | null;
  pulseKey: string | number | null;
  onQty: (next: number) => void;
  onRemove: () => void;
  onEditCustom: () => void;
}) {
  return (
    <section aria-labelledby="latest-scan-title" className="rounded-[24px] bg-white p-4 shadow-[0_10px_30px_-18px_rgba(15,23,42,0.35)] ring-1 ring-slate-200/70 dark:bg-slate-900 dark:ring-white/10">
      <h2 id="latest-scan-title" className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
        {ui("Icyasikanwe vuba", "Latest scan")}
      </h2>
      {!line ? (
        <div className="flex items-center gap-3 py-4">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#1A6FFF]/10 text-[#1A6FFF]">
            <ScanLine size={22} />
          </span>
          <div>
            <p className="text-[15px] font-semibold">{ui("Erekana barcode kuri kamera", "Point the camera at a barcode")}</p>
            <p className="text-xs text-slate-500">{ui("Cyangwa koresha scanner, shakisha, cyangwa wandike amafaranga.", "Or use a scanner, search, or type an amount.")}</p>
          </div>
        </div>
      ) : (
        <div key={pulseKey ?? undefined} className="sella-pos-pop mt-2.5 flex items-center gap-3 rounded-2xl" aria-live="polite">
          <Thumb item={{ name: line.name, imageUrl: line.imageUrl }} size={56} />
          <div className="min-w-0 flex-1">
            <button type="button" disabled={line.kind !== "custom"} onClick={onEditCustom} className="block w-full truncate text-left text-[15px] font-semibold disabled:cursor-default">
              {line.name}
            </button>
            <p className="truncate text-xs text-slate-500">
              {formatCurrency(line.unitPrice)}
              {line.barcode ? ` · ${line.barcode}` : line.sku ? ` · ${line.sku}` : line.kind === "custom" ? ` · ${ui("amafaranga yihariye", "custom amount")}` : ""}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            {line.quantity <= 1 ? (
              <button type="button" onClick={onRemove} aria-label={`${ui("Kuramo", "Remove")} ${line.name}`} className="flex h-11 w-11 items-center justify-center rounded-full bg-rose-50 text-rose-600 active:scale-95 dark:bg-rose-500/10">
                <Trash2 size={17} />
              </button>
            ) : (
              <button type="button" onClick={() => onQty(line.quantity - 1)} aria-label={`${ui("Gabanya", "Decrease")} ${line.name}`} className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 active:scale-95 dark:bg-white/10">
                <Minus size={18} />
              </button>
            )}
            <span className="w-8 text-center text-lg font-semibold tabular-nums" aria-label={ui("Umubare", "Quantity")}>
              {line.quantity}
            </span>
            <button type="button" onClick={() => onQty(line.quantity + 1)} aria-label={`${ui("Ongera", "Increase")} ${line.name}`} className="flex h-11 w-11 items-center justify-center rounded-full bg-[#1A6FFF] text-white shadow-[0_6px_14px_-6px_rgba(26,111,255,0.7)] active:scale-95">
              <Plus size={18} />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

export function CartStickyButton({ units, total, onClick, bump }: { units: number; total: number; onClick: () => void; bump: number }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-[58px] w-full items-center gap-3 rounded-[20px] bg-slate-900 px-3.5 text-white shadow-[0_16px_30px_-14px_rgba(15,23,42,0.7)] active:scale-[0.99] dark:bg-[#1A6FFF]"
      aria-label={`${ui("Reba igaseke", "View cart")}: ${units} ${ui("ibintu", "items")}, ${formatCurrency(total)}`}
    >
      <span key={bump} className="sella-pos-pop flex h-9 min-w-9 items-center justify-center rounded-xl bg-white/15 px-2 text-[15px] font-bold tabular-nums">
        {units}
      </span>
      <span className="text-[15px] font-semibold">{ui("Reba igaseke", "View cart")}</span>
      <span className="ml-auto text-[17px] font-bold tabular-nums tracking-tight">{formatCurrency(total)}</span>
    </button>
  );
}
