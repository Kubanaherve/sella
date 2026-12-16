import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  CheckCircle2,
  Copy,
  Crown,
  Loader2,
  Lock,
  PlayCircle,
  RotateCw,
  ShieldCheck,
  Smartphone,
  Store,
  X,
  XCircle,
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
import { notify } from "@/lib/notify";
import { getCheckoutText } from "./checkoutCopy";
import { normalizePhoneE164 } from "@/lib/phone";
import { setAppUnlocked } from "@/lib/appUnlock";
import { parseEdgeError } from "@/lib/edgeError";
import { AuthStepCard } from "@/components/auth/AuthStepCard";

/**
 * Website checkout: pay for Sella with Mobile Money in three short cards
 * (plan → shop → pay), then a "check your phone" card while MTN MoMo or Airtel
 * Money asks for the PIN. The server starts the request (`paypack-cashin`,
 * which uses the MTN MoMo Collection API directly when its MTN_MOMO_* keys are
 * set) and this page asks `payment-status` until the server confirms. Nothing
 * here marks a payment as paid by itself.
 */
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

function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 9) return phone;
  const local = digits.startsWith("250") ? digits.slice(3) : digits;
  if (local.length === 10) return `${local.slice(0, 4)} ••• ${local.slice(7)}`;
  return `${local.slice(0, 3)} ••• ${local.slice(-2)}`;
}

const PRICES = { normal: 27000, pro: 48500 } as const;

