import { useState, useEffect, useCallback } from "react";
import { NATIVE_BACK_EVENT } from "@/lib/nativeBack";
import { markAcceptedAtSignup } from "@/lib/legalConsent";
import { SocialSignInButtons } from "@/components/auth/SocialSignInButtons";
import { Link, useNavigate } from "react-router-dom";
import { labels } from "@/lib/kinyarwanda";
import { notify } from "@/lib/notify";
import { Phone, Lock, Plus, X, Mail, Copy, CheckCircle2, Store, MessageCircle, KeyRound, LogIn, UserRound } from "lucide-react";
import { AuthChoice, AuthStepCard, type AuthStepCardProps } from "@/components/auth/AuthStepCard";
import { PinDialPad } from "@/components/PinDialPad";
import { BrandMark } from "@/components/BrandMark";
import { getSessionProfile, loginLocal, signupLocal, isShopNameAvailableLocal } from "@/db/api";
import { useAuth } from "@/contexts/AuthContext";
import { BRAND } from "@/lib/brand";
import { normalizePhoneE164 } from "@/lib/phone";
import { getSupabase, hasSupabaseConfig, isCloudMode } from "@/integrations/supabase/client";
import { isValidEmail, normalizeEmail, visibleEmail } from "@/lib/shopIdentity";
import { parseEdgeError } from "@/lib/edgeError";
import { BUSINESS_CATEGORIES } from "@/lib/businessCategories";
import {
  type RememberedAccount,
  loadRememberedAccounts,
  saveRememberedAccount,
  removeRememberedAccount,
  getPreferredAccount,
  setLastAccountPhone,
  accountForPhoneLogin,
  personName,
} from "@/lib/rememberedAccounts";
import { clearAppUnlock, isAppUnlocked, setAppUnlocked } from "@/lib/appUnlock";
import { LanguagePicker } from "@/components/LanguagePicker";
import { SellaIntro } from "@/components/auth/SellaIntro";
import { useAppLanguage } from "@/i18n/useAppLanguage";
import {
  findShopByCode,
  staffRegisterOrSetPin,
  staffLoginWithPin,
  normalizeShopCode,
  type ShopInfo,
} from "@/lib/staff";
import { setCashierModeActive } from "@/lib/cashierMode";
import { planCashierSession } from "@/lib/cashierSession";
import { Users } from "lucide-react";

const PIN_LENGTH = 4;

type Step =
  | "home"
  | "register"
  | "register_you"
  | "register_pin"
  | "email_otp"
  | "confirm"
  | "phone_login"
  | "pin"
  | "picker"
  | "cashier_shop_code"
  | "cashier_set_pin"
  | "cashier_confirm_pin";

/** Which sign-up card holds each box. */
const FIELD_CARD: Record<string, Step> = {
  "auth-field-4": "register",
  "auth-field-5": "register",
  "auth-field-6": "register_you",
  "auth-field-7": "register_you",
  "auth-field-8": "register_you",
  "auth-field-9": "register_pin",
  "auth-field-10": "register_pin",
  "auth-terms": "register_pin",
};

