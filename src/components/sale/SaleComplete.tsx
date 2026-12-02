import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { formatCurrency, labels } from "@/lib/kinyarwanda";
import {
  buildWhatsAppReceiptMessage,
  receiptPdfBlob,
  type ReceiptData,
} from "@/lib/receipt";
import { getReceiptPrefs } from "@/lib/receiptPrefs";
import { ThermalReceipt } from "@/components/sale/ThermalReceipt";
import { phoneToWhatsAppDigits } from "@/lib/phone";
import { printPdfBlob, sharePdfBlob } from "@/lib/sharePdf";
import { GlassDocPreviewModal } from "@/components/GlassDocPreviewModal";
import { notify } from "@/lib/notify";
import { ui } from "@/lib/uiLang";
import {
  CheckCircle2,
  FileText,
  Printer,
  X,
} from "lucide-react";
import { WhatsAppIcon, SmsIcon } from "@/components/icons/MessagingIcons";

type Props = {
  data: ReceiptData;
  onClose: () => void;
};

export function SaleComplete({ data, onClose }: Props) {
  const prefs = useMemo(() => getReceiptPrefs(), []);
  const [showPrinter, setShowPrinter] = useState(false);
  const [printerPlay, setPrinterPlay] = useState(false);
  const [pdfPreviewOpen, setPdfPreviewOpen] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewBlob, setPreviewBlob] = useState<Blob | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  const fileName = `sella-receipt-${data.receiptNumber}.pdf`;

  const statusLabel =
    data.paymentStatus === "paid"
      ? labels.statusPaid
      : data.paymentStatus === "partial"
        ? labels.statusPartial
        : labels.statusCredit;

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const openPdfPreview = async () => {
    if (!prefs.enabled || !prefs.allowPdf) {
      notify.message("Resi zirahagaritswe mu igenamiterere");
      return;
    }
    setPdfPreviewOpen(true);
    setPreviewLoading(true);
    try {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      const blob = await receiptPdfBlob(data);
      setPreviewBlob(blob);
      setPreviewUrl(URL.createObjectURL(blob));
    } catch {
      notify.error("Ntibashoboye gutegura preview");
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
      notify.message("Resi zirahagaritswe mu igenamiterere");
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

  const shareWhatsApp = () => {
    if (!prefs.allowWhatsApp) {
      notify.message("Kohereza kuri WhatsApp birahagaritswe");
      return;
    }
    const msg = buildWhatsAppReceiptMessage(data);
    const digits = data.customerPhone
      ? phoneToWhatsAppDigits(data.customerPhone)
      : "";
    const url = digits
      ? `https://wa.me/${digits}?text=${encodeURIComponent(msg)}`
      : `https://wa.me/?text=${encodeURIComponent(msg)}`;
    window.open(url, "_blank");
  };

  const shareSms = () => {
    if (!prefs.allowSms) {
      notify.message("Kohereza kuri SMS birahagaritswe");
      return;
    }
    const msg = buildWhatsAppReceiptMessage(data);
    const digits = data.customerPhone
      ? data.customerPhone.replace(/\D/g, "")
      : "";
    const url = digits
      ? `sms:${digits}?body=${encodeURIComponent(msg)}`
      : `sms:?body=${encodeURIComponent(msg)}`;
    window.location.href = url;
  };

  // Automatic message dispatch if configured in receipt preferences
  useEffect(() => {
    if (!data.customerPhone) return;
    if (prefs.autoSendWhatsApp && prefs.allowWhatsApp) {
      shareWhatsApp();
    } else if (prefs.autoSendSms && prefs.allowSms) {
      shareSms();
    }
    // Send once when the receipt opens. Re-running when prefs change would text the customer again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const printReceipt = () => {
    if (!prefs.allowPrint) {
      notify.message("Printinga irahagaritswe");
      return;
    }
    // Check if running inside Sella Desktop Shell with native IPC print
    const desktopApi = (
      window as unknown as { sellaDesktop?: { print?: () => void } }
    ).sellaDesktop;
    if (desktopApi?.print) {
      desktopApi.print();
      return;
    }
    // Native browser / device print (triggers 58mm/80mm thermal slip print stylesheet)
    window.print();
  };

  const sendPdf = async () => {
    if (!previewBlob) return;
    setBusy(true);
    try {
      const result = await sharePdfBlob({
        blob: previewBlob,
        fileName,
        title: "Sella Receipt",
        text: buildWhatsAppReceiptMessage(data),
      });
      notify.shareResult(result, {
        shared: ui("Resi yoherejwe", "Receipt shared"),
        downloaded: ui("PDF yamanitswe", "PDF downloaded"),
      });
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
      await printPdfBlob(previewBlob);
    } catch {
      notify.error("Printinga byanze");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="fixed inset-0 z-[80] sella-overlay flex items-end sm:items-center justify-center p-3">
        <div className="sella-popup-glass w-full max-w-md rounded-3xl overflow-hidden">
          <div className="sella-popup-header-glass px-5 pt-5 pb-4 relative">
            <button
              type="button"
              className="absolute right-3 top-3 z-10 w-9 h-9 rounded-full bg-white/20 border border-white/30 flex items-center justify-center backdrop-blur-md"
              onClick={onClose}
              aria-label="Close"
            >
              <X size={18} />
            </button>
            <div className="relative z-10 flex items-center gap-2">
              <CheckCircle2 size={22} />
              <p className="font-bold text-lg">{labels.saleCompleted}</p>
            </div>
            <p className="relative z-10 text-white/80 text-xs mt-1">{statusLabel}</p>
            {data.queuedOffline && (
              <div className="relative z-10 mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/20 border border-amber-300/40 text-amber-200 text-xs font-medium">
                <span>⚠️ Stock unconfirmed · syncs automatically when online</span>
              </div>
            )}
            <p className="relative z-10 text-3xl font-extrabold mt-3 tabular-nums">
              {formatCurrency(data.total)}
            </p>
            <div className="relative z-10 mt-2 flex gap-4 text-xs text-white/85">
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

          <div className="relative z-10 p-4 space-y-3">
            <div className="rounded-2xl border border-white/70 bg-white/50 px-3 py-2.5 text-sm backdrop-blur-sm">
              <p className="font-semibold">{data.customerName}</p>
              {data.customerPhone ? (
                <p className="text-xs text-muted-foreground">{data.customerPhone}</p>
              ) : null}
              <div className="mt-2 space-y-1">
                {data.lines.map((l, i) => (
                  <div key={i} className="flex justify-between text-xs gap-2">
                    <span className="truncate">
                      {l.name} × {l.quantity}
                    </span>
                    <span className="font-semibold shrink-0">
                      {formatCurrency(l.unitPrice * l.quantity)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {showPrinter && (
              <ThermalReceipt
                data={data}
                play={printerPlay}
                onDone={printerPlay ? afterAnimation : undefined}
              />
            )}

            <div className="grid grid-cols-2 gap-2">
              <Button
                variant="outline"
                className="h-11 gap-1.5"
                onClick={() => void openPdfPreview()}
              >
                <FileText size={15} /> Preview
              </Button>
              <Button
                variant="outline"
                className="h-11 gap-1.5"
                onClick={printReceipt}
              >
                <Printer size={15} /> {labels.print}
              </Button>
              <Button
                variant="outline"
                className="h-11 gap-2 bg-[#25D366]/10 border-[#25D366]/30 text-[#128C7E] dark:text-[#25D366] hover:bg-[#25D366]/20 font-semibold"
                onClick={shareWhatsApp}
              >
                <WhatsAppIcon size={18} className="text-[#25D366] shrink-0" /> WhatsApp
              </Button>
              <Button
                variant="outline"
                className="h-11 gap-2 bg-[#0284C7]/10 border-[#0284C7]/30 text-[#0284C7] dark:text-[#38BDF8] hover:bg-[#0284C7]/20 font-semibold"
                onClick={shareSms}
              >
                <SmsIcon size={18} className="text-[#0284C7] shrink-0" /> SMS
              </Button>
              <Button className="h-11 btn-navy col-span-2" onClick={generateWithAnim}>
                <FileText size={15} className="mr-1.5" /> PDF
              </Button>
            </div>
          </div>
        </div>
      </div>

      <GlassDocPreviewModal
        open={pdfPreviewOpen}
        onClose={closePreview}
        title="Preview ya resi"
        subtitle="Uko PDF izagaragara ku telephone yawe"
        pdfUrl={previewUrl}
        loading={previewLoading}
        busy={busy}
        sendLabel="Send"
        printLabel="Print"
        onSend={() => void sendPdf()}
        onPrint={() => void printPdf()}
      />

      {/* Hardware Thermal Roll Print Slip (hidden on screen, visible during print) */}
      <div id="sella-thermal-slip" className="hidden print:block" aria-hidden="true">
        <div style={{ textAlign: "center", marginBottom: "6px" }}>
          <div style={{ fontSize: "14px", fontWeight: "900", letterSpacing: "0.5px" }}>
            {data.shopName.toUpperCase()}
          </div>
          <div style={{ fontSize: "9px", color: "#333333" }}>
            RESI YA SELLA • POS RECEIPT
          </div>
          <div style={{ fontSize: "9px" }}>
            Resi No: {data.receiptNumber}
          </div>
          <div style={{ fontSize: "9px" }}>
            {new Date(data.createdAt).toLocaleString("en-GB", {
              dateStyle: "short",
              timeStyle: "short",
            })}
          </div>
        </div>

        <div className="slip-divider" />

        <div style={{ fontSize: "10px", marginBottom: "4px" }}>
          <strong>Umukiriya:</strong> {data.customerName || "Customer"}
          {data.customerPhone ? ` (${data.customerPhone})` : ""}
        </div>

        <div className="slip-divider" />

        <div style={{ fontSize: "10px" }}>
          {data.lines.map((l, i) => (
            <div key={i} className="slip-row" style={{ margin: "2px 0" }}>
              <span style={{ flex: 1, wordBreak: "break-word" }}>
                {l.name} × {l.quantity}
              </span>
              <span style={{ fontWeight: "700", whiteSpace: "nowrap" }}>
                {formatCurrency(l.unitPrice * l.quantity)}
              </span>
            </div>
          ))}
        </div>

        <div className="slip-divider" />

        <div className="slip-row" style={{ fontSize: "12px", fontWeight: "900", marginTop: "4px" }}>
          <span>TOTAL:</span>
          <span>{formatCurrency(data.total)}</span>
        </div>

        <div className="slip-row" style={{ fontSize: "10px", marginTop: "2px" }}>
          <span>YAKIRIWE (Paid):</span>
          <span>{formatCurrency(data.paid)}</span>
        </div>

        {data.remaining > 0 && (
          <div className="slip-row" style={{ fontSize: "10px", fontWeight: "700" }}>
            <span>ASIGAYE (Debt):</span>
            <span>{formatCurrency(data.remaining)}</span>
          </div>
        )}

        <div className="slip-divider" />

        <div style={{ textAlign: "center", fontSize: "8.5px", marginTop: "8px", color: "#444444" }}>
          <div>Murakoze guhaha muri {data.shopName}!</div>
          <div>Powered by Sella • KUBANA FRIEND TECHNOLOGIES</div>
        </div>
      </div>
    </>
  );
}
