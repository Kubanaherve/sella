/**
 * What the Android back button does, in order:
 * 1. A screen that handles "back" itself (an in-page step) takes it.
 * 2. An open card, sheet or dialog closes.
 * 3. Other tabs go to Home; Home and the sign-in screen put the app away
 *    (never back to the sign-in screen after signing in).
 * 4. Anything else goes one page back.
 */
export const NATIVE_BACK_EVENT = "sella:native-back";

const HOME_PATHS = new Set(["/", "/app", "/dashboard", "/login", "/signup"]);
const TAB_PATHS = new Set(["/debts", "/sales", "/inventory", "/more"]);

export type BackAction = "handled" | "close-layer" | "home" | "minimize" | "history";

export function decideBack(path: string, hasOpenLayer: boolean, canGoBack: boolean): Exclude<BackAction, "handled"> {
  if (hasOpenLayer) return "close-layer";
  if (HOME_PATHS.has(path)) return "minimize";
  if (TAB_PATHS.has(path)) return "home";
  return canGoBack ? "history" : "home";
}

/** Tell the page about a back press; true if a screen took it (called preventDefault). */
export function offerBackToPage(): boolean {
  const ev = new Event(NATIVE_BACK_EVENT, { cancelable: true });
  window.dispatchEvent(ev);
  return ev.defaultPrevented;
}

export function openLayer(): Element | null {
  const layers = document.querySelectorAll('[role="dialog"], [role="alertdialog"], [data-vaul-drawer]');
  return layers.length ? layers[layers.length - 1] : null;
}

/** Close the top card or dialog the same way the Escape key does. */
export function closeTopLayer() {
  const target = (document.activeElement as HTMLElement | null) ?? document.body;
  target.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true }));
}
