/**
 * Finish shop setup for an owner who signed in with Google or Apple.
 *
 * The caller's JWT is the identity (verified by the provider and by Supabase
 * Auth); nothing about who they are is taken from the request body. The body
 * carries only the shop details, the same ones `register-shop` asks for. The
 * phone + PIN they choose also signs them in later, exactly like any owner.
 *
 *   POST { business_name, business_category?, owner_name, phone, pin }
 *   -> { ok, shop_code, profile }            (idempotent: a second call returns the shop)
 *   GET-style check: POST { check: true } -> { has_shop: boolean }
 */
import { corsHeaders, json } from "../_shared/cors.ts";
import { sellaSetPin } from "../_shared/pinAuth.ts";
import { normalizePhoneE164 } from "../_shared/phone.ts";
import { adminClient } from "../_shared/supabaseAdmin.ts";

const OAUTH_PROVIDERS = new Set(["google", "apple"]);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    if (!jwt) return json({ error: "Sign in first" }, 401);
    const sb = adminClient();
    const { data: userData, error: userErr } = await sb.auth.getUser(jwt);
    const user = userData?.user;
    if (userErr || !user) return json({ error: "Sign in first" }, 401);

    const providers: string[] = Array.isArray(user.app_metadata?.providers)
      ? (user.app_metadata.providers as string[])
      : [String(user.app_metadata?.provider || "")];
    if (!providers.some((p) => OAUTH_PROVIDERS.has(p))) {
      return json({ error: "This account was not created with Google or Apple" }, 403);
    }
    const email = String(user.email || "").trim().toLowerCase();
    if (!email) return json({ error: "Your Google or Apple account did not share an email address" }, 400);

    const { data: existing } = await sb.from("profiles").select("*").eq("user_id", user.id).maybeSingle();
    const body = await req.json().catch(() => ({}));
    if (body?.check) return json({ has_shop: Boolean(existing?.shop_code) });
    if (existing?.shop_code) return json({ ok: true, shop_code: existing.shop_code, profile: existing });

    const businessName = String(body.business_name || "").trim();
    const businessCategory =
      String(body.business_category || "general_merchandise")
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, "")
        .slice(0, 40) || "general_merchandise";
    const ownerName = String(body.owner_name || user.user_metadata?.full_name || user.user_metadata?.name || "").trim();
    const phone = normalizePhoneE164(String(body.phone || ""));
    const pin = String(body.pin || "").trim();

    if (businessName.length < 2) return json({ error: "Shop name is required" }, 400);
    if (!ownerName) return json({ error: "Owner name is required" }, 400);
    if (!phone) return json({ error: "Valid Rwanda phone is required" }, 400);
    if (!/^\d{4}$/.test(pin)) return json({ error: "PIN must be exactly 4 digits" }, 400);

    const { data: nameTaken } = await sb.from("profiles").select("business_name").ilike("business_name", businessName).limit(20);
    if ((nameTaken || []).some((p) => String(p.business_name).trim().toLowerCase() === businessName.toLowerCase())) {
      return json({ error: "This shop name is already taken. Choose another name.", code: "SHOP_NAME_TAKEN" }, 409);
    }
    const { data: phoneClash } = await sb.from("profiles").select("user_id").eq("phone_normalized", phone).maybeSingle();
    if (phoneClash && phoneClash.user_id !== user.id) {
      return json({ error: "This phone is already registered. Sign in with phone + PIN." }, 409);
    }
    const { data: emailClash } = await sb.from("profiles").select("user_id").eq("email_normalized", email).maybeSingle();
    if (emailClash && emailClash.user_id !== user.id) {
      return json({ error: "This email already has a Sella shop. Sign in with phone + PIN." }, 409);
    }

    const { data: codeRow } = await sb.rpc("generate_shop_code");
    const shopCode =
      (typeof codeRow === "string" && codeRow) || `SEL-${crypto.randomUUID().replace(/-/g, "").slice(0, 6).toUpperCase()}`;

    const profileRow = {
      user_id: user.id,
      business_name: businessName,
      business_category: businessCategory,
      owner_name: ownerName,
      phone,
      phone_normalized: phone,
      email,
      email_normalized: email,
      email_verified: true,
      shop_code: shopCode,
      updated_at: new Date().toISOString(),
    };
    const { data: profile, error: profErr } = await sb.from("profiles").upsert(profileRow, { onConflict: "user_id" }).select("*").single();
    if (profErr || !profile) throw profErr || new Error("Profile create failed");

    await sb.auth.admin.updateUserById(user.id, {
      user_metadata: { ...user.user_metadata, phone, phone_normalized: phone, business_name: businessName, owner_name: ownerName, pin_length: 4 },
    });

    await sb.from("user_subscriptions").upsert(
      {
        user_id: user.id,
        plan_tier: "trial",
        status: "trialing",
        trial_ends_at: new Date(Date.now() + 7 * 86400000).toISOString(),
        current_period_end: new Date(Date.now() + 7 * 86400000).toISOString(),
      },
      { onConflict: "user_id", ignoreDuplicates: true }
    );

    await sellaSetPin(sb, user.id, pin);

    return json({ ok: true, shop_code: profile.shop_code || shopCode, profile });
  } catch (e) {
    console.error("oauth-complete-shop", e);
    return json({ error: "Could not finish setting up your shop. Try again." }, 500);
  }
});
