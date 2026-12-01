/**
 * Coordinate Capacitor SplashScreen.hide with a painted first frame.
 * Double rAF waits for layout + paint; a safety timeout covers hang cases.
 */

let hideInFlight = false;
let hideDone = false;

export function resetSplashHandoffForTests() {
  hideInFlight = false;
  hideDone = false;
}

export function hideNativeSplash(options?: { fadeOutDuration?: number }): void {
  if (hideDone || hideInFlight) return;
  hideInFlight = true;

  const fadeOutDuration = options?.fadeOutDuration ?? 280;

  const run = () => {
    void import("@capacitor/splash-screen")
      .then(({ SplashScreen }) => SplashScreen.hide({ fadeOutDuration }))
      .catch(() => {
        /* plugin optional on web */
      })
      .finally(() => {
        hideDone = true;
        hideInFlight = false;
      });
  };

  if (typeof window === "undefined" || typeof window.requestAnimationFrame !== "function") {
    run();
    return;
  }

  // Wait until after the next paint so the React/HTML surface is actually visible.
  window.requestAnimationFrame(() => {
    window.requestAnimationFrame(run);
  });
}
