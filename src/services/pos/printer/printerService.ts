/**
 * Thermal receipt printer connections, one interface for every platform.
 *
 *  - "bt-classic": Android app, paired SPP printers, through the native
 *    SellaBluetoothPrinter plugin (the WebView has no Web Bluetooth).
 *  - "ble":  Web Bluetooth (Chrome / Edge on Android, Windows, macOS,
 *    ChromeOS) for printers with a BLE serial service.
 *  - "serial": Web Serial (desktop Chrome / Edge and the Electron app) for USB
 *    printers and Bluetooth printers paired as a COM / tty port.
 *
 * iOS: none of these exist in Safari or the iOS WebView (classic Bluetooth
 * needs Apple MFi). iPhones print through AirPrint / printer apps via the
 * share sheet (the existing PDF print path). This is reported honestly as
 * "not available on this device", never as a connected printer.
 *
 * A printer is reported "connected" only after the link actually opened.
 */
import { Capacitor, registerPlugin } from "@capacitor/core";

export type PrinterKind = "bt-classic" | "ble" | "serial";

export type PrinterInfo = { kind: PrinterKind; id: string; name: string };

export type PrinterState =
  | { status: "disconnected"; last: PrinterInfo | null; error?: string | null }
  | { status: "connecting"; target: PrinterInfo | null }
  | { status: "connected"; printer: PrinterInfo }
  | { status: "printing"; printer: PrinterInfo };

interface Transport {
  info: PrinterInfo;
  write(bytes: Uint8Array): Promise<void>;
  close(): Promise<void>;
}

// ── capability detection ─────────────────────────────────────────────────

type NativePrinterPlugin = {
  status(): Promise<{ supported: boolean; enabled: boolean; permission: boolean; connected: boolean; address?: string }>;
  listPaired(): Promise<{ devices: Array<{ name: string; address: string; majorClass: number }> }>;
  connect(o: { address: string }): Promise<{ connected: boolean; address: string; name?: string }>;
  write(o: { data: string }): Promise<{ written: number }>;
  disconnect(): Promise<void>;
};

const NativePrinter = registerPlugin<NativePrinterPlugin>("SellaBluetoothPrinter");

