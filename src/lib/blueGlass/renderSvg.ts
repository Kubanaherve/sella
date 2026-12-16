import { BLUE_GLASS_BACK, BLUE_GLASS_TAGLINE } from "@/lib/blueGlass/assets";
import type { PdfBrandingParts } from "@/lib/receiptBranding";
import { stampPdfHeight, stampPdfMarkup } from "@/lib/receiptStamp";
import { BRAND } from "@/lib/brand";

const LEFT = 47;
const RIGHT = 507;

export type BlueGlassBadge = "Paid" | "Partial" | "Unpaid" | "Received" | "Open debt";

export type BlueGlassInvoiceInput = {
  id: string;
  date: string;
  due: string;
  customer: string;
  email?: string;
  phone?: string;
  address?: string;
  currency: string;
  discount?: number;
  taxRate?: number;
  taxAmount?: number;
  paid: number;
  items: { description: string; qty: number; unit: number }[];
  note: string[];
  contacts: string[];
};

export type BlueGlassReceiptInput = {
  shop: string;
  customer: string;
  address?: string;
  date: string;
  id: string;
  invoice: string;
  method: string;
  ref: string;
  currency: string;
  previousBalance: number;
  payment: number;
  contacts: string[];
  /** Sella Pro: custom header, footer, and company stamp. */
  branding?: PdfBrandingParts | null;
};

export type BlueGlassStatementInput = {
  shop: string;
  id: string;
  asOf: string;
  date: string;
  currency: string;
  rows: { name: string; due: string; original: number; paid: number }[];
  contacts?: string[];
};

function esc(x: string | number): string {
  return String(x).replace(
    /[<>&"']/g,
    (ch) =>
      ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[
        ch
      ] as string
  );
}

function money(v: number, cur: string): string {
  if (cur === "RWF") return new Intl.NumberFormat("en-US").format(Math.round(v));
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: cur,
    }).format(v);
  } catch {
    return `${v} ${cur}`;
  }
}

function text(
  x: number,
  y: number,
  v: string | number,
  size = 12,
  opt: {
    color?: string;
    bold?: boolean;
    align?: "start" | "middle" | "end";
  } = {}
): string {
  return `<text x="${x}" y="${y}" font-family="Outfit,Sora,system-ui,sans-serif" font-size="${size}" fill="${opt.color || "#10156c"}" font-weight="${opt.bold ? "700" : "500"}" letter-spacing="${opt.bold ? "-0.02em" : "-0.01em"}" text-anchor="${opt.align || "start"}">${esc(v)}</text>`;
}

function line(
  x: number,
  y: number,
  r: number,
  b: number,
  colour = "#a3b6ec",
  w = 0.7
): string {
  return `<path d="M${x} ${y} L${r} ${b}" fill="none" stroke="${colour}" stroke-width="${w}"/>`;
}

/** Handwritten glass-bold Sella script (cyan → electric → navy). */
function mark(x: number, y: number, w: number, wordmarkHref: string): string {
  const h = w * 0.4;
  return `<image href="${wordmarkHref}" xlink:href="${wordmarkHref}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="xMinYMid meet"/>`;
}

function icon(x: number, y: number, w: number, iconHref: string, clipId: string): string {
  return `<svg x="${x}" y="${y}" width="${w}" height="${w}" viewBox="0 0 100 100"><defs><clipPath id="${clipId}"><rect width="100" height="100" rx="21"/></clipPath></defs><g clip-path="url(#${clipId})"><image href="${iconHref}" xlink:href="${iconHref}" x="-8.4" y="-6.9" width="116.5" height="116.5"/></g><rect x=".5" y=".5" width="99" height="99" rx="21" fill="none" stroke="#fbfaff"/></svg>`;
}

function statusTone(badge: BlueGlassBadge): {
  fill: string;
  stroke: string;
  color: string;
  width: number;
  x: number;
} {
  if (badge === "Paid" || badge === "Received") {
    return {
      fill: "url(#status)",
      stroke: "#f5faff",
      color: "#31953c",
      width: 93,
      x: 414,
    };
  }
  if (badge === "Partial") {
    return {
      fill: "url(#statusAmber)",
      stroke: "#fef3c7",
      color: "#b45309",
      width: 102,
      x: 405,
    };
  }
  if (badge === "Unpaid" || badge === "Open debt") {
    return {
      fill: "url(#statusRed)",
      stroke: "#fecaca",
      color: "#b91c1c",
      width: 102,
      x: 405,
    };
  }
  return {
    fill: "url(#status)",
    stroke: "#f5faff",
    color: BRAND.colors.blueDeep,
    width: 93,
    x: 414,
  };
}

