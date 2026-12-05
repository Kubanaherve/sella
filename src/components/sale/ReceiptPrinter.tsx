import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { motion, useAnimationControls, useReducedMotion, type PanInfo } from "framer-motion";
import { ArrowLeft, ChevronDown, MoreHorizontal, Printer, Send } from "lucide-react";
import { WhatsAppIcon } from "@/components/icons/MessagingIcons";
import { formatCurrency, formatDateTime } from "@/lib/kinyarwanda";
import { lineTotal } from "@/lib/money";
import { normalizePhoneE164 } from "@/lib/phone";
import { labelMethod, shopAccentFromName, shopInitials, type ReceiptData } from "@/lib/receipt";
import { ui } from "@/lib/uiLang";
import { cn } from "@/lib/utils";

/**
 * Sale-complete receipt moment: a printer feeds the receipt out of its slot,
 * a status stamp lands, and the cashier pulls the paper down to tear it off.
 * Tearing reveals the two things they need next: send it to the client or print it.
 *
 * Only transform / opacity are animated, so it stays smooth on budget phones.
 */

type BrandParts = { headline?: string; detail?: string; footerLines: string[] } | null;

type Props = {
  data: ReceiptData;
  brand?: BrandParts;
  /** Open WhatsApp on this client's chat with the receipt. Called straight from the tap. */
  onShare: (phone: string) => void;
  onPrint: () => void;
  /** Leave to the full options panel (PDF, SMS, EBM helper). */
  onMore: () => void;
  onDone: () => void;
};

type Phase = "enter" | "feed" | "stamp" | "ready" | "torn";

const EASE_OUT: [number, number, number, number] = [0.22, 0.61, 0.36, 1];
const PAPER_W = "min(calc(100% - 1.25rem), 21.5rem)";