type Step = "plan" | "account" | "pay";
type Stage = Step | "waiting" | "done" | "failed";
const RANK: Record<Stage, number> = { plan: 0, account: 1, pay: 2, waiting: 3, failed: 3, done: 4 };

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
  const { profile, isAuthenticated, isLoading: authLoading, refreshProfile, refreshSubscription, setSessionFromTokens } =
    useAuth();

  const rawCode = propMerchantCode || import.meta.env.VITE_MOMO_MERCHANT_CODE || "658054";
  const cleanMerchantDigits = rawCode.replace(/\D/g, "");
  const merchantCode = cleanMerchantDigits && cleanMerchantDigits !== "18281" ? cleanMerchantDigits : "658054";
  const companyName = propCompanyName || COMPANY.legalName || "KUBANA FRIEND TECHNOLOGIES LTD";

  const [plan, setPlan] = useState<"normal" | "pro">(searchParams.get("product") === "normal" ? "normal" : "pro");
  const [interval, setInterval] = useState<"monthly" | "yearly">(
    searchParams.get("interval") === "annual" ? "yearly" : "monthly"
  );
  const [step, setStep] = useState<Step>("plan");

  const profilePhone = (profile && "phone" in profile && profile.phone) || "";
  const shopName = (profile && "business_name" in profile && profile.business_name) || "";
  // Shop phone (to sign in) and MoMo number (gets the request) start the same; either can change.
  const [phone, setPhone] = useState(() => formatGroupedRwPhone(String(profilePhone)));
  const [momoPhone, setMomoPhone] = useState(() => formatGroupedRwPhone(String(profilePhone)));
  const [pin, setPin] = useState("");
  const [signInLoading, setSignInLoading] = useState(false);
  const [signInError, setSignInError] = useState("");
  const [shake, setShake] = useState(0);

  const [copied, setCopied] = useState<"code" | "ussd" | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const [internalStatus, setInternalStatus] = useState<"idle" | "prompt_sent" | "polling" | "confirmed" | "failed">("idle");
  const [referenceId, setReferenceId] = useState("");
  const paypackPoll = useRef(false);
  const onSuccessRef = useRef(onSuccess);
  onSuccessRef.current = onSuccess;
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    if (!profilePhone) return;
    setPhone((p) => p || formatGroupedRwPhone(String(profilePhone)));
    setMomoPhone((p) => p || formatGroupedRwPhone(String(profilePhone)));
  }, [profilePhone]);

  const activeStatus = propPaymentStatus || internalStatus;
  const isPromptActive = activeStatus === "prompt_sent" || activeStatus === "polling";
  const amount = useMemo(() => (interval === "yearly" ? PRICES[plan] * 10 : PRICES[plan]), [plan, interval]);
  const priceFor = (id: "normal" | "pro") => (interval === "yearly" ? PRICES[id] * 10 : PRICES[id]);

  const operator = useMemo(() => {
    const clean = momoPhone.replace(/\D/g, "");
    if (clean.includes("46733123454")) {
      return { name: "MTN MoMo", carrier: "mtn" as const, ussd: `*182*8*1*${merchantCode}#`, pushPrompt: "*182*7*1#" };
    }
    const local = clean.startsWith("250") ? clean.slice(3) : clean;
    if (/^(078|079)/.test(local)) {
      return { name: "MTN MoMo", carrier: "mtn" as const, ussd: `*182*8*1*${merchantCode}#`, pushPrompt: "*182*7*1#" };
    }
    if (/^(072|073)/.test(local)) {
      return { name: "Airtel Money", carrier: "airtel" as const, ussd: `*500*4*${merchantCode}#`, pushPrompt: "*500*4#" };
    }
    return null;
  }, [momoPhone, merchantCode]);

  const copyText = (value: string, which: "code" | "ussd") => {
    void navigator.clipboard?.writeText(value).then(
      () => {
        setCopied(which);
        notify.success(tc("copied"));
        window.setTimeout(() => setCopied(null), 2000);
      },
      () => notify.info(text("Copy did not work. Write it down instead.", "Gukoporora byanze. Yandike ahandi."))
    );
  };

  const fail = (message: string) => {
    notify.error(message);
    setShake((n) => n + 1);
  };

  const handleInlineSignIn = async () => {
    setSignInError("");
    const cleanPhone = normalizePhoneE164(phone) || phone.trim();
    const cleanPin = pin.trim();
    if (!cleanPhone || cleanPhone.replace(/\D/g, "").length < 8) {
      const m = text("Enter a valid shop phone number.", "Andika neza numero y'iduka.");
      setSignInError(m);
      return fail(m);
    }
    if (!/^\d{4}$/.test(cleanPin)) {
      const m = text("Enter your 4-digit PIN.", "Andika PIN y'imibare 4.");
      setSignInError(m);
      return fail(m);
    }
    setSignInLoading(true);
    try {
      const { data, error } = await getSupabase().functions.invoke("pin-login", {
        body: { phone: cleanPhone, pin: cleanPin },
      });
      if (error) {
        const parsed = await parseEdgeError(error, text("Sign in failed.", "Kwinjira ntibyakunze."));
        throw new Error(
          /non-2xx|failed to send|fetch/i.test(parsed.message)
            ? text("The phone number or PIN is not right. Check and try again.", "Numero cyangwa PIN si byo. Reba neza wongere ugerageze.")
            : parsed.message
        );
      }
      if (data?.error) throw new Error(String(data.error));
      if (!data?.access_token || !data?.refresh_token) {
        throw new Error(text("The sign-in response was incomplete.", "Amakuru yo kwinjira ntiyuzuye."));
      }
      setAppUnlocked(true);
      await setSessionFromTokens(data.access_token, data.refresh_token);
      await refreshProfile();
      await refreshSubscription();
      setPin("");
      setMomoPhone((m) => m || formatGroupedRwPhone(phone));
      notify.success(text("Signed in", "Winjiye"));
      setStep("pay");
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : text("Sign in failed.", "Kwinjira ntibyakunze.");
      setSignInError(message);
      fail(message);
    } finally {
      setSignInLoading(false);
    }
  };

  const handleStartPayment = async () => {
    setErrorMessage("");
    const cleanDigits = momoPhone.replace(/\D/g, "");
    const cleanLocal = cleanDigits.startsWith("250") ? cleanDigits.slice(3) : cleanDigits;
    const isSandboxReviewer = cleanDigits === "46733123454" || cleanLocal === "46733123454";

    if (!isSandboxReviewer && (!cleanLocal || cleanLocal.length !== 10 || !cleanLocal.startsWith("07"))) {
      setErrorMessage(tc("invalid_phone"));
      return fail(tc("invalid_phone"));
    }
    if (!isAuthenticated) {
      setStep("account");
      return fail(text("Sign in with your shop phone and PIN first.", "Banza winjire ukoresheje telefone y'iduka na PIN."));
    }

    try {
      if (onInitiatePayment) {
        paypackPoll.current = false;
        setInternalStatus("prompt_sent");
        const res = await onInitiatePayment({ plan, interval, phone: `+250${cleanLocal.replace(/^0/, "")}`, amount });
        setReferenceId(res.referenceId);
        setInternalStatus("polling");
        return;
      }

      setInternalStatus("prompt_sent");
      const { data } = await getSupabase().auth.getSession();
      if (!data.session?.access_token) {
        setInternalStatus("idle");
        setStep("account");
        return fail(text("Sign in with your shop phone and PIN first.", "Banza winjire ukoresheje telefone y'iduka na PIN."));
      }

      const started = await startPaypackCashin({
        phone: cleanLocal,
        plan: interval === "yearly" ? "annual" : "monthly",
        product: plan,
        network: operator?.carrier === "airtel" ? "airtel" : "mtn",
      });
      if (!started.payment_id) {
        throw new Error(started.message || text("Could not start the payment. Please try again.", "Gutangira kwishyura byanze. Ongera ugerageze."));
      }
      paypackPoll.current = true;
      setReferenceId(started.payment_id);
      setInternalStatus("polling");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMessage(msg);
      setInternalStatus("failed");
    }
  };

  // Ask the server every 2.5 s until it confirms or the phone declines.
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

        const confirmed = paypackPoll.current ? Boolean(body.confirmed) : body.status === "SUCCESSFUL";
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
          notify.success(rw ? "Ubwishyu bwemejwe! Iduka ryawe rirafunguye." : "Payment confirmed! Your Sella shop is active.");
        } else if (failed) {
          setInternalStatus("failed");
          setErrorMessage(
            body.error ||
              (rw
                ? "Ubwishyu bwanzwe, cyangwa PIN ntiyandikiwe igihe."
                : "The payment was declined, or the PIN was not entered in time.")
          );
        }
      } catch {
        /* keep asking after a short network blip */
      }
    };

    void checkStatus();
    const pollTimer = window.setInterval(() => void checkStatus(), 2500);
    return () => {
      cancelled = true;
      window.clearInterval(pollTimer);
    };
  }, [activeStatus, referenceId, refreshSubscription, rw, navigate]);

  if (isNativeApp()) {
    return <ProMembershipNotice onDismiss={() => navigate("/dashboard")} />;
  }

  const stage: Stage =
    activeStatus === "confirmed" ? "done" : activeStatus === "failed" ? "failed" : isPromptActive ? "waiting" : step;
  const planName = plan === "pro" ? "Pro" : "Normal";
  const periodName = interval === "yearly" ? text("1 year", "Umwaka 1") : text("1 month", "Ukwezi 1");
  const mtn = operator?.carrier === "mtn";
  const airtel = operator?.carrier === "airtel";

  /* ── Order summary: beside the card on wide screens, above it on phones ── */
  const summary = (
    <aside className="co-summary" aria-label={text("Order summary", "Incamake y'ibyo wishyura")}>
      <div className="flex items-center gap-3">
        <span className="ac-icon">
          <Crown size={19} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-bold text-slate-900 dark:text-white">Sella {planName}</p>
          <p className="text-[12.5px] text-slate-500">{periodName}{interval === "yearly" ? ` · ${text("2 months free", "amezi 2 ku buntu")}` : ""}</p>
        </div>
        <p className="text-right text-[17px] font-bold tabular-nums text-slate-900 dark:text-white">{formatRwf(amount)}</p>
      </div>
      <ul className="mt-4 hidden space-y-2 text-[13px] text-slate-600 lg:block dark:text-slate-300">
        {(plan === "pro" ? tc("pro_desc") : tc("normal_desc")).split(" · ").map((f) => (
          <li key={f} className="flex items-start gap-2">
            <Check size={15} className="mt-0.5 shrink-0 text-emerald-600" aria-hidden />
            {f}
          </li>
        ))}
      </ul>
      <dl className="mt-4 hidden space-y-1.5 border-t border-slate-100 pt-4 text-[12.5px] lg:block dark:border-slate-800">
        <div className="flex justify-between gap-3">
          <dt className="text-slate-500">{text("Paid to", "Bishyurwa")}</dt>
          <dd className="text-right font-medium text-slate-700 dark:text-slate-200">{companyName}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-slate-500">{text("MoMo code", "Kode ya MoMo")}</dt>
          <dd className="font-mono font-semibold text-slate-700 dark:text-slate-200">{merchantCode}</dd>
        </div>
        <div className="flex justify-between gap-3 pt-1.5 text-[14px]">
          <dt className="font-semibold text-slate-700 dark:text-slate-200">{text("Total", "Igiteranyo")}</dt>
          <dd className="font-bold tabular-nums text-slate-900 dark:text-white">{formatRwf(amount)}</dd>
        </div>
      </dl>
      <p className="mt-4 hidden items-center gap-1.5 text-[11.5px] text-slate-500 lg:flex">
        <ShieldCheck size={13} className="text-emerald-600" aria-hidden />
        {text("You approve on your own phone with your MoMo PIN. We never see it.", "Wemeza kuri telefone yawe ukoresheje PIN ya MoMo. Ntituyibona.")}
      </p>
    </aside>
  );

  let card: Omit<React.ComponentProps<typeof AuthStepCard>, "stepKey" | "rank">;
  switch (stage) {
    case "plan":
      card = {
        progress: { index: 0, total: 3 },
        icon: <Crown size={20} />,
        title: text("Choose your plan", "Hitamo ifatabuguzi"),
        hint: text("Change or stop it any time.", "Urashobora kurihindura cyangwa kurihagarika igihe cyose."),
        primary: { label: text("Continue", "Komeza"), onClick: () => setStep("account") },
        children: (
          <div className="space-y-3">
            <div className="co-segment" role="radiogroup" aria-label={text("Billing period", "Igihe cyo kwishyura")}>
              {(["monthly", "yearly"] as const).map((item) => (
                <button key={item} type="button" role="radio" aria-checked={interval === item} onClick={() => setInterval(item)}>
                  {item === "monthly" ? text("Monthly", "Buri kwezi") : text("Yearly", "Buri mwaka")}
                  {item === "yearly" ? <span className="co-save">{text("2 months free", "Amezi 2 ku buntu")}</span> : null}
                </button>
              ))}
            </div>
            <div className="space-y-2.5" role="radiogroup" aria-label={text("Plan", "Ifatabuguzi")}>
              {(["normal", "pro"] as const).map((id) => (
                <button key={id} type="button" role="radio" aria-checked={plan === id} onClick={() => setPlan(id)} className="co-plan">
                  <span className="co-radio" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2 text-[15px] font-bold text-slate-900 dark:text-white">
                      {id === "pro" ? "Pro" : "Normal"}
                      {id === "pro" ? <span className="co-badge">{text("Most chosen", "Ryatoranyijwe na benshi")}</span> : null}
                    </span>
                    <span className="mt-0.5 block text-[12.5px] leading-snug text-slate-500">{id === "pro" ? tc("pro_desc") : tc("normal_desc")}</span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block text-[15px] font-bold tabular-nums text-slate-900 dark:text-white">{formatRwf(priceFor(id))}</span>
                    <span className="block text-[11px] text-slate-400">{interval === "yearly" ? text("per year", "ku mwaka") : text("per month", "ku kwezi")}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        ),
      };
      break;

    case "account":
      card = isAuthenticated
        ? {
            progress: { index: 1, total: 3 },
            onBack: () => setStep("plan"),
            icon: <Store size={20} />,
            title: text("Your shop", "Iduka ryawe"),
            hint: text("This plan will be added to this shop.", "Iri fatabuguzi rizajya kuri iri duka."),
            primary: { label: text("Continue", "Komeza"), onClick: () => setStep("pay") },
            children: (
              <div className="co-shop">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-600">
                  <CheckCircle2 size={20} />
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-[14.5px] font-semibold text-slate-900 dark:text-white">{shopName || text("Your shop", "Iduka ryawe")}</span>
                  <span className="block text-[12.5px] text-slate-500">{text("Signed in", "Winjiye")} · {maskPhone(String(profilePhone))}</span>
                </span>
              </div>
            ),
          }
        : {
            progress: { index: 1, total: 3 },
            onBack: () => setStep("plan"),
            icon: <Lock size={20} />,
            title: text("Sign in to your shop", "Injira mu iduka ryawe"),
            hint: text("Use the shop phone number and your 4-digit PIN.", "Koresha numero y'iduka na PIN yawe y'imibare 4."),
            primary: { label: text("Sign in", "Injira"), onClick: () => void handleInlineSignIn(), busy: signInLoading || authLoading },
            children: (
              <div className="space-y-3.5">
                <div>
                  <label htmlFor="co-shop-phone" className="ac-label">{text("Shop phone number", "Numero y'iduka")}</label>
                  <div className="flex gap-2">
                    <span className="sf-input flex w-auto shrink-0 items-center px-3 text-[15px] font-semibold text-slate-500" aria-hidden>+250</span>
                    <input
                      id="co-shop-phone"
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel-national"
                      placeholder="078 000 0000"
                      value={phone}
                      onChange={(e) => setPhone(formatGroupedRwPhone(e.target.value))}
                      className="sf-input"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="co-pin" className="ac-label">PIN</label>
                  <input
                    id="co-pin"
                    type="password"
                    inputMode="numeric"
                    autoComplete="current-password"
                    placeholder="••••"
                    value={pin}
                    onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
                    className="sf-input sf-big text-center tracking-[0.5em]"
                  />
                </div>
                {signInError ? <p className="text-[12.5px] text-rose-600" role="alert">{signInError}</p> : null}
                <div className="flex items-center justify-between text-[12.5px]">
                  <Link to="/forgot-password" className="font-semibold text-blue-600">{text("Forgot PIN?", "Wibagiwe PIN?")}</Link>
                  <Link to="/signup" className="font-medium text-slate-500">{text("No shop yet? Register", "Nta duka? Iyandikishe")}</Link>
                </div>
              </div>
            ),
          };
      break;

    case "pay":
      card = {
        progress: { index: 2, total: 3 },
        onBack: () => setStep("account"),
        icon: <Smartphone size={20} />,
        title: text("Pay with Mobile Money", "Ishyura na Mobile Money"),
        hint: text("A request comes to this phone. Approve it with your MoMo PIN.", "Ubutumwa buza kuri iyi telefone. Bwemeze ukoresheje PIN ya MoMo."),
        primary: {
          label: `${airtel ? text("Pay with Airtel Money", "Ishyura na Airtel Money") : text("Pay with MoMo", "Ishyura na MoMo")} · ${formatRwf(amount)}`,
          onClick: () => void handleStartPayment(),
          busy: activeStatus === "prompt_sent",
        },
        children: (
          <div className="space-y-3.5">
            <div>
              <label htmlFor="co-momo-phone" className="ac-label">{text("MoMo number", "Numero ya MoMo")}</label>
              <div className="relative">
                <input
                  id="co-momo-phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel-national"
                  placeholder="078 000 0000"
                  value={momoPhone}
                  onChange={(e) => setMomoPhone(formatGroupedRwPhone(e.target.value))}
                  className="sf-input pr-[104px] text-[17px] font-semibold tracking-wide"
                />
                <span className="absolute right-2.5 top-1/2 -translate-y-1/2">
                  {mtn ? <span className="co-net co-net-mtn">MTN MoMo</span> : airtel ? <span className="co-net co-net-airtel">Airtel</span> : null}
                </span>
              </div>
              <p className="mt-1.5 text-[11.5px] text-slate-400">{text("MTN (078, 079) or Airtel (072, 073).", "MTN (078, 079) cyangwa Airtel (072, 073).")}</p>
            </div>
            <div className="co-total">
              <span className="text-slate-500">Sella {planName} · {periodName}</span>
              <span className="font-bold tabular-nums text-slate-900 dark:text-white">{formatRwf(amount)}</span>
            </div>
            <details className="co-other">
              <summary>{text("Other ways to pay", "Ubundi buryo bwo kwishyura")}</summary>
              <div className="mt-2.5 space-y-2">
                <button type="button" className="co-copy" onClick={() => copyText(merchantCode, "code")}>
                  <span>
                    <span className="block text-[11px] text-slate-400">{text("MoMo Pay code", "Kode ya MoMo Pay")}</span>
                    <span className="font-mono text-[15px] font-bold">{merchantCode}</span>
                  </span>
                  {copied === "code" ? <Check size={16} className="text-emerald-600" /> : <Copy size={16} className="text-slate-400" />}
                </button>
                {operator ? (
                  <button type="button" className="co-copy" onClick={() => copyText(operator.ussd, "ussd")}>
                    <span>
                      <span className="block text-[11px] text-slate-400">{text("Dial on your phone", "Kanda kuri telefone")}</span>
                      <span className="font-mono text-[15px] font-bold">{operator.ussd}</span>
                    </span>
                    {copied === "ussd" ? <Check size={16} className="text-emerald-600" /> : <Copy size={16} className="text-slate-400" />}
                  </button>
                ) : null}
                <button type="button" className="inline-flex items-center gap-1.5 pt-1 text-[12.5px] font-semibold text-blue-600" onClick={() => setGuideOpen(true)}>
                  <PlayCircle size={15} /> {text("Watch how to pay (18 s)", "Reba uko bishyurwa (amasegonda 18)")}
                </button>
              </div>
            </details>
          </div>
        ),
      };
      break;

    case "waiting":
      card = {
        icon: <Smartphone size={20} />,
        title: text("Check your phone", "Reba kuri telefone yawe"),
        hint: tc("prompt_sent_text", { phone: maskPhone(momoPhone) }),
        children: (
          <div className="text-center">
            <div className="co-ring" aria-hidden>
              <span />
              <span />
              <Smartphone size={30} />
            </div>
            <p className="text-[26px] font-bold tabular-nums text-slate-900 dark:text-white">{formatRwf(amount)}</p>
            <p className="mt-1 inline-flex items-center gap-1.5 text-[13px] text-slate-500" role="status">
              <Loader2 size={14} className="animate-spin" aria-hidden />
              {text("Waiting for your approval…", "Dutegereje ko wemeza…")}
            </p>
            <p className="mx-auto mt-4 max-w-[300px] rounded-2xl bg-slate-50 px-3 py-2.5 text-[12.5px] leading-snug text-slate-500 dark:bg-slate-800/60">
              {text("No message yet? Dial", "Nta butumwa? Kanda")} <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">{operator?.pushPrompt || "*182*7*1#"}</span>{" "}
              {text("to see payments waiting for you.", "urebe ubwishyu bugutegereje.")}
            </p>
            <button type="button" className="mt-4 text-[13px] font-semibold text-slate-500 hover:text-slate-700" onClick={() => setInternalStatus("idle")}>
              {text("Cancel", "Hagarika")}
            </button>
          </div>
        ),
      };
      break;

    case "failed":
      card = {
        icon: <XCircle size={20} className="text-rose-600" />,
        title: text("The payment did not go through", "Ubwishyu ntibwakunze"),
        hint: errorMessage || text("Nothing was taken from your account.", "Nta mafaranga yavuye kuri konti yawe."),
        primary: { label: <><RotateCw size={16} aria-hidden /> {text("Try again", "Ongera ugerageze")}</>, onClick: () => void handleStartPayment() },
        children: (
          <button
            type="button"
            className="w-full rounded-2xl border border-slate-200 py-3 text-[14px] font-semibold text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
            onClick={() => {
              setInternalStatus("idle");
              setStep("pay");
            }}
          >
            {text("Use another number", "Koresha indi numero")}
          </button>
        ),
      };
      break;

    default:
      card = {
        icon: <CheckCircle2 size={21} className="text-emerald-600" />,
        title: tc("success_title"),
        hint: text("Your Sella plan is active. Your invoice and receipt are in Billing.", "Ifatabuguzi rya Sella ryatangiye. Fagitire na resi biri muri Billing."),
        primary: { label: tc("proceed_dashboard"), tone: "green", onClick: () => navigate("/dashboard") },
        children: (
          <Link to="/billing" className="block text-center text-[13px] font-semibold text-blue-600">
            {text("Open invoice and receipt", "Fungura fagitire na resi")}
          </Link>
        ),
      };
  }

  return (
    <div className={standalone ? "w-full" : "w-full px-4 pb-8 pt-5"}>
      <div className="mx-auto mb-6 max-w-5xl text-center lg:mb-8 lg:text-left">
        <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-blue-600">Sella Pay</p>
        <TitleTag className="mt-1.5 text-[26px] font-bold leading-tight tracking-tight text-slate-900 sm:text-[34px] dark:text-white">
          {text("Pay with Mobile Money", "Ishyura na Mobile Money")}
        </TitleTag>
        <p className="mx-auto mt-2 max-w-md text-[14px] leading-relaxed text-slate-500 lg:mx-0">
          {text("No card needed. Approve on your phone with your MoMo PIN, and your plan starts right away.", "Nta karita ikenewe. Emeza kuri telefone ukoresheje PIN ya MoMo, ifatabuguzi rigahita ritangira.")}
        </p>
        <div className="mt-3 flex items-center justify-center gap-2 lg:justify-start" aria-hidden>
          <span className="co-net co-net-mtn">MTN MoMo</span>
          <span className="co-net co-net-airtel">Airtel Money</span>
        </div>
      </div>

      <div className="mx-auto grid max-w-5xl items-start gap-4 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-8">
        <div className="order-2 flex justify-center lg:order-1 lg:justify-end">
          <AuthStepCard {...card} stepKey={stage} rank={RANK[stage]} shake={shake} />
        </div>
        <div className="order-1 mx-auto w-full max-w-[392px] lg:order-2 lg:sticky lg:top-24 lg:max-w-none">{summary}</div>
      </div>

      {guideOpen ? (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label={text("How to pay", "Uko bishyurwa")} onClick={() => setGuideOpen(false)}>
          <div className="relative w-full max-w-sm overflow-hidden rounded-3xl bg-black shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <video src={rw ? "/media/sella-momo-guide-rw.mp4" : "/media/sella-momo-guide.mp4"} className="block w-full" autoPlay muted loop playsInline controls />
            <button type="button" onClick={() => setGuideOpen(false)} aria-label={text("Close", "Funga")} className="absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-full bg-white/15 text-white backdrop-blur">
              <X size={18} />
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
};
