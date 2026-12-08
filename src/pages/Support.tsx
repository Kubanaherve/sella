import { useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft,
  Mail,
  Phone,
  MessageSquare,
  Clock,
  MapPin,
  CheckCircle2,
  FileText,
  HelpCircle,
  ExternalLink,
  ShieldCheck,
  Send,
  Loader2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { COMPANY } from "@/lib/company";
import { BrandMark } from "@/components/BrandMark";
import { toast } from "sonner";
import { t, type CatalogueId } from "@/i18n";
import { useAppLanguage } from "@/i18n/useAppLanguage";

export default function SupportPage() {
  const lang = useAppLanguage();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [subject, setSubject] = useState("general");
  const [message, setMessage] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [sending, setSending] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim() || !message.trim()) {
      toast.error(t("WEB-305" as CatalogueId));
      return;
    }

    setSending(true);

    // Prepare direct mailto intent so message delivery is guaranteed
    const subjectPrefix =
      subject === "app_review"
        ? t("WEB-306" as CatalogueId)
        : subject === "billing"
        ? t("WEB-307" as CatalogueId)
        : subject === "deletion"
        ? t("WEB-308" as CatalogueId)
        : t("WEB-309" as CatalogueId);

    const subjectLabel =
      subject === "app_review"
        ? t("WEB-291" as CatalogueId)
        : subject === "billing"
        ? t("WEB-290" as CatalogueId)
        : subject === "pos_inventory"
        ? t("WEB-292" as CatalogueId)
        : subject === "deletion"
        ? t("WEB-293" as CatalogueId)
        : t("WEB-289" as CatalogueId);
    const mailSubject = `[${subjectPrefix}] ${t("WEB-310" as CatalogueId, lang, { name: name.trim() })}`;
    const mailBody = `${t("WEB-132" as CatalogueId)}: ${name.trim()}\n${t("WEB-133" as CatalogueId)}: ${email.trim()}\n${t("WEB-288" as CatalogueId)}: ${subjectLabel}\n\n${t("WEB-134" as CatalogueId)}:\n${message.trim()}\n\n${t("WEB-313" as CatalogueId)}`;

    setTimeout(() => {
      setSending(false);
      setSubmitted(true);
      toast.success(t("WEB-314" as CatalogueId));
      window.location.href = `mailto:${COMPANY.businessEmail}?subject=${encodeURIComponent(
        mailSubject
      )}&body=${encodeURIComponent(mailBody)}`;
    }, 600);
  };

  return (
    <div className="min-h-screen bg-[#FAFAFA] text-[#111827] font-sans antialiased selection:bg-[#0F172A] selection:text-white">
      {/* Top Header */}
      <header className="sella-safe-top sticky top-0 z-30 border-b border-[#E5E7EB] bg-white/95 backdrop-blur-md">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-xs font-semibold text-[#6B7280] hover:text-[#111827] transition-colors"
          >
            <ArrowLeft size={16} />
            <span>{t("WEB-126" as CatalogueId)}</span>
          </Link>

          <div className="flex items-center gap-2">
            <BrandMark variant="icon" size="xs" framed={false} />
            <span className="font-bold text-sm text-[#0F172A]">{t("WEB-127" as CatalogueId)}</span>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-12 space-y-10">
        <div className="max-w-2xl space-y-3">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-[#E5E7EB] bg-white text-xs font-semibold text-[#0F172A]">
            <HelpCircle size={14} className="text-[#0F172A]" />
            <span>{t("WEB-128" as CatalogueId)}</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#0F172A]">
            {t("WEB-129" as CatalogueId)}
          </h1>
          <p className="text-sm text-[#6B7280] leading-relaxed">
            {t("WEB-130" as CatalogueId)}
          </p>
        </div>

        {/* Notice for App Store & Google Play Reviewers */}
        <section className="bg-white rounded-2xl border border-blue-200 p-6 shadow-xs flex items-start gap-4">
          <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-700 shrink-0">
            <ShieldCheck size={20} />
          </div>
          <div className="space-y-1 text-xs leading-relaxed text-[#6B7280]">
            <h3 className="font-bold text-sm text-[#0F172A]">
              {t("WEB-274" as CatalogueId)}
            </h3>
            <p>
              {t("WEB-275" as CatalogueId)}{" "}
              <code className="font-mono font-semibold text-[#0F172A] bg-[#FAFAFA] px-1 py-0.5 rounded border border-[#E5E7EB]">
                46733123454
              </code>.
            </p>
          </div>
        </section>

        {/* Contact Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="bg-white rounded-2xl border border-[#E5E7EB] p-6 space-y-3 shadow-xs">
            <div className="w-10 h-10 rounded-xl bg-[#FAFAFA] border border-[#E5E7EB] flex items-center justify-center text-[#0F172A]">
              <Mail size={18} />
            </div>
            <div>
              <div className="font-bold text-sm text-[#0F172A]">{t("WEB-276" as CatalogueId)}</div>
              <div className="text-xs text-[#6B7280] mt-1">{t("WEB-277" as CatalogueId)}</div>
            </div>
            <a
              href={`mailto:${COMPANY.businessEmail}`}
              className="text-xs font-semibold text-[#0F172A] hover:underline block pt-1"
            >
              {COMPANY.businessEmail}
            </a>
          </div>

          <div className="bg-white rounded-2xl border border-[#E5E7EB] p-6 space-y-3 shadow-xs">
            <div className="w-10 h-10 rounded-xl bg-[#FAFAFA] border border-[#E5E7EB] flex items-center justify-center text-[#0F172A]">
              <Phone size={18} />
            </div>
            <div>
              <div className="font-bold text-sm text-[#0F172A]">{t("WEB-278" as CatalogueId)}</div>
              <div className="text-xs text-[#6B7280] mt-1">{t("WEB-279" as CatalogueId)}</div>
            </div>
            <a
              href={`mailto:${COMPANY.businessEmail}`}
              className="text-xs font-semibold text-[#0F172A] hover:underline block pt-1"
            >
              {t("WEB-280" as CatalogueId)}
            </a>
          </div>

          <div className="bg-white rounded-2xl border border-[#E5E7EB] p-6 space-y-3 shadow-xs">
            <div className="w-10 h-10 rounded-xl bg-[#FAFAFA] border border-[#E5E7EB] flex items-center justify-center text-[#0F172A]">
              <MapPin size={18} />
            </div>
            <div>
              <div className="font-bold text-sm text-[#0F172A]">{t("WEB-281" as CatalogueId)}</div>
              <div className="text-xs text-[#6B7280] mt-1">{COMPANY.legalName}</div>
            </div>
            <div className="text-xs text-[#6B7280] pt-1">
              {t("WEB-282" as CatalogueId)}
            </div>
          </div>
        </div>

        {/* Contact Form Section */}
        <section className="bg-white rounded-2xl border border-[#E5E7EB] p-6 sm:p-10 shadow-xs">
          <div className="max-w-2xl space-y-2 mb-8">
            <h2 className="text-xl font-bold text-[#0F172A]">{t("WEB-131" as CatalogueId)}</h2>
            <p className="text-xs text-[#6B7280] leading-relaxed">
              {t("WEB-283" as CatalogueId)}
            </p>
          </div>

          {submitted ? (
            <div className="p-8 rounded-2xl bg-emerald-50 border border-emerald-200 text-center space-y-3">
              <CheckCircle2 size={36} className="text-emerald-600 mx-auto" />
              <h3 className="text-base font-bold text-emerald-950">{t("WEB-284" as CatalogueId)}</h3>
              <p className="text-xs text-emerald-800 max-w-md mx-auto leading-relaxed">
                {t("WEB-285" as CatalogueId, lang, { email: COMPANY.businessEmail })}
              </p>
              <div className="pt-2">
                <Button
                  type="button"
                  onClick={() => setSubmitted(false)}
                  className="bg-emerald-800 hover:bg-emerald-900 text-white text-xs"
                >
                  {t("WEB-286" as CatalogueId)}
                </Button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="max-w-2xl space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="support-name" className="block text-xs font-semibold text-[#111827]">
                    {t("WEB-132" as CatalogueId)}
                  </label>
                  <Input id="support-name"
                    type="text"
                    placeholder={t("WEB-287" as CatalogueId)}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    disabled={sending}
                    className="h-11 text-sm bg-white border-[#E5E7EB] rounded-xl focus-visible:ring-1 focus-visible:ring-[#0F172A]"
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="support-email" className="block text-xs font-semibold text-[#111827]">
                    {t("WEB-133" as CatalogueId)}
                  </label>
                  <Input id="support-email"
                    type="email"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    disabled={sending}
                    className="h-11 text-sm bg-white border-[#E5E7EB] rounded-xl focus-visible:ring-1 focus-visible:ring-[#0F172A]"
                    required
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="support-subject" className="block text-xs font-semibold text-[#111827]">
                  {t("WEB-288" as CatalogueId)}
                </label>
                <select id="support-subject"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  disabled={sending}
                  className="w-full h-11 px-3 text-sm bg-white border border-[#E5E7EB] rounded-xl text-[#111827] focus:outline-hidden focus:ring-1 focus:ring-[#0F172A]"
                >
                  <option value="general">{t("WEB-289" as CatalogueId)}</option>
                  <option value="billing">{t("WEB-290" as CatalogueId)}</option>
                  <option value="app_review">{t("WEB-291" as CatalogueId)}</option>
                  <option value="pos_inventory">{t("WEB-292" as CatalogueId)}</option>
                  <option value="deletion">{t("WEB-293" as CatalogueId)}</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="support-message" className="block text-xs font-semibold text-[#111827]">
                  {t("WEB-134" as CatalogueId)}
                </label>
                <textarea id="support-message"
                  rows={5}
                  placeholder={t("WEB-294" as CatalogueId)}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  disabled={sending}
                  className="w-full p-3.5 text-sm bg-white border border-[#E5E7EB] rounded-xl text-[#111827] focus:outline-hidden focus:ring-1 focus:ring-[#0F172A]"
                  required
                />
              </div>

              <div className="pt-2">
                <Button
                  type="submit"
                  disabled={sending}
                  className="w-full sm:w-auto px-6 h-11 bg-[#0F172A] hover:bg-[#1E293B] text-white font-semibold rounded-xl text-xs transition-colors shadow-xs"
                >
                  {sending ? (
                    <span className="flex items-center gap-2">
                      <Loader2 size={14} className="animate-spin" />
                      <span>{t("WEB-295" as CatalogueId)}</span>
                    </span>
                  ) : (
                    <span className="flex items-center gap-2">
                      <Send size={14} />
                      <span>{t("WEB-135" as CatalogueId)}</span>
                    </span>
                  )}
                </Button>
              </div>
            </form>
          )}
        </section>

        {/* Self-Serve Troubleshooting Guides */}
        <section className="bg-white rounded-2xl border border-[#E5E7EB] p-6 sm:p-8 shadow-xs space-y-4">
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-[#0F172A]">
              {lang === "rw"
                ? "Ibikemurwa ako kanya utahamagaye ubufasha"
                : "Self-Service Troubleshooting"}
            </h2>
            <p className="text-xs text-[#6B7280]">
              {lang === "rw"
                ? "Ibisubizo byihuse ku bibazo bikunze kubaho:"
                : "Quick answers to common everyday questions:"}
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs text-[#374151]">
            <div className="p-3.5 rounded-xl bg-[#FAFAFA] border border-[#E5E7EB] space-y-1">
              <p className="font-bold text-[#0F172A]">
                {lang === "rw" ? "1. Kode yo kuri Imeyili ntiragera?" : "1. Didn't receive the Email OTP code?"}
              </p>
              <p className="text-[#6B7280] leading-relaxed">
                {lang === "rw"
                  ? "Reba muri Spam/Junk cyangwa Promotions. Kode imara iminota 15; nyuma y'amasegonda 60 ushobora kongera kohereza kode nshya."
                  : "Check Spam/Junk or Promotions. Codes expire after 15 minutes, and you can tap Resend after the 60-second cooldown."}
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-[#FAFAFA] border border-[#E5E7EB] space-y-1">
              <p className="font-bold text-[#0F172A]">
                {lang === "rw" ? "2. Gukurura Resi ya PDF no kuri iPhone / WhatsApp" : "2. Downloading & Sharing PDF Receipts (iPhone / Android)"}
              </p>
              <p className="text-[#6B7280] leading-relaxed">
                {lang === "rw"
                  ? "Kanda 'Download PDF' cyangwa 'WhatsApp'. Kuri Safari ya iPhone, PDF ifunguka mu idirishya rishya cyangwa muri Files → Downloads; kuri desktop itangira download ikafungura WhatsApp kugira ngo uyihashyire."
                  : "Tap Download PDF or Share on WhatsApp. On iPhone Safari, check the Share button or Files → Downloads; on desktop browsers without native file share, the PDF downloads automatically so you can attach it in the opened WhatsApp chat."}
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-[#FAFAFA] border border-[#E5E7EB] space-y-1">
              <p className="font-bold text-[#0F172A]">
                {lang === "rw" ? "3. Igurisha ryakozwe nta interineti (Offline)" : "3. Sales Made While Offline"}
              </p>
              <p className="text-[#6B7280] leading-relaxed">
                {lang === "rw"
                  ? "Ibikorwa byose bibikwa kuri telefone kandi bigahita bijya kuri cloud mu mutekano interineti igarutse. Reba 'Sales zitegereje' niba hari ibyo gusuzuma."
                  : "Offline sales are safely saved on your device and sync automatically once internet returns without duplicating orders. Check Pending/Conflicts if any item ran out elsewhere."}
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-[#FAFAFA] border border-[#E5E7EB] space-y-1">
              <p className="font-bold text-[#0F172A]">
                {lang === "rw" ? "4. Umukozi yibagiwe PIN ye?" : "4. Cashier PIN Locked or Forgotten?"}
              </p>
              <p className="text-[#6B7280] leading-relaxed">
                {lang === "rw"
                  ? "Nyir'iduka ashobora guhindura PIN y'umukozi ako kanya muri Abakozi (/staff) agasesa na session ye. Nyir'iduka we ahindura PIN ye kuri /forgot-password."
                  : "The shop owner can reset any cashier's PIN and sign out old devices in Staff (/staff). Owners reset their own PIN anytime at /forgot-password."}
              </p>
            </div>
          </div>
        </section>

        {/* Helpful Resources Links */}
        <section className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-[#E5E7EB]">
          <Link
            to="/docs"
            className="p-4 rounded-xl border border-[#E5E7EB] bg-white hover:bg-[#FAFAFA] transition-colors block text-xs space-y-1"
          >
            <div className="font-semibold text-[#0F172A]">{t("WEB-296" as CatalogueId)}</div>
            <p className="text-[#6B7280]">{t("WEB-297" as CatalogueId)}</p>
          </Link>

          <Link
            to="/delete-account"
            className="p-4 rounded-xl border border-[#E5E7EB] bg-white hover:bg-[#FAFAFA] transition-colors block text-xs space-y-1"
          >
            <div className="font-semibold text-[#0F172A]">{t("WEB-298" as CatalogueId)}</div>
            <p className="text-[#6B7280]">{t("WEB-299" as CatalogueId)}</p>
          </Link>

          <Link
            to="/terms"
            className="p-4 rounded-xl border border-[#E5E7EB] bg-white hover:bg-[#FAFAFA] transition-colors block text-xs space-y-1"
          >
            <div className="font-semibold text-[#0F172A]">{t("MISC-010" as CatalogueId)}</div>
            <p className="text-[#6B7280]">{t("WEB-301" as CatalogueId)}</p>
          </Link>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-[#E5E7EB] bg-white py-8 px-4 sm:px-6">
        <div className="max-w-5xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#6B7280]">
          <div>© {new Date().getFullYear()} {COMPANY.legalName}. {t("WEB-302" as CatalogueId)}</div>
          <div className="flex gap-4">
            <Link to="/privacy" className="hover:text-[#0F172A]">{t("MISC-011" as CatalogueId)}</Link>
            <Link to="/terms" className="hover:text-[#0F172A]">{t("MISC-010" as CatalogueId)}</Link>
            <Link to="/delete-account" className="hover:text-[#0F172A]">{t("WEB-304" as CatalogueId)}</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
