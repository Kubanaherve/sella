/**
 * Short checkout tones made with the Web Audio API: no audio files, no
 * dependencies. Every sound goes with a visible message (toast, sheet), so the
 * till works the same with the sound off or the phone muted.
 *
 * Browsers only allow audio after the user has touched or typed on the page;
 * every event here follows a tap or a scanner keystroke, and if the browser
 * still refuses, the call does nothing.
 */

export type PosSound = "scan" | "scanAgain" | "duplicate" | "added" | "success" | "error" | "alert";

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

type Note = {
  freq: number;
  start: number;
  dur: number;
  type?: OscillatorType;
  /** Relative loudness, 1 = normal. */
  gain?: number;
};

/** Frequencies in Hz, times in seconds. Kept short and quiet on purpose. */
export const SOUND_NOTES: Record<PosSound, Note[]> = {
  // A shop scanner's beep: one bright, clean tone. It means "read and counted".
  scan: [{ freq: 2730, start: 0, dur: 0.11, type: "square", gain: 1.25 }],
  // The same item again: two quick beeps, so the cashier hears it became 2, 3...
  scanAgain: [
    { freq: 2730, start: 0, dur: 0.06, type: "square", gain: 1.15 },
    { freq: 2730, start: 0.09, dur: 0.06, type: "square", gain: 1.15 },
  ],
  // "Already counted / already used": a soft falling double tone, clearly not a scan beep.
  duplicate: [
    { freq: 740, start: 0, dur: 0.09, type: "triangle", gain: 1.4 },
    { freq: 494, start: 0.11, dur: 0.16, type: "triangle", gain: 1.4 },
  ],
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

/** A short buzz with the scan beep on phones that support it. */
function buzz(name: PosSound): void {
  const pattern = name === "scan" ? 25 : name === "scanAgain" ? [20, 50, 20] : name === "duplicate" ? [60, 60, 60] : null;
  if (!pattern) return;
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* no vibration */
  }
}

export function playPosSound(name: PosSound): void {
  if (!posSoundsEnabled()) return;
  buzz(name);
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
      const peak = VOLUME * (note.gain ?? 1);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(peak, start + 0.006);
      // Hold, then a quick clean release: a crisp beep rather than a ping.
      gain.gain.setValueAtTime(peak, Math.max(start + 0.007, end - 0.025));
      gain.gain.exponentialRampToValueAtTime(0.0001, end);
      if (note.type === "square") {
        // Round off the square wave's harsh top so the beep is bright but not shrill.
        const soft = ac.createBiquadFilter();
        soft.type = "lowpass";
        soft.frequency.value = note.freq * 2.2;
        soft.Q.value = 0.7;
        osc.connect(soft).connect(gain).connect(ac.destination);
      } else {
        osc.connect(gain).connect(ac.destination);
      }
      osc.start(start);
      osc.stop(end + 0.02);
      voices.push(osc);
    }
  } catch {
    /* audio unavailable: the visible message still shows */
  }
}
