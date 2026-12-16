/**
 * Permanently delete the signed-in shop owner's account and business data.
 *
 * Requires the owner's PIN in the body (`{ pin }`), checked on the server with
 * the owner-PIN lockout (8 tries / 15 min). Staff (cashier) logins are refused:
 * the shop owner removes staff. Every delete is checked; the login is removed
 * only after all data is gone, so a failure can be retried.
 */
import { corsHeaders, json } from "../_shared/cors.ts";
import { ownerPinDeps } from "../_shared/pinAuth.ts";
import { adminClient } from "../_shared/supabaseAdmin.ts";
import { isStaffIdentity, ownerPinAttempt } from "../_shared/ownerPinGate.ts";
import {
  listAllPaths,
  removeInBatches,
  runDeletionSteps,
  USER_SCOPED_TABLES,
  type DeletionStep,
} from "../_shared/accountDeletion.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    if (!jwt) return json({ error: "Unauthorized" }, 401);

    let body: Record<string, unknown> = {};
    try {
      body = await req.json();
    } catch {
      /* empty body: PIN check below fails */
    }
    const pin = String(body.pin ?? "").trim();
    if (!/^\d{4}$/.test(pin)) return json({ error: "Enter your 4-digit PIN to delete the account" }, 400);

    const sb = adminClient();
    const { data: userData, error: userErr } = await sb.auth.getUser(jwt);
    if (userErr || !userData.user) return json({ error: "Unauthorized" }, 401);
    const user = userData.user;
    const userId = user.id;

    const { data: staffRow, error: staffErr } = await sb
      .from("shop_staff")
      .select("id")
      .eq("auth_user_id", userId)
      .limit(1)
      .maybeSingle();
    if (staffErr) throw staffErr;
    if (isStaffIdentity(user.app_metadata, Boolean(staffRow))) {
      return json({ error: "Staff accounts are removed by the shop owner." }, 403);
    }

    const gate = await ownerPinAttempt(userId, ownerPinDeps(sb, userId, pin));
    if (!gate.ok) {
      return json({ error: gate.error, retry_after_seconds: gate.retryAfterSeconds }, gate.status);
    }

    // Staff logins that belong to this shop (removed with it).
    const { data: ownedStaff, error: ownedErr } = await sb
      .from("shop_staff")
      .select("auth_user_id")
      .eq("owner_id", userId);
    if (ownedErr) throw ownedErr;
    const cashierAuthIds = [
      ...new Set(
        (ownedStaff || [])
          .map((row) => row.auth_user_id)
          .filter((id): id is string => typeof id === "string" && id.length > 0 && id !== userId)
      ),
    ];

    const steps: DeletionStep[] = [
      ...USER_SCOPED_TABLES.map((table) => ({
        label: table,
        run: () => sb.from(table).delete().eq("user_id", userId),
      })),
      {
        label: "marketplace_orders",
        run: async () => {
          const { data, error } = await sb.from("marketplace_orders").select("id").eq("user_id", userId);
          if (error) return { error };
          const ids = (data || []).map((r) => r.id);
          if (ids.length > 0) {
            const items = await sb.from("marketplace_order_items").delete().in("order_id", ids);
            if (items.error) return { error: items.error };
          }
          return sb.from("marketplace_orders").delete().eq("user_id", userId);
        },
      },
      {
        label: "receipts storage",
        run: async () => {
          const paths = await listAllPaths(userId, (offset, limit) =>
            sb.storage.from("receipts").list(userId, { offset, limit })
          );
          return removeInBatches(paths, (batch) => sb.storage.from("receipts").remove(batch));
        },
      },
      // An early migration gives every login a `workspaces` row whose foreign
      // key blocks deleting the login (ON DELETE RESTRICT). Its child rows cascade.
      ...[...cashierAuthIds, userId].map((id) => ({
        label: `workspaces ${id === userId ? "owner" : "staff"}`,
        run: () => sb.from("workspaces").delete().eq("owner_id", id),
      })),
      ...cashierAuthIds.map((id) => ({
        label: "staff login",
        run: () => sb.auth.admin.deleteUser(id),
      })),
      {
        label: "shop_staff",
        run: () => sb.from("shop_staff").delete().eq("owner_id", userId),
      },
      { label: "profiles", run: () => sb.from("profiles").delete().eq("user_id", userId) },
    ];

    const result = await runDeletionSteps(steps);
    if (!result.ok) {
      return json(
        {
          error: "Deletion did not finish. Nothing more was removed after the failed step; please try again.",
          failed_step: result.failed,
        },
        500
      );
    }

    const { error: delErr } = await sb.auth.admin.deleteUser(userId);
    if (delErr) {
      console.error("owner login delete failed", delErr);
      return json({ error: "Your data was deleted but the login could not be removed. Please try again." }, 500);
    }

    return json({ success: true, message: "Account and all data deleted" });
  } catch (e) {
    console.error("delete-account", e);
    return json({ error: "Delete failed. Please try again." }, 500);
  }
});
