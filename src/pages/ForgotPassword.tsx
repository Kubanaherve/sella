import { useEffect, useState } from "react";
import { notify } from "@/lib/notify";
import { Link } from "react-router-dom";
import { BrandMark } from "@/components/BrandMark";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { getSupabase, hasSupabaseConfig, isCloudMode } from "@/integrations/supabase/client";
import { normalizePhoneE164 } from "@/lib/phone";
import { isValidEmail, normalizeEmail } from "@/lib/shopIdentity";
import { parseEdgeError } from "@/lib/edgeError";
import { isNativeApp } from "@/lib/platform";
import { useAppLanguage } from "@/i18n/useAppLanguage";
import { toast } from "sonner";

/**
 * Self-serve PIN reset: WhatsApp code to the shop phone (email code as fallback)
 * → reset-pin Edge function.
 * Local mode: PIN lives in Dexie — user unlocks then uses Account → Change PIN.
 */
const ForgotPasswordPage = () => {
  const lang = useAppLanguage();
  const rw = lang === "rw";
  const cloud = isCloudMode() && hasSupabaseConfig();
  const backPath = isNativeApp() ? "/" : "/login";

  const [phoneLocal, setPhoneLocal] = useState("");
  const [email, setEmail] = useState("");
  // Code goes to WhatsApp on the shop phone; email is the fallback.
  const [channel, setChannel] = useState<"whatsapp" | "email">("whatsapp");
  const [otp, setOtp] = useState("");
  const [newPin, setNewPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [step, setStep] = useState<"form" | "otp" | "done">("form");
  const [cooldown, setCooldown] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  const e164 = normalizePhoneE164(phoneLocal);
  const viaWhatsApp = channel === "whatsapp";

  const sendOtp = async () => {
    if (!cloud) {
      toast.error(
        rw
          ? "Guhindura PIN utarinjiye bikenera cloud mode. Injira maze ukoreshe Account → Hindura PIN."
          : "PIN reset needs cloud mode. Use Account → Change PIN when signed in."
      );
      return;
    }
    if (!e164) {
      toast.error(rw ? "Andika nimero ya telefoni yo mu Rwanda neza" : "Enter a valid Rwanda phone");
      return;
    }
    if (!viaWhatsApp && !isValidEmail(email)) {
      toast.error(rw ? "Andika imeyili yemewe" : "Enter a valid email");
      return;
    }
    setBusy(true);
    try {
      const sb = getSupabase();
      const { data, error } = viaWhatsApp
        ? await sb.functions.invoke("send-whatsapp-otp", { body: { phone: e164, purpose: "reset_pin" } })
        : await sb.functions.invoke("send-email-otp", {
            body: { email: normalizeEmail(email), purpose: "reset_pin" },
          });
      if (error) {
        const parsed = await parseEdgeError(
          error,
          viaWhatsApp
            ? rw
              ? "Ntibashoboye kohereza kode kuri WhatsApp"
              : "Could not send the WhatsApp code"
            : rw
              ? "Ntibashoboye kohereza kode kuri imeyili"
              : "Could not send verification code"
        );
        if (
          viaWhatsApp &&
          (parsed.code === "WHATSAPP_UNAVAILABLE" || [404, 500, 502, 503].includes(parsed.status ?? 0))
        ) {
          setChannel("email");
          setStep("form");
          throw new Error(
            rw
              ? "WhatsApp ntibikunze. Andika imeyili y'iduka tuyoherezeho kode."
              : "WhatsApp didn't work. Enter the shop email and we'll send the code there."
          );
        }
        if (parsed.retryAfterSeconds) setCooldown(parsed.retryAfterSeconds);
        throw new Error(parsed.message);
      }
      if (data?.error) throw new Error(String(data.error));
      setCooldown(Number(data?.cooldownSeconds) || 60);
      setStep("otp");
      toast.success(
        viaWhatsApp
          ? rw
            ? "Reba WhatsApp ufate kode y'imibare 6"
            : "Check WhatsApp for the 6-digit code"
          : rw
            ? "Reba imeyili yawe ufate kode y'imibare 6"
            : "Check your email for the 6-digit code"
      );
    } catch (e) {
      notify.fromError(e, rw ? "Kohereza kode byanze" : "Could not send the code");
    } finally {
      setBusy(false);
    }
  };

  const resetPin = async () => {
    if (!/^\d{6}$/.test(otp.trim())) {
      toast.error(rw ? "Andika kode y'imibare 6 twakoherereje" : "Enter the 6-digit code");
      return;
    }
    if (!/^\d{4}$/.test(newPin) || newPin !== confirmPin) {
      toast.error(rw ? "Andika PIN nshya y'imibare 4 ihura neza" : "Enter matching 4-digit PINs");
      return;
    }
    setBusy(true);
    try {
      const sb = getSupabase();
      const emailNorm = viaWhatsApp ? "" : normalizeEmail(email);
      const { data: verifyData, error: verifyErr } = viaWhatsApp
        ? await sb.functions.invoke("verify-whatsapp-otp", { body: { phone: e164, otp_code: otp.trim() } })
        : await sb.functions.invoke("verify-email-otp", { body: { email: emailNorm, otp_code: otp.trim() } });
      if (verifyErr) {
        const parsed = await parseEdgeError(verifyErr, rw ? "Kode ntiyemewe" : "Invalid verification code");
        throw new Error(parsed.message);
      }
      if (verifyData?.error) throw new Error(String(verifyData.error));

      const { data, error } = await sb.functions.invoke("reset-pin", {
        body: {
          email: emailNorm,
          phone: e164,
          new_pin: newPin,
        },
      });
      if (error) {
        const parsed = await parseEdgeError(error, rw ? "Guhindura PIN byanze" : "Reset failed");
        throw new Error(parsed.message);
      }
      if (data?.error) throw new Error(String(data.error));
      setStep("done");
      toast.success(
        rw ? "PIN yahinduwe neza — injira ukoresheje PIN nshya" : "PIN updated — sign in with your new PIN"
      );
    } catch (e) {
      notify.fromError(e, rw ? "Guhindura PIN byanze" : "Could not reset your PIN");
    } finally {
      setBusy(false);
    }
  };

  const target = viaWhatsApp ? `WhatsApp ${phoneLocal}` : normalizeEmail(email);

  return (
    <div className="min-h-screen sella-hero-bg flex items-center justify-center p-6">
      <div className="w-full max-w-sm glass-card p-4 space-y-4 text-center">
        <BrandMark variant="icon" size="md" />
        <h1 className="text-lg font-bold">{rw ? "Wibagiwe PIN?" : "Forgot PIN?"}</h1>

        {step === "done" ? (
          <>
            <p className="text-sm text-muted-foreground">
              {rw
                ? "PIN yawe yahinduwe neza. Injira ukoresheje telefoni + PIN nshya."
                : "Your PIN was reset. Sign in with phone + new 4-digit PIN."}
            </p>
            <Link to={backPath} className="text-sm text-primary inline-block pt-2 font-semibold">
              ← {rw ? "Subira aho binjirira" : "Back to sign in"}
            </Link>
          </>
        ) : step === "otp" ? (
          <div className="space-y-3 text-left">
            <p className="text-sm text-muted-foreground text-center">
              {rw ? (
                <>
                  Andika kode yoherejwe kuri <strong>{target}</strong>
                  {viaWhatsApp ? "" : " (urebe no muri Spam)"}, maze uhitemo PIN nshya.
                </>
              ) : (
                <>
                  Enter the 6-digit code sent to <strong>{target}</strong>
                  {viaWhatsApp ? "" : " (check Spam/Junk too)"}, then set a new PIN.
                </>
              )}
            </p>
            <Field label={rw ? "Kode y'imibare 6" : "6-digit code"} required>
              <Input
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder={rw ? "Andika kode" : "Enter code"}
                className="input-glow h-11 text-center tracking-widest font-mono"
                inputMode="numeric"
                autoComplete="one-time-code"
              />
            </Field>
            <Field label={rw ? "PIN nshya (imibare 4)" : "New PIN (4 digits)"} required>
              <Input
                type="password"
                value={newPin}
                onChange={(e) => setNewPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
                placeholder={rw ? "Andika PIN nshya" : "Enter new PIN"}
                className="input-glow h-11"
                inputMode="numeric"
              />
            </Field>
            <Field label={rw ? "Emeza PIN nshya" : "Confirm new PIN"} required>
              <Input
                type="password"
                value={confirmPin}
                onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
                placeholder={rw ? "Ongera wandike PIN" : "Re-enter new PIN"}
                className="input-glow h-11"
                inputMode="numeric"
              />
            </Field>
            <Button className="w-full btn-gold h-11" disabled={busy} onClick={() => void resetPin()}>
              {busy ? "…" : rw ? "Hindura PIN" : "Reset PIN"}
            </Button>
            <div className="flex items-center justify-between pt-1 text-xs">
              <button
                type="button"
                className="text-muted-foreground hover:underline"
                onClick={() => setStep("form")}
                disabled={busy}
              >
                ← {rw ? "Subira inyuma" : "Back"}
              </button>
              <button
                type="button"
                className="text-primary font-semibold hover:underline disabled:opacity-50"
                onClick={() => void sendOtp()}
                disabled={busy || cooldown > 0}
              >
                {cooldown > 0
                  ? rw
                    ? `Ongera (${cooldown}s)`
                    : `Resend (${cooldown}s)`
                  : rw
                  ? "Ohereza kode nshya"
                  : "Resend code"}
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3 text-left">
            <p className="text-sm text-muted-foreground">
              {viaWhatsApp
                ? rw
                  ? "Twohereza kode kuri WhatsApp ya nimero y'iduka, maze ugahita ushyiraho PIN nshya y'imibare 4."
                  : "We send a code to WhatsApp on the shop phone, then you set a new 4-digit PIN."
                : rw
                  ? "Twohereza kode kuri imeyili y'iduka, maze ugahita ushyiraho PIN nshya y'imibare 4."
                  : "We send a code to the shop email, then you set a new 4-digit PIN."}
            </p>
            <label htmlFor="forgot-pin-phone" className="block text-xs font-medium text-muted-foreground">
              {rw ? "Numero ya telefone y'iduka" : "Shop phone number"}
            </label>
            <div className="flex gap-2">
              <div className="h-11 px-3 rounded-md bg-muted flex items-center text-sm font-medium" aria-hidden="true">
                +250
              </div>
              <Input
                id="forgot-pin-phone"
                type="tel"
                autoComplete="tel-national"
                value={phoneLocal}
                onChange={(e) => setPhoneLocal(e.target.value.replace(/[^\d]/g, "").slice(0, 10))}
                placeholder="788 123 456"
                className="input-glow h-11"
                inputMode="tel"
              />
            </div>
            {!viaWhatsApp ? (
              <Field label={rw ? "Imeyili y'iduka" : "Shop email"} required>
                <Input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  autoComplete="email"
                  className="input-glow h-11"
                />
              </Field>
            ) : null}
            <Button className="w-full btn-gold h-11" disabled={busy} onClick={() => void sendOtp()}>
              {busy
                ? "…"
                : viaWhatsApp
                  ? rw
                    ? "Ohereza kode kuri WhatsApp"
                    : "Send code on WhatsApp"
                  : rw
                    ? "Ohereza kode kuri imeyili"
                    : "Send email code"}
            </Button>
            <button
              type="button"
              className="w-full text-center text-xs text-muted-foreground hover:underline min-h-11"
              onClick={() => setChannel(viaWhatsApp ? "email" : "whatsapp")}
              disabled={busy}
            >
              {viaWhatsApp
                ? rw
                  ? "Nta WhatsApp ufite? Koresha imeyili"
                  : "No WhatsApp? Use email instead"
                : rw
                  ? "Koresha WhatsApp aho"
                  : "Use WhatsApp instead"}
            </button>
          </div>
        )}

        {step !== "done" && (
          <Link to={backPath} className="text-sm text-primary inline-block pt-2">
            ← {rw ? "Subira aho binjirira" : "Back to sign in"}
          </Link>
        )}
      </div>
    </div>
  );
};

export default ForgotPasswordPage;
