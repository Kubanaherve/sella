import { useCallback, useEffect, useState } from "react";
import { Bell } from "lucide-react";
import { EmptyState } from "@/components/EmptyState";
import { PageHeader } from "@/components/PageHeader";
import { useAppLanguage } from "@/i18n/useAppLanguage";
import { formatDateTime } from "@/lib/kinyarwanda";
import { ui } from "@/lib/uiLang";
import { useAuth } from "@/contexts/AuthContext";
import { getSupabase } from "@/integrations/supabase/client";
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
  useAppLanguage();
  const { mode, isAuthenticated } = useAuth();
  const [rows, setRows] = useState<NotifRow[]>([]);

  const load = useCallback(async () => {
    if (mode !== "cloud" || !isAuthenticated) return;
    const sb = getSupabase();
    const { data, error } = await sb
      .from("billing_notifications")
      .select("id, kind, title, body, read_at, created_at")
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) toast.error(error.message);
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

  return (
    <div className="sella-page">
      <PageHeader
        title={ui("Amakuru yo kwishyura", "Notifications")}
        subtitle={ui("Ubutumwa bwa subscription n'ubwishyu", "Plan and payment updates")}
        backTo="/more"
      />

      <main className="sella-page-body space-y-3">
        {rows.length === 0 && (
          <EmptyState
            icon={Bell}
            title={ui("Nta butumwa buhari", "No notifications yet")}
            description={ui(
              "Hano uzabona ubutumwa bwa subscription n'ubwishyu.",
              "Plan and payment updates will appear here."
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
