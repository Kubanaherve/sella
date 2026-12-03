import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { parseEdgeError } from "@/lib/edgeError";
import { savePdfBlob, sharePdfBlob } from "@/lib/sharePdf";

const ROOT = path.resolve(__dirname, "../..");

describe("parseEdgeError", () => {
  it("extracts structured error JSON and retry countdown from FunctionsHttpError context", async () => {
    const err = {
      message: "Edge Function returned a non-2xx status code",
      context: new Response(
        JSON.stringify({
          error: "Too many PIN attempts. Wait 240 seconds.",
          code: "PIN_LOCKED",
          retry_after_seconds: 240,
        }),
        { status: 429, headers: { "Content-Type": "application/json" } }
      ),
    };
    const parsed = await parseEdgeError(err, "Fallback");
    expect(parsed.status).toBe(429);
    expect(parsed.code).toBe("PIN_LOCKED");
    expect(parsed.retryAfterSeconds).toBe(240);
    expect(parsed.message).toBe("Too many PIN attempts. Wait 240 seconds.");
  });

  it("falls back cleanly when no structured body is attached", async () => {
    const parsed = await parseEdgeError(new Error("Network error"), "Fallback msg");
    expect(parsed.message).toBe("Network error");
    expect(parsed.status).toBeUndefined();
  });
});

describe("savePdfBlob and sharePdfBlob", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("attaches anchor, triggers download, and delays URL revocation for 60s", () => {
    vi.useFakeTimers();
    const createSpy = vi.fn().mockReturnValue("blob:test-pdf");
    const revokeSpy = vi.fn();
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: createSpy });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: revokeSpy });
    const appendSpy = vi.spyOn(document.body, "appendChild");
    const clickMock = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(clickMock);

    savePdfBlob(new Blob(["%PDF-1.4\n"], { type: "application/pdf" }), "receipt-123.pdf");

    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(appendSpy).toHaveBeenCalledTimes(1);
    expect(clickMock).toHaveBeenCalledTimes(1);
    expect(revokeSpy).not.toHaveBeenCalled();

    vi.advanceTimersByTime(60_000);
    expect(revokeSpy).toHaveBeenCalledWith("blob:test-pdf");
  });

  it("returns 'cancelled' when Web Share aborts and falls back to download when file share is unsupported", async () => {
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      value: vi.fn().mockReturnValue("blob:fallback-pdf"),
    });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn() });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    const origShare = navigator.share;
    const origCanShare = navigator.canShare;

    Object.defineProperty(navigator, "canShare", { configurable: true, value: () => true });
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: vi.fn().mockRejectedValue(new Error("AbortError: User cancelled")),
    });
    const cancelled = await sharePdfBlob({
      blob: new Blob(["%PDF-1.4\n"]),
      fileName: "r.pdf",
    });
    expect(cancelled).toBe("cancelled");

    Object.defineProperty(navigator, "canShare", { configurable: true, value: () => false });
    const downloaded = await sharePdfBlob({
      blob: new Blob(["%PDF-1.4\n"]),
      fileName: "r.pdf",
    });
    expect(downloaded).toBe("downloaded");

    Object.defineProperty(navigator, "share", { configurable: true, value: origShare });
    Object.defineProperty(navigator, "canShare", { configurable: true, value: origCanShare });
  });
});

describe("Audit security & self-service integrity contracts", () => {
  it("send-email-otp refuses fake 200 deferred success and signInWithOtp mismatch fallback", () => {
    const src = readFileSync(path.join(ROOT, "supabase/functions/send-email-otp/index.ts"), "utf8");
    expect(src).not.toContain('provider: "deferred"');
    expect(src).not.toContain("signInWithOtp");
    expect(src).toContain("EMAIL_PROVIDER_UNAVAILABLE");
    expect(src).toContain("EMAIL_DELIVERY_FAILED");
  });

  it("Signup enforces real email OTP flow before register-shop in cloud mode", () => {
    const src = readFileSync(path.join(ROOT, "src/pages/Signup.tsx"), "utf8");
    expect(src).toContain("send-email-otp");
    expect(src).toContain("verify-email-otp");
    expect(src).toContain("register-shop");
  });

  it("Login exposes real Owner Phone+PIN and Staff ShopCode+PIN tabs without broken password tab", () => {
    const src = readFileSync(path.join(ROOT, "src/pages/Login.tsx"), "utf8");
    expect(src).toContain("staffLoginWithPin");
    expect(src).not.toContain("signInWithPassword");
  });

  it("DeleteAccountRequest requires verified PIN deletion or honest mailto without fake DB claims", () => {
    const src = readFileSync(path.join(ROOT, "src/pages/DeleteAccountRequest.tsx"), "utf8");
    expect(src).toContain("delete-account");
    expect(src).toContain("mailto:");
    expect(src).not.toContain("setTimeout");
  });

  it("StaffManagement passes auth owner_id (profile.user_id) and staff.ts checks cloud write errors", () => {
    const uiSrc = readFileSync(path.join(ROOT, "src/pages/StaffManagement.tsx"), "utf8");
    const libSrc = readFileSync(path.join(ROOT, "src/lib/staff.ts"), "utf8");
    expect(uiSrc).toContain("profile.user_id");
    expect(libSrc).toContain("if (insertErr) throw new Error");
    expect(libSrc).toContain("if (error) throw new Error");
  });

  it("Edge payment & reminder functions have no hardcoded localhost fallbacks and UI hides marketplace", () => {
    for (const rel of [
      "supabase/functions/subscription-expiry-reminders/index.ts",
      "supabase/functions/flutterwave-momo-charge/index.ts",
    ]) {
      const src = readFileSync(path.join(ROOT, rel), "utf8");
      expect(src).not.toContain("127.0.0.1");
      expect(src).toContain("https://sella.app");
    }
    const appSrc = readFileSync(path.join(ROOT, "src/App.tsx"), "utf8");
    const moreSrc = readFileSync(path.join(ROOT, "src/pages/More.tsx"), "utf8");
    const navSrc = readFileSync(path.join(ROOT, "src/components/desktop/desktopNav.tsx"), "utf8");
    expect(appSrc).not.toContain('path="/marketplace"');
    expect(appSrc).not.toContain('path="/orders-manage"');
    expect(moreSrc).not.toContain('path: "/marketplace"');
    expect(navSrc).not.toContain('to: "/marketplace"');
  });
});
