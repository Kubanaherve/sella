import { useLayoutEffect, useState, type ReactNode } from "react";
import { Capacitor } from "@capacitor/core";
import { LanguageWelcome } from "@/components/LanguageWelcome";
import { hasChosenAppLanguage } from "@/lib/appLanguage";
import { applyNativeChrome } from "@/lib/nativeChrome";
import { hideNativeSplash } from "@/lib/splashHandoff";

type Props = {
  children: ReactNode;
};

/**
 * Android-only handoff from the native splash into the first screen.
 * First launch shows Kinyarwanda / English immediately. Later launches
 * reveal the app. Web and iOS are unchanged.
 */
export function NativeLaunch({ children }: Props) {
  const android = Capacitor.getPlatform() === "android";
  const [chosen, setChosen] = useState(() => hasChosenAppLanguage());
  const [handoff, setHandoff] = useState(false);
  const [settled, setSettled] = useState(false);

  useLayoutEffect(() => {
    if (!android) return;
    const root = document.documentElement;
    root.classList.add("sella-native-boot", "sella-revealed");

    // Hide after the first screen has laid out and painted (double rAF inside helper).
    const hide = window.setTimeout(() => hideNativeSplash({ fadeOutDuration: 280 }), 0);
    const settle = window.setTimeout(() => setSettled(true), 560);
    return () => {
      window.clearTimeout(hide);
      window.clearTimeout(settle);
    };
  }, [android]);

  useLayoutEffect(() => {
    if (!android) return;
    const root = document.documentElement;
    if (chosen) root.classList.remove("sella-launch-dark");
    else root.classList.add("sella-launch-dark");
    void applyNativeChrome("light");
  }, [android, chosen]);

  if (!android) return <>{children}</>;

  return (
    <div className="sella-launch-enter bg-black">
      <div
        className={`sella-launch-enter__stage${settled ? " sella-launch-enter__stage--settled" : ""}`}
        onAnimationEnd={(event) => {
          if (event.target === event.currentTarget) setSettled(true);
        }}
      >
        {chosen ? (
          <div className={handoff ? "sella-launch-handoff" : undefined}>{children}</div>
        ) : (
          <LanguageWelcome
            onChoose={() => {
              setHandoff(true);
              setChosen(true);
            }}
          />
        )}
      </div>
    </div>
  );
}
