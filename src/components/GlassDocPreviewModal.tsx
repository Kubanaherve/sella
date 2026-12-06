import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X, Send, Printer, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { pdfBlobUrlToPreviewImages } from "@/lib/pdfPreview";
import { WhatsAppIcon } from "@/components/icons/MessagingIcons";
import { ui } from "@/lib/uiLang";

type Props = {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  /** Blob/object URL for the real PDF (Send/Print use this; preview is rasterized) */
  pdfUrl?: string | null;
  children?: ReactNode;
  loading?: boolean;
  busy?: boolean;
  onSend?: () => void;
  onPrint?: () => void;
  sendLabel?: string;
  printLabel?: string;
  /** "whatsapp" paints the send action as a prominent WhatsApp button. */
  sendTone?: "default" | "whatsapp";
};

/**
 * Small centered glass popup portaled to body.
 * PDF pages are drawn as fitted images (no native viewer clipping).
 */
export function GlassDocPreviewModal({
  open,
  onClose,
  title,
  subtitle,
  pdfUrl,
  children,
  loading = false,
  busy = false,
  onSend,
  onPrint,
  sendLabel = "Send",
  printLabel = "Print",
  sendTone = "default",
}: Props) {
  const [pages, setPages] = useState<string[]>([]);
  const [rasterizing, setRasterizing] = useState(false);
  const [rasterError, setRasterError] = useState(false);
  const [wide, setWide] = useState(false);
  const [pageIndex, setPageIndex] = useState(0);
  const pagerRef = useRef<HTMLDivElement>(null);

  const onPagerScroll = () => {
    const el = pagerRef.current;
    if (!el || el.clientWidth === 0) return;
    setPageIndex(Math.round(el.scrollLeft / el.clientWidth));
  };
  const scrollToPage = (i: number) => {
    const el = pagerRef.current;
    if (!el) return;
    el.scrollTo({ left: i * el.clientWidth, behavior: "smooth" });
  };

  useEffect(() => {
    const query = window.matchMedia("(min-width: 1024px)");
    const apply = () => setWide(query.matches);
    apply();
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  useEffect(() => {
    if (!open || !pdfUrl || loading) {
      setPages([]);
      setRasterError(false);
      setRasterizing(false);
      return;
    }
    let cancelled = false;
    setRasterizing(true);
    setRasterError(false);
    setPages([]);
    void pdfBlobUrlToPreviewImages(pdfUrl, {
      maxPages: 8,
      scale: wide ? 1.7 : 2.4,
    })
      .then((imgs) => {
        if (!cancelled) {
          setPages(imgs);
          setRasterizing(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setRasterError(true);
          setRasterizing(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [open, pdfUrl, loading, wide]);

  if (!open || typeof document === "undefined") return null;

  const showLoader = loading || rasterizing;
  const canAct = !busy && !loading && !!pdfUrl;

  return createPortal(
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center"
      style={{
        paddingTop: "max(1.25rem, env(safe-area-inset-top, 0px))",
        paddingBottom: "max(1.25rem, env(safe-area-inset-bottom, 0px))",
        paddingLeft: "max(1.25rem, env(safe-area-inset-left, 0px))",
        paddingRight: "max(1.25rem, env(safe-area-inset-right, 0px))",
      }}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <button
        type="button"
        className="absolute inset-0 sella-overlay"
        aria-label="Close overlay"
        onClick={onClose}
      />

      <div
        className={cn(
          "sella-popup-glass relative z-10 flex flex-col",
          "rounded-2xl",
          wide ? "w-full max-w-6xl" : "w-full max-w-[26rem]",
          "max-h-[calc(100dvh-2.5rem-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))]"
        )}
      >
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(255,255,255,0.55),transparent_28%)]"
        />

        <div className="relative z-10 flex shrink-0 items-center gap-2 border-b border-primary/10 dark:border-white/10 px-3 py-2">
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-sm font-semibold text-primary">
              {title}
            </h2>
            {subtitle ? (
              <p className="truncate text-xs leading-tight text-muted-foreground">
                {subtitle}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="sella-modal-close shrink-0 text-foreground"
          >
            <X size={16} strokeWidth={2.5} />
          </button>
        </div>

        <div className="relative z-10 flex min-h-0 flex-auto flex-col overflow-hidden px-2.5 py-2">
          <div
            className={cn(
              "flex w-full min-h-0 flex-auto flex-col overflow-hidden rounded-2xl border border-slate-200/80 dark:border-white/10 bg-muted dark:bg-slate-900/60",
              showLoader || (!pages.length && !rasterError && !children)
                ? "min-h-[12rem] items-center justify-center"
                : wide
                  ? "h-[min(78dvh,42rem)] max-h-full"
                  : "h-[min(66dvh,36rem)] max-h-full"
            )}
          >
            {showLoader ? (
              <div className="flex flex-col items-center justify-center gap-2 py-10 text-primary">
                <Loader2 className="animate-spin" size={22} />
                <p className="text-xs font-medium">{ui("Gutegura…", "Preparing preview…")}</p>
              </div>
            ) : pages.length > 0 ? (
              // Each page is fitted to the frame (no vertical scrolling). Several
              // pages sit side by side; swipe between them.
              <div
                ref={pagerRef}
                onScroll={onPagerScroll}
                className={cn(
                  "flex min-h-0 flex-1 snap-x snap-mandatory overflow-x-auto overflow-y-hidden overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
                  pages.length === 1 && "overflow-x-hidden"
                )}
              >
                {pages.map((src, i) => (
                  <div key={i} className="relative h-full w-full shrink-0 snap-center">
                    <img
                      src={src}
                      alt={`${title} · page ${i + 1}`}
                      className="sella-doc-page absolute inset-0 m-auto block max-h-[calc(100%-1rem)] max-w-[calc(100%-1rem)] rounded-xl bg-white object-contain shadow-[0_10px_30px_rgba(23,32,51,0.08)]"
                      draggable={false}
                    />
                  </div>
                ))}
              </div>
            ) : rasterError && pdfUrl ? (
              <iframe
                title={title}
                src={`${pdfUrl}#toolbar=0&navpanes=0&scrollbar=0&view=FitH`}
                className="h-[min(48dvh,24rem)] w-full bg-muted dark:bg-slate-900"
              />
            ) : children ? (
              <div className="max-h-[min(52dvh,26rem)] overflow-y-auto overscroll-contain p-2">
                <div className="mx-auto w-full">{children}</div>
              </div>
            ) : (
              <div className="p-4 text-center text-sm text-muted-foreground">
                {ui("Nta kigaragara", "No preview available")}
              </div>
            )}
          </div>
          {pages.length > 1 ? (
            <div className="flex shrink-0 items-center justify-center gap-1.5 pt-2" aria-label={ui("Impapuro", "Pages")}>
              {pages.map((_, i) => (
                <button
                  key={i}
                  type="button"
                  aria-label={`${ui("Urupapuro", "Page")} ${i + 1}`}
                  aria-current={i === pageIndex}
                  onClick={() => scrollToPage(i)}
                  className={cn(
                    "h-6 min-w-6 rounded-full px-1.5 text-[11px] font-semibold tabular-nums transition-colors",
                    i === pageIndex ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
                  )}
                >
                  {i + 1}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <div className="sella-safe-pad-bottom relative z-10 shrink-0 space-y-2 border-t border-primary/10 bg-card/90 px-3 pt-2.5 dark:border-white/10">
          <button
            type="button"
            disabled={!canAct || !onSend}
            onClick={() => onSend?.()}
            className={cn(
              "flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-3 text-sm font-semibold active:scale-[0.99] disabled:opacity-40",
              sendTone === "whatsapp"
                ? "bg-[#25D366] text-white shadow-[0_8px_20px_rgba(37,211,102,0.28)]"
                : "border border-primary/20 bg-card text-primary dark:border-white/15"
            )}
          >
            {busy ? (
              <Loader2 size={16} className="animate-spin" />
            ) : sendTone === "whatsapp" ? (
              <WhatsAppIcon size={20} className="shrink-0 text-white" />
            ) : (
              <Send size={16} />
            )}
            <span className="truncate">{sendLabel}</span>
          </button>
          <button
            type="button"
            disabled={!canAct}
            onClick={() => onPrint?.()}
            className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-border bg-card text-sm font-medium text-foreground disabled:opacity-40"
          >
            <Printer size={15} />
            {printLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
