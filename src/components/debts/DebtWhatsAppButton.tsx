import { WhatsAppIcon } from "@/components/icons/MessagingIcons";
import { useAppLanguage } from "@/i18n/useAppLanguage";
import { buildDebtReminderText } from "@/lib/debtReminderText";
import { notify } from "@/lib/notify";
import { validateCustomerPhone } from "@/lib/whatsappReminder";
import { whatsAppChatUrl } from "@/lib/whatsappPdfShare";
import { ui } from "@/lib/uiLang";
import { cn } from "@/lib/utils";

type Props = {
  customerName: string | null;
  phone: string | null;
  /** Exact unpaid balance in RWF. */
  amount: number;
  dueDate: string | null;
  createdAt: string;
  shopName: string;
  payPhone: string;
  className?: string;
};

/**
 * 1-tap WhatsApp Ideni reminder for an unpaid debt card. It is a plain link, so
 * phones open WhatsApp with the message already typed and no popup can be blocked.
 */
export function DebtWhatsAppButton({
  customerName,
  phone,
  amount,
  dueDate,
  createdAt,
  shopName,
  payPhone,
  className,
}: Props) {
  const language = useAppLanguage();
  const label = ui("Ibutsa Ideni kuri WhatsApp", "WhatsApp Ideni reminder");
  const base = cn(
    "flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold transition-colors",
    "border-[#25D366]/40 bg-[#25D366]/10 text-[#0E7C4A] hover:bg-[#25D366]/20 dark:text-[#4ADE80]",
    className
  );
  const check = validateCustomerPhone(phone);

  if (!check.ok || amount <= 0) {
    return (
      <button
        type="button"
        className={cn(base, "opacity-60")}
        onClick={() =>
          notify.warning(
            amount <= 0
              ? ui("Nta deni risigaye.", "There is no balance left.")
              : ui(
                  "Ongeraho numero ya telefone y'umukiriya mbere yo kumwibutsa.",
                  "Add the customer's phone number before sending a reminder."
                )
          )
        }
      >
        <WhatsAppIcon size={18} className="shrink-0" />
        <span className="text-center leading-tight">{label}</span>
      </button>
    );
  }

  const text = buildDebtReminderText({
    language,
    customerName,
    shopName,
    amount,
    dueDate,
    createdAt,
    payPhone,
  });

  return (
    <a
      href={whatsAppChatUrl(phone, text)}
      target="_blank"
      rel="noopener noreferrer"
      className={base}
      aria-label={`${label}: ${customerName ?? ""}`}
    >
      <WhatsAppIcon size={18} className="shrink-0" />
      <span className="text-center leading-tight">{label}</span>
    </a>
  );
}
