import { Capacitor, registerPlugin } from "@capacitor/core";
import { phoneToWhatsAppDigits } from "@/lib/phone";
import { sharePdfBlob, writePdfToCache } from "@/lib/sharePdf";

type WhatsAppSharePlugin = {
  sendFile(opts: { path: string; phone?: string; text?: string; mimeType?: string }): Promise<{ app: string; direct: boolean }>;
};

/** Android only: opens WhatsApp on the client's chat with the file attached. */
const WhatsAppShare = registerPlugin<WhatsAppSharePlugin>("WhatsAppShare");

/**
 * What actually happened, so the UI never claims more than it knows:
 * - "opened":    WhatsApp is open on the client's chat with the file attached;
 *                the owner still has to tap Send (Android direct intent).
 * - "shared":    the share sheet closed after the owner picked an app. The file
 *                was handed to that app; delivery still happens there.
 * - "fallback":  the PDF was downloaded and a wa.me chat opened; the owner
 *                must attach the file by hand.
 * - "cancelled": the owner dismissed the sheet. Nothing was sent.
 */
export type PdfShareOutcome = "opened" | "shared" | "fallback" | "cancelled";

/** `https://wa.me/<digits>?text=...`. Without a phone WhatsApp asks who to send to. */
export function whatsAppChatUrl(phone: string | null | undefined, text: string): string {
  const digits = phone ? phoneToWhatsAppDigits(phone) : "";
  const query = `text=${encodeURIComponent(text)}`;
  return digits ? `https://wa.me/${digits}?${query}` : `https://wa.me/?${query}`;
}

function saveBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function openChat(url: string) {
  const a = document.createElement("a");
  a.href = url;
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function isAbort(err: unknown): boolean {
  const name = err instanceof Error ? err.name : "";
  const msg = err instanceof Error ? err.message : String(err);
  return name === "AbortError" || /cancel|abort|dismiss/i.test(msg);
}

/**
 * Send a real PDF file to a client on WhatsApp in one tap.
 *
 * 0. Android app with a client number: WhatsApp opens on that client's chat
 *    with the PDF attached. The owner taps Send once.
 * 1. iPhone and supported browsers: `navigator.share({ files })` hands the
 *    actual `.pdf` to the share sheet, so the client receives the file.
 * 2. Desktop browsers that cannot share files: download the PDF and open
 *    `wa.me` with the itemized summary so the owner only attaches the file.
 *
 * Call this straight from a click handler with a PDF that is already built.
 * Browsers drop the share permission if the file is built after the tap.
 */
export async function sendPdfToWhatsApp(opts: {
  blob: Blob;
  fileName: string;
  phone?: string | null;
  title: string;
  text: string;
}): Promise<PdfShareOutcome> {
  const { blob, fileName, phone, title, text } = opts;

  const digits = phone ? phoneToWhatsAppDigits(phone) : "";
  if (Capacitor.getPlatform() === "android" && digits) {
    try {
      const path = await writePdfToCache(blob, fileName);
      await WhatsAppShare.sendFile({ path, phone: digits, text, mimeType: "application/pdf" });
      // The plugin resolves as soon as WhatsApp is on screen; nothing has been sent yet.
      return "opened";
    } catch {
      // No WhatsApp, or an older build without the plugin: use the share sheet.
    }
  }

  if (Capacitor.isNativePlatform()) {
    const result = await sharePdfBlob({ blob, fileName, title, text });
    if (result === "cancelled") return "cancelled";
    if (result === "shared") return "shared";
    // The native sheet failed and the PDF was downloaded instead.
    openChat(whatsAppChatUrl(phone, text));
    return "fallback";
  }

  if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
    try {
      const file = new File([blob], fileName, { type: "application/pdf" });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title, text });
        return "shared";
      }
    } catch (err) {
      if (isAbort(err)) return "cancelled";
    }
  }

  saveBlob(blob, fileName);
  openChat(whatsAppChatUrl(phone, text));
  return "fallback";
}
