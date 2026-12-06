import { describe, expect, it } from "vitest";
import { buildLayout, buildTimeline } from "@/components/sale/ReceiptPrinter";

describe("receipt print scene geometry", () => {
  it("always fits the stage: scale between 0.5 and 1, never pushed above the top", () => {
    for (const [w, h, paper] of [
      [375, 420, 380], // iPhone SE, short receipt
      [390, 520, 620], // iPhone 13, four items
      [390, 520, 1400], // very long receipt
      [768, 900, 620], // tablet
    ]) {
      const l = buildLayout(w, h, paper);
      expect(l.scale).toBeLessThanOrEqual(1);
      expect(l.scale).toBeGreaterThanOrEqual(0.5);
      expect(l.top).toBeGreaterThanOrEqual(8);
      expect(l.stackW).toBeLessThanOrEqual(384);
      expect(l.stackW).toBeLessThanOrEqual(w - 24);
      // The paper hangs from the slot, which sits inside the printer body.
      expect(l.slotOffset).toBeLessThan(0);
      expect(l.printerH + l.slotOffset).toBeGreaterThan(0);
    }
  });

  it("scales a normal receipt so the whole stack fits the stage height", () => {
    const l = buildLayout(390, 520, 620);
    expect(l.naturalH * l.scale).toBeLessThanOrEqual(520);
  });
});

describe("receipt print timeline", () => {
  it("feeds longer receipts a little longer, within the 2.6s–4.2s window", () => {
    const short = buildTimeline(300, false);
    const long = buildTimeline(2000, false);
    expect(short.feedFrames).toBe(Math.round(2.6 * 60));
    expect(long.feedFrames).toBe(Math.round(4.2 * 60));
    expect(buildTimeline(600, false).feedFrames).toBeGreaterThan(short.feedFrames);
  });

  it("orders the beats: feed, then the stamp falls, hits, lifts off, then end", () => {
    const t = buildTimeline(600, false);
    expect(t.stampAt).toBeGreaterThan(t.feedFrames);
    expect(t.impactAt).toBeGreaterThan(t.stampAt);
    // Hold + lift + settle all happen before the timeline ends.
    expect(t.total).toBeGreaterThan(t.impactAt + 29);
  });

  it("is quick on low-power phones", () => {
    expect(buildTimeline(900, true).feedFrames).toBe(Math.round(1.4 * 60));
  });
});
