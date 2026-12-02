/**
 * Push notification scaffolding (Capacitor + FCM).
 * Registers device tokens into `devices` when the Push plugin is available.
 * Does not fail the app if the plugin is not installed yet.
 */
import { Capacitor } from "@capacitor/core";
import { getSupabase } from "@/integrations/supabase/client";

export async function registerPushDevice(): Promise<{ ok: boolean; reason?: string }> {
  if (!Capacitor.isNativePlatform()) {
    return { ok: false, reason: "web — use browser Notification API later" };
  }

  try {
    // @vite-ignore — optional native plugin; keep production build working if omitted
    const mod = await import(
      /* @vite-ignore */ "@capacitor/push-notifications"
    ).catch(() => null);
    if (!mod?.PushNotifications) {
      return {
        ok: false,
        reason: "Install @capacitor/push-notifications@^8 and add FCM/APNs config",
      };
    }

    const { PushNotifications } = mod;
    const perm = await PushNotifications.requestPermissions();
    if (perm.receive !== "granted") {
      return { ok: false, reason: "permission denied" };
    }

    // Attach listeners before register(): the token event can fire as soon as
    // registration starts, and addListener resolves asynchronously.
    const handles: Array<{ remove: () => Promise<void> }> = [];
    let settled = false;
    let finish: (result: { ok: boolean; reason?: string }) => void = () => undefined;
    const done = new Promise<{ ok: boolean; reason?: string }>((resolve) => {
      finish = (result) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        for (const h of handles) void h.remove().catch(() => undefined);
        resolve(result);
      };
    });

    const timer = setTimeout(
      () => finish({ ok: false, reason: "timeout waiting for token" }),
      15000
    );

    handles.push(
      await PushNotifications.addListener("registration", async (token) => {
        try {
          const sb = getSupabase();
          const { data: userData } = await sb.auth.getUser();
          if (!userData.user) {
            finish({ ok: false, reason: "not signed in" });
            return;
          }
          const platform = Capacitor.getPlatform() === "ios" ? "ios" : "android";
          const { error } = await sb.from("devices").upsert(
            {
              user_id: userData.user.id,
              platform,
              push_token: token.value,
              last_seen_at: new Date().toISOString(),
            },
            { onConflict: "user_id,push_token" }
          );
          finish(error ? { ok: false, reason: error.message } : { ok: true });
        } catch (e) {
          finish({ ok: false, reason: e instanceof Error ? e.message : "register failed" });
        }
      })
    );
    handles.push(
      await PushNotifications.addListener("registrationError", (err) => {
        finish({ ok: false, reason: String(err?.error || "registrationError") });
      })
    );

    await PushNotifications.register();
    return await done;
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : "push unavailable" };
  }
}
