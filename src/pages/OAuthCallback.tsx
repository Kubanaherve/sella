/**
 * Return point after Google / Apple sign-in (/auth/callback).
 * An existing shop goes straight to the dashboard; a new owner names the shop
 * and chooses the phone + PIN that also sign them in later.
 */
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { getSupabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { setAppUnlocked } from "@/lib/appUnlock";
import { normalizePhoneE164 } from "@/lib/phone";
import { saveRememberedAccount } from "@/lib/rememberedAccounts";
import { parseEdgeError } from "@/lib/edgeError";
import { parseOAuthCallback } from "@/lib/oauth";
import { BUSINESS_CATEGORIES } from "@/lib/businessCategories";
import { ui } from "@/lib/uiLang";

type Phase = { kind: "checking" } | { kind: "form" } | { kind: "error"; message: string };

const field =
  "w-full min-h-12 rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-[15px] text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-deep dark:border-slate-700 dark:bg-slate-800 dark:text-white";

export default function OAuthCallbackPage() {
  const navigate = useNavigate();
  const { refreshProfile } = useAuth();
  const [phase, setPhase] = useState<Phase>({ kind: "checking" });
  const [email, setEmail] = useState<string>("");
  const [shop, setShop] = useState("");
  const [category, setCategory] = useState("general_merchandise");
  const [owner, setOwner] = useState("");
  const [phone, setPhone] = useState("");
  const [pin, setPin] = useState("");
  const [pin2, setPin2] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const finish = async (p: { phone?: string | null; business_name?: string | null; owner_name?: string | null; shop_code?: string | null }) => {
    setAppUnlocked(true);
    if (p.phone) {
      saveRememberedAccount({
        phone: p.phone,
        displayName: p.owner_name || p.business_name || "",
        shopName: p.business_name || "",
        shopCode: p.shop_code || undefined,
        pinLength: 4,
        role: "owner",
      });
    }
    await refreshProfile();
    navigate("/dashboard", { replace: true });
  };

  useEffect(() => {
    let alive = true;
    void (async () => {
      const sb = getSupabase();
      const fromUrl = parseOAuthCallback(window.location.href);
      if (fromUrl.error) {
        setPhase({ kind: "error", message: fromUrl.error });
        return;
      }
      if (fromUrl.code) await sb.auth.exchangeCodeForSession(fromUrl.code).catch(() => undefined);
      const { data } = await sb.auth.getSession();
      const user = data.session?.user;
      if (!alive) return;
      if (!user) {
        setPhase({ kind: "error", message: ui("Kwinjira ntibyarangiye. Ongera ugerageze.", "Sign-in did not finish. Please try again.") });
        return;
      }
      setAppUnlocked(true);
      setEmail(user.email ?? "");
      const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
      setOwner(String(meta.full_name || meta.name || ""));
      const { data: check, error } = await sb.functions.invoke("oauth-complete-shop", { body: { check: true } });
      if (!alive) return;
      if (error) {
        const parsed = await parseEdgeError(error, ui("Ntibyakunze", "Something went wrong"));
        setPhase({ kind: "error", message: parsed.message });
        return;
      }
      if (check?.has_shop) {
        const { data: prof } = await sb.from("profiles").select("phone, business_name, owner_name, shop_code").eq("user_id", user.id).maybeSingle();
        await finish(prof ?? {});
        return;
      }
      setPhase({ kind: "form" });
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const cleanPhone = normalizePhoneE164(phone);
    if (shop.trim().length < 2) return setFormError(ui("Andika izina ry'iduka", "Enter your shop name"));
    if (!owner.trim()) return setFormError(ui("Andika izina ryawe", "Enter your name"));
    if (!cleanPhone) return setFormError(ui("Andika telefone yo mu Rwanda", "Enter a Rwanda phone number"));
    if (!/^\d{4}$/.test(pin)) return setFormError(ui("PIN igomba kuba imibare 4", "The PIN must be 4 digits"));
    if (pin !== pin2) return setFormError(ui("PIN ntizihura", "The PINs do not match"));
    setSaving(true);
    try {
      const { data, error } = await getSupabase().functions.invoke("oauth-complete-shop", {
        body: { business_name: shop.trim(), business_category: category, owner_name: owner.trim(), phone: cleanPhone, pin },
      });
      if (error) throw new Error((await parseEdgeError(error, ui("Ntibyakunze", "Could not create the shop"))).message);
      if (data?.error) throw new Error(String(data.error));
      await finish({ phone: cleanPhone, business_name: shop.trim(), owner_name: owner.trim(), shop_code: data?.shop_code });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const cancel = async () => {
    await getSupabase().auth.signOut({ scope: "local" }).catch(() => undefined);
    setAppUnlocked(false);
    navigate("/signup", { replace: true });
  };

  return (
    <main className="mx-auto flex min-h-[100dvh] max-w-md flex-col justify-center px-5 py-10">
      {phase.kind === "checking" ? (
        <div className="flex flex-col items-center gap-3 text-slate-500" role="status">
          <Loader2 className="animate-spin text-brand-deep" />
          {ui("Birimo kwinjira…", "Signing you in…")}
        </div>
      ) : phase.kind === "error" ? (
        <div className="space-y-4 text-center">
          <h1 className="text-xl font-bold">{ui("Kwinjira ntibyakunze", "Sign-in failed")}</h1>
          <p className="text-sm text-slate-500">{phase.message}</p>
          <button type="button" onClick={() => void cancel()} className="sella-btn-confirm w-full">
            {ui("Subira inyuma", "Back to sign up")}
          </button>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">{ui("Fungura iduka ryawe", "Set up your shop")}</h1>
            <p className="mt-1 text-sm text-slate-500">
              {email ? `${ui("Winjiye nka", "Signed in as")} ${email}. ` : ""}
              {ui("Telefone na PIN uhitamo nabyo bizajya bikwinjiza.", "The phone and PIN you choose also sign you in on any device.")}
            </p>
          </div>
          <label className="block space-y-1.5 text-sm font-medium">
            <span>{ui("Izina ry'iduka", "Shop name")}</span>
            <input className={field} value={shop} onChange={(e) => setShop(e.target.value)} autoComplete="organization" maxLength={80} />
          </label>
          <label className="block space-y-1.5 text-sm font-medium">
            <span>{ui("Ubwoko bw'ubucuruzi", "Business type")}</span>
            <select className={field} value={category} onChange={(e) => setCategory(e.target.value)}>
              {BUSINESS_CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {ui(c.rw, c.en)}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1.5 text-sm font-medium">
            <span>{ui("Izina ryawe", "Your name")}</span>
            <input className={field} value={owner} onChange={(e) => setOwner(e.target.value)} autoComplete="name" maxLength={80} />
          </label>
          <label className="block space-y-1.5 text-sm font-medium">
            <span>{ui("Telefone", "Phone")}</span>
            <input className={field} value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" autoComplete="tel" placeholder="078 000 0000" />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1.5 text-sm font-medium">
              <span>PIN</span>
              <input className={field} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))} inputMode="numeric" type="password" autoComplete="new-password" />
            </label>
            <label className="block space-y-1.5 text-sm font-medium">
              <span>{ui("Subiramo PIN", "Repeat PIN")}</span>
              <input className={field} value={pin2} onChange={(e) => setPin2(e.target.value.replace(/\D/g, "").slice(0, 4))} inputMode="numeric" type="password" autoComplete="new-password" />
            </label>
          </div>
          {formError ? (
            <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300">
              {formError}
            </p>
          ) : null}
          <button type="submit" disabled={saving} className="sella-btn-confirm w-full">
            {saving ? <Loader2 size={18} className="animate-spin" /> : null}
            {ui("Fungura iduka · iminsi 7 y'igerageza", "Create shop · 7-day free trial")}
          </button>
          <button type="button" onClick={() => void cancel()} className="w-full py-2 text-sm text-slate-500">
            {ui("Koresha indi konti", "Use another account")}
          </button>
        </form>
      )}
    </main>
  );
}
