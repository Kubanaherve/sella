import { useEffect, useState } from "react";
import { Download, Eye } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { getAuditOverview, listJournal, listZReports, type FiscalStatus } from "@/lib/rraVsdc";
import { CIS_VERSION } from "@/lib/receiptThermal";
import { savePdfBlob } from "@/lib/sharePdf";
import { ui } from "@/lib/uiLang";
import { Busy, errorText, KeyRows, Panel } from "./ebmShared";

type Overview = Awaited<ReturnType<typeof getAuditOverview>>;

const COUNTER_NAME: Record<string, string> = {
  INVOICE: "Invoice numbers",
  NS: "Normal sales", NR: "Normal refunds", CS: "Copies of sales", CR: "Copies of refunds",
  TS: "Training sales", TR: "Training refunds", PS: "Proforma", PURCHASE: "Purchases", Z_REPORT: "Z reports",
};

/**
 * Auditor view (CIS spec 7.26): device settings, counters and an export of the
 * whole journal. Nothing here can change, cancel or delete a record.
 */
export function AuditorTab({ status }: { status: FiscalStatus }) {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  useEffect(() => {
    getAuditOverview().then(setData, (e) => setError(errorText(e)));
  }, []);

  const exportCsv = async () => {
    setExporting(true);
    try {
      const [rows, z] = await Promise.all([listJournal({ limit: 20000 }), listZReports(1000)]);
      const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
      const head = ["label", "invoice", "original_invoice", "status", "rcpt_no", "tot_rcpt_no", "sdc_id", "mrc_no", "vsdc_date", "total", "customer_tin", "internal_data", "signature", "created_at"];
      const lines = rows
        .slice()
        .reverse()
        .map((r) => [r.receipt_label, r.invc_no, r.org_invc_no, r.status, r.rcpt_no, r.tot_rcpt_no, r.sdc_id, r.mrc_no, r.vsdc_rcpt_pbct_date, r.request?.totAmt, r.customer_tin, r.intrl_data, r.rcpt_sign, r.created_at].map(esc).join(","));
      const zLines = z.map((r) => [r.z_no, r.period_start, r.period_end, r.report.ns.count, r.report.ns.amount, r.report.nr.count, r.report.nr.amount].map(esc).join(","));
      const csv = [
        `# ${CIS_VERSION} · TIN ${status.tin ?? ""} · MRC ${status.mrcNo ?? ""} · exported ${new Date().toISOString()}`,
        head.join(","),
        ...lines,
        "",
        "z_no,period_start,period_end,ns_count,ns_amount,nr_count,nr_amount",
        ...zLines,
      ].join("\n");
      savePdfBlob(new Blob([csv], { type: "text/csv" }), `sella-ebm-journal-${status.tin ?? "shop"}.csv`);
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setExporting(false);
    }
  };

  if (error) return <p className="text-sm text-destructive">{error}</p>;
  if (!data) return <Busy text={ui("Turimo kuzana…", "Loading…")} />;
  const d = data.device ?? {};
  return (
    <div className="space-y-3">
      <div role="note" className="flex items-start gap-2.5 rounded-2xl border border-sky-500/30 bg-sky-500/10 px-3.5 py-2.5 text-xs text-sky-900 dark:text-sky-200">
        <Eye size={15} className="mt-0.5 shrink-0" aria-hidden />
        {ui(
          "Iyi paji ni iyo kureba gusa ku bagenzuzi ba RRA: nta resi, raporo cyangwa igenamiterere bishobora guhindurwa, guhagarikwa cyangwa gusibwa.",
          "Read-only view for RRA auditors: no receipt, report or setting can be changed, cancelled or deleted here.",
        )}
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        <Panel title={ui("Igikoresho cya EBM", "EBM device")}>
          <KeyRows
            rows={[
              ["CIS", CIS_VERSION],
              [ui("Izina", "Trade name"), d.trade_name ?? "—"],
              ["TIN", d.tin ?? "—"],
              [ui("Ishami", "Branch"), d.bhf_id ?? "—"],
              [ui("Nimero y'igikoresho", "Device serial"), d.dvc_srl_no ?? "—"],
              ["SDC ID", d.sdc_id ?? "—"],
              ["MRC", d.mrc_no ?? "—"],
              [ui("Aho iherereye", "Address"), d.address ?? "—"],
              [ui("Uko ihagaze", "Status"), `${d.status ?? "—"} · ${d.environment ?? "—"}`],
              [ui("Yatangijwe", "Initialised"), d.initialized_at ? new Date(d.initialized_at).toLocaleString() : "—"],
              [ui("Kode zavuguruwe", "Codes synced"), d.codes_synced_at ? new Date(d.codes_synced_at).toLocaleString() : "—"],
            ]}
          />
        </Panel>
        <Panel title={ui("Imibare ikurikirana", "Counters")}>
          <KeyRows
            rows={[
              ...data.counters
                .slice()
                .sort((a, b) => a.counter.localeCompare(b.counter))
                .map((c) => [COUNTER_NAME[c.counter] ?? c.counter, String(c.last_value)] as [string, string]),
              [ui("Raporo za Z", "Z reports stored"), String(data.zReports)],
              [ui("Ibyaguzwe byafashweho icyemezo", "Purchases decided"), String(data.purchases)],
              [ui("Ibitumijwe byafashweho icyemezo", "Imports decided"), String(data.imports)],
            ]}
          />
        </Panel>
      </div>
      <Panel title={ui("Kohereza igitabo cyose", "Export the whole journal")}>
        <p className="text-sm text-muted-foreground">
          {ui("Resi zose (NS, NR, CS, CR, TS, TR, PS) n'amaraporo ya Z, muri CSV.", "Every receipt (NS, NR, CS, CR, TS, TR, PS) and every Z report, as CSV.")}
        </p>
        <Button type="button" variant="outline" disabled={exporting} onClick={() => void exportCsv()} className="mt-3 h-11 w-full gap-2 rounded-xl">
          <Download size={15} /> {exporting ? ui("Birimo gutegurwa…", "Preparing…") : ui("Kuramo CSV", "Download CSV")}
        </Button>
      </Panel>
    </div>
  );
}
