import { SocialSignInButtons } from "@/components/auth/SocialSignInButtons";
import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BrandMark } from "@/components/BrandMark";
import { useAuth } from "@/contexts/AuthContext";
import { getSupabase, hasSupabaseConfig, isCloudMode } from "@/integrations/supabase/client";
import { loginLocal } from "@/db/api";
import { normalizePhoneE164 } from "@/lib/phone";
import { setAppUnlocked } from "@/lib/appUnlock";
import { saveRememberedAccount } from "@/lib/rememberedAccounts";
import { normalizeShopCode, staffLoginWithPin } from "@/lib/staff";
import { planCashierSession } from "@/lib/cashierSession";
import { clearCashierMode, setCashierModeActive } from "@/lib/cashierMode";
import { parseEdgeError } from "@/lib/edgeError";
import { toast } from "sonner";
import { Lock, Phone, ArrowRight, Loader2, Store, ShieldCheck } from "lucide-react";
import { safeReturnPath } from "@/lib/checkoutIntent";
import { useAppLanguage } from "@/i18n/useAppLanguage";

export default function LoginPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const lang = useAppLanguage();
  const rw = lang === "rw";

  const { setSessionFromTokens, refreshProfile, mode } = useAuth();
  const cloud = mode === "cloud" && isCloudMode() && hasSupabaseConfig();
  const afterSignIn = (fallback = "/dashboard") =>
    navigate(safeReturnPath(searchParams.get("next")) || fallback);

  const [authMethod, setAuthMethod] = useState<"owner_pin" | "staff_pin">("owner_pin");
  const [phone, setPhone] = useState("");
  const [pin, setPin] = useState("");
  const [shopCode, setShopCode] = useState("");
  const [staffPhone, setStaffPhone] = useState("");
  const [staffPin, setStaffPin] = useState("");
  const [loading, setLoading] = useState(false);
  const [lockCountdown, setLockCountdown] = useState(0);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    if (lockCountdown <= 0) return;
    const t = window.setTimeout(() => setLockCountdown((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [lockCountdown]);

  const handleOwnerPinLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage("");

    const cleanPhone = normalizePhoneE164(phone) || phone.trim();
    const cleanPin = pin.trim();

    if (!cleanPhone || cleanPhone.length < 8) {
      setErrorMessage(
        rw ? "Andika nimero ya telefoni neza (urugero: 0788123456)" : "Enter a valid phone number (e.g., 0788123456)"
      );
      return;
    }
    if (!/^\d{4}$/.test(cleanPin)) {
      setErrorMessage(rw ? "Andika PIN yawe y'imibare 4" : "Enter your 4-digit PIN");
      return;
    }

    setLoading(true);
    try {
      if (!cloud) {
        const res = await loginLocal({ phone: cleanPhone, pin: cleanPin });
        if ("error" in res) throw new Error(res.error);
        clearCashierMode();
        setAppUnlocked(true);
        saveRememberedAccount({
          phone: res.profile.phone_normalized || cleanPhone,
          displayName: res.profile.owner_name || res.profile.display_name || res.profile.business_name || "Sella",
          shopName: res.profile.business_name || "Sella",
          shopCode: res.profile.shop_code || undefined,
          pinLength: 4,
          role: "owner",
        });
        await refreshProfile();
        toast.success(rw ? "Mwinjiye muri shop neza!" : "Signed in successfully");
        afterSignIn("/dashboard");
        return;
      }

      const sb = getSupabase();
      const { data, error } = await sb.functions.invoke("pin-login", {
        body: { phone: cleanPhone, pin: cleanPin },
      });

      if (error) {
        const parsed = await parseEdgeError(error, rw ? "Kwinjira ntibyakunze" : "Sign in failed");
        if (parsed.retryAfterSeconds) setLockCountdown(parsed.retryAfterSeconds);
        throw new Error(parsed.message);
      }

      if (data?.error) throw new Error(String(data.error));

      if (!data?.access_token || !data?.refresh_token) {
        throw new Error(rw ? "Seriveri ntiyatanze uburenganzira bwo kwinjira" : "Invalid authentication token received");
      }

      clearCashierMode();
      setAppUnlocked(true);
      await setSessionFromTokens(data.access_token, data.refresh_token);
      saveRememberedAccount({
        phone: cleanPhone,
        displayName: data?.shop?.owner_name || data?.shop?.business_name || "Sella",
        shopName: data?.shop?.business_name || "Sella",
        shopCode: data?.shop?.shop_code || undefined,
        pinLength: 4,
        role: "owner",
      });
      await refreshProfile();
      toast.success(rw ? "Mwinjiye muri shop neza!" : "Signed in successfully");
      afterSignIn("/dashboard");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Sign in failed";
      setErrorMessage(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleStaffPinLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage("");

    const cleanCode = normalizeShopCode(shopCode);
    const cleanPhone = normalizePhoneE164(staffPhone);
    const cleanPin = staffPin.trim();

    if (!cleanCode || cleanCode.length < 5) {
      setErrorMessage(rw ? "Andika Shop Code y'iduka (urugero: SEL-8421)" : "Enter a valid Shop Code (e.g., SEL-8421)");
      return;
    }
    if (!cleanPhone) {
      setErrorMessage(rw ? "Andika nimero ya telefoni y'umukozi neza" : "Enter a valid staff phone number");
      return;
    }
    if (!/^\d{4}$/.test(cleanPin)) {
      setErrorMessage(rw ? "Andika PIN y'imibare 4" : "Enter your 4-digit PIN");
      return;
    }

    setLoading(true);
    try {
      const result = await staffLoginWithPin({
        shopCode: cleanCode,
        phone: cleanPhone,
        pin: cleanPin,
      });

      const sessionPlan = planCashierSession(result);
      if (cloud && sessionPlan !== "apply-staff-session") {
        throw new Error(
          rw
            ? "Seriveri ntiyatanze uburenganzira bw'umukozi. Ongera ugerageze."
            : "Could not start cashier cloud session. Try again."
        );
      }

      if (sessionPlan === "apply-staff-session" && result.access_token && result.refresh_token) {
        await setSessionFromTokens(result.access_token, result.refresh_token);
      }
      setCashierModeActive(true);
      setAppUnlocked(true);
      await refreshProfile();
      toast.success(rw ? `Ikaze ${result.staff.name}!` : `Welcome, ${result.staff.name}!`);
      afterSignIn("/new-sale");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : rw ? "Kwinjira ntibyakunze" : "Staff sign in failed";
      setErrorMessage(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAFAFA] dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col justify-center py-12 sm:px-6 lg:px-8 selection:bg-brand-deep selection:text-white font-sans">
      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center space-y-2 px-4">
        <Link to="/" className="inline-flex items-center gap-2 mb-2" aria-label="Sella">
          <BrandMark variant="icon" size="sm" framed={false} />
          <span className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">Sella</span>
        </Link>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          {rw ? "Injira mu iduka ryawe" : "Sign in to your shop"}
        </h1>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
          {authMethod === "owner_pin"
            ? rw
              ? "Koresha nimero ya telefoni na PIN y'imibare 4 ya nyir'iduka"
              : "Sign in as shop owner with your phone number and 4-digit PIN"
            : rw
            ? "Umukozi yinjira akoresheje Shop Code, telefoni, na PIN ye"
            : "Cashiers & supervisors sign in with Shop Code, phone, and 4-digit PIN"}
        </p>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md px-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-8 px-6 sm:px-8 space-y-6 shadow-xs">
          {/* Role Method Switcher */}
          <div className="grid grid-cols-2 gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-1">
            <button
              type="button"
              onClick={() => {
                setAuthMethod("owner_pin");
                setErrorMessage("");
              }}
              className={`py-2 text-xs font-semibold rounded-lg transition-all min-h-10 ${
                authMethod === "owner_pin"
                  ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              {rw ? "Nyir'iduka (PIN)" : "Shop Owner (PIN)"}
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMethod("staff_pin");
                setErrorMessage("");
              }}
              className={`py-2 text-xs font-semibold rounded-lg transition-all min-h-10 ${
                authMethod === "staff_pin"
                  ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              {rw ? "Umukozi (Shop Code)" : "Staff (Shop Code)"}
            </button>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300"
            >
              {errorMessage}
              {lockCountdown > 0 && (
                <p className="mt-1 font-mono font-semibold">
                  {rw ? `Ongera ugerageze nyuma ya ${lockCountdown}s` : `Retry available in ${lockCountdown}s`}
                </p>
              )}
            </div>
          )}

          {authMethod === "owner_pin" ? <SocialSignInButtons mode="login" /> : null}

          {authMethod === "owner_pin" ? (
            <form onSubmit={handleOwnerPinLogin} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="login-owner-phone" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {rw ? "Nimero ya Telefoni" : "Phone Number"}
                </label>
                <div className="relative">
                  <Phone size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <Input
                    id="login-owner-phone"
                    type="tel"
                    placeholder="0788 123 456"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="pl-10 min-h-11 rounded-xl text-sm bg-slate-50/70 dark:bg-slate-800 border-slate-200 dark:border-slate-700"
                    required
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="login-owner-pin" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {rw ? "PIN y'Imibare 4" : "4-Digit PIN"}
                  </label>
                  <Link
                    to="/forgot-password"
                    className="-my-1 py-1 text-xs text-brand-deep dark:text-blue-400 hover:underline font-medium"
                  >
                    {rw ? "Wibagiwe PIN?" : "Forgot PIN?"}
                  </Link>
                </div>
                <div className="relative">
                  <Lock size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <Input
                    id="login-owner-pin"
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    placeholder="••••"
                    value={pin}
                    onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
                    className="pl-10 min-h-11 rounded-xl text-sm tracking-widest bg-slate-50/70 dark:bg-slate-800 border-slate-200 dark:border-slate-700"
                    required
                  />
                </div>
              </div>

              <Button
                type="submit"
                disabled={loading || lockCountdown > 0}
                className="w-full min-h-12 bg-brand-deep hover:bg-[#0932A6] text-white rounded-xl font-semibold text-sm flex items-center justify-center gap-2 mt-2"
              >
                {loading ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    <span>{rw ? "Turi kwinjira…" : "Signing in…"}</span>
                  </>
                ) : (
                  <>
                    <span>{rw ? "Injira muri Shop" : "Sign In"}</span>
                    <ArrowRight size={16} />
                  </>
                )}
              </Button>
            </form>
          ) : (
            <form onSubmit={handleStaffPinLogin} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="login-staff-code" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {rw ? "Shop Code" : "Shop Code"}
                </label>
                <div className="relative">
                  <Store size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <Input
                    id="login-staff-code"
                    type="text"
                    placeholder="SEL-8421"
                    value={shopCode}
                    onChange={(e) => setShopCode(e.target.value.toUpperCase())}
                    className="pl-10 min-h-11 rounded-xl text-sm font-mono uppercase bg-slate-50/70 dark:bg-slate-800 border-slate-200 dark:border-slate-700"
                    required
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="login-staff-phone" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {rw ? "Nimero y'Umukozi" : "Staff Phone Number"}
                </label>
                <div className="relative">
                  <Phone size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <Input
                    id="login-staff-phone"
                    type="tel"
                    placeholder="0788 333 444"
                    value={staffPhone}
                    onChange={(e) => setStaffPhone(e.target.value)}
                    className="pl-10 min-h-11 rounded-xl text-sm bg-slate-50/70 dark:bg-slate-800 border-slate-200 dark:border-slate-700"
                    required
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="login-staff-pin" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {rw ? "PIN y'Umukozi (4)" : "Staff 4-Digit PIN"}
                </label>
                <div className="relative">
                  <Lock size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <Input
                    id="login-staff-pin"
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    placeholder="••••"
                    value={staffPin}
                    onChange={(e) => setStaffPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
                    className="pl-10 min-h-11 rounded-xl text-sm tracking-widest bg-slate-50/70 dark:bg-slate-800 border-slate-200 dark:border-slate-700"
                    required
                  />
                </div>
              </div>

              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {rw
                  ? "Niba ari bwo bwa mbere uhawe akazi n'iduka, koresha 'Kwinjira nk'umukozi' kuri /app kugira ngo ubanze wemeze PIN yawe."
                  : "First time joining a shop as cashier? Set your PIN on the mobile/app cashier setup screen (/app)."}
              </p>

              <Button
                type="submit"
                disabled={loading}
                className="w-full min-h-12 bg-brand-deep hover:bg-[#0932A6] text-white rounded-xl font-semibold text-sm flex items-center justify-center gap-2 mt-2"
              >
                {loading ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    <span>{rw ? "Turi kwinjira…" : "Signing in…"}</span>
                  </>
                ) : (
                  <>
                    <span>{rw ? "Injira ku Meza (POS)" : "Sign In to Counter POS"}</span>
                    <ArrowRight size={16} />
                  </>
                )}
              </Button>
            </form>
          )}

          <div className="pt-2 text-center space-y-3 border-t border-slate-100 dark:border-slate-800">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {rw ? "Ntufite konti ya Sella?" : "Don't have a shop account?"}{" "}
              <Link to="/signup" className="text-brand-deep dark:text-blue-400 font-semibold hover:underline">
                {rw ? "Tangira igerageza ku buntu" : "Start 7-day free trial"}
              </Link>
            </p>
            <div className="flex items-center justify-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
              <ShieldCheck size={13} className="text-emerald-600" />
              <span>{rw ? "Amakuru yawe ararinzwe kuri Sella" : "Secured by Sella Auth"}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
