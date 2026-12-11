/**
 * Short checkout tones made with the Web Audio API: no audio files, no
 * dependencies. Every sound goes with a visible message (toast, sheet), so the
 * till works the same with the sound off or the phone muted.
 *
 * Browsers only allow audio after the user has touched or typed on the page;
 * every event here follows a tap or a scanner keystroke, and if the browser
 * still refuses, the call does nothing.
 */

export type PosSound = "scan" | "added" | "success" | "error" | "alert";

const KEY = "sella_pos_sounds_v1";

export function posSoundsEnabled(): boolean {
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}

export function setPosSoundsEnabled(on: boolean): void {
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    /* private mode: stays on for this visit */
  }
}

type Note = { freq: number; start: number; dur: number; type?: OscillatorType };

/** Frequencies in Hz, times in seconds. Kept short and quiet on purpose. */
export const SOUND_NOTES: Record<PosSound, Note[]> = {
  scan: [{ freq: 1760, start: 0, dur: 0.045, type: "square" }],
  added: [{ freq: 1320, start: 0, dur: 0.07 }],
  success: [
    { freq: 1046.5, start: 0, dur: 0.11 },
    { freq: 1568, start: 0.1, dur: 0.18 },
  ],
  error: [
    { freq: 330, start: 0, dur: 0.12, type: "triangle" },
    { freq: 262, start: 0.12, dur: 0.18, type: "triangle" },
  ],
  alert: [
    { freq: 880, start: 0, dur: 0.1 },
    { freq: 880, start: 0.16, dur: 0.1 },
  ],
};

const VOLUME = 0.07;
/** Ignore a repeat of the same sound this soon after (ms), so bursts do not stack. */
const REPEAT_GAP_MS = 60;

let ctx: AudioContext | null = null;
let lastSound: { name: PosSound; at: number } | null = null;
let voices: OscillatorNode[] = [];

function audioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!ctx) {
    try {
      ctx = new Ctor();
    } catch {
      return null;
    }
  }
  return ctx;
}

export function playPosSound(name: PosSound): void {
  if (!posSoundsEnabled()) return;
  const now = Date.now();
  if (lastSound && lastSound.name === name && now - lastSound.at < REPEAT_GAP_MS) return;
  lastSound = { name, at: now };

  const ac = audioContext();
  if (!ac) return;
  try {
    if (ac.state === "suspended") void ac.resume().catch(() => undefined);
    // A new sound replaces the one still ringing, so tones never pile up.
    for (const v of voices) {
      try {
        v.stop();
      } catch {
        /* already stopped */
      }
    }
    voices = [];
    const t0 = ac.currentTime + 0.005;
    for (const note of SOUND_NOTES[name]) {
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = note.type ?? "sine";
      osc.frequency.value = note.freq;
      const start = t0 + note.start;
      const end = start + note.dur;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(VOLUME, start + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, end);
      osc.connect(gain).connect(ac.destination);
      osc.start(start);
      osc.stop(end + 0.02);
      voices.push(osc);
    }
  } catch {
    /* audio unavailable: the visible message still shows */
  }
}
