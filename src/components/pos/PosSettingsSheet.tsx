import { useEffect, useState } from "react";
import { QrCode, Trash2 } from "lucide-react";
import { PosSheet } from "@/components/pos/PosSheet";
import { readPosSettings, writePosSettings, type PosSettings } from "@/lib/pos/posSettings";
import { posSoundsEnabled, setPosSoundsEnabled } from "@/lib/posSound";
import { ui } from "@/lib/uiLang";
import { cn } from "@/lib/utils";

function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2.5">
      <div className="min-w-0">
        <p className="text-sm font-medium">{label}</p>
        {hint ? <p className="text-xs text-slate-500">{hint}</p> : null}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={cn("relative h-7 w-12 rounded-full transition-colors", on ? "bg-[#1A6FFF]" : "bg-slate-300 dark:bg-white/20")}
    >
      <span className={cn("absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform", on ? "translate-x-[22px]" : "translate-x-0.5")} />
    </button>
  );
}

export function PosSettingsSheet({
  open,
  onClose,
  visualStats,
  lastScanMs,
  engine,
  onCapturePaymentQr,
}: {
  open: boolean;
  onClose: () => void;
  visualStats: { products: number; views: number };
  lastScanMs: number | null;
  engine: string | null;
  onCapturePaymentQr: () => void;
}) {
  const [s, setS] = useState<PosSettings>(() => readPosSettings());
  const [sound, setSound] = useState(() => posSoundsEnabled());
  useEffect(() => {
    if (open) {
      setS(readPosSettings());
      setSound(posSoundsEnabled());
    }
  }, [open]);
  const set = (patch: Partial<PosSettings>) => setS(writePosSettings(patch));

  return (
    <PosSheet open={open} onClose={onClose} title={ui("Igenamiterere rya kasi", "Till settings")} tall>
      <h3 className="mt-1 text-xs font-semibold uppercase tracking-wide text-slate-500">{ui("Umusoro", "Tax")}</h3>
      <Row label={ui("Nanditswe kuri TVA", "VAT-registered shop")} hint={ui("Erekana TVA iri mu biciro kuri resi. Igiteranyo ntigihinduka.", "Show the VAT included in prices. Totals do not change.")}>
        <Toggle label="VAT" on={s.vatRegistered} onChange={(v) => set({ vatRegistered: v })} />
      </Row>
      <Row label={ui("Umusoro usanzwe", "Default tax type")} hint={ui("Ku bicuruzwa bidafite ubwoko bwa RRA", "For products without an RRA tax type")}>
        <select value={s.defaultTaxType} onChange={(e) => set({ defaultTaxType: e.target.value as PosSettings["defaultTaxType"] })} className="min-h-10 rounded-lg border border-slate-200 bg-transparent px-2 text-sm dark:border-white/10">
          <option value="B">B · 18%</option>
          <option value="A">A · Exempt</option>
          <option value="C">C · 0%</option>
          <option value="D">D · 0%</option>
        </select>
      </Row>

      <h3 className="mt-4 text-xs font-semibold uppercase tracking-wide text-slate-500">{ui("Gusikana", "Scanning")}</h3>
      <Row label={ui("Ijwi", "Sound")}>
        <Toggle label={ui("Ijwi", "Sound")} on={sound} onChange={(v) => { setPosSoundsEnabled(v); setSound(v); }} />
      </Row>
      <Row label={ui("Kunyeganyega", "Vibration")} hint={ui("Muri porogaramu ya telefone", "In the phone app")}>
        <Toggle label={ui("Kunyeganyega", "Vibration")} on={s.vibration} onChange={(v) => set({ vibration: v })} />
      </Row>
      <Row label={ui("Gusoma inshuro", "Reads to confirm")} hint={ui("Kamera isoma barcode inshuro zingahe mbere yo kuyongeraho", "Camera reads that must agree before adding")}>
        <select value={s.confirmFrames} onChange={(e) => set({ confirmFrames: Number(e.target.value) })} className="min-h-10 rounded-lg border border-slate-200 bg-transparent px-2 text-sm dark:border-white/10">
          {[1, 2, 3].map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </Row>
      <Row label={ui("Scanner ya Bluetooth: imbere", "Bluetooth scanner prefix")} hint={ui("Inyuguti scanner yongera imbere ya kode", "Characters your scanner adds before the code")}>
        <input value={s.scannerPrefix} onChange={(e) => set({ scannerPrefix: e.target.value })} maxLength={8} className="w-20 rounded-lg border border-slate-200 px-2 py-2 text-sm dark:border-white/10 dark:bg-white/5" />
      </Row>
      <Row label={ui("Scanner ya Bluetooth: inyuma", "Bluetooth scanner suffix")}>
        <input value={s.scannerSuffix} onChange={(e) => set({ scannerSuffix: e.target.value })} maxLength={8} className="w-20 rounded-lg border border-slate-200 px-2 py-2 text-sm dark:border-white/10 dark:bg-white/5" />
      </Row>
      <p className="text-xs text-slate-500">
        {engine ? `${ui("Moteri", "Decoder")}: ${engine === "native" ? ui("iya telefone", "built-in") : "ZXing (WebAssembly)"}` : null}
        {lastScanMs != null ? ` · ${ui("Gushaka + kongeraho", "Lookup + add")}: ${lastScanMs.toFixed(1)} ms` : null}
      </p>

      <h3 className="mt-4 text-xs font-semibold uppercase tracking-wide text-slate-500">{ui("Kumenya igicuruzwa ukoresheje isura", "Visual match (beta)")}</h3>
      <div className="mt-1.5 grid grid-cols-3 gap-2" role="group" aria-label={ui("Uburyo", "Mode")}>
        {(["off", "suggest", "auto"] as const).map((m) => (
          <button key={m} type="button" aria-pressed={s.visualMode === m} onClick={() => set({ visualMode: m })} className={cn("min-h-11 rounded-xl border text-sm font-medium", s.visualMode === m ? "border-[#1A6FFF] bg-[#1A6FFF]/10 text-[#0B3FCC] dark:text-white" : "border-slate-200 dark:border-white/10")}>
            {m === "off" ? ui("Kizimye", "Off") : m === "suggest" ? ui("Gutanga inama", "Suggest") : ui("Ako kanya", "Auto-add")}
          </button>
        ))}
      </div>
      <Row label={ui("Icyizere gikenewe", "Confidence needed")} hint={`${Math.round(s.visualThreshold * 100)}%`}>
        <input type="range" min={0.7} max={0.97} step={0.01} value={s.visualThreshold} aria-label={ui("Icyizere", "Confidence")} onChange={(e) => set({ visualThreshold: Number(e.target.value) })} className="w-36 accent-[#1A6FFF]" />
      </Row>
      <p className="text-xs leading-relaxed text-slate-500">
        {ui(
          `Igereranya igicuruzwa kiri mu kazu n'amafoto y'ibicuruzwa byawe, n'amashusho yafashwe igihe barcode yasikanwe. Ubu izi ${visualStats.products} bicuruzwa (${visualStats.views} amashusho). Ntishobora kumenya buri gicuruzwa; ntigira icyo yongeraho itizeye.`,
          `Compares what is inside the frame with your product photos and with views learnt each time a barcode is scanned. It currently knows ${visualStats.products} products (${visualStats.views} views). It cannot identify every product and never adds one it is unsure of; barcode stays the reliable way.`
        )}
      </p>

      <h3 className="mt-5 text-xs font-semibold uppercase tracking-wide text-slate-500">{ui("QR yo kwishyura", "Payment QR")}</h3>
      <p className="mt-1 text-xs leading-relaxed text-slate-500">
        {ui(
          "Sikana QR ya MoMoPay/Airtel wahawe n'ikigo cy'itumanaho. Sella iyerekana uko iri igihe cyo kwishyura no kuri resi y'ideni. Sella ntikora QR yo kwishyura yayo.",
          "Scan the MoMoPay / Airtel merchant QR your network gave you. Sella shows it unchanged at checkout and on credit receipts. Sella never makes up a payment QR."
        )}
      </p>
      {s.paymentQrPayload ? (
        <div className="mt-2 flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2.5 dark:bg-white/5">
          <QrCode size={18} className="text-[#1A6FFF]" />
          <span className="min-w-0 flex-1 truncate text-xs">{s.paymentQrPayload}</span>
          <button type="button" aria-label={ui("Siba", "Remove")} onClick={() => set({ paymentQrPayload: "" })} className="flex h-9 w-9 items-center justify-center rounded-full text-rose-600">
            <Trash2 size={16} />
          </button>
        </div>
      ) : null}
      <input
        value={s.paymentQrLabel}
        onChange={(e) => set({ paymentQrLabel: e.target.value })}
        placeholder={ui("Urugero: MoMoPay 123456 · Iduka", "e.g. MoMoPay 123456 · Shop name")}
        maxLength={60}
        aria-label={ui("Inyandiko iri munsi ya QR", "Text under the QR")}
        className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm dark:border-white/10 dark:bg-white/5"
      />
      <button
        type="button"
        onClick={() => {
          onCapturePaymentQr();
          onClose();
        }}
        className="mt-2 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-[#1A6FFF] text-sm font-semibold text-[#1A6FFF]"
      >
        <QrCode size={16} /> {s.paymentQrPayload ? ui("Sikana indi QR", "Scan a different QR") : ui("Sikana QR yanjye yo kwishyura", "Scan my payment QR")}
      </button>

      <h3 className="mt-5 text-xs font-semibold uppercase tracking-wide text-slate-500">{ui("Resi", "Receipt")}</h3>
      <input
        value={s.receiptFooter}
        onChange={(e) => set({ receiptFooter: e.target.value })}
        maxLength={120}
        placeholder={ui("Murakoze kutugana!", "Thank you for shopping with us!")}
        aria-label={ui("Ubutumwa bwo hasi kuri resi", "Receipt footer message")}
        className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm dark:border-white/10 dark:bg-white/5"
      />
    </PosSheet>
  );
}
