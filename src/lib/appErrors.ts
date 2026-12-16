/**
 * Last line of defence for failures nothing else caught.
 * - A page file that fails to load (the app was updated while open, or the
 *   network dropped mid-load) reloads the app once instead of a broken screen.
 * - A network failure nobody handled tells the person, once, in their language.
 * - Everything is logged for diagnosis; nothing technical is shown to the person.
 */
import { toast } from "sonner";
import { isNetworkFailure } from "@/lib/network";
import { ui } from "@/lib/uiLang";

const RELOAD_KEY = "sella_chunk_reload_at";

export function isChunkLoadError(err: unknown): boolean {
  const msg = err instanceof Error ? `${err.name} ${err.message}` : String(err ?? "");
  return /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|ChunkLoadError|Unable to preload CSS/i.test(msg);
}

/** Reload once per minute at most, so a truly missing file cannot loop. */
export function reloadForNewVersion(): boolean {
  try {
    const last = Number(sessionStorage.getItem(RELOAD_KEY) || 0);
    if (Date.now() - last < 60_000) return false;
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  } catch {
    /* storage blocked: still try once */
  }
  window.location.reload();
  return true;
}

export function installGlobalErrorHandlers() {
  if (typeof window === "undefined") return;

  window.addEventListener("vite:preloadError", (e) => {
    if (reloadForNewVersion()) e.preventDefault();
  });

  window.addEventListener("unhandledrejection", (e) => {
    const reason = e.reason;
    if (isChunkLoadError(reason)) {
      reloadForNewVersion();
      return;
    }
    console.error("[unhandled]", reason);
    if (isNetworkFailure(reason)) {
      toast.error(ui("Nta interineti", "No internet connection"), {
        id: "global-network",
        description: ui("Reba interineti hanyuma wongere ugerageze.", "Check your connection and try again."),
      });
    }
  });

  window.addEventListener("error", (e) => {
    if (isChunkLoadError(e.error ?? e.message)) reloadForNewVersion();
  });
}
