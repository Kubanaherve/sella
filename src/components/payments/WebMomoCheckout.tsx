import React, { useState, useMemo, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Smartphone,
  CheckCircle2,
  Copy,
  Check,
  AlertCircle,
  Loader2,
  X,
  RotateCw,
  Play,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { getSupabase } from "@/integrations/supabase/client";
import { getPaymentStatus, startPaypackCashin } from "@/services/billing";
import { formatRwf } from "@/lib/plans";
import { isNativeApp } from "@/lib/platform";
import { useAppLanguage } from "@/i18n/useAppLanguage";
import { useAuth } from "@/contexts/AuthContext";
import { ProMembershipNotice } from "@/components/ProMembershipNotice";
import { COMPANY } from "@/lib/company";
import { toast } from "sonner";
import { getCheckoutText } from "./checkoutCopy";
import { normalizePhoneE164 } from "@/lib/phone";
import { setAppUnlocked } from "@/lib/appUnlock";

export interface WebMomoCheckoutProps {
  merchantCode?: string;
  companyName?: string;
  standalone?: boolean;
  onInitiatePayment?: (payload: {
    plan: "normal" | "pro";
    interval: "monthly" | "yearly";
    phone: string;
    amount: number;
  }) => Promise<{ referenceId: string }>;
  paymentStatus?: "idle" | "prompt_sent" | "polling" | "confirmed" | "failed";
  onSuccess?: () => void;
  onClose?: () => void;
}

function formatGroupedRwPhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  let local = digits.startsWith("250") ? digits.slice(3) : digits;
  if (local.length === 9 && local.startsWith("7")) local = `0${local}`;
  if (local.length > 12) local = local.slice(0, 12);

  if (local.length <= 4) return local;
  if (local.length <= 7) return `${local.slice(0, 4)} ${local.slice(4)}`;
  return `${local.slice(0, 4)} ${local.slice(4, 7)} ${local.slice(7)}`;
}

/** Sampled from the encoded guide videos (mid-edge pixel, frame @1s and @9s). */
export const GUIDE_EDGE_COLOR = "#020816";
const GUIDE_LENGTH_S = 18;
const GUIDE_FADE_MS = 240;
const GUIDE_STEPS = [
  // Mirrors the step titles burned into the guide videos.
  { start: 0, end: 3, en: "Choose your plan", rw: "Hitamo ifatabuguzi" },
  { start: 3, end: 7, en: "Enter your MoMo number", rw: "Andika nimero ya MoMo" },
  { start: 7, end: 12.5, en: "Approve with your PIN", rw: "Emeza ukoresheje PIN" },
  { start: 12.5, end: 15.5, en: "Payment confirmed", rw: "Ubwishyu bwemejwe" },
  { start: 15.5, end: 18, en: "Your shop is unlocked", rw: "Iduka ryawe rirafunguye" },
] as const;

/**
 * Feathers all four edges to fully transparent *inside* the video box (linear
 * masks guarantee alpha 0 at every edge), plus a soft radial vignette for the
 * corners. Layers are intersected.
 */
const GUIDE_MASK = [
  "linear-gradient(to right, transparent 0%, #000 12%, #000 88%, transparent 100%)",
  "linear-gradient(to bottom, transparent 0%, #000 6%, #000 88%, transparent 100%)",
  "radial-gradient(ellipse 76% 78% at 50% 50%, #000 52%, rgba(0,0,0,0.65) 72%, transparent 96%)",
].join(", ");

function useMinWidth(px: number): boolean {
  const query = `(min-width: ${px}px)`;
  const [matches, setMatches] = useState(
    () => typeof window !== "undefined" && !!window.matchMedia?.(query).matches
  );
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia(query);
    const sync = () => setMatches(mq.matches);
    sync();
    mq.addEventListener?.("change", sync);
    return () => mq.removeEventListener?.("change", sync);
  }, [query]);
  return matches;
}

function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 9) return phone;
  const local = digits.startsWith("250") ? digits.slice(3) : digits;
  if (local.length === 10) {
    return `+250 ${local.slice(0, 4)} ••• ${local.slice(7)}`;
  }
  return `+250 ${local.slice(0, 3)} ••• ${local.slice(-2)}`;
}