function top(
  meta: string[],
  recipientLabel: string,
  details: string[],
  badge: BlueGlassBadge,
  iconHref: string,
  wordmarkHref: string,
  clipPrefix: string
): string {
  const [first, ...rest] = details;
  const paidish = badge === "Paid" || badge === "Received";
  const tone = statusTone(badge);
  const labelX = paidish
    ? badge === "Paid"
      ? 461
      : 453
    : tone.x + 34;
  return (
    icon(48, 47, 81, iconHref, `${clipPrefix}topIcon`) +
    mark(142, 58, 118, wordmarkHref) +
    text(147, 113, BLUE_GLASS_TAGLINE, 11.1, { color: "#1a4fbf" }) +
    line(366.5, 71, 366.5, 117, "#3b6fe8", 1) +
    meta.map((s, i) => text(385, 83 + 16 * i, s, 11.5, { color: BRAND.colors.blueDeep })).join("") +
    text(LEFT, 175, recipientLabel, 11.6, { color: "#4c5794" }) +
    text(LEFT, 195, first, 15.1, { bold: true, color: "#0a1f6c" }) +
    rest.map((s, i) => text(LEFT, 212 + i * 15.5, s, 12, { color: "#1d327b" })).join("") +
    `<rect x="${tone.x}" y="171" width="${tone.width}" height="42" rx="21" fill="${tone.fill}" stroke="${tone.stroke}"/>` +
    (paidish
      ? `<circle cx="441" cy="192" r="8.3" fill="url(#green)"/><path d="m437.1 192.1 2.8 2.8 5-5.6" fill="none" stroke="white" stroke-width="1.5"/>`
      : badge === "Unpaid" || badge === "Open debt"
        ? `<circle cx="${tone.x + 18}" cy="192" r="8.3" fill="#dc2626"/><path d="M${tone.x + 15} 192h6" fill="none" stroke="white" stroke-width="1.6" stroke-linecap="round"/>`
        : badge === "Partial"
          ? `<circle cx="${tone.x + 18}" cy="192" r="8.3" fill="#d97706"/><path d="M${tone.x + 18} 187.5v5.5l3.2 2" fill="none" stroke="white" stroke-width="1.5" stroke-linecap="round"/>`
          : "") +
    text(labelX, 197, badge, badge === "Paid" ? 15 : 11, {
      color: tone.color,
      align: "start",
      bold: true,
    })
  );
}

function grid(
  head: string[],
  rows: (string | number)[][],
  xs: number[],
  align: ("start" | "middle" | "end")[]
): string {
  let out = line(LEFT, 259, RIGHT, 259, "#a0b4ff", 0.8);
  head.forEach((h, j) => {
    out += text(xs[j], 285, h, 12, {
      bold: true,
      align: align[j],
      color: j === 0 ? "#11196e" : "#304997",
    });
  });
  out += line(34, 300, 522, 300, "#c7d4f9", 0.7);
  rows.forEach((r, i) => {
    const y = 322 + 30 * i;
    r.forEach((v, j) => {
      out += text(xs[j], y, v, 12, { align: align[j] });
    });
    out += line(LEFT, y + 11, 522, y + 11, "#d1daf4", 0.65);
  });
  return out;
}

function totals(
  y: number,
  rows: [string, string][],
  label: string,
  value: string,
  tone: "default" | "unpaid" | "partial" | "paid" = "default"
): string {
  let out = "";
  let yy = y;
  for (const [name, v] of rows) {
    const accent =
      name === "Still owed" || name === "Remaining"
        ? { color: "#b91c1c", bold: true as const }
        : name === "Paid so far" || name === "Already paid"
          ? { color: "#b45309", bold: true as const }
          : {};
    out +=
      text(327, yy, name, 12, accent) +
      text(506, yy, v, 12, { align: "end", ...accent });
    yy += 21;
  }
  const boxY = yy - 12;
  const fill =
    tone === "unpaid"
      ? "url(#pillRed)"
      : tone === "partial"
        ? "url(#pillAmber)"
        : "url(#pill)";
  const stroke =
    tone === "unpaid" ? "#fecaca" : tone === "partial" ? "#fde68a" : "#fafaff";
  const labelColor =
    tone === "unpaid" ? "#7f1d1d" : tone === "partial" ? "#78350f" : "#10156c";
  return (
    out +
    `<rect x="313.5" y="${boxY}" width="207" height="39" rx="11" fill="${fill}" stroke="${stroke}"/>` +
    text(328, boxY + 25, label, 16, { bold: true, color: labelColor }) +
    text(506, boxY + 25, value, 16, {
      bold: true,
      align: "end",
      color: labelColor,
    })
  );
}