const STAMP = {
  paid: { color: "#1D4ED8", rw: "YISHYUWE", en: "PAID" },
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
    <svg viewBox="0 0 120 120" className="h-[6.5rem] w-[6.5rem]" aria-hidden>
      <defs>
        <filter id={`ink-${id}`} x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence type="fractalNoise" baseFrequency="1.3" numOctaves="2" seed="7" result="n" />
          <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.1 1.3" result="holes" />
          <feComposite in="SourceGraphic" in2="holes" operator="in" result="inked" />
          <feDisplacementMap in="inked" in2="n" scale="1.6" />
        </filter>
        <path id={`arc-${id}`} d="M60 60 m-41 0 a41 41 0 1 1 82 0 a41 41 0 1 1 -82 0" />
      </defs>
      <g filter={`url(#ink-${id})`} fill="none" stroke={s.color} color={s.color}>
        <circle cx="60" cy="60" r="55" strokeWidth="3.5" />
        <circle cx="60" cy="60" r="33" strokeWidth="1.6" />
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

/* ── The receipt itself ── */

function Row({ label, value, strong, tone }: { label: ReactNode; value: ReactNode; strong?: boolean; tone?: "debt" | "muted" }) {
  return (
    <div
      className={cn(
        "flex items-baseline justify-between gap-3",
        strong && "font-semibold text-slate-900",
        tone === "debt" && "font-semibold text-red-600",
        tone === "muted" && "text-slate-500"
      )}
    >
      <span className="min-w-0">{label}</span>
      <span className="shrink-0 tabular-nums">{value}</span>
    </div>
  );
}

function ReceiptSheet({ data, brand, stamp }: { data: ReceiptData; brand: BrandParts; stamp?: ReactNode }) {
  const accent = shopAccentFromName(data.shopName);
  const subtotal = data.lines.reduce((sum, l) => sum + lineTotal(l.unitPrice, l.quantity), 0);
  return (
    <div className="bg-white px-5 pb-5 pt-6 text-[13px] leading-snug text-slate-700">
      {/* Shop */}
      <div className="flex flex-col items-center text-center">
        <div
          className="flex h-10 w-10 items-center justify-center rounded-xl text-sm font-bold text-white"
          style={{ background: accent }}
          aria-hidden
        >
          {shopInitials(data.shopName)}
        </div>
        <p className="mt-2 font-['Sora',Inter,system-ui,sans-serif] text-[17px] font-bold tracking-[-0.01em] text-slate-900">
          {data.shopName}
        </p>
        {brand?.headline ? <p className="text-xs font-medium text-[#1D4ED8]">{brand.headline}</p> : null}
        {brand?.detail ? <p className="text-[11px] text-slate-500">{brand.detail}</p> : null}
        {!brand?.detail && data.shopPhone ? <p className="text-[11px] text-slate-500">{data.shopPhone}</p> : null}
      </div>

      <div className="mt-4 flex justify-between text-[11px] text-slate-500">
        <span className="font-mono tracking-tight">#{data.receiptNumber}</span>
        <span>{formatDateTime(data.createdAt)}</span>
      </div>

      <div className="my-3 border-t border-dashed border-slate-300" />

      <Row
        label={<span className="text-slate-500">{ui("Umukiriya", "Customer")}</span>}
        value={
          <span className="font-medium text-slate-900">
            {data.customerName || ui("Umukiriya wanyuze", "Walk-in customer")}
          </span>
        }
      />
      {data.customerPhone ? <Row tone="muted" label="" value={data.customerPhone} /> : null}

      <div className="my-3 border-t border-dashed border-slate-300" />

      <ul className="space-y-2">
        {data.lines.map((l, i) => (
          <li key={i}>
            <Row label={<span className="text-slate-900">{l.name}</span>} value={formatCurrency(lineTotal(l.unitPrice, l.quantity))} />
            <p className="text-[11px] text-slate-500 tabular-nums">
              {l.quantity} × {formatCurrency(l.unitPrice)}
            </p>
          </li>
        ))}
      </ul>

      <div className="my-3 border-t border-dashed border-slate-300" />

      <div className="space-y-1">
        {data.discountAmount ? (
          <>
            <Row tone="muted" label={ui("Igiteranyo", "Subtotal")} value={formatCurrency(subtotal)} />
            <Row tone="muted" label={ui("Igabanyirizwa", "Discount")} value={`-${formatCurrency(data.discountAmount)}`} />
          </>
        ) : null}
        <div className="flex items-baseline justify-between pt-1">
          <span className="font-['Sora',Inter,system-ui,sans-serif] text-sm font-bold text-slate-900">
            {ui("YOSE", "TOTAL")}
          </span>
          <span className="font-['Sora',Inter,system-ui,sans-serif] text-xl font-bold tabular-nums text-slate-900">
            {formatCurrency(data.total)}
          </span>
        </div>
      </div>

      <div className="mt-3 space-y-1">
        {data.payments.map((p, i) => (
          <Row
            key={i}
            label={
              <span>
                {labelMethod(p.method)}
                {p.referenceNumber ? <span className="ml-1 font-mono text-[11px] text-slate-400">{p.referenceNumber}</span> : null}
              </span>
            }
            value={formatCurrency(p.amount)}
          />
        ))}
        {data.cashTendered ? <Row tone="muted" label={ui("Amafaranga yatanzwe", "Cash tendered")} value={formatCurrency(data.cashTendered)} /> : null}
        {data.changeDue ? <Row tone="muted" label={ui("Garura", "Change")} value={formatCurrency(data.changeDue)} /> : null}
        {data.remaining > 0 ? (
          <Row tone="debt" label={ui("Asigaye kwishyura", "Balance due")} value={formatCurrency(data.remaining)} />
        ) : null}
      </div>

      {data.queuedOffline ? (
        <p className="mt-3 text-center text-[11px] text-amber-700">
          {ui("Yabitswe nta interineti · izahuzwa", "Saved offline · will sync")}
        </p>
      ) : null}

      {/* Where the status stamp lands */}
      <div className="flex h-[7.25rem] items-center justify-center">{stamp}</div>

      <div className="mb-4 border-t border-dashed border-slate-300" />

      <div className="text-center text-[12px] text-slate-500">
        {brand?.footerLines.length ? (
          brand.footerLines.map((line, i) => <p key={i}>{line}</p>)
        ) : (
          <p>{data.thankYouMessage || ui("Murakoze guhaha!", "Thank you for shopping with us!")}</p>
        )}
      </div>

      <div className="mt-4 flex items-center justify-center gap-1.5 text-[11px] text-slate-400">
        <span>Powered by</span>
        <img src="/brand/sella-brand/assets/sella-mark-glass-light.svg" alt="" className="h-3.5 w-3.5" draggable={false} />
        <span className="font-semibold text-slate-600">Sella</span>
      </div>
    </div>
  );
}

/* ── Printer + choreography ── */

export function ReceiptPrinter({ data, brand = null, onShare, onPrint, onMore, onDone }: Props) {
  const reduce = useReducedMotion() ?? false;
  const [phase, setPhase] = useState<Phase>(reduce ? "ready" : "enter");
  const [paperH, setPaperH] = useState(0);
  const [askPhone, setAskPhone] = useState(false);
  const [phoneDraft, setPhoneDraft] = useState("");
  const sheetRef = useRef<HTMLDivElement>(null);
  const paper = useAnimationControls();
  const printer = useAnimationControls();
  const timers = useRef<number[]>([]);

  const clientPhone = data.customerPhone ? normalizePhoneE164(data.customerPhone) : "";
  const stampDate = new Date(data.createdAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });

  useLayoutEffect(() => {
    const el = sheetRef.current;
    if (!el) return;
    const measure = () => setPaperH(el.offsetHeight);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const later = (ms: number, fn: () => void) => {
    timers.current.push(window.setTimeout(fn, ms));
  };

  const print = useCallback(async () => {
    if (!paperH) return;
    timers.current.forEach(window.clearTimeout);
    timers.current = [];
    if (reduce) {
      paper.set({ y: 0, rotate: 0, opacity: 1 });
      setPhase("ready");
      return;
    }
    setPhase("enter");
    paper.set({ y: -paperH - 12, rotate: 0, opacity: 1 });
    // 0.0–0.45s: canvas and printer settle.
    await printer.start({ y: [-18, 0], opacity: [0, 1], transition: { duration: 0.45, ease: EASE_OUT } });
    setPhase("feed");
    // Feed: speed scales with receipt length, like a real thermal head.
    const feed = Math.min(2.2, Math.max(1.3, paperH / 300));
    void printer.start({ x: [0, -0.6, 0.6, -0.4, 0.4, 0], transition: { duration: 0.18, repeat: Math.ceil(feed / 0.18) - 1 } });
    await paper.start({ y: 0, transition: { duration: feed, ease: [0.3, 0.05, 0.25, 1] } });
    printer.set({ x: 0 });
    setPhase("stamp");
    // The stamp's impact nudges the paper.
    later(170, () => void paper.start({ y: [0, 3, 0], transition: { duration: 0.28, ease: "easeOut" } }));
    later(650, () => setPhase("ready"));
  }, [paperH, reduce, paper, printer]);

  // Start once the sheet has a height.
  const started = useRef(false);
  useEffect(() => {
    if (paperH && !started.current) {
      started.current = true;
      void print();
    }
  }, [paperH, print]);

  useEffect(() => () => timers.current.forEach(window.clearTimeout), []);

  const tear = useCallback(() => {
    if (phase !== "ready") return;
    setPhase("torn");
    if (reduce) return;
    void paper.start({
      y: [null, 46, 30],
      rotate: [0, 1.6, 0],
      transition: { duration: 0.6, times: [0, 0.45, 1], ease: EASE_OUT },
    });
  }, [phase, paper, reduce]);

  const onDragEnd = (_: unknown, info: PanInfo) => {
    if (info.offset.y > 64 || info.velocity.y > 520) tear();
  };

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
  const stamped = phase === "stamp" || phase === "ready" || torn;
  const status =
    phase === "enter" || phase === "feed"
      ? ui("Turimo gucapa resi…", "Printing your receipt…")
      : phase === "ready"
        ? ui("Kurura resi hasi uyikate", "Pull the receipt down to tear it off")
        : "";

  return (
    <div
      className="fixed inset-0 z-[90] overflow-y-auto overscroll-contain bg-background"
      role="dialog"
      aria-modal="true"
      aria-label={ui("Resi", "Receipt")}
    >

      {/* Top bar */}
      <div
        className="sticky top-0 z-20 grid grid-cols-[2.75rem_1fr_2.75rem] items-center bg-background/80 px-3 pb-2 backdrop-blur-md"
        style={{ paddingTop: "calc(env(safe-area-inset-top, 0px) + 0.5rem)" }}
      >
        <button
          type="button"
          onClick={onMore}
          className="flex h-11 w-11 items-center justify-center rounded-full text-foreground hover:bg-muted"
          aria-label={ui("Subira", "Back")}
        >
          <ArrowLeft size={20} />
        </button>
        <p className="text-center text-[15px] font-semibold text-foreground">{ui("Resi", "Receipt")}</p>
        <button
          type="button"
          onClick={onMore}
          className="flex h-11 w-11 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"
          aria-label={ui("Ibindi: PDF, SMS, EBM", "More: PDF, SMS, EBM")}
        >
          <MoreHorizontal size={20} />
        </button>
      </div>

      <div className="relative mx-auto flex w-full max-w-md flex-col items-center px-4 pb-44 pt-6">
        {/* Printer head */}
        <motion.div
          animate={printer}
          initial={reduce ? false : { opacity: 0, y: -18 }}
          className="relative z-10 w-[min(100%,24rem)]"
        >
          <motion.div
            animate={{ opacity: torn ? 0.35 : 1, scale: torn ? 0.97 : 1 }}
            transition={{ duration: 0.5, ease: EASE_OUT }}
            className="relative h-[3.25rem] rounded-2xl shadow-[0_14px_30px_-12px_rgba(4,8,22,0.55)]"
            style={{
              background:
                "linear-gradient(180deg,#3a4458 0%,#1e2534 48%,#11151f 100%), repeating-linear-gradient(90deg,rgba(255,255,255,0.04) 0 1px,transparent 1px 3px)",
              backgroundBlendMode: "overlay",
            }}
          >
            <div className="absolute inset-x-3 top-1.5 h-px rounded-full bg-white/25" />
            <div className="absolute left-4 top-[0.95rem] flex items-center gap-1.5">
              <span
                className={cn(
                  "h-1.5 w-1.5 rounded-full",
                  phase === "feed" ? "animate-pulse bg-emerald-400" : torn ? "bg-slate-500" : "bg-[hsl(var(--primary))]"
                )}
              />
              <span className="text-[10px] font-semibold tracking-[0.14em] text-white/55">SELLA</span>
            </div>
            {/* Slot */}
            <div className="absolute inset-x-5 bottom-2.5 h-[7px] rounded-full bg-[#05070c] shadow-[inset_0_2px_3px_rgba(0,0,0,0.9),0_1px_0_rgba(255,255,255,0.12)]" />
          </motion.div>
        </motion.div>

        {/* Paper feed window: clips only above the slot so the paper "comes out of" it. */}
        <div className="relative -mt-[0.95rem] w-full" style={{ clipPath: "inset(0 -3rem -400% -3rem)" }}>
          <motion.div
            animate={paper}
            initial={reduce ? false : { y: -2000 }}
            drag={phase === "ready" ? "y" : false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.55 }}
            dragSnapToOrigin={false}
            onDragEnd={onDragEnd}
            className={cn("relative mx-auto touch-pan-x select-none", phase === "ready" && "cursor-grab active:cursor-grabbing")}
            style={{ width: PAPER_W, filter: "drop-shadow(0 18px 28px rgba(4,8,22,0.28)) drop-shadow(0 2px 3px rgba(4,8,22,0.12))" }}
          >
            {/* Top edge: straight while attached, torn once ripped off */}
            {torn ? <Zigzag side="top" /> : <div className="h-[7px] bg-white" />}
            <div ref={sheetRef} className="relative">
              <ReceiptSheet
                data={data}
                brand={brand}
                stamp={
                  stamped ? (
                    <motion.div
                      className="pointer-events-none mix-blend-multiply"
                      initial={reduce ? false : { scale: 1.9, opacity: 0, rotate: -2 }}
                      animate={{ scale: 1, opacity: 0.92, rotate: -12 }}
                      transition={{ type: "spring", stiffness: 520, damping: 24, mass: 0.7 }}
                    >
                      <StatusStamp status={data.paymentStatus} shopName={data.shopName} date={stampDate} />
                    </motion.div>
                  ) : null
                }
              />
            </div>
            <Zigzag side="bottom" />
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

      {/* Status / tear hint: pinned to the bottom so it is visible on any receipt length */}
      {!torn && status ? (
        <div
          className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center px-4"
          style={{ paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 1rem)" }}
          aria-live="polite"
        >
          {phase === "ready" ? (
            <button
              type="button"
              onClick={tear}
              className="pointer-events-auto flex items-center gap-1.5 rounded-full border border-border/70 bg-background/90 px-4 py-2.5 text-[13px] font-medium text-foreground shadow-[0_10px_30px_-12px_rgba(4,8,22,0.35)] backdrop-blur-xl"
            >
              <motion.span
                className="flex"
                animate={reduce ? undefined : { y: [0, 4, 0] }}
                transition={{ duration: 1.3, repeat: Infinity, ease: "easeInOut" }}
              >
                <ChevronDown size={17} />
              </motion.span>
              {status}
            </button>
          ) : (
            <p className="rounded-full bg-background/85 px-4 py-2 text-[13px] text-muted-foreground backdrop-blur-xl">{status}</p>
          )}
        </div>
      ) : null}

      {/* Actions: revealed by the tear */}
      <motion.div
        initial={false}
        animate={torn ? { y: 0, opacity: 1 } : { y: 24, opacity: 0 }}
        transition={{ duration: reduce ? 0 : 0.45, delay: torn && !reduce ? 0.25 : 0, ease: EASE_OUT }}
        className={cn(
          "fixed inset-x-0 bottom-0 z-30 border-t border-border/60 bg-background/90 px-4 pt-3 backdrop-blur-xl",
          !torn && "pointer-events-none"
        )}
        style={{ paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 0.75rem)" }}
        aria-hidden={!torn}
      >
        <div className="mx-auto max-w-md">
          {askPhone ? (
            <form
              className="mb-3 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                sendToDraft();
              }}
            >
              <input
                autoFocus
                inputMode="tel"
                autoComplete="tel"
                placeholder={ui("Nimero y'umukiriya 07…", "Client number 07…")}
                value={phoneDraft}
                onChange={(e) => setPhoneDraft(e.target.value)}
                className="h-12 min-w-0 flex-1 rounded-xl border border-input bg-card px-3.5 text-[15px] text-foreground outline-none focus:ring-2 focus:ring-ring"
              />
              <button
                type="submit"
                disabled={!normalizePhoneE164(phoneDraft)}
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#25D366] text-white disabled:opacity-40"
                aria-label={ui("Ohereza", "Send")}
              >
                <Send size={18} />
              </button>
            </form>
          ) : null}

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={share}
              tabIndex={torn ? 0 : -1}
              className="flex h-14 flex-col items-center justify-center rounded-2xl bg-[#25D366] text-white shadow-[0_10px_24px_-10px_rgba(37,211,102,0.7)] transition-transform active:scale-[0.98]"
            >
              <span className="flex items-center gap-2 text-[15px] font-semibold">
                <WhatsAppIcon size={19} className="text-white" />
                {ui("Ohereza", "Share")}
              </span>
              <span className="mt-0.5 max-w-full truncate px-2 text-[11px] text-white/85">
                {clientPhone ? data.customerPhone : ui("Andika nimero", "Add a number")}
              </span>
            </button>
            <button
              type="button"
              onClick={onPrint}
              tabIndex={torn ? 0 : -1}
              className="flex h-14 items-center justify-center gap-2 rounded-2xl border border-border bg-card text-[15px] font-semibold text-foreground transition-transform active:scale-[0.98]"
            >
              <Printer size={18} />
              {ui("Printinga", "Print")}
            </button>
          </div>

          <button
            type="button"
            onClick={onDone}
            tabIndex={torn ? 0 : -1}
            className="mt-2 h-10 w-full text-sm font-medium text-muted-foreground hover:text-foreground"
          >
            {ui("Byarangiye", "Done")}
          </button>
        </div>
      </motion.div>
    </div>
  );
}
