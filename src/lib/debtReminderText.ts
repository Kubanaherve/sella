import { calendarDateKeyInKigali } from "@/lib/dates";
import { MONTH_LABELS_RW } from "@/lib/kinyarwanda";

/**
 * Text for the 1-tap WhatsApp Ideni reminder on a debt card.
 * Natural Kinyarwanda or English. Always carries the exact unpaid balance,
 * the due context (due date, overdue days, or the day the credit started),
 * the shop name, and where to pay.
 */

export type ReminderLang = "rw" | "en";

export type DebtReminderInput = {
  language: string;
  customerName?: string | null;
  shopName: string;
  /** Exact unpaid balance in RWF. */
  amount: number;
  /** YYYY-MM-DD or ISO. */
  dueDate?: string | null;
  /** When the credit was given. Used when there is no due date. */
  createdAt?: string | null;
  payPhone?: string | null;
  now?: Date;
};

export function reminderLang(language: string): ReminderLang {
  return language === "rw" ? "rw" : "en";
}

export function formatReminderAmount(amount: number): string {
  return `${new Intl.NumberFormat("en-US").format(Math.round(amount))} RWF`;
}

function dayKey(value: string | Date | null | undefined): string {
  if (!value) return "";
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  return calendarDateKeyInKigali(value);
}

function keyToUtcDay(key: string): number {
  const [y, m, d] = key.split("-").map(Number);
  return Date.UTC(y, (m || 1) - 1, d || 1) / 86400000;
}

const EN_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function formatReminderDay(key: string, lang: ReminderLang): string {
  const [y, m, d] = key.split("-").map(Number);
  if (!y || !m || !d) return key;
  return lang === "rw"
    ? `${d} ${MONTH_LABELS_RW[m - 1]} ${y}`
    : `${d} ${EN_MONTHS[m - 1]} ${y}`;
}

export type DueContext =
  | { kind: "overdue"; days: number; date: string }
  | { kind: "due_today"; date: string }
  | { kind: "due_soon"; date: string }
  | { kind: "since"; date: string }
  | { kind: "none" };

export function dueContext(input: Pick<DebtReminderInput, "dueDate" | "createdAt" | "now" | "language">): DueContext {
  const lang = reminderLang(input.language);
  const todayKey = dayKey(input.now ?? new Date());
  const dueKey = dayKey(input.dueDate);
  if (dueKey && todayKey) {
    const diff = keyToUtcDay(todayKey) - keyToUtcDay(dueKey);
    const date = formatReminderDay(dueKey, lang);
    if (diff > 0) return { kind: "overdue", days: diff, date };
    if (diff === 0) return { kind: "due_today", date };
    return { kind: "due_soon", date };
  }
  const createdKey = dayKey(input.createdAt);
  if (createdKey) return { kind: "since", date: formatReminderDay(createdKey, lang) };
  return { kind: "none" };
}

export function buildDebtReminderText(input: DebtReminderInput): string {
  const lang = reminderLang(input.language);
  const amount = formatReminderAmount(input.amount);
  const name = (input.customerName || "").trim();
  const ctx = dueContext(input);
  const pay = (input.payPhone || "").trim();
  const hasPay = pay !== "" && pay !== "—";

  if (lang === "rw") {
    const hello = name ? `Muraho neza ${name},` : "Muraho neza,";
    const due =
      ctx.kind === "overdue"
        ? ` Ryagombaga kwishyurwa ku wa ${ctx.date} (hashize iminsi ${ctx.days}).`
        : ctx.kind === "due_today"
          ? ` Ugomba kuryishyura uyu munsi (${ctx.date}).`
          : ctx.kind === "due_soon"
            ? ` Ugomba kuryishyura bitarenze ${ctx.date}.`
            : ctx.kind === "since"
              ? ` Ryatangiye ku wa ${ctx.date}.`
              : "";
    return [
      `${hello} turi ${input.shopName}.`,
      `Turakwibutsa ko ufite Ideni rya ${amount} utarishyura.${due}`,
      hasPay ? `Ushobora kwishyura kuri ${pay}.` : "Ushobora kwishyura mu iduka cyangwa kuri MoMo.",
      "Murakoze cyane!",
    ].join("\n");
  }

  const hello = name ? `Hello ${name},` : "Hello,";
  const due =
    ctx.kind === "overdue"
      ? ` It was due on ${ctx.date} (${ctx.days} ${ctx.days === 1 ? "day" : "days"} ago).`
      : ctx.kind === "due_today"
        ? ` It is due today (${ctx.date}).`
        : ctx.kind === "due_soon"
          ? ` It is due by ${ctx.date}.`
          : ctx.kind === "since"
            ? ` It has been open since ${ctx.date}.`
            : "";
  return [
    `${hello} this is ${input.shopName}.`,
    `A friendly reminder that you have an unpaid Ideni (credit) balance of ${amount}.${due}`,
    hasPay ? `You can pay on ${pay}.` : "You can pay at the shop or on MoMo.",
    "Thank you very much!",
  ].join("\n");
}
