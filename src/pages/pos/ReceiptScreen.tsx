/**
 * Receipt for a completed till bill. One `ReceiptModel` feeds the on-screen
 * preview, the thermal ESC/POS bytes and the shared PDF, so all three agree.
 * "Printed" is only reported after the bytes were written to a connected
 * printer; without one the PDF goes to the system print / share sheet.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { notify } from "@/lib/notify";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import QRCode from "qrcode";
import { ArrowLeft, CheckCircle2, CloudOff, Loader2, MoreHorizontal, Plus, Printer, Settings2, Share2 } from "lucide-react";
import { usePos } from "@/contexts/PosContext";
import { useAuth } from "@/contexts/AuthContext";
import { getBill, type PosBill } from "@/services/pos/posStore";
import { buildEscposReceipt, buildReceiptModel, kigaliDateTime, money, toReceiptData, type ReceiptModel, type ShopHeader } from "@/lib/pos/receiptModel";
import { centsToText } from "@/lib/pos/pricing";
import { printerManager } from "@/services/pos/printer/printerService";
import { PrinterSheet, usePrinterState } from "@/components/pos/PrinterSheet";
import { SaleComplete } from "@/components/sale/SaleComplete";
import { buildShopReceiptPdf } from "@/lib/receiptPdf";
import { printPdfBlob, sharePdfBlob } from "@/lib/sharePdf";
import { getReceiptPrefs } from "@/lib/receiptPrefs";
import { visibleEmail } from "@/lib/shopIdentity";
import { ui } from "@/lib/uiLang";
import { useFiscalStatus } from "@/hooks/useFiscal";
import { cn } from "@/lib/utils";

function qrModules(text: string): boolean[][] {
  const q = QRCode.create(text, { errorCorrectionLevel: "M" });
  const n = q.modules.size;
  const out: boolean[][] = [];
  for (let y = 0; y < n; y++) {
    const row: boolean[] = [];
    for (let x = 0; x < n; x++) row.push(Boolean(q.modules.get(y, x)));
    out.push(row);
  }
  return out;
}

export default function ReceiptScreen() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const fresh = Boolean((location.state as { fresh?: boolean } | null)?.fresh);
  const { ownerKey, settings } = usePos();
  const { profile } = useAuth();
  const printer = usePrinterState();
  // With an active RRA EBM device, a receipt may leave the till only after the
  // VSDC has signed it: Share / Print go through the signing sheet instead.
  const { status: fiscalStatus } = useFiscalStatus();
  const ebm = fiscalStatus.active;
  const [bill, setBill] = useState<PosBill | null | undefined>(undefined);
  const [qrSvg, setQrSvg] = useState<string | null>(null);
  const [busy, setBusy] = useState<"print" | "share" | null>(null);
  const [printerOpen, setPrinterOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const autoPrinted = useRef(false);

  const load = useCallback(async () => {
    if (!ownerKey) return;
    setBill((await getBill(ownerKey, id)) ?? null);
  }, [id, ownerKey]);

  useEffect(() => {
    void load();
    // Sync state changes (queued → synced) arrive through the reconciler.
    const on = () => void load();
    window.addEventListener("sella:pos-bills-reconciled", on);
    window.addEventListener("sella:outbox-synced", on);
    return () => {
      window.removeEventListener("sella:pos-bills-reconciled", on);
      window.removeEventListener("sella:outbox-synced", on);
    };
  }, [load]);

  const shop: ShopHeader = useMemo(() => {
    const p = (profile ?? {}) as Record<string, unknown>;
    return {
      name: (p.business_name as string | null) || bill?.shop_name || "Sella Shop",
      phone: (p.phone as string | null) ?? null,
      address: (p.store_address as string | null) ?? null,
      tin: (p.store_tin as string | null) ?? null,
      email: visibleEmail((p.email as string | null) ?? null),
    };
  }, [profile, bill?.shop_name]);

  const model: ReceiptModel | null = useMemo(() => {
    if (!bill || bill.status !== "completed") return null;
    try {
      return buildReceiptModel(bill, shop, {
        footer: settings.receiptFooter || getReceiptPrefs().thankYouMessage,
        paymentQr: settings.paymentQrPayload ? { payload: settings.paymentQrPayload, label: settings.paymentQrLabel } : null,
      });
    } catch {
      return null;
    }
  }, [bill, shop, settings.receiptFooter, settings.paymentQrPayload, settings.paymentQrLabel]);

  useEffect(() => {
    if (!model?.qr) return setQrSvg(null);
    let alive = true;
    void QRCode.toString(model.qr.payload, { type: "svg", margin: 1, errorCorrectionLevel: "M" }).then((s) => alive && setQrSvg(s));
    return () => {
      alive = false;
    };
  }, [model?.qr]);

  const pdfBlob = useCallback(async () => {
    if (!model || !bill) throw new Error("No receipt");
    const doc = await buildShopReceiptPdf(toReceiptData(model, bill));
    return doc.output("blob");
  }, [bill, model]);

  const printThermal = useCallback(async (): Promise<boolean> => {
    if (!model) return false;
    let st = printerManager.getState().status;
    if (st === "disconnected") {
      await printerManager.reconnect().catch(() => false);
      st = printerManager.getState().status;
    }
    if (st !== "connected" && st !== "printing") return false;
    const bytes = buildEscposReceipt(model, {
      paper: settings.paperWidth,
      qrMode: settings.printQr,
      qrModules: model.qr && settings.printQr === "raster" ? qrModules(model.qr.payload) : null,
      cut: settings.autoCut,
    });
    await printerManager.print(bytes);
    return true;
  }, [model, settings.autoCut, settings.paperWidth, settings.printQr]);

  const doPrint = useCallback(async () => {
    if (busy) return;
    if (ebm) return setMoreOpen(true);
    setBusy("print");
    try {
      if (await printThermal()) {
        toast.success(ui("Byoherejwe kuri printer", "Sent to the printer"));
        return;
      }
      // No thermal printer connected: system print (AirPrint / Android print apps).
      await printPdfBlob(await pdfBlob(), `${model?.invoiceNo ?? "receipt"}.pdf`);
    } catch (e) {
      toast.error(`${ui("Gucapa byanze", "Printing failed")}: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(null);
    }
  }, [busy, ebm, model?.invoiceNo, pdfBlob, printThermal]);

  const doShare = useCallback(async () => {
    if (busy || !model) return;
    if (ebm) return setMoreOpen(true);
    setBusy("share");
    try {
      const r = await sharePdfBlob({
        blob: await pdfBlob(),
        fileName: `${model.invoiceNo}.pdf`,
        title: `${model.shop.name} · ${model.invoiceNo}`,
        text: `${model.shop.name} · ${model.invoiceNo} · ${money(model.totals.total)}`,
      });
      if (r === "downloaded") toast.success(ui("PDF yamanuwe", "PDF downloaded"));
    } catch (e) {
      notify.fromError(e, ui("Resi ntiyakunze", "Could not finish the receipt"));
    } finally {
      setBusy(null);
    }
  }, [busy, ebm, model, pdfBlob]);

  // Auto-print once, right after Charge, only to a connected thermal printer.
  useEffect(() => {
    if (!fresh || !model || autoPrinted.current) return;
    if (ebm) {
      autoPrinted.current = true;
      setMoreOpen(true);
      return;
    }
    if (!settings.autoPrint) return;
    autoPrinted.current = true;
    void printThermal()
      .then((ok) => ok && toast.success(ui("Resi yoherejwe kuri printer", "Receipt sent to the printer")))
      .catch((e) => toast.error(`${ui("Gucapa byanze", "Printing failed")}: ${e instanceof Error ? e.message : String(e)}`));
  }, [ebm, fresh, model, printThermal, settings.autoPrint]);

  if (bill === undefined) {
    return (
      <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-100 dark:bg-slate-950">
        <Loader2 className="animate-spin text-[#1A6FFF]" />
      </div>
    );
  }

  if (!bill || !model) {
    return (
      <div className="fixed inset-0 z-[60] flex flex-col items-center justify-center gap-3 bg-slate-100 p-6 text-center dark:bg-slate-950">
        <p className="font-semibold">{ui("Iyi resi ntiboneka kuri iki gikoresho", "This receipt is not on this device")}</p>
        <p className="max-w-xs text-sm text-slate-500">{ui("Reba mu Bicuruzwa byagurishijwe.", "Find it under Sales.")}</p>
        <button type="button" onClick={() => navigate("/sales")} className="min-h-11 rounded-full bg-[#1A6FFF] px-5 text-sm font-semibold text-white">
          {ui("Ibyagurishijwe", "Open Sales")}
        </button>
      </div>
    );
  }

  const t = model.totals;
  const paid = model.status === "paid";
  const printerName = printer.status === "connected" || printer.status === "printing" ? printer.printer.name : null;

  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-slate-100 dark:bg-slate-950">
      <header className="flex items-center gap-2 bg-white px-3 pb-3 pt-[max(env(safe-area-inset-top),10px)] shadow-[0_1px_0_rgba(15,23,42,0.06)] dark:bg-slate-900">
        <button type="button" onClick={() => (fresh ? navigate("/pos/bill") : navigate(-1))} aria-label={ui("Subira inyuma", "Back")} className="flex h-11 w-11 items-center justify-center rounded-full active:bg-slate-100 dark:active:bg-white/10">
          <ArrowLeft size={20} />
        </button>
        <h1 className="min-w-0 flex-1 truncate text-[17px] font-semibold tracking-tight">{ui("Resi", "Receipt")}</h1>
        <button type="button" onClick={() => setPrinterOpen(true)} className="flex min-h-10 items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-slate-600 dark:text-white/70" aria-label={ui("Igenamiterere rya printer", "Printer settings")}>
          <Settings2 size={16} /> {printerName ?? ui("Nta printer", "No printer")}
        </button>
      </header>

      <main className="min-h-0 flex-1 overflow-y-auto px-3 pb-6 pt-4">
        {fresh ? (
          <div className="mb-3 flex items-center gap-2 rounded-2xl bg-emerald-50 px-4 py-3 text-emerald-900 dark:bg-emerald-500/10 dark:text-emerald-200" role="status">
            <CheckCircle2 size={20} />
            <span className="text-sm font-semibold">{ui("Igurisha ryanditswe", "Sale recorded")}</span>
          </div>
        ) : null}

        <article aria-label={ui("Resi", "Receipt")} className="mx-auto max-w-md rounded-[22px] bg-white px-5 py-6 font-mono text-[13px] leading-relaxed text-slate-800 shadow-sm ring-1 ring-slate-200/70 dark:bg-white dark:text-slate-900">
          <header className="text-center">
            <p className="font-sans text-lg font-bold tracking-tight">{model.shop.name}</p>
            {model.shop.address ? <p>{model.shop.address}</p> : null}
            {model.shop.phone ? <p>Tel: {model.shop.phone}</p> : null}
            {model.shop.tin ? <p>TIN: {model.shop.tin}</p> : null}
          </header>
          <div className="my-3 flex justify-center">
            <span
              className={cn(
                "rounded-full px-3 py-1 font-sans text-xs font-bold tracking-wide",
                paid ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-900"
              )}
            >
              {model.statusLabel}
            </span>
          </div>
          <dl className="space-y-0.5">
            <Row k="Invoice" v={model.invoiceNo} />
            {model.serverNo ? <Row k="Ref" v={model.serverNo} /> : null}
            <Row k="Date" v={kigaliDateTime(model.issuedAt)} />
            {model.cashier ? <Row k="Cashier" v={model.cashier} /> : null}
            {model.customer ? <Row k="Customer" v={model.customer.name} /> : null}
            {model.customer?.phone ? <Row k="Phone" v={model.customer.phone} /> : null}
          </dl>
          <hr className="my-3 border-dashed border-slate-300" />
          <ul className="space-y-1.5">
            {t.lines.map((l) => (
              <li key={l.key}>
                <p className="break-words">{l.kind === "custom" && l.note ? `${l.name} - ${l.note}` : l.name}</p>
                <div className="flex justify-between text-slate-600">
                  <span>
                    {l.quantity} x {l.unitPrice.toLocaleString("en-US")}
                    {t.vatShown ? ` ${l.taxType}` : ""}
                  </span>
                  <span className="text-slate-900">{l.gross.toLocaleString("en-US")}</span>
                </div>
              </li>
            ))}
          </ul>
          <hr className="my-3 border-dashed border-slate-300" />
          <dl className="space-y-0.5">
            <Row k="Subtotal" v={money(t.subtotal)} />
            {t.discount ? <Row k="Discount" v={`-${money(t.discount)}`} /> : null}
            <div className="flex justify-between py-1 font-sans text-base font-bold">
              <dt>TOTAL</dt>
              <dd>{money(t.total)}</dd>
            </div>
            {t.vatShown
              ? t.taxes.map((x) => (
                  <div key={x.code}>
                    <Row k={`Total ${x.label}`} v={x.taxable.toLocaleString("en-US")} />
                    {x.rate > 0 ? <Row k={`Tax ${x.code} (incl.)`} v={centsToText(x.taxCents)} /> : null}
                  </div>
                ))
              : null}
            {t.vatShown ? <Row k="Total tax" v={centsToText(t.taxCents)} /> : null}
          </dl>
          <hr className="my-3 border-dashed border-slate-300" />
          <dl className="space-y-0.5">
            <Row k="Payment" v={model.methodLabel} />
            {model.reference ? <Row k="Ref" v={model.reference} /> : null}
            {model.method === "cash" && model.cashTendered > t.total ? (
              <>
                <Row k="Cash given" v={money(model.cashTendered)} />
                <Row k="Change" v={money(model.changeDue)} />
              </>
            ) : null}
            <Row k="Paid" v={money(model.paid)} />
            {model.remaining > 0 ? <Row k="Balance due" v={money(model.remaining)} strong /> : null}
            {model.dueDate ? <Row k="Due" v={model.dueDate} /> : null}
          </dl>
          {qrSvg && model.qr ? (
            <figure className="mt-4 flex flex-col items-center gap-1">
              <span className="h-32 w-32" role="img" aria-label={model.qr.caption} dangerouslySetInnerHTML={{ __html: qrSvg }} />
              <figcaption className="text-center text-xs">{model.qr.caption}</figcaption>
            </figure>
          ) : null}
          <p className="mt-4 text-center">{model.footer}</p>
          <p className="text-center text-xs text-slate-400">Powered by Sella</p>
        </article>

        {ebm ? (
          <p className="mx-auto mt-3 max-w-md rounded-xl bg-[#1A6FFF]/10 px-3 py-2 text-center text-xs font-medium text-[#0B3FCC] dark:text-blue-200">
            {ui(
              "EBM irakora: iyi ni incamake. Resi ya RRA isinywa mbere yo gucapwa cyangwa koherezwa.",
              "EBM is active: this is a preview. The RRA receipt is signed before it is printed or sent."
            )}
          </p>
        ) : null}
        <p className="mx-auto mt-3 flex max-w-md items-center justify-center gap-1.5 text-xs text-slate-500">
          {bill.sync === "synced" ? (
            <>
              <CheckCircle2 size={13} className="text-emerald-600" /> {ui("Byabitswe kuri seriveri", "Saved to the server")}
            </>
          ) : bill.sync === "queued" ? (
            <>
              <CloudOff size={13} /> {ui("Byabitswe kuri telefone. Bizoherezwa interineti igarutse.", "Saved on this device. It syncs when you are back online.")}
            </>
          ) : bill.sync === "conflict" || bill.sync === "failed" ? (
            <span className="text-rose-600">{bill.last_error || ui("Kohereza byanze. Reba Igurisha ritegereje.", "Sync failed. Check Sync conflicts.")}</span>
          ) : null}
        </p>
      </main>

      <footer className="space-y-2 bg-white px-3 pt-3 pb-[max(env(safe-area-inset-bottom),12px)] shadow-[0_-1px_0_rgba(15,23,42,0.06)] dark:bg-slate-900">
        <div className="grid grid-cols-3 gap-2">
          <button type="button" onClick={() => void doShare()} disabled={busy !== null} className="flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-2xl border border-slate-200 text-xs font-semibold disabled:opacity-50 dark:border-white/10">
            {busy === "share" ? <Loader2 size={18} className="animate-spin" /> : <Share2 size={18} />}
            {ui("Sangiza", "Share")}
          </button>
          <button type="button" onClick={() => void doPrint()} disabled={busy !== null} className="flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-2xl border border-slate-200 text-xs font-semibold disabled:opacity-50 dark:border-white/10">
            {busy === "print" ? <Loader2 size={18} className="animate-spin" /> : <Printer size={18} />}
            {ui("Capa", "Print")}
          </button>
          <button type="button" onClick={() => setMoreOpen(true)} className="flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-2xl border border-slate-200 text-xs font-semibold dark:border-white/10">
            <MoreHorizontal size={18} />
            {ui("EBM / WhatsApp", "EBM / WhatsApp")}
          </button>
        </div>
        <button type="button" onClick={() => navigate("/pos/bill", { replace: true })} className="sella-btn-confirm w-full !min-h-[54px]">
          <Plus size={18} /> {ui("Fagitire nshya", "New bill")}
        </button>
      </footer>

      <PrinterSheet open={printerOpen} onClose={() => setPrinterOpen(false)} />
      {moreOpen ? <SaleComplete data={toReceiptData(model, bill)} onClose={() => setMoreOpen(false)} /> : null}
    </div>
  );
}

function Row({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return (
    <div className={cn("flex justify-between gap-3", strong && "font-bold")}>
      <dt className="shrink-0 text-slate-500">{k}</dt>
      <dd className="min-w-0 break-words text-right">{v}</dd>
    </div>
  );
}
