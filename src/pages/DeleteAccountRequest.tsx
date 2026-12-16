import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, CheckCircle2, ShieldAlert, Trash2, Loader2, Lock, Mail } from "lucide-react";
import { BrandMark } from "@/components/BrandMark";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getSupabase, hasSupabaseConfig, isCloudMode } from "@/integrations/supabase/client";
import { normalizePhoneE164 } from "@/lib/phone";
import { normalizeEmail } from "@/lib/shopIdentity";
import { parseEdgeError } from "@/lib/edgeError";
import { deleteAccountErrorMessage } from "@/services/billing";
import { clearAppUnlock } from "@/lib/appUnlock";
import { toast } from "sonner";
import { COMPANY } from "@/lib/company";
import { useAppLanguage } from "@/i18n/useAppLanguage";

export default function DeleteAccountRequestPage() {
  const lang = useAppLanguage();
  const rw = lang === "rw";
  const cloud = isCloudMode() && hasSupabaseConfig();

  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [pin, setPin] = useState("");
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [resultMode, setResultMode] = useState<"deleted" | "email_opened" | null>(null);
  const [errorMessage, setErrorMessage] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage("");

    const cleanEmail = normalizeEmail(email);
    const cleanPhone = normalizePhoneE164(phone);
    const cleanPin = pin.trim();

    if (!cleanEmail && !cleanPhone) {
      const msg = rw
        ? "Andika imeyili cyangwa nimero ya telefoni yanditse kuri konti"
        : "Enter your registered email or Rwandan phone number";
      setErrorMessage(msg);
      toast.error(msg);
      return;
    }

    // Immediate verified remote deletion path (requires Phone + 4-digit PIN + cloud backend)
    if (cleanPhone && cleanPin) {
      if (!/^\d{4}$/.test(cleanPin)) {
        const msg = rw ? "PIN igomba kuba imibare 4" : "PIN must be 4 digits";
        setErrorMessage(msg);
        return;
      }
      if (!cloud) {
        const msg = rw
          ? "Gusiba konti yo kuri interineti bisaba cloud backend. Koresha Settings → Wipe Local Data niba ukoresha device imwe."
          : "Remote erasure requires cloud backend. For local-only shops, wipe data from Settings.";
        setErrorMessage(msg);
        return;
      }

      setSubmitting(true);
      try {
        const sb = getSupabase();
        const { data: loginData, error: loginErr } = await sb.functions.invoke("pin-login", {
          body: { phone: cleanPhone, pin: cleanPin },
        });
        if (loginErr) {
          const parsed = await parseEdgeError(
            loginErr,
            rw ? "Telefoni cyangwa PIN ntibihuye" : "Phone number or PIN is incorrect"
          );
          throw new Error(parsed.message);
        }
        if (!loginData?.access_token) {
          throw new Error(
            String(loginData?.error || (rw ? "Kwemeza konti ntibyakunze" : "Could not verify credentials"))
          );
        }

        const { data: delData, error: delErr } = await sb.functions.invoke("delete-account", {
          body: { pin: cleanPin, reason: reason.trim() || "self_service_erasure_portal" },
          headers: { Authorization: `Bearer ${loginData.access_token}` },
        });
        if (delErr) {
          throw new Error(deleteAccountErrorMessage(await parseEdgeError(delErr), rw));
        }
        if (delData?.error || !delData?.success) {
          throw new Error(deleteAccountErrorMessage({ message: String(delData?.error || "") }, rw));
        }

        clearAppUnlock();
        localStorage.removeItem("sella_remembered_accounts_v1");
        setResultMode("deleted");
        toast.success(
          rw
            ? "Konti n'amakuru byose byasibwe burundu!"
            : "Account and associated business data permanently deleted"
        );
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Deletion failed";
        setErrorMessage(msg);
        toast.error(msg);
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // No PIN supplied: do NOT pretend a backend deletion ticket was saved; open verified support email
    if (cleanPhone && !cleanPin) {
      const msg = rw
        ? "Shyiramo PIN y'imibare 4 kugira ngo konti isibwe ako kanya, cyangwa utange ubusabe ukoresheje imeyili."
        : "Enter your 4-digit PIN for instant verified erasure, or send an email request if you lost access.";
      setErrorMessage(msg);
      return;
    }

    const subject = encodeURIComponent("Sella Account & Data Erasure Request");
    const bodyText = encodeURIComponent(
      [
        "Please permanently delete my Sella account and associated business records.",
        `Registered email: ${cleanEmail || "N/A"}`,
        `Registered phone: ${cleanPhone || "N/A"}`,
        reason.trim() ? `Reason: ${reason.trim()}` : "",
      ]
        .filter(Boolean)
        .join("\n")
    );
    window.location.href = `mailto:${COMPANY.businessEmail}?subject=${subject}&body=${bodyText}`;
    setResultMode("email_opened");
  };

  return (
    <div className="min-h-screen bg-[#FAFAFA] dark:bg-slate-950 flex flex-col justify-center py-12 sm:px-6 lg:px-8 selection:bg-[#0F172A] selection:text-white font-sans antialiased text-[#111827] dark:text-slate-100">
      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center space-y-2 px-4">
        <Link to="/" className="inline-flex items-center gap-2 mb-2">
          <BrandMark variant="icon" size="sm" framed={false} />
          <span className="text-2xl font-bold tracking-tight text-[#0F172A] dark:text-white">Sella</span>
        </Link>
        <h1 className="text-xl font-bold tracking-tight text-[#111827] dark:text-white">
          {rw ? "Gusiba Konti n'Amakuru" : "Account & Data Erasure Portal"}
        </h1>
        <p className="text-xs text-[#6B7280] dark:text-slate-400">
          {rw
            ? "Siba konti yawe ya Sella n'amakuru y'iduka ryawe, nubwo utabasha gufungura porogaramu."
            : "Delete your Sella account and your shop's data, even if you cannot open the app."}
        </p>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md px-4">
        <div className="bg-white dark:bg-slate-900 py-8 px-6 shadow-xs border border-[#E5E7EB] dark:border-slate-800 rounded-2xl sm:px-8 space-y-6 text-left">
          {resultMode === "deleted" ? (
            <div className="p-6 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900 text-center space-y-3">
              <CheckCircle2 size={36} className="text-emerald-600 mx-auto" />
              <h3 className="text-base font-bold text-emerald-950 dark:text-emerald-200">
                {rw ? "Konti Yasibwe Burundu" : "Account Permanently Deleted"}
              </h3>
              <p className="text-xs text-emerald-800 dark:text-emerald-300 leading-relaxed">
                {rw
                  ? "Ibikorwa byose by'iduka ryawe (ububiko, amadeni, igurisha, n'inyemezabuguzi) byavanywe muri seriveri ako kanya."
                  : "All shop records associated with your account (inventory, customer debts, sales, and authentication tokens) have been immediately deleted."}
              </p>
              <div className="pt-2">
                <Link to="/" className="inline-block text-xs font-semibold text-[#0F172A] dark:text-white hover:underline">
                  {rw ? "Subira ku Rupapuro rw'Ibanze" : "Return to Homepage"}
                </Link>
              </div>
            </div>
          ) : resultMode === "email_opened" ? (
            <div className="p-6 rounded-2xl bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-900 text-center space-y-3">
              <Mail size={34} className="text-brand-deep dark:text-blue-400 mx-auto" />
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {rw ? "Ohereza Imeyili yo Gusaba Gusiba" : "Send Your Verification Email"}
              </h3>
              <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                {rw
                  ? `Kugira ngo tudasiba iduka ry'undi muntu tutabigenzuye, ohereza ubusabe bwawe kuri ${COMPANY.businessEmail} ukoresheje imeyili ya nyir'iduka.`
                  : `To protect businesses from unauthorized erasure, please send the opened email from your registered shop address to ${COMPANY.businessEmail}, or enter your phone + 4-digit PIN above for instant deletion.`}
              </p>
              <div className="pt-2 flex justify-center gap-4">
                <button
                  type="button"
                  onClick={() => setResultMode(null)}
                  className="text-xs font-semibold text-brand-deep dark:text-blue-400 hover:underline"
                >
                  {rw ? "Subira inyuma" : "Go back"}
                </button>
                <Link to="/" className="text-xs font-semibold text-slate-600 dark:text-slate-300 hover:underline">
                  {rw ? "Ahabanza" : "Homepage"}
                </Link>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-900 text-xs text-amber-900 dark:text-amber-200 leading-relaxed flex items-start gap-2">
                <ShieldAlert size={16} className="text-amber-600 shrink-0 mt-0.5" />
                <span>
                  {rw
                    ? "Igikorwa kidahindurwa: Gusiba konti bikuraho ububiko, amadeni, igurisha, n'inyemezabuguzi byose burundu."
                    : "Permanent action: Verified deletion immediately erases your shop inventory, client debts, sales, and receipts."}
                </span>
              </div>

              {errorMessage && (
                <div role="alert" className="p-3 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
                  {errorMessage}
                </div>
              )}

              <div className="space-y-1.5">
                <label htmlFor="delete-account-request-phone" className="block text-xs font-semibold text-[#111827] dark:text-slate-200">
                  {rw ? "Nimero ya Telefoni (kuri gusiba ako kanya)" : "Registered Phone Number (for instant deletion)"}
                </label>
                <Input id="delete-account-request-phone"
                  type="tel"
                  placeholder="0788 123 456"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="min-h-11 rounded-xl text-sm bg-transparent dark:border-slate-700"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="delete-account-request-pin" className="block text-xs font-semibold text-[#111827] dark:text-slate-200 flex items-center gap-1.5">
                  <Lock size={12} className="text-[#6B7280]" />
                  {rw ? "PIN y'Imibare 4 (yo kwemeza nyir'konti)" : "4-Digit Owner PIN (to verify identity)"}
                </label>
                <Input id="delete-account-request-pin"
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  placeholder="••••"
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
                  className="min-h-11 rounded-xl text-sm tracking-widest bg-transparent dark:border-slate-700"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="delete-account-request-email" className="block text-xs font-semibold text-[#111827] dark:text-slate-200">
                  {rw ? "Cyangwa Imeyili Yanditse (niba wibagiwe telefoni/PIN)" : "Or Registered Email (if you no longer have your PIN)"}
                </label>
                <Input id="delete-account-request-email"
                  type="email"
                  placeholder="name@company.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="min-h-11 rounded-xl text-sm bg-transparent dark:border-slate-700"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="delete-account-request-reason" className="block text-xs font-semibold text-[#111827] dark:text-slate-200">
                  {rw ? "Impamvu (si itegeko)" : "Reason for leaving (optional)"}
                </label>
                <Input id="delete-account-request-reason"
                  type="text"
                  placeholder={rw ? "Urugero: Guhagarika ubucuruzi" : "e.g., Closing business"}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="min-h-11 rounded-xl text-sm bg-transparent dark:border-slate-700"
                />
              </div>

              <Button
                type="submit"
                disabled={submitting}
                className="w-full min-h-12 bg-red-600 hover:bg-red-700 text-white rounded-xl font-semibold text-sm flex items-center justify-center gap-2 mt-2"
              >
                {submitting ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    <span>{rw ? "Birimo gusibwa…" : "Deleting Account…"}</span>
                  </>
                ) : (
                  <>
                    <Trash2 size={15} />
                    <span>
                      {phone.trim() && pin.trim().length === 4
                        ? rw
                          ? "Siba Konti Ako Kanya"
                          : "Delete Account Now"
                        : rw
                        ? "Ohereza Ubusabe kuri Imeyili"
                        : "Request Erasure via Email"}
                    </span>
                  </>
                )}
              </Button>
            </form>
          )}

          <div className="pt-4 border-t border-[#E5E7EB] dark:border-slate-800 flex items-center justify-between text-xs text-[#6B7280] dark:text-slate-400">
            <Link to="/privacy" className="hover:underline">
              Privacy Policy
            </Link>
            <a href={`mailto:${COMPANY.businessEmail}`} className="hover:underline">
              {COMPANY.businessEmail}
            </a>
          </div>
        </div>
        <div className="mt-4 text-center">
          <Link to="/" className="inline-flex items-center gap-1 text-xs text-[#6B7280] dark:text-slate-400 hover:text-[#111827] dark:hover:text-white">
            <ArrowLeft size={13} /> {rw ? "Subira ahabanza" : "Back to home"}
          </Link>
        </div>
      </div>
    </div>
  );
}
