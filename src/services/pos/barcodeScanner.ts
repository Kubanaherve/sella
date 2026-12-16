/**
 * Main-thread side of the barcode worker: one worker per open scanner,
 * one frame in flight at a time, terminated when the scanner closes.
 */
export type DecodedCode = { rawValue: string; format: string };
export type DecodeResult = { codes: DecodedCode[]; engine: "native" | "zxing"; ms?: number };

export class BarcodeScannerService {
  private worker: Worker | null = null;
  private seq = 0;
  private pending = new Map<number, { resolve: (r: DecodeResult) => void; reject: (e: Error) => void }>();
  engine: "native" | "zxing" | null = null;

  start(): Promise<DecodeResult> {
    if (!this.worker) {
      this.worker = new Worker(new URL("./barcode.worker.ts", import.meta.url), { type: "module" });
      this.worker.onmessage = (e: MessageEvent<{ id: number; codes?: DecodedCode[]; engine: "native" | "zxing"; error?: string; ms?: number }>) => {
        const p = this.pending.get(e.data.id);
        if (!p) return;
        this.pending.delete(e.data.id);
        this.engine = e.data.engine;
        if (e.data.error) p.reject(new Error(e.data.error));
        else p.resolve({ codes: e.data.codes ?? [], engine: e.data.engine, ms: e.data.ms });
      };
      this.worker.onerror = (e) => {
        for (const p of this.pending.values()) p.reject(new Error(e.message || "Scanner worker failed"));
        this.pending.clear();
      };
    }
    // Warm up: loads the detector (and the WebAssembly module when needed).
    return this.post(undefined);
  }

  decode(image: ImageData): Promise<DecodeResult> {
    return this.post(image);
  }

  private post(image: ImageData | undefined): Promise<DecodeResult> {
    if (!this.worker) return Promise.reject(new Error("Scanner not started"));
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      if (image) this.worker!.postMessage({ id, image }, [image.data.buffer]);
      else this.worker!.postMessage({ id });
    });
  }

  stop(): void {
    this.worker?.terminate();
    this.worker = null;
    for (const p of this.pending.values()) p.reject(new Error("Scanner closed"));
    this.pending.clear();
  }
}

/** Camera can be opened at all (secure context + getUserMedia). Decoding works everywhere via WebAssembly. */
export function cameraAvailable(): boolean {
  return typeof navigator !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia) && typeof Worker !== "undefined";
}