type BleCharacteristic = {
  properties: { write: boolean; writeWithoutResponse: boolean };
  writeValueWithoutResponse?: (d: BufferSource) => Promise<void>;
  writeValueWithResponse?: (d: BufferSource) => Promise<void>;
  writeValue: (d: BufferSource) => Promise<void>;
};
type BleService = { getCharacteristics(): Promise<BleCharacteristic[]> };
type BleServer = { connected: boolean; getPrimaryService(uuid: string): Promise<BleService>; disconnect(): void };
type BleDevice = {
  id: string;
  name?: string;
  gatt?: { connect(): Promise<BleServer> };
  addEventListener(t: "gattserverdisconnected", fn: () => void): void;
};
type WebBluetooth = {
  requestDevice(o: { acceptAllDevices?: boolean; filters?: unknown[]; optionalServices: string[] }): Promise<BleDevice>;
  getDevices?: () => Promise<BleDevice[]>;
};
type SerialPortLike = {
  open(o: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  writable: WritableStream<Uint8Array> | null;
  getInfo?: () => { usbVendorId?: number; usbProductId?: number };
};
type WebSerial = { requestPort(o?: unknown): Promise<SerialPortLike>; getPorts(): Promise<SerialPortLike[]> };

function webBluetooth(): WebBluetooth | null {
  return (typeof navigator !== "undefined" && (navigator as unknown as { bluetooth?: WebBluetooth }).bluetooth) || null;
}
function webSerial(): WebSerial | null {
  return (typeof navigator !== "undefined" && (navigator as unknown as { serial?: WebSerial }).serial) || null;
}

export type PrinterCapabilities = { btClassic: boolean; ble: boolean; serial: boolean; any: boolean; platform: string };

export function printerCapabilities(): PrinterCapabilities {
  const platform = Capacitor.getPlatform();
  const btClassic = platform === "android" && Capacitor.isPluginAvailable("SellaBluetoothPrinter");
  const native = Capacitor.isNativePlatform();
  const ble = !native && Boolean(webBluetooth());
  const serial = !native && Boolean(webSerial());
  return { btClassic, ble, serial, any: btClassic || ble || serial, platform };
}

// ── BLE ──────────────────────────────────────────────────────────────────

/** Serial-over-BLE services used by common ESC/POS printers. */
export const BLE_PRINTER_SERVICES = [
  "000018f0-0000-1000-8000-00805f9b34fb",
  "0000ff00-0000-1000-8000-00805f9b34fb",
  "0000ffe0-0000-1000-8000-00805f9b34fb",
  "0000fee7-0000-1000-8000-00805f9b34fb",
  "49535343-fe7d-4ae5-8fa9-9fafd205e455",
  "e7810a71-73ae-499d-8c15-faa9aef0c3f2",
];

async function openBle(device: BleDevice, onDrop: () => void): Promise<Transport> {
  if (!device.gatt) throw new Error("This Bluetooth device has no GATT service");
  const server = await device.gatt.connect();
  let target: BleCharacteristic | null = null;
  for (const uuid of BLE_PRINTER_SERVICES) {
    try {
      const svc = await server.getPrimaryService(uuid);
      const chars = await svc.getCharacteristics();
      target = chars.find((c) => c.properties.writeWithoutResponse) ?? chars.find((c) => c.properties.write) ?? null;
      if (target) break;
    } catch {
      /* not this service */
    }
  }
  if (!target) {
    server.disconnect();
    throw new Error("No printer service found on this Bluetooth device. Is it a BLE receipt printer?");
  }
  device.addEventListener("gattserverdisconnected", onDrop);
  const ch = target;
  const noResp = ch.properties.writeWithoutResponse && ch.writeValueWithoutResponse;
  return {
    info: { kind: "ble", id: device.id, name: device.name || "Bluetooth printer" },
    async write(bytes) {
      const size = noResp ? 128 : 180;
      for (let i = 0; i < bytes.length; i += size) {
        const part = bytes.slice(i, i + size);
        if (noResp) {
          await ch.writeValueWithoutResponse!(part);
          await new Promise((r) => setTimeout(r, 12));
        } else if (ch.writeValueWithResponse) await ch.writeValueWithResponse(part);
        else await ch.writeValue(part);
      }
    },
    async close() {
      if (server.connected) server.disconnect();
    },
  };
}

// ── Serial ───────────────────────────────────────────────────────────────

async function openSerial(port: SerialPortLike, baudRate: number): Promise<Transport> {
  await port.open({ baudRate });
  const info = port.getInfo?.() ?? {};
  const id = info.usbVendorId ? `usb:${info.usbVendorId.toString(16)}:${(info.usbProductId ?? 0).toString(16)}` : "serial";
  return {
    info: { kind: "serial", id, name: info.usbVendorId ? `USB printer ${id.slice(4)}` : "Serial / Bluetooth port" },
    async write(bytes) {
      if (!port.writable) throw new Error("Printer port is not writable");
      const w = port.writable.getWriter();
      try {
        await w.write(bytes);
      } finally {
        w.releaseLock();
      }
    },
    async close() {
      await port.close().catch(() => undefined);
    },
  };
}

// ── Classic Bluetooth (Android native) ───────────────────────────────────

function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

async function openClassic(address: string, name: string): Promise<Transport> {
  const res = await NativePrinter.connect({ address });
  if (!res.connected) throw new Error("The printer did not accept the connection");
  return {
    info: { kind: "bt-classic", id: address, name: res.name || name },
    async write(bytes) {
      await NativePrinter.write({ data: toBase64(bytes) });
    },
    async close() {
      await NativePrinter.disconnect().catch(() => undefined);
    },
  };
}

export async function listPairedClassicPrinters(): Promise<Array<{ name: string; address: string; likelyPrinter: boolean }>> {
  const { devices } = await NativePrinter.listPaired();
  // Major class 0x0600 = imaging (printers). Many cheap printers report 0x1F00 (uncategorised).
  return devices
    .map((d) => ({
      name: d.name,
      address: d.address,
      likelyPrinter: d.majorClass === 0x0600 || /print|pos|pt-?\d|mtp|xp-|rpp|goojprt|seznik|munbyn|58|80/i.test(d.name),
    }))
    .sort((a, b) => Number(b.likelyPrinter) - Number(a.likelyPrinter) || a.name.localeCompare(b.name));
}

// ── manager ──────────────────────────────────────────────────────────────

const LAST_KEY = "sella_pos_printer_v1";

function readLast(): (PrinterInfo & { baud?: number }) | null {
  try {
    const raw = localStorage.getItem(LAST_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as PrinterInfo & { baud?: number };
    return v && v.kind && v.id ? v : null;
  } catch {
    return null;
  }
}

function writeLast(v: (PrinterInfo & { baud?: number }) | null) {
  try {
    if (v) localStorage.setItem(LAST_KEY, JSON.stringify(v));
    else localStorage.removeItem(LAST_KEY);
  } catch {
    /* ignore */
  }
}

class PrinterManager {
  private transport: Transport | null = null;
  private state: PrinterState = { status: "disconnected", last: readLast() };
  private listeners = new Set<(s: PrinterState) => void>();
  private queue: Promise<void> = Promise.resolve();

  getState(): PrinterState {
    return this.state;
  }

  subscribe(fn: (s: PrinterState) => void): () => void {
    this.listeners.add(fn);
    fn(this.state);
    return () => this.listeners.delete(fn);
  }

  private set(s: PrinterState) {
    this.state = s;
    for (const l of this.listeners) l(s);
  }

  private dropped = () => {
    const info = this.transport?.info ?? null;
    this.transport = null;
    this.set({ status: "disconnected", last: info, error: "Printer disconnected" });
  };

  private async adopt(t: Transport, baud?: number) {
    await this.transport?.close().catch(() => undefined);
    this.transport = t;
    writeLast({ ...t.info, ...(baud ? { baud } : {}) });
    this.set({ status: "connected", printer: t.info });
  }

  private async attempt(target: PrinterInfo | null, open: () => Promise<Transport>, baud?: number) {
    this.set({ status: "connecting", target });
    try {
      await this.adopt(await open(), baud);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      const cancelled = /cancel|no device selected|user gesture|NotFoundError/i.test(msg);
      this.set({ status: "disconnected", last: readLast(), error: cancelled ? null : msg });
      if (!cancelled) throw e;
    }
  }

  connectClassic(address: string, name: string) {
    return this.attempt({ kind: "bt-classic", id: address, name }, () => openClassic(address, name));
  }

  /** Must be called from a tap (browser chooser). */
  connectBle() {
    const bt = webBluetooth();
    if (!bt) return Promise.reject(new Error("Bluetooth is not available in this browser"));
    return this.attempt(null, async () => {
      const device = await bt.requestDevice({ acceptAllDevices: true, optionalServices: BLE_PRINTER_SERVICES });
      return openBle(device, this.dropped);
    });
  }

  /** Must be called from a tap (port chooser). */
  connectSerial(baudRate = 9600) {
    const serial = webSerial();
    if (!serial) return Promise.reject(new Error("USB / serial printing is not available in this browser"));
    return this.attempt(null, async () => openSerial(await serial.requestPort(), baudRate), baudRate);
  }

  /** Reconnect the remembered printer without a chooser, where the platform allows it. */
  async reconnect(): Promise<boolean> {
    if (this.state.status === "connected") return true;
    const last = readLast();
    if (!last) return false;
    try {
      if (last.kind === "bt-classic" && printerCapabilities().btClassic) {
        await this.connectClassic(last.id, last.name);
      } else if (last.kind === "ble" && webBluetooth()?.getDevices) {
        const dev = (await webBluetooth()!.getDevices!()).find((d) => d.id === last.id);
        if (!dev) return false;
        await this.attempt(last, () => openBle(dev, this.dropped));
      } else if (last.kind === "serial" && webSerial()) {
        const ports = await webSerial()!.getPorts();
        if (ports.length !== 1) return false;
        await this.attempt(last, () => openSerial(ports[0], last.baud ?? 9600), last.baud);
      } else return false;
    } catch {
      return false;
    }
    return this.getState().status === "connected";
  }

  async disconnect(forget = false) {
    const info = this.transport?.info ?? null;
    await this.transport?.close().catch(() => undefined);
    this.transport = null;
    if (forget) writeLast(null);
    this.set({ status: "disconnected", last: forget ? null : info ?? readLast() });
  }

  /** Send ESC/POS bytes. Jobs run one after another. */
  print(bytes: Uint8Array): Promise<void> {
    const job = this.queue.then(async () => {
      const t = this.transport;
      if (!t) throw new Error("No printer connected");
      this.set({ status: "printing", printer: t.info });
      try {
        await t.write(bytes);
        this.set({ status: "connected", printer: t.info });
      } catch (e) {
        await t.close().catch(() => undefined);
        this.transport = null;
        const msg = e instanceof Error ? e.message : String(e);
        this.set({ status: "disconnected", last: t.info, error: msg });
        throw new Error(`Printing failed: ${msg}`);
      }
    });
    this.queue = job.catch(() => undefined);
    return job;
  }
}

export const printerManager = new PrinterManager();
