import { useEffect, useState, useRef, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { labels, formatCurrency, formatDate } from "@/lib/kinyarwanda";
import { getDateKeyFromIso } from "@/lib/reporting";
import { lineTotal, sumRwf } from "@/lib/money";
import { phoneToWhatsAppDigits } from "@/lib/phone";
import { deleteDebt, listActiveDebts, listDebtsForReport, recordPayment } from "@/db/api";
import type { PaymentMethod } from "@/db/types";
import { useAuth } from "@/contexts/AuthContext";
import { WriteGate } from "@/components/WriteGate";
import { useCashierMode } from "@/hooks/useCashierMode";
import { useOwnerPin } from "@/hooks/useOwnerPin";
import { requestDebtDelete } from "@/lib/debtDeletion";
import { notify } from "@/lib/notify";
import { ui } from "@/lib/uiLang";
import { debtPaymentAckMessage } from "@/i18n/customerMessages";
import { getAppLanguage } from "@/lib/appLanguage";
import PaymentModal from "@/components/PaymentModal";
import {
  Plus,
  Phone,
  Check,
  Users,
  Trash2,
  FileText,
  List,
  X,
} from "lucide-react";
import { WhatsAppIcon, SmsIcon } from "@/components/icons/MessagingIcons";
import { PageHeader } from "@/components/PageHeader";
import { EmptyState } from "@/components/EmptyState";
import { ListPageSkeleton } from "@/components/ListPageSkeleton";
import { hapticSuccess } from "@/lib/haptics";
import {
  buildDebtWhatsAppMessage,
  debtReportPdfBlob,
  downloadDebtReportPdf,
  formatItemsParen,
  invoicePdfBlob,
  type InvoiceData,
  type InvoiceLine,
} from "@/lib/invoicePdf";
import { dateLocale } from "@/i18n";
import {
  openPdfBlob,
  runDebtReminderShare,
  shareDebtReminderNative,
  type ReminderStatus,
} from "@/lib/whatsappReminder";
import { printPdfBlob, sharePdfBlob } from "@/lib/sharePdf";
import { WhatsAppReminderOverlay } from "@/components/WhatsAppReminderOverlay";
import { BrandMark } from "@/components/BrandMark";
import { GlassDocPreviewModal } from "@/components/GlassDocPreviewModal";

interface Customer {
  id: string;
  name: string | null;
  phone: string | null;
  items: string | null;
  amount: number | null;
  due_date: string | null;
  is_paid: boolean;
  created_at: string;
  line_items: InvoiceLine[];
  total_amount?: number;
  payment_amounts?: number[] | null;
}

const PAGE_SIZE = 50;

const DebtsPage = () => {
  const navigate = useNavigate();
  const { canWrite, profile } = useAuth();
  const { isCashierMode: isCashier } = useCashierMode();
  const { askOwnerPin, ownerPinDialog } = useOwnerPin();

  const shopName =
    (profile && "business_name" in profile && profile.business_name) ||
    (profile && "display_name" in profile && profile.display_name) ||
    "Sella";
  const shopPhone =
    (profile && "phone" in profile && profile.phone) ||
    (profile && "phone_normalized" in profile && profile.phone_normalized) ||
    "";
  const shopEmail =
    profile && "email" in profile ? (profile.email as string | null) : null;
  const payPhone = shopPhone || "—";

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [allCustomers, setAllCustomers] = useState<Customer[]>([]);
  const [ledgerTotal, setLedgerTotal] = useState(0);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [paymentBusy, setPaymentBusy] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [page, setPage] = useState(1);
  const [isDownloading, setIsDownloading] = useState(false);
  const [pdfPreview, setPdfPreview] = useState<{
    list: Customer[];
    grandTotal: number;
    today: string;
  } | null>(null);
  const [clientInvoicePreview, setClientInvoicePreview] = useState(false);
  const [previewPdfUrl, setPreviewPdfUrl] = useState<string | null>(null);
  const [previewBlob, setPreviewBlob] = useState<Blob | null>(null);
  const [previewFileName, setPreviewFileName] = useState("sella.pdf");
  const [previewLoading, setPreviewLoading] = useState(false);
  const [reminderStatus, setReminderStatus] = useState<ReminderStatus>("idle");
  const [reminderError, setReminderError] = useState<string | null>(null);
  const [reminderCustomerName, setReminderCustomerName] = useState<string | null>(
    null
  );
  const preparedReminderRef = useRef<{
    message: string;
    fileName: string;
    blob: Blob;
    waDigits: string;
  } | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);

  const isMobileDevice = () =>
    /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

  const canSendSMS = () => {
    if (!isMobileDevice()) {
      notify.error(ui("SMS ntishobora koherezwa kuri desktop, gerageza kuri telefone.", "SMS cannot be sent from desktop — try on a phone."));
      return false;
    }
    return true;
  };

  const mapDebtToCustomer = (
    debt: Awaited<ReturnType<typeof listActiveDebts>>[number] & {
      payment_amounts?: number[];
    }
  ): Customer => ({
    id: debt.id,
    name: debt.client_name || "Unknown",
    phone: debt.client_phone || null,
    items: debt.items_label || "",
    amount: debt.remaining_balance ?? 0,
    due_date: debt.due_date || null,
    is_paid: false,
    created_at: debt.created_at,
    total_amount: debt.total_amount,
    line_items: (debt.line_items || []).map((i) => ({
      name: i.name,
      quantity: i.quantity,
      unitPrice: i.unit_price,
      takenAt: i.created_at,
    })),
    payment_amounts: debt.payment_amounts ?? null,
  });

  const paidForCustomer = (c: Customer): number => {
    const total = c.total_amount ?? c.amount ?? 0;
    const remaining = c.amount ?? 0;
    if (c.payment_amounts?.length) {
      return sumRwf(c.payment_amounts);
    }
    return Math.max(0, total - remaining);
  };

  const invoiceFromCustomer = (c: Customer): InvoiceData => {
    const total = c.total_amount ?? c.amount ?? 0;
    const remaining = c.amount ?? 0;
    const paid = paidForCustomer(c);
    const lines = c.line_items.length
      ? c.line_items
      : [
          {
            name: c.items || "Ideni",
            quantity: 1,
            unitPrice: c.amount || 0,
            takenAt: c.created_at,
          },
        ];
    const lineSum = sumRwf(lines.map((line) => lineTotal(line.unitPrice, line.quantity)));
    const discount = Math.max(0, lineSum - total);
    return {
      invoiceNumber: `INV-${c.id.slice(0, 8).toUpperCase()}`,
      createdAt: c.created_at,
      dueDate: c.due_date,
      shopName: String(shopName),
      shopPhone: String(shopPhone),
      shopEmail,
      shopLocation: "Kigali, Rwanda",
      customerName: c.name || "Umukiriya",
      customerPhone: c.phone,
      customerLocation: "Kigali, Rwanda",
      lines,
      total,
      remaining,
      paid,
      discount,
      payPhone: String(payPhone),
      kind: "invoice",
      status: remaining <= 0 ? "paid" : paid > 0 ? "partial" : "unpaid",
      language: getAppLanguage(),
    };
  };

  const itemsParenFor = (c: Customer) =>
    formatItemsParen(
      c.line_items.length
        ? c.line_items
        : [{ name: c.items || "Ibintu", quantity: 1, unitPrice: c.amount || 0 }]
    );

  const debtMessageFor = (c: Customer) => {
    const paid = paidForCustomer(c);
    return buildDebtWhatsAppMessage({
      itemsParen: itemsParenFor(c),
      shopName: String(shopName),
      payPhone: String(payPhone),
      customerName: c.name,
      amount: c.amount,
      paidAmount: paid > 0 ? paid : null,
      dueDate: c.due_date ? formatDate(c.due_date) : formatDate(c.created_at),
      currency: "RWF",
      language: getAppLanguage(),
    });
  };

  // ── Fetch paginated customers ──────────────────────────────────────────────
  const fetchCustomers = useCallback(async (pageNumber = 1, query = "") => {
    setLoading(true);
    try {
      const debts = await listActiveDebts();
      const mapped = debts.map(mapDebtToCustomer);
      setLedgerTotal(mapped.reduce((sum, c) => sum + (c.amount || 0), 0));
      const visible = query
        ? mapped.filter((c) => (c.name || "").toLowerCase().includes(query.toLowerCase()))
        : mapped;

      setAllCustomers(visible);
      const pageSlice = visible.slice(0, pageNumber * PAGE_SIZE);
      setCustomers(pageSlice);
      setHasMore(pageSlice.length < visible.length);
    } catch (err) {
      console.error("Fetch error:", err);
      notify.error(ui("Habaye ikosa mu gufata amakuru", "Could not load data"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCustomers(1, searchQuery);
    setPage(1);
  }, [fetchCustomers, searchQuery]);

  useEffect(() => {
    const onSync = () => {
      void fetchCustomers(1, searchQuery);
      setPage(1);
    };
    window.addEventListener("sella:outbox-synced", onSync);
    return () => window.removeEventListener("sella:outbox-synced", onSync);
  }, [fetchCustomers, searchQuery]);

  // ── Infinite scroll ────────────────────────────────────────────────────────
  const handleScroll = () => {
    if (!containerRef.current || loading || !hasMore) return;
    const { scrollTop, scrollHeight, clientHeight } = containerRef.current;
    if (scrollTop + clientHeight >= scrollHeight - 100) {
      const nextPage = page + 1;
      const pageSlice = allCustomers.slice(0, nextPage * PAGE_SIZE);
      setCustomers(pageSlice);
      setHasMore(pageSlice.length < allCustomers.length);
      setPage(nextPage);
    }
  };

  // ── Parse items stored as JSON ─────────────────────────────────────────────
  const parseItems = (raw: string | null): string => {
    if (!raw) return "Ntabwo byanditswe";
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        if (parsed.length === 0) return "Ntabwo byanditswe";
        // ["Gold ring 2", "Bracelet 1"]  ← string array
        if (typeof parsed[0] === "string") return parsed.join(", ");
        // [{name, quantity}]             ← object array
        if (typeof parsed[0] === "object") {
          return parsed
            .map((p: { name?: string; quantity?: number }) =>
              `${p.name ?? "?"} x${p.quantity ?? 1}`
            )
            .join(", ");
        }
      }
      return String(raw);
    } catch {
      return String(raw);
    }
  };

  const revokePreviewUrl = useCallback(() => {
    setPreviewPdfUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setPreviewBlob(null);
  }, []);

  const statementOptsFromList = (list: Customer[], today: string, grandTotal: number) => ({
    shopName: String(shopName),
    shopPhone: String(shopPhone || ""),
    shopEmail,
    shopLocation: "Kigali, Rwanda",
    shopPayPhone: String(payPhone || shopPhone || ""),
    reportDate: today,
    generatedAtIso: new Date().toISOString(),
    grandTotal,
    language: getAppLanguage(),
    rows: list.map((c) => {
      const original = Number(c.total_amount ?? c.amount ?? 0);
      const remaining = Number(c.amount || 0);
      const paid = paidForCustomer(c);
      return {
        name: c.name || "—",
        phone: c.phone,
        createdAt: c.created_at,
        dueDate: c.due_date,
        originalAmount: original,
        paidAmount: paid,
        paymentAmounts: c.payment_amounts,
        remainingAmount: remaining,
        status:
          remaining <= 0
            ? ("paid" as const)
            : paid > 0
              ? ("partial" as const)
              : ("unpaid" as const),
        lines: c.line_items.length
          ? c.line_items
          : [
              {
                name: parseItems(c.items),
                quantity: 1,
                unitPrice: remaining,
                takenAt: c.created_at,
              },
            ],
      };
    }),
  });

  const openPdfPreview = async () => {
    setPreviewLoading(true);
    revokePreviewUrl();
    try {
      const debts = await listDebtsForReport();
      const list = debts.map(mapDebtToCustomer);
      const grandTotal = list.reduce((sum, c) => sum + Number(c.amount || 0), 0);
      const today = new Date().toLocaleDateString(
        dateLocale(getAppLanguage()),
        { year: "numeric", month: "long", day: "numeric" }
      );
      setPdfPreview({ list, grandTotal, today });
      const fileName = `ideni-sella-${new Date().toISOString().split("T")[0]}.pdf`;
      setPreviewFileName(fileName);
      const blob = await debtReportPdfBlob(
        statementOptsFromList(list, today, grandTotal)
      );
      setPreviewBlob(blob);
      setPreviewPdfUrl(URL.createObjectURL(blob));
    } catch {
      notify.error(ui("Habaye ikosa mu gutegura preview", "Could not prepare preview"));
      setPdfPreview(null);
    } finally {
      setPreviewLoading(false);
    }
  };

  const openClientInvoicePreview = async (customer: Customer) => {
    setSelectedCustomer(customer);
    setClientInvoicePreview(true);
    setPreviewLoading(true);
    revokePreviewUrl();
    try {
      const invoice = invoiceFromCustomer(customer);
      const fileName = `invoice-sella-${invoice.invoiceNumber.replace(/[^\w-]+/g, "")}.pdf`;
      setPreviewFileName(fileName);
      const blob = await invoicePdfBlob(invoice);
      setPreviewBlob(blob);
      setPreviewPdfUrl(URL.createObjectURL(blob));
    } catch {
      notify.error(ui("Habaye ikosa mu gutegura preview", "Could not prepare preview"));
      setClientInvoicePreview(false);
    } finally {
      setPreviewLoading(false);
    }
  };

  const closeStatementPreview = () => {
    setPdfPreview(null);
    revokePreviewUrl();
  };

  const closeInvoicePreview = () => {
    setClientInvoicePreview(false);
    revokePreviewUrl();
  };

  const sendPreviewPdf = async () => {
    if (!previewBlob) return notify.error(ui("PDF ntirateguwe", "PDF is not ready"));
    setIsDownloading(true);
    try {
      const result = await sharePdfBlob({
        blob: previewBlob,
        fileName: previewFileName,
        title: "Sella PDF",
        text: `${shopName} · ${previewFileName}`,
      });
      notify.shareResult(result, {
        shared: ui("PDF yoherejwe", "PDF shared"),
        downloaded: ui("PDF yamanitswe", "PDF downloaded"),
      });
    } catch {
      notify.error(ui("Kohereza byanze", "Sharing failed"));
    } finally {
      setIsDownloading(false);
    }
  };

  const printPreviewPdf = async () => {
    if (!previewBlob) return notify.error(ui("PDF ntirateguwe", "PDF is not ready"));
    setIsDownloading(true);
    try {
      await printPdfBlob(previewBlob);
    } catch {
      notify.error(ui("Printinga byanze", "Print failed"));
    } finally {
      setIsDownloading(false);
    }
  };

  // ── Download full PDF (shared glass design system) ────────────────────────
  const downloadFullList = async (fromPreview?: {
    list: Customer[];
    grandTotal: number;
    today: string;
  }) => {
    setIsDownloading(true);
    notify.info(ui("Gutegura PDF...", "Preparing PDF..."));

    try {
      let list = fromPreview?.list;
      let grandTotal = fromPreview?.grandTotal ?? 0;
      let today = fromPreview?.today ?? "";
      if (!list) {
        const debts = await listDebtsForReport();
        list = debts.map(mapDebtToCustomer);
        grandTotal = list.reduce((sum, c) => sum + Number(c.amount || 0), 0);
        today = new Date().toLocaleDateString(
          dateLocale(getAppLanguage()),
          { year: "numeric", month: "long", day: "numeric" }
        );
      }

      await downloadDebtReportPdf(
        statementOptsFromList(list, today, grandTotal),
        `ideni-sella-${new Date().toISOString().split("T")[0]}.pdf`
      );

      notify.success(ui(`PDF y'abakiriya ${list.length} yamanitswe!`, `Customer PDF (${list.length}) downloaded`));
      closeStatementPreview();
    } catch (err) {
      console.error("PDF error:", err);
      notify.error(ui("Habaye ikosa mu gutegura PDF", "Could not prepare the PDF"));
    } finally {
      setIsDownloading(false);
    }
  };

  // ── Communication handlers ─────────────────────────────────────────────────
  const handleCall = (phone: string) => {
    window.location.href = `tel:${phone.replace(/\s/g, "")}`;
  };

  const handleSMS = (customer: Customer) => {
    if (!customer.phone) return notify.error(ui("Umukiriya nta numero afite", "Customer has no phone number"));
    if (!canSendSMS()) return;
    const message = debtMessageFor(customer);
    window.location.href = `sms:${customer.phone.replace(/\s/g, "")}?body=${encodeURIComponent(message)}`;
  };

  /**
   * One-tap WhatsApp reminder:
   * refresh debt → validate phone → build latest PDF + Kinyarwanda message → native share.
   * Shop owner only presses Send in WhatsApp.
   */
  const handleWhatsAppReminder = async (customer: Customer) => {
    setReminderCustomerName(customer.name);
    setReminderError(null);
    preparedReminderRef.current = null;
    setReminderStatus("preparing");

    try {
      // Always use the freshest outstanding debt from the database
      const debts = await listActiveDebts();
      const fresh = debts.find((d) => d.id === customer.id);
      const source = fresh ? mapDebtToCustomer(fresh) : customer;
      const remaining = source.amount ?? 0;

      if (remaining <= 0) {
        setReminderStatus("error");
        setReminderError(
          "Uyu mukiriya nta deni asigaye. Nta ubutumwa bwo kwibutsa bukenewe."
        );
        return;
      }

      const invoice = invoiceFromCustomer(source);
      const result = await runDebtReminderShare({
        invoice,
        remaining,
        onStatus: (s, detail) => {
          setReminderStatus(s);
          if (detail) setReminderError(detail);
        },
      });

      if (result.prepared) {
        preparedReminderRef.current = {
          message: result.prepared.message,
          fileName: result.prepared.fileName,
          blob: result.prepared.blob,
          waDigits: result.prepared.waDigits,
        };
      }

      if (result.error && !result.prepared) {
        setReminderStatus("error");
        setReminderError(result.error);
        return;
      }

      if (
        result.share?.ok &&
        result.share.mode !== "whatsapp_text" &&
        result.share.mode !== "saved_fallback"
      ) {
        setReminderStatus("idle");
        notify.success(ui("Hitamo WhatsApp, hanyuma kanda Send", "Choose WhatsApp, then tap Send"));
        return;
      }

      if (preparedReminderRef.current) {
        setReminderStatus("fallback");
        setReminderError(
          "PDF n'ubutumwa biri ready. Kanda « Ohereza PDF kuri WhatsApp »."
        );
      }
    } catch (e) {
      console.error(e);
      setReminderStatus("error");
      setReminderError(
        preparedReminderRef.current
          ? "Gusangira byanze. PDF iracyariho — kanda Ohereza cyangwa Fungura PDF."
          : "Ntibashoboye gutegura statement. Ongera ugerageze."
      );
    }
  };

  const retrySharePreparedReminder = async () => {
    const prepared = preparedReminderRef.current;
    if (!prepared) {
      setReminderStatus("error");
      setReminderError("Nta PDF yabitswe. Ongera utangire.");
      return;
    }
    setReminderStatus("opening");
    setReminderError(null);
    try {
      const share = await shareDebtReminderNative(prepared);
      if (share.ok && share.mode !== "whatsapp_text" && share.mode !== "saved_fallback") {
        setReminderStatus("idle");
        notify.success(ui("Hitamo WhatsApp, hanyuma kanda Send", "Choose WhatsApp, then tap Send"));
        return;
      }
      setReminderStatus("fallback");
      setReminderError(
        "Kanda « Ohereza PDF kuri WhatsApp » cyangwa fungura PDF."
      );
    } catch (e) {
      console.error(e);
      setReminderStatus("fallback");
      setReminderError("Gusangira byanze. Gerageza Share cyangwa Fungura PDF.");
    }
  };

  const openPreparedReminderPdf = () => {
    const prepared = preparedReminderRef.current;
    if (!prepared) {
      notify.error(ui("Nta PDF yabitswe", "No PDF was saved"));
      return;
    }
    openPdfBlob(prepared.blob, prepared.fileName);
  };

  const openPayment = (customer: Customer) => {
    if (!customer.phone) {
      notify.warning(ui("Ntushobora kohereza ubutumwa kuri uyu mukiriya mbere yo kwishyura.", "Add a phone number before messaging this customer."));
    }
    // Close stacked overlays first so Kwishyura isn't trapped under the debt card
    closeInvoicePreview();
    setSelectedCustomer(customer);
    setPaymentModalOpen(true);
  };

  // ── Payment handler ────────────────────────────────────────────────────────
  const handlePayment = async (
    paymentAmount: number,
    thankYouMessage: string,
    paymentMethod: PaymentMethod,
    referenceNumber: string | null = null,
    idempotencyKey?: string
  ) => {
    if (!selectedCustomer || paymentBusy) return;
    if (!canWrite) {
      notify.error(ui("Subscription yarangiye — jya kuri Billing wishyure.", "Subscription expired — open Billing to renew."), { persistent: true });
      return;
    }

    setPaymentBusy(true);
    const customer = selectedCustomer;
    try {
      const todayKey = getDateKeyFromIso(new Date().toISOString());

      await recordPayment({
        debtId: customer.id,
        amount: paymentAmount,
        paymentMethod,
        notes: thankYouMessage,
        referenceNumber,
        idempotencyKey,
      });

      // Payment is recorded first. WhatsApp opens only if the cashier confirms.
      const remainingPreview = Math.max(0, (customer.amount || 0) - paymentAmount);
      const ack =
        thankYouMessage?.trim() ||
        debtPaymentAckMessage({
          customerName: customer.name || "",
          amountPaid: formatCurrency(paymentAmount).replace(/\s*RWF$/i, "").trim() || String(paymentAmount),
          balanceRemaining: formatCurrency(remainingPreview).replace(/\s*RWF$/i, "").trim() || String(remainingPreview),
          language: getAppLanguage(),
        });
      const cleanPhone = customer.phone ? phoneToWhatsAppDigits(customer.phone) : "";

      await hapticSuccess();
      notify.success(ui("Ubwishyu bwakiriwe", "Payment recorded"));
      if (cleanPhone) {
        notify.info(ui("Wahitamo kohereza ubutumwa?", "Send a WhatsApp confirmation?"), {
          duration: 10000,
          action: {
            label: ui("WhatsApp", "WhatsApp"),
            onClick: () => {
              window.open(
                `https://wa.me/${cleanPhone}?text=${encodeURIComponent(ack)}`,
                "_blank"
              );
            },
          },
        });
      }
      setPaymentModalOpen(false);
      setSelectedCustomer(null);
      closeInvoicePreview();
      fetchCustomers(1, searchQuery);
      setPage(1);

      window.dispatchEvent(
        new CustomEvent("paymentMade", {
          detail: {
            paymentAmount,
            affectsTodayDebt:
              getDateKeyFromIso(customer.created_at) === todayKey,
          },
        })
      );
    } catch (err) {
      console.error("Payment error:", err);
      notify.error(err instanceof Error ? err.message : ui("Habaye ikosa mu kwishyura", "Payment failed"));
      throw err;
    } finally {
      setPaymentBusy(false);
    }
  };

  // ── Delete handler ─────────────────────────────────────────────────────────
  const handleDelete = async (customer: Customer) => {
    try {
      if (isCashier || !canWrite) {
        await requestDebtDelete({
          isCashier,
          canWrite,
          pin: null,
          debtId: customer.id,
          remove: deleteDebt,
        });
        return;
      }
      if (!confirm(`${labels.confirmDelete} ${customer.name}?`)) return;
      const pin = await askOwnerPin("PIN y'umuyobozi kugira ngo usibe iri deni");
      if (!pin) return;
      await requestDebtDelete({
        isCashier: false,
        canWrite: true,
        pin,
        debtId: customer.id,
        remove: deleteDebt,
      });

      notify.success(ui("Byasibwe neza kandi inventory yongerewe", "Deleted and stock restored"));
      setSelectedCustomer(null);
      fetchCustomers(1, searchQuery);
      setPage(1);
      window.dispatchEvent(new CustomEvent("inventoryUpdated"));
    } catch (err) {
      console.error("Delete error:", err);
      notify.error(err instanceof Error ? err.message : ui("Habaye ikosa", "Something went wrong"));
    }
  };

  // Full ledger total — not just the currently paginated slice
  const totalUnpaid = ledgerTotal;

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <div className="sella-page">
      <PageHeader
        title={labels.debtList}
        hideBack
        right={
          <div className="flex items-center gap-2">
            <Button
              onClick={() => void openPdfPreview()}
              disabled={isDownloading}
              size="sm"
              variant="outline"
              className="h-8 px-3 text-xs gap-1 border-primary/40 text-primary hover:bg-primary/5"
            >
              <FileText size={14} />
              PDF
            </Button>
            <Button
              onClick={() => navigate("/new-sale")}
              size="sm"
              className="btn-navy h-8 px-2.5 text-xs max-w-[9.5rem]"
            >
              <Plus size={14} className="mr-1 shrink-0" />
              <span className="truncate">Ongera</span>
            </Button>
          </div>
        }
      />

      <main
        className="sella-page-body space-y-4 overflow-auto"
        ref={containerRef}
        onScroll={handleScroll}
      >
        {!canWrite && <WriteGate actionLabel="Kwishyura cyangwa gusiba ideni" />}
        <div className="sella-debts-toolbar flex flex-col gap-4">
        <Input
          value={searchQuery}
          onChange={e => setSearchQuery(e.target.value)}
          placeholder={labels.search + "..."}
          className="pl-3 bg-white/70 dark:bg-white/5 border-border dark:border-white/10 input-glow h-full"
        />

        <div className="glass-card-dark relative rounded-2xl p-4 flex items-center justify-between">
          <div className="relative z-10">
            <p className="text-xs text-white/75">{labels.totalDebt}</p>
            <p className="text-xl font-bold tabular-nums text-white">
              {formatCurrency(totalUnpaid)}
            </p>
          </div>
          <div className="relative z-10 flex items-center gap-3">
            <button
              type="button"
              onClick={() => void openPdfPreview()}
              disabled={isDownloading}
              className="flex items-center gap-1 text-xs text-white/90 hover:text-white transition-colors bg-white/15 rounded-full px-2.5 py-1.5 border border-white/20 backdrop-blur-md"
              title="Reba PDF mbere"
            >
              <FileText size={14} />
              <span className="text-[11px]">PDF</span>
            </button>
            <div className="flex items-center gap-1 text-white/85">
              <Users size={16} />
              <span className="text-sm">{customers.length}</span>
            </div>
          </div>
        </div>
        </div>

        {loading && customers.length === 0 ? (
          <ListPageSkeleton rows={5} />
        ) : customers.length === 0 ? (
          <EmptyState
            icon={List}
            title={labels.noDebts}
            description="Kora igurisha rishya (credit) kugira ngo utangire gukurikirana ideni."
            actionLabel={labels.newSale}
            onAction={() => navigate("/new-sale")}
          />
        ) : (
          <div className="sella-card-grid space-y-2">
            {customers.map((customer) => (
              <button
                type="button"
                key={customer.id}
                className="sella-list-card w-full text-left p-4 active:scale-[0.99] transition-transform"
                onClick={() => setSelectedCustomer(customer)}
              >
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-primary/10 text-primary font-bold flex items-center justify-center shrink-0">
                    {(customer.name || "?").charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-bold text-sm truncate">{customer.name}</p>
                    {customer.items && (
                      <p className="text-xs text-muted-foreground truncate mt-0.5">
                        {parseItems(customer.items)}
                      </p>
                    )}
                  </div>
                  <div className="text-right shrink-0">
                    <p
                      className={`font-extrabold tabular-nums text-sm ${
                        paidForCustomer(customer) > 0
                          ? "text-amber-600 dark:text-amber-400"
                          : "text-rose-600 dark:text-rose-400"
                      }`}
                    >
                      {formatCurrency(customer.amount)}
                    </p>
                    <span
                      className={`text-[9px] font-bold uppercase px-2 py-0.5 rounded-full border ${
                        paidForCustomer(customer) > 0
                          ? "text-amber-800 dark:text-amber-300 bg-amber-100 dark:bg-amber-500/20 border-amber-200/60 dark:border-amber-500/30"
                          : "text-rose-800 dark:text-rose-300 bg-rose-100 dark:bg-rose-500/20 border-rose-200/60 dark:border-rose-500/30"
                      }`}
                    >
                      {paidForCustomer(customer) > 0 ? "Partial" : "Unpaid"}
                    </span>
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </main>

      {/* Centered square client card — hidden while payment dialog is open */}
      {selectedCustomer && !paymentModalOpen && (
        <div className="sella-detail-overlay fixed inset-0 z-[100] sella-overlay flex items-center justify-center p-4">
          <div
            className="sella-detail-card sella-popup-glass rounded-[28px] w-full max-w-[380px] aspect-auto max-h-[min(92vh,640px)] animate-scale-in flex flex-col relative z-10"
            role="dialog"
            aria-modal="true"
          >
            <div className="sella-popup-header-glass px-5 pt-5 pb-4 relative shrink-0">
              <button
                type="button"
                onClick={() => {
                  setSelectedCustomer(null);
                  closeInvoicePreview();
                }}
                className="absolute right-3 top-3 z-10 w-9 h-9 rounded-full bg-white/20 border border-white/30 flex items-center justify-center text-white backdrop-blur-md"
                aria-label="Funga"
              >
                <X size={18} strokeWidth={2.5} />
              </button>
              <div className="relative z-10 flex items-center gap-2 mb-2">
                <BrandMark variant="icon" size="xs" framed={false} />
                <p className="text-xs text-white/80 font-medium">Umukiriya · Ideni</p>
              </div>
              <h2 className="relative z-10 text-xl font-bold truncate pr-10">
                {selectedCustomer.name}
              </h2>
              {(() => {
                const paid = paidForCustomer(selectedCustomer);
                const unpaid = paid <= 0;
                return (
                  <>
                    <p className="relative z-10 text-3xl font-extrabold tabular-nums mt-2 text-amber-100">
                      {formatCurrency(selectedCustomer.amount)}
                    </p>
                    <span
                      className={`relative z-10 inline-flex mt-2 text-[10px] font-bold uppercase tracking-wide border px-2.5 py-1 rounded-full backdrop-blur-md ${
                        unpaid
                          ? "bg-rose-500/90 border-rose-200 text-white"
                          : "bg-amber-400/90 border-amber-200 text-amber-950"
                      }`}
                    >
                      {unpaid ? "Ntiyishyuwe" : "Yishuye igice"}
                    </span>
                    {paid > 0 ? (
                      <p className="relative z-10 text-[11px] text-white/85 mt-1.5">
                        Byishyuwe: {formatCurrency(paid)} · Sigaye:{" "}
                        {formatCurrency(selectedCustomer.amount)}
                      </p>
                    ) : null}
                    <p className="relative z-10 text-[10px] text-white/70 mt-2">
                      Yafashe: {formatDate(selectedCustomer.created_at)}
                    </p>
                  </>
                );
              })()}
            </div>

            <div className="relative z-10 px-4 py-3 space-y-3 overflow-y-auto flex-1">
              <div className="rounded-2xl bg-white/50 border border-white/70 p-3 space-y-1 text-[13px] backdrop-blur-sm">
                <p>
                  <span className="text-amber-800/70 font-medium">Ibyafashe: </span>
                  <span className="font-semibold text-slate-900">
                    {itemsParenFor(selectedCustomer)}
                  </span>
                </p>
                {selectedCustomer.due_date && (
                  <p>
                    <span className="text-amber-800/70">Umunsi wo kwishyura: </span>
                    {formatDate(selectedCustomer.due_date)}
                  </p>
                )}
                {paidForCustomer(selectedCustomer) > 0 && (
                  <p>
                    <span className="text-amber-800/70">Byishyuwe: </span>
                    <span className="font-semibold text-amber-900">
                      {formatCurrency(paidForCustomer(selectedCustomer))}
                    </span>
                  </p>
                )}
                {selectedCustomer.phone && (
                  <p>
                    <span className="text-amber-800/70">Telefone: </span>
                    {selectedCustomer.phone}
                  </p>
                )}
                <p className="text-[11px] text-slate-500 pt-1">
                  Ishura kuri shop: <span className="font-bold text-slate-800">{payPhone}</span>
                </p>
              </div>

              {/* One-tap WhatsApp reminder — primary action */}
              <button
                type="button"
                disabled={
                  reminderStatus === "preparing" || reminderStatus === "opening"
                }
                onClick={() => void handleWhatsAppReminder(selectedCustomer)}
                className="w-full min-h-[58px] rounded-2xl bg-[#25D366] text-white text-[16px] font-extrabold flex items-center justify-center gap-2.5 shadow-md active:scale-[0.98] disabled:opacity-70"
              >
                <WhatsAppIcon size={22} className="text-white shrink-0" />
                Ohereza PDF kuri WhatsApp
              </button>

              {/* Secondary quick actions */}
              <div className="grid grid-cols-3 gap-2">
                {selectedCustomer.phone && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleSMS(selectedCustomer)}
                      className="flex flex-col items-center gap-1.5 active:scale-95"
                    >
                      <span className="w-12 h-12 rounded-[14px] bg-[#0284C7] text-white flex items-center justify-center shadow-sm">
                        <SmsIcon size={20} className="text-white" />
                      </span>
                      <span className="text-[10px] font-bold text-slate-700 text-center leading-tight">
                        SMS (Ubutumwa)
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCall(selectedCustomer.phone!)}
                      className="flex flex-col items-center gap-1.5 active:scale-95"
                    >
                      <span className="w-12 h-12 rounded-[14px] bg-[#1A6FFF] text-white flex items-center justify-center shadow-sm">
                        <Phone size={20} />
                      </span>
                      <span className="text-[10px] font-bold text-slate-700 text-center leading-tight">
                        Hamagara
                      </span>
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => openPayment(selectedCustomer)}
                  className="flex flex-col items-center gap-1.5 active:scale-95"
                >
                  <span className="w-12 h-12 rounded-[14px] bg-[#16A34A] text-white flex items-center justify-center shadow-sm">
                    <Check size={20} />
                  </span>
                  <span className="text-[10px] font-bold text-slate-700 text-center leading-tight">
                    Kwishyura
                  </span>
                </button>
              </div>

              {/* Mini invoice preview */}
              <button
                type="button"
                onClick={() => void openClientInvoicePreview(selectedCustomer)}
                className="w-full text-left rounded-2xl border border-slate-200 overflow-hidden shadow-sm active:scale-[0.99]"
              >
                {(() => {
                  const paid = paidForCustomer(selectedCustomer);
                  const unpaid = paid <= 0;
                  return (
                    <>
                      <div className="bg-[#0B4FD9] px-3 py-2.5 flex items-center justify-between text-white">
                        <div className="flex items-center gap-2">
                          <BrandMark variant="icon" size="xs" framed={false} />
                          <span className="font-bold text-sm">INVOICE</span>
                        </div>
                        <span
                          className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                            unpaid
                              ? "bg-rose-500 text-white"
                              : "bg-amber-400 text-amber-950"
                          }`}
                        >
                          {unpaid ? "Unpaid" : "Partial"}
                        </span>
                      </div>
                      <div className="bg-white px-3 py-2 space-y-1">
                        <div className="flex justify-between text-[10px] text-slate-500">
                          <span>Bill To: {selectedCustomer.name}</span>
                          <span>From: {shopName}</span>
                        </div>
                        {(selectedCustomer.line_items.length
                          ? selectedCustomer.line_items
                          : [
                              {
                                name: selectedCustomer.items || "—",
                                quantity: 1,
                                unitPrice: selectedCustomer.amount || 0,
                              },
                            ]
                        )
                          .slice(0, 3)
                          .map((l, i) => (
                            <div
                              key={i}
                              className="flex justify-between text-[11px] text-slate-800"
                            >
                              <span className="truncate mr-2">
                                {l.name} × {l.quantity}
                              </span>
                              <span className="font-semibold shrink-0">
                                {formatCurrency(l.unitPrice * l.quantity)}
                              </span>
                            </div>
                          ))}
                        {paid > 0 ? (
                          <div className="flex justify-between text-[11px] text-amber-800">
                            <span>Byishyuwe</span>
                            <span className="font-semibold">{formatCurrency(paid)}</span>
                          </div>
                        ) : null}
                        <div className="flex justify-between items-center pt-1 border-t border-slate-100">
                          <span className="text-[9px] text-slate-400">
                            {selectedCustomer.due_date
                              ? `Due ${formatDate(selectedCustomer.due_date)}`
                              : "Generated by Sella"}
                          </span>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                              unpaid
                                ? "bg-rose-600 text-white"
                                : "bg-amber-500 text-white"
                            }`}
                          >
                            {formatCurrency(selectedCustomer.amount)}
                          </span>
                        </div>
                      </div>
                    </>
                  );
                })()}
              </button>

              <button
                type="button"
                onClick={() => openPayment(selectedCustomer)}
                className="sella-btn-confirm"
              >
                <Check size={18} /> Emeza Kwishyura
              </button>
              {!isCashier && (
                <button
                  type="button"
                  onClick={() => handleDelete(selectedCustomer)}
                  className="w-full min-h-[48px] rounded-2xl border border-rose-200 bg-rose-50 text-rose-700 text-sm font-bold flex items-center justify-center gap-2"
                >
                  <Trash2 size={16} /> Siba ideni
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Invoice preview — glass sheet fitted to device */}
      <GlassDocPreviewModal
        open={!!selectedCustomer && clientInvoicePreview}
        onClose={closeInvoicePreview}
        title="Preview ya Invoice"
        subtitle="Uko PDF izagaragara ku telephone yawe"
        pdfUrl={previewPdfUrl}
        loading={previewLoading}
        busy={
          isDownloading ||
          reminderStatus === "preparing" ||
          reminderStatus === "opening"
        }
        sendLabel="WhatsApp"
        printLabel="Print"
        onSend={() => {
          if (!selectedCustomer) return;
          closeInvoicePreview();
          void handleWhatsAppReminder(selectedCustomer);
        }}
        onPrint={() => void printPreviewPdf()}
      />

      {/* Debtors statement preview — glass sheet fitted to device */}
      <GlassDocPreviewModal
        open={!!pdfPreview}
        onClose={closeStatementPreview}
        title="Preview ya PDF"
        subtitle={
          pdfPreview
            ? `Inyandiko y'abadenyi · ${pdfPreview.list.length} · ${pdfPreview.today}`
            : "Inyandiko y'abadenyi"
        }
        pdfUrl={previewPdfUrl}
        loading={previewLoading}
        busy={isDownloading}
        sendLabel="Send"
        printLabel="Print"
        onSend={() => void sendPreviewPdf()}
        onPrint={() => void printPreviewPdf()}
      />

      {/* ── Payment modal ── */}
      {selectedCustomer && paymentModalOpen && (
        <PaymentModal
          isOpen={paymentModalOpen}
          onClose={() => setPaymentModalOpen(false)}
          onConfirm={handlePayment}
          customerName={selectedCustomer.name!}
          totalAmount={selectedCustomer.amount!}
        />
      )}

      {ownerPinDialog}

      <WhatsAppReminderOverlay
        status={reminderStatus}
        errorMessage={reminderError}
        customerName={reminderCustomerName}
        onShareAgain={() => void retrySharePreparedReminder()}
        onOpenPdf={openPreparedReminderPdf}
        onClose={() => {
          setReminderStatus("idle");
          setReminderError(null);
        }}
      />
    </div>
  );
};

export default DebtsPage;
