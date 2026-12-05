import { FileText, Share2, X } from "lucide-react";
import { WhatsAppIcon } from "@/components/icons/MessagingIcons";
import type { ReminderStatus } from "@/lib/whatsappReminder";
import { cn } from "@/lib/utils";
import { ui } from "@/lib/uiLang";
import { useAppLanguage } from "@/i18n/useAppLanguage";

type Props = {
  status: ReminderStatus;
  errorMessage?: string | null;
  customerName?: string | null;
  onShareAgain?: () => void;
  onOpenPdf?: () => void;
  onClose: () => void;
};

function statusCopy(status: Exclude<ReminderStatus, "idle" | "done">): { title: string; detail: string } {
  switch (status) {
    case "preparing":
      return {
        title: ui("Turimo gutegura PDF…", "Preparing customer statement…"),
        detail: ui("Turimo gutegura PDF n'ubutumwa.", "Building the PDF and the message."),
      };
    case "opening":
      return {
        title: ui("Turafungura WhatsApp…", "Opening WhatsApp…"),
        detail: ui("Hitamo WhatsApp hanyuma kanda Send.", "Choose WhatsApp, then tap Send."),
      };
    case "fallback":
      return {
        title: ui("Ohereza PDF kuri WhatsApp", "Send PDF to Client"),
        detail: ui(
          "WhatsApp ntishoboye gufunguka ku buryo buziguye. Kanda hasi wohereze PDF n'ubutumwa.",
          "WhatsApp could not open directly. Tap below to send the PDF and message."
        ),
      };
    default:
      return {
        title: ui("Ntibashoboye kohereza", "Could not send"),
        detail: ui("Ongera ugerageze cyangwa fungura PDF.", "Try again or open the PDF."),
      };
  }
}

export function WhatsAppReminderOverlay({
  status,
  errorMessage,
  customerName,
  onShareAgain,
  onOpenPdf,
  onClose,
}: Props) {
  useAppLanguage();
  if (status === "idle" || status === "done") return null;

  const copy = statusCopy(status);
  const busy = status === "preparing" || status === "opening";

  return (
    <div className="fixed inset-0 z-[120] sella-overlay flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="sella-sheet-glass w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl">
        <div className="relative px-5 pt-5 pb-4 text-white overflow-hidden">
          <div
            aria-hidden
            className="absolute inset-0 bg-gradient-to-br from-[#1ebe57] via-[#25D366] to-[#128C7E]"
          />
          <div
            aria-hidden
            className="absolute inset-0 bg-gradient-to-br from-white/20 via-transparent to-white/5"
          />
          {!busy && (
            <button
              type="button"
              onClick={onClose}
              className="sella-modal-close absolute top-2 right-2 z-20 !border-white/30 !bg-white/20 text-white backdrop-blur-md"
              aria-label={ui("Funga", "Close")}
            >
              <X size={20} />
            </button>
          )}
          <div className="relative z-10 flex items-center gap-3">
            <span className="w-14 h-14 rounded-[16px] bg-white/20 border border-white/25 flex items-center justify-center backdrop-blur-md">
              <WhatsAppIcon size={28} className="text-white" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-medium text-white/80">
                {ui("Ikibutsa cya WhatsApp", "WhatsApp Reminder")}
              </p>
              <h2 className="text-lg font-bold leading-snug pr-10">
                {copy.title}
              </h2>
              {customerName ? (
                <p className="text-sm text-white/90 truncate mt-0.5">
                  {customerName}
                </p>
              ) : null}
            </div>
          </div>
        </div>

        <div className="relative z-10 px-5 pt-5 space-y-4 sella-safe-pad-bottom">
          <p className="text-sm text-muted-foreground leading-relaxed">
            {errorMessage || copy.detail}
          </p>

          {busy && (
            <div className="flex items-center gap-3 rounded-2xl bg-card/70 border border-border px-4 py-3 backdrop-blur-sm">
              <span className="w-5 h-5 rounded-full border-2 border-[#25D366] border-t-transparent animate-spin shrink-0" />
              <span className="text-sm font-semibold text-foreground">
                {statusCopy(status).title}
              </span>
            </div>
          )}

          {(status === "fallback" || status === "error") && (
            <div className="space-y-2.5">
              {onShareAgain && (
                <button
                  type="button"
                  onClick={onShareAgain}
                  className="w-full min-h-12 rounded-xl bg-[#25D366] text-white text-sm font-semibold flex items-center justify-center gap-2 shadow-[0_10px_24px_rgba(37,211,102,0.28)] border border-white/25 active:scale-[0.98]"
                >
                  <Share2 size={20} />
                  {ui("Ohereza PDF kuri WhatsApp", "Send PDF to Client")}
                </button>
              )}
              {onOpenPdf && (
                <button
                  type="button"
                  onClick={onOpenPdf}
                  className={cn(
                    "sella-btn-glass w-full min-h-12 rounded-xl text-sm"
                  )}
                >
                  <FileText size={18} />
                  {ui("Fungura PDF", "Open PDF")}
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="w-full min-h-11 rounded-xl text-muted-foreground text-sm font-semibold"
              >
                {ui("Funga", "Close")}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
