/**
 * Google / Apple sign-in through Supabase Auth.
 *
 * Buttons appear only when the provider is switched on for this build
 * (VITE_AUTH_GOOGLE_ENABLED / VITE_AUTH_APPLE_ENABLED = "true") AND configured
 * in the Supabase dashboard; a button that fails at the provider gets an app
 * rejected faster than no button. On iOS, Google is offered only together
 * with Apple (App Store Review Guideline 4.8).
 *
 * Web: the browser goes to the provider and back to /auth/callback, where
 * supabase-js reads the tokens from the URL. Native (Android / iOS): the
 * provider page opens in the system browser (Google refuses embedded web
 * views) and returns through the deep link `com.sella.app://auth-callback`.
 */
import { Capacitor } from "@capacitor/core";
import { getSupabase, hasSupabaseConfig, isCloudMode } from "@/integrations/supabase/client";
import { setAppUnlocked } from "@/lib/appUnlock";

export type OAuthProvider = "google" | "apple";

export const NATIVE_OAUTH_REDIRECT = "com.sella.app://auth-callback";

function flag(name: string): boolean {
  return String((import.meta.env as Record<string, string | undefined>)[name] ?? "").trim() === "true";
}

/**
 * Development only: show both buttons to check how they look before the
 * providers are set up (localStorage "sella_oauth_preview" = "1"). Tapping
 * one then explains it is not switched on yet. Never active in a release build.
 */
export function isOAuthPreview(): boolean {
  try {
    return Boolean(import.meta.env.DEV) && localStorage.getItem("sella_oauth_preview") === "1";
  } catch {
    return false;
  }
}

export function enabledOAuthProviders(): OAuthProvider[] {
  if (isOAuthPreview()) return ["apple", "google"];
  if (!isCloudMode() || !hasSupabaseConfig()) return [];
  const google = flag("VITE_AUTH_GOOGLE_ENABLED");
  const apple = flag("VITE_AUTH_APPLE_ENABLED");
  const ios = Capacitor.getPlatform() === "ios";
  const out: OAuthProvider[] = [];
  if (apple) out.push("apple");
  if (google && (!ios || apple)) out.push("google");
  return out;
}

export function webRedirectUrl(): string {
  return `${window.location.origin}/auth/callback`;
}

export async function startOAuth(provider: OAuthProvider): Promise<void> {
  const sb = getSupabase();
  // The session survives the round trip only in an unlocked app (see AuthContext boot).
  setAppUnlocked(true);
  const native = Capacitor.isNativePlatform();
  const { data, error } = await sb.auth.signInWithOAuth({
    provider,
    options: {
      redirectTo: native ? NATIVE_OAUTH_REDIRECT : webRedirectUrl(),
      skipBrowserRedirect: native,
      scopes: provider === "apple" ? "name email" : undefined,
    },
  });
  if (error) {
    setAppUnlocked(false);
    throw error;
  }
  if (native && data?.url) {
    const { Browser } = await import("@capacitor/browser");
    await Browser.open({ url: data.url, presentationStyle: "popover" });
  }
}

/** Tokens or an error from a callback URL (hash for the implicit flow, query for errors / PKCE code). */
export function parseOAuthCallback(url: string): {
  accessToken: string | null;
  refreshToken: string | null;
  code: string | null;
  error: string | null;
} {
  const u = new URL(url.replace(/^com\.sella\.app:\/\//, "https://callback.local/"));
  const hash = new URLSearchParams(u.hash.replace(/^#/, ""));
  const q = u.searchParams;
  const pick = (k: string) => hash.get(k) ?? q.get(k);
  return {
    accessToken: pick("access_token"),
    refreshToken: pick("refresh_token"),
    code: q.get("code"),
    error: pick("error_description") ?? pick("error"),
  };
}

/** Native only: finish the sign-in when the deep link comes back. Call once at start-up. */
export async function installNativeOAuthListener(onDone: (ok: boolean, error?: string) => void): Promise<() => void> {
  if (!Capacitor.isNativePlatform()) return () => {};
  const { App } = await import("@capacitor/app");
  const handle = await App.addListener("appUrlOpen", async ({ url }) => {
    if (!url.startsWith(NATIVE_OAUTH_REDIRECT)) return;
    try {
      const { Browser } = await import("@capacitor/browser");
      await Browser.close().catch(() => undefined);
    } catch {
      /* iOS closes it itself */
    }
    const p = parseOAuthCallback(url);
    if (p.error) return onDone(false, p.error);
    const sb = getSupabase();
    try {
      if (p.accessToken && p.refreshToken) {
        const { error } = await sb.auth.setSession({ access_token: p.accessToken, refresh_token: p.refreshToken });
        if (error) throw error;
      } else if (p.code) {
        const { error } = await sb.auth.exchangeCodeForSession(p.code);
        if (error) throw error;
      } else {
        throw new Error("Sign-in was cancelled");
      }
      setAppUnlocked(true);
      onDone(true);
    } catch (e) {
      onDone(false, e instanceof Error ? e.message : String(e));
    }
  });
  return () => void handle.remove();
}
