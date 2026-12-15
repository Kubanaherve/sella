/// <reference lib="webworker" />
/**
 * Barcode decoding off the main thread.
 * Uses the platform BarcodeDetector when the worker has one (Chrome on
 * Android, ChromeOS, macOS); otherwise ZXing-C++ compiled to WebAssembly
 * (`barcode-detector` ponyfill), served from the app bundle and precached by
 * the service worker, so it also works offline and on iPhone / Safari.
 */
import wasmUrl from "zxing-wasm/reader/zxing_reader.wasm?url";

type Detected = { rawValue: string; format: string };
type DetectorLike = { detect(src: ImageData): Promise<Detected[]> };
type DetectorCtor = {
  new (opts?: { formats?: string[] }): DetectorLike;
  getSupportedFormats?: () => Promise<string[]>;
};

const WANTED = ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "itf", "qr_code"];

let detector: DetectorLike | null = null;
let engine: "native" | "zxing" = "zxing";
let starting: Promise<void> | null = null;

async function start(): Promise<void> {
  const native = (self as unknown as { BarcodeDetector?: DetectorCtor }).BarcodeDetector;
  if (native) {
    try {
      const supported = (await native.getSupportedFormats?.()) ?? [];
      const formats = WANTED.filter((f) => supported.includes(f));
      if (formats.includes("ean_13")) {
        detector = new native({ formats });
        engine = "native";
        return;
      }
    } catch {
      /* fall back to ZXing */
    }
  }
  const mod = await import("barcode-detector/ponyfill");
  mod.prepareZXingModule({
    overrides: {
      locateFile: (path: string, prefix: string) => (path.endsWith(".wasm") ? wasmUrl : prefix + path),
    },
  });
  detector = new mod.BarcodeDetector({ formats: WANTED as never[] }) as unknown as DetectorLike;
  engine = "zxing";
}

self.onmessage = async (e: MessageEvent<{ id: number; image?: ImageData; warm?: boolean }>) => {
  const { id, image } = e.data;
  try {
    if (!detector) {
      starting ??= start();
      await starting;
    }
    if (!image) {
      (self as unknown as Worker).postMessage({ id, codes: [], engine });
      return;
    }
    const t0 = performance.now();
    const found = await detector!.detect(image);
    const codes = found
      .filter((b) => b.rawValue && b.rawValue.trim())
      .map((b) => ({ rawValue: b.rawValue, format: b.format }));
    (self as unknown as Worker).postMessage({ id, codes, engine, ms: performance.now() - t0 });
  } catch (err) {
    (self as unknown as Worker).postMessage({ id, error: err instanceof Error ? err.message : String(err), engine });
  }
};
