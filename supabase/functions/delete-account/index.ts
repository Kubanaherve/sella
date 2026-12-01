import { corsHeaders, json } from "../_shared/cors.ts";
import { adminClient } from "../_shared/supabaseAdmin.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const authHeader = req.headers.get("Authorization") || "";
    const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
    const anon = Deno.env.get("SUPABASE_ANON_KEY") || "";
    const userClient = createClient(supabaseUrl, anon, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData } = await userClient.auth.getUser();
    if (!userData.user) return json({ error: "Unauthorized" }, 401);

    const userId = userData.user.id;
    const sb = adminClient();

    const userScopedTables = [
      "debt_items",
      "payments",
      "sales",
      "debts",
      "clients",
      "inventory_items",
      "app_settings",
      "subscription_payments",
      "user_subscriptions",
      "devices",
      "billing_notifications",
      "sale_refunds",
      "financial_audit_log",
      "profiles",
    ];

    for (const table of userScopedTables) {
      await sb.from(table).delete().eq("user_id", userId);
    }

    const { data: orderRows } = await sb
      .from("marketplace_orders")
      .select("id")
      .eq("user_id", userId);
    const orderIds = (orderRows || []).map((r) => r.id);
    if (orderIds.length > 0) {
      await sb.from("marketplace_order_items").delete().in("order_id", orderIds);
    }
    await sb.from("marketplace_orders").delete().eq("user_id", userId);

    const { data: ownedStaff } = await sb
      .from("shop_staff")
      .select("auth_user_id")
      .eq("owner_id", userId);
    const cashierAuthIds = [
      ...new Set(
        (ownedStaff || [])
          .map((row) => row.auth_user_id)
          .filter((id): id is string => typeof id === "string" && id.length > 0 && id !== userId)
      ),
    ];
    for (const cashierAuthId of cashierAuthIds) {
      const { error: cashierDelErr } = await sb.auth.admin.deleteUser(cashierAuthId);
      if (cashierDelErr) {
        console.warn("cashier auth delete failed", cashierAuthId, cashierDelErr);
      }
    }

    await sb.from("shop_staff").delete().eq("owner_id", userId);

    // storage receipts
    try {
      const { data: files } = await sb.storage.from("receipts").list(userId);
      if (files?.length) {
        await sb.storage
          .from("receipts")
          .remove(files.map((f) => `${userId}/${f.name}`));
      }
    } catch (e) {
      console.warn("receipt cleanup", e);
    }

    const { error: delErr } = await sb.auth.admin.deleteUser(userId);
    if (delErr) throw delErr;

    return json({ success: true, message: "Account and all data deleted" });
  } catch (e) {
    console.error(e);
    return json({ error: e instanceof Error ? e.message : "Delete failed" }, 500);
  }
});
