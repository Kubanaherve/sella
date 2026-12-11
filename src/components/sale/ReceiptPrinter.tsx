import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion, type PanInfo } from "framer-motion";
import { Player, type PlayerRef } from "@remotion/player";
import { AbsoluteFill, Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { ArrowLeft, ChevronDown, MoreHorizontal, Printer, Send } from "lucide-react";
import { WhatsAppIcon } from "@/components/icons/MessagingIcons";
import { BRAND } from "@/lib/brand";
import { hapticSuccess } from "@/lib/haptics";
import { applyNativeChrome } from "@/lib/nativeChrome";
import { normalizePhoneE164 } from "@/lib/phone";
import type { ReceiptData } from "@/lib/receipt";
import { qrModules, thermalReceiptContent, titleFontPt, type ThermalRow } from "@/lib/receiptThermal";
import { ui } from "@/lib/uiLang";
import { cn } from "@/lib/utils";

/**
 * Sale-complete receipt moment: a printer feeds the receipt out of its slot, a
 * status stamp lands, and the cashier pulls the paper down to tear it off.
 * Tearing reveals the two things they need next: send it to the client or print it.
 *
 * The print sequence is a Remotion composition played by `<Player>`: every
 * position is a pure function of the frame, so the feed is deterministic and
 * frame-accurate, and "Skip" is simply a seek to the last frame. The stage is
 * measured and scaled so printer, receipt and actions always fit one screen.
 * Only transform / opacity are animated, so it stays smooth on budget phones.
 */

type BrandParts = { headline?: string; detail?: string; footerLines: string[] } | null;

type Props = {
  data: ReceiptData;
  brand?: BrandParts;
  /** Open WhatsApp on this client's chat with the receipt. Called straight from the tap. */
  onShare: (phone: string) => void;
  /** Called once when the receipt has finished printing (or the cashier skipped). */
  onPrinted?: () => void;
  onPrint: () => void;
  /** Leave to the full options panel (PDF, SMS, EBM helper). */
  onMore: () => void;
  onDone: () => void;
};

type Phase = "printing" | "ready" | "torn";

const EASE_OUT: [number, number, number, number] = [0.22, 0.61, 0.36, 1];
const PAPER_W = "min(calc(100% - 2.75rem), 21.5rem)";

const STAMP = {
  paid: { color: BRAND.colors.blueStrong, rw: "YISHYUWE", en: "PAID" },
  partial: { color: "#B45309", rw: "IGICE", en: "PART-PAID" },
  credit: { color: "#DC2626", rw: "IDENI", en: "CREDIT" },
} as const;

/* ── Paper edges ── */

function Zigzag({ side, className }: { side: "top" | "bottom"; className?: string }) {
  const id = useId().replace(/:/g, "");
  // Triangles point away from the paper body.
  const d = side === "bottom" ? "M0 0 L6 7 L12 0 Z" : "M0 7 L6 0 L12 7 Z";
  return (
    <svg aria-hidden className={cn("block h-[7px] w-full", className)} preserveAspectRatio="none">
      <defs>
        <pattern id={id} width="12" height="7" patternUnits="userSpaceOnUse">
          <path d={d} fill="#fff" />
        </pattern>
      </defs>
      <rect width="100%" height="7" fill={`url(#${id})`} />
    </svg>
  );
}

/* ── Status stamp (ink look via turbulence) ── */

function StatusStamp({ status, shopName, date }: { status: ReceiptData["paymentStatus"]; shopName: string; date: string }) {
  const id = useId().replace(/:/g, "");
  const s = STAMP[status];
  const ring = `${shopName.toUpperCase().slice(0, 22)} • ${date} •`;
  return (
    <svg viewBox="0 0 120 120" className="h-[5.75rem] w-[5.75rem]" aria-hidden>
      <defs>
        <path id={`arc-${id}`} d="M60 60 m-41 0 a41 41 0 1 1 82 0 a41 41 0 1 1 -82 0" />
      </defs>
      {/* Worn-ink look from uneven dashes. An SVG filter would be richer, but WebKit (iOS)
          paints its region as a pale square on the paper, and it costs more on weak phones. */}
      <g fill="none" stroke={s.color} color={s.color}>
        <circle cx="60" cy="60" r="55" strokeWidth="3.5" strokeDasharray="14 1.2 6 0.8 22 1.5 9 0.7" />
        <circle cx="60" cy="60" r="33" strokeWidth="1.6" strokeDasharray="10 1 18 1.4 7 0.8" />
        <text fontSize="8.6" fontWeight="700" letterSpacing="1.4" fill={s.color} stroke="none" fontFamily="Inter, system-ui, sans-serif">
          <textPath href={`#arc-${id}`} startOffset="0">{ring}</textPath>
        </text>
        <text
          x="60"
          y="64.5"
          textAnchor="middle"
          fontSize={ui(s.rw, s.en).length > 7 ? 10.2 : 14}
          fontWeight="800"
          letterSpacing="0.6"
          fill={s.color}
          stroke="none"
          fontFamily="Sora, Inter, system-ui, sans-serif"
        >
          {ui(s.rw, s.en)}
        </text>
      </g>
    </svg>
  );
}

/* ── The receipt itself ──
 * Same 80 mm thermal receipt the client gets as a PDF (lib/receiptPdf.ts), at
 * about 4.3 px per mm on a 21.5rem paper: black Helvetica, dashed rules.
 */

const THERMAL_FONT = '"Helvetica Neue", Helvetica, Arial, sans-serif';

function DashRule() {
  return (
    <div
      aria-hidden
      className="my-[11px] h-[1.4px]"
      style={{ background: "repeating-linear-gradient(90deg, #000 0 6.2px, transparent 6.2px 9.8px)" }}
    />
  );
}

function ThermalRows({ rows, tight }: { rows: ThermalRow[]; tight?: boolean }) {
  return (
    <div className={tight ? "leading-[17.5px]" : "leading-[20.5px]"}>
      {rows.map((r, i) => (
        <div key={i} className="flex items-start justify-between gap-3">
          <span className="shrink-0">{r.label}</span>
          <span className="min-w-0 break-words text-right tabular-nums">{r.value}</span>
        </div>
      ))}
    </div>
  );
}

function ReceiptQr({ text }: { text: string }) {
  const path = useMemo(() => {
    const qr = qrModules(text);
    let d = "";
    for (let r = 0; r < qr.size; r++) {
      for (let c = 0; c < qr.size; c++) {
        if (!qr.dark(r, c)) continue;
        let run = 1;
        while (c + run < qr.size && qr.dark(r, c + run)) run++;
        d += `M${c} ${r}h${run}v1h-${run}z`;
        c += run - 1;
      }
    }
    return { d, size: qr.size };
  }, [text]);
  return (
    <svg viewBox={`0 0 ${path.size} ${path.size}`} className="block h-[91px] w-[91px]" shapeRendering="crispEdges" aria-hidden>
      <path d={path.d} fill="#000" />
    </svg>
  );
}

/** Width of `text` in mm at 1 pt Helvetica, so the screen picks the same title size as the PDF. */
function helveticaWidthMmAt1pt(text: string): number {
  if (typeof document === "undefined") return 0;
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx) return 0;
  ctx.font = `100px ${THERMAL_FONT}`;
  return (ctx.measureText(text).width / 100) * (25.4 / 72);
}

