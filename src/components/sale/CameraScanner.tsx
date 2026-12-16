import { useCallback, useEffect, useRef, useState } from "react";
import { Flashlight, FlashlightOff, SwitchCamera, X } from "lucide-react";
import { ui } from "@/lib/uiLang";
import { cn } from "@/lib/utils";

/**
 * Camera barcode scanning with the browser's own BarcodeDetector (Shape
 * Detection API): no library, no paid service. It exists in Chrome on Android
 * and in Chromium on macOS / ChromeOS; where it is missing (Safari, iOS app,
 * Firefox) the scan button is not shown and USB / Bluetooth scanners and
 * search still work.
 */

type DetectedBarcode = { rawValue: string; format: string };
type BarcodeDetectorLike = { detect: (source: CanvasImageSource) => Promise<DetectedBarcode[]> };
type BarcodeDetectorCtor = {
  new (opts?: { formats?: string[] }): BarcodeDetectorLike;
  getSupportedFormats?: () => Promise<string[]>;
};

/** Retail formats we look for, when the device supports them. */
export const WANTED_FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "qr_code"];

function detectorCtor(): BarcodeDetectorCtor | null {
  if (typeof window === "undefined") return null;
  return (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector ?? null;
}

export function cameraScanSupported(): boolean {
  return Boolean(
    detectorCtor() && typeof navigator !== "undefined" && navigator.mediaDevices?.getUserMedia
  );
}

type Status = "starting" | "scanning" | "denied" | "unavailable";

type Props = {
  open: boolean;
  onClose: () => void;
  /** Called once with the code; the sheet closes itself afterwards. */
  onScan: (code: string) => void;
};

export function CameraScanner({ open, onClose, onScan }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [status, setStatus] = useState<Status>("starting");
  const [facing, setFacing] = useState<"environment" | "user">("environment");
  const [torchAvailable, setTorchAvailable] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [cameraCount, setCameraCount] = useState(0);
  // Latest callbacks, so a parent re-render does not restart the camera.
  const onScanRef = useRef(onScan);
  const onCloseRef = useRef(onClose);
  onScanRef.current = onScan;
  onCloseRef.current = onClose;

  const stop = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  useEffect(() => {
    if (!open) return;
    const Ctor = detectorCtor();
    if (!Ctor || !navigator.mediaDevices?.getUserMedia) {
      setStatus("unavailable");
      return;
    }
    let cancelled = false;
    let frame = 0;
    let lastRun = 0;
    let busy = false;
    setStatus("starting");
    setTorchOn(false);

    void (async () => {
      try {
        const supported = (await Ctor.getSupportedFormats?.()) ?? WANTED_FORMATS;
        const formats = WANTED_FORMATS.filter((f) => supported.includes(f));
        const detector = new Ctor(formats.length ? { formats } : undefined);
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        const track = stream.getVideoTracks()[0];
        const caps = (track?.getCapabilities?.() ?? {}) as MediaTrackCapabilities & { torch?: boolean };
        setTorchAvailable(Boolean(caps.torch));
        try {
          const devices = await navigator.mediaDevices.enumerateDevices();
          setCameraCount(devices.filter((d) => d.kind === "videoinput").length);
        } catch {
          setCameraCount(1);
        }
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play().catch(() => undefined);
        setStatus("scanning");

        const tick = async (t: number) => {
          if (cancelled) return;
          frame = requestAnimationFrame(tick);
          // About 7 reads a second is plenty and spares the battery.
          if (busy || t - lastRun < 140 || video.readyState < 2) return;
          lastRun = t;
          busy = true;
          try {
            const found = await detector.detect(video);
            const code = found.find((b) => b.rawValue?.trim())?.rawValue.trim();
            if (code && !cancelled) {
              cancelled = true;
              cancelAnimationFrame(frame);
              stop();
              onScanRef.current(code);
              onCloseRef.current();
            }
          } catch {
            /* a frame that could not be read: try the next one */
          } finally {
            busy = false;
          }
        };
        frame = requestAnimationFrame(tick);
      } catch (err) {
        if (cancelled) return;
        const name = err instanceof DOMException ? err.name : "";
        setStatus(name === "NotAllowedError" || name === "SecurityError" ? "denied" : "unavailable");
      }
    })();

    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      stop();
    };
  }, [open, facing, stop]);

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] });
      setTorchOn(next);
    } catch {
      setTorchAvailable(false);
    }
  };

  // Escape closes, like the other sheets.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const title = ui("Sikana barcode", "Scan barcode");
  const message =
    status === "denied"
      ? ui(
          "Sella ntiyemerewe gukoresha kamera. Bifungure mu igenamiterere rya telefone, cyangwa ushakishe igicuruzwa ukoresheje izina.",
          "Sella is not allowed to use the camera. Allow it in your phone settings, or search for the item by name."
        )
      : status === "unavailable"
        ? ui(
            "Kamera ntiboneka kuri iki gikoresho. Koresha scanner cyangwa ushakishe ukoresheje izina.",
            "No camera is available on this device. Use a scanner or search by name."
          )
        : status === "starting"
          ? ui("Kamera irimo gufunguka…", "Opening the camera…")
          : ui("Shyira barcode mu kazu.", "Hold the barcode inside the frame.");

  return (
    <div
      className="fixed inset-0 z-[95] flex flex-col bg-black text-white"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="flex items-center justify-between gap-2 px-4 pb-3 pt-[max(env(safe-area-inset-top),12px)]">
        <h2 className="text-base font-semibold">{title}</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label={ui("Funga", "Close")}
          className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10"
        >
          <X size={20} />
        </button>
      </div>

      <div className="relative min-h-0 flex-1 overflow-hidden">
        <video ref={videoRef} className="h-full w-full object-cover" playsInline muted aria-hidden="true" />
        {status === "scanning" ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-1/2 top-1/2 h-40 w-[min(80vw,320px)] -translate-x-1/2 -translate-y-1/2 rounded-2xl border-2 border-white/90 shadow-[0_0_0_100vmax_rgba(0,0,0,0.45)]"
          />
        ) : null}
      </div>

      <div className="space-y-3 px-4 pb-[max(env(safe-area-inset-bottom),16px)] pt-3">
        <p role="status" aria-live="polite" className="text-center text-sm text-white/85">
          {message}
        </p>
        {status === "scanning" && (torchAvailable || cameraCount > 1) ? (
          <div className="flex justify-center gap-3">
            {torchAvailable ? (
              <button
                type="button"
                onClick={() => void toggleTorch()}
                aria-pressed={torchOn}
                className={cn(
                  "flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-semibold",
                  torchOn ? "bg-white text-black" : "bg-white/10 text-white"
                )}
              >
                {torchOn ? <FlashlightOff size={18} /> : <Flashlight size={18} />}
                {ui("Itara", "Light")}
              </button>
            ) : null}
            {cameraCount > 1 ? (
              <button
                type="button"
                onClick={() => setFacing((f) => (f === "environment" ? "user" : "environment"))}
                className="flex min-h-11 items-center gap-2 rounded-full bg-white/10 px-4 text-sm font-semibold"
              >
                <SwitchCamera size={18} />
                {ui("Hindura kamera", "Switch camera")}
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
