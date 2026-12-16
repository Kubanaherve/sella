import { useEffect, useState } from "react";
import { notify } from "@/lib/notify";
import { Bluetooth, Cable, Loader2, Printer, RefreshCw, Unplug } from "lucide-react";
import { toast } from "sonner";
import { PosSheet } from "@/components/pos/PosSheet";
import { buildTestPage } from "@/lib/pos/receiptModel";
import { readPosSettings, writePosSettings } from "@/lib/pos/posSettings";
import {
  listPairedClassicPrinters,
  printerCapabilities,
  printerManager,
  type PrinterState,
} from "@/services/pos/printer/printerService";
import { ui } from "@/lib/uiLang";
import { cn } from "@/lib/utils";

export function usePrinterState(): PrinterState {
  const [s, setS] = useState<PrinterState>(() => printerManager.getState());
  useEffect(() => printerManager.subscribe(setS), []);
  return s;
}

export function PrinterSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const state = usePrinterState();
  const caps = printerCapabilities();
  const [paired, setPaired] = useState<Array<{ name: string; address: string; likelyPrinter: boolean }> | null>(null);
  const [listing, setListing] = useState(false);
  const [settings, setSettings] = useState(() => readPosSettings());
  const [baud, setBaud] = useState(9600);

  const loadPaired = async () => {
    setListing(true);
    try {
      setPaired(await listPairedClassicPrinters());
    } catch (e) {
      setPaired([]);
      notify.fromError(e, ui("Bluetooth ntiboneka", "Bluetooth is not available"));
    } finally {
      setListing(false);
    }
  };

  useEffect(() => {
    if (open) {
      setSettings(readPosSettings());
      if (caps.btClassic && paired === null) void loadPaired();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const run = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
    } catch (e) {
      notify.fromError(e, ui("Printer ntiyahuye", "Could not connect the printer"));
    }
  };

  const update = (patch: Parameters<typeof writePosSettings>[0]) => setSettings(writePosSettings(patch));
  const connected = state.status === "connected" || state.status === "printing";
  const busy = state.status === "connecting";

  return (
    <PosSheet open={open} onClose={onClose} title={ui("Printa ya resi", "Receipt printer")}>
      <div
        role="status"
        className={cn(
          "flex items-center gap-3 rounded-2xl px-4 py-3",
          connected ? "bg-emerald-50 text-emerald-900 dark:bg-emerald-500/10 dark:text-emerald-200" : "bg-slate-50 text-slate-700 dark:bg-white/5 dark:text-white/80"
        )}
      >
        {busy ? <Loader2 className="animate-spin" size={20} /> : <Printer size={20} />}
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">
            {connected
              ? `${ui("Ihujwe", "Connected")}: ${state.printer.name}`
              : busy
                ? ui("Irimo guhuza…", "Connecting…")
                : ui("Nta printa ihujwe", "No printer connected")}
          </p>
          {state.status === "disconnected" && state.error ? <p className="text-xs text-rose-600">{state.error}</p> : null}
          {state.status === "disconnected" && state.last ? (
            <p className="truncate text-xs text-slate-500">
              {ui("Iheruka", "Last")}: {state.last.name}
            </p>
          ) : null}
        </div>
        {connected ? (
          <button type="button" onClick={() => void run(() => printerManager.disconnect())} className="flex min-h-10 items-center gap-1.5 rounded-full bg-white px-3 text-xs font-semibold text-slate-700 shadow-sm dark:bg-white/10 dark:text-white">
            <Unplug size={14} />
            {ui("Hagarika", "Disconnect")}
          </button>
        ) : state.status === "disconnected" && state.last ? (
          <button type="button" onClick={() => void run(async () => { if (!(await printerManager.reconnect())) toast.message(ui("Hitamo printa hasi.", "Choose the printer below.")); })} className="flex min-h-10 items-center gap-1.5 rounded-full bg-white px-3 text-xs font-semibold shadow-sm dark:bg-white/10">
            <RefreshCw size={14} />
            {ui("Ongera uhuze", "Reconnect")}
          </button>
        ) : null}
      </div>

      {!caps.any ? (
        <p className="mt-4 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
          {caps.platform === "ios"
            ? ui(
                "Kuri iPhone, Sella ntishobora kuvugana na printa ya Bluetooth mu buryo butaziguye. Koresha 'Print' kuri resi: ijya kuri AirPrint cyangwa porogaramu ya printa yawe.",
                "On iPhone, Sella cannot talk to Bluetooth receipt printers directly. Use Print on the receipt: it opens AirPrint or your printer's app."
              )
            : ui(
                "Iyi browser ntishobora guhuza printa. Koresha Chrome cyangwa Edge kuri mudasobwa/Android, cyangwa porogaramu ya Sella.",
                "This browser cannot connect a printer. Use Chrome or Edge on a computer or Android, or the Sella app."
              )}
        </p>
      ) : null}

      {caps.btClassic ? (
        <section className="mt-5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">{ui("Printa zahujwe na telefone", "Paired Bluetooth printers")}</h3>
            <button type="button" onClick={() => void loadPaired()} className="flex min-h-9 items-center gap-1 rounded-full px-2 text-xs font-semibold text-[#1A6FFF]">
              <RefreshCw size={13} className={listing ? "animate-spin" : ""} /> {ui("Vugurura", "Refresh")}
            </button>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {ui("Banza uhuze printa muri Settings › Bluetooth ya telefone (PIN akenshi ni 0000 cyangwa 1234).", "Pair the printer first in your phone's Settings › Bluetooth (PIN is usually 0000 or 1234).")}
          </p>
          <ul className="mt-2 space-y-1.5">
            {(paired ?? []).map((d) => (
              <li key={d.address}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void run(() => printerManager.connectClassic(d.address, d.name))}
                  className="flex min-h-12 w-full items-center gap-3 rounded-xl border border-slate-200 px-3 text-left dark:border-white/10"
                >
                  <Bluetooth size={18} className={d.likelyPrinter ? "text-[#1A6FFF]" : "text-slate-400"} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{d.name}</span>
                    <span className="block text-[11px] text-slate-500">{d.address}</span>
                  </span>
                  {d.likelyPrinter ? <span className="text-[11px] font-semibold text-[#1A6FFF]">{ui("Printa", "Printer")}</span> : null}
                </button>
              </li>
            ))}
            {paired && !paired.length ? <li className="py-3 text-center text-xs text-slate-500">{ui("Nta gikoresho cyahujwe.", "No paired devices.")}</li> : null}
          </ul>
        </section>
      ) : null}

      {caps.ble || caps.serial ? (
        <section className="mt-5 grid gap-2">
          {caps.ble ? (
            <button type="button" disabled={busy} onClick={() => void run(() => printerManager.connectBle())} className="flex min-h-12 items-center gap-3 rounded-xl border border-slate-200 px-3 text-left text-sm font-medium dark:border-white/10">
              <Bluetooth size={18} className="text-[#1A6FFF]" />
              <span className="flex-1">
                {ui("Shakisha printa ya Bluetooth (BLE)", "Find a Bluetooth (BLE) printer")}
                <span className="block text-[11px] font-normal text-slate-500">{ui("Printa nyinshi za 58/80 mm zifite BLE", "Most 58/80 mm printers with BLE")}</span>
              </span>
            </button>
          ) : null}
          {caps.serial ? (
            <div className="flex items-center gap-2">
              <button type="button" disabled={busy} onClick={() => void run(() => printerManager.connectSerial(baud))} className="flex min-h-12 flex-1 items-center gap-3 rounded-xl border border-slate-200 px-3 text-left text-sm font-medium dark:border-white/10">
                <Cable size={18} className="text-[#1A6FFF]" />
                <span className="flex-1">
                  {ui("USB / port ya serial", "USB / serial port")}
                  <span className="block text-[11px] font-normal text-slate-500">{ui("USB, cyangwa Bluetooth ihujwe nka COM", "USB, or Bluetooth paired as a COM port")}</span>
                </span>
              </button>
              <select aria-label={ui("Umuvuduko (baud)", "Baud rate")} value={baud} onChange={(e) => setBaud(Number(e.target.value))} className="min-h-12 rounded-xl border border-slate-200 bg-transparent px-2 text-sm dark:border-white/10">
                {[9600, 19200, 38400, 115200].map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
        </section>
      ) : null}

      <section className="mt-6 space-y-3">
        <h3 className="text-sm font-semibold">{ui("Impapuro", "Paper")}</h3>
        <div className="grid grid-cols-2 gap-2" role="group" aria-label={ui("Ubugari bw'impapuro", "Paper width")}>
          {([58, 80] as const).map((w) => (
            <button key={w} type="button" aria-pressed={settings.paperWidth === w} onClick={() => update({ paperWidth: w })} className={cn("min-h-11 rounded-xl border text-sm font-semibold", settings.paperWidth === w ? "border-[#1A6FFF] bg-[#1A6FFF]/10 text-[#0B3FCC] dark:text-white" : "border-slate-200 dark:border-white/10")}>
              {w} mm
            </button>
          ))}
        </div>
        <label className="flex items-center justify-between gap-3 text-sm">
          <span>{ui("Uburyo bwa QR", "QR printing")}</span>
          <select value={settings.printQr} onChange={(e) => update({ printQr: e.target.value as "native" | "raster" | "off" })} className="min-h-10 rounded-lg border border-slate-200 bg-transparent px-2 dark:border-white/10">
            <option value="raster">{ui("Ifoto (printa zose)", "Image (all printers)")}</option>
            <option value="native">{ui("QR ya printa", "Printer's own QR")}</option>
            <option value="off">{ui("Ntayo", "Off")}</option>
          </select>
        </label>
        <label className="flex items-center justify-between gap-3 text-sm">
          <span>{ui("Kata impapuro", "Cut paper after printing")}</span>
          <input type="checkbox" className="h-5 w-5 accent-[#1A6FFF]" checked={settings.autoCut} onChange={(e) => update({ autoCut: e.target.checked })} />
        </label>
        <label className="flex items-center justify-between gap-3 text-sm">
          <span>{ui("Printa ako kanya nyuma yo kwishyura", "Print automatically after Charge")}</span>
          <input type="checkbox" className="h-5 w-5 accent-[#1A6FFF]" checked={settings.autoPrint} onChange={(e) => update({ autoPrint: e.target.checked })} />
        </label>
      </section>

      <button
        type="button"
        disabled={!connected}
        onClick={() =>
          void run(async () => {
            await printerManager.print(buildTestPage(settings.paperWidth, settings.autoCut));
            toast.success(ui("Byoherejwe kuri printa", "Sent to the printer"));
          })
        }
        className="mt-6 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-slate-200 text-sm font-semibold disabled:opacity-40 dark:border-white/10"
      >
        <Printer size={16} /> {ui("Printa urupapuro rw'igerageza", "Print test page")}
      </button>
    </PosSheet>
  );
}