function note(label: string, lines: string[], y = 510): string {
  return (
    `<rect x="47" y="${y - 15}" width="20" height="21" rx="4.5" fill="url(#info)" stroke="#eef7ff"/><circle cx="57" cy="${y - 5}" r="5.1" fill="#dce8ff"/>` +
    text(57, y - 2, "i", 8, { bold: true, align: "middle", color: "#5374de" }) +
    text(77, y, label, 13, { bold: true, color: "#264bc5" }) +
    lines.map((s, i) => text(77, y + 19 + i * 15, s, 10, { color: "#1d327b" })).join("")
  );
}

const globe = `<g stroke="#4169e9" fill="none" stroke-width=".9"><circle r="5"/><ellipse rx="2.5" ry="5"/><path d="M-4.6 -2H4.6M-4.6 2H4.6M-5 0H5"/></g>`;
const mail = `<g stroke="#4169e9" fill="none" stroke-width="1"><rect x="-5" y="-3.5" width="10" height="7" rx=".4"/><path d="m-5 -3.4 5 3.9 5-3.9"/></g>`;

function glyphWidth(ch: string, size: number): number {
  if (ch === " " || ".,:;|".includes(ch)) return size * 0.28;
  if ("iljtfI1".includes(ch)) return size * 0.34;
  if ("mwMW@%".includes(ch)) return size * 0.84;
  if (ch === "+") return size * 0.62;
  return size * 0.56;
}

function textWidth(value: string, size: number): number {
  let width = 0;
  for (const ch of value) width += glyphWidth(ch, size);
  return width;
}

function fitLabel(value: string, size: number, max: number): string {
  if (textWidth(value, size) <= max) return value;
  const ellipsis = "…";
  let out = "";
  for (const ch of value) {
    if (textWidth(out + ch + ellipsis, size) > max) break;
    out += ch;
  }
  return `${out || value.slice(0, 1)}${ellipsis}`;
}

function foot(
  contacts: string[],
  iconHref: string,
  wordmarkHref: string,
  clipPrefix: string,
  invoice = false
): string {
  let out = line(47, 581.5, 519, 581.5, "#3b6fe8", 0.95);
  if (invoice) {
    const size = 8.4;
    const logoLeft = 408;
    const site = contacts[0] || "";
    const email = contacts[1] || "";
    const phone = contacts[2] || "";
    const phoneWidth = textWidth(phone, size);
    const siteWidth = textWidth(site, size);
    const reserved =
      56 + 12 + siteWidth + 22 + 12 + 22 + phoneWidth;
    const emailRoom = Math.max(36, logoLeft - reserved - 8);
    const emailLabel = fitLabel(email, size, emailRoom);
    let cursor = 56;
    const chunks: string[] = [];
    const addIcon = (svg: string) => {
      chunks.push(`<g transform="translate(${cursor} 620)">${svg}</g>`);
      cursor += 12;
    };
    const addLabel = (value: string) => {
      chunks.push(text(cursor, 624, value, size, { color: BRAND.colors.blueDeep }));
      cursor += textWidth(value, size);
    };
    const addDivider = () => {
      cursor += 10;
      chunks.push(line(cursor, 612, cursor, 628, BRAND.colors.blue, 0.9));
      cursor += 12;
    };
    addIcon(globe);
    addLabel(site);
    addDivider();
    addIcon(mail);
    addLabel(emailLabel);
    addDivider();
    addLabel(phone);
    out += chunks.join("");
  } else {
    out += text(48, 624, contacts.filter(Boolean).join("   ·   "), 9, {
      color: BRAND.colors.blueDeep,
    });
  }
  return (
    out +
    icon(418, 602, 34, iconHref, `${clipPrefix}footIcon`) +
    mark(456, 604, 62, wordmarkHref)
  );
}

