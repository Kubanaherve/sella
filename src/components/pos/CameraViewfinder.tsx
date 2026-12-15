/**
 * Live camera for the till: barcode frames go to the decoder worker; the
 * region inside the scan frame goes to visual matching. One frame in flight
 * at a time, ~9 decodes/s, and the camera is released when the screen closes,
 * the app goes to the background, or the component unmounts.
 */
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { BarcodeScannerService, cameraAvailable, type DecodedCode } from "@/services/pos/barcodeScanner";
import type { Pixels } from "@/lib/pos/visualDescriptor";
import { cn } from "@/lib/utils";

export type CameraStatus = "idle" | "starting" | "live" | "denied" | "unavailable" | "error";

export type ViewfinderHandle = {
  /** Pixels inside the scan frame right now (for teaching the visual matcher). */
  captureRegion: () => Pixels | null;
  toggleTorch: () => Promise<boolean>;
  switchCamera: () => void;
};

type Props = {
  paused: boolean;
  visualOn: boolean;
  /** Highlight the frame: a code or product was just recognised / offered. */
  highlight: "none" | "hit" | "suggest" | "miss";
  label?: string | null;
  onCodes: (codes: DecodedCode[], at: number) => void;
  onRegion?: (region: Pixels, at: number) => void;
  onStatus?: (s: CameraStatus, info: { torch: boolean; cameras: number; engine: string | null }) => void;
};

const DECODE_EVERY_MS = 110;
const VISUAL_EVERY_MS = 420;
const MAX_DECODE_WIDTH = 960;

