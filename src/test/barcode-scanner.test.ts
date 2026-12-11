import { describe, it, expect, vi, afterEach } from "vitest";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { useBarcodeScanner } from "@/hooks/useBarcodeScanner";

function TestScannerComponent({
  onScan,
  enabled,
  maxIntervalMs,
}: {
  onScan: (code: string) => void;
  enabled?: boolean;
  maxIntervalMs?: number;
}) {
  useBarcodeScanner({ onScan, enabled, maxIntervalMs });
  return React.createElement("div");
}

describe("useBarcodeScanner hardware listener", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("detects rapid sequential scanner keystrokes and fires onScan on Enter", async () => {
    const onScan = vi.fn();
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(React.createElement(TestScannerComponent, { onScan, enabled: true }));
    });

    const barcode = "6001234567890";
    let now = 1000;
    vi.spyOn(Date, "now").mockImplementation(() => now);

    for (const char of barcode) {
      now += 20;
      window.dispatchEvent(
        new KeyboardEvent("keydown", { key: char, bubbles: true })
      );
    }

    now += 20;
    window.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true })
    );

    expect(onScan).toHaveBeenCalledTimes(1);
    expect(onScan).toHaveBeenCalledWith(barcode);

    root.unmount();
    container.remove();
  });

  it("ignores human typing where key intervals exceed threshold", async () => {
    const onScan = vi.fn();
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        React.createElement(TestScannerComponent, {
          onScan,
          enabled: true,
          maxIntervalMs: 60,
        })
      );
    });

    let now = 1000;
    vi.spyOn(Date, "now").mockImplementation(() => now);

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "A", bubbles: true }));

    now += 300;
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "B", bubbles: true }));

    now += 300;
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));

    expect(onScan).not.toHaveBeenCalled();

    root.unmount();
    container.remove();
  });

  it("prevents a scanner burst from also typing into the focused field", async () => {
    const onScan = vi.fn();
    const container = document.createElement("div");
    const input = document.createElement("input");
    document.body.appendChild(container);
    document.body.appendChild(input);
    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(TestScannerComponent, { onScan, enabled: true }));
    });

    const barcode = "6001234567890";
    input.value = barcode;
    let now = 5000;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    const events: KeyboardEvent[] = [];
    for (const char of barcode) {
      now += 15;
      const event = new KeyboardEvent("keydown", {
        key: char,
        bubbles: true,
        cancelable: true,
      });
      events.push(event);
      input.dispatchEvent(event);
    }
    now += 15;
    const enter = new KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
      cancelable: true,
    });
    input.dispatchEvent(enter);

    expect(onScan).toHaveBeenCalledWith(barcode);
    expect(events[1].defaultPrevented).toBe(true);
    expect(enter.defaultPrevented).toBe(true);
    expect(input.value).toBe("");

    root.unmount();
    container.remove();
    input.remove();
  });
  it("accepts a Tab suffix from scanners set to send Tab", async () => {
    const onScan = vi.fn();
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(TestScannerComponent, { onScan, enabled: true }));
    });
    let now = 9000;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    for (const char of "40123455") {
      now += 10;
      window.dispatchEvent(new KeyboardEvent("keydown", { key: char, bubbles: true }));
    }
    now += 10;
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
    expect(onScan).toHaveBeenCalledWith("40123455");
    root.unmount();
    container.remove();
  });

  it("does not treat a slow Enter after a fast burst as a scan", async () => {
    const onScan = vi.fn();
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(TestScannerComponent, { onScan, enabled: true }));
    });
    let now = 12000;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    for (const char of "1234") {
      now += 30;
      window.dispatchEvent(new KeyboardEvent("keydown", { key: char, bubbles: true }));
    }
    now += 900;
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(onScan).not.toHaveBeenCalled();
    root.unmount();
    container.remove();
  });

  it("gives held keys back to the field when a fast burst is a person typing", async () => {
    vi.useFakeTimers();
    const onScan = vi.fn();
    const container = document.createElement("div");
    const input = document.createElement("input");
    document.body.appendChild(container);
    document.body.appendChild(input);
    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(TestScannerComponent, { onScan, enabled: true }));
    });
    let now = 20000;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    // A fast typist: "the" in quick succession, then nothing.
    for (const char of "the") {
      now += 40;
      const ev = new KeyboardEvent("keydown", { key: char, bubbles: true, cancelable: true });
      input.dispatchEvent(ev);
      // Simulate the browser typing keys that were not held back.
      if (!ev.defaultPrevented) input.value += char;
    }
    expect(input.value).toBe("t");
    vi.advanceTimersByTime(400);
    expect(input.value).toBe("the");
    expect(onScan).not.toHaveBeenCalled();
    vi.useRealTimers();
    root.unmount();
    container.remove();
    input.remove();
  });
});
