import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { Capacitor } from "@capacitor/core";
import { initSafeAreaChrome } from "./lib/safeArea";
import { bootstrapAppearance } from "./contexts/ThemeContext";
import { applyDocumentLanguage, getAppLanguage } from "./lib/appLanguage";
import { applyNativeChrome } from "./lib/nativeChrome";
import { hideNativeSplash } from "./lib/splashHandoff";
import { LAUNCH } from "./lib/launchBrand";
import { installKeyboardBehavior } from "./lib/keyboardBehavior";
import { installGlobalErrorHandlers } from "./lib/appErrors";

// Synchronously apply language and direction attributes (e.g. dir="rtl" for Arabic)
applyDocumentLanguage(getAppLanguage());

// Automatically pass Accept-Language: {lang} on all API and fetch requests
if (typeof window !== "undefined") {
  const originalFetch = window.fetch;
  window.fetch = function (input: RequestInfo | URL, init?: RequestInit) {
    const lang = getAppLanguage();
    const headers = new Headers(init?.headers);
    if (!headers.has("Accept-Language")) {
      headers.set("Accept-Language", lang);
    }
    return originalFetch.call(this, input, { ...init, headers });
  };
}

// Failures nothing else caught: reload after an update, tell about lost internet.
installGlobalErrorHandlers();

// Keyboard closes on outside taps, Return, screen changes; iOS gets a Done bar.
installKeyboardBehavior();

// Manual theme only — apply stored light/dark before paint (never phone system).
bootstrapAppearance();

// Apply before first paint so headers never sit under the notch.
initSafeAreaChrome();

async function initNativeChrome() {
  if (!Capacitor.isNativePlatform()) return;
  const android = Capacitor.getPlatform() === "android";
  const ios = Capacitor.getPlatform() === "ios";
  if (android) {
    const root = document.documentElement;
    root.classList.add("sella-native-boot", "sella-launch-dark");
    root.style.backgroundColor = LAUNCH.background;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", LAUNCH.background);
  }
  try {
    await applyNativeChrome("light");
    initSafeAreaChrome();
  } catch {
    /* plugin optional in web */
  }
  try {
    if (android) {
      // NativeLaunch hides after first paint. Safety net if that handoff never runs.
      window.setTimeout(() => {
        document.documentElement.classList.add("sella-revealed");
        hideNativeSplash({ fadeOutDuration: 280 });
      }, 2400);
      return;
    }
    if (ios) {
      // Wait for React's first paint, then fade the Cap splash into the black launch surface.
      window.setTimeout(() => {
        hideNativeSplash({ fadeOutDuration: 280 });
      }, 200);
    }
  } catch {
    /* ignore */
  }
}

void initNativeChrome();

createRoot(document.getElementById("root")!).render(<App />);
