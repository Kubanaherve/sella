import { Capacitor } from "@capacitor/core";
import { Directory, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";

async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

/** Write a PDF to the app cache (native only) and return its file URI. */
export async function writePdfToCache(blob: Blob, fileName: string): Promise<string> {
  const written = await Filesystem.writeFile({
    path: `share/${fileName}`,
    data: await blobToBase64(blob),
    directory: Directory.Cache,
    recursive: true,
  });
  return written.uri;
}

/** Trigger a resilient browser PDF download with delayed blob URL cleanup (iOS/Safari safe). */
export function savePdfBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.rel = "noopener";
  a.style.display = "none";
  const isIosStandalone =
    typeof navigator !== "undefined" &&
    /iPhone|iPad|iPod/i.test(navigator.userAgent || "") &&
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (isIosStandalone) {
    a.target = "_blank";
  }
  document.body.appendChild(a);
  a.click();
  window.setTimeout(() => {
    a.remove();
  }, 100);
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Share a PDF via native sheet / Web Share / download fallback. */
export async function sharePdfBlob(opts: {
  blob: Blob;
  fileName: string;
  title?: string;
  text?: string;
}): Promise<"shared" | "downloaded" | "cancelled"> {
  const { blob, fileName, title = "Sella PDF", text } = opts;

  if (Capacitor.isNativePlatform()) {
    try {
      const uri = await writePdfToCache(blob, fileName);
      await Share.share({
        title,
        text,
        files: [uri],
        dialogTitle: title,
      });
      return "shared";
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (/cancel|dismiss|abort/i.test(msg)) return "cancelled";
    }
  }

  if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
    try {
      const file = new File([blob], fileName, { type: "application/pdf" });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title, text });
        return "shared";
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (/cancel|abort/i.test(msg)) return "cancelled";
    }
  }

  savePdfBlob(blob, fileName);
  return "downloaded";
}

/**
 * Open the system print dialog for a PDF blob (new tab / iframe).
 *
 * In the Android and iOS apps the web view has no print dialog (window.print
 * and blob tabs do nothing there), so the PDF goes to the system share sheet:
 * AirPrint on iOS, and on Android the printer apps the shop has installed
 * (Bluetooth / built-in POS printer apps that accept PDFs).
 */
export async function printPdfBlob(blob: Blob, fileName = `sella-print-${Date.now()}.pdf`): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    await sharePdfBlob({ blob, fileName, title: "Print" });
    return;
  }
  const url = URL.createObjectURL(blob);
  const win = window.open(url, "_blank");
  if (win) {
    const tryPrint = () => {
      try {
        win.focus();
        win.print();
      } catch {
        /* ignore */
      }
    };
    win.addEventListener("load", tryPrint);
    window.setTimeout(tryPrint, 700);
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    return;
  }
  // Popup blocked — trigger download instead
  const a = document.createElement("a");
  a.href = url;
  a.download = `print-${Date.now()}.pdf`;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}
