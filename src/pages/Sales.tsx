import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { cn } from "@/lib/utils";
import { formatCurrency, formatDateRw, formatDateTime } from "@/lib/kinyarwanda";
import { getDateKeyFromIso, isDateInFilter } from "@/lib/reporting";
import { getDailyReports, listRecentSales, resetSalesMoney, setAppSetting } from "@/db/api";
import type { SalePaymentStatus } from "@/db/types";
import { useAuth } from "@/contexts/AuthContext";
import { WriteGate } from "@/components/WriteGate";
import { useCashierMode } from "@/hooks/useCashierMode";
import { Calendar, Download, TrendingUp, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { EmptyState } from "@/components/EmptyState";
import { ListPageSkeleton } from "@/components/ListPageSkeleton";
import { Button } from "@/components/ui/button";
import { notify } from "@/lib/notify";
import { ui } from "@/lib/uiLang";
import { getAppLanguage } from "@/lib/appLanguage";
import { useAppLanguage } from "@/i18n/useAppLanguage";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type FilterOption = "today" | "week" | "month" | "all";

interface DailyReport {
  date: string;
  debtsPaid: number;
  salesTotal: number;
  unpaidDebt: number;
  receivedTotal: number;
  expectedTotal: number;
}

const FILTER_VALUES: FilterOption[] = ["today", "week", "month", "all"];

function filterOptionLabel(value: FilterOption): string {
  switch (value) {
    case "today":
      return ui("Uyu munsi", "Today");
    case "week":
      return ui("Icyumweru", "This week");
    case "month":
      return ui("Ukwezi", "This month");
    default:
      return ui("Byose", "All");
  }
}

const ReportsPage = () => {
  useAppLanguage();
  const navigate = useNavigate();
  const { canWrite } = useAuth();
  const { isCashierMode } = useCashierMode();
  const [reports, setReports] = useState<DailyReport[]>([]);
  const [loading, setLoading] = useState(false);
  const [summary, setSummary] = useState({
    receivedTotal: 0,
    unpaidDebt: 0,
    expectedTotal: 0,
  });
  const [filter, setFilter] = useState<FilterOption>("all");
  const [showClearHistoryModal, setShowClearHistoryModal] = useState(false);
  const [isClearingHistory, setIsClearingHistory] = useState(false);
  const [clearPin, setClearPin] = useState("");
  const [recentSales, setRecentSales] = useState<
    Array<{
      id: string;
      item_name: string;
      quantity: number;
      sale_price: number;
      payment_status: SalePaymentStatus;
      payment_method: string | null;
      client_name: string | null;
      cashier_name?: string | null;
      created_at: string;
    }>
  >([]);

  const fetchReports = useCallback(async () => {
    setLoading(true);

    try {
      const [daily, recent] = await Promise.all([
        getDailyReports(),
        listRecentSales(30),
      ]);
      const now = new Date();

      const result = daily
        .filter((entry) => isDateInFilter(entry.date, filter, now))
        .map<DailyReport>((entry) => ({
          date: entry.date,
          debtsPaid: entry.debtsCollected,
          salesTotal: entry.cashSales,
          unpaidDebt: entry.unpaidOutstanding,
          receivedTotal: entry.receivedTotal,
          expectedTotal: entry.accrualNewBusiness,
        }));

      setReports(result);
      setRecentSales(recent);
      setSummary({
        receivedTotal: result.reduce(
          (sum, report) => sum + report.receivedTotal,
          0
        ),
        unpaidDebt: result.reduce(
          (sum, report) => sum + report.unpaidDebt,
          0
        ),
        expectedTotal: result.reduce(
          (sum, report) => sum + report.expectedTotal,
          0
        ),
      });
    } catch (error) {
      console.error("Fetch reports error:", error);
      notify.fromError(error, ui("Habaye ikosa mu gufata raporo", "Could not load the report"));
    } finally {
      setLoading(false);
    }
  }, [filter]);

  const statusBadge = (status: SalePaymentStatus) => {
    if (status === "paid") return "bg-emerald-100 text-emerald-800";
    if (status === "partial") return "bg-amber-100 text-amber-800";
    return "bg-rose-100 text-rose-800";
  };

  const statusLabel = (status: SalePaymentStatus) => {
    if (status === "paid") return ui("Byishyuwe", "Paid");
    if (status === "partial") return ui("Igice", "Partial");
    return "Ideni";
  };

  const methodLabel = (method: string | null | undefined) => {
    if (!method) return "";
    const map: Record<string, string> = {
      momo: "MoMo",
      cash: "Cash",
      airtel: "Airtel",
      bank: ui("Banki", "Bank"),
    };
    return map[method] || method;
  };

  useEffect(() => {
    fetchReports();
  }, [fetchReports]);

  useEffect(() => {
    const refreshReports = () => {
      fetchReports();
    };

    window.addEventListener("paymentMade", refreshReports);
    window.addEventListener("newDebtAdded", refreshReports);
    window.addEventListener("sella:outbox-synced", refreshReports);
    window.addEventListener("focus", refreshReports);
    document.addEventListener("visibilitychange", refreshReports);

    return () => {
      window.removeEventListener("paymentMade", refreshReports);
      window.removeEventListener("newDebtAdded", refreshReports);
      window.removeEventListener("sella:outbox-synced", refreshReports);
      window.removeEventListener("focus", refreshReports);
      document.removeEventListener("visibilitychange", refreshReports);
    };
  }, [fetchReports]);

  const formatDateLabel = (dateStr: string) => {
    const date = new Date(`${dateStr}T00:00:00`);
    if (getAppLanguage() === "en") {
      return date.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    }
    return formatDateRw(date, { weekday: true, year: true });
  };

  const downloadCSV = () => {
    const header =
      ui(
        "Itariki,Amafaranga y'Ubucuruzi,Amafaranga y'Ideni Ryishyuwe,Ideni Ritarishyurwa,Igiteranyo Cyinjiye,Igiteranyo Gitegerejwe\n",
        "Date,Sales,Ideni Paid,Unpaid Ideni,Total Received,Total Expected\n"
      );
    const rows = reports
      .map(
        (report) =>
          `${report.date},${report.salesTotal},${report.debtsPaid},${report.unpaidDebt},${report.receivedTotal},${report.expectedTotal}`
      )
      .join("\n");

    const blob = new Blob([header + rows], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `raporo-${getDateKeyFromIso(new Date().toISOString())}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    notify.success(ui("Raporo yamanitswe ✨", "Report downloaded ✨"));
  };

  const isToday = (dateStr: string) =>
    dateStr === getDateKeyFromIso(new Date().toISOString());

  const handleClearSalesReportHistory = async () => {
    if (!canWrite) {
      notify.error(ui("Subscription yarangiye — jya kuri Billing wishyure.", "Subscription expired — open Billing to renew."));
      return;
    }
    if (!/^\d{4}$/.test(clearPin)) {
      notify.error(ui("Andika PIN y'umuyobozi (imibare 4)", "Enter the 4-digit owner PIN"));
      return;
    }
    setIsClearingHistory(true);
    try {
      await resetSalesMoney(clearPin);
      await setAppSetting("total_paid", "0");

      setClearPin("");
      setShowClearHistoryModal(false);
      notify.success(ui("Amateka ya raporo yasibwe, watangiye bushya ✨", "Report history cleared — fresh start ✨"));
      fetchReports();
      window.dispatchEvent(new CustomEvent("paymentMade"));
    } catch (error) {
      console.error("Clear report history error:", error);
      notify.fromError(error, ui("Habaye ikosa mu gusiba amateka ya raporo", "Could not clear the report history"));
    } finally {
      setIsClearingHistory(false);
    }
  };

  const filterTitle = {
    today: ui("Raporo y'uyu munsi", "Today's report"),
    week: ui("Raporo y'iki cyumweru", "This week's report"),
    month: ui("Raporo y'uku kwezi", "This month's report"),
    all: ui("Raporo rusange", "Overall report"),
  }[filter];

  return (
    <div className="sella-page">
      <PageHeader
        title={ui("Raporo y'Amafaranga", "Sales report")}
        hideBack
        right={
          <div className="flex items-center gap-2">
            {!isCashierMode && (
              <Button
                onClick={() => setShowClearHistoryModal(true)}
                size="sm"
                variant="ghost"
                className="h-11 w-11 rounded-xl p-0 text-muted-foreground hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/10"
                title={ui("Siba amateka", "Clear history")}
                aria-label={ui("Siba amateka", "Clear history")}
              >
                <Trash2 size={18} />
              </Button>
            )}
            <Button
              onClick={downloadCSV}
              size="sm"
              className="h-11 min-w-11 px-3 text-sm gap-1 rounded-xl btn-navy"
            >
              <Download size={14} />
              CSV
            </Button>
          </div>
        }
      />

      <main className="sella-page-body space-y-3">
        {!canWrite && <WriteGate actionLabel={ui("Gusiba amateka y'amafaranga", "Clearing report history")} />}
        <div
          className="sella-chip-row grid grid-cols-4 gap-0.5 rounded-xl bg-muted p-0.5"
          role="group"
          aria-label={filterTitle}
        >
          {FILTER_VALUES.map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={filter === option}
              onClick={() => setFilter(option)}
              className={cn(
                "!min-h-9 h-9 truncate rounded-[10px] px-1 text-xs font-medium transition-colors",
                filter === option ? "bg-card text-foreground shadow-sm" : "text-muted-foreground"
              )}
            >
              {filterOptionLabel(option)}
            </button>
          ))}
        </div>

        <div className="sella-sales-kpis">
        <section className="glass-card-dark">
          <div className="relative z-10">
            <p className="flex items-center gap-1.5 text-xs font-medium text-white/75">
              <TrendingUp size={14} aria-hidden />
              {ui("Igiteranyo cy'igurisha", "Total sales")}
            </p>
            <p className="mt-1 text-[1.625rem] font-semibold leading-tight tabular-nums tracking-tight text-white">
              {formatCurrency(summary.expectedTotal)}
            </p>
            <p className="mt-0.5 text-[11px] text-white/60">
              {ui(`Iminsi ${reports.length} yanditswe`, `${reports.length} ${reports.length === 1 ? "day" : "days"} recorded`)}
            </p>
            <dl className="mt-3 grid grid-cols-2 divide-x divide-white/15 rounded-xl bg-white/10 py-2">
              <div className="min-w-0 px-3">
                <dt className="truncate text-[11px] text-white/70">{ui("Yinjiye", "Received")}</dt>
                <dd className="truncate text-[15px] font-semibold tabular-nums text-white">
                  {formatCurrency(summary.receivedTotal)}
                </dd>
              </div>
              <div className="min-w-0 px-3">
                <dt className="truncate text-[11px] text-white/70">{ui("Ideni risigaye", "Unpaid")}</dt>
                <dd className="truncate text-[15px] font-semibold tabular-nums text-white">
                  {formatCurrency(summary.unpaidDebt)}
                </dd>
              </div>
            </dl>
          </div>
        </section>
        </div>

        {loading ? (
          <ListPageSkeleton rows={4} />
        ) : reports.length === 0 ? (
          <EmptyState
            icon={TrendingUp}
            title={ui("Nta makuru ahari", "No data yet")}
            description={ui("Igurisha cyangwa kwishyura ideni bizagaragara hano.", "Sales and Ideni payments will appear here.")}
            actionLabel={ui("Igurisha rishya", "New sale")}
            onAction={() => navigate("/new-sale")}
          />
        ) : (
          <div className="sella-sales-board space-y-3">
            {recentSales.length > 0 && (
              <section>
                <div className="sella-section-head">
                  <h3 className="sella-overline">{ui("Igurisha rya vuba", "Recent sales")}</h3>
                </div>
                <div className="sella-group">
                {recentSales.slice(0, 12).map((sale) => (
                  <div
                    key={sale.id}
                    className="flex items-center justify-between gap-2 px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">
                        {sale.item_name} ×{sale.quantity}
                      </p>
                      <p className="sella-caption truncate">
                        {sale.client_name || ui("Umukiriya wanyuze", "Walk-in")} ·{" "}
                        {sale.cashier_name ? `${ui("Yagurishijwe na", "Sold by")} ${sale.cashier_name} · ` : ""}
                        {formatDateTime(sale.created_at)}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-sm font-semibold">
                        {formatCurrency(sale.sale_price * sale.quantity)}
                      </p>
                      <span
                        className={`inline-block mt-0.5 text-[10.5px] font-semibold px-1.5 py-0.5 rounded-full ${statusBadge(
                          sale.payment_status || "paid"
                        )}`}
                      >
                        {statusLabel(sale.payment_status || "paid")}
                        {sale.payment_method
                          ? ` · ${methodLabel(sale.payment_method)}`
                          : ""}
                      </span>
                    </div>
                  </div>
                ))}
                </div>
              </section>
            )}
            <div className="space-y-2.5">
            {reports.map((report) => (
              <div
                key={report.date}
                className={cn(
                  "sella-list-card",
                  isToday(report.date) && "!border-emerald-500/40"
                )}
              >
                <div className="flex items-center justify-between gap-2 px-3.5 pt-3">
                  <div className="flex min-w-0 items-center gap-2">
                    <Calendar size={14} className="shrink-0 text-muted-foreground" />
                    <span className="truncate text-[13px] font-semibold text-foreground">
                      {formatDateLabel(report.date)}
                    </span>
                    {isToday(report.date) && (
                      <span className="shrink-0 rounded-full bg-emerald-500/12 px-1.5 py-0.5 text-[10.5px] font-semibold text-emerald-700 dark:text-emerald-300">
                        {ui("Uyu munsi", "Today")}
                      </span>
                    )}
                  </div>
                  <span className="shrink-0 text-sm font-semibold tabular-nums text-foreground">
                    {formatCurrency(report.expectedTotal)}
                  </span>
                </div>

                <dl className="mx-3.5 mb-3 mt-2.5 grid grid-cols-2 divide-x divide-border rounded-lg bg-muted/50 py-1.5">
                  <div className="min-w-0 px-2.5">
                    <dt className="truncate text-[10.5px] text-muted-foreground">{ui("Yinjiye", "Received")}</dt>
                    <dd className="truncate text-[13px] font-semibold tabular-nums text-emerald-700 dark:text-emerald-300">
                      {formatCurrency(report.receivedTotal)}
                    </dd>
                  </div>
                  <div className="min-w-0 px-2.5">
                    <dt className="truncate text-[10.5px] text-muted-foreground">{ui("Ideni risigaye", "Unpaid")}</dt>
                    <dd
                      className={cn(
                        "truncate text-[13px] font-semibold tabular-nums",
                        report.unpaidDebt > 0 ? "text-rose-700 dark:text-rose-300" : "text-muted-foreground"
                      )}
                    >
                      {formatCurrency(report.unpaidDebt)}
                    </dd>
                  </div>
                </dl>

                {report.debtsPaid > 0 && (
                  <p className="border-t border-border px-3.5 py-2 text-[11px] text-muted-foreground">
                    {ui("Harimo ideni ryishyuwe", "Includes Ideni repaid")}: {formatCurrency(report.debtsPaid)}
                  </p>
                )}
              </div>
            ))}
            </div>
          </div>
        )}
      </main>

      <Dialog open={showClearHistoryModal} onOpenChange={setShowClearHistoryModal}>
        <DialogContent className="max-w-sm mx-4 rounded-2xl space-y-4">
          <DialogHeader>
            <DialogTitle className="text-base">{ui("Siba amateka ya raporo", "Clear report history")}</DialogTitle>
          </DialogHeader>
          <p className="text-xs text-muted-foreground">
            {ui("Ibi bizasiba amateka ya raporo y'igurisha kugirango utangire bushya.", "This clears your sales report history so you can start fresh.")}
          </p>
          <input
            type="password"
            inputMode="numeric"
            maxLength={4}
            autoComplete="off"
            placeholder={ui("PIN y'umuyobozi", "Owner PIN")}
            value={clearPin}
            onChange={(e) => setClearPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
            className="sella-input-glass w-full rounded-xl px-3 py-2 text-sm"
          />
          <div className="flex gap-2">
            <Button
              onClick={handleClearSalesReportHistory}
              disabled={isClearingHistory}
              variant="destructive"
              className="flex-1"
            >
              {isClearingHistory ? ui("Tegereza…", "Processing…") : ui("Yego, siba amateka", "Yes, clear history")}
            </Button>
            <Button
              onClick={() => setShowClearHistoryModal(false)}
              variant="outline"
              className="flex-1"
            >
              {ui("Bireke", "Cancel")}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default ReportsPage;
