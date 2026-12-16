import { useCallback, useEffect, useState } from "react";
import { Lock, Printer, RefreshCw, Share2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { listInventory } from "@/db/api";
import {
  buildDailyReport,
  buildPluReport,
  closeDayZReport,
  listJournal,
  listZReports,
  type DailyReport,
  type FiscalStatus,
  type PluReport,
  type ZReportRow,
} from "@/lib/rraVsdc";
import { dailyReportSections, pluReportSections, shareReport } from "@/lib/ebmPrint";
import { CIS_VERSION } from "@/lib/receiptThermal";
import { ui } from "@/lib/uiLang";
import { cn } from "@/lib/utils";
import { Busy, Empty, errorText, fmt, KeyRows, Panel } from "./ebmShared";

type Kind = "x" | "z" | "plu";

const kigaliDay = (d: Date) => new Date(d.getTime() + 2 * 3600_000).toISOString().slice(0, 10);
/** Kigali midnight (UTC+2) of a yyyy-mm-dd day. */
const dayStart = (day: string) => new Date(`${day}T00:00:00+02:00`);
const dayEnd = (day: string) => new Date(`${day}T23:59:59.999+02:00`);

export function ReportsTab({ status, isOwner, reloadKey }: { status: FiscalStatus; isOwner: boolean; reloadKey: number }) {
  const [kind, setKind] = useState<Kind>("x");
  const device = { tin: status.tin ?? "", tradeName: status.tradeName ?? null, mrcNo: status.mrcNo ?? null };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-1 rounded-2xl border border-border bg-muted/50 p-1" role="group" aria-label={ui("Raporo", "Report")}>
        {([
          ["x", ui("X (uyu munsi)", "X (today)")],
          ["z", ui("Z (gufunga)", "Z (close)")],
          ["plu", "PLU"],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={kind === key}
            onClick={() => setKind(key)}
            className={cn(
              "!min-h-10 h-10 rounded-xl text-sm font-medium transition-colors",
              kind === key ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {label}
          </button>
        ))}
      </div>
      {kind === "x" && <XReport device={device} reloadKey={reloadKey} />}
      {kind === "z" && <ZReports isOwner={isOwner} reloadKey={reloadKey} />}
      {kind === "plu" && <PluReportView device={device} />}
    </div>
  );
}

function ReportActions({ title, sections }: { title: string; sections: ReturnType<typeof dailyReportSections>["sections"] }) {
  const go = (how: "print" | "share") => void shareReport(title, sections, how).catch((e) => toast.error(errorText(e)));
  return (
    <div className="flex gap-2">
      <Button type="button" variant="outline" className="h-10 flex-1 gap-2 rounded-xl" onClick={() => go("print")}>
        <Printer size={15} /> {ui("Printa", "Print")}
      </Button>
      <Button type="button" variant="outline" className="h-10 flex-1 gap-2 rounded-xl" onClick={() => go("share")}>
        <Share2 size={15} /> {ui("Sangiza", "Share")}
      </Button>
    </div>
  );
}

export function DailyReportView({ report }: { report: DailyReport }) {
  const { title, sections } = dailyReportSections(report);
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <Figure label={ui("Igurisha (NS)", "Sales (NS)")} value={fmt(report.ns.amount)} sub={`${report.ns.count} ${ui("resi", report.ns.count === 1 ? "receipt" : "receipts")}`} />
        <Figure label={ui("Gusubiza (NR)", "Refunds (NR)")} value={`−${fmt(report.nr.amount)}`} sub={`${report.nr.count} ${ui("resi", report.nr.count === 1 ? "receipt" : "receipts")}`} tone="neg" />
        <Figure label={ui("Umusoro (NS)", "Tax (NS)")} value={fmt(Object.values(report.ns.tax).reduce((a, b) => a + b, 0))} />
        <Figure label={ui("Bitarasinywa", "Not signed")} value={String(report.incomplete)} tone={report.incomplete ? "neg" : undefined} />
      </div>
      {sections.map((s, i) => (
        <Panel key={i} title={s.heading}>
          <KeyRows rows={s.rows} />
        </Panel>
      ))}
      <ReportActions title={title} sections={sections} />
    </div>
  );
}

function Figure({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "neg" }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={cn("mt-0.5 text-lg font-semibold tabular-nums", tone === "neg" ? "text-rose-700 dark:text-rose-300" : "text-foreground")}>{value}</p>
      {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
    </div>
  );
}

/** X report: everything since the last Z report, read-only (CIS spec 18, 20). */
function XReport({ device, reloadKey }: { device: { tin: string; tradeName: string | null; mrcNo: string | null }; reloadKey: number }) {
  const [report, setReport] = useState<DailyReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      setError(null);
      const [z] = await listZReports(1);
      const since = z?.period_end ?? null;
      const from = since ? new Date(new Date(since).getTime() - 30 * 86400_000) : undefined;
      const receipts = await listJournal({ from, limit: 5000 });
      setReport(buildDailyReport({ kind: "X", receipts, since, now: new Date(), device, cisVersion: CIS_VERSION }));
    } catch (e) {
      setError(errorText(e));
    }
    // device fields are plain strings from the status
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [device.tin, device.mrcNo]);
  useEffect(() => {
    void load();
  }, [load, reloadKey]);

  if (error) return <p className="text-sm text-destructive">{error}</p>;
  if (!report) return <Busy text={ui("Turimo gutegura raporo…", "Preparing the report…")} />;
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-xs text-muted-foreground">{ui("Kuva Z iheruka. Ntihindura ikintu.", "Since the last Z report. Changes nothing.")}</p>
        <Button type="button" variant="ghost" size="sm" onClick={() => void load()} className="h-9 gap-1.5 rounded-xl">
          <RefreshCw size={14} /> {ui("Vugurura", "Refresh")}
        </Button>
      </div>
      <DailyReportView report={report} />
    </div>
  );
}

