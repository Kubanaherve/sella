import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Capacitor } from "@capacitor/core";
import { Input } from "@/components/ui/input";
import { clientDisplayName, formatCurrency, labels } from "@/lib/kinyarwanda";
import {
  buildWhatsAppReceiptMessage,
  receiptPdfBlob,
  type ReceiptData,
} from "@/lib/receipt";
import { getReceiptPrefs } from "@/lib/receiptPrefs";
import { ThermalReceipt } from "@/components/sale/ThermalReceipt";
import { rwf, thermalReceiptContent } from "@/lib/receiptThermal";
import QRCode from "qrcode";
import { normalizePhoneE164 } from "@/lib/phone";
import { printPdfBlob } from "@/lib/sharePdf";

/** Page size for the thermal slip: printable width of a 58 mm or 80 mm roll. */
function applyPrintPaperWidth(mm: 58 | 80) {
  const id = "sella-print-page-size";
  let el = document.getElementById(id) as HTMLStyleElement | null;
  if (!el) {
    el = document.createElement("style");
    el.id = id;
    document.head.appendChild(el);
  }
  el.textContent = `@media print { @page { size: ${mm === 58 ? "58mm" : "76mm"} auto; margin: 0; } }`;
}
import { sendPdfToWhatsApp, type PdfShareOutcome } from "@/lib/whatsappPdfShare";
// The print scene brings the Remotion player with it; only sales that show it pay for it.
const ReceiptPrinter = lazy(() =>
  import("@/components/sale/ReceiptPrinter").then((m) => ({ default: m.ReceiptPrinter }))
);
import { GlassDocPreviewModal } from "@/components/GlassDocPreviewModal";
import { EbmCopyCard } from "@/components/receipt/EbmCopyCard";
import { FiscalSigningPanel } from "@/components/receipt/FiscalSigningPanel";
import { useFiscalSigning } from "@/hooks/useFiscal";
import { useEbmPrefs } from "@/hooks/useEbmPrefs";
import { savedBuyerTin } from "@/lib/ebm";
import { StampPreview } from "@/components/receipt/StampPreview";
import { useReceiptBranding } from "@/hooks/useReceiptBranding";
import { useAppLanguage } from "@/i18n/useAppLanguage";
import { brandingToPdfParts } from "@/lib/receiptBranding";
import { notify } from "@/lib/notify";
import { ui } from "@/lib/uiLang";
import { CheckCircle2, FileText, Loader2, Printer, ReceiptText, X } from "lucide-react";
import { WhatsAppIcon, SmsIcon } from "@/components/icons/MessagingIcons";

type Props = {
  data: ReceiptData;
  onClose: () => void;
  /**
   * EBM for this sale. Omitted: follow the shop's EBM setting (every sale, or
   * only when asked). Given: the choice made at checkout, with the buyer's TIN.
   */
  ebm?: { wanted: boolean; tin: string | null };
};

