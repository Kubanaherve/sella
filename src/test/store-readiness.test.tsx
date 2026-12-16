import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { decideBack, NATIVE_BACK_EVENT, offerBackToPage } from "@/lib/nativeBack";
import { isChunkLoadError } from "@/lib/appErrors";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { setAppLanguage } from "@/lib/appLanguage";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("Android back button", () => {
  it("closes an open card first, wherever you are", () => {
    expect(decideBack("/dashboard", true, true)).toBe("close-layer");
    expect(decideBack("/inventory", true, false)).toBe("close-layer");
  });

  it("puts the app away from Home and sign-in instead of going back to sign-in", () => {
    expect(decideBack("/dashboard", false, true)).toBe("minimize");
    expect(decideBack("/app", false, true)).toBe("minimize");
  });

  it("takes other tabs to Home, and inner pages one step back", () => {
    expect(decideBack("/debts", false, true)).toBe("home");
    expect(decideBack("/ebm", false, true)).toBe("history");
    expect(decideBack("/ebm", false, false)).toBe("home");
  });

  it("lets a screen take the back press itself", () => {
    const take = (e: Event) => e.preventDefault();
    window.addEventListener(NATIVE_BACK_EVENT, take);
    expect(offerBackToPage()).toBe(true);
    window.removeEventListener(NATIVE_BACK_EVENT, take);
    expect(offerBackToPage()).toBe(false);
  });
});

describe("failures nobody caught", () => {
  it("recognises a page file that failed to load after an update", () => {
    expect(isChunkLoadError(new TypeError("Failed to fetch dynamically imported module: /assets/Debts-abc.js"))).toBe(true);
    expect(isChunkLoadError(new TypeError("Importing a module script failed."))).toBe(true);
    expect(isChunkLoadError(new Error("Cannot read properties of undefined"))).toBe(false);
  });
});

describe("crash screen", () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;
  afterEach(() => {
    act(() => root?.unmount());
    host?.remove();
  });

  it("shows a calm message and a way out, with the technical text folded away", () => {
    setAppLanguage("en");
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const Boom = () => {
      throw new Error("Cannot read properties of undefined (reading 'x')");
    };
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => root!.render(<ErrorBoundary label="debts"><Boom /></ErrorBoundary>));
    spy.mockRestore();

    const alert = host.querySelector("[role=alert]")!;
    expect(alert.textContent).toContain("This screen didn't load");
    expect(alert.textContent).toContain("Try again");
    // The raw error is only inside the folded "Details".
    const details = alert.querySelector("details")!;
    expect(details.textContent).toContain("Cannot read properties");
    expect(alert.querySelector("p")!.textContent).not.toContain("Cannot read");
  });
});
