/**
 * Full-screen barcode scanner used by Inventory (find / add a product) and
 * Stock receiving. Same camera engine as the till.
 *
 * - Camera: two agreeing reads before a code counts, and the same code is not
 *   taken again until it has left the frame (ScanGate).
 * - USB / Bluetooth scanners that type like a keyboard work while it is open.
 * - "Type the code" is always there, so a phone without a camera still works.
 * - QR codes are accepted only when they look like a product code.
 *
 * `onScan` decides what the code means and answers with what to show on the
 * frame (product found, new code, problem). In "single" mode the caller
 * normally closes the sheet from onScan.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Flashlight, FlashlightOff, Keyboard, SwitchCamera, X } from "lucide-react";
import { CameraViewfinder, type CameraStatus, type ViewfinderHandle } from "@/components/pos/CameraViewfinder";
import type { DecodedCode } from "@/services/pos/barcodeScanner";
import { guessFormat, isProductQr, normalizeScan, ScanGate, type ScanResult } from "@/lib/pos/scanCodes";
import { posFeedback } from "@/lib/pos/feedback";
import { useBarcodeScanner } from "@/hooks/useBarcodeScanner";
import { ui } from "@/lib/uiLang";
import { cn } from "@/lib/utils";

export type ScanFeedback = { tone: "hit" | "suggest" | "miss"; label: string } | null;

type Props = {
  title: string;
  /** One line under the title, e.g. "Point at the product barcode". */
  hint?: string;
  onScan: (result: ScanResult & { source: "camera" | "keyboard" | "typed" }) => ScanFeedback | Promise<ScanFeedback>;
  onClose: () => void;
  /** Shown under the camera (e.g. the list of received items). */
  children?: ReactNode;
  /** Camera height share in continuous mode (default: full screen). */
  compact?: boolean;
};