export const CameraViewfinder = forwardRef<ViewfinderHandle, Props>(function CameraViewfinder(
  { paused, visualOn, highlight, label, onCodes, onRegion, onStatus },
  ref
) {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const scanner = useRef<BarcodeScannerService | null>(null);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const regionCanvas = useRef<HTMLCanvasElement | null>(null);
  const [status, setStatus] = useState<CameraStatus>("idle");
  const [deviceIdx, setDeviceIdx] = useState(0);
  const [visible, setVisible] = useState(() => typeof document === "undefined" || document.visibilityState === "visible");
  const torchOn = useRef(false);
  const devices = useRef<MediaDeviceInfo[]>([]);
  const latest = useRef({ paused, visualOn, onCodes, onRegion, onStatus });
  latest.current = { paused, visualOn, onCodes, onRegion, onStatus };

  const report = useCallback((s: CameraStatus) => {
    setStatus(s);
    const track = stream.current?.getVideoTracks()[0];
    const caps = (track?.getCapabilities?.() ?? {}) as MediaTrackCapabilities & { torch?: boolean };
    latest.current.onStatus?.(s, {
      torch: Boolean(caps.torch),
      cameras: devices.current.length,
      engine: scanner.current?.engine ?? null,
    });
  }, []);

  useEffect(() => {
    const onVis = () => setVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  const captureRegion = useCallback((): Pixels | null => {
    const v = video.current;
    if (!v || v.readyState < 2 || !v.videoWidth) return null;
    const n = 96;
    const c = (regionCanvas.current ??= document.createElement("canvas"));
    c.width = n;
    c.height = n;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    // Same square the reticle shows: 62% of the shorter side, centred.
    const side = Math.min(v.videoWidth, v.videoHeight) * 0.62;
    ctx.drawImage(v, (v.videoWidth - side) / 2, (v.videoHeight - side) / 2, side, side, 0, 0, n, n);
    const d = ctx.getImageData(0, 0, n, n);
    return { width: n, height: n, data: d.data };
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      captureRegion,
      async toggleTorch() {
        const track = stream.current?.getVideoTracks()[0];
        if (!track) return false;
        const next = !torchOn.current;
        try {
          await track.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] });
          torchOn.current = next;
        } catch {
          torchOn.current = false;
        }
        return torchOn.current;
      },
      switchCamera() {
        if (devices.current.length > 1) setDeviceIdx((i) => (i + 1) % devices.current.length);
      },
    }),
    [captureRegion]
  );

  useEffect(() => {
    if (!visible) return;
    if (!cameraAvailable()) {
      report("unavailable");
      return;
    }
    let cancelled = false;
    let raf = 0;
    let busy = false;
    let lastDecode = 0;
    let lastVisual = 0;
    const svc = new BarcodeScannerService();
    scanner.current = svc;
    const videoEl = video.current;
    report("starting");

    void (async () => {
      try {
        const chosen = devices.current[deviceIdx]?.deviceId;
        const s = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: chosen
            ? { deviceId: { exact: chosen }, width: { ideal: 1280 }, height: { ideal: 720 } }
            : { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
        });
        if (cancelled) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        stream.current = s;
        torchOn.current = false;
        if (!devices.current.length) {
          try {
            const all = await navigator.mediaDevices.enumerateDevices();
            const cams = all.filter((d) => d.kind === "videoinput");
            // Back camera first.
            devices.current = cams.sort((a, b) => Number(/back|rear|environment/i.test(b.label)) - Number(/back|rear|environment/i.test(a.label)));
          } catch {
            devices.current = [];
          }
        }
        const v = video.current!;
        v.srcObject = s;
        await v.play().catch(() => undefined);
        await svc.start().catch(() => undefined);
        if (cancelled) return;
        report("live");

        const tick = () => {
          if (cancelled) return;
          raf = requestAnimationFrame(tick);
          const now = performance.now();
          if (latest.current.paused || v.readyState < 2 || !v.videoWidth) return;

          if (latest.current.visualOn && latest.current.onRegion && now - lastVisual >= VISUAL_EVERY_MS) {
            lastVisual = now;
            const region = captureRegion();
            if (region) latest.current.onRegion(region, Date.now());
          }

          if (busy || now - lastDecode < DECODE_EVERY_MS) return;
          lastDecode = now;
          const scale = Math.min(1, MAX_DECODE_WIDTH / v.videoWidth);
          const w = Math.round(v.videoWidth * scale);
          const h = Math.round(v.videoHeight * scale);
          const c = (canvas.current ??= document.createElement("canvas"));
          if (c.width !== w) c.width = w;
          if (c.height !== h) c.height = h;
          const ctx = c.getContext("2d", { willReadFrequently: true });
          if (!ctx) return;
          ctx.drawImage(v, 0, 0, w, h);
          const img = ctx.getImageData(0, 0, w, h);
          busy = true;
          svc
            .decode(img)
            .then((r) => {
              if (!cancelled && !latest.current.paused) latest.current.onCodes(r.codes, Date.now());
            })
            .catch(() => undefined)
            .finally(() => {
              busy = false;
            });
        };
        raf = requestAnimationFrame(tick);
      } catch (err) {
        if (cancelled) return;
        const name = err instanceof DOMException ? err.name : "";
        report(name === "NotAllowedError" || name === "SecurityError" ? "denied" : name === "NotFoundError" ? "unavailable" : "error");
      }
    })();

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      svc.stop();
      scanner.current = null;
      stream.current?.getTracks().forEach((t) => t.stop());
      stream.current = null;
      if (videoEl) videoEl.srcObject = null;
    };
  }, [visible, deviceIdx, captureRegion, report]);

  const live = status === "live";
  return (
    <div className="absolute inset-0 overflow-hidden bg-black">
      <video ref={video} className="h-full w-full object-cover" playsInline muted aria-hidden="true" />
      {/* Scan frame: dims the outside, square in the middle (the matching region). */}
      <div aria-hidden className="pointer-events-none absolute inset-0 flex items-center justify-center">
        <div
          className={cn(
            "relative aspect-square w-[min(62vmin,300px)] rounded-[26px] transition-[box-shadow,transform] duration-200",
            "shadow-[0_0_0_100vmax_rgba(2,6,23,0.42)]",
            highlight === "hit" && "scale-[1.03]"
          )}
        >
          {(["tl", "tr", "bl", "br"] as const).map((c) => (
            <span
              key={c}
              className={cn(
                "absolute h-9 w-9 border-[3.5px] transition-colors duration-150",
                highlight === "hit"
                  ? "border-emerald-400"
                  : highlight === "suggest"
                    ? "border-[#1A6FFF]"
                    : highlight === "miss"
                      ? "border-rose-400"
                      : "border-white/95",
                c === "tl" && "left-0 top-0 rounded-tl-[22px] border-b-0 border-r-0",
                c === "tr" && "right-0 top-0 rounded-tr-[22px] border-b-0 border-l-0",
                c === "bl" && "bottom-0 left-0 rounded-bl-[22px] border-r-0 border-t-0",
                c === "br" && "bottom-0 right-0 rounded-br-[22px] border-l-0 border-t-0"
              )}
            />
          ))}
          {highlight === "suggest" ? <span className="absolute inset-0 rounded-[26px] ring-2 ring-[#1A6FFF]/80 ring-offset-0" /> : null}
          {live && !paused ? <span className="sella-scanline absolute inset-x-5 h-[2px] rounded-full" /> : null}
          {label ? (
            <span
              className={cn(
                "absolute -bottom-10 left-1/2 max-w-[86vw] -translate-x-1/2 truncate rounded-full px-3 py-1.5 text-[13px] font-semibold text-white shadow-lg",
                highlight === "hit" ? "bg-emerald-600" : highlight === "miss" ? "bg-rose-600" : "bg-[#1A6FFF]"
              )}
            >
              {label}
            </span>
          ) : null}
        </div>
      </div>
    </div>
  );
});
