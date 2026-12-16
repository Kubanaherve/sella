import { afterEach, describe, expect, it, vi } from "vitest";
import { playPosSound, posSoundsEnabled, setPosSoundsEnabled, SOUND_NOTES } from "@/lib/posSound";

describe("POS sounds", () => {
  afterEach(() => {
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it("is on by default and can be turned off", () => {
    expect(posSoundsEnabled()).toBe(true);
    setPosSoundsEnabled(false);
    expect(posSoundsEnabled()).toBe(false);
  });

  it("does nothing when turned off or when audio is unavailable", () => {
    const ctor = vi.fn();
    vi.stubGlobal("AudioContext", ctor);
    setPosSoundsEnabled(false);
    playPosSound("success");
    expect(ctor).not.toHaveBeenCalled();
    setPosSoundsEnabled(true);
    vi.stubGlobal("AudioContext", undefined);
    expect(() => playPosSound("error")).not.toThrow();
  });

  it("keeps every tone short and the error tones low", () => {
    for (const notes of Object.values(SOUND_NOTES)) {
      const end = Math.max(...notes.map((n) => n.start + n.dur));
      expect(end).toBeLessThanOrEqual(0.35);
    }
    expect(Math.max(...SOUND_NOTES.error.map((n) => n.freq))).toBeLessThan(500);
  });

  it("makes a scan, a repeat scan and an already-counted code sound different", () => {
    expect(SOUND_NOTES.scan).toHaveLength(1);
    expect(SOUND_NOTES.scanAgain).toHaveLength(2);
    expect(SOUND_NOTES.scanAgain[0].freq).toBe(SOUND_NOTES.scan[0].freq);
    // The warning is low and falling, nothing like the bright scan beep.
    const [hi, lo] = SOUND_NOTES.duplicate;
    expect(hi.freq).toBeGreaterThan(lo.freq);
    expect(hi.freq).toBeLessThan(SOUND_NOTES.scan[0].freq / 2);
  });
});
