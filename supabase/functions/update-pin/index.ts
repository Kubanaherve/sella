import { corsHeaders, json } from "../_shared/cors.ts";
import { ownerPinDeps, sellaIssueLoginPassword, sellaSetPin } from "../_shared/pinAuth.ts";
import { adminClient } from "../_shared/supabaseAdmin.ts";
import { ownerPinAttempt } from "../_shared/ownerPinGate.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const auth = req.headers.get("Authorization") || "";
    const jwt = auth.replace(/^Bearer\s+/i, "");
    if (!jwt) return json({ error: "Unauthorized" }, 401);

    const body = await req.json();
    const oldPin = String(body.old_pin || "").trim();
    const newPin = String(body.new_pin || "").trim();
    if (!/^\d{4}$/.test(oldPin) || !/^\d{4}$/.test(newPin)) {
      return json({ error: "PIN must be 4 digits" }, 400);
    }

    const sb = adminClient();
    const { data: userData, error: userErr } = await sb.auth.getUser(jwt);
    if (userErr || !userData.user) return json({ error: "Unauthorized" }, 401);

    const { data: profile, error: profErr } = await sb
      .from("profiles")
      .select("*")
      .eq("user_id", userData.user.id)
      .maybeSingle();
    if (profErr) throw profErr;
    if (!profile?.email || !profile.phone_normalized) {
      return json({ error: "Profile incomplete" }, 400);
    }

    // Same lockout as the owner-PIN check: 8 tries / 15 min, fail closed.
    const userId = userData.user.id;
    const gate = await ownerPinAttempt(userId, ownerPinDeps(sb, userId, oldPin));
    if (!gate.ok) {
      return json({ error: gate.error, retry_after_seconds: gate.retryAfterSeconds }, gate.status);
    }

    await sellaSetPin(sb, userData.user.id, newPin);
    await sellaIssueLoginPassword(sb, userData.user.id);

    return json({ success: true });
  } catch (e) {
    console.error(e);
    return json({ error: "Could not change the PIN. Please try again." }, 500);
  }
});
