/**
 * Server-side PIN verification and one-shot Auth passwords.
 * Requires migration 20261201110000_pin_credentials.sql on the database.
 */
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { sessionClient } from "./supabaseAdmin.ts";
import {
  OWNER_PIN_LOCK_SECONDS,
  OWNER_PIN_MAX_ATTEMPTS,
  OWNER_PIN_WINDOW_SECONDS,
  type OwnerPinDeps,
} from "./ownerPinGate.ts";

export type PinCheckResult = "ok" | "wrong" | "unset";

export function randomAuthBootstrapPassword(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function sellaCheckPin(
  sb: SupabaseClient,
  userId: string,
  pin: string
): Promise<PinCheckResult> {
  const { data, error } = await sb.rpc("sella_check_pin", {
    p_user_id: userId,
    p_pin: pin,
  });
  if (error) {
    console.error("sella_check_pin", error);
    throw new Error("pin_check_unavailable");
  }
  const result = String(data ?? "wrong");
  if (result === "ok" || result === "wrong" || result === "unset") return result;
  return "wrong";
}

/** Database calls for `ownerPinAttempt` (bucket `owner-pin:<uid>`, same as `verify_owner_pin`). */
export function ownerPinDeps(sb: SupabaseClient, userId: string, pin: string): OwnerPinDeps {
  return {
    rateLimit: async (bucket) => {
      const { data, error } = await sb.rpc("check_auth_rate_limit", {
        p_bucket: bucket,
        p_max_attempts: OWNER_PIN_MAX_ATTEMPTS,
        p_window_seconds: OWNER_PIN_WINDOW_SECONDS,
        p_lock_seconds: OWNER_PIN_LOCK_SECONDS,
      });
      if (error) throw error;
      const row = Array.isArray(data) ? data[0] : data;
      return { allowed: row?.allowed === true, retryAfterSeconds: row?.retry_after_seconds };
    },
    checkPin: () => sellaCheckPin(sb, userId, pin),
    clearRate: async (bucket) => {
      await sb.from("auth_rate_limits").delete().eq("bucket_key", bucket);
    },
  };
}

export async function sellaSetPin(
  sb: SupabaseClient,
  userId: string,
  pin: string
): Promise<void> {
  const { error } = await sb.rpc("sella_set_pin", {
    p_user_id: userId,
    p_pin: pin,
  });
  if (error) throw error;
}

export async function sellaIssueLoginPassword(
  sb: SupabaseClient,
  userId: string
): Promise<string> {
  const { data, error } = await sb.rpc("sella_issue_login_password", {
    p_user_id: userId,
  });
  if (error || typeof data !== "string" || !data.trim()) {
    throw error ?? new Error("issue_login_password failed");
  }
  return data;
}

export async function signInAfterPinCheck(
  sb: SupabaseClient,
  userId: string,
  email: string
) {
  const secret = await sellaIssueLoginPassword(sb, userId);
  const { data, error } = await sessionClient().auth.signInWithPassword({
    email,
    password: secret,
  });
  if (error) throw error;
  return data;
}

/** Revoke all refresh tokens using a fresh one-shot password (service role issues it). */
export async function revokeAllAuthSessions(
  sb: SupabaseClient,
  userId: string,
  email: string,
  fetchImpl: typeof fetch = fetch
): Promise<void> {
  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? Deno.env.get("SB_URL") ?? "";
  const apiKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  if (!supabaseUrl || !apiKey) throw new Error("session revoke failed");

  const secret = await sellaIssueLoginPassword(sb, userId);
  const base = supabaseUrl.replace(/\/$/, "");
  const headers = { apikey: apiKey, "Content-Type": "application/json" };
  const signed = await fetchImpl(`${base}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers,
    body: JSON.stringify({ email, password: secret }),
  });
  if (!signed.ok) throw new Error("session revoke failed");
  const body = (await signed.json()) as { access_token?: unknown };
  if (typeof body.access_token !== "string" || !body.access_token) {
    throw new Error("session revoke failed");
  }
  const logout = await fetchImpl(`${base}/auth/v1/logout?scope=global`, {
    method: "POST",
    headers: { apikey: apiKey, Authorization: `Bearer ${body.access_token}` },
  });
  if (!(logout.ok || logout.status === 204)) throw new Error("session revoke failed");
}