function ReceiptSheet({ data, brand, stamp }: { data: ReceiptData; brand: BrandParts; stamp?: ReactNode }) {
  const c = useMemo(() => thermalReceiptContent(data, brand), [data, brand]);
  const titlePx = useMemo(() => titleFontPt(helveticaWidthMmAt1pt(c.title)) * 1.5, [c.title]);
  return (
    <div className="bg-white px-[21px] pb-[34px] pt-[30px] text-[15px] text-black" style={{ fontFamily: THERMAL_FONT }}>
      <p className="break-words text-center font-normal" style={{ fontSize: titlePx, lineHeight: 1.1 }}>
        {c.title}
      </p>
      {c.headline ? <p className="mt-1 truncate text-center text-[12.5px] leading-[16px]">{c.headline}</p> : null}
      {c.fiscal ? <p className="mt-1 text-center text-[12.5px] leading-[16px]">{c.fiscal.tinLine}</p> : null}
      {c.fiscal?.designation ? (
        <p className="mt-1 text-center text-[22px] font-bold tracking-wide">{c.fiscal.designation}</p>
      ) : null}

      <div className="mt-[19px]">
        <ThermalRows rows={c.shop} />
      </div>
      <DashRule />
      <ThermalRows rows={c.client} />
      <DashRule />

      <ul className="space-y-[8px] pb-[11px] leading-[17.5px]">
        {c.items.map((item, i) => (
          <li key={i}>
            <p className="break-words">{item.name}</p>
            <div className="flex items-start justify-between gap-3 tabular-nums">
              <span className="whitespace-pre">{item.priceQty}</span>
              <span className="shrink-0">{item.amount}</span>
            </div>
          </li>
        ))}
      </ul>
      <DashRule />
      <ThermalRows rows={c.totals} tight />
      {c.fiscal?.notOfficial ? (
        <p className="mt-2 text-center text-[19px] font-bold leading-tight">{c.fiscal.notOfficial}</p>
      ) : null}
      <DashRule />

      {c.fiscal ? (
        <>
          <p className="text-center font-bold">{c.fiscal.sdcTitle}</p>
          <div className="mt-1">
            <ThermalRows rows={c.fiscal.sdcRows} tight />
          </div>
          <p className="mt-2 text-center text-[12.5px]">Internal Data:</p>
          <p className="break-all text-center text-[12.5px] tabular-nums">{c.fiscal.internalData}</p>
          <p className="mt-1 text-center text-[12.5px]">Receipt Signature:</p>
          <p className="break-all text-center text-[12.5px] tabular-nums">{c.fiscal.signature}</p>
          <div className="h-2" />
        </>
      ) : null}

      {/* QR in the middle; the status stamp lands in the free space beside it */}
      <div className="relative flex justify-center py-[2px]">
        <ReceiptQr text={c.qrText} />
        {stamp ? (
          <div className="pointer-events-none absolute right-[-6px] top-1/2 z-10 -translate-y-1/2 scale-[0.86]">{stamp}</div>
        ) : null}
      </div>
      <DashRule />

      {c.fiscal ? (
        <>
          <ThermalRows rows={c.fiscal.cisRows} tight />
          <DashRule />
        </>
      ) : null}

      {c.servedBy ? (
        <>
          <ThermalRows rows={[{ label: "Served By", value: c.servedBy }]} />
          <DashRule />
        </>
      ) : null}

      {c.notes.length ? (
        <div className="mt-[14px] space-y-0.5 text-center text-[12.5px] leading-[16.5px]">
          {c.notes.map((n, i) => (
            <p key={i}>{n}</p>
          ))}
        </div>
      ) : null}

      {/* RRA: the notice is repeated at the bottom of COPY, TRAINING and PROFORMA receipts (CIS spec 11). */}
      {c.fiscal?.notOfficial ? <p className="mt-[14px] text-center text-[15px] font-bold leading-tight">{c.fiscal.notOfficial}</p> : null}

      {/* Sella line */}
      <div className="mt-[24px] flex items-center justify-center gap-[7px]">
        <span className="font-mono text-[11px] font-bold tracking-tight">Powered by</span>
        <img src={BRAND.publicGlassHorizontal} alt="Sella" className="block h-[20px] w-auto select-none" draggable={false} />
      </div>
    </div>
  );
}

