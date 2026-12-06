import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Both modules talk to Capacitor; keep the tests on the web code path.
vi.mock("@capacitor/core", async () => {
  const actual = await vi.importActual<typeof import("@capacitor/core")>("@capacitor/core");
  return {
    ...actual,
    Capacitor: {
      ...actual.Capacitor,
      getPlatform: () => "web",
      isNativePlatform: () => false,
    },
    registerPlugin: () => ({ sendFile: vi.fn() }),
  };
});

import { sendPdfToWhatsApp } from "@/lib/whatsappPdfShare";
import { reminderHandedToApp, shareDebtReminderNative } from "@/lib/whatsappReminder";
import { notify } from "@/lib/notify";

const origShare = navigator.share;
const origCanShare = navigator.canShare;

function stubShare(impl: () => Promise<void>) {
  Object.defineProperty(navigator, "canShare", { configurable: true, value: () => true });
  Object.defineProperty(navigator, "share", { configurable: true, value: vi.fn(impl) });
}

beforeEach(() => {
  Object.defineProperty(URL, "createObjectURL", { configurable: true, value: vi.fn(() => "blob:x") });
  Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn() });
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  vi.spyOn(window, "open").mockImplementation(() => null);
});

afterEach(() => {
  vi.restoreAllMocks();
  Object.defineProperty(navigator, "share", { configurable: true, value: origShare });
  Object.defineProperty(navigator, "canShare", { configurable: true, value: origCanShare });
});

const blob = new Blob(["%PDF-1.4\n"], { type: "application/pdf" });

describe("sendPdfToWhatsApp reports what really happened", () => {
  it("is 'cancelled' when the owner dismisses the share sheet", async () => {
    stubShare(() => Promise.reject(new DOMException("User cancelled", "AbortError")));
    const outcome = await sendPdfToWhatsApp({ blob, fileName: "r.pdf", phone: "0788000000", title: "t", text: "x" });
    expect(outcome).toBe("cancelled");
  });

  it("is 'shared' only after the share sheet resolves", async () => {
    stubShare(() => Promise.resolve());
    const outcome = await sendPdfToWhatsApp({ blob, fileName: "r.pdf", phone: "0788000000", title: "t", text: "x" });
    expect(outcome).toBe("shared");
  });

  it("is 'fallback' when files cannot be shared (download + wa.me)", async () => {
    Object.defineProperty(navigator, "canShare", { configurable: true, value: () => false });
    Object.defineProperty(navigator, "share", { configurable: true, value: vi.fn() });
    const outcome = await sendPdfToWhatsApp({ blob, fileName: "r.pdf", phone: "0788000000", title: "t", text: "x" });
    expect(outcome).toBe("fallback");
  });
});

describe("debt reminder share never mislabels a cancel as a hand-off", () => {
  const prepared = { message: "m", fileName: "s.pdf", blob, waDigits: "250788000000" };

  it("returns mode 'cancelled' on abort and it does not count as handed to an app", async () => {
    stubShare(() => Promise.reject(new DOMException("Share canceled", "AbortError")));
    const share = await shareDebtReminderNative(prepared);
    expect(share).toEqual({ ok: true, mode: "cancelled" });
    expect(reminderHandedToApp(share)).toBe(false);
  });

  it("returns web_share when the sheet resolves, which counts as handed to an app", async () => {
    stubShare(() => Promise.resolve());
    const share = await shareDebtReminderNative(prepared);
    expect(share.mode).toBe("web_share");
    expect(reminderHandedToApp(share)).toBe(true);
  });

  it("text-only fallback is not a hand-off", () => {
    expect(reminderHandedToApp({ ok: true, mode: "whatsapp_text" })).toBe(false);
    expect(reminderHandedToApp({ ok: false, mode: "saved_fallback" })).toBe(false);
  });
});

describe("notify.whatsAppOutcome", () => {
  const copy = { opened: "opened-copy", shared: "shared-copy", fallback: "fallback-copy" };

  it("stays silent on cancel and never uses the success style for 'opened'", () => {
    const success = vi.spyOn(notify, "success");
    const info = vi.spyOn(notify, "info");
    notify.whatsAppOutcome("cancelled", copy);
    expect(success).not.toHaveBeenCalled();
    expect(info).not.toHaveBeenCalled();

    notify.whatsAppOutcome("opened", copy);
    expect(success).not.toHaveBeenCalled();
    expect(info).toHaveBeenCalledWith("opened-copy");

    notify.whatsAppOutcome("fallback", copy);
    expect(info).toHaveBeenLastCalledWith("fallback-copy");

    notify.whatsAppOutcome("shared", copy);
    expect(success).toHaveBeenCalledWith("shared-copy");
  });
});
