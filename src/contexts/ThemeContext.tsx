import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { BRAND } from "@/lib/brand";
import { applyNativeChrome } from "@/lib/nativeChrome";

export type AppAppearance = "light" | "dark";

/** Must match the inline restore script in index.html. */
export const APPEARANCE_STORAGE_KEY = "sella_appearance";
const STORAGE_KEY = APPEARANCE_STORAGE_KEY;

/** Obsidian-navy dark canvas and clean light canvas. */
export const SURFACE = { dark: "#040816", light: "#F3F6FB" } as const;

type ThemeContextValue = {
  appearance: AppAppearance;
  isDark: boolean;
  setAppearance: (next: AppAppearance) => void;
  toggleAppearance: () => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

/**
 * The owner's saved choice. No saved choice means light. The phone's system
 * theme is never used, and the choice survives reloads because index.html
 * applies it before React mounts.
 */
export function readStoredAppearance(): AppAppearance {
  try {
    return localStorage.getItem(STORAGE_KEY) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

export function applyAppearanceToDom(appearance: AppAppearance) {
  const root = document.documentElement;
  root.classList.toggle("dark", appearance === "dark");
  root.style.colorScheme = appearance;
  root.dataset.appearance = appearance;
  // index.html starts black to hide the white flash before JS. After boot,
  // paint the real light/dark canvas on html + #root so gutters match the app.
  const surface = appearance === "dark" ? SURFACE.dark : SURFACE.light;
  if (!root.classList.contains("sella-native-boot")) {
    root.style.backgroundColor = surface;
    if (typeof document !== "undefined") {
      document.body.style.backgroundColor = surface;
      const appRoot = document.getElementById("root");
      if (appRoot) appRoot.style.backgroundColor = surface;
    }
  }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta && !root.classList.contains("sella-native-boot")) {
    meta.setAttribute(
      "content",
      appearance === "dark" ? SURFACE.dark : BRAND.colors.blue
    );
  }
}

/** Call before React paint to avoid a wrong-theme flash. */
export function bootstrapAppearance() {
  applyAppearanceToDom(readStoredAppearance());
}

function syncNativeChrome(appearance: AppAppearance) {
  void applyNativeChrome(appearance);
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [appearance, setAppearanceState] = useState<AppAppearance>(() =>
    readStoredAppearance()
  );

  const setAppearance = useCallback((next: AppAppearance) => {
    setAppearanceState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* private mode: the choice still applies for this session */
    }
    applyAppearanceToDom(next);
    void syncNativeChrome(next);
  }, []);

  const toggleAppearance = useCallback(() => {
    setAppearance(appearance === "dark" ? "light" : "dark");
  }, [appearance, setAppearance]);

  useEffect(() => {
    applyAppearanceToDom(appearance);
    void syncNativeChrome(appearance);
  }, [appearance]);

  const value = useMemo(
    () => ({
      appearance,
      isDark: appearance === "dark",
      setAppearance,
      toggleAppearance,
    }),
    [appearance, setAppearance, toggleAppearance]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error("useTheme must be used within ThemeProvider");
  }
  return ctx;
}

/** Safe for brand components that may render outside provider during tests. */
export function useThemeOptional(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (ctx) return ctx;
  return {
    appearance: "light",
    isDark: false,
    setAppearance: () => undefined,
    toggleAppearance: () => undefined,
  };
}