/** Z report: closes the day. Numbered, stored and never changed (CIS spec 19). */
function ZReports({ isOwner, reloadKey }: { isOwner: boolean; reloadKey: number }) {
  const [rows, setRows] = useState<ZReportRow[] | null>(null);
  const [open, setOpen] = useState<DailyReport | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => listZReports().then(setRows).catch((e) => toast.error(errorText(e))), []);
  useEffect(() => {
    void load();
  }, [load, reloadKey]);

  const close = async () => {
    setBusy(true);
    try {
      const r = await closeDayZReport();
      setConfirm(false);
      setOpen(r);
      toast.success(ui(`Z #${r.zNo} yakozwe`, `Z report #${r.zNo} done`));
      await load();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  if (open) {
    return (
      <div className="space-y-3">
        <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(null)} className="h-9 rounded-xl">
          ← {ui("Raporo zose za Z", "All Z reports")}
        </Button>
        <DailyReportView report={open} />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {isOwner && (
        <Panel>
          <p className="text-sm text-muted-foreground">
            {ui(
              "Z ifunga umunsi: ifata resi zose kuva Z iheruka, ikabona nimero, ikabikwa burundu. Ntishobora guhinduka cyangwa gusibwa.",
              "A Z report closes the day: it takes every receipt since the last Z, gets a number and is stored for good. It cannot be changed or deleted.",
            )}
          </p>
          <Button type="button" onClick={() => setConfirm(true)} className="mt-3 h-11 w-full gap-2 rounded-xl">
            <Lock size={15} /> {ui("Funga umunsi (Z)", "Close the day (Z)")}
          </Button>
        </Panel>
      )}
      <Panel title={ui("Raporo za Z zabitswe", "Stored Z reports")} className="!p-0 [&>div]:px-3.5 [&>div]:pt-3">
        {rows === null ? (
          <div className="px-3.5"><Busy text={ui("Turimo kuzana…", "Loading…")} /></div>
        ) : rows.length === 0 ? (
          <Empty text={ui("Nta Z irakorwa.", "No Z report yet.")} />
        ) : (
          <ul className="divide-y divide-border">
            {rows.map((z) => (
              <li key={z.id}>
                <button type="button" onClick={() => setOpen(z.report)} className="flex w-full items-center justify-between gap-3 px-3.5 py-3 text-left hover:bg-muted/50">
                  <span>
                    <span className="block text-sm font-medium">Z #{z.z_no}</span>
                    <span className="block text-xs text-muted-foreground tabular-nums">{new Date(z.period_end).toLocaleString()}</span>
                  </span>
                  <span className="text-right text-sm tabular-nums">
                    <span className="block font-semibold">{fmt(z.report.ns.amount)}</span>
                    {z.report.nr.amount > 0 && <span className="block text-xs text-rose-700 dark:text-rose-300">−{fmt(z.report.nr.amount)}</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Dialog open={confirm} onOpenChange={(o) => !busy && setConfirm(o)}>
        <DialogContent className="max-w-sm gap-3">
          <DialogTitle className="relative z-10 text-base">{ui("Gufunga umunsi?", "Close the day?")}</DialogTitle>
          <DialogDescription className="relative z-10 text-sm">
            {ui("Z report izabikwa burundu. X ikurikira izatangira nyuma yayo.", "The Z report is stored for good. The next X report starts after it.")}
          </DialogDescription>
          <Button type="button" disabled={busy} onClick={() => void close()} className="relative z-10 h-11 rounded-xl">
            {busy ? ui("Birimo gukorwa…", "Working…") : ui("Yego, funga umunsi", "Yes, close the day")}
          </Button>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** PLU report: each item sold in a period, refunds taken off, with stock left (CIS spec 21). */
function PluReportView({ device }: { device: { tin: string; tradeName: string | null } }) {
  const today = kigaliDay(new Date());
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [report, setReport] = useState<PluReport | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async () => {
    setBusy(true);
    try {
      const [receipts, stock] = await Promise.all([listJournal({ from: dayStart(from), to: dayEnd(to), labels: ["NS", "NR"], limit: 5000 }), listInventory()]);
      setReport(
        buildPluReport({
          receipts,
          from: dayStart(from),
          to: dayEnd(to),
          now: new Date(),
          stock: stock.map((s) => ({ rra_item_code: s.rra_item_code ?? null, quantity: Number(s.quantity) || 0, rra_product_type: s.rra_product_type ?? null })),
          device,
          cisVersion: CIS_VERSION,
        }),
      );
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const printed = report ? pluReportSections(report) : null;
  return (
    <div className="space-y-3">
      <Panel>
        <div className="grid grid-cols-2 gap-2">
          <label className="text-xs font-medium">
            {ui("Kuva", "From")}
            <Input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className="mt-1 h-11 rounded-xl" />
          </label>
          <label className="text-xs font-medium">
            {ui("Kugeza", "To")}
            <Input type="date" value={to} min={from} max={today} onChange={(e) => setTo(e.target.value)} className="mt-1 h-11 rounded-xl" />
          </label>
        </div>
        <Button type="button" disabled={busy} onClick={() => void run()} className="mt-3 h-11 w-full rounded-xl">
          {busy ? ui("Birimo gukorwa…", "Working…") : ui("Kora raporo ya PLU", "Build PLU report")}
        </Button>
      </Panel>
      {report &&
        (report.rows.length === 0 ? (
          <Empty text={ui("Nta gicuruzwa cyagurishijwe muri iki gihe.", "Nothing was sold in this period.")} />
        ) : (
          <>
            <div className="overflow-x-auto rounded-2xl border border-border bg-card">
              <table className="w-full min-w-[520px] text-sm">
                <thead className="text-xs text-muted-foreground">
                  <tr className="border-b border-border">
                    <th className="px-3 py-2 text-left font-medium">{ui("Igicuruzwa", "Item")}</th>
                    <th className="px-3 py-2 text-right font-medium">{ui("Igiciro", "Price")}</th>
                    <th className="px-3 py-2 text-center font-medium">{ui("Umusoro", "Tax")}</th>
                    <th className="px-3 py-2 text-right font-medium">{ui("Byagurishijwe", "Sold")}</th>
                    <th className="px-3 py-2 text-right font-medium">{ui("Amafaranga", "Amount")}</th>
                    <th className="px-3 py-2 text-right font-medium">{ui("Bisigaye", "Left")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border tabular-nums">
                  {report.rows.map((r) => (
                    <tr key={r.itemCd}>
                      <td className="px-3 py-2">
                        <span className="block font-medium">{r.itemNm}</span>
                        <span className="block text-xs text-muted-foreground">{r.itemCd}</span>
                      </td>
                      <td className="px-3 py-2 text-right">{fmt(r.unitPrice)}</td>
                      <td className="px-3 py-2 text-center">{r.taxTyCd} {r.taxRate}%</td>
                      <td className="px-3 py-2 text-right">{fmt(r.qtySold)}</td>
                      <td className="px-3 py-2 text-right font-medium">{fmt(r.amount)}</td>
                      <td className="px-3 py-2 text-right">{r.remaining === null ? "—" : fmt(r.remaining)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {printed && <ReportActions title={printed.title} sections={printed.sections} />}
          </>
        ))}
    </div>
  );
}
