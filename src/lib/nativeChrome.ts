import { Capacitor } from "@capacitor/core";
import { BRAND } from "@/lib/brand";

type SellaChrome = {
  setLightIcons: (lightIcons: boolean) => void;
};

let chromeEpoch = 0;

function chromeBridge(): SellaChrome | null {
  if (typeof window === "undefined") return null;
  const bridge = (window as Window & { SellaChrome?: SellaChrome }).SellaChrome;
  return bridge ?? null;
}

/**
 * Status and navigation icons follow the surface actually on screen.
 * Android launch stays black until `sella-launch-dark` is removed.
 * `Style.Dark` means light status-bar text (for a dark surface).
 */
export async function applyNativeChrome(appearance: "light" | "dark"): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  const android = Capacitor.getPlatform() === "android";
  const epoch = ++chromeEpoch;

  try {
    const { StatusBar, Style } = await import("@capacitor/status-bar");
    if (epoch !== chromeEpoch) return;
    const launchDark =
      android && document.documentElement.classList.contains("sella-launch-dark");
    const darkSurface = appearance === "dark" || launchDark;
    await StatusBar.setOverlaysWebView({ overlay: true });
    if (epoch !== chromeEpoch) return;
    await StatusBar.setStyle({ style: darkSurface ? Style.Dark : Style.Light });
    if (android) {
      await StatusBar.setBackgroundColor({ color: "#000000" });
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute("content", darkSurface ? "#000000" : "#FAFAFA");
    } else {
      await StatusBar.setBackgroundColor({
        color: appearance === "dark" ? BRAND.colors.ink : BRAND.colors.blueDeep,
      });
    }
    if (!android || epoch !== chromeEpoch) return;
    chromeBridge()?.setLightIcons(darkSurface);
  } catch {
    /* plugin optional on web */
  }
}
