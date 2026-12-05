/**
 * App-wide keyboard behaviour, so the keyboard never gets "stuck" open:
 * - iOS shows its Done bar above every keyboard, including number pads
 *   (which have no return key of their own).
 * - Tapping outside a text field closes the keyboard.
 * - Return in a single-line field moves to the next field, or closes the
 *   keyboard on the last one (a form's submit button still works as before).
 * - Changing screens closes the keyboard.
 * - The focused field scrolls into view above the keyboard.
 */
import { Capacitor } from "@capacitor/core";

const TEXT_INPUT_TYPES = new Set([
  "text",
  "search",
  "email",
  "tel",
  "url",
  "number",
  "password",
  "",
]);

function isEditable(el: Element | null): el is HTMLElement {
  if (!el || !(el instanceof HTMLElement)) return false;
  if (el.isContentEditable) return true;
  if (el instanceof HTMLTextAreaElement) return !el.readOnly && !el.disabled;
  if (el instanceof HTMLInputElement) {
    return TEXT_INPUT_TYPES.has(el.type) && !el.readOnly && !el.disabled;
  }
  return false;
}

/** Inside something that should keep focus when tapped (fields, selects, labels, keypads). */
function keepsFocus(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(
    target.closest(
      "input, textarea, select, label, [contenteditable='true'], [data-keep-keyboard], [role='listbox'], [role='option']"
    )
  );
}

export function dismissKeyboard(): void {
  const active = document.activeElement;
  if (isEditable(active)) active.blur();
}

/** Next text field in the same form (or dialog / screen when there is no form), in DOM order. */
function isSearchField(el: HTMLInputElement): boolean {
  if (el.type === "search" || el.enterKeyHint === "search") return true;
  const hint = `${el.placeholder} ${el.getAttribute("aria-label") ?? ""}`;
  return /search|shakisha|filter/i.test(hint);
}

function nextField(from: HTMLInputElement): HTMLElement | null {
  // Return in a search box means "done typing", never "go to another field".
  if (isSearchField(from)) return null;
  const scope: ParentNode =
    from.form ?? from.closest("[role='dialog'], [data-field-group]") ?? document.body;
  const fields = Array.from(scope.querySelectorAll<HTMLElement>("input, textarea")).filter((el) => {
    if (el === from) return true;
    if (el instanceof HTMLInputElement && !TEXT_INPUT_TYPES.has(el.type)) return false;
    const disabled = (el as HTMLInputElement).disabled || (el as HTMLInputElement).readOnly;
    return !disabled && el.offsetParent !== null;
  });
  const i = fields.indexOf(from);
  return i >= 0 ? fields[i + 1] ?? null : null;
}

export function handleReturnKey(event: KeyboardEvent): void {
  if (event.key !== "Enter" || event.isComposing || event.shiftKey) return;
  const target = event.target;
  if (!(target instanceof HTMLInputElement) || !isEditable(target)) return;
  // Step to the next field; on the last one let the form submit, or just close the keyboard.
  const next = nextField(target);
  if (next) {
    event.preventDefault();
    next.focus();
    return;
  }
  const form = target.form;
  const hasSubmit = Boolean(
    form?.querySelector("button[type='submit'], input[type='submit'], button:not([type])")
  );
  if (!hasSubmit) {
    event.preventDefault();
    target.blur();
  }
}

let installed = false;

export function installKeyboardBehavior(): void {
  if (installed || typeof document === "undefined") return;
  installed = true;

  // Tap anywhere that isn't a field: close the keyboard. `pointerdown` runs
  // before the tapped button's click, so the click still lands.
  document.addEventListener(
    "pointerdown",
    (event) => {
      if (!isEditable(document.activeElement)) return;
      if (keepsFocus(event.target)) return;
      dismissKeyboard();
    },
    { capture: true, passive: true }
  );

  document.addEventListener("keydown", handleReturnKey, { capture: true });

  // Leaving a screen should never leave the keyboard behind.
  window.addEventListener("popstate", dismissKeyboard);
  const { pushState } = window.history;
  window.history.pushState = function (...args: Parameters<History["pushState"]>) {
    dismissKeyboard();
    return pushState.apply(this, args);
  };

  // Keep the field you're typing in above the keyboard.
  document.addEventListener("focusin", (event) => {
    const el = event.target;
    if (!isEditable(el as Element)) return;
    window.setTimeout(() => {
      (el as HTMLElement).scrollIntoView({ block: "center", behavior: "smooth" });
    }, 300);
  });

  if (Capacitor.isNativePlatform()) void configureNativeKeyboard();
}

async function configureNativeKeyboard(): Promise<void> {
  try {
    const { Keyboard } = await import("@capacitor/keyboard");
    if (Capacitor.getPlatform() === "ios") {
      // Prev / Next / Done bar: the only way to close a number pad on iPhone.
      await Keyboard.setAccessoryBarVisible({ isVisible: true });
    }
  } catch {
    /* plugin missing in this build: web behaviour above still applies */
  }
}