function page(body: string, id: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="558" height="678" viewBox="0 0 558 678">${BLUE_GLASS_BACK}${body}</svg>`;
  return svg
    .replace(/id="([A-Za-z]+)"/g, (_, s: string) => `id="${id}${s}"`)
    .replace(/url\(#([A-Za-z]+)\)/g, (_, s: string) => `url(#${id}${s})`);
}

function invoiceBadge(d: BlueGlassInvoiceInput): BlueGlassBadge {
  const subtotal = d.items.reduce((s, l) => s + l.qty * l.unit, 0);
  const due = subtotal - (d.discount || 0) + (d.taxAmount || 0);
  if (d.paid >= due) return "Paid";
  if (d.paid > 0) return "Partial";
  return "Unpaid";
}

/** Build SVG page strings for an invoice (3 line-items per page). */
export function renderInvoiceSvgPages(
  d: BlueGlassInvoiceInput,
  iconHref: string,
  wordmarkHref: string
): string[] {
  const subtotal = d.items.reduce((s, l) => s + l.qty * l.unit, 0);
  const due = subtotal - (d.discount || 0) + (d.taxAmount || 0);
  const amt = (x: number) => money(x, d.currency);
  const sum: [string, string][] = [
    ["Subtotal", amt(subtotal)],
    ...((d.discount || 0) > 0 ? ([["Discount", amt(-(d.discount || 0))]] as [string, string][]) : []),
    [`Tax (${d.taxRate || 0}%)`, amt(d.taxAmount || 0)],
  ];
  const badge = invoiceBadge(d);
  const remaining = Math.max(0, due - d.paid);
  const moneyRows: [string, string][] = [...sum];
  if (badge === "Partial" || badge === "Unpaid") {
    moneyRows.push(["Already paid", amt(d.paid)]);
    moneyRows.push(["Still owed", amt(remaining)]);
  }
  const balanceTone =
    badge === "Unpaid" ? "unpaid" : badge === "Partial" ? "partial" : "paid";
  const balanceLabel =
    badge === "Paid" ? "Total" : badge === "Partial" ? "Still owed" : "Unpaid";
  const balanceValue = badge === "Paid" ? amt(due) : amt(remaining);
  const sections: string[] = [];
  const items = d.items.length ? d.items : [{ description: "—", qty: 0, unit: 0 }];
  for (let i = 0; i < items.length; i += 3) {
    const chunk = items.slice(i, i + 3);
    const last = i + 3 >= items.length;
    const clip = `inv${i}`;
    let body = top(
      [`Invoice #${d.id}`, `Date: ${d.date}`, `Due: ${d.due}`],
      "Bill To",
      [d.customer, d.email || d.phone || "", d.address || ""].filter(Boolean),
      badge,
      iconHref,
      wordmarkHref,
      clip
    );
    body += grid(
      ["Description", "Qty", "Unit Price", "Amount"],
      chunk.map((l) => [l.description, l.qty, amt(l.unit), amt(l.qty * l.unit)]),
      [47, 285, 372, 507],
      ["start", "middle", "middle", "end"]
    );
    if (last) {
      const totalsStart = Math.max(360, 421 - Math.max(0, moneyRows.length - 3) * 21);
      body += totals(totalsStart, moneyRows, balanceLabel, balanceValue, balanceTone);
      body += note("Note", d.note, Math.min(545, 510 + 21 * (moneyRows.length - 2)));
    } else {
      body += note("Continued", ["Additional items appear on the next page."]);
    }
    sections.push(body + foot(d.contacts, iconHref, wordmarkHref, clip, true));
  }
  return sections.map((body, i) => page(body, `g${i}`));
}

/** Pro header: tagline and TIN / address / phone under the customer block. */
function brandHeader(b?: PdfBrandingParts | null): string {
  if (!b || (!b.headline && !b.detail)) return "";
  let out = "";
  let y = b.headline && b.detail ? 233 : 238;
  if (b.headline) {
    out += text(LEFT, y, fitLabel(b.headline, 11.5, RIGHT - LEFT), 11.5, {
      bold: true,
      color: "#264bc5",
    });
    y += 14;
  }
  if (b.detail) {
    out += text(LEFT, y, fitLabel(b.detail, 10, RIGHT - LEFT), 10, { color: "#1d327b" });
  }
  return out;
}

/** Official stamp sits to the right of the footer note, clear of the totals box. */
function brandStamp(b?: PdfBrandingParts | null): string {
  if (!b?.stamp) return "";
  const width = b.stamp.shape === "circle" ? 92 : 124;
  const height = stampPdfHeight(b.stamp.shape, width);
  const x = RIGHT - width + (b.stamp.shape === "circle" ? 0 : 4);
  const y = 468 + (92 - Math.min(92, height)) / 2;
  return stampPdfMarkup(b.stamp, { x, y, width });
}

export function renderReceiptSvgPages(
  r: BlueGlassReceiptInput,
  iconHref: string,
  wordmarkHref: string
): string[] {
  const a = (v: number) => `${money(v, r.currency)} ${r.currency}`;
  const clip = "rc0";
  const body =
    top(
      [`Receipt #${r.id}`, `Date: ${r.date}`, `Invoice: ${r.invoice}`],
      "Received From",
      [r.customer, r.address || ""].filter(Boolean),
      "Received",
      iconHref,
      wordmarkHref,
      clip
    ) +
    grid(
      ["Reference", "Payment method", "Amount"],
      [[r.ref, r.method, a(r.payment)]],
      [47, 280, 507],
      ["start", "middle", "end"]
    ) +
    totals(
      392,
      [
        ["Previous balance", a(r.previousBalance)],
        ["This payment", a(r.payment)],
      ],
      "Balance",
      a(Math.max(0, r.previousBalance - r.payment))
    ) +
    brandHeader(r.branding) +
    note(
      "Payment received",
      r.branding?.footerLines.length
        ? r.branding.footerLines
        : [
            `Thank you for your payment to ${r.shop}.`,
            "Please keep this receipt for your records.",
          ]
    ) +
    brandStamp(r.branding) +
    foot(r.contacts, iconHref, wordmarkHref, clip, false);
  return [page(body, "g0")];
}

export function renderStatementSvgPages(
  s: BlueGlassStatementInput,
  iconHref: string,
  wordmarkHref: string
): string[] {
  const a = (v: number) => money(v, s.currency);
  const rows = s.rows
    .filter((r) => r.original > r.paid)
    .sort((x, y) => x.due.localeCompare(y.due));
  const list = rows.length ? rows : [];
  const sections: string[] = [];
  const pagesNeeded = Math.max(1, Math.ceil(Math.max(list.length, 1) / 3));
  for (let p = 0; p < pagesNeeded; p++) {
    const i = p * 3;
    const chunk = list.slice(i, i + 3);
    const last = p === pagesNeeded - 1;
    const clip = `st${p}`;
    let body = top(
      [`Statement #${s.id}`, `As of: ${s.date}`, `Currency: ${s.currency}`],
      "Prepared For",
      [s.shop, "Outstanding customer balances", "Internal shop copy"],
      "Open debt",
      iconHref,
      wordmarkHref,
      clip
    );
    body += grid(
      ["Customer", "Due date", "Paid", "Balance"],
      chunk.length
        ? chunk.map((r) => [
            r.name,
            r.due,
            a(r.paid),
            a(r.original - r.paid),
          ])
        : [["—", "—", a(0), a(0)]],
      [47, 268, 386, 507],
      ["start", "middle", "end", "end"]
    );
    if (last) {
      const orig = list.reduce((n, r) => n + r.original, 0);
      const paid = list.reduce((n, r) => n + r.paid, 0);
      const overdue = list
        .filter((r) => r.due < s.asOf)
        .reduce((n, r) => n + (r.original - r.paid), 0);
      body += totals(
        421,
        [
          ["Invoice totals", a(orig)],
          ["Payments received", a(paid)],
        ],
        "Balance due",
        a(orig - paid)
      );
      body += note("Collection note", [
        `Overdue balance as of ${s.date}: ${a(overdue)} ${s.currency}.`,
        "Balances are ordered by payment due date.",
      ]);
    }
    sections.push(
      body +
        foot(
          s.contacts || [s.shop, "Internal use"],
          iconHref,
          wordmarkHref,
          clip,
          false
        )
    );
  }
  return sections.map((body, i) => page(body, `g${i}`));
}