/* ── 3D printer ──
 * A compact 80 mm thermal printer seen from slightly above: lid with a smoked
 * roll window, a front face with LED and feed button, and a front outlet slot.
 * Drawn as one SVG (cheap to composite), lit from above-left like the scene.
 * Geometry is in a 384-wide viewBox; the slot's centre line sits at y = SLOT_Y.
 */

const VB_W = 384;
const VB_H = 196;
const SLOT_Y = 141;
/** Pulls the paper well up so its top edge sits exactly on the slot (percent of width). */
const SLOT_OFFSET = `${(-(VB_H - SLOT_Y) / VB_W) * 100}%`;

function Printer3D({ state }: { state: "idle" | "printing" | "done" }) {
  const id = useId().replace(/:/g, "");
  const led = state === "printing" ? "#34D399" : state === "done" ? "#64748B" : "#60A5FA";
  return (
    <svg viewBox={`0 0 ${VB_W} ${VB_H}`} className="block h-auto w-full overflow-visible" aria-hidden>
      <defs>
        <linearGradient id={`top-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#4A5675" />
          <stop offset="0.55" stopColor="#323C57" />
          <stop offset="1" stopColor="#262E45" />
        </linearGradient>
        <radialGradient id={`sheen-${id}`} cx="0.32" cy="0.1" r="0.75">
          <stop offset="0" stopColor="#fff" stopOpacity="0.2" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`front-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#232B40" />
          <stop offset="0.5" stopColor="#161C2C" />
          <stop offset="1" stopColor="#0C101B" />
        </linearGradient>
        {/* Rounds the front face: rim light on the left, falloff on the right */}
        <linearGradient id={`round-${id}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#8FB0FF" stopOpacity="0.2" />
          <stop offset="0.09" stopColor="#8FB0FF" stopOpacity="0" />
          <stop offset="0.86" stopColor="#000" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.42" />
        </linearGradient>
        <linearGradient id={`edge-${id}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#B9CCFF" stopOpacity="0" />
          <stop offset="0.35" stopColor="#B9CCFF" stopOpacity="0.55" />
          <stop offset="0.7" stopColor="#B9CCFF" stopOpacity="0.3" />
          <stop offset="1" stopColor="#B9CCFF" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={`roll-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#9AA5BC" />
          <stop offset="0.35" stopColor="#F4F6FB" />
          <stop offset="0.6" stopColor="#FFFFFF" />
          <stop offset="1" stopColor="#8D98AF" />
        </linearGradient>
        <linearGradient id={`glass-${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#0A1226" stopOpacity="0.62" />
          <stop offset="0.5" stopColor="#0A1226" stopOpacity="0.42" />
          <stop offset="1" stopColor="#0A1226" stopOpacity="0.78" />
        </linearGradient>
        <filter id={`blur-${id}`} x="-20%" y="-200%" width="140%" height="500%">
          <feGaussianBlur stdDeviation="7" />
        </filter>
        <filter id={`glow-${id}`} x="-200%" y="-200%" width="500%" height="500%">
          <feGaussianBlur stdDeviation="2.4" />
        </filter>
      </defs>

      {/* Floor: soft ambient shadow + tight contact shadow */}
      <ellipse cx="192" cy="182" rx="186" ry="13" fill="#000" opacity="0.45" filter={`url(#blur-${id})`} />
      <ellipse cx="192" cy="176" rx="160" ry="4" fill="#000" opacity="0.6" filter={`url(#glow-${id})`} />

      {/* Base and feet */}
      <rect x="26" y="160" width="332" height="17" rx="8.5" fill="#06080F" />
      <rect x="40" y="171" width="34" height="7" rx="3" fill="#03050A" />
      <rect x="310" y="171" width="34" height="7" rx="3" fill="#03050A" />

      {/* Front face */}
      <path d="M10 80 H374 V150 Q374 170 354 170 H30 Q10 170 10 150 Z" fill={`url(#front-${id})`} />
      <path d="M10 80 H374 V150 Q374 170 354 170 H30 Q10 170 10 150 Z" fill={`url(#round-${id})`} />

      {/* Lid (top face, receding) */}
      <path
        d="M54 12 Q56 6 64 6 H320 Q328 6 330 12 L373 74 Q377 82 367 82 H17 Q7 82 11 74 Z"
        fill={`url(#top-${id})`}
      />
      <path d="M54 12 Q56 6 64 6 H320 Q328 6 330 12 L373 74 Q377 82 367 82 H17 Q7 82 11 74 Z" fill={`url(#sheen-${id})`} />
      {/* Lid seam */}
      <path d="M22 63 H362" stroke="#000" strokeOpacity="0.45" strokeWidth="1.2" />
      <path d="M21 64.6 H363" stroke="#fff" strokeOpacity="0.07" strokeWidth="1" />

      {/* Roll window: the paper roll seen through smoked glass */}
      <path d="M104 15 H280 Q287 15 289 21 L299 47 Q301 53 294 53 H90 Q83 53 85 47 L95 21 Q97 15 104 15 Z" fill="#05080F" />
      {/* Roll: a white cylinder lying across the printer, with its curled end faces */}
      <path d="M112 21 H272 L282 47 H102 Z" fill={`url(#roll-${id})`} />
      <ellipse cx="108" cy="34" rx="5" ry="13" fill="#C9D1E0" />
      <ellipse cx="108" cy="34" rx="2" ry="4.5" fill="#6B7487" />
      <ellipse cx="276" cy="34" rx="5" ry="13" fill="#AEB8CB" />
      <ellipse cx="276" cy="34" rx="2" ry="4.5" fill="#5A6377" />
      {/* Smoked glass over it, with one soft reflection */}
      <path d="M104 15 H280 Q287 15 289 21 L299 47 Q301 53 294 53 H90 Q83 53 85 47 L95 21 Q97 15 104 15 Z" fill={`url(#glass-${id})`} />
      <path d="M118 17 L176 17 L150 51 L96 51 Z" fill="#fff" opacity="0.06" />
      <path d="M104 15 H280 Q287 15 289 21 L299 47 Q301 53 294 53 H90 Q83 53 85 47 L95 21 Q97 15 104 15 Z" fill="none" stroke="#fff" strokeOpacity="0.12" strokeWidth="0.8" />

      {/* Feed button on the lid */}
      <ellipse cx="337" cy="44" rx="12" ry="6.5" fill="#141A29" />
      <ellipse cx="337" cy="43" rx="10" ry="5" fill="#2A3350" stroke="#fff" strokeOpacity="0.12" strokeWidth="0.8" />

      {/* Front edge highlight where lid meets face */}
      <path d="M13 81.2 H371" stroke={`url(#edge-${id})`} strokeWidth="1.6" strokeLinecap="round" />
      <path d="M12 84 H372" stroke="#000" strokeOpacity="0.35" strokeWidth="1" />

      {/* LED + wordmark */}
      <circle cx="34" cy="104" r="6.5" fill={led} opacity={state === "done" ? 0 : 0.45} filter={`url(#glow-${id})`} />
      <circle cx="34" cy="104" r="2.8" fill={led} className={state === "printing" ? "animate-pulse" : undefined} />
      <text x="47" y="107.5" fontSize="9.5" fontWeight="700" letterSpacing="3.4" fill="#000" fillOpacity="0.55" fontFamily="Sora, Inter, system-ui, sans-serif">
        SELLA
      </text>
      <text x="47" y="106.6" fontSize="9.5" fontWeight="700" letterSpacing="3.4" fill="#fff" fillOpacity="0.3" fontFamily="Sora, Inter, system-ui, sans-serif">
        SELLA
      </text>
      {/* Vent */}
      {[0, 1, 2, 3, 4].map((i) => (
        <rect key={i} x={318 + i * 8} y="100" width="4" height="10" rx="2" fill="#05070D" opacity="0.85" />
      ))}

      {/* Outlet slot */}
      <rect x="15" y="135.5" width="354" height="11" rx="5.5" fill="#1B2236" />
      <rect x="17" y="137" width="350" height="8" rx="4" fill="#010207" />
      <rect x="17" y="137" width="350" height="3" rx="1.5" fill="#000" />
      {state === "printing" ? <rect x="30" y="140" width="324" height="1.2" fill="#9CC2FF" opacity="0.5" className="animate-pulse" /> : null}
      <path d="M17 147.2 H367" stroke="#fff" strokeOpacity="0.12" strokeWidth="1" />
    </svg>
  );
}

/** Tear bar and slot shadow, drawn over the paper as it leaves the slot. */
function SlotLip({ id }: { id: string }) {
  let teeth = "M20 4.5";
  for (let x = 20; x < 364; x += 4) teeth += ` L${x + 2} 8.6 L${x + 4} 4.5`;
  teeth += " L364 1.5 L20 1.5 Z";
  return (
    <svg viewBox={`0 0 ${VB_W} 16`} className="pointer-events-none absolute inset-x-0 top-0 z-10 block h-auto w-full" aria-hidden>
      <defs>
        <linearGradient id={`lipShade-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#020617" stopOpacity="0.5" />
          <stop offset="1" stopColor="#020617" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={`metal-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#F4F7FC" />
          <stop offset="0.45" stopColor="#A9B3C5" />
          <stop offset="1" stopColor="#5E6880" />
        </linearGradient>
      </defs>
      {/* The paper bends out of the slot: darker right where it exits */}
      <rect x="17" y="0" width="350" height="16" fill={`url(#lipShade-${id})`} />
      <path d={teeth} fill={`url(#metal-${id})`} />
    </svg>
  );
}

/* ── Timeline (Remotion) ──
 * Frame-based choreography. Durations in frames at FPS; the feed scales with
 * the paper length so a long receipt takes a little longer, never too long.
 */

const FPS = 60;
const PRINTER_ENTER = 30;
const FEED_START = 22;
const FEED_EASE = Easing.bezier(0.12, 0, 0.88, 1);

type Timeline = {
  feedFrames: number;
  /** The seal starts coming down toward the paper. */
  stampAt: number;
  /** It lands: ink is on the paper, the paper takes the hit, haptic. */
  impactAt: number;
  total: number;
};

/** Frames the seal takes to come down onto the paper. */
const STAMP_FALL = 15;

export function buildTimeline(paperH: number, lowPower: boolean): Timeline {
  const feedSeconds = lowPower ? 1.4 : Math.min(4.2, Math.max(2.6, paperH / 170));
  const feedFrames = Math.round(feedSeconds * FPS);
  const stampAt = FEED_START + feedFrames + 10;
  const impactAt = stampAt + STAMP_FALL;
  return { feedFrames, stampAt, impactAt, total: impactAt + 36 };
}

function isLowPowerDevice() {
  if (typeof navigator === "undefined") return false;
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  return (mem !== undefined && mem <= 2) || (navigator.hardwareConcurrency ?? 8) <= 2;
}

/** Scene geometry: everything derives from the stage size and the measured paper. */
type Layout = {
  stackW: number;
  printerH: number;
  /** Negative: pulls the paper well up so its top edge sits on the slot. */
  slotOffset: number;
  naturalH: number;
  scale: number;
  top: number;
};

const TEAR_DROP = 30;

export function buildLayout(stageW: number, stageH: number, paperH: number): Layout {
  const stackW = Math.min(stageW - 24, 384);
  const printerH = (stackW * VB_H) / VB_W;
  const slotOffset = -((VB_H - SLOT_Y) / VB_W) * stackW;
  // Printer, then the paper hanging from the slot (edges + the drop after tearing).
  const naturalH = printerH + slotOffset + paperH + 14 + TEAR_DROP;
  const scale = Math.min(1, Math.max(0.5, (stageH - 16) / naturalH));
  const top = Math.max(8, (stageH - naturalH * scale) / 2 - 6);
  return { stackW, printerH, slotOffset, naturalH, scale, top };
}

type SceneProps = {
  data: ReceiptData;
  brand: BrandParts;
  layout: Layout;
  timeline: Timeline;
  lowPower: boolean;
  reduce: boolean;
  phase: Phase;
  stampDate: string;
  lipId: string;
  onSkip: () => void;
  onTear: () => void;
};

/** One frame of the print sequence. Pure: the same frame always draws the same picture. */
function PrintScene({ data, brand, layout, timeline, lowPower, reduce, phase, stampDate, lipId, onSkip, onTear }: SceneProps) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { stackW, slotOffset, scale, top } = layout;
  const { feedFrames, stampAt, impactAt } = timeline;

  // Printer settles in from below.
  const enter = spring({ frame, fps, config: { damping: 200 }, durationInFrames: PRINTER_ENTER });
  const printerY = interpolate(enter, [0, 1], [18, 0]);
  const printerScale = interpolate(enter, [0, 1], [0.97, 1]);

  // Paper feeds out at a near-constant thermal speed. `paperH` is only known after
  // measuring, so the start sits well above the slot (clipped by the well).
  const paperStart = -(layout.naturalH + 40);
  const feedY = interpolate(frame, [FEED_START, FEED_START + feedFrames], [paperStart, 0], {
    easing: FEED_EASE,
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const bend = lowPower
    ? 0
    : interpolate(frame, [FEED_START, FEED_START + feedFrames * 1.05], [9, 0], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      });

  // The seal comes down onto the receipt by itself: large and faint while it is
  // "above" the paper, sharp and inked the moment it lands.
  const stamped = frame >= stampAt;
  const fall = interpolate(frame, [stampAt, impactAt], [0, 1], {
    easing: Easing.in(Easing.cubic), // gravity: it accelerates into the paper
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const landed = frame >= impactAt;
  // Landing: a short press, then it sits still.
  const press = spring({ frame: frame - impactAt, fps, config: { stiffness: 640, damping: 20, mass: 0.6 } });
  const sealScale = landed ? interpolate(press, [0, 1], [1.05, 1]) : interpolate(fall, [0, 1], [2.1, 1.05]);
  const sealRotate = interpolate(fall, [0, 1], [-24, -12]);
  // Ink only reads as ink once it is on the paper; on the way down it is a ghost.
  const sealOpacity = landed
    ? interpolate(press, [0, 1], [0.78, 0.92])
    : interpolate(fall, [0, 0.55, 1], [0, 0.22, 0.7]);
  const sealBlur = lowPower || landed ? 0 : interpolate(fall, [0, 1], [3, 0]);
  // The paper takes the hit.
  const nudge = interpolate(frame, [impactAt, impactAt + 7, impactAt + 16], [0, 3, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // One tap of the haptic engine when the stamp hits.
  const hapticDone = useRef(false);
  useEffect(() => {
    if (reduce || hapticDone.current || frame < impactAt || frame > impactAt + 2) return;
    hapticDone.current = true;
    void hapticSuccess();
  }, [frame, impactAt, reduce]);

  const printing = phase === "printing";
  const torn = phase === "torn";

  const onDragEnd = (_: unknown, info: PanInfo) => {
    if (info.offset.y > 64 || info.velocity.y > 520) onTear();
  };

  return (
    <AbsoluteFill style={{ alignItems: "center" }}>
      <div
        style={{
          width: stackW,
          marginTop: top,
          transform: `scale(${scale})`,
          transformOrigin: "50% 0%",
          willChange: "transform",
        }}
      >
        {/* Printer */}
        <div style={{ transform: `translateY(${printerY}px) scale(${printerScale})`, opacity: enter }}>
          <motion.div animate={{ opacity: torn ? 0.6 : 1 }} transition={{ duration: 0.5, ease: EASE_OUT }}>
            <Printer3D state={printing ? "printing" : torn ? "done" : "idle"} />
          </motion.div>
        </div>

        {/* Paper well: the top edge sits on the slot; anything above is clipped, so the paper comes out of the printer. */}
        <div className="relative z-20 w-full" style={{ marginTop: slotOffset, clipPath: "inset(0 -3rem -400% -3rem)", perspective: "900px" }}>
          <div style={{ transform: `rotateX(${bend}deg)`, transformOrigin: "50% 0%" }}>
            <div style={{ transform: `translateY(${feedY + nudge}px)` }}>
              <motion.div
                animate={torn && !reduce ? { y: [null, TEAR_DROP + 16, TEAR_DROP], rotate: [0, 1.6, 0] } : { y: 0, rotate: 0 }}
                transition={{ duration: 0.6, times: [0, 0.45, 1], ease: EASE_OUT }}
                drag={phase === "ready" ? "y" : false}
                dragConstraints={{ top: 0, bottom: 0 }}
                dragElastic={{ top: 0, bottom: 0.55 }}
                dragSnapToOrigin={false}
                onDragEnd={onDragEnd}
                onTap={printing ? onSkip : undefined}
                className={cn(
                  "relative mx-auto touch-pan-x select-none will-change-transform",
                  phase === "ready" && "cursor-grab active:cursor-grabbing"
                )}
                style={{
                  width: PAPER_W,
                  filter: lowPower
                    ? undefined
                    : "drop-shadow(0 22px 30px rgba(2,6,20,0.45)) drop-shadow(0 2px 3px rgba(2,6,20,0.2))",
                }}
              >
                {/* Top edge: straight while attached, torn once ripped off */}
                {torn ? <Zigzag side="top" /> : <div className="h-[7px] bg-white" />}
                <ReceiptSheet
                  data={data}
                  brand={brand}
                  stamp={
                    stamped ? (
                      <div
                        className="h-[5.75rem] w-[5.75rem]"
                        style={{
                          transform: `scale(${sealScale}) rotate(${sealRotate}deg)`,
                          opacity: sealOpacity,
                          filter: sealBlur ? `blur(${sealBlur}px)` : undefined,
                          // Once landed the ink sits in the paper, not on top of it.
                          mixBlendMode: landed ? "multiply" : undefined,
                        }}
                      >
                        <StatusStamp status={data.paymentStatus} shopName={data.shopName} date={stampDate} />
                      </div>
                    ) : null
                  }
                />
                <Zigzag side="bottom" />
              </motion.div>
            </div>
          </div>

          {/* Tear bar + slot shadow over the paper while it is still attached */}
          <motion.div
            className="pointer-events-none absolute inset-x-0 top-0"
            animate={{ opacity: torn ? 0 : 1 }}
            transition={{ duration: 0.3 }}
          >
            <SlotLip id={lipId} />
          </motion.div>

          {/* The stub left in the printer after tearing */}
          {torn && !reduce ? (
            <motion.div
              aria-hidden
              className="absolute left-1/2 top-0 -translate-x-1/2"
              style={{ width: PAPER_W }}
              initial={{ y: 0, opacity: 1 }}
              animate={{ y: -12, opacity: 0 }}
              transition={{ duration: 0.45, delay: 0.15, ease: EASE_OUT }}
            >
              <div className="h-1.5 bg-white" />
              <Zigzag side="bottom" />
            </motion.div>
          ) : null}
        </div>
      </div>
    </AbsoluteFill>
  );
}

/* ── Stage: measures, plays, and hosts the actions ── */

function useElementSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setSize({ w: Math.round(el.clientWidth), h: Math.round(el.clientHeight) });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

export function ReceiptPrinter({ data, brand = null, onShare, onPrinted, onPrint, onMore, onDone }: Props) {
  const reduce = useReducedMotion() ?? false;
  const [lowPower] = useState(isLowPowerDevice);
  const [phase, setPhase] = useState<Phase>(reduce ? "ready" : "printing");
  const [askPhone, setAskPhone] = useState(false);
  const [phoneDraft, setPhoneDraft] = useState("");
  const playerRef = useRef<PlayerRef>(null);
  const lipId = useId().replace(/:/g, "");

  // The receipt is measured off-stage at its real width so the timeline and
  // the fit-to-screen scale are known before the first frame plays.
  const [stageRef, stage] = useElementSize<HTMLDivElement>();
  const [measureRef, paper] = useElementSize<HTMLDivElement>();
  const paperH = paper.h;

  const layout = useMemo(() => (stage.w && stage.h && paperH ? buildLayout(stage.w, stage.h, paperH) : null), [stage.w, stage.h, paperH]);
  const timeline = useMemo(() => buildTimeline(paperH || 600, lowPower), [paperH, lowPower]);

  const clientPhone = data.customerPhone ? normalizePhoneE164(data.customerPhone) : "";
  const stampDate = new Date(data.createdAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });

  // Light status-bar icons over the navy scene; hand back to the app theme on close.
  useEffect(() => {
    void applyNativeChrome("dark");
    return () => {
      void applyNativeChrome(document.documentElement.classList.contains("dark") ? "dark" : "light");
    };
  }, []);

  // The last frame is the finished receipt.
  useEffect(() => {
    const player = playerRef.current;
    if (!player) return;
    const onEnded = () => setPhase((p) => (p === "printing" ? "ready" : p));
    player.addEventListener("ended", onEnded);
    return () => player.removeEventListener("ended", onEnded);
  }, [layout]);

  const printedFired = useRef(false);
  const onPrintedRef = useRef(onPrinted);
  onPrintedRef.current = onPrinted;
  const printedTimer = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (phase === "printing" || printedFired.current) return;
    printedFired.current = true;
    // Let the stamp settle before another app takes the screen.
    printedTimer.current = window.setTimeout(() => onPrintedRef.current?.(), 450);
  }, [phase]);
  useEffect(() => () => window.clearTimeout(printedTimer.current), []);

  /** Jump to the finished receipt: the animation never holds the cashier up. */
  const skip = useCallback(() => {
    if (phase !== "printing") return;
    const player = playerRef.current;
    if (player) {
      player.pause();
      player.seekTo(timeline.total - 1);
    }
    setPhase("ready");
  }, [phase, timeline.total]);

  const tear = useCallback(() => {
    setPhase((p) => (p === "ready" ? "torn" : p));
  }, []);

  const share = () => {
    if (clientPhone) {
      onShare(clientPhone);
      return;
    }
    setAskPhone(true);
  };

  const sendToDraft = () => {
    const e164 = normalizePhoneE164(phoneDraft);
    if (!e164) return;
    onShare(e164);
  };

  const torn = phase === "torn";
  const measureWidth = layout ? layout.stackW : Math.min(Math.max(stage.w - 24, 280), 384);

  return (
    <div
      className="fixed inset-0 z-[90] flex flex-col overflow-hidden text-white"
      style={{
        background: [
          // Soft key light falling on the printer
          "radial-gradient(55% 32% at 50% 14%, rgba(110,150,255,0.20) 0%, rgba(110,150,255,0) 70%)",
          // Deep navy room, darker toward the edges
          "radial-gradient(130% 85% at 50% 8%, #12286A 0%, #0A1A48 40%, #06102E 72%, #030818 100%)",
        ].join(","),
      }}
      role="dialog"
      aria-modal="true"
      aria-label={ui("Resi", "Receipt")}
    >
      {/* Top bar */}
      <div
        className="z-40 grid shrink-0 grid-cols-[2.75rem_1fr_2.75rem] items-center px-3 pb-1.5"
        style={{ paddingTop: "calc(env(safe-area-inset-top, 0px) + 0.5rem)" }}
      >
        <button
          type="button"
          onClick={onMore}
          className="flex h-11 w-11 items-center justify-center rounded-full text-white active:bg-white/10"
          aria-label={ui("Subira", "Back")}
        >
          <ArrowLeft size={20} />
        </button>
        <p className="text-center text-[15px] font-semibold text-white">{ui("Resi", "Receipt")}</p>
        <button
          type="button"
          onClick={onMore}
          className="flex h-11 w-11 items-center justify-center rounded-full text-white/70 active:bg-white/10"
          aria-label={ui("Ibindi: PDF, SMS, EBM", "More: PDF, SMS, EBM")}
        >
          <MoreHorizontal size={20} />
        </button>
      </div>

      {/* Stage: the printer and the receipt, scaled to fit whatever is left of the screen */}
      <div ref={stageRef} className="relative min-h-0 flex-1 overflow-hidden">
        {/* Off-stage measuring copy of the paper at its real width */}
        <div aria-hidden className="pointer-events-none absolute left-0 top-0 -z-10 opacity-0" style={{ width: measureWidth }}>
          <div ref={measureRef} className="mx-auto" style={{ width: PAPER_W }}>
            <div className="h-[7px]" />
            <ReceiptSheet data={data} brand={brand} />
            <div className="h-[7px]" />
          </div>
        </div>

        {layout ? (
          <Player
            ref={playerRef}
            component={PrintScene}
            inputProps={{ data, brand, layout, timeline, lowPower, reduce, phase, stampDate, lipId, onSkip: skip, onTear: tear }}
            durationInFrames={timeline.total}
            compositionWidth={stage.w}
            compositionHeight={stage.h}
            fps={FPS}
            autoPlay={!reduce}
            initialFrame={reduce ? timeline.total - 1 : 0}
            clickToPlay={false}
            controls={false}
            loop={false}
            moveToBeginningWhenEnded={false}
            spaceKeyToPlayOrPause={false}
            doubleClickToFullscreen={false}
            overflowVisible
            acknowledgeRemotionLicense
            style={{ width: stage.w, height: stage.h }}
          />
        ) : null}
      </div>

      {/* Bottom row: a fixed-height dock so the stage never jumps. Status while
          printing, the tear hint when ready, the two actions once torn. */}
      <div
        className="relative z-30 shrink-0 px-4 pt-2"
        style={{ paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 0.75rem)" }}
      >
        <div className="mx-auto min-h-[7.75rem] max-w-md">
          <AnimatePresence mode="wait" initial={false}>
            {!torn ? (
              <motion.div
                key={phase === "ready" ? "hint" : "printing"}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: reduce ? 0 : 0.28, ease: EASE_OUT }}
                className="flex h-[7.75rem] items-center justify-center"
                aria-live="polite"
              >
                {phase === "ready" ? (
                  <button
                    type="button"
                    onClick={tear}
                    className="flex items-center gap-1.5 rounded-full border border-white/15 bg-[#0A1640]/90 px-4 py-2.5 text-[13px] font-medium text-white shadow-[0_10px_30px_-10px_rgba(0,0,0,0.7)] backdrop-blur-xl"
                  >
                    <motion.span
                      className="flex"
                      animate={reduce ? undefined : { y: [0, 4, 0] }}
                      transition={{ duration: 1.3, repeat: Infinity, ease: "easeInOut" }}
                    >
                      <ChevronDown size={17} />
                    </motion.span>
                    {ui("Kurura hasi uyikate", "Pull down to tear off")}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={skip}
                    className="flex items-center gap-2 rounded-full border border-white/15 bg-[#0A1640]/90 py-2 pl-4 pr-2 text-[13px] text-white/85 shadow-[0_10px_30px_-10px_rgba(0,0,0,0.7)] backdrop-blur-xl"
                  >
                    {ui("Turimo gucapa…", "Printing…")}
                    <span className="rounded-full bg-white/15 px-2.5 py-1 text-[12px] font-semibold text-white">
                      {ui("Simbuka", "Skip")}
                    </span>
                  </button>
                )}
              </motion.div>
            ) : (
              <motion.div
                key="actions"
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: reduce ? 0 : 0.42, delay: reduce ? 0 : 0.2, ease: EASE_OUT }}
              >
                {askPhone ? (
                  <form
                    className="mb-3"
                    onSubmit={(e) => {
                      e.preventDefault();
                      sendToDraft();
                    }}
                  >
                    <label htmlFor="receipt-whatsapp-phone" className="mb-1.5 block text-xs font-medium text-white/80">
                      {ui("Nimero ya WhatsApp y'umukiriya", "Customer's WhatsApp number")}
                    </label>
                    <div className="flex gap-2">
                      <input
                        id="receipt-whatsapp-phone"
                        autoFocus
                        type="tel"
                        inputMode="tel"
                        autoComplete="tel"
                        enterKeyHint="send"
                        placeholder="0788 123 456"
                        value={phoneDraft}
                        onChange={(e) => setPhoneDraft(e.target.value)}
                        className="h-12 min-w-0 flex-1 rounded-xl border border-white/20 bg-white/10 px-3.5 text-[16px] text-white outline-none placeholder:text-white/45 focus:ring-2 focus:ring-white/40"
                      />
                      <button
                        type="submit"
                        disabled={!normalizePhoneE164(phoneDraft)}
                        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#25D366] text-white disabled:opacity-40"
                        aria-label={ui("Ohereza", "Send")}
                      >
                        <Send size={18} />
                      </button>
                    </div>
                  </form>
                ) : null}

                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={share}
                    className="flex h-14 flex-col items-center justify-center rounded-2xl bg-[#25D366] text-white shadow-[0_10px_24px_-10px_rgba(37,211,102,0.6)] transition-transform active:scale-[0.98]"
                  >
                    <span className="flex items-center gap-2 text-[15px] font-semibold">
                      <WhatsAppIcon size={19} className="text-white" />
                      WhatsApp
                    </span>
                    <span className="mt-0.5 max-w-full truncate px-2 text-[11px] text-white/85">
                      {clientPhone ? data.customerPhone : ui("Shyiramo nimero", "Add number")}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={onPrint}
                    className="flex h-14 items-center justify-center gap-2 rounded-2xl border border-white/15 bg-white/10 text-[15px] font-semibold text-white transition-transform active:scale-[0.98]"
                  >
                    <Printer size={18} />
                    {ui("Printinga", "Print")}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={onDone}
                  className="mt-2 h-11 w-full rounded-xl text-sm font-medium text-white/70 active:bg-white/5"
                >
                  {ui("Byarangiye", "Done")}
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
