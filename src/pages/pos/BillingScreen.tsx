/**
 * Rapid billing: live camera (upper ~55%), latest scan card and the sticky
 * cart pill (lower ~45%). Barcodes come from the camera, from USB/Bluetooth
 * keyboard scanners anywhere on this screen, and from search; products can
 * also be offered by visual match. Everything is local, so it works offline.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import {
  Bookmark,
  Flashlight,
  FlashlightOff,
  Keyboard,
  Pause,
  Play,
  Search,
  Settings2,
  SwitchCamera,
  X,
  Banknote,
  Check,
  CameraOff,
} from "lucide-react";
import { usePos } from "@/contexts/PosContext";
import { CameraViewfinder, type CameraStatus, type ViewfinderHandle } from "@/components/pos/CameraViewfinder";
import { LatestScanCard, CartStickyButton } from "@/components/pos/LatestScanCard";
import { AmountSheet, type AmountDraft } from "@/components/pos/AmountSheet";
import { ProductPickerSheet, Thumb } from "@/components/pos/ProductPickerSheet";
import { PosSettingsSheet } from "@/components/pos/PosSettingsSheet";
import { useBarcodeScanner } from "@/hooks/useBarcodeScanner";
import { normalizeScan, ScanGate, stripAffixes } from "@/lib/pos/scanCodes";
import { posFeedback } from "@/lib/pos/feedback";
import { writePosSettings } from "@/lib/pos/posSettings";
import type { DecodedCode } from "@/services/pos/barcodeScanner";
import { VisualRecognitionService, type VisualMatch } from "@/services/pos/visualRecognition";
import type { Pixels } from "@/lib/pos/visualDescriptor";
import type { InventoryItem } from "@/db/types";
import { formatCurrency } from "@/lib/kinyarwanda";
import { ui } from "@/lib/uiLang";
import { cn } from "@/lib/utils";

type Highlight = { kind: "none" | "hit" | "suggest" | "miss"; label: string | null };

export default function BillingScreen() {
  const navigate = useNavigate();
  const pos = usePos();
  const { settings, bill, totals } = pos;
  const finder = useRef<ViewfinderHandle>(null);

  const [paused, setPaused] = useState(false);
  const [camStatus, setCamStatus] = useState<CameraStatus>("idle");
  const [torchAvail, setTorchAvail] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [cameraCount, setCameraCount] = useState(0);
  const [engine, setEngine] = useState<string | null>(null);
  const [highlight, setHighlight] = useState<Highlight>({ kind: "none", label: null });
  const [sheet, setSheet] = useState<null | "amount" | "catalog" | "search" | "settings">(null);
  const [searchSeed, setSearchSeed] = useState("");
  const [editKey, setEditKey] = useState<string | null>(null);
  const [lastScanMs, setLastScanMs] = useState<number | null>(null);
  const [capturingQr, setCapturingQr] = useState(false);
  const [suggestion, setSuggestion] = useState<VisualMatch | null>(null);
  const [visualStats, setVisualStats] = useState({ products: 0, views: 0 });

  const gate = useRef(new ScanGate({ confirmFrames: settings.confirmFrames }));
  useEffect(() => {
    gate.current = new ScanGate({ confirmFrames: settings.confirmFrames });
  }, [settings.confirmFrames]);
  const visualGate = useRef(new ScanGate({ confirmFrames: 3, cooldownMs: 2500, goneMs: 1500 }));
  const lastBarcodeAt = useRef(0);
  const dismissed = useRef<{ id: string; until: number } | null>(null);
  const suggestStreak = useRef<{ id: string; n: number } | null>(null);
  const hlTimer = useRef<number>();

  const flash = useCallback((kind: Highlight["kind"], label: string | null, ms = 900) => {
    window.clearTimeout(hlTimer.current);
    setHighlight({ kind, label });
    hlTimer.current = window.setTimeout(() => setHighlight({ kind: "none", label: null }), ms);
  }, []);
  useEffect(() => () => window.clearTimeout(hlTimer.current), []);

  // ── visual matcher ────────────────────────────────────────────────────
  const visual = useRef<VisualRecognitionService | null>(null);
  useEffect(() => {
    if (!pos.ownerKey || settings.visualMode === "off" || !pos.inventory.length) return;
    const svc = visual.current ?? new VisualRecognitionService(pos.ownerKey);
    visual.current = svc;
    let alive = true;
    const run = () =>
      void svc.load(pos.inventory, () => alive && setVisualStats({ products: svc.productCount, views: svc.referenceCount }));
    const idle = (window as unknown as { requestIdleCallback?: (cb: () => void) => number }).requestIdleCallback;
    if (idle) idle(run);
    else window.setTimeout(run, 600);
    return () => {
      alive = false;
    };
  }, [pos.ownerKey, pos.inventory, settings.visualMode]);

  const teach = useCallback((productId: string, region?: Pixels | null) => {
    const svc = visual.current;
    if (!svc) return;
    const r = region ?? finder.current?.captureRegion();
    if (!r) return;
    void svc.teach(productId, r).then((ok) => {
      if (ok) setVisualStats({ products: svc.productCount, views: svc.referenceCount });
    });
  }, []);

  // ── registering a code (camera, keyboard scanner, search) ────────────
  const registerCode = useCallback(
    (code: string, source: "camera" | "wedge") => {
      const r = pos.addByCode(code, source);
      if (r.ok) {
        lastBarcodeAt.current = Date.now();
        setLastScanMs(r.ms);
        setSuggestion(null);
        posFeedback("scan");
        flash("hit", `${r.line.name} · ${r.quantity}`);
        // A verified barcode read teaches the visual matcher what this product looks like here.
        if (source === "camera" && r.line.productId && settings.visualMode !== "off") teach(r.line.productId);
        return;
      }
      posFeedback("error");
      if (r.reason === "unknown") {
        flash("miss", ui("Ntikiri mu bicuruzwa", "Not in your products"), 1400);
        toast.error(ui(`Nta gicuruzwa gifite kode ${code}`, `No product with code ${code}`), {
          action: {
            label: ui("Shakisha", "Search"),
            onClick: () => {
              setSearchSeed(code);
              setSheet("search");
            },
          },
        });
      } else if (r.reason === "out_of_stock") {
        flash("miss", ui("Byashize", "Out of stock"), 1400);
        toast.error(`${r.item?.item_name}: ${ui("byashize mu bubiko", "out of stock")}`);
      } else if (r.reason === "stock_limit") {
        flash("miss", ui("Sitoki ntihagije", "Not enough stock"), 1400);
        toast.error(`${r.item?.item_name}: ${ui("hasigaye", "only")} ${r.stock} ${ui("", "in stock")}`.trim());
      } else {
        toast.error(ui("Iki gicuruzwa ntikiboneka ubu", "This product is not available for sale"));
      }
    },
    [flash, pos, settings.visualMode, teach]
  );

  const onCodes = useCallback(
    (codes: DecodedCode[], at: number) => {
      const values = codes.map((c) => normalizeScan(c.rawValue, c.format)).filter((v): v is string => Boolean(v));
      if (capturingQr) {
        const qr = codes.find((c) => c.format === "qr_code" && c.rawValue.trim());
        if (qr) {
          writePosSettings({ paymentQrPayload: qr.rawValue.trim() });
          setCapturingQr(false);
          posFeedback("success");
          flash("hit", ui("QR yo kwishyura yabitswe", "Payment QR saved"), 1400);
          toast.success(ui("QR yo kwishyura yabitswe. Izagaragara igihe cyo kwishyura.", "Payment QR saved. It will show at checkout."));
        }
        return;
      }
      const accepted = gate.current.push(values, at);
      if (accepted) registerCode(accepted, "camera");
    },
    [capturingQr, flash, registerCode]
  );

  const onRegion = useCallback(
    (region: Pixels, at: number) => {
      const svc = visual.current;
      if (!svc || settings.visualMode === "off" || sheet) return;
      if (Date.now() - lastBarcodeAt.current < 1800) return; // barcode first
      const m = svc.match(region, settings.visualThreshold);
      const top = m?.candidates[0];
      if (!m || !top || (dismissed.current && dismissed.current.id === top.productId && dismissed.current.until > Date.now())) {
        suggestStreak.current = null;
        visualGate.current.empty(at);
        setSuggestion((s) => (s ? null : s));
        return;
      }
      if (settings.visualMode === "auto" && m.confident) {
        const id = visualGate.current.push([m.confident.productId], at);
        if (id) {
          const r = pos.addProduct(m.confident.item, "visual", 1);
          if (r.ok) {
            posFeedback("added");
            flash("hit", `${r.line.name} · ${Math.round(m.confident.score * 100)}%`);
            setSuggestion(null);
          }
          return;
        }
      }
      // Show only after the same top answer held for two looks, so it does not flicker.
      suggestStreak.current = suggestStreak.current?.id === top.productId ? { id: top.productId, n: suggestStreak.current.n + 1 } : { id: top.productId, n: 1 };
      if (suggestStreak.current.n >= 2) {
        setSuggestion(m);
        setHighlight({ kind: "suggest", label: `${ui("Bisa na", "Looks like")} ${top.item.item_name}` });
      }
    },
    [flash, pos, settings.visualMode, settings.visualThreshold, sheet]
  );

  const acceptSuggestion = (item: InventoryItem) => {
    const region = finder.current?.captureRegion();
    const r = pos.addProduct(item, "visual", 1);
    if (r.ok) {
      posFeedback("added");
      flash("hit", `${r.line.name} · ${r.quantity}`);
      teach(item.id, region);
    } else {
      posFeedback("error");
      toast.error(r.reason === "stock_limit" ? `${item.item_name}: ${ui("sitoki ntihagije", "not enough stock")}` : ui("Ntibyakunze", "Could not add"));
    }
    setSuggestion(null);
    dismissed.current = { id: item.id, until: Date.now() + 2500 };
  };

  // ── keyboard-wedge scanners: work without focusing anything ──────────
  const onWedge = useCallback(
    (raw: string) => {
      const code = normalizeScan(stripAffixes(raw, settings.scannerPrefix, settings.scannerSuffix));
      if (code) registerCode(code, "wedge");
    },
    [registerCode, settings.scannerPrefix, settings.scannerSuffix]
  );
  useBarcodeScanner({ onScan: onWedge, enabled: sheet !== "amount" && sheet !== "settings" });

  // ── derived ──────────────────────────────────────────────────────────
  const latest = useMemo(() => {
    if (!bill?.lines.length) return null;
    return bill.lines.find((l) => l.key === pos.lastAdded?.key) ?? bill.lines[0];
  }, [bill?.lines, pos.lastAdded?.key]);

  const editing = useMemo<AmountDraft | null>(() => {
    const l = editKey ? bill?.lines.find((x) => x.key === editKey) : null;
    return l ? { name: l.name, note: l.note ?? "", unitPrice: l.unitPrice, quantity: l.quantity, taxType: l.taxType } : null;
  }, [bill?.lines, editKey]);

  const cameraBlocked = camStatus === "denied" || camStatus === "unavailable" || camStatus === "error";

  if (pos.error) {
    return (
      <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="font-semibold">{pos.error}</p>
        <button type="button" className="sella-btn-confirm max-w-xs" onClick={() => navigate("/dashboard")}>
          {ui("Subira ahabanza", "Back to home")}
        </button>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-slate-100 dark:bg-slate-950">
      {/* ── camera, upper 55% ── */}
      <div className="relative h-[55%] min-h-[300px] shrink-0 overflow-hidden rounded-b-[30px] bg-black">
        <CameraViewfinder
          ref={finder}
          paused={paused || sheet === "amount" || sheet === "settings"}
          visualOn={settings.visualMode !== "off" && !capturingQr}
          highlight={capturingQr ? "suggest" : highlight.kind}
          label={capturingQr ? ui("Erekana QR yawe yo kwishyura", "Show your payment QR sticker") : highlight.label}
          onCodes={onCodes}
          onRegion={onRegion}
          onStatus={(s, info) => {
            setCamStatus(s);
            setTorchAvail(info.torch);
            setCameraCount(info.cameras);
            setEngine(info.engine);
          }}
        />

        {/* top bar */}
        <div className="absolute inset-x-0 top-0 flex items-center justify-between gap-2 bg-gradient-to-b from-black/55 to-transparent px-3 pb-6 pt-[max(env(safe-area-inset-top),10px)]">
          <button type="button" onClick={() => navigate("/dashboard")} aria-label={ui("Funga kasi", "Close billing")} className="flex h-11 w-11 items-center justify-center rounded-full bg-black/35 text-white backdrop-blur active:scale-95">
            <X size={20} />
          </button>
          <div className="min-w-0 text-center text-white">
            <p className="text-[15px] font-semibold">{ui("Fagitire nshya", "New bill")}</p>
            <p className="text-[11px] text-white/70" role="status" aria-live="polite">
              {paused
                ? ui("Byahagaritswe", "Scanning paused")
                : camStatus === "live"
                  ? ui("Irasikana…", "Scanning…")
                  : camStatus === "starting"
                    ? ui("Kamera irafunguka…", "Opening camera…")
                    : camStatus === "denied"
                      ? ui("Kamera ntiyemewe", "Camera not allowed")
                      : cameraBlocked
                        ? ui("Kamera ntiboneka", "Camera unavailable")
                      : ""}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            {cameraCount > 1 ? (
              <button type="button" onClick={() => finder.current?.switchCamera()} aria-label={ui("Hindura kamera", "Switch camera")} className="flex h-11 w-11 items-center justify-center rounded-full bg-black/35 text-white backdrop-blur active:scale-95">
                <SwitchCamera size={19} />
              </button>
            ) : null}
            {torchAvail ? (
              <button
                type="button"
                aria-pressed={torchOn}
                onClick={() => void finder.current?.toggleTorch().then(setTorchOn)}
                aria-label={ui("Itara", "Flashlight")}
                className={cn("flex h-11 w-11 items-center justify-center rounded-full backdrop-blur active:scale-95", torchOn ? "bg-white text-slate-900" : "bg-black/35 text-white")}
              >
                {torchOn ? <FlashlightOff size={19} /> : <Flashlight size={19} />}
              </button>
            ) : null}
            <button type="button" onClick={() => setSheet("settings")} aria-label={ui("Igenamiterere", "Till settings")} className="flex h-11 w-11 items-center justify-center rounded-full bg-black/35 text-white backdrop-blur active:scale-95">
              <Settings2 size={19} />
            </button>
          </div>
        </div>

        {cameraBlocked ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950/85 px-8 text-center text-white">
            <CameraOff size={30} className="text-white/70" />
            <p className="text-[15px] font-semibold">
              {camStatus === "denied" ? ui("Sella ntiyemerewe gukoresha kamera", "Camera permission is off") : ui("Kamera ntiboneka kuri iki gikoresho", "No camera on this device")}
            </p>
            <p className="text-xs text-white/70">
              {camStatus === "denied"
                ? ui("Yifungure mu igenamiterere rya telefone. Scanner ya Bluetooth n'ishakisha birakora.", "Allow it in your phone's settings. Bluetooth scanners and search still work.")
                : ui("Koresha scanner ya Bluetooth/USB, ishakisha cyangwa amafaranga.", "Use a Bluetooth/USB scanner, search or a custom amount.")}
            </p>
          </div>
        ) : null}

        {paused && !cameraBlocked ? (
          <button type="button" onClick={() => setPaused(false)} className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950/55 text-white">
            <Play size={34} />
            <span className="text-sm font-semibold">{ui("Komeza gusikana", "Resume scanning")}</span>
          </button>
        ) : null}

        {/* quick actions */}
        <div className="absolute inset-x-0 bottom-0 flex items-start justify-center gap-5 bg-gradient-to-t from-black/60 to-transparent px-4 pb-4 pt-10">
          {[
            { key: "amount", icon: Banknote, label: ui("Amafaranga", "Amount"), onClick: () => { setEditKey(null); setSheet("amount"); } },
            { key: "manual", icon: Keyboard, label: ui("Hitamo", "Browse"), onClick: () => setSheet("catalog") },
            { key: "search", icon: Search, label: ui("Shakisha", "Search"), onClick: () => { setSearchSeed(""); setSheet("search"); } },
            { key: "pause", icon: paused ? Play : Pause, label: paused ? ui("Komeza", "Resume") : ui("Hagarika", "Pause"), onClick: () => setPaused((p) => !p), pressed: paused },
          ].map((b) => (
            <button key={b.key} type="button" onClick={b.onClick} aria-pressed={b.pressed} className="flex w-[66px] flex-col items-center gap-1.5 text-white">
              <span className={cn("flex h-[52px] w-[52px] items-center justify-center rounded-full ring-1 ring-white/25 backdrop-blur-md active:scale-95", b.pressed ? "bg-white text-slate-900" : "bg-white/15")}>
                <b.icon size={21} />
              </span>
              <span className="max-w-full truncate text-[11px] font-medium leading-tight">{b.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* ── lower 45% ── */}
      <div className="flex min-h-0 flex-1 flex-col gap-2.5 px-3 pt-3 pb-[max(env(safe-area-inset-bottom),12px)]">
        {suggestion && suggestion.candidates.length ? (
          <section aria-label={ui("Ibishoboka", "Possible matches")} className="rounded-2xl bg-white px-3 py-2.5 ring-1 ring-[#1A6FFF]/30 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#1A6FFF]">{ui("Bisa na…", "Looks like…")}</p>
              <button
                type="button"
                onClick={() => {
                  dismissed.current = { id: suggestion.candidates[0].productId, until: Date.now() + 4000 };
                  setSuggestion(null);
                  setHighlight({ kind: "none", label: null });
                }}
                className="min-h-8 px-2 text-xs font-semibold text-slate-500"
              >
                {ui("Si cyo", "Not these")}
              </button>
            </div>
            <div className="mt-1.5 flex gap-2 overflow-x-auto">
              {suggestion.candidates.map((c) => (
                <button key={c.productId} type="button" onClick={() => acceptSuggestion(c.item)} className="flex min-h-12 shrink-0 items-center gap-2 rounded-xl border border-slate-200 py-1.5 pl-1.5 pr-3 text-left dark:border-white/10">
                  <Thumb item={c.item} size={36} />
                  <span>
                    <span className="block max-w-[140px] truncate text-[13px] font-semibold">{c.item.item_name}</span>
                    <span className="block text-[11px] text-slate-500 tabular-nums">
                      {formatCurrency(c.item.selling_price)} · {Math.round(c.score * 100)}%
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </section>
        ) : null}

        <LatestScanCard
          line={latest}
          pulseKey={pos.lastAdded?.at ?? null}
          onQty={(n) => {
            if (!latest) return;
            const r = pos.setQuantity(latest.key, n);
            if (!r.ok && r.stock != null) {
              posFeedback("error");
              toast.error(`${ui("Hasigaye", "Only")} ${r.stock} ${ui("", "in stock")}`.trim());
            }
          }}
          onRemove={() => latest && pos.removeLine(latest.key)}
          onEditCustom={() => {
            if (latest?.kind === "custom") {
              setEditKey(latest.key);
              setSheet("amount");
            }
          }}
        />

        {bill && bill.lines.length > 1 ? (
          <p className="px-1 text-xs text-slate-500">
            {ui(`Ku gaseke: ${bill.lines.length} ubwoko`, `${bill.lines.length} different items on this bill`)}
          </p>
        ) : null}

        <div className="mt-auto flex items-center gap-2">
          <button
            type="button"
            onClick={() => navigate("/pos/held")}
            aria-label={ui("Fagitire zabitswe", "Saved bills")}
            className="flex h-[58px] w-[58px] shrink-0 items-center justify-center rounded-[20px] bg-white text-slate-700 ring-1 ring-slate-200 active:scale-95 dark:bg-slate-900 dark:text-white dark:ring-white/10"
          >
            <Bookmark size={20} />
          </button>
          <div className="min-w-0 flex-1">
            <CartStickyButton units={totals.units} total={totals.total} bump={pos.lastAdded?.at ?? 0} onClick={() => navigate("/pos/cart")} />
          </div>
        </div>
      </div>

      <AmountSheet
        open={sheet === "amount"}
        onClose={() => {
          setSheet(null);
          setEditKey(null);
        }}
        initial={editing}
        defaultTax={settings.defaultTaxType}
        showTax={settings.vatRegistered}
        onConfirm={(d) => {
          if (editKey) pos.updateCustom(editKey, { name: d.name, note: d.note, unitPrice: d.unitPrice, quantity: d.quantity, taxType: d.taxType });
          else pos.addCustom(d);
          posFeedback("added");
          setSheet(null);
          setEditKey(null);
        }}
      />
      <ProductPickerSheet
        open={sheet === "catalog" || sheet === "search"}
        mode={sheet === "search" ? "search" : "catalog"}
        initialQuery={sheet === "search" ? searchSeed : ""}
        onClose={() => setSheet(null)}
        inventory={pos.inventory}
        loading={pos.inventoryLoading}
        stockLeft={pos.stockLeft}
        onPick={(item, qty) => {
          const r = pos.addProduct(item, sheet === "search" ? "search" : "manual", qty);
          if (r.ok) {
            posFeedback("added");
            toast.success(`${item.item_name} · ${r.quantity}`, { icon: <Check size={16} />, duration: 1200 });
            setSheet(null);
          } else {
            posFeedback("error");
            toast.error(r.reason === "stock_limit" ? `${ui("Hasigaye", "Only")} ${r.stock}` : ui("Byashize", "Out of stock"));
          }
        }}
      />
      <PosSettingsSheet
        open={sheet === "settings"}
        onClose={() => setSheet(null)}
        visualStats={visualStats}
        lastScanMs={lastScanMs}
        engine={engine}
        onCapturePaymentQr={() => {
          setPaused(false);
          setCapturingQr(true);
        }}
      />
    </div>
  );
}
