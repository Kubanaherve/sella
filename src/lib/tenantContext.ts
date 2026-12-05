import type { User } from "@supabase/supabase-js";
import { getSupabase } from "@/integrations/supabase/client";
import { resolveTenantOwner } from "@/lib/tenantAccess";
import { isNetworkFailure } from "@/lib/network";

type Cached = { actorId: string; ownerId: string };

let cached: Cached | null = null;

export function clearTenantContext() {
  cached = null;
}

/**
 * Prefer live auth (`getUser`). When the network blips (common on iPhone / Capacitor),
 * fall back to the on-device session so stock writes still work offline-ish.
 */
async function resolveAuthUser(): Promise<User> {
  const sb = getSupabase();
  try {
    const { data, error } = await sb.auth.getUser();
    if (!error && data.user) return data.user;
    if (error && !isNetworkFailure(error)) {
      throw new Error("Not signed in");
    }
  } catch (err) {
    if (!isNetworkFailure(err) && !(err instanceof Error && err.message === "Not signed in")) {
      // Unexpected non-network failure — still try local session below.
    } else if (err instanceof Error && err.message === "Not signed in") {
      throw err;
    }
  }

  const { data: sessionData } = await sb.auth.getSession();
  if (sessionData.session?.user) return sessionData.session.user;
  throw new Error("Not signed in");
}

/** Owner id that shop rows are stored under. Fails closed for a cashier if the server mapping is missing. */
export async function tenantOwnerId(): Promise<string> {
  const sb = getSupabase();
  const user = await resolveAuthUser();
  const actorId = user.id;
  if (cached?.actorId === actorId) return cached.ownerId;

  const rpc = await sb.rpc("sella_tenant_owner_id");
  const missing =
    !!rpc.error &&
    /could not find the function|schema cache|PGRST202/i.test(rpc.error.message || "");
  if (rpc.error && !missing) throw new Error(rpc.error.message);
  const appMeta = user.app_metadata as { role?: unknown } | undefined;
  const resolved = resolveTenantOwner({
    actorId,
    rpcOwnerId: missing ? null : (rpc.data as string | null),
    rpcMissing: missing,
    metadataRole:
      typeof user.user_metadata?.role === "string" ? user.user_metadata.role : null,
    appRole: typeof appMeta?.role === "string" ? appMeta.role : null,
    email: user.email ?? null,
  });
  if (resolved.ok === false) {
    if (resolved.reason === "cashier-server-not-ready") {
      throw new Error("Cashier access is not enabled on the server yet");
    }
    throw new Error("No shop access");
  }
  cached = { actorId, ownerId: resolved.ownerId };
  return resolved.ownerId;
}
