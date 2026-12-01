/**
 * Node/Vite middleware mirror of supabase/functions/_shared/pinAuth.ts
 */
import type { SupabaseClient } from "@supabase/supabase-js";

export type PinCheckResult = "ok" | "wrong" | "unset";

export function randomAuthBootstrapPassword(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function sellaCheckPin(
  admin: SupabaseClient,
  userId: string,
  pin: string
): Promise<PinCheckResult> {
  const { data, error } = await admin.rpc("sella_check_pin", {
    p_user_id: userId,
    p_pin: pin,
  });
  if (error) throw error;
  const result = String(data ?? "wrong");
  if (result === "ok" || result === "wrong" || result === "unset") return result;
  return "wrong";
}

export async function sellaSetPin(
  admin: SupabaseClient,
  userId: string,
  pin: string
): Promise<void> {
  const { error } = await admin.rpc("sella_set_pin", {
    p_user_id: userId,
    p_pin: pin,
  });
  if (error) throw error;
}

export async function sellaIssueLoginPassword(
  admin: SupabaseClient,
  userId: string
): Promise<string> {
  const { data, error } = await admin.rpc("sella_issue_login_password", {
    p_user_id: userId,
  });
  if (error || typeof data !== "string" || !data.trim()) {
    throw error ?? new Error("issue_login_password failed");
  }
  return data;
}

export async function signInAfterPinCheck(
  admin: SupabaseClient,
  anon: SupabaseClient,
  userId: string,
  email: string
) {
  const secret = await sellaIssueLoginPassword(admin, userId);
  const { data, error } = await anon.auth.signInWithPassword({
    email,
    password: secret,
  });
  if (error) throw error;
  return data;
}