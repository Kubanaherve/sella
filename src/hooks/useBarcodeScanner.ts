import { useEffect, useRef } from "react";

type TextField = HTMLInputElement | HTMLTextAreaElement;

function asTextField(target: EventTarget | null): TextField | null {
  return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement ? target : null;
}

/** Set a field's value the way typing would, so React's onChange sees it. */
function setFieldValue(field: TextField, next: string) {
  const proto = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(field, next);
  field.dispatchEvent(new Event("input", { bubbles: true }));
}

function stripScannedText(target: EventTarget | null, code: string) {
  const field = asTextField(target);
  if (!field) return;
  const current = field.value;
  let remove = 0;
  if (current.endsWith(code)) remove = code.length;
  else if (code && current.endsWith(code[0])) remove = 1;
  if (!remove) return;
  setFieldValue(field, current.slice(0, current.length - remove));
}

interface UseBarcodeScannerOptions {
  onScan: (scannedCode: string) => void;
  enabled?: boolean;
  minChars?: number;
  maxIntervalMs?: number;
}

/** Keys a scanner can be set to send after the code. */
const TERMINATORS = new Set(["Enter", "Tab"]);

/**
 * Global listener for handheld USB/Bluetooth barcode scanners operating in HID keyboard emulation mode.
 * Hardware scanners send rapid sequential keystrokes (< 50-60ms apart) terminated by Enter (or Tab).
 *
 * People are never cut off: keys held back during a fast burst are typed back
 * into the field if the burst turns out not to be a scan, and the terminator
 * only counts when it arrives as fast as the code itself.
 */
export function useBarcodeScanner({
  onScan,
  enabled = true,
  minChars = 3,
  maxIntervalMs = 65,
}: UseBarcodeScannerOptions) {
  const bufferRef = useRef<string>("");
  const lastKeyTimeRef = useRef<number>(0);
  const heldRef = useRef<{ field: TextField; text: string } | null>(null);
  const flushTimerRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (!enabled) return;

    /** Type back keys we held, because the burst was a person, not a scanner. */
    const releaseHeld = () => {
      window.clearTimeout(flushTimerRef.current);
      const held = heldRef.current;
      heldRef.current = null;
      if (held && held.text && held.field.isConnected) {
        setFieldValue(held.field, held.field.value + held.text);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      // Ignore modifier combinations, and Shift on its own (scanners send it
      // before capital letters).
      if (event.ctrlKey || event.metaKey || event.altKey || event.key === "Shift") {
        return;
      }

      // Phone fields are typed by people, never scanned.
      const target = event.target as HTMLInputElement | null;
      if (target && (target.type === "tel" || target.inputMode === "tel")) {
        return;
      }

      const now = Date.now();
      const interval = now - lastKeyTimeRef.current;
      lastKeyTimeRef.current = now;

      if (TERMINATORS.has(event.key)) {
        const code = bufferRef.current.trim();
        bufferRef.current = "";
        // A scanner sends the terminator right after the last digit; a person
        // pressing Enter after typing a code is much slower.
        const burst = interval <= Math.max(maxIntervalMs * 2, 100);

        if (code.length >= minChars && burst) {
          window.clearTimeout(flushTimerRef.current);
          heldRef.current = null;
          event.preventDefault();
          event.stopPropagation();
          stripScannedText(event.target, code);
          onScan(code);
          return;
        }
        releaseHeld();
        return;
      }

      // Capture single printable characters (digits, letters, dashes, etc.)
      if (event.key.length === 1) {
        const rapid = interval <= maxIntervalMs && bufferRef.current.length > 0;
        if (!rapid && bufferRef.current.length > 0) {
          // Break in rapid input: whatever was held belongs to a person.
          releaseHeld();
          bufferRef.current = event.key;
        } else {
          bufferRef.current += event.key;
        }
        // Hold the burst once it looks like a scanner, so the code does not
        // also land in the focused customer or search field.
        if (rapid && bufferRef.current.length >= 2) {
          event.preventDefault();
          event.stopPropagation();
          const field = asTextField(event.target);
          if (field) {
            heldRef.current =
              heldRef.current && heldRef.current.field === field
                ? { field, text: heldRef.current.text + event.key }
                : { field, text: event.key };
          }
          // No terminator soon after: it was fast typing, give the keys back.
          window.clearTimeout(flushTimerRef.current);
          flushTimerRef.current = window.setTimeout(() => {
            bufferRef.current = "";
            releaseHeld();
          }, Math.max(maxIntervalMs * 4, 250));
        }
        return;
      }

      // Any other key (Backspace, arrows) ends a burst.
      if (bufferRef.current) {
        bufferRef.current = "";
        releaseHeld();
      }
    };

    // Use capture phase so we intercept before individual input element bubbling
    window.addEventListener("keydown", handleKeyDown, true);
    return () => {
      window.removeEventListener("keydown", handleKeyDown, true);
      window.clearTimeout(flushTimerRef.current);
      heldRef.current = null;
    };
  }, [enabled, minChars, maxIntervalMs, onScan]);
}