export function SaleComplete({ data: saleData, onClose, ebm }: Props) {
  useAppLanguage();
  const prefs = useMemo(() => getReceiptPrefs(), []);
  const { active: branding } = useReceiptBranding();
  // The receipt goes to the number taken at checkout. No number means the client
  // did not want one; "Need a receipt?" lets the owner add it here instead.
  const hadPhone = Boolean(saleData.customerPhone?.trim());
  const [askReceipt, setAskReceipt] = useState(false);
  const [phoneDraft, setPhoneDraft] = useState("");
  const draftE164 = normalizePhoneE164(phoneDraft);
  const receiptPhone = hadPhone ? saleData.customerPhone ?? null : draftE164 || null;
  const wantsReceipt = hadPhone || askReceipt;
  // RRA EBM: with an active device, the VSDC signs the sale before any receipt exists.
  const { prefs: ebmPrefs } = useEbmPrefs();
  const buyerTin = ebm ? ebm.tin : savedBuyerTin(ebmPrefs, saleData.customerName, saleData.customerPhone) || null;
  const fiscal = useFiscalSigning(saleData, buyerTin, ebm ? ebm.wanted : ebmPrefs.mode !== "ask");
  // Pro shops print their own header, footer, and stamp. Normal shops get the standard receipt.
  const data = useMemo<ReceiptData>(
    () => ({ ...saleData, customerPhone: receiptPhone, branding, fiscal: fiscal.fiscal, fiscalQr: fiscal.qr }),
    [saleData, receiptPhone, branding, fiscal.fiscal, fiscal.qr]
  );
  const brandParts = useMemo(
    () => (branding ? brandingToPdfParts(branding, data.shopName, data.remaining <= 0) : null),
    [branding, data.shopName, data.remaining]
  );

  // The printed-receipt moment opens first; "More" drops to the full options panel.
  const [printerStage, setPrinterStage] = useState(() => hadPhone && prefs.enabled && prefs.showAnimation);
  const [showPrinter, setShowPrinter] = useState(false);
  const [printerPlay, setPrinterPlay] = useState(false);
  const [pdfPreviewOpen, setPdfPreviewOpen] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewBlob, setPreviewBlob] = useState<Blob | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(false);

  // The real PDF is built ahead of the tap. Browsers only allow file sharing
  // straight from a tap, so the file has to be ready when the button is pressed.
  const readyBlob = useRef<{ key: string; blob: Blob } | null>(null);
  const building = useRef<Promise<Blob> | null>(null);
  const dataKey = useMemo(
    () => JSON.stringify({ r: data.receiptNumber, p: data.customerPhone, b: data.branding ?? null, f: data.fiscal?.rcptNo ?? null }),
    [data]
  );

  const fileName = `sella-receipt-${data.receiptNumber}.pdf`;

  const statusLabel =
    data.paymentStatus === "paid"
      ? labels.statusPaid
      : data.paymentStatus === "partial"
        ? labels.statusPartial
        : labels.statusCredit;

  const buildBlob = useCallback(async (): Promise<Blob> => {
    if (readyBlob.current?.key === dataKey) return readyBlob.current.blob;
    if (!building.current) {
      building.current = receiptPdfBlob(data)
        .then((blob) => {
          readyBlob.current = { key: dataKey, blob };
          return blob;
        })
        .finally(() => {
          building.current = null;
        });
    }
    return building.current;
  }, [data, dataKey]);

  useEffect(() => {
    if (!prefs.enabled || !prefs.allowPdf || !wantsReceipt || fiscal.locked) return;
    // Let the popup finish its 200ms entrance first. Budget phones stay smooth.
    const timer = window.setTimeout(() => {
      void buildBlob().catch(() => undefined);
    }, 450);
    return () => window.clearTimeout(timer);
  }, [buildBlob, prefs.enabled, prefs.allowPdf, wantsReceipt, fiscal.locked]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const openPdfPreview = async () => {
    if (!prefs.enabled || !prefs.allowPdf) {
      notify.message(ui("Resi zirahagaritswe mu igenamiterere", "Receipts are turned off in settings"));
      return;
    }
    setPdfPreviewOpen(true);
    setPreviewLoading(true);
    try {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      const blob = await buildBlob();
      setPreviewBlob(blob);
      setPreviewUrl(URL.createObjectURL(blob));
    } catch {
      notify.error(ui("Ntibyashobotse kuyitegura", "Could not prepare the preview"));
      setPdfPreviewOpen(false);
    } finally {
      setPreviewLoading(false);
    }
  };

  const closePreview = () => {
    setPdfPreviewOpen(false);
  };

  const generateWithAnim = () => {
    if (!prefs.enabled || !prefs.allowPdf) {
      notify.message(ui("Resi zirahagaritswe mu igenamiterere", "Receipts are turned off in settings"));
      return;
    }
    if (prefs.showAnimation) {
      setShowPrinter(true);
      setPrinterPlay(true);
      return;
    }
    void openPdfPreview();
  };

  const afterAnimation = () => {
    setShowPrinter(false);
    setPrinterPlay(false);
    void openPdfPreview();
  };

  /** Says exactly what happened. "Sent" is never claimed: delivery happens inside WhatsApp. */
  const reportWhatsAppOutcome = (outcome: PdfShareOutcome) =>
    notify.whatsAppOutcome(outcome, {
      opened: ui("WhatsApp yafunguwe. Kanda Send wohereze resi.", "WhatsApp opened. Tap Send to deliver the receipt."),
      shared: ui(
        "Resi yahawe porogaramu wahisemo. Kanda Send ihagere.",
        "Receipt handed to the app you chose. Tap Send there to deliver it."
      ),
      fallback: ui(
        "PDF yamanuwe. Yomekeho muri WhatsApp yafunguwe.",
        "PDF downloaded. Attach it in the WhatsApp chat that just opened."
      ),
    });

  /** One tap: the actual PDF goes to the client on WhatsApp. */
  const sendPdfToClient = async () => {
    if (!prefs.enabled || !prefs.allowPdf || !prefs.allowWhatsApp) {
      notify.message(
        ui("Kohereza PDF kuri WhatsApp birahagaritswe mu igenamiterere", "Sending PDFs on WhatsApp is turned off in settings")
      );
      return;
    }
    if (sending) return;
    if (!data.customerPhone) {
      notify.message(ui("Shyiramo nimero y'umukiriya", "Enter the client's number"));
      return;
    }
    setSending(true);
    try {
      const blob = await buildBlob();
      const outcome = await sendPdfToWhatsApp({
        blob,
        fileName,
        phone: data.customerPhone,
        title: ui("Resi ya Sella", "Sella receipt"),
        text: buildWhatsAppReceiptMessage(data),
      });
      reportWhatsAppOutcome(outcome);
    } catch {
      notify.error(ui("Kohereza byanze", "Sharing failed"));
    } finally {
      setSending(false);
    }
  };

  const shareSms = () => {
    if (!prefs.allowSms) {
      notify.message(ui("Kohereza kuri SMS birahagaritswe", "SMS sharing is turned off in settings"));
      return;
    }
    const msg = buildWhatsAppReceiptMessage(data);
    const digits = data.customerPhone ? data.customerPhone.replace(/\D/g, "") : "";
    const url = digits
      ? `sms:${digits}?body=${encodeURIComponent(msg)}`
      : `sms:?body=${encodeURIComponent(msg)}`;
    window.location.href = url;
  };

  // Auto-send: the app can hand the PDF to WhatsApp without a tap. Browsers cannot.
  // Runs once per sale; a second run would message the customer again.
  const autoSent = useRef(false);
  const autoSend = () => {
    if (autoSent.current || !hadPhone || !Capacitor.isNativePlatform()) return;
    autoSent.current = true;
    if (prefs.autoSendWhatsApp && prefs.allowWhatsApp) {
      void sendPdfToClient();
    } else if (prefs.autoSendSms && prefs.allowSms) {
      shareSms();
    }
  };
  // With the printer animation, send when the paper is out; otherwise right away.
  // A fiscal receipt goes out only after the VSDC has signed it.
  useEffect(() => {
    if (fiscal.locked) return;
    if (!printerStage) autoSend();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fiscal.locked]);

  const printReceipt = () => {
    if (!prefs.allowPrint) {
      notify.message(ui("Printinga irahagaritswe", "Printing is turned off in settings"));
      return;
    }
    // Browser / desktop: print the thermal slip at the roll width set in Receipt settings.
    applyPrintPaperWidth(prefs.paperWidth);
    // Check if running inside Sella Desktop Shell with native IPC print
    const desktopApi = (
      window as unknown as { sellaDesktop?: { print?: () => void } }
    ).sellaDesktop;
    if (desktopApi?.print) {
      desktopApi.print();
      return;
    }
    // Android / iOS app: the web view cannot print, so hand the receipt PDF
    // to the system share sheet (AirPrint, printer apps).
    if (Capacitor.isNativePlatform()) {
      void buildBlob()
        .then((blob) => printPdfBlob(blob, fileName))
        .catch(() => notify.error(ui("Printinga byanze", "Printing failed")));
      return;
    }
    window.print();
  };

  const sendPreviewPdf = async () => {
    if (!previewBlob) return;
    setBusy(true);
    try {
      const outcome = await sendPdfToWhatsApp({
        blob: previewBlob,
        fileName,
        phone: data.customerPhone,
        title: ui("Resi ya Sella", "Sella receipt"),
        text: buildWhatsAppReceiptMessage(data),
      });
      reportWhatsAppOutcome(outcome);
    } catch {
      notify.error(ui("Kohereza byanze", "Sharing failed"));
    } finally {
      setBusy(false);
    }
  };

  const printPdf = async () => {
    if (!previewBlob) return;
    setBusy(true);
    try {
      await printPdfBlob(previewBlob, fileName);
    } catch {
      notify.error(ui("Printinga byanze", "Printing failed"));
    } finally {
      setBusy(false);
    }
  };

  const sendLabel = ui("Ohereza resi kuri WhatsApp", "Send receipt on WhatsApp");

  // Fiscal part of the browser print slip, from the same content as the PDF.
  const slip = useMemo(() => thermalReceiptContent(data, brandParts), [data, brandParts]);
  const totalLabel = ui("Yose hamwe", "Total");
  // The slip always shows a bold total: after the discount when there is one,
  // otherwise right after the item count.
  const slipTotals = useMemo(() => {
    if (slip.totals.some((r) => r.label === totalLabel)) return slip.totals;
    const rows = [...slip.totals];
    rows.splice(Math.min(1, rows.length), 0, { label: totalLabel, value: rwf(data.total) });
    return rows;
  }, [slip, totalLabel, data.total]);
  const [slipQr, setSlipQr] = useState<string | null>(null);
  useEffect(() => {
    if (!slip?.fiscal || !data.fiscalQr) return;
    let live = true;
    void QRCode.toDataURL(data.fiscalQr, { errorCorrectionLevel: "M", margin: 0, width: 192 }).then((url) => {
      if (live) setSlipQr(url);
    });
    return () => {
      live = false;
    };
  }, [slip, data.fiscalQr]);

  return (
    <>
      {printerStage && !fiscal.locked ? (
        <Suspense fallback={<div className="fixed inset-0 z-[90] bg-[#06102E]" aria-hidden />}>
          <ReceiptPrinter
            data={data}
            brand={brandParts}
            onShare={() => void sendPdfToClient()}
            onPrinted={autoSend}
            onPrint={printReceipt}
            onMore={() => setPrinterStage(false)}
            onDone={onClose}
          />
        </Suspense>
      ) : null}
      <div
        className="fixed inset-0 z-[80] sella-overlay flex items-end sm:items-center justify-center p-0 sm:p-4"
        role="dialog"
        aria-modal="true"
        aria-label={labels.saleCompleted}
      >
        <div className="sella-popup-glass flex max-h-[100dvh] w-full max-w-md flex-col rounded-t-3xl sm:rounded-3xl overflow-hidden">
          <div className="sella-popup-header-glass relative shrink-0 px-4 pb-4 pt-4 sm:px-5">
            <button
              type="button"
              className="sella-modal-close absolute right-2 top-2 z-20 !border-white/30 !bg-white/20 text-white backdrop-blur-md"
              onClick={onClose}
              aria-label={ui("Funga", "Close")}
            >
              <X size={18} />
            </button>
            <div className="relative z-10 flex items-center gap-2 pr-12">
              <CheckCircle2 size={20} />
              <p className="text-base font-bold sm:text-lg">{labels.saleCompleted}</p>
            </div>
            <p className="relative z-10 mt-1 text-xs font-medium text-white/80">{statusLabel}</p>
            {data.queuedOffline && (
              <div className="relative z-10 mt-2 inline-flex items-center gap-1.5 rounded-full border border-amber-300/40 bg-amber-500/20 px-2.5 py-1 text-xs font-medium text-amber-100">
                <span>
                  {ui(
                    "Sitoki ntiremezwa · bizahuzwa interineti ikigaruka",
                    "Stock unconfirmed · syncs automatically when online"
                  )}
                </span>
              </div>
            )}
            <p className="relative z-10 mt-3 text-xl font-bold tabular-nums sm:text-2xl">
              {formatCurrency(data.total)}
            </p>
            <div className="relative z-10 mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-white/85">
              <span>
                {labels.received}: {formatCurrency(data.paid)}
              </span>
              <span>
                {labels.balance}: {formatCurrency(data.remaining)}
              </span>
              {data.changeDue ? (
                <span>
                  {labels.changeDue}: {formatCurrency(data.changeDue)}
                </span>
              ) : null}
            </div>
          </div>

          <div className="relative z-10 min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-3.5 sella-safe-pad-bottom sm:p-4">
            <div className="rounded-2xl border border-slate-200/80 bg-card/80 p-3.5 text-sm dark:border-white/10">
              {brandParts?.headline || brandParts?.detail ? (
                <div className="mb-2 border-b border-dashed border-border pb-2">
                  <p className="truncate text-sm font-semibold text-foreground">{data.shopName}</p>
                  {brandParts.headline ? (
                    <p className="truncate text-xs font-medium text-primary">{brandParts.headline}</p>
                  ) : null}
                  {brandParts.detail ? (
                    <p className="text-xs text-muted-foreground">{brandParts.detail}</p>
                  ) : null}
                </div>
              ) : null}
              <p className="font-semibold text-foreground">{clientDisplayName(data.customerName)}</p>
              {data.customerPhone ? (
                <p className="text-xs text-muted-foreground">{data.customerPhone}</p>
              ) : null}
              <div className="mt-2 space-y-1">
                {data.lines.map((l, i) => (
                  <div key={i} className="flex justify-between gap-2 text-xs">
                    <span className="truncate">
                      {l.name} × {l.quantity}
                    </span>
                    <span className="shrink-0 font-semibold tabular-nums">
                      {formatCurrency(l.unitPrice * l.quantity)}
                    </span>
                  </div>
                ))}
              </div>
              {brandParts && (brandParts.footerLines.length > 0 || brandParts.stamp) ? (
                <div className="mt-3 flex items-end justify-between gap-3 border-t border-dashed border-border pt-2">
                  <p className="min-w-0 flex-1 text-xs text-muted-foreground">
                    {brandParts.footerLines.join(" ")}
                  </p>
                  {brandParts.stamp ? (
                    <StampPreview
                      spec={brandParts.stamp}
                      width={brandParts.stamp.shape === "circle" ? 72 : 96}
                      className="shrink-0"
                    />
                  ) : null}
                </div>
              ) : null}
            </div>

            {showPrinter && (
              <ThermalReceipt
                data={data}
                play={printerPlay}
                onDone={printerPlay ? afterAnimation : undefined}
              />
            )}

            {fiscal.required || fiscal.loading ? (
              <FiscalSigningPanel state={fiscal.state} loading={fiscal.loading} onRetry={() => void fiscal.sign()} onSignWithCode={(code) => void fiscal.sign(code)} />
            ) : null}

            {fiscal.locked ? null : wantsReceipt ? (
              <>
                {!hadPhone && (
                  <Input
                    autoFocus
                    value={phoneDraft}
                    onChange={(e) => setPhoneDraft(e.target.value)}
                    inputMode="tel"
                    autoComplete="tel"
                    placeholder={ui("Nimero ya WhatsApp 07X…", "WhatsApp number 07X…")}
                    aria-label={ui("Nimero y'umukiriya", "Client number")}
                    className="h-12 rounded-xl text-base"
                  />
                )}
                <Button
                  type="button"
                  onClick={() => void sendPdfToClient()}
                  disabled={sending || !data.customerPhone}
                  className="h-12 w-full gap-2 rounded-xl bg-[#25D366] text-sm font-semibold text-white shadow-[0_8px_20px_rgba(37,211,102,0.28)] hover:bg-[#1FB955] disabled:opacity-50"
                >
                  {sending ? (
                    <Loader2 size={18} className="animate-spin" />
                  ) : (
                    <WhatsAppIcon size={20} className="shrink-0 text-white" />
                  )}
                  <span className="truncate">{sendLabel}</span>
                </Button>

                <div className="grid grid-cols-3 gap-2">
                  <Button
                    variant="outline"
                    className="h-11 gap-1.5 rounded-xl px-2 text-sm"
                    onClick={generateWithAnim}
                  >
                    <FileText size={15} /> PDF
                  </Button>
                  <Button
                    variant="outline"
                    className="h-11 gap-1.5 rounded-xl px-2 text-sm"
                    onClick={printReceipt}
                  >
                    <Printer size={15} /> {labels.print}
                  </Button>
                  <Button
                    variant="outline"
                    className="h-11 gap-1.5 rounded-xl px-2 text-sm"
                    onClick={shareSms}
                    disabled={!data.customerPhone}
                  >
                    <SmsIcon size={16} className="shrink-0" /> SMS
                  </Button>
                </div>
              </>
            ) : (
              <Button
                type="button"
                variant="outline"
                onClick={() => setAskReceipt(true)}
                className="h-12 w-full gap-2 rounded-xl text-sm font-semibold"
              >
                <ReceiptText size={18} /> {ui("Ukeneye resi?", "Need a receipt?")}
              </Button>
            )}

            {/* The EBM 2.1 copy helper shows only when this customer asked for EBM, or on the till. */}
            {fiscal.required || (ebm && !ebm.wanted) ? null : <EbmCopyCard data={data} />}

            <Button type="button" onClick={onClose} className="h-12 w-full rounded-xl text-sm font-semibold">
              {ui("Byarangiye", "Done")}
            </Button>
          </div>
        </div>
      </div>

      <GlassDocPreviewModal
        open={pdfPreviewOpen}
        onClose={closePreview}
        title={ui("Reba resi", "Receipt preview")}
        subtitle={ui("Uko PDF izagaragara ku telephone yawe", "How the PDF looks on your phone")}
        pdfUrl={previewUrl}
        loading={previewLoading}
        busy={busy}
        sendLabel={sendLabel}
        sendTone="whatsapp"
        printLabel={labels.print}
        onSend={() => void sendPreviewPdf()}
        onPrint={() => void printPdf()}
      />

      {/* Hardware Thermal Roll Print Slip (hidden on screen, visible during print) */}
      <div id="sella-thermal-slip" data-paper={prefs.paperWidth} className="hidden print:block" aria-hidden="true">
        <div style={{ textAlign: "center", marginBottom: "6px" }}>
          <div style={{ fontSize: "14px", fontWeight: "900", letterSpacing: "0.5px" }}>
            {data.shopName.toUpperCase()}
          </div>
          {slip?.fiscal ? <div style={{ fontSize: "9px" }}>{slip.fiscal.tinLine}</div> : null}
          {brandParts?.headline ? (
            <div style={{ fontSize: "9px", fontWeight: 700 }}>{brandParts.headline}</div>
          ) : null}
          {brandParts?.detail ? <div style={{ fontSize: "9px" }}>{brandParts.detail}</div> : null}
          <div style={{ fontSize: "9px", color: "hsl(var(--foreground))" }}>
            RESI YA SELLA • POS RECEIPT
          </div>
          <div style={{ fontSize: "9px" }}>
            Resi No: {data.receiptNumber}
          </div>
          {data.shopAddress?.trim() ? <div style={{ fontSize: "9px" }}>{data.shopAddress.trim()}</div> : null}
          {data.shopPhone?.trim() ? <div style={{ fontSize: "9px" }}>{data.shopPhone.trim()}</div> : null}
          <div style={{ fontSize: "9px" }}>
            {new Date(data.createdAt).toLocaleString("en-GB", {
              dateStyle: "short",
              timeStyle: "short",
            })}
          </div>
        </div>

        <div className="slip-divider" />

        <div style={{ fontSize: "10px", marginBottom: "4px" }}>
          <strong>{ui("Umukiriya", "Customer")}:</strong> {data.customerName || ui("Umukiriya wanyuze", "Walk-in customer")}
          {data.customerPhone ? ` (${data.customerPhone})` : ""}
        </div>

        <div className="slip-divider" />

        <div style={{ fontSize: "10px" }}>
          {slip.items.map((l, i) => (
            <div key={i} style={{ margin: "2px 0" }}>
              <div style={{ wordBreak: "break-word" }}>{l.name}</div>
              <div className="slip-row">
                <span>{l.priceQty}</span>
                <span style={{ fontWeight: "700", whiteSpace: "nowrap" }}>{l.amount}</span>
              </div>
            </div>
          ))}
        </div>

        <div className="slip-divider" />

        <div style={{ fontSize: "10px", marginTop: "2px" }}>
          {slipTotals.map((r, i) =>
            r.label === totalLabel ? (
              <div key={`${r.label}-${i}`} className="slip-row" style={{ fontSize: "12px", fontWeight: "900", margin: "3px 0" }}>
                <span>{r.label.toUpperCase()}:</span>
                <span style={{ whiteSpace: "nowrap" }}>{r.value}</span>
              </div>
            ) : (
              <div key={`${r.label}-${i}`} className="slip-row">
                <span>{r.label}:</span>
                <span style={{ whiteSpace: "nowrap" }}>{r.value}</span>
              </div>
            )
          )}
          {slip.servedBy ? (
            <div className="slip-row">
              <span>{ui("Yakiriwe na", "Served by")}:</span>
              <span>{slip.servedBy}</span>
            </div>
          ) : null}
        </div>

        <div className="slip-divider" />

        {slip?.fiscal ? (
          <div style={{ fontSize: "9px" }}>
            <div style={{ textAlign: "center", fontWeight: 700 }}>{slip.fiscal.sdcTitle}</div>
            {slip.fiscal.sdcRows.map((r) => (
              <div key={r.label} className="slip-row">
                <span>{r.label}:</span>
                <span>{r.value}</span>
              </div>
            ))}
            <div style={{ textAlign: "center", marginTop: "2px" }}>Internal Data:</div>
            <div style={{ textAlign: "center", wordBreak: "break-all" }}>{slip.fiscal.internalData}</div>
            <div style={{ textAlign: "center", marginTop: "2px" }}>Receipt Signature:</div>
            <div style={{ textAlign: "center", wordBreak: "break-all" }}>{slip.fiscal.signature}</div>
            {slipQr ? <img src={slipQr} alt="" style={{ width: "96px", height: "96px", margin: "4px auto", display: "block" }} /> : null}
            <div className="slip-divider" />
            {slip.fiscal.cisRows.map((r) => (
              <div key={r.label} className="slip-row">
                <span>{r.label}:</span>
                <span>{r.value}</span>
              </div>
            ))}
            <div className="slip-divider" />
          </div>
        ) : null}

        <div style={{ textAlign: "center", fontSize: "8.5px", marginTop: "8px", color: "hsl(var(--foreground))" }}>
          {brandParts?.footerLines.length ? (
            brandParts.footerLines.map((line, i) => <div key={i}>{line}</div>)
          ) : (
            <div>{ui("Murakoze guhaha muri", "Thank you for shopping at")} {data.shopName}!</div>
          )}
          {brandParts?.stamp ? (
            <div style={{ display: "flex", justifyContent: "center", margin: "6px 0" }}>
              <StampPreview
                spec={brandParts.stamp}
                width={brandParts.stamp.shape === "circle" ? 84 : 110}
              />
            </div>
          ) : null}
          <div>Powered by Sella • KUBANA FRIEND TECHNOLOGIES</div>
        </div>
      </div>
    </>
  );
}