export const WebMomoCheckout: React.FC<WebMomoCheckoutProps> = ({
  merchantCode: propMerchantCode,
  companyName: propCompanyName,
  standalone = false,
  onInitiatePayment,
  paymentStatus: propPaymentStatus,
  onSuccess,
}) => {
  // Standalone /subscribe owns the page h1; embedded in Billing it sits under the page title.
  const TitleTag = standalone ? "h1" : "h2";
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const lang = useAppLanguage();
  const rw = lang === "rw";
  const text = (en: string, rwText: string) => (rw ? rwText : en);
  const tc = (key: Parameters<typeof getCheckoutText>[0], vars?: Record<string, string | number>) =>
    getCheckoutText(key, lang, vars);
  const {
    profile,
    isAuthenticated,
    isLoading: authLoading,
    refreshProfile,
    refreshSubscription,
    setSessionFromTokens,
  } = useAuth();

  const rawCode =
    propMerchantCode ||
    import.meta.env.VITE_MOMO_MERCHANT_CODE ||
    "658054";

  const cleanMerchantDigits = rawCode.replace(/\D/g, "");
  const merchantCode =
    cleanMerchantDigits && cleanMerchantDigits !== "18281"
      ? cleanMerchantDigits
      : "658054";

  const companyName =
    propCompanyName ||
    COMPANY.legalName ||
    "KUBANA FRIEND TECHNOLOGIES LTD";

  const initialPlan =
    searchParams.get("product") === "normal" ? "normal" : "pro";
  const initialInterval =
    searchParams.get("interval") === "annual" ? "yearly" : "monthly";

  const [plan, setPlan] = useState<"normal" | "pro">(initialPlan);
  const [interval, setInterval] = useState<"monthly" | "yearly">(initialInterval);

  const [phone, setPhone] = useState(() => {
    const raw = (profile && "phone" in profile && profile.phone) || "";
    return formatGroupedRwPhone(String(raw));
  });
  const [pin, setPin] = useState("");
  const [signInLoading, setSignInLoading] = useState(false);
  const [signInError, setSignInError] = useState("");

  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedUssd, setCopiedUssd] = useState(false);
  const [manualFlipped, setManualFlipped] = useState(false);
  const [cardTilt, setCardTilt] = useState({ rx: 0, ry: 0 });
  const [internalStatus, setInternalStatus] = useState<
    "idle" | "prompt_sent" | "polling" | "confirmed" | "failed"
  >("idle");
  const [referenceId, setReferenceId] = useState("");
  const paypackPoll = useRef(false);
  const onSuccessRef = useRef(onSuccess);
  onSuccessRef.current = onSuccess;
  const [errorMessage, setErrorMessage] = useState("");
  const [, setStatusCheckCount] = useState(0);

  const activeStatus = propPaymentStatus || internalStatus;
  const normalizedDigits = phone.replace(/\D/g, "");
  const sandboxReviewer = normalizedDigits === "46733123454";
  const isPromptActive = activeStatus === "prompt_sent" || activeStatus === "polling";
  const isCardFlipped = isPromptActive || manualFlipped;

  const amount = useMemo(() => {
    const base = plan === "pro" ? 48500 : 27000;
    return interval === "yearly" ? base * 10 : base;
  }, [plan, interval]);

  const operator = useMemo(() => {
    const clean = phone.replace(/\D/g, "");
    if (clean.includes("46733123454")) {
      return {
        name: "MTN MoMo Sandbox",
        carrier: "mtn" as const,
        ussd: `*182*8*1*${merchantCode}#`,
        pushPrompt: "*182*7*1#",
      };
    }
    const local = clean.startsWith("250") ? clean.slice(3) : clean;
    if (/^(078|079)/.test(local)) {
      return {
        name: "MTN MoMoPay",
        carrier: "mtn" as const,
        ussd: `*182*8*1*${merchantCode}#`,
        pushPrompt: "*182*7*1#",
      };
    }
    if (/^(072|073)/.test(local)) {
      return {
        name: "Airtel Money",
        carrier: "airtel" as const,
        ussd: `*500*4*${merchantCode}#`,
        pushPrompt: "*500*4#",
      };
    }
    return null;
  }, [phone, merchantCode]);

  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const nextGrouped = formatGroupedRwPhone(e.target.value);
    setPhone(nextGrouped);
    const digitCount = nextGrouped.replace(/\D/g, "").length;
    const subtleYaw = ((digitCount % 5) - 2) * 2.5;
    setCardTilt({ rx: 3, ry: subtleYaw });
  };

  const handleCopyMerchant = () => {
    navigator.clipboard.writeText(merchantCode);
    setCopiedCode(true);
    toast.success(tc("copied"));
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleCopyUssd = () => {
    if (!operator) return;
    navigator.clipboard.writeText(operator.ussd);
    setCopiedUssd(true);
    toast.success(tc("copied"));
    setTimeout(() => setCopiedUssd(false), 2000);
  };

  const handleInlineSignIn = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSignInError("");
    const cleanPhone = normalizePhoneE164(phone) || phone.trim();
    const cleanPin = pin.trim();

    if (!cleanPhone || cleanPhone.replace(/\D/g, "").length < 8) {
      setSignInError(text("Enter a valid shop phone number.", "Andika nimero ya telefoni y'iduka neza."));
      return;
    }
    if (!/^\d{4}$/.test(cleanPin)) {
      setSignInError(text("Enter your 4-digit PIN.", "Andika PIN y'imibare 4."));
      return;
    }

    setSignInLoading(true);
    try {
      const { data, error } = await getSupabase().functions.invoke("pin-login", {
        body: { phone: cleanPhone, pin: cleanPin },
      });

      if (error) {
        throw new Error(error.message || text("Sign in failed.", "Kwinjira ntibyakunze."));
      }

      if (data?.error) throw new Error(String(data.error));
      if (!data?.access_token || !data?.refresh_token) {
        throw new Error(text("The sign-in response was incomplete.", "Amakuru yo kwinjira ntiyuzuye."));
      }

      setAppUnlocked(true);
      await setSessionFromTokens(data.access_token, data.refresh_token);
      await refreshProfile();
      await refreshSubscription();
      setPhone(formatGroupedRwPhone(phone));
      setPin("");
      toast.success(text("Signed in. Your phone is ready for the MoMo prompt.", "Winjiye neza. Telefoni yawe yiteguye kwakira ubusabe bwa MoMo."));
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : text("Sign in failed.", "Kwinjira ntibyakunze.");
      setSignInError(message);
      toast.error(message);
    } finally {
      setSignInLoading(false);
    }
  };

  const handleStartPayment = async () => {
    setErrorMessage("");
    const cleanDigits = phone.replace(/\D/g, "");
    const cleanLocal = cleanDigits.startsWith("250") ? cleanDigits.slice(3) : cleanDigits;
    const isSandboxReviewer = cleanDigits === "46733123454" || cleanLocal === "46733123454";

    if (!isSandboxReviewer && (!cleanLocal || cleanLocal.length !== 10 || !cleanLocal.startsWith("07"))) {
      setErrorMessage(tc("invalid_phone"));
      toast.error(tc("invalid_phone"));
      return;
    }
    if (!isAuthenticated) {
      setSignInError(text("Sign in with your shop phone and 4-digit PIN first.", "Banza winjire ukoresheje telefoni y'iduka na PIN y'imibare 4."));
      return;
    }

    try {
      if (onInitiatePayment) {
        paypackPoll.current = false;
        setInternalStatus("prompt_sent");
        const res = await onInitiatePayment({
          plan,
          interval,
          phone: `+250${cleanLocal.replace(/^0/, "")}`,
          amount,
        });
        setReferenceId(res.referenceId);
        setInternalStatus("polling");
        return;
      }

      setInternalStatus("prompt_sent");
      const { data } = await getSupabase().auth.getSession();
      const token = data.session?.access_token;

      if (!token) {
        setSignInError(text("Sign in with your shop phone and 4-digit PIN first.", "Banza winjire ukoresheje telefoni y'iduka na PIN y'imibare 4."));
        setInternalStatus("idle");
        return;
      }

      const started = await startPaypackCashin({
        phone: cleanLocal,
        plan: interval === "yearly" ? "annual" : "monthly",
        product: plan,
        network: operator?.carrier === "airtel" ? "airtel" : "mtn",
      });
      if (!started.payment_id) {
        throw new Error(
          started.message ||
            (rw
              ? "Gusaba kwishyura ntibikunze. Ongera ugerageze."
              : "Could not initiate payment. Please try again.")
        );
      }
      paypackPoll.current = true;
      setReferenceId(started.payment_id);
      setInternalStatus("polling");
      setStatusCheckCount(0);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMessage(msg);
      setInternalStatus("failed");
      toast.error(msg);
    }
  };

  useEffect(() => {
    if (activeStatus !== "polling" || !referenceId) return;

    let cancelled = false;

    const checkStatus = async () => {
      try {
        const { data } = await getSupabase().auth.getSession();
        const token = data.session?.access_token;
        if (!token) return;

        const body = paypackPoll.current
          ? await getPaymentStatus({ payment_id: referenceId })
          : await fetch(`/api/payments/status/${referenceId}`, {
              headers: { Authorization: `Bearer ${token}` },
            }).then((res) => res.json().catch(() => ({})));

        if (cancelled) return;
        setStatusCheckCount((c) => c + 1);

        const confirmed = paypackPoll.current
          ? Boolean(body.confirmed)
          : body.status === "SUCCESSFUL";
        const failed = paypackPoll.current ? Boolean(body.failed) : body.status === "FAILED";

        if (confirmed) {
          setInternalStatus("confirmed");
          await refreshSubscription();
          onSuccessRef.current?.();
          // The server confirmed this payment and numbered its documents:
          // open the invoice and receipt (they also stay in Billing).
          if (paypackPoll.current && !onSuccessRef.current) {
            setInternalStatus("idle");
            navigate(`/billing?paid=${encodeURIComponent(referenceId)}`);
          }
          toast.success(
            rw
              ? "Ubwishyu bwemejwe neza! Konti yafunguwe."
              : "Payment confirmed! Your Sella shop is active."
          );
        } else if (failed) {
          setInternalStatus("failed");
          setErrorMessage(
            body.error ||
              (rw
                ? "Ubwishyu bwanzwe cyangwa PIN ntiyemerejwe kuri telefone."
                : "Payment request was declined or timed out on your mobile phone.")
          );
        }
      } catch {
        /* continue polling on intermittent network blip */
      }
    };

    void checkStatus();
    const pollTimer = window.setInterval(() => void checkStatus(), 2500);

    return () => {
      cancelled = true;
      window.clearInterval(pollTimer);
    };
  }, [activeStatus, referenceId, refreshSubscription, rw, navigate]);

  // ── Language-synced guide video: cross-fade + resume at the same timestamp ──
  const videoSrc = rw ? "/media/sella-momo-guide-rw.mp4" : "/media/sella-momo-guide.mp4";
  const videoRef = useRef<HTMLVideoElement>(null);
  const resumeAtRef = useRef<number | null>(null);
  const swapPendingRef = useRef(false);
  const [activeVideoSrc, setActiveVideoSrc] = useState(videoSrc);
  const [videoReady, setVideoReady] = useState(false);
  const [guideTime, setGuideTime] = useState(0);
  const [mobileGuideOpen, setMobileGuideOpen] = useState(false);
  const isDesktop = useMinWidth(1024);
  const showGuide = standalone && (isDesktop || mobileGuideOpen);

  useEffect(() => {
    const v = videoRef.current;
    if (videoSrc === activeVideoSrc) {
      // Toggled back before the swap happened — just fade the current clip in again.
      swapPendingRef.current = false;
      if (v && v.readyState >= 2) setVideoReady(true);
      return;
    }
    if (!v) {
      setActiveVideoSrc(videoSrc);
      return;
    }
    swapPendingRef.current = true;
    setVideoReady(false);
    const t = window.setTimeout(() => {
      resumeAtRef.current = videoRef.current?.currentTime ?? 0;
      swapPendingRef.current = false;
      setActiveVideoSrc(videoSrc);
    }, GUIDE_FADE_MS);
    return () => window.clearTimeout(t);
  }, [videoSrc, activeVideoSrc]);

  if (isNativeApp()) {
    return <ProMembershipNotice onDismiss={() => navigate("/dashboard")} />;
  }

  const priceFor = (id: "normal" | "pro") => {
    const base = id === "pro" ? 48500 : 27000;
    return interval === "yearly" ? base * 10 : base;
  };
  const airtel = operator?.carrier === "airtel";
  const payLabel = airtel
    ? rw
      ? "Ishyura na Airtel Money"
      : "Pay with Airtel Money"
    : tc("pay_now_btn");

  const aura =
    activeStatus === "confirmed"
      ? "rgba(16, 185, 129, 0.24)"
      : airtel
      ? "rgba(237, 28, 36, 0.16)"
      : operator?.carrier === "mtn"
      ? "rgba(255, 204, 0, 0.14)"
      : "rgba(26, 111, 255, 0.20)";

  const loopT = guideTime % GUIDE_LENGTH_S;
  const stepIndex = Math.max(0, GUIDE_STEPS.findIndex((s) => loopT < s.end));
  const step = GUIDE_STEPS[stepIndex];
  const stepProgress = Math.min(1, Math.max(0, (loopT - step.start) / (step.end - step.start)));
  const seekToStep = (i: number) => {
    const v = videoRef.current;
    if (!v) return;
    v.currentTime = GUIDE_STEPS[i].start + 0.01;
    setGuideTime(v.currentTime);
    void v.play().catch(() => undefined);
  };

  const displayPhone = phone.trim() ? `+250 ${phone.replace(/^0/, "")}` : "+250 788 ••• •••";

  const dark = standalone;

  return (
    <div
      className={`w-full ${
        dark
          ? "text-white"
          : "px-4 pb-8 pt-5 text-foreground"
      }`}
    >
      <div
        className={
          dark
            ? "grid grid-cols-1 lg:grid-cols-[1.02fr_0.98fr] gap-6 lg:gap-12 lg:items-start"
            : "mx-auto w-full max-w-md"
        }
      >
        {/* ── LEFT COLUMN: INTERACTIVE 3D MOMO CARD & CHECKOUT ── */}
        <div className={dark ? "mx-auto w-full max-w-md lg:max-w-none" : ""}>
          <div className="flex items-center justify-between gap-2">
            <p className={`text-xs font-semibold uppercase tracking-wider ${dark ? "text-blue-300/90" : "text-muted-foreground"}`}>
              {companyName}
            </p>
            {dark && (
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/25 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
                <ShieldCheck size={12} />
                {text("Instant MoMo STK", "MoMo Ako Kanya")}
              </span>
            )}
          </div>

          <TitleTag className={`mt-1.5 text-2xl sm:text-[32px] font-bold leading-tight tracking-tight ${dark ? "text-white" : ""}`}>
            {tc("pay_title")}
          </TitleTag>
          <p className={`mt-1.5 text-sm leading-snug ${dark ? "text-slate-300" : "text-foreground"}`}>
            {tc("pin_hint")}
          </p>

          {/* 3D Flipping & Rotating MTN Yellow / Airtel Red MoMo Card */}
          <div
            className="relative isolate mt-5"
            style={{ perspective: "1200px" }}
            onMouseMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const x = (e.clientX - rect.left) / rect.width - 0.5;
              const y = (e.clientY - rect.top) / rect.height - 0.5;
              setCardTilt({ rx: -y * 10, ry: x * 12 });
            }}
            onMouseLeave={() => setCardTilt({ rx: 0, ry: 0 })}
          >
            {dark && (
              <motion.div
                aria-hidden
                className="pointer-events-none absolute -inset-x-6 -inset-y-8 -z-10"
                initial={false}
                animate={{
                  background: `radial-gradient(ellipse 62% 58% at 50% 55%, ${aura} 0%, rgba(2, 8, 22, 0) 72%)`,
                }}
                transition={{ duration: 0.7, ease: "easeOut" }}
              />
            )}
            <motion.div
              animate={{
                rotateY: (isCardFlipped ? 180 : 0) + cardTilt.ry,
                rotateX: cardTilt.rx,
              }}
              transition={{ type: "spring", stiffness: 220, damping: 22 }}
              style={{ transformStyle: "preserve-3d" }}
              className="relative h-44 sm:h-52 w-full cursor-pointer select-none"
              onClick={() => setManualFlipped((v) => !v)}
              title={text("Tap card to flip", "Kanda ikarita uyihindure")}
            >
              {/* FRONT FACE — MTN Yellow or Airtel Red */}
              <div
                style={{ backfaceVisibility: "hidden" }}
                className={`absolute inset-0 rounded-2xl p-5 flex flex-col justify-between overflow-hidden border shadow-2xl transition-colors duration-300 ${
                  airtel
                    ? "bg-gradient-to-br from-[#ED1C24] via-[#DC2626] to-[#991B1B] text-white border-white/25"
                    : "bg-gradient-to-br from-[#FFCC00] via-[#FACC15] to-[#EAB308] text-slate-950 border-yellow-200/60"
                }`}
              >
                <div
                  className="pointer-events-none absolute inset-0 opacity-30"
                  style={{
                    background:
                      "radial-gradient(circle at 82% 18%, rgba(255,255,255,0.65) 0%, transparent 45%)",
                  }}
                />
                <div className="relative flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-bold tracking-tight ${
                        airtel ? "bg-white text-[#ED1C24]" : "bg-slate-950 text-[#FFCC00]"
                      }`}
                    >
                      {airtel ? "Airtel" : "MTN"}
                    </span>
                    <span className="text-sm font-bold tracking-tight">
                      {airtel ? "Airtel Money" : "MoMo Pay"}
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold opacity-75">
                    <RotateCw size={12} />
                    {text("Flip", "Hindura")}
                  </span>
                </div>

                <div className="relative flex items-center gap-3">
                  <div
                    className={`h-8 w-11 rounded-md border ${
                      airtel
                        ? "bg-white/20 border-white/30"
                        : "bg-gradient-to-br from-amber-200 via-yellow-100 to-amber-300 border-amber-700/20"
                    }`}
                  />
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-widest opacity-70">
                      {text("Mobile Number", "Nimero ya Telefoni")}
                    </p>
                    <p className="text-lg sm:text-xl font-bold tracking-wide tabular-nums">
                      {displayPhone}
                    </p>
                  </div>
                </div>

                <div className="relative flex items-end justify-between text-xs font-semibold">
                  <span className="opacity-85">
                    Sella · {plan === "pro" ? "Pro" : "Normal"} ·{" "}
                    {interval === "yearly" ? text("Annual", "Ku mwaka") : text("Monthly", "Buri kwezi")}
                  </span>
                  <span className="text-base font-bold tabular-nums">
                    {formatRwf(amount)}
                  </span>
                </div>
              </div>

              {/* BACK FACE — Merchant Summary & Live USSD */}
              <div
                style={{
                  backfaceVisibility: "hidden",
                  transform: "rotateY(180deg)",
                }}
                className="absolute inset-0 rounded-2xl bg-[#0B1224] border border-white/15 text-white overflow-hidden shadow-2xl flex flex-col justify-between p-5"
              >
                <div
                  className={`absolute top-0 inset-x-0 h-2 ${
                    airtel ? "bg-[#ED1C24]" : "bg-[#FFCC00]"
                  }`}
                />
                <div className="pt-1 flex items-center justify-between text-xs">
                  <span className="uppercase tracking-widest text-slate-400 font-semibold">
                    {text("Merchant Summary", "Incamake y'Uwishyurwa")}
                  </span>
                  <span className={airtel ? "text-rose-400 font-bold" : "text-[#FFCC00] font-bold"}>
                    {airtel ? "Airtel Money" : "MoMo Pay"}
                  </span>
                </div>

                <div>
                  <p className="text-sm font-bold text-white truncate">{companyName}</p>
                  <p className="text-xs text-slate-300 mt-0.5">
                    {text("MoMoPay Code", "Kode ya MoMoPay")} ·{" "}
                    <span className="font-mono font-bold text-[#FFCC00]">{merchantCode}</span>
                  </p>
                </div>

                <div className="flex items-center justify-between border-t border-white/10 pt-3">
                  <div>
                    <p className="text-[11px] text-slate-400">
                      {operator ? operator.pushPrompt : "*182*7*1#"}
                    </p>
                    <p className="text-lg font-bold tabular-nums text-white">
                      {formatRwf(amount)}
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-slate-200">
                    {isPromptActive ? (
                      <>
                        <Loader2 size={12} className="animate-spin text-[#FFCC00]" />
                        {text("Waiting PIN…", "Tegereza PIN…")}
                      </>
                    ) : (
                      text("Tap to flip back", "Subira inyuma")
                    )}
                  </span>
                </div>
              </div>
            </motion.div>
          </div>

          {/* Segmented Interval Pill with Framer Motion layoutId */}
          <div
            className={`mt-5 relative grid grid-cols-2 gap-1 rounded-2xl p-1 ${
              dark
                ? "bg-white/5 border border-white/10"
                : "bg-card border border-border/60 shadow-sm"
            }`}
          >
            {(["monthly", "yearly"] as const).map((item) => {
              const active = interval === item;
              return (
                <button
                  key={item}
                  type="button"
                  onClick={() => setInterval(item)}
                  className={`relative z-10 min-h-11 rounded-xl text-sm font-semibold transition-colors ${
                    active
                      ? "text-white"
                      : dark
                      ? "text-slate-300 hover:text-white"
                      : "text-foreground"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="sella-billing-interval"
                      transition={{ type: "spring", stiffness: 380, damping: 30 }}
                      className="absolute inset-0 -z-10 rounded-xl bg-brand shadow-md shadow-blue-600/25"
                    />
                  )}
                  {item === "monthly" ? tc("monthly") : tc("yearly_tag")}
                </button>
              );
            })}
          </div>

          {/* Plan Selector Cards */}
          <div className="mt-3 space-y-2">
            {(
              [
                { id: "normal" as const, title: "Normal", desc: tc("normal_desc") },
                { id: "pro" as const, title: "Pro", desc: tc("pro_desc") },
              ]
            ).map((item) => {
              const active = plan === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setPlan(item.id)}
                  className={`flex w-full items-center justify-between gap-3 rounded-2xl border px-4 py-3.5 text-left transition-all ${
                    dark
                      ? active
                        ? "border-brand bg-[#0B1736]/90 shadow-[0_0_24px_rgba(26,111,255,0.18)]"
                        : "border-white/10 bg-white/[0.03] hover:bg-white/[0.06]"
                      : active
                      ? "border-primary bg-card"
                      : "border-transparent bg-card/70"
                  }`}
                >
                  <span>
                    <span className={`block text-base font-bold ${dark ? "text-white" : ""}`}>
                      {item.title}
                    </span>
                    <span className={`mt-0.5 block text-[13px] leading-snug ${dark ? "text-slate-300" : "text-muted-foreground"}`}>
                      {item.desc}
                    </span>
                  </span>
                  <span className={`shrink-0 text-right text-[15px] font-bold tabular-nums ${dark ? "text-white" : ""}`}>
                    {formatRwf(priceFor(item.id))}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Phone Input */}
          <label
            className={`mt-5 block text-sm font-semibold ${dark ? "text-slate-200" : ""}`}
            htmlFor="momo-phone"
          >
            {!isAuthenticated
              ? text("Shop phone number", "Nimero ya telefoni y'iduka")
              : tc("phone_input_label")}
          </label>
          <div
            className={`mt-2 flex min-h-14 items-center rounded-2xl border px-3 transition-colors ${
              dark
                ? "border-white/15 bg-white/[0.04] focus-within:border-brand focus-within:bg-white/[0.07]"
                : "border-border bg-card focus-within:border-primary"
            }`}
          >
            <span className={`pr-2 text-sm font-semibold ${dark ? "text-slate-400" : "text-muted-foreground"}`}>
              +250
            </span>
            <input
              id="momo-phone"
              type="tel"
              inputMode="numeric"
              autoComplete="tel"
              value={phone}
              onChange={handlePhoneChange}
              placeholder="078 000 0000"
              className={`h-14 w-full bg-transparent text-[18px] font-semibold tracking-wide outline-none ${
                dark
                  ? "text-white placeholder:font-normal placeholder:text-slate-500"
                  : "placeholder:font-normal placeholder:text-muted-foreground"
              }`}
            />
            {operator ? (
              <span
                className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold ${
                  airtel ? "bg-[#ED1C24] text-white" : "bg-[#FFCC00] text-slate-950"
                }`}
              >
                {airtel ? "Airtel" : "MTN"}
              </span>
            ) : null}
          </div>

          {/* Inline Phone + 4-Digit PIN Sign-In */}
          {!isAuthenticated && !authLoading && !sandboxReviewer ? (
            <form
              onSubmit={handleInlineSignIn}
              className={`mt-4 rounded-2xl border p-4 ${
                dark
                  ? "border-white/10 bg-white/[0.04]"
                  : "border-border bg-card"
              }`}
            >
              <p className={`text-sm font-bold ${dark ? "text-white" : ""}`}>
                {text("Sign in to continue", "Injira kugira ngo ukomeze")}
              </p>
              <p className={`mt-1 text-[13px] leading-relaxed ${dark ? "text-slate-300" : "text-muted-foreground"}`}>
                {text(
                  "Use the shop phone number above and your 4-digit PIN. The same number will receive the MoMo prompt.",
                  "Koresha nimero y'iduka iri hejuru na PIN y'imibare 4. Iyo nimero ni yo izakira ubusabe bwa MoMo."
                )}
              </p>
              <label
                htmlFor="momo-signin-pin"
                className={`mt-3 block text-sm font-semibold ${dark ? "text-slate-200" : ""}`}
              >
                {text("4-digit PIN", "PIN y'imibare 4")}
              </label>
              <input
                id="momo-signin-pin"
                type="password"
                inputMode="numeric"
                autoComplete="current-password"
                maxLength={4}
                value={pin}
                onChange={(event) => setPin(event.target.value.replace(/\D/g, ""))}
                className={`mt-1.5 h-12 w-full rounded-xl border px-3 text-base tracking-[0.3em] outline-none ${
                  dark
                    ? "border-white/15 bg-[#040816] text-white focus:border-brand"
                    : "border-border bg-background text-foreground focus:border-primary focus:ring-2 focus:ring-primary/15"
                }`}
                placeholder="••••"
                required
                disabled={signInLoading}
              />
              {signInError ? (
                <p role="alert" className="mt-2 text-[13px] text-rose-400">
                  {signInError}
                </p>
              ) : null}
              <button
                type="submit"
                disabled={signInLoading || pin.length !== 4}
                className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand hover:bg-brand-deep px-4 text-sm font-bold text-white transition-colors disabled:cursor-not-allowed disabled:opacity-55"
              >
                {signInLoading ? <Loader2 size={16} className="animate-spin" /> : null}
                {signInLoading
                  ? text("Signing in…", "Birimo kwinjira…")
                  : text("Sign in & Unlock Pay", "Injira ukomeze wishyure")}
              </button>
              <Link
                to="/forgot-password"
                className={`mt-2 flex min-h-11 items-center justify-center text-[13px] font-semibold ${
                  dark ? "text-blue-300 hover:text-white" : "text-primary"
                }`}
              >
                {text("Forgot PIN?", "Wibagiwe PIN?")}
              </Link>
            </form>
          ) : null}

          {authLoading ? (
            <p className={`mt-3 text-center text-[13px] ${dark ? "text-slate-300" : "text-muted-foreground"}`}>
              {text("Checking your shop session…", "Turimo kugenzura konti y'iduka…")}
            </p>
          ) : null}

          {errorMessage ? (
            <div className="mt-3 flex items-start gap-2 rounded-2xl bg-rose-500/15 border border-rose-400/30 px-3 py-2.5 text-sm text-rose-200">
              <AlertCircle size={16} className="mt-0.5 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          ) : null}

          {/* Innovative Shimmer Pay CTA */}
          <button
            type="button"
            onClick={handleStartPayment}
            disabled={(!isAuthenticated && !sandboxReviewer) || authLoading}
            className={`group relative mt-5 flex min-h-14 w-full items-center justify-center overflow-hidden rounded-2xl text-[17px] font-bold transition-all duration-150 ease-out active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 ${
              airtel
                ? "bg-[#ED1C24] text-white shadow-lg shadow-red-600/25"
                : "bg-[#FFCC00] text-slate-950 shadow-lg shadow-yellow-500/20"
            }`}
          >
            <span className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/35 to-transparent transition-transform duration-700 group-hover:translate-x-full" />
            <span className="relative">
              {payLabel} · {formatRwf(amount)}
            </span>
          </button>

          <p className={`mt-3 text-center text-[13px] leading-snug ${dark ? "text-slate-400" : "text-muted-foreground"}`}>
            {rw
              ? "Ubutumwa buzaza ako kanya. Injiza PIN. Nta karita."
              : "The message arrives right away. Enter your PIN. No card."}
          </p>

          {operator ? (
            <button
              type="button"
              onClick={handleCopyUssd}
              className={`mx-auto mt-3 flex items-center gap-1.5 text-[13px] font-semibold ${
                dark ? "text-slate-200 hover:text-white" : "text-foreground"
              }`}
            >
              {copiedUssd ? <Check size={14} /> : <Copy size={14} />}
              <span>
                {copiedUssd ? tc("copied") : rw ? "Koporora kode" : "Copy pay code"} {operator.ussd}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleCopyMerchant}
              className={`mx-auto mt-3 flex items-center gap-1.5 text-[13px] font-semibold ${
                dark ? "text-slate-200 hover:text-white" : "text-foreground"
              }`}
            >
              {copiedCode ? <Check size={14} /> : <Copy size={14} />}
              <span>
                {copiedCode ? tc("copied") : rw ? "Kode ya MoMo" : "MoMo code"} {merchantCode}
              </span>
            </button>
          )}

          {dark && !isDesktop && (
            <button
              type="button"
              onClick={() => {
                setMobileGuideOpen((open) => !open);
                setVideoReady(false);
              }}
              aria-expanded={mobileGuideOpen}
              aria-controls="momo-guide"
              className="mx-auto mt-4 flex min-h-11 items-center gap-2 rounded-full border border-white/12 bg-white/[0.04] px-4 text-[13px] font-semibold text-slate-200 transition-colors hover:bg-white/[0.08] hover:text-white"
            >
              {mobileGuideOpen ? <X size={14} /> : <Play size={14} className="fill-current" />}
              {mobileGuideOpen
                ? text("Hide the guide", "Hisha amabwiriza")
                : text("Watch how to pay · 18s", "Reba uko wishyura · 18s")}
            </button>
          )}
        </div>

        {/* ── RIGHT COLUMN: FRAMELESS DISSOLVED LANGUAGE-SYNCED VIDEO ── */}
        {showGuide && (
          <div
            id="momo-guide"
            className="relative flex flex-col items-center lg:sticky lg:top-20"
          >
            <div className="relative mx-auto w-full max-w-[min(440px,100%)] aspect-[4/5]">
              <video
                ref={videoRef}
                src={activeVideoSrc}
                autoPlay
                muted
                loop
                playsInline
                disablePictureInPicture
                preload={isDesktop ? "auto" : "metadata"}
                aria-label={rw ? "Uko wishyura Sella na MoMo" : "How to pay for Sella with MoMo"}
                onLoadedMetadata={(e) => {
                  const v = e.currentTarget;
                  const resumeAt = resumeAtRef.current;
                  resumeAtRef.current = null;
                  if (resumeAt != null && resumeAt > 0) {
                    try {
                      v.currentTime = Math.min(resumeAt, (v.duration || GUIDE_LENGTH_S) - 0.05);
                    } catch {
                      /* seeking unsupported before data — falls back to 0 */
                    }
                  }
                }}
                onCanPlay={(e) => {
                  if (swapPendingRef.current) return;
                  setVideoReady(true);
                  void e.currentTarget.play().catch(() => undefined);
                }}
                onTimeUpdate={(e) => setGuideTime(e.currentTarget.currentTime)}
                className="absolute inset-0 block h-full w-full object-cover pointer-events-none select-none"
                style={{
                  backgroundColor: "transparent",
                  opacity: videoReady ? 1 : 0,
                  transition: `opacity ${GUIDE_FADE_MS}ms ease`,
                  maskImage: GUIDE_MASK,
                  WebkitMaskImage: GUIDE_MASK,
                  maskComposite: "intersect",
                  WebkitMaskComposite: "source-in",
                }}
              />
              {/* Ambient light is screen-blended ON TOP of the clip so the page
                  under the video stays a flat #020816 — no glow "hole" seam. */}
              <motion.div
                aria-hidden
                className="pointer-events-none absolute -inset-[10%] mix-blend-screen"
                initial={false}
                animate={{
                  background: `radial-gradient(ellipse 50% 46% at 50% 50%, ${aura} 0%, rgba(2, 8, 22, 0) 100%)`,
                }}
                transition={{ duration: 0.7, ease: "easeOut" }}
              />
            </div>

            {/* Floating step caption — no box, just type in the dark space */}
            <div className="relative -mt-4 sm:-mt-6 flex w-full max-w-[440px] flex-col items-center px-2">
              <div className="flex items-center" role="group" aria-label={text("Guide steps", "Intambwe")}>
                {GUIDE_STEPS.map((s, i) => {
                  const active = i === stepIndex;
                  return (
                    <button
                      key={s.start}
                      type="button"
                      onClick={() => seekToStep(i)}
                      aria-label={`${text("Step", "Intambwe")} ${i + 1}: ${rw ? s.rw : s.en}`}
                      aria-current={active ? "step" : undefined}
                      className="group flex h-8 items-center px-1.5"
                    >
                      <span
                        className={`relative block h-1.5 overflow-hidden rounded-full transition-all duration-300 ${
                          active ? "w-7 bg-white/20" : i < stepIndex ? "w-1.5 bg-white/55" : "w-1.5 bg-white/20 group-hover:bg-white/40"
                        }`}
                      >
                        {active && (
                          <span
                            className="absolute inset-y-0 left-0 rounded-full bg-white"
                            style={{ width: `${Math.round(stepProgress * 100)}%` }}
                          />
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
              <AnimatePresence mode="wait" initial={false}>
                <motion.p
                  key={`${lang}-${stepIndex}`}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.2 }}
                  className="mt-0.5 text-center text-[13px] font-medium leading-snug text-slate-300"
                >
                  <span className="tabular-nums text-slate-500">{stepIndex + 1}/5</span>
                  <span className="mx-1.5 text-slate-600">·</span>
                  {rw ? step.rw : step.en}
                </motion.p>
              </AnimatePresence>
            </div>
          </div>
        )}
      </div>

      {/* ── STATUS & HOLOGRAPHIC GREEN CONFIRMATION POP-UP ── */}
      <AnimatePresence>
        {(activeStatus === "prompt_sent" ||
          activeStatus === "polling" ||
          activeStatus === "confirmed" ||
          activeStatus === "failed") && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-sm p-3 sm:items-center"
          >
            <motion.div
              initial={{ y: 24, scale: 0.96, opacity: 0 }}
              animate={{ y: 0, scale: 1, opacity: 1 }}
              exit={{ y: 16, scale: 0.96, opacity: 0 }}
              transition={{ type: "spring", stiffness: 320, damping: 28 }}
              className={`relative w-full max-w-md rounded-3xl p-6 shadow-2xl ${
                activeStatus === "confirmed"
                  ? "bg-emerald-950/85 backdrop-blur-2xl border border-emerald-400/50 text-white shadow-[0_0_60px_rgba(16,185,129,0.35)]"
                  : "bg-card text-foreground border border-border"
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  setInternalStatus("idle");
                  if (activeStatus === "confirmed") {
                    if (onSuccess) onSuccess();
                    else navigate("/dashboard");
                  }
                }}
                className={`absolute right-4 top-4 flex h-11 w-11 items-center justify-center rounded-full ${
                  activeStatus === "confirmed"
                    ? "bg-white/10 text-white hover:bg-white/20"
                    : "bg-muted text-foreground"
                }`}
                aria-label={rw ? "Funga" : "Close"}
              >
                <X size={18} />
              </button>

              {activeStatus === "confirmed" ? (
                <div className="pt-2 text-center">
                  <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 shadow-[0_0_25px_rgba(16,185,129,0.45)]">
                    <CheckCircle2 size={34} />
                  </div>
                  <div className="mt-3 inline-flex items-center gap-1 rounded-full bg-emerald-400/15 px-3 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                    <Sparkles size={11} />
                    {text("Shop Unlocked", "Iduka Rifunguwe")}
                  </div>
                  <h3 className="mt-2 text-2xl font-bold text-white">{tc("success_title")}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-emerald-100/90">{tc("success_desc")}</p>
                  <p className="mt-3 text-base font-bold tabular-nums text-emerald-300">
                    {formatRwf(amount)}
                  </p>
                  <a
                    href="sella://subscription-active"
                    className="mt-5 flex min-h-14 w-full items-center justify-center rounded-2xl bg-brand hover:bg-brand-deep text-base font-bold text-white shadow-lg shadow-blue-600/30 active:scale-[0.98]"
                  >
                    {rw ? "Fungura porogaramu ya Sella →" : "Open Sella App →"}
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      if (onSuccess) onSuccess();
                      else navigate("/dashboard");
                    }}
                    className="mt-3 inline-flex min-h-11 items-center justify-center px-4 text-sm font-semibold text-emerald-200 hover:text-white"
                  >
                    {tc("proceed_dashboard")}
                  </button>
                </div>
              ) : activeStatus === "failed" ? (
                <div className="pt-2 text-center">
                  <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300">
                    <AlertCircle size={34} />
                  </div>
                  <h3 className="mt-4 text-xl font-bold">{tc("failed_title")}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-rose-800 dark:text-rose-200">
                    {errorMessage || tc("failed_desc")}
                  </p>
                  <div className="mt-5 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setInternalStatus("idle")}
                      className="min-h-12 rounded-2xl border border-border text-sm font-semibold"
                    >
                      {tc("change_phone")}
                    </button>
                    <button
                      type="button"
                      onClick={handleStartPayment}
                      className="min-h-12 rounded-2xl bg-[#FFCC00] text-sm font-bold text-slate-950"
                    >
                      {tc("try_again")}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="pt-2 text-center">
                  <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-[#FFCC00] text-slate-950">
                    <Smartphone size={30} />
                  </div>
                  <h3 className="mt-4 text-2xl font-bold">{tc("check_phone_title")}</h3>
                  <p className="mt-2 text-[15px] font-semibold">
                    {text(
                      "Check your phone — enter 1, then your MoMo PIN.",
                      "Reba telefoni yawe — kanda 1, hanyuma wandike PIN ya MoMo."
                    )}
                  </p>
                  <p className="mt-2 text-sm leading-relaxed text-foreground">
                    {tc("prompt_sent_text", {
                      code: merchantCode,
                      phone: maskPhone(phone),
                    })}
                  </p>
                  <p className="mt-4 rounded-2xl bg-muted px-3 py-3 text-sm">
                    {tc("if_prompt_missing")}{" "}
                    <span className="font-bold">{operator ? operator.pushPrompt : "*182*7*1#"}</span>
                  </p>
                  <div className="mt-4 flex items-center justify-center gap-2 text-sm text-muted-foreground">
                    <Loader2 size={16} className="animate-spin" />
                    <span>{text("Waiting for confirmation…", "Tegereza icyemezo…")}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setInternalStatus("idle")}
                    className="mt-4 min-h-11 text-sm font-semibold"
                  >
                    {tc("cancel_modal")}
                  </button>
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default WebMomoCheckout;
