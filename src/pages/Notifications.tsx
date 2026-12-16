import { useCallback, useEffect, useState } from "react";
import { notify } from "@/lib/notify";
import { Bell, BellRing } from "lucide-react";
import { Capacitor } from "@capacitor/core";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/EmptyState";
import { PageHeader } from "@/components/PageHeader";
import { useAppLanguage } from "@/i18n/useAppLanguage";
import { formatDateTime } from "@/lib/kinyarwanda";
import { ui } from "@/lib/uiLang";
import { useAuth } from "@/contexts/AuthContext";
import { getSupabase } from "@/integrations/supabase/client";
import { registerPushDevice } from "@/services/pushNotifications";
import { toast } from "sonner";

interface NotifRow {
  id: string;
  kind: string;
  title: string;
  body: string | null;
  read_at: string | null;
  created_at: string;
}

const NotificationsPage = () => {
  const rw = useAppLanguage() === "rw";
  const tx = (en: string, kin: string) => (rw ? kin : en);
  const { mode, isAuthenticated } = useAuth();
  const [rows, setRows] = useState<NotifRow[]>([]);
  const [pushMsg, setPushMsg] = useState("");
  // Push registration only works inside the Android / iOS app.
  const canPush = Capacitor.isNativePlatform();

  const load = useCallback(async () => {
    if (mode !== "cloud" || !isAuthenticated) return;
    const sb = getSupabase();
    const { data, error } = await sb
      .from("billing_notifications")
      .select("id, kind, title, body, read_at, created_at")
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) notify.fromError(error, ui("Imenyesha ntiryabonetse", "Could not load notifications"));
    else setRows((data as NotifRow[]) || []);
  }, [mode, isAuthenticated]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (mode !== "cloud" || !isAuthenticated) return;
    const sb = getSupabase();
    const channel = sb
      .channel("sella-billing-notifs")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "billing_notifications" },
        () => {
          void load();
        }
      )
      .subscribe();
    return () => {
      void sb.removeChannel(channel);
    };
  }, [mode, isAuthenticated, load]);

  const markRead = async (id: string) => {
    const sb = getSupabase();
    await sb
      .from("billing_notifications")
      .update({ read_at: new Date().toISOString() })
      .eq("id", id);
    await load();
  };

  const enablePush = async () => {
    const res = await registerPushDevice();
    if (res.ok) {
      setPushMsg(tx("This phone will now receive alerts.", "Iyi telefone izajya yakira imenyesha."));
      toast.success(tx("Alerts turned on", "Imenyesha ryafunguwe"));
      return;
    }
    // Technical reasons go to the console, never to the shopkeeper.
    console.warn("[push]", res.reason);
    const denied = res.reason === "permission denied";
    const msg = denied
      ? tx("Alerts are blocked. Allow notifications for Sella in your phone settings.", "Imenyesha ryahagaritswe. Emera imenyesha rya Sella mu igenamiterere rya telefone.")
      : tx("Alerts are not available on this phone yet.", "Imenyesha ntiriraboneka kuri iyi telefone.");
    setPushMsg(msg);
    toast.message(msg);
  };

  return (
    <div className="sella-page">
      <PageHeader
        title={ui("Imenyesha", "Notifications")}
        subtitle={ui("Ubutumwa bw'ifatabuguzi n'ubwishyu", "Plan and payment updates")}
        backTo="/more"
      />

      <main className="sella-page-body space-y-3">
        {canPush && (
          <div className="glass-card p-4 space-y-3">
            <div className="flex items-start gap-3">
              <span className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                <BellRing size={18} />
              </span>
              <div>
                <p className="text-sm font-semibold">{tx("Alerts on this phone", "Imenyesha kuri iyi telefone")}</p>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {tx(
                    "Get told about payments, plan renewals and new marketplace orders.",
                    "Menya ubwishyu, kongera ifatabuguzi n'amakomande mashya."
                  )}
                </p>
              </div>
            </div>
            <Button variant="outline" className="w-full min-h-11" onClick={() => void enablePush()}>
              {tx("Turn on alerts", "Fungura imenyesha")}
            </Button>
            {pushMsg && <p className="text-xs text-muted-foreground">{pushMsg}</p>}
          </div>
        )}

        {rows.length === 0 && (
          <EmptyState
            icon={Bell}
            title={ui("Nta kintu gishya", "You're all caught up")}
            description={ui(
              "Kwemezwa kw'ubwishyu n'ibyibutsa by'ifatabuguzi bizagaragara hano.",
              "Payment confirmations and plan reminders will appear here."
            )}
          />
        )}

        {rows.map((n) => (
          <button
            key={n.id}
            type="button"
            onClick={() => void markRead(n.id)}
            className={`sella-list-card w-full space-y-1 p-3.5 text-left transition-opacity sm:p-4 ${
              n.read_at ? "opacity-70" : ""
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold text-foreground">{n.title}</p>
              {!n.read_at && <span className="h-2 w-2 shrink-0 rounded-full bg-primary" aria-label={ui("Ntirasomwa", "Unread")} />}
            </div>
            {n.body && <p className="text-xs leading-snug text-muted-foreground">{n.body}</p>}
            <p className="text-xs text-muted-foreground">{formatDateTime(n.created_at)}</p>
          </button>
        ))}
      </main>
    </div>
  );
};

export default NotificationsPage;
