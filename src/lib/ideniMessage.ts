import { phoneToWhatsAppDigits } from "@/lib/phone";

/**
 * The short message a shop sends after putting something on Ideni (credit):
 * what was taken, what is owed, and who to pay. No invoice, no PDF.
 */
export type IdeniMessageInput = {
  shopName: string;
  customerName: string;
  lines: { name: string; quantity: number }[];
  total: number;
  paid: number;
  owed: number;
  lang: "rw" | "en";
};

const money = (n: number) => `${Math.round(n).toLocaleString("en-US")} FRW`;

export function ideniMessage(m: IdeniMessageInput): string {
  const first = m.customerName.trim().split(/\s+/)[0] || m.customerName.trim();
  const items = m.lines
    .slice(0, 6)
    .map((l) => `${l.name}${l.quantity > 1 ? ` ×${l.quantity}` : ""}`)
    .join(", ");
  const more = m.lines.length > 6 ? (m.lang === "rw" ? ` n'ibindi ${m.lines.length - 6}` : ` and ${m.lines.length - 6} more`) : "";
  if (m.lang === "rw") {
    return [
      `Muraho ${first},`,
      `${m.shopName}: wafashe ${items}${more} ku ideni.`,
      m.paid > 0 ? `Igiteranyo ${money(m.total)}, wishyuye ${money(m.paid)}.` : null,
      `Ideni: ${money(m.owed)}.`,
      `Murakoze!`,
    ]
      .filter(Boolean)
      .join("\n");
  }
  return [
    `Hello ${first},`,
    `${m.shopName}: you took ${items}${more} on credit.`,
    m.paid > 0 ? `Total ${money(m.total)}, paid ${money(m.paid)}.` : null,
    `Balance owed: ${money(m.owed)}.`,
    `Thank you!`,
  ]
    .filter(Boolean)
    .join("\n");
}

export function whatsAppLink(phone: string, text: string): string {
  return `https://wa.me/${phoneToWhatsAppDigits(phone)}?text=${encodeURIComponent(text)}`;
}

export function smsLink(phone: string, text: string): string {
  const to = phone.replace(/[^\d+]/g, "");
  return `sms:${to}?body=${encodeURIComponent(text)}`;
}