interface ConfirmData {
  businessName: string;
  ownerName: string;
  email: string;
  phone: string;
  shopCode: string;
  emailSent: boolean;
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timeout")), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

const AuthPage = () => {
  const navigate = useNavigate();
  const { refreshProfile, setSessionFromTokens, mode } = useAuth();
  const cloud = mode === "cloud" || (isCloudMode() && hasSupabaseConfig());

  const [step, setStep] = useState<Step>("home");
  // New people (no shop saved on this device) first see the short Sella intro.
  const [showIntro, setShowIntro] = useState(() => loadRememberedAccounts().length === 0);
  const [termsTicked, setTermsTicked] = useState(false);
  // How the PIN card was reached, so Back returns to the right card.
  const [pinVia, setPinVia] = useState<"direct" | "picker" | "phone">("direct");
  const [shake, setShake] = useState(0);
  const [phoneLocal, setPhoneLocal] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [businessCategory, setBusinessCategory] = useState("general_merchandise");
  const [ownerName, setOwnerName] = useState("");
  const [email, setEmail] = useState("");
  const [pin, setPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [nameStatus, setNameStatus] = useState<"idle" | "checking" | "ok" | "taken">("idle");
  const [confirmData, setConfirmData] = useState<ConfirmData | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const lang = useAppLanguage();
  const [rememberedAccounts, setRememberedAccounts] = useState<RememberedAccount[]>([]);
  const [selectedAccount, setSelectedAccount] = useState<RememberedAccount | null>(null);
  const [pinResetToken, setPinResetToken] = useState(0);
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinRetryAfter, setPinRetryAfter] = useState(0);
  const [emailOtp, setEmailOtp] = useState("");
  const [emailOtpSent, setEmailOtpSent] = useState(false);
  const [emailOtpCooldown, setEmailOtpCooldown] = useState(0);
  // Sign-up codes go to WhatsApp first; email is the fallback.
  const [otpChannel, setOtpChannel] = useState<"whatsapp" | "email">("whatsapp");
  const [cashierShopCode, setCashierShopCode] = useState("");
  const [cashierName, setCashierName] = useState("");
  const [cashierPhone, setCashierPhone] = useState("");
  const [verifiedShop, setVerifiedShop] = useState<ShopInfo | null>(null);
  const [cashierFirstPin, setCashierFirstPin] = useState("");

  const t = (rw: string, en: string) => (lang === "rw" ? rw : en);
  const e164 = normalizePhoneE164(phoneLocal);

  const goToRememberedPin = useCallback((accounts: RememberedAccount[]) => {
    const preferred = getPreferredAccount(accounts);
    if (preferred) {
      setSelectedAccount(preferred);
      setPinVia("direct");
      setStep("pin");
      return;
    }
    if (accounts.length > 0) {
      setStep("picker");
      return;
    }
    setStep("home");
  }, []);

  useEffect(() => {
    if (pinRetryAfter <= 0) return;
    const t = window.setTimeout(() => setPinRetryAfter((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [pinRetryAfter]);

  useEffect(() => {
    if (emailOtpCooldown <= 0) return;
    const t = window.setTimeout(() => setEmailOtpCooldown((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [emailOtpCooldown]);

  useEffect(() => {
    const accounts = loadRememberedAccounts();
    setRememberedAccounts(accounts);

    (async () => {
      try {
        // Already unlocked in this app session → continue into the app
        if (isAppUnlocked()) {
          if (cloud) {
            const sb = getSupabase();
            const { data } = await withTimeout(sb.auth.getSession(), 4000);
            if (data.session) {
              await refreshProfile();
              navigate("/dashboard");
              return;
            }
          } else {
            const profile = await getSessionProfile();
            if (profile) {
              await refreshProfile();
              navigate("/dashboard");
              return;
            }
          }
        }

        // Fresh open / locked: drop silent sessions so PIN is always required
        clearAppUnlock();
        if (cloud) {
          try {
            const sb = getSupabase();
            await withTimeout(sb.auth.signOut({ scope: "local" }), 4000);
          } catch {
            /* ignore */
          }
        } else {
          const { logoutLocal } = await import("@/db/api");
          await logoutLocal();
        }
        await refreshProfile();
        goToRememberedPin(accounts);
      } finally {
        setIsCheckingAuth(false);
      }
    })();
  }, [navigate, refreshProfile, cloud, goToRememberedPin]);

  /** The card Back leads to from each card. */
  const backTarget = (from: Step): Step | null => {
    switch (from) {
      case "home":
      case "confirm":
        return null;
      case "pin":
        if (pinVia === "phone") return "phone_login";
        if (pinVia === "picker" || rememberedAccounts.length > 1) return "picker";
        return "home";
      case "phone_login":
        return rememberedAccounts.length ? "picker" : "home";
      case "register_you":
        return "register";
      case "register_pin":
        return "register_you";
      case "email_otp":
        return "register_pin";
      case "cashier_set_pin":
        return "cashier_shop_code";
      case "cashier_confirm_pin":
        return "cashier_set_pin";
      default:
        return "home";
    }
  };
  const goBack = () => {
    const to = backTarget(step);
    if (!to) return;
    setPinError(null);
    if (step === "pin") setSelectedAccount(null);
    setStep(to);
  };

  // Android back: step back inside sign-in instead of leaving the app.
  useEffect(() => {
    const onBack = (e: Event) => {
      if (step === "home") return;
      e.preventDefault();
      goBack();
    };
    window.addEventListener(NATIVE_BACK_EVENT, onBack);
    return () => window.removeEventListener(NATIVE_BACK_EVENT, onBack);
  });

  const persistAccount = (account: RememberedAccount) => {
    const updated = saveRememberedAccount(account);
    setRememberedAccounts(updated);
  };

  const removeAccount = (phoneNum: string) => {
    const updated = removeRememberedAccount(phoneNum);
    setRememberedAccounts(updated);
    if (updated.length === 0) {
      setSelectedAccount(null);
      setStep("home");
    } else if (selectedAccount?.phone === phoneNum) {
      goToRememberedPin(updated);
    }
  };

  const checkShopName = async (name: string): Promise<"ok" | "taken" | "idle"> => {
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      setNameStatus("idle");
      return "idle";
    }
    setNameStatus("checking");
    try {
      if (!cloud) {
        const available = await isShopNameAvailableLocal(trimmed);
        const status = available ? "ok" : "taken";
        setNameStatus(status);
        return status;
      }
      const sb = getSupabase();
      const { data, error } = await sb.functions.invoke("check-shop-name", {
        body: { business_name: trimmed },
      });
      if (error) throw error;
      const status = data?.available ? "ok" : "taken";
      setNameStatus(status);
      return status;
    } catch {
      setNameStatus("idle");
      notify.error(
        t("Ntibashoboye kugenzura izina — ongera ugerageze", "Could not check shop name — try again")
      );
      return "idle";
    }
  };

  /** Send the sign-up code by WhatsApp, falling back to email when WhatsApp is unavailable. */
  const sendSignupCode = async (via: "whatsapp" | "email"): Promise<void> => {
    const sb = getSupabase();
    const cleanEmail = normalizeEmail(email);
    const { data, error } =
      via === "whatsapp"
        ? await sb.functions.invoke("send-whatsapp-otp", { body: { phone: e164, purpose: "signup" } })
        : await sb.functions.invoke("send-email-otp", {
            body: { email: cleanEmail, business_name: businessName.trim(), purpose: "signup" },
          });
    if (error) {
      const parsed = await parseEdgeError(
        error,
        via === "whatsapp"
          ? t("Kohereza kode kuri WhatsApp byanze", "Could not send the WhatsApp code")
          : t("Kohereza code byanze", "Could not send verification code")
      );
      const unavailable =
        via === "whatsapp" &&
        (parsed.code === "WHATSAPP_UNAVAILABLE" || [404, 500, 502, 503].includes(parsed.status ?? 0));
      if (unavailable && cleanEmail) {
        setOtpChannel("email");
        return sendSignupCode("email");
      }
      if (unavailable) {
        setOtpChannel("email");
        throw new Error(
          t(
            "WhatsApp ntiraboneka ubu. Andika email yawe hejuru maze wongere ugerageze.",
            "WhatsApp codes aren't available right now. Add your email above and try again."
          )
        );
      }
      if (parsed.retryAfterSeconds) setEmailOtpCooldown(parsed.retryAfterSeconds);
      throw new Error(parsed.message);
    }
    if (data?.error) throw new Error(String(data.error));
    setOtpChannel(via);
    setEmailOtpCooldown(Number(data?.cooldownSeconds) || 60);
    notify.success(
      via === "whatsapp"
        ? t("Twakoherereje code kuri WhatsApp", "We sent a 6-digit code to your WhatsApp")
        : t("Twakoherereje code kuri email yawe", "We sent a 6-digit code to your email")
    );
  };

  /** Point at the box that needs fixing: message, red outline, cursor in it. */
  const flagField = (id: string, message: string) => {
    notify.error(message);
    setShake((n) => n + 1);
    const point = () => {
      const el = document.getElementById(id) as HTMLInputElement | null;
      if (!el) return;
      el.setAttribute("aria-invalid", "true");
      el.focus();
      el.scrollIntoView({ block: "center", behavior: "smooth" });
      const clear = () => el.removeAttribute("aria-invalid");
      el.addEventListener("input", clear, { once: true });
      el.addEventListener("change", clear, { once: true });
    };
    // The box may sit on an earlier card of the sign-up: go there first.
    const card = FIELD_CARD[id];
    if (card && card !== step) {
      setStep(card);
      window.setTimeout(point, 380);
    } else {
      point();
    }
  };

  /** Sign-up card 1 → 2: the shop's name must be free. */
  const nextFromShop = async () => {
    if (!businessName.trim()) {
      return flagField("auth-field-4", t("Andika izina ry'iduka", "Type the shop name"));
    }
    const availability = await checkShopName(businessName);
    if (availability === "taken") {
      return flagField("auth-field-4", t("Iri zina ryarafashwe. Hitamo irindi.", "This shop name is taken. Choose another."));
    }
    if (availability !== "ok") {
      return flagField("auth-field-4", t("Ongera ugerageze izina ry'iduka", "Please check the shop name again"));
    }
    setStep("register_you");
  };

  /** Sign-up card 2 → 3. */
  const nextFromYou = () => {
    if (!ownerName.trim()) return flagField("auth-field-6", t("Andika izina ryawe", "Type your name"));
    if (!e164 || e164.length < 12) return flagField("auth-field-8", t("Andika numero neza", "Type a valid phone number"));
    if (email.trim() && !isValidEmail(email)) {
      return flagField("auth-field-7", t("Andika email neza (cyangwa uyireke)", "Type a valid email (or leave it empty)"));
    }
    setStep("register_pin");
  };

  const registerShop = async () => {
    if (!businessName.trim()) {
      return flagField("auth-field-4", t("Andika izina ry'ubucuruzi", "Enter shop name"));
    }
    const availability = await checkShopName(businessName);
    if (availability === "taken") {
      return flagField("auth-field-4", t("Iri zina ryarafashwe — hitamo irindi", "This shop name is taken — choose another"));
    }
    if (availability !== "ok") {
      return flagField("auth-field-4", t("Gerageza izina ry'ubucuruzi nanone", "Please verify the shop name again"));
    }
    if (!ownerName.trim()) {
      return flagField("auth-field-6", t("Andika izina ryawe", "Enter your name"));
    }
    if (email.trim() && !isValidEmail(email)) {
      return flagField("auth-field-7", t("Andika email neza (cyangwa uyireke)", "Enter a valid email (or leave it empty)"));
    }
    if (!e164 || e164.length < 12) {
      return flagField("auth-field-8", t("Andika numero neza", "Enter a valid phone"));
    }
    if (!/^\d{4}$/.test(pin)) {
      return flagField("auth-field-9", t("PIN igomba kuba imibare 4", "PIN must be 4 digits"));
    }
    if (pin !== confirmPin) {
      return flagField("auth-field-10", t("PIN ntihura", "PINs do not match"));
    }
    if (!termsTicked) {
      return flagField("auth-terms", t("Banza wemere Amabwiriza na Politiki y'ibanga", "Please tick the box to agree to the Terms and Privacy Policy"));
    }
    markAcceptedAtSignup();

    setIsLoading(true);
    try {
      if (!cloud) {
        const result = await signupLocal({
          phone: phoneLocal,
          displayName: ownerName.trim(),
          pin,
          businessName: businessName.trim(),
          businessCategory,
          email: normalizeEmail(email) || undefined,
        });
        if ("error" in result) {
          notify.error(result.error);
          return;
        }
        const shopCode = result.profile.shop_code || "LOCAL";
        persistAccount({
          phone: result.profile.phone_normalized,
          displayName: ownerName.trim(),
          pinLength: PIN_LENGTH,
          shopName: businessName.trim(),
          shopCode,
          email: normalizeEmail(email),
        });
        setConfirmData({
          businessName: businessName.trim(),
          ownerName: ownerName.trim(),
          email: normalizeEmail(email),
          phone: result.profile.phone_normalized,
          shopCode,
          emailSent: false,
        });
        setAppUnlocked(true);
        setStep("confirm");
        await refreshProfile();
        return;
      }

      // Cloud: verify the phone by WhatsApp (or the email when WhatsApp is unavailable).
      await sendSignupCode(otpChannel);
      setEmailOtp("");
      setEmailOtpSent(true);
      setStep("email_otp");
    } catch (e) {
      notify.fromError(e, t("Kwiyandikisha ntibyakunze", "Registration failed"));
    } finally {
      setIsLoading(false);
    }
  };

  const completeCloudRegister = async () => {
    if (!/^\d{6}$/.test(emailOtp.trim())) {
      notify.error(t("Andika code y'imibare 6", "Enter the 6-digit email code"));
      return;
    }
    setIsLoading(true);
    try {
      const sb = getSupabase();
      const emailNorm = normalizeEmail(email);
      const { data: verifyData, error: verifyErr } =
        otpChannel === "whatsapp"
          ? await sb.functions.invoke("verify-whatsapp-otp", {
              body: { phone: e164, otp_code: emailOtp.trim() },
            })
          : await sb.functions.invoke("verify-email-otp", {
              body: { email: emailNorm, otp_code: emailOtp.trim() },
            });
      if (verifyErr) {
        const parsed = await parseEdgeError(
          verifyErr,
          t("Kode ntiyemewe", "Verification code invalid")
        );
        throw new Error(parsed.message);
      }
      if (verifyData?.error || verifyData?.verified === false) {
        throw new Error(String(verifyData?.error || t("Kode ntiyemewe", "Invalid verification code")));
      }

      const { data, error } = await sb.functions.invoke("register-shop", {
        body: {
          business_name: businessName.trim(),
          business_category: businessCategory,
          owner_name: ownerName.trim(),
          email: emailNorm || "",
          phone: e164,
          pin,
        },
      });
      if (error) {
        let detail = error.message;
        try {
          const ctx = (error as { context?: Response }).context;
          if (ctx && typeof ctx.json === "function") {
            const body = (await ctx.json()) as { error?: string };
            if (body?.error) detail = body.error;
          }
        } catch {
          /* ignore */
        }
        throw new Error(detail);
      }
      if (data?.error) throw new Error(data.error);
      if (!data?.access_token || !data?.refresh_token) throw new Error("No session");

      setAppUnlocked(true);
      await setSessionFromTokens(data.access_token, data.refresh_token);
      await refreshProfile();
      const shopCode = String(data.shop_code || data.profile?.shop_code || "");
      persistAccount({
        phone: e164!,
        displayName: ownerName.trim(),
        pinLength: PIN_LENGTH,
        shopCode,
        shopName: businessName.trim(),
        email: emailNorm || undefined,
      });
      setConfirmData({
        businessName: data.business_name || businessName.trim(),
        ownerName: data.owner_name || ownerName.trim(),
        email: data.email || emailNorm,
        phone: data.phone || e164!,
        shopCode,
        emailSent: Boolean(data.welcome_email_sent),
      });
      setStep("confirm");
      notify.success(t("Iduka ryawe ryanditswe!", "Shop created!"));
    } catch (e) {
      notify.fromError(e, t("Kwiyandikisha ntibyakunze", "Registration failed"));
    } finally {
      setIsLoading(false);
    }
  };

  const loginWithPin = async (enteredPin: string) => {
    if (isLoading) return;
    const phone = selectedAccount?.phone || e164;
    if (!phone) {
      notify.error(t("Andika numero", "Enter phone number"));
      return;
    }
    setIsLoading(true);
    setPinError(null);
    try {
      // Returning cashier account
      if (selectedAccount?.isStaff || selectedAccount?.role === "cashier") {
        if (!selectedAccount.shopCode) {
          throw new Error("Shop Code ntibonetse kuri iyi konti");
        }
        const { access_token, refresh_token } = await withTimeout(
          staffLoginWithPin({
            shopCode: selectedAccount.shopCode,
            phone,
            pin: enteredPin,
          }),
          12000
        );
        const sessionPlan = planCashierSession({ access_token, refresh_token });
        if (sessionPlan === "apply-staff-session" && access_token && refresh_token) {
          await setSessionFromTokens(access_token, refresh_token);
        } else if (cloud) {
          const sb = getSupabase();
          await withTimeout(sb.auth.signOut({ scope: "local" }), 4000);
        }
        setCashierModeActive(true);
        setAppUnlocked(true);
        notify.success(
          t(
            `Murakaza neza, ${selectedAccount.displayName}!`,
            `Welcome back, ${selectedAccount.displayName}!`
          )
        );
        navigate("/new-sale");
        return;
      }
      if (!cloud) {
        const result = await loginLocal({ phone, pin: enteredPin });
        if ("error" in result) {
          setPinError(result.error || labels.invalidPin);
          setPinResetToken((n) => n + 1);
          setIsLoading(false);
          return;
        }
        setAppUnlocked(true);
        setLastAccountPhone(result.profile.phone_normalized);
        persistAccount({
          phone: result.profile.phone_normalized,
          displayName: personName(
            result.profile.display_name,
            selectedAccount?.displayName,
            result.profile.business_name
          ),
          pinLength: PIN_LENGTH,
          shopName: result.profile.business_name || selectedAccount?.shopName,
          shopCode: result.profile.shop_code || selectedAccount?.shopCode,
          email: result.profile.email || selectedAccount?.email,
        });
        await refreshProfile();
        navigate("/dashboard");
        return;
      }

      const sb = getSupabase();
      const { data, error } = await withTimeout(
        sb.functions.invoke("pin-login", {
          body: { phone: normalizePhoneE164(phone) || phone, pin: enteredPin },
        }),
        12000
      );
      if (error) {
        // Prefer server JSON error over opaque "non-2xx" FunctionsHttpError
        let detail = error.message;
        let retryAfter = 0;
        try {
          const ctx = (error as { context?: Response }).context;
          if (ctx && typeof ctx.json === "function") {
            const body = (await ctx.json()) as {
              error?: string;
              retry_after_seconds?: number;
            };
            if (body?.error) detail = body.error;
            if (body?.retry_after_seconds) retryAfter = Number(body.retry_after_seconds) || 0;
          }
        } catch {
          /* ignore parse failures */
        }
        if (retryAfter > 0) setPinRetryAfter(retryAfter);
        const err = new Error(detail) as Error & { retryAfter?: number };
        err.retryAfter = retryAfter;
        throw err;
      }
      if (data?.error) throw new Error(data.error);
      if (!data?.access_token || !data?.refresh_token) throw new Error("No session");
      setPinRetryAfter(0);
      setAppUnlocked(true);
      await setSessionFromTokens(data.access_token, data.refresh_token);
      await refreshProfile();
      const prof = data.profile;
      persistAccount({
        phone: normalizePhoneE164(phone) || phone,
        displayName: personName(
          prof?.owner_name,
          selectedAccount?.displayName,
          prof?.business_name
        ),
        pinLength: PIN_LENGTH,
        shopCode: prof?.shop_code || selectedAccount?.shopCode,
        shopName: prof?.business_name || selectedAccount?.shopName,
        email: prof?.email || selectedAccount?.email,
      });
      notify.success(t("Murakaza neza!", "Welcome back!"));
      navigate("/dashboard");
    } catch (e) {
      const raw = e instanceof Error ? e.message : "";
      const retryFromErr =
        e && typeof e === "object" && "retryAfter" in e
          ? Number((e as { retryAfter?: number }).retryAfter) || 0
          : 0;
      let msg: string = labels.invalidPin;
      if (/too many|retry later|lock/i.test(raw)) {
        const secs = retryFromErr || pinRetryAfter || 900;
        if (secs > 0) setPinRetryAfter(secs);
        const mins = Math.ceil(secs / 60);
        msg = t(
          `Wagerageje PIN inshuro nyinshi. Tegereza ~${mins} min.`,
          `Too many PIN attempts. Wait ~${mins} min.`
        );
      } else if (/temporarily unavailable|try again shortly/i.test(raw)) {
        msg = t(
          "Seriveri ntiboneka cyaguye. Gerageza nanone vuba.",
          "Login temporarily unavailable. Try again shortly."
        );
      } else if (/invalid|wrong|incorrect|pin/i.test(raw)) {
        msg = labels.invalidPin;
      } else if (/network|fetch|Failed to fetch|timeout/i.test(raw)) {
        msg = t(
          "Nta interineti / seriveri ntiboneka. Gerageza nanone.",
          "Network or server unavailable. Try again."
        );
      } else if (/non-2xx|Edge Function|FunctionsHttpError/i.test(raw)) {
        msg = t(
          "Kwinjira byanze. Reba PIN cyangwa gerageza nanone.",
          "Sign-in failed. Check your PIN or try again."
        );
      } else if (raw && raw.length < 160 && !/[{}]/.test(raw)) {
        msg = raw;
      }
      setPinError(msg);
      setPinResetToken((n) => n + 1);
    } finally {
      setIsLoading(false);
    }
  };

  if (isCheckingAuth) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 bg-[#FAFAFA] text-[#0F172A]">
        <div
          className="h-10 w-10 rounded-full border-2 border-brand/25 border-t-brand animate-spin"
          aria-hidden
        />
        <p className="text-sm font-medium text-[#64748B]">
          {t("Tegereza...", "Please wait...")}
        </p>
      </div>
    );
  }

  const submitCashierShopCode = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!cashierShopCode.trim()) {
      notify.error(t("Andika Shop Code y'iduka", "Enter the store Shop Code"));
      return;
    }
    if (!cashierPhone.trim()) {
      notify.error(t("Andika numero ya telefone yawe", "Enter your phone number"));
      return;
    }
    if (!cashierName.trim()) {
      notify.error(t("Andika izina ryawe", "Enter your name"));
      return;
    }
    const cleanPhone = normalizePhoneE164(cashierPhone);
    if (!cleanPhone) {
      notify.error(t("Numero ya telefone ntiyemewe", "Invalid phone number"));
      return;
    }
    setIsLoading(true);
    try {
      const shop = await findShopByCode(cashierShopCode);
      setVerifiedShop(shop);
      setCashierFirstPin("");
      setPinError(null);
      setStep("cashier_set_pin");
      notify.success(
        t(`Iduka ribonetse: ${shop.businessName}`, `Shop found: ${shop.businessName}`)
      );
    } catch (err) {
      notify.fromError(err, t("Shop Code ntibonetse", "Shop code not found"));
    } finally {
      setIsLoading(false);
    }
  };

  const onCashierSetPin = (enteredPin: string) => {
    setCashierFirstPin(enteredPin);
    setPinResetToken((n) => n + 1);
    setPinError(null);
    setStep("cashier_confirm_pin");
  };

  const onCashierConfirmPin = async (enteredPin: string) => {
    if (enteredPin !== cashierFirstPin) {
      setPinError(
        t(
          "PIN ntizihura! Ongera ushyireho PIN.",
          "PINs do not match! Please set PIN again."
        )
      );
      setPinResetToken((n) => n + 1);
      setCashierFirstPin("");
      setStep("cashier_set_pin");
      return;
    }
    if (!verifiedShop) {
      notify.error(t("Amakuru y'iduka arabura", "Shop details missing"));
      setStep("cashier_shop_code");
      return;
    }
    setIsLoading(true);
    try {
      const { staff, shop, access_token, refresh_token } = await staffRegisterOrSetPin({
        shopCode: verifiedShop.shopCode,
        phone: cashierPhone,
        name: cashierName,
        pin: enteredPin,
        role: "cashier",
      });

      if (access_token && refresh_token) {
        try {
          await setSessionFromTokens(access_token, refresh_token);
        } catch (sessionErr) {
          console.warn("Could not set live staff auth session:", sessionErr);
        }
      }

      setCashierModeActive(true);
      setAppUnlocked(true);

      persistAccount({
        phone: staff.phone_normalized,
        displayName: staff.name,
        pinLength: PIN_LENGTH,
        shopCode: shop.shopCode,
        shopName: shop.businessName,
        role: "cashier",
        isStaff: true,
      });

      notify.success(
        t(
          `Murakaza neza mu iduka, ${staff.name}!`,
          `Welcome to the shop, ${staff.name}!`
        )
      );
      navigate("/new-sale");
    } catch (err) {
      notify.fromError(
        err,
        t("Ntibyashobotse gushyiraho PIN", "Could not set the PIN")
      );
      setPinResetToken((n) => n + 1);
      setStep("cashier_set_pin");
    } finally {
      setIsLoading(false);
    }
  };

  // ── Screens: one glass card; its steps slide through it ──────────────────
  const regTotal = cloud ? 4 : 3;
  const RANK: Record<Step, number> = {
    home: 0,
    picker: 1,
    phone_login: 1,
    register: 1,
    cashier_shop_code: 1,
    pin: 2,
    register_you: 2,
    cashier_set_pin: 2,
    register_pin: 3,
    cashier_confirm_pin: 3,
    email_otp: 4,
    confirm: 5,
  };
  const viewStep: Step =
    (step === "pin" && !selectedAccount) ||
    (step === "confirm" && !confirmData) ||
    ((step === "cashier_set_pin" || step === "cashier_confirm_pin") && !verifiedShop) ||
    (step === "picker" && rememberedAccounts.length === 0)
      ? "home"
      : step;

  const phoneRow = (id: string, placeholder: string) => (
    <div className="flex gap-2">
      <span className="sf-input flex w-auto shrink-0 items-center px-3 text-[15px] font-semibold text-slate-500" aria-hidden="true">
        +250
      </span>
      <input
        id={id}
        type="tel"
        inputMode="tel"
        autoComplete="tel-national"
        value={phoneLocal}
        onChange={(e) => setPhoneLocal(e.target.value.replace(/[^\d]/g, "").slice(0, 10))}
        placeholder={placeholder}
        className="sf-input"
      />
    </div>
  );

  const avatar = (name: string) => (
    <span className="text-[17px] font-bold text-blue-700 dark:text-blue-300">{name.charAt(0).toUpperCase()}</span>
  );

  let card: Omit<AuthStepCardProps, "stepKey" | "rank" | "shake">;
  switch (viewStep) {
    case "register":
      card = {
        progress: { index: 0, total: regTotal },
        onBack: goBack,
        icon: <Store size={20} />,
        title: t("Iduka ryawe", "Your shop"),
        hint: t("Iri zina rizagaragara kuri resi zawe.", "This name appears on your receipts."),
        primary: { label: t("Komeza", "Next"), onClick: () => void nextFromShop(), busy: nameStatus === "checking" },
        children: (
          <div className="space-y-3.5">
            <div>
              <label htmlFor="auth-field-4" className="ac-label">{t("Izina ry'iduka", "Shop name")}</label>
              <input
                id="auth-field-4"
                value={businessName}
                onChange={(e) => {
                  setBusinessName(e.target.value);
                  setNameStatus("idle");
                }}
                onBlur={() => businessName.trim().length >= 2 && void checkShopName(businessName)}
                placeholder={t("urugero: Kigali Mini Market", "e.g. Kigali Mini Market")}
                autoComplete="organization"
                className="sf-input"
              />
              <p className="mt-1.5 min-h-[16px] text-[12px]" aria-live="polite">
                {nameStatus === "checking" ? <span className="text-slate-400">{t("Turareba…", "Checking…")}</span> : null}
                {nameStatus === "ok" ? <span className="text-emerald-600">✓ {t("Iri zina rirahari", "This name is free")}</span> : null}
                {nameStatus === "taken" ? (
                  <span className="text-rose-600">{t("Iri zina ryarafashwe. Hitamo irindi.", "This name is taken. Choose another.")}</span>
                ) : null}
              </p>
            </div>
            <div>
              <label htmlFor="auth-field-5" className="ac-label">{t("Ubwoko bw'ubucuruzi", "Type of business")}</label>
              <select
                id="auth-field-5"
                value={businessCategory}
                onChange={(e) => setBusinessCategory(e.target.value)}
                className="sf-input appearance-none bg-[length:16px] bg-[right_14px_center] bg-no-repeat pr-10"
                style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%2394a3b8' stroke-width='2.5'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")" }}
              >
                {BUSINESS_CATEGORIES.map((category) => (
                  <option key={category.id} value={category.id}>
                    {lang === "rw" ? category.rw : category.en}
                  </option>
                ))}
              </select>
            </div>
          </div>
        ),
      };
      break;

    case "register_you":
      card = {
        progress: { index: 1, total: regTotal },
        onBack: goBack,
        icon: <UserRound size={20} />,
        title: t("Ibyawe", "About you"),
        hint: t("Uzajya winjira ukoresheje iyi numero.", "You will sign in with this phone number."),
        primary: { label: t("Komeza", "Next"), onClick: nextFromYou },
        children: (
          <div className="space-y-3.5">
            <div>
              <label htmlFor="auth-field-6" className="ac-label">{t("Izina ryawe", "Your name")}</label>
              <input
                id="auth-field-6"
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                placeholder={t("urugero: Uwase Marie", "e.g. Uwase Marie")}
                autoComplete="name"
                className="sf-input"
              />
            </div>
            <div>
              <label htmlFor="auth-field-8" className="ac-label">{t("Telefone", "Phone")}</label>
              {phoneRow("auth-field-8", "78xxxxxxx")}
            </div>
            <div>
              <label htmlFor="auth-field-7" className="ac-label">
                {t("Email", "Email")} <span className="font-normal text-slate-400">{t("(si ngombwa)", "(optional)")}</span>
              </label>
              <input
                id="auth-field-7"
                type="email"
                inputMode="email"
                autoCapitalize="none"
                autoCorrect="off"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@email.com"
                className="sf-input"
              />
              <p className="mt-1.5 text-[11.5px] leading-snug text-slate-400">
                {cloud
                  ? t("Code izaza kuri WhatsApp. Email ibika shop code yawe gusa.", "Your code comes by WhatsApp. Email only keeps a copy of your shop code.")
                  : t("Ibika kopi ya shop code yawe.", "Keeps a copy of your shop code.")}
              </p>
            </div>
          </div>
        ),
      };
      break;

    case "register_pin":
      card = {
        progress: { index: 2, total: regTotal },
        onBack: goBack,
        icon: <Lock size={20} />,
        title: t("Hitamo PIN", "Choose a PIN"),
        hint: t("Imibare 4 uzajya ufunguza Sella buri munsi.", "4 digits you will use to open Sella every day."),
        primary: {
          label: cloud ? t("Ohereza code", "Send my code") : t("Fungura iduka", "Create my shop"),
          onClick: () => void registerShop(),
          busy: isLoading,
          disabled: nameStatus === "taken",
        },
        children: (
          <div className="space-y-3.5">
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="auth-field-9" className="ac-label">PIN</label>
                <input
                  id="auth-field-9"
                  type="password"
                  inputMode="numeric"
                  autoComplete="new-password"
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
                  placeholder="••••"
                  className="sf-input sf-big text-center tracking-[0.5em]"
                />
              </div>
              <div>
                <label htmlFor="auth-field-10" className="ac-label">{t("Yisubiremo", "Repeat it")}</label>
                <input
                  id="auth-field-10"
                  type="password"
                  inputMode="numeric"
                  autoComplete="new-password"
                  value={confirmPin}
                  onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
                  placeholder="••••"
                  className="sf-input sf-big text-center tracking-[0.5em]"
                />
              </div>
            </div>
            {pin.length === 4 && confirmPin.length === 4 ? (
              <p className={`text-[12px] ${pin === confirmPin ? "text-emerald-600" : "text-rose-600"}`} aria-live="polite">
                {pin === confirmPin ? `✓ ${t("PIN zirahura", "PINs match")}` : t("PIN ntizihura", "PINs do not match")}
              </p>
            ) : null}
            <label
              htmlFor="auth-terms"
              className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-3 transition-colors ${
                termsTicked ? "border-blue-300 bg-blue-50/70 dark:border-blue-500/40 dark:bg-blue-500/10" : "border-slate-200 bg-white/60 dark:border-slate-700 dark:bg-transparent"
              }`}
            >
              <input
                id="auth-terms"
                type="checkbox"
                checked={termsTicked}
                onChange={(e) => {
                  setTermsTicked(e.target.checked);
                  e.currentTarget.removeAttribute("aria-invalid");
                }}
                className="mt-0.5 h-5 w-5 shrink-0 accent-blue-600"
              />
              <span className="text-[12.5px] leading-snug text-slate-600 dark:text-slate-300">
                {t("Nemera ", "I agree to the ")}
                <Link to="/terms" className="font-medium text-blue-600 underline">{t("Amabwiriza", "Terms of Use")}</Link>
                {t(" na ", " and ")}
                <Link to="/privacy" className="font-medium text-blue-600 underline">{t("Politiki y'ibanga", "Privacy Policy")}</Link>
                {t(" bya Sella.", " of Sella.")}
              </span>
            </label>
          </div>
        ),
      };
      break;

    case "email_otp":
      card = {
        progress: { index: 3, total: 4 },
        onBack: goBack,
        icon: otpChannel === "whatsapp" ? <MessageCircle size={20} /> : <Mail size={20} />,
        title: otpChannel === "whatsapp" ? t("Emeza numero yawe", "Confirm your phone") : t("Emeza email yawe", "Confirm your email"),
        hint: !emailOtpSent
          ? t("Andika code y'imibare 6.", "Enter the 6-digit code.")
          : otpChannel === "whatsapp"
            ? t(`Twohereje code kuri WhatsApp ya ${e164}.`, `We sent a code to WhatsApp on ${e164}.`)
            : t(`Twohereje code kuri ${normalizeEmail(email)}.`, `We sent a code to ${normalizeEmail(email)}.`),
        primary: {
          label: t("Emeza ufungure iduka", "Confirm and create shop"),
          onClick: () => void completeCloudRegister(),
          busy: isLoading,
          disabled: emailOtp.length < 6,
          tone: "green",
        },
        children: (
          <div className="space-y-3">
            <label htmlFor="auth-otp" className="sr-only">{t("Code y'imibare 6", "6-digit code")}</label>
            <input
              id="auth-otp"
              value={emailOtp}
              onChange={(e) => setEmailOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder="••••••"
              className="sf-input sf-big h-14 text-center font-mono text-2xl tracking-[0.45em]"
              inputMode="numeric"
              autoComplete="one-time-code"
              data-autofocus
            />
            <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
              <button
                type="button"
                className="font-semibold text-blue-600 disabled:text-slate-400"
                disabled={isLoading || emailOtpCooldown > 0}
                onClick={() => {
                  setIsLoading(true);
                  void sendSignupCode(otpChannel)
                    .catch((e) => notify.fromError(e, t("Kohereza code byanze", "Could not send code")))
                    .finally(() => setIsLoading(false));
                }}
              >
                {emailOtpCooldown > 0 ? t(`Ongera wohereze (${emailOtpCooldown}s)`, `Resend in ${emailOtpCooldown}s`) : t("Ongera wohereze code", "Resend code")}
              </button>
              {otpChannel === "whatsapp" && normalizeEmail(email) ? (
                <button
                  type="button"
                  className="inline-flex items-center gap-1 font-medium text-slate-500"
                  disabled={isLoading}
                  onClick={() => {
                    setIsLoading(true);
                    void sendSignupCode("email")
                      .catch((e) => notify.fromError(e, t("Kohereza code byanze", "Could not send code")))
                      .finally(() => setIsLoading(false));
                  }}
                >
                  <Mail size={13} /> {t("Yohereze kuri email", "Send to my email")}
                </button>
              ) : null}
            </div>
            <p className="text-[11.5px] leading-snug text-slate-400">
              {otpChannel === "whatsapp"
                ? t("Reba ubutumwa bwa Sella kuri WhatsApp. Code imara iminota 15.", "Look for the Sella message on WhatsApp. Codes last 15 minutes.")
                : t("Reba no muri Spam. Code imara iminota 15.", "Check Spam too. Codes last 15 minutes.")}
            </p>
          </div>
        ),
      };
      break;

    case "confirm": {
      const cd = confirmData!;
      card = {
        icon: <CheckCircle2 size={21} className="text-emerald-600" />,
        title: t("Iduka ryawe ryiteguye!", "Your shop is ready!"),
        hint: t("Aya ni amakuru y'iduka ryawe.", "Here are your shop's details."),
        primary: {
          label: t("Tangira gukoresha Sella", "Start using Sella"),
          tone: "green",
          onClick: () => {
            setAppUnlocked(true);
            navigate("/dashboard");
          },
        },
        children: (
          <div className="space-y-3">
            <dl className="divide-y divide-slate-100 rounded-2xl border border-slate-100 bg-white/70 px-4 text-[13.5px] dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900/40">
              <div className="flex justify-between gap-3 py-2.5">
                <dt className="text-slate-500">{t("Iduka", "Shop")}</dt>
                <dd className="truncate font-semibold">{cd.businessName}</dd>
              </div>
              <div className="flex justify-between gap-3 py-2.5">
                <dt className="text-slate-500">{t("Telefone", "Phone")}</dt>
                <dd className="font-semibold tabular-nums">{cd.phone}</dd>
              </div>
              {visibleEmail(cd.email) ? (
                <div className="flex justify-between gap-3 py-2.5">
                  <dt className="text-slate-500">Email</dt>
                  <dd className="truncate font-semibold">{visibleEmail(cd.email)}</dd>
                </div>
              ) : null}
            </dl>
            <div className="rounded-2xl border border-blue-100 bg-blue-50/80 p-3.5 text-center dark:border-blue-500/25 dark:bg-blue-500/10">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-blue-700/70 dark:text-blue-300/70">Shop code</p>
              <p className="mt-1 font-mono text-[26px] font-bold tracking-[0.16em] text-blue-700 dark:text-blue-300">{cd.shopCode}</p>
              <button
                type="button"
                className="mt-1 inline-flex items-center gap-1 text-[12.5px] font-semibold text-blue-600"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(cd.shopCode);
                    notify.success(t("Shop code yakoporowe", "Shop code copied"));
                  } catch {
                    notify.info(t("Yandike ku rupapuro", "Write it down instead"));
                  }
                }}
              >
                <Copy size={13} /> {t("Kopora", "Copy")}
              </button>
            </div>
            <p className="text-[12px] leading-snug text-slate-500">
              {cd.emailSent
                ? t("Twayohereje no kuri email yawe.", "We also sent it to your email.")
                : t("Yandike cyangwa uyifotore: abakozi bawe bayikenera kugira ngo binjire.", "Write it down or take a screenshot: your cashiers need it to sign in.")}
            </p>
          </div>
        ),
      };
      break;
    }

    case "picker":
      card = {
        progress: { index: 0, total: 2 },
        onBack: goBack,
        icon: <Store size={20} />,
        title: t("Hitamo iduka", "Choose your shop"),
        hint: t("Hanyuma wandike PIN yawe.", "Then enter your PIN."),
        children: (
          <div className="space-y-2.5">
            {rememberedAccounts.map((account) => (
              <AuthChoice
                key={account.phone}
                icon={avatar(account.shopName || account.displayName)}
                title={
                  <>
                    {account.shopName || account.displayName}
                    {account.isStaff ? (
                      <span className="ml-1.5 rounded-md bg-blue-50 px-1.5 py-0.5 align-middle text-[10.5px] font-bold text-blue-700">{t("Umukozi", "Cashier")}</span>
                    ) : null}
                  </>
                }
                hint={account.isStaff ? `${account.displayName} · ${account.phone}` : account.phone}
                onClick={() => {
                  setSelectedAccount(account);
                  setLastAccountPhone(account.phone);
                  setPinError(null);
                  setPinVia("picker");
                  setStep("pin");
                }}
                trailing={
                  <button
                    type="button"
                    className="absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
                    aria-label={t(`Kura ${account.shopName || account.displayName} kuri iyi telefone`, `Remove ${account.shopName || account.displayName} from this phone`)}
                    onClick={() => removeAccount(account.phone)}
                  >
                    <X size={15} />
                  </button>
                }
              />
            ))}
            <AuthChoice tone="green" icon={<Plus size={19} />} title={t("Andikisha iduka rishya", "Register a new shop")} onClick={() => setStep("register")} />
            <button type="button" className="w-full pt-1 text-center text-[13px] font-semibold text-blue-600" onClick={() => setStep("phone_login")}>
              {t("Injira na numero indi", "Sign in with another phone")}
            </button>
          </div>
        ),
      };
      break;

    case "phone_login":
      card = {
        progress: { index: 0, total: 2 },
        onBack: goBack,
        icon: <Phone size={20} />,
        title: t("Injira", "Sign in"),
        hint: t("Andika numero wiyandikishijeho.", "Type the phone number you registered with."),
        primary: {
          label: t("Komeza", "Next"),
          disabled: !phoneLocal || isLoading,
          onClick: () => {
            if (!e164) {
              flagField("auth-login-phone", t("Numero ntiyemewe", "This phone number is not valid"));
              return;
            }
            setSelectedAccount(accountForPhoneLogin(e164));
            setPinError(null);
            setPinVia("phone");
            setStep("pin");
          },
        },
        children: (
          <div>
            <label htmlFor="auth-login-phone" className="ac-label">{t("Numero ya telefone", "Phone number")}</label>
            {phoneRow("auth-login-phone", "788 123 456")}
          </div>
        ),
      };
      break;

    case "pin": {
      const acct = selectedAccount!;
      card = {
        progress: pinVia === "direct" ? undefined : { index: 1, total: 2 },
        onBack: pinVia === "direct" && rememberedAccounts.length <= 1 ? undefined : goBack,
        icon: avatar(acct.shopName || acct.displayName),
        title: acct.shopName || acct.displayName,
        hint: (
          <>
            {acct.shopCode ? <span className="font-mono tracking-[0.12em]">{acct.shopCode}</span> : null}
            {acct.isStaff ? (
              <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-blue-700">
                <Users size={11} /> {t("Umukozi", "Cashier")}
              </span>
            ) : null}
          </>
        ),
        children: (
          <div className="pt-1">
            <PinDialPad
              compact
              onComplete={loginWithPin}
              isLoading={isLoading || pinRetryAfter > 0}
              displayName={acct.displayName}
              pinLength={PIN_LENGTH}
              resetToken={pinResetToken}
              errorMessage={
                pinRetryAfter > 0
                  ? t(`Tegereza ${Math.ceil(pinRetryAfter / 60)} min (${pinRetryAfter}s)`, `Wait ${Math.ceil(pinRetryAfter / 60)} min (${pinRetryAfter}s)`)
                  : pinError
              }
            />
            <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-3.5 text-[12.5px] dark:border-slate-800">
              <Link to="/forgot-password" className="font-semibold text-blue-600">
                {t("Wibagiwe PIN?", "Forgot PIN?")}
              </Link>
              <button
                type="button"
                className="font-medium text-slate-500"
                onClick={() => {
                  setSelectedAccount(null);
                  setPinError(null);
                  setStep(rememberedAccounts.length > 1 ? "picker" : "home");
                }}
              >
                {rememberedAccounts.length > 1 ? t("Hindura iduka", "Switch shop") : t("Iduka rindi", "Another shop")}
              </button>
            </div>
          </div>
        ),
      };
      break;
    }

    case "cashier_shop_code":
      card = {
        progress: { index: 0, total: 3 },
        onBack: goBack,
        icon: <Users size={20} />,
        title: t("Injira nk'umukozi", "Join as a cashier"),
        hint: t("Saba nyir'iduka Shop Code yaryo.", "Ask the shop owner for the shop code."),
        primary: { label: t("Komeza", "Next"), onClick: () => void submitCashierShopCode(), busy: isLoading },
        children: (
          <div className="space-y-3.5">
            <div>
              <label htmlFor="auth-field-1" className="ac-label">Shop code</label>
              <input
                id="auth-field-1"
                value={cashierShopCode}
                onChange={(e) => setCashierShopCode(e.target.value.toUpperCase())}
                placeholder="SEL-8421"
                autoCapitalize="characters"
                autoComplete="off"
                className="sf-input text-center font-mono text-[18px] font-bold uppercase tracking-[0.2em]"
              />
            </div>
            <div>
              <label htmlFor="auth-field-3" className="ac-label">{t("Izina ryawe", "Your name")}</label>
              <input
                id="auth-field-3"
                value={cashierName}
                onChange={(e) => setCashierName(e.target.value)}
                placeholder={t("urugero: Aline", "e.g. Aline")}
                autoComplete="name"
                className="sf-input"
              />
            </div>
            <div>
              <label htmlFor="auth-field-2" className="ac-label">{t("Telefone yawe", "Your phone")}</label>
              <input
                id="auth-field-2"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                value={cashierPhone}
                onChange={(e) => setCashierPhone(e.target.value)}
                placeholder="0788 123 456"
                className="sf-input"
              />
            </div>
          </div>
        ),
      };
      break;

    case "cashier_set_pin":
    case "cashier_confirm_pin": {
      const first = viewStep === "cashier_set_pin";
      card = {
        progress: { index: first ? 1 : 2, total: 3 },
        onBack: goBack,
        icon: <Lock size={20} />,
        title: first ? t("Shyiraho PIN yawe", "Set your PIN") : t("Emeza PIN yawe", "Confirm your PIN"),
        hint: first
          ? t(`Iduka: ${verifiedShop!.businessName}. Hitamo imibare 4.`, `Shop: ${verifiedShop!.businessName}. Choose 4 digits.`)
          : t("Yongere uyandike kugira ngo tumenye ko ari yo.", "Type it once more to be sure."),
        children: (
          <div className="pt-1">
            <PinDialPad
              compact
              onComplete={first ? onCashierSetPin : onCashierConfirmPin}
              isLoading={isLoading}
              displayName={cashierName}
              pinLength={PIN_LENGTH}
              resetToken={pinResetToken}
              errorMessage={pinError}
            />
          </div>
        ),
      };
      break;
    }

    default: {
      const returning = rememberedAccounts.length > 0;
      card = {
        title: returning ? t("Murakaza neza", "Welcome back") : t("Injira cyangwa wiyandikishe", "Sign in or register"),
        hint: t("Wiyandikisha rimwe; ubundi ufunguza PIN y'imibare 4.", "Register once, then open with a 4-digit PIN."),
        children: (
          <div className="space-y-2.5">
            {returning ? null : <SocialSignInButtons mode="login" />}
            <button
              type="button"
              className="ac-primary mt-0"
              onClick={() => (returning ? goToRememberedPin(rememberedAccounts) : setStep("register"))}
            >
              {returning ? <KeyRound size={17} aria-hidden /> : <Plus size={18} aria-hidden />}
              {returning ? t("Fungura na PIN", "Unlock with PIN") : t("Andikisha iduka ryawe", "Register your shop")}
            </button>
            {returning ? (
              <AuthChoice tone="green" icon={<Plus size={19} />} title={t("Andikisha iduka rishya", "Register a new shop")} onClick={() => setStep("register")} />
            ) : (
              <AuthChoice
                icon={<LogIn size={19} />}
                title={t("Injira", "Sign in")}
                hint={t("Mfite iduka kuri Sella", "I already have a shop on Sella")}
                onClick={() => setStep("phone_login")}
              />
            )}
            {returning ? (
              <AuthChoice tone="blue" icon={<LogIn size={19} />} title={t("Injira na numero indi", "Sign in with another phone")} onClick={() => setStep("phone_login")} />
            ) : null}
            <AuthChoice
              tone="violet"
              icon={<Users size={19} />}
              title={t("Ndi umukozi w'iduka", "I work at a shop")}
              hint={t("Mfite Shop Code ya nyir'iduka", "I have the owner's shop code")}
              onClick={() => {
                setCashierShopCode("");
                setCashierName("");
                setCashierPhone("");
                setVerifiedShop(null);
                setPinError(null);
                setStep("cashier_shop_code");
              }}
            />
          </div>
        ),
      };
    }
  }

  const onHome = viewStep === "home";
  const introOn = showIntro && onHome;

  return (
    <div className={`sella-auth-home ac-scene${introOn ? " si-full" : ""} relative flex min-h-screen flex-col items-center justify-center px-4 pb-[max(1.25rem,env(safe-area-inset-bottom),var(--sella-safe-bottom-floor))] pt-[max(1.25rem,calc(var(--sella-safe-top-floor)+0.75rem),env(safe-area-inset-top))] sella-hero-bg`}>
      <div className="absolute right-4 z-10 top-[max(1rem,calc(max(var(--sella-safe-top-floor),env(safe-area-inset-top,0px))+0.35rem))]">
        <LanguagePicker compact />
      </div>
      <aside className="sella-auth-brand">
        <BrandMark variant="logo" size="lg" className="self-start" />
        <h2>{t(BRAND.taglineRw, BRAND.taglineProduct)}</h2>
        <p className="text-xs text-slate-500">{labels.madeForRwanda}</p>
      </aside>

      <main className="sella-auth-home-main relative flex w-full flex-1 flex-col items-center justify-center pb-2 pt-12 sm:p-6">
        {introOn ? (
          <SellaIntro
            lang={lang}
            onStart={() => setShowIntro(false)}
            onSignIn={() => {
              setShowIntro(false);
              setStep("phone_login");
            }}
          />
        ) : (
          <>
            <div key={onHome ? "brand-big" : "brand-small"} className={`ac-brand flex flex-col items-center ${onHome ? "mb-5" : "mb-3.5"}`}>
              {onHome ? (
                <BrandMark variant="logo" size="hero" className="[&>*]:!w-[min(40vw,150px)] sm:[&>*]:!w-[172px]" />
              ) : (
                <BrandMark variant="icon" size="md" />
              )}
            </div>

            <AuthStepCard {...card} stepKey={viewStep} rank={RANK[viewStep]} shake={shake} />
          </>
        )}

        {onHome ? (
          <p className="mt-5 text-center text-[11.5px] text-slate-400">
            <Link to="/terms" className="hover:underline">{t("Amabwiriza", "Terms of Use")}</Link>
            {"  ·  "}
            <Link to="/privacy" className="hover:underline">{t("Politiki y'ibanga", "Privacy Policy")}</Link>
          </p>
        ) : null}
      </main>
    </div>
  );
};

export default AuthPage;
