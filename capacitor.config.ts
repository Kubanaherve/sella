import type { CapacitorConfig } from "@capacitor/cli";

// Live reload for simulator work: `CAP_SERVER_URL=http://localhost:8093 npx cap copy ios`.
// Unset (every release build), the app loads its bundled dist/ as before.
const liveReloadUrl = process.env.CAP_SERVER_URL;

const config: CapacitorConfig = {
  appId: "com.sella.app",
  appName: "Sella",
  webDir: "dist",
  server: liveReloadUrl
    ? { url: liveReloadUrl, cleartext: true, androidScheme: "https" }
    : {
        androidScheme: "https",
        cleartext: false,
      },
  ios: {
    // Let CSS env(safe-area-*) + our floor own insets (avoid double native padding).
    contentInset: "never",
  },
  plugins: {
    SplashScreen: {
      // Must be > 0 or Capacitor skips SplashScreen.installSplashScreen()
      // and the Android 12 splash cannot fade out.
      launchShowDuration: 500,
      launchAutoHide: false,
      launchFadeOutDuration: 480,
      backgroundColor: "#000000",
      showSpinner: false,
      androidScaleType: "CENTER",
      splashFullScreen: false,
      splashImmersive: false,
    },
    StatusBar: {
      // Light icons on the black launch surface. The app switches this
      // once the light UI is actually on screen.
      style: "DARK",
      backgroundColor: "#000000",
      overlaysWebView: true,
    },
    Keyboard: {
      resize: "body",
    },
  },
};

export default config;
