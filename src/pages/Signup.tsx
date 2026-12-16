import { SocialSignInButtons } from "@/components/auth/SocialSignInButtons";
import { markAcceptedAtSignup } from "@/lib/legalConsent";
import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BrandMark } from "@/components/BrandMark";
import { useAuth } from "@/contexts/AuthContext";
import { getSupabase, hasSupabaseConfig, isCloudMode } from "@/integrations/supabase/client";
import { isShopNameAvailableLocal, signupLocal } from "@/db/api";
import { normalizePhoneE164 } from "@/lib/phone";
import { normalizeEmail } from "@/lib/shopIdentity";
import { BUSINESS_CATEGORIES } from "@/lib/businessCategories";
import { setAppUnlocked } from "@/lib/appUnlock";
import { saveRememberedAccount } from "@/lib/rememberedAccounts";
import { parseEdgeError } from "@/lib/edgeError";
import { toast } from "sonner";
import {
  Store,
  User,
  Phone,
  Mail,
  Lock,
  ArrowRight,
  ArrowLeft,
  Loader2,
  Check,
  ShieldCheck,
  KeyRound,
  MessageCircle,
} from "lucide-react";
import { useAppLanguage } from "@/i18n/useAppLanguage";

export default function SignupPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const lang = useAppLanguage();
  const rw = lang === "rw";

  const preselectedPlan = searchParams.get("plan") === "pro" ? "pro" : "free";
  const { refreshProfile, setSessionFromTokens, mode } = useAuth();
  const cloud = mode === "cloud" && isCloudMode() && hasSupabaseConfig();

  const [step, setStep] = useState<"details" | "verify">("details");
  // Codes go to WhatsApp first; email is the fallback for owners without WhatsApp.
  const [channel, setChannel] = useState<"whatsapp" | "email">("whatsapp");
  const [businessName, setBusinessName] = useState("");
  const [termsTicked, setTermsTicked] = useState(false);
  const [businessCategory, setBusinessCategory] = useState("general_merchandise");
  const [ownerName, setOwnerName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [pin, setPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [cooldown, setCooldown] = useState(0);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = window.setTimeout(() => setCooldown((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [cooldown]);

  const validateDetails = () => {
    if (!businessName.trim() || businessName.trim().length < 2) {
      return rw ? "Andika izina ry'iduka cyangwa business yawe" : "Enter your shop or business name";
    }
    if (!ownerName.trim()) {
      return rw ? "Andika amazina ya nyir'iduka" : "Enter the shop owner's full name";
    }
    const cleanPhone = normalizePhoneE164(phone);
    if (!cleanPhone) {
      return rw
        ? "Andika nimero ya telefoni yemewe (urugero: 0788123456 cyangwa +250...)"
        : "Enter a valid phone number (e.g. 0788123456 or +250...)";
    }
    const cleanEmail = normalizeEmail(email);
    const emailOk = Boolean(cleanEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail));
    if (email.trim() && !emailOk) {
      return rw ? "Andika imeyili yemewe cyangwa uyireke" : "Enter a valid email or leave it empty";
    }
    if (channel === "email" && !emailOk) {
      return rw ? "Andika imeyili kugira ngo twohereze kode" : "Enter your email so we can send the code";
    }
    if (!/^\d{4}$/.test(pin.trim())) {
      return rw ? "Hitamo PIN y'imibare 4" : "Create a 4-digit numeric PIN";
    }
    if (pin.trim() !== confirmPin.trim()) {
      return rw ? "PIN zombi wanditse ntizihuye" : "PIN confirmation does not match";
    }
    if (!termsTicked) {
      return rw ? "Banza wemere Amabwiriza na Politiki y'ibanga" : "Please tick the box to agree to the Terms and Privacy Policy";
    }
    return null;
  };

  const finishAuthSuccess = async (opts: {
    phone: string;
    businessName: string;
    ownerName: string;
    shopCode?: string | null;
  }) => {
    setAppUnlocked(true);
    saveRememberedAccount({
      phone: opts.phone,
      displayName: opts.ownerName || opts.businessName,
      shopName: opts.businessName,
      shopCode: opts.shopCode || undefined,
      pinLength: 4,
      role: "owner",
    });
    await refreshProfile();
    toast.success(
      rw
        ? "Iduka ryanditswe neza! Igerageza ry'iminsi 7 riratangiye."
        : "Shop registered successfully! 7-day free trial activated."
    );
    navigate(preselectedPlan === "pro" ? "/billing" : "/dashboard");
  };

  const handleDetailsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage("");
    const validationError = validateDetails();
    if (validationError) {
      setErrorMessage(validationError);
      return;
    }

    const cleanPhone = normalizePhoneE164(phone)!;
    const cleanEmail = normalizeEmail(email);
    markAcceptedAtSignup();

    setLoading(true);
    try {
      if (!cloud) {
        const available = await isShopNameAvailableLocal(businessName.trim());
        if (!available) {
          throw new Error(rw ? "Iri zina ry'iduka ryarafashwe" : "This shop name is already taken");
        }
        const res = await signupLocal({
          phone: cleanPhone,
          pin: pin.trim(),
          displayName: ownerName.trim(),
          businessName: businessName.trim(),
          email: cleanEmail,
          businessCategory,
        });
        if ("error" in res) throw new Error(res.error);
        await finishAuthSuccess({
          phone: cleanPhone,
          businessName: res.profile.business_name || businessName.trim(),
          ownerName: res.profile.owner_name || ownerName.trim(),
          shopCode: res.profile.shop_code,
        });
        return;
      }

      const sb = getSupabase();
      const { data: availData } = await sb.rpc("shop_name_available", {
        p_name: businessName.trim(),
      });
      if (availData === false) {
        throw new Error(
          rw
            ? "Iri zina ry'iduka ryarafashwe — hitamo irindi"
            : "This business name is already registered. Choose another name."
        );
      }

      await sendCode(channel);
      setOtpCode("");
      setStep("verify");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : rw ? "Kwiyandikisha ntibyakunze" : "Could not continue";
      setErrorMessage(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  /** Send a code by WhatsApp or email. Falls back to email when WhatsApp is unavailable. */
  const sendCode = async (via: "whatsapp" | "email"): Promise<"whatsapp" | "email"> => {
    const sb = getSupabase();
    const cleanPhone = normalizePhoneE164(phone)!;
    const cleanEmail = normalizeEmail(email);
    const { data, error } =
      via === "whatsapp"
        ? await sb.functions.invoke("send-whatsapp-otp", { body: { phone: cleanPhone, purpose: "signup" } })
        : await sb.functions.invoke("send-email-otp", {
            body: { email: cleanEmail, business_name: businessName.trim(), purpose: "signup" },
          });
    if (error) {
      const parsed = await parseEdgeError(
        error,
        via === "whatsapp"
          ? rw
            ? "Ntibashoboye kohereza kode kuri WhatsApp"
            : "Could not send the WhatsApp code"
          : rw
            ? "Ntibashoboye kohereza kode kuri imeyili"
            : "Could not send email verification code"
      );
      // Not configured, not deployed or the send failed: offer email instead.
      const unavailable =
        via === "whatsapp" &&
        (parsed.code === "WHATSAPP_UNAVAILABLE" || [404, 500, 502, 503].includes(parsed.status ?? 0));
      if (unavailable && cleanEmail) {
        toast.message(rw ? "WhatsApp ntibikunze — tugiye kohereza kuri imeyili" : "WhatsApp didn't work — sending to your email");
        setChannel("email");
        return sendCode("email");
      }
      if (unavailable) {
        setChannel("email");
        throw new Error(
          rw
            ? "Kode ya WhatsApp ntiyabonetse. Andika imeyili maze wongere ugerageze."
            : "WhatsApp code isn't available. Add your email and try again."
        );
      }
      if (parsed.retryAfterSeconds) setCooldown(parsed.retryAfterSeconds);
      throw new Error(parsed.message);
    }
    if (data?.error) throw new Error(String(data.error));
    setCooldown(Number(data?.cooldownSeconds) || 60);
    toast.success(
      via === "whatsapp"
        ? rw
          ? `Kode yoherejwe kuri WhatsApp ya ${phone.trim()}`
          : `6-digit code sent to WhatsApp on ${phone.trim()}`
        : rw
          ? `Kohereza kode byakunze! Reba imeyili ${cleanEmail}`
          : `6-digit verification code sent to ${cleanEmail}`
    );
    return via;
  };

  const handleResendOtp = async () => {
    if (cooldown > 0 || loading) return;
    setErrorMessage("");
    setLoading(true);
    try {
      await sendCode(channel);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Resend failed";
      setErrorMessage(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  const switchToEmail = async () => {
    setErrorMessage("");
    if (!normalizeEmail(email)) {
      setChannel("email");
      setStep("details");
      setErrorMessage(rw ? "Andika imeyili, tuyoherezeho kode." : "Add your email and we'll send the code there.");
      return;
    }
    setLoading(true);
    try {
      setChannel("email");
      await sendCode("email");
      setOtpCode("");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Could not send code";
      setErrorMessage(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyAndRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage("");
    if (!/^\d{6}$/.test(otpCode.trim())) {
      setErrorMessage(rw ? "Andika kode y'imibare 6 twakoherereje" : "Enter the 6-digit verification code");
      return;
    }

    const cleanPhone = normalizePhoneE164(phone)!;
    const cleanEmail = normalizeEmail(email);
    setLoading(true);
    try {
      const sb = getSupabase();
      const { data: vData, error: vErr } =
        channel === "whatsapp"
          ? await sb.functions.invoke("verify-whatsapp-otp", {
              body: { phone: cleanPhone, otp_code: otpCode.trim() },
            })
          : await sb.functions.invoke("verify-email-otp", {
              body: { email: cleanEmail, otp_code: otpCode.trim() },
            });
      if (vErr) {
        const parsed = await parseEdgeError(vErr, rw ? "Kode ntiyemewe" : "Verification code check failed");
        throw new Error(parsed.message);
      }
      if (vData?.error || vData?.verified === false) {
        throw new Error(String(vData?.error || (rw ? "Kode ntiyemewe" : "Invalid verification code")));
      }

      const { data: regData, error: regErr } = await sb.functions.invoke("register-shop", {
        body: {
          business_name: businessName.trim(),
          business_category: businessCategory,
          owner_name: ownerName.trim(),
          email: cleanEmail || "",
          phone: cleanPhone,
          pin: pin.trim(),
        },
      });
      if (regErr) {
        const parsed = await parseEdgeError(regErr, rw ? "Kwiyandikisha ntibyakunze" : "Shop registration failed");
        throw new Error(parsed.message);
      }
      if (regData?.error) throw new Error(String(regData.error));

      if (regData?.access_token && regData?.refresh_token) {
        await setSessionFromTokens(regData.access_token, regData.refresh_token);
        await finishAuthSuccess({
          phone: cleanPhone,
          businessName: businessName.trim(),
          ownerName: ownerName.trim(),
          shopCode: regData?.shop_code,
        });
        return;
      }

      const loginRes = await sb.functions.invoke("pin-login", {
        body: { phone: cleanPhone, pin: pin.trim() },
      });
      if (loginRes.data?.access_token && loginRes.data?.refresh_token) {
        await setSessionFromTokens(loginRes.data.access_token, loginRes.data.refresh_token);
        await finishAuthSuccess({
          phone: cleanPhone,
          businessName: businessName.trim(),
          ownerName: ownerName.trim(),
          shopCode: regData?.shop_code,
        });
        return;
      }

      toast.success(rw ? "Konti yafunguwe! Injira ubu." : "Account created! Please sign in.");
      navigate("/login");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : rw ? "Kwiyandikisha ntibyakunze" : "Registration failed";
      setErrorMessage(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAFAFA] dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col justify-center py-12 sm:px-6 lg:px-8 selection:bg-brand-deep selection:text-white font-sans">
      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center space-y-2 px-4">
        <Link to="/" className="flex w-fit mx-auto items-center gap-2 mb-3" aria-label="Sella">
          <BrandMark variant="icon" size="sm" framed={false} />
          <span className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">Sella</span>
        </Link>
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/60 text-xs font-semibold text-brand-deep dark:text-blue-300 mb-1">
          <ShieldCheck size={13} />
          <span>{rw ? "Igerageza ry'iminsi 7 ku buntu" : "7-Day Free Trial Included"}</span>
        </div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          {step === "verify"
            ? channel === "whatsapp"
              ? rw
                ? "Emeza nimero yawe"
                : "Verify your phone"
              : rw
                ? "Emeza imeyili yawe"
                : "Verify your email"
            : rw
            ? "Fungura konti y'iduka ryawe"
            : "Create your shop account"}
        </h1>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
          {step === "verify"
            ? channel === "whatsapp"
              ? rw
                ? `Kode y'imibare 6 yoherejwe kuri WhatsApp ya ${phone.trim()}`
                : `Enter the 6-digit code we sent to WhatsApp on ${phone.trim()}`
              : rw
                ? `Kode y'imibare 6 yoherejwe kuri ${normalizeEmail(email)}`
                : `Enter the 6-digit code sent to ${normalizeEmail(email)}`
            : rw
            ? "Imashini yo kugurisha ku meza, gucunga sitoki n'igitabo cy'amadeni. Nta karita isabwa."
            : "Counter POS, stock tracking, and customer credit ledger. No credit card required."}
        </p>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-lg px-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-8 px-6 sm:px-8 space-y-6 shadow-xs">
          {errorMessage && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300"
            >
              {errorMessage}
            </div>
          )}

          {step === "verify" ? (
            <form onSubmit={handleVerifyAndRegister} className="space-y-4">
              <div className="rounded-xl bg-blue-50/60 dark:bg-blue-950/40 border border-blue-200/80 dark:border-blue-900 p-3.5 text-xs text-slate-700 dark:text-slate-300 space-y-1">
                <p className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                  {channel === "whatsapp" ? <MessageCircle size={14} className="text-[#25D366]" /> : <Mail size={14} />}
                  {channel === "whatsapp"
                    ? rw
                      ? "Fungura WhatsApp urebe ubutumwa bwa Sella"
                      : "Open WhatsApp and look for the Sella message"
                    : rw
                      ? "Reba imeyili yawe (no muri Spam)"
                      : "Check your inbox (and Spam/Junk)"}
                </p>
                <p>
                  {channel === "whatsapp"
                    ? rw
                      ? "Kode irangira mu minota 10. Uyikoresha rimwe gusa."
                      : "Your code expires in 10 minutes and can only be used once."
                    : rw
                      ? "Kode irangira mu minota 15. Urayikoresha rimwe gusa mu kwemeza imeyili."
                      : "Your code expires in 15 minutes and can only be used once."}
                </p>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="signup-otp" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {rw ? "Kode y'imibare 6" : "6-digit verification code"}
                </label>
                <div className="relative">
                  <KeyRound size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <Input
                    id="signup-otp"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    placeholder="••••••"
                    autoComplete="one-time-code"
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    className="pl-10 min-h-11 rounded-xl text-base tracking-[0.4em] font-mono bg-slate-50/70 dark:bg-slate-800 border-slate-200 dark:border-slate-700"
                    required
                  />
                </div>
              </div>

              <Button
                type="submit"
                disabled={loading}
                className="w-full min-h-12 bg-brand-deep hover:bg-[#0932A6] text-white rounded-xl font-semibold text-sm flex items-center justify-center gap-2"
              >
                {loading ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    <span>{rw ? "Birimo kwemezwa…" : "Verifying & creating shop…"}</span>
                  </>
                ) : (
                  <>
                    <span>{rw ? "Emeza & Fungura Iduka" : "Verify & Create Shop"}</span>
                    <ArrowRight size={16} />
                  </>
                )}
              </Button>

              <div className="flex items-center justify-between pt-1 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setStep("details");
                    setErrorMessage("");
                  }}
                  className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-400 hover:underline min-h-11"
                >
                  <ArrowLeft size={13} />
                  {rw ? "Hindura amakuru" : "Edit details"}
                </button>
                <button
                  type="button"
                  onClick={handleResendOtp}
                  disabled={cooldown > 0 || loading}
                  className="font-semibold text-brand-deep dark:text-blue-400 hover:underline disabled:opacity-50 min-h-11"
                >
                  {cooldown > 0
                    ? rw
                      ? `Ongera wohereze (${cooldown}s)`
                      : `Resend in ${cooldown}s`
                    : rw
                    ? "Ohereza kode nshya"
                    : "Resend code"}
                </button>
              </div>

              {channel === "whatsapp" ? (
                <button
                  type="button"
                  onClick={() => void switchToEmail()}
                  disabled={loading}
                  className="w-full text-center text-xs text-slate-600 dark:text-slate-400 hover:underline min-h-11 disabled:opacity-50"
                >
                  {rw ? "Nta WhatsApp ufite? Yohereze kuri imeyili" : "No WhatsApp? Send the code by email"}
                </button>
              ) : null}
            </form>
          ) : (
            <>
            <SocialSignInButtons mode="signup" />
            <form onSubmit={handleDetailsSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="signup-field-1" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {rw ? "Izina ry'Iduka *" : "Business / Shop Name *"}
                  </label>
                  <div className="relative">
                    <Store size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <Input
                      id="signup-field-1"
                      placeholder={rw ? "Urugero: Inzozi Electronics" : "e.g., Kigali Fashion"}
                      value={businessName}
                      onChange={(e) => setBusinessName(e.target.value)}
                      className="pl-10 min-h-11 rounded-xl text-sm bg-slate-50/70 dark:bg-slate-800 border-slate-200 dark:border-slate-700"
                      required
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="signup-field-2" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {rw ? "Icyiciro cy'Ubucuruzi" : "Business Category"}
                  </label>
                  <select
                    id="signup-field-2"
                    value={businessCategory}
                    onChange={(e) => setBusinessCategory(e.target.value)}
                    className="w-full min-h-11 px-3 rounded-xl text-sm bg-slate-50/70 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-deep"
                  >
                    {BUSINESS_CATEGORIES.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {rw ? cat.rw : cat.en}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="signup-field-3" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {rw ? "Amazina ya Nyir'iduka *" : "Owner Full Name *"}
                </label>
                <div className="relative">
                  <User size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <Input
                    id="signup-field-3"
                    placeholder={rw ? "Urugero: Jean Paul Mugabo" : "e.g., Jean Paul Mugabo"}
                    value={ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                    className="pl-10 min-h-11 rounded-xl text-sm bg-slate-50/70 dark:bg-slate-800 border-slate-200 dark:border-slate-700"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="signup-field-4" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {rw ? "Nimero ya Telefoni *" : "Phone Number *"}
                  </label>
                  <div className="relative">
                    <Phone size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <Input
                      id="signup-field-4"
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
                  <label htmlFor="signup-field-5" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {channel === "email"
                      ? rw
                        ? "Imeyili *"
                        : "Email Address *"
                      : rw
                        ? "Imeyili (si ngombwa)"
                        : "Email (optional)"}
                  </label>
                  <div className="relative">
                    <Mail size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <Input
                      id="signup-field-5"
                      type="email"
                      placeholder="name@company.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="pl-10 min-h-11 rounded-xl text-sm bg-slate-50/70 dark:bg-slate-800 border-slate-200 dark:border-slate-700"
                      required={channel === "email"}
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="signup-field-6" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {rw ? "PIN y'Imibare 4 *" : "Create 4-Digit PIN *"}
                  </label>
                  <div className="relative">
                    <Lock size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <Input
                      id="signup-field-6"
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

                <div className="space-y-1.5">
                  <label htmlFor="signup-field-7" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {rw ? "Emeza PIN *" : "Confirm PIN *"}
                  </label>
                  <div className="relative">
                    <Lock size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <Input
                      id="signup-field-7"
                      type="password"
                      inputMode="numeric"
                      maxLength={4}
                      placeholder="••••"
                      value={confirmPin}
                      onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
                      className="pl-10 min-h-11 rounded-xl text-sm tracking-widest bg-slate-50/70 dark:bg-slate-800 border-slate-200 dark:border-slate-700"
                      required
                    />
                  </div>
                </div>
              </div>

              <label htmlFor="signup-terms" className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-3 dark:border-slate-700">
                <input
                  id="signup-terms"
                  type="checkbox"
                  checked={termsTicked}
                  onChange={(e) => setTermsTicked(e.target.checked)}
                  className="mt-0.5 h-5 w-5 shrink-0 accent-[hsl(var(--primary))]"
                />
                <span className="text-[12.5px] leading-snug text-slate-600 dark:text-slate-300">
                  {rw ? "Nemera " : "I agree to the "}
                  <Link to="/terms" className="font-medium text-primary underline">{rw ? "Amabwiriza" : "Terms of Use"}</Link>
                  {rw ? " na " : " and "}
                  <Link to="/privacy" className="font-medium text-primary underline">{rw ? "Politiki y'ibanga" : "Privacy Policy"}</Link>
                  {rw ? " bya Sella." : " of Sella."}
                </span>
              </label>

              <Button
                type="submit"
                disabled={loading}
                className="w-full min-h-12 bg-brand-deep hover:bg-[#0932A6] text-white rounded-xl font-semibold text-sm flex items-center justify-center gap-2 mt-2"
              >
                {loading ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    <span>{rw ? "Birimo koherezwa…" : "Sending verification code…"}</span>
                  </>
                ) : (
                  <>
                    <span>
                      {!cloud
                        ? rw
                          ? "Fungura Iduka Nonaha"
                          : "Create Shop Account"
                        : channel === "whatsapp"
                          ? rw
                            ? "Komeza → Kode kuri WhatsApp"
                            : "Continue → Code on WhatsApp"
                          : rw
                            ? "Komeza → Emeza Imeyili"
                            : "Continue to Email Verification"}
                    </span>
                    <ArrowRight size={16} />
                  </>
                )}
              </Button>
            </form>
            </>
          )}

          <div className="pt-2 text-center space-y-3 border-t border-slate-100 dark:border-slate-800">
            <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1">
                <Check size={12} className="text-emerald-600" /> {rw ? "Igerageza ry'iminsi 7" : "7-day free trial"}
              </span>
              <span className="inline-flex items-center gap-1">
                <Check size={12} className="text-emerald-600" /> {rw ? "Hagarika igihe cyose" : "Cancel anytime"}
              </span>
            </div>

            <p className="text-xs text-slate-500 dark:text-slate-400">
              {rw ? "Usanzwe ufite konti?" : "Already have a shop?"}{" "}
              <Link to="/login" className="text-brand-deep dark:text-blue-400 font-semibold hover:underline">
                {rw ? "Injira hano" : "Sign in"}
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