export function ScanSheet({ title, hint, onScan, onClose, children, compact = false }: Props) {
  const finder = useRef<ViewfinderHandle>(null);
  const gate = useRef(new ScanGate({ confirmFrames: 2, cooldownMs: 1500, goneMs: 800 }));
  const [status, setStatus] = useState<CameraStatus>("idle");
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [cameras, setCameras] = useState(0);
  const [highlight, setHighlight] = useState<{ kind: "none" | "hit" | "suggest" | "miss"; label: string | null }>({ kind: "none", label: null });
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const flashTimer = useRef<number | null>(null);
  const busyRef = useRef(false);

  // Lock page scroll; Escape closes.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
      if (flashTimer.current) window.clearTimeout(flashTimer.current);
    };
  }, [onClose]);

  const show = useCallback((fb: ScanFeedback, ms = 1600) => {
    if (flashTimer.current) window.clearTimeout(flashTimer.current);
    if (!fb) {
      setHighlight({ kind: "none", label: null });
      return;
    }
    setHighlight({ kind: fb.tone, label: fb.label });
    flashTimer.current = window.setTimeout(() => setHighlight({ kind: "none", label: null }), ms);
  }, []);

  const handle = useCallback(
    async (result: ScanResult & { source: "camera" | "keyboard" | "typed" }) => {
      if (busyRef.current) return;
      busyRef.current = true;
      setBusy(true);
      try {
        const fb = await onScan(result);
        if (fb) {
          posFeedback(fb.tone === "miss" ? "error" : fb.tone === "hit" ? "added" : "scan");
          show(fb);
        }
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [onScan, show]
  );

  const onCodes = useCallback(
    (codes: DecodedCode[], at: number) => {
      const usable: { value: string; format: string }[] = [];
      let rejectedQr = false;
      for (const c of codes) {
        if (c.format === "qr_code" && !isProductQr(c.rawValue)) {
          rejectedQr = true;
          continue;
        }
        const v = normalizeScan(c.rawValue, c.format);
        if (v) usable.push({ value: v, format: c.format === "upc_e" ? "upc_a" : c.format });
      }
      if (!usable.length && rejectedQr) {
        show({ tone: "miss", label: ui("Iyi QR si kode y'igicuruzwa", "This QR code is not a product code") }, 1200);
      }
      const accepted = gate.current.push(
        usable.map((u) => u.value),
        at
      );
      if (!accepted) return;
      const fmt = usable.find((u) => u.value === accepted)?.format ?? null;
      void handle({ code: accepted, format: fmt, source: "camera" });
    },
    [handle, show]
  );

  const onWedge = useCallback(
    (raw: string) => {
      const code = normalizeScan(raw);
      if (code) void handle({ code, format: guessFormat(code), source: "keyboard" });
    },
    [handle]
  );
  useBarcodeScanner({ onScan: onWedge, enabled: !typing });

  const submitTyped = () => {
    const code = normalizeScan(typed);
    if (!code) {
      show({ tone: "miss", label: ui("Andika kode yuzuye", "Enter the full code") }, 1200);
      return;
    }
    setTyped("");
    setTyping(false);
    void handle({ code, format: guessFormat(code) ?? "manual", source: "typed" });
  };

  const toggleTorch = async () => {
    const on = await finder.current?.toggleTorch();
    setTorchOn(Boolean(on));
  };

  const blocked = status === "denied" || status === "unavailable" || status === "error";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-[140] flex flex-col bg-slate-950 text-white"
    >
      <div className={cn("relative w-full overflow-hidden", compact ? "h-[46%] min-h-[260px] shrink-0" : "flex-1")}>
        {!blocked ? (
          <CameraViewfinder
            ref={finder}
            paused={typing}
            visualOn={false}
            highlight={highlight.kind}
            label={highlight.label}
            onCodes={onCodes}
            onStatus={(s, info) => {
              setStatus(s);
              setTorchSupported(info.torch);
              setCameras(info.cameras);
            }}
          />
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-8 text-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-white/10" aria-hidden="true">
              <Keyboard size={24} />
            </span>
            <p className="text-[16px] font-semibold">
              {status === "denied"
                ? ui("Sella ntiyemerewe gukoresha kamera", "Camera access is off")
                : ui("Kamera ntiboneka kuri iki gikoresho", "No camera on this device")}
            </p>
            <p className="max-w-xs text-[13px] leading-relaxed text-white/70">
              {status === "denied"
                ? ui(
                    "Jya muri Settings za telefone → Sella → Camera, uyemerere. Ushobora no kwandika kode cyangwa gukoresha scanner ya Bluetooth.",
                    "Open your phone's Settings → Sella → Camera and allow it. You can also type the code or use a Bluetooth scanner."
                  )
                : ui(
                    "Andika kode cyangwa ukoreshe scanner ya USB / Bluetooth.",
                    "Type the code, or use a USB / Bluetooth scanner."
                  )}
            </p>
          </div>
        )}

        {/* top bar */}
        <div className="absolute inset-x-0 top-0 flex items-start gap-2 bg-gradient-to-b from-black/70 to-transparent px-3 pb-8 pt-[max(env(safe-area-inset-top),12px)]">
          <button
            type="button"
            onClick={onClose}
            aria-label={ui("Funga", "Close")}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-black/40 backdrop-blur active:scale-95"
          >
            <X size={20} />
          </button>
          <div className="min-w-0 flex-1 pt-1 text-center">
            <p className="truncate text-[15px] font-semibold">{title}</p>
            <p className="truncate text-[12px] text-white/75" role="status" aria-live="polite">
              {busy
                ? ui("Irashakisha…", "Looking it up…")
                : status === "starting"
                  ? ui("Kamera irafunguka…", "Opening camera…")
                  : hint ?? ui("Erekeza kamera kuri barikode", "Point the camera at a barcode")}
            </p>
          </div>
          <div className="flex shrink-0 gap-1.5">
            {torchSupported ? (
              <button
                type="button"
                onClick={() => void toggleTorch()}
                aria-pressed={torchOn}
                aria-label={torchOn ? ui("Zimya itara", "Turn off the light") : ui("Fungura itara", "Turn on the light")}
                className={cn(
                  "flex h-11 w-11 items-center justify-center rounded-full backdrop-blur active:scale-95",
                  torchOn ? "bg-white text-slate-900" : "bg-black/40"
                )}
              >
                {torchOn ? <FlashlightOff size={19} /> : <Flashlight size={19} />}
              </button>
            ) : null}
            {cameras > 1 ? (
              <button
                type="button"
                onClick={() => finder.current?.switchCamera()}
                aria-label={ui("Hindura kamera", "Switch camera")}
                className="flex h-11 w-11 items-center justify-center rounded-full bg-black/40 backdrop-blur active:scale-95"
              >
                <SwitchCamera size={19} />
              </button>
            ) : null}
            {!torchSupported && cameras <= 1 ? <span className="h-11 w-11" aria-hidden="true" /> : null}
          </div>
        </div>

        {/* type the code */}
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent px-4 pb-4 pt-10">
          {typing ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                submitTyped();
              }}
              className="mx-auto flex max-w-md gap-2"
            >
              <input
                autoFocus
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                inputMode="text"
                autoCapitalize="characters"
                autoComplete="off"
                enterKeyHint="search"
                placeholder={ui("Andika kode ya barikode", "Type the barcode number")}
                aria-label={ui("Kode ya barikode", "Barcode number")}
                className="h-12 min-w-0 flex-1 rounded-xl border border-white/20 bg-white/95 px-3 font-mono text-[16px] tracking-wide text-slate-900 outline-none focus:ring-4 focus:ring-[#1A6FFF]/40"
              />
              <button type="submit" className="h-12 rounded-xl bg-[#1A6FFF] px-4 text-[14px] font-semibold">
                {ui("Emeza", "Find")}
              </button>
              <button
                type="button"
                onClick={() => setTyping(false)}
                aria-label={ui("Subira kuri kamera", "Back to camera")}
                className="h-12 w-12 shrink-0 rounded-xl bg-white/15"
              >
                <X size={18} className="mx-auto" />
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setTyping(true)}
              className="mx-auto flex h-12 items-center gap-2 rounded-full bg-white/15 px-5 text-[14px] font-semibold ring-1 ring-white/25 backdrop-blur-md active:scale-[0.98]"
            >
              <Keyboard size={18} aria-hidden="true" />
              {ui("Andika kode", "Type the code")}
            </button>
          )}
        </div>
      </div>

      {children ? (
        <div className="flex min-h-0 flex-1 flex-col bg-slate-100 text-slate-900 dark:bg-slate-950 dark:text-white">{children}</div>
      ) : null}
    </div>
  );
}
