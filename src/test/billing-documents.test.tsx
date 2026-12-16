import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildDocumentView,
  billingDocumentFileName,
  isPaid,
  paymentState,
  type BillingHistoryEntry,
} from "@/lib/billingDocuments";
import { buildBillingDocumentPdf } from "@/lib/billingDocumentPdf";
import { SubscriptionDocumentsSuccess } from "@/components/billing/SubscriptionDocumentsSuccess";
import { BillingDocumentsSection } from "@/components/billing/BillingDocumentsSection";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ROOT = path.resolve(__dirname, "../..");
const src = (p: string) => readFileSync(path.join(ROOT, p), "utf8");

function entry(over: Partial<BillingHistoryEntry> = {}): BillingHistoryEntry {
  return {
    paymentId: "a6000000-0000-4000-8000-000000000001",
    status: "completed",
    amount: 27000,
    currency: "RWF",
    planTier: "monthly",
    productPlan: "normal",
    paymentMethod: "momo_paypack",
    transactionReference: "PP-REF-123",
    createdAt: "2026-12-08T08:00:00Z",
    paidAt: "2026-12-08T08:01:00Z",
    invoiceNumber: "INV-2026-000007",
    receiptNumber: "RCT-2026-000007",
    issuedAt: "2026-12-08T08:01:00Z",
    periodStart: "2026-12-08T08:01:00Z",
    periodEnd: "2027-01-07T08:01:00Z",
    customer: { businessName: "Test Shop", ownerName: "Test Owner", phone: "+250780000001", email: "shop@test.local" },
    ...over,
  };
}

const pending = () =>
  entry({ status: "pending", invoiceNumber: null, receiptNumber: null, issuedAt: null, paidAt: null, periodStart: null, periodEnd: null });

describe("billing document content", () => {
  it("a pending or failed payment has no documents", () => {
    expect(isPaid(pending())).toBe(false);
    expect(paymentState(pending())).toBe("pending");
    expect(paymentState({ ...pending(), status: "rejected" })).toBe("failed");
    expect(() => buildDocumentView(pending(), "receipt", "en")).toThrow(/not been confirmed/);
  });

  it("the invoice shows its number, period, plan and paid total", () => {
    const v = buildDocumentView(entry(), "invoice", "en");
    expect(v.number).toBe("INV-2026-000007");
    expect(v.status).toEqual({ label: "Paid", tone: "paid" });
    const meta = Object.fromEntries(v.meta.map((m) => [m.label, m.value]));
    expect(meta["Invoice number"]).toBe("INV-2026-000007");
    expect(meta["Billing period"]).toBe("8 Dec 2026 – 7 Jan 2027");
    expect(meta["Receipt"]).toBe("RCT-2026-000007");
    expect(v.item.description).toBe("Sella Normal · monthly");
    expect(v.totals.find((t) => t.label === "Total")?.value).toBe("27,000 RWF");
    expect(v.to.name).toBe("Test Shop");
  });

  it("the seller details match the RDB certificate exactly, on invoices and receipts", () => {
    for (const kind of ["invoice", "receipt"] as const) {
      for (const lang of ["en", "rw"] as const) {
        const v = buildDocumentView(entry(), kind, lang);
        expect(v.from.name).toBe("KUBANA Friend TECHNOLOGIES LTD");
        expect(v.from.lines).toEqual([
          "TIN: 157374984",
          "P.O. Box 4062, Kigali, Rwanda, Kigarama, Nyagahinga, Rusororo, Gasabo, Umujyi wa Kigali, Rwanda",
          "Tel: +250796580545",
          "hervekubana.dev@gmail.com",
        ]);
        expect(v.footer.lines).toEqual([
          "KUBANA Friend TECHNOLOGIES LTD · TIN: 157374984",
          "P.O. Box 4062, Kigali, Rwanda, Kigarama, Nyagahinga, Rusororo, Gasabo, Umujyi wa Kigali, Rwanda",
          "Tel: +250796580545 · hervekubana.dev@gmail.com",
        ]);
      }
    }
  });

  it("the receipt shows the payment date, method, reference and amount received", () => {
    const v = buildDocumentView(entry(), "receipt", "en");
    const meta = Object.fromEntries(v.meta.map((m) => [m.label, m.value]));
    expect(v.number).toBe("RCT-2026-000007");
    expect(meta["Payment date"]).toBe("8 Dec 2026");
    expect(meta["Payment method"]).toBe("MTN MoMo");
    expect(meta["Transaction reference"]).toBe("PP-REF-123");
    expect(v.totals[0]).toMatchObject({ label: "Amount received", value: "27,000 RWF" });
  });

  it("a reversed payment keeps its numbers but never prints as paid", () => {
    const v = buildDocumentView(entry({ status: "rejected" }), "receipt", "en");
    expect(v.status.tone).toBe("void");
    expect(v.totals[0].value).toBe("0 RWF");
  });

  it("is in Kinyarwanda for Kinyarwanda users", () => {
    const v = buildDocumentView(entry({ planTier: "annual", productPlan: "pro" }), "invoice", "rw");
    expect(v.title).toBe("Fagitire");
    expect(v.item.description).toBe("Sella Pro · umwaka");
    expect(billingDocumentFileName(v)).toBe("sella-invoice-INV-2026-000007.pdf");
  });

  it("the PDF contains the server's document numbers and amount", async () => {
    const pdf = await buildBillingDocumentPdf(buildDocumentView(entry(), "receipt", "en"), { compress: false });
    const raw = pdf.output();
    expect(raw.startsWith("%PDF-")).toBe(true);
    expect(raw).toContain("RCT-2026-000007");
    expect(raw).toContain("INV-2026-000007");
    expect(raw).toContain("27,000 RWF");
    expect(raw).toContain("PP-REF-123");
    expect(raw).toContain("/Author (KUBANA Friend TECHNOLOGIES LTD)");
  });

  it("every invoice and receipt keeps the space for the RRA certification mark", async () => {
    for (const kind of ["invoice", "receipt"] as const) {
      for (const lang of ["en", "rw"] as const) {
        const v = buildDocumentView(entry(), kind, lang);
        expect(v.certification.label).toBe(lang === "rw" ? "Icyemezo cya RRA" : "RRA certification");
        const raw = (await buildBillingDocumentPdf(v, { compress: false })).output();
        expect(raw).toContain(lang === "rw" ? "ICYEMEZO CYA RRA" : "RRA CERTIFICATION");
        // The box is drawn dashed and stays empty: no EBM data is invented.
        expect(raw).toMatch(/\[[\d.]+ [\d.]+\] 0\.? d/);
        expect(raw).not.toMatch(/SDC ID:|MRC:|Receipt signature:/i);
      }
    }
  });

  it("uses the official logo image when it is available, and a text mark otherwise", async () => {
    const pixel =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";
    const withLogo = (await buildBillingDocumentPdf(buildDocumentView(entry(), "invoice", "en"), { logo: { dataUrl: pixel }, compress: false })).output();
    expect(withLogo).toContain("/Subtype /Image");
    const without = (await buildBillingDocumentPdf(buildDocumentView(entry(), "invoice", "en"), { compress: false })).output();
    expect(without).not.toContain("/Subtype /Image");
    expect(without).toContain("(Sella) Tj");
  });

  it("the invoice has a line-item table, totals and a zero balance once paid", () => {
    const v = buildDocumentView(entry(), "invoice", "en");
    expect(v.item).toMatchObject({ qty: "1", unitPrice: "27,000 RWF", amount: "27,000 RWF", period: "8 Dec 2026 – 7 Jan 2027" });
    expect(v.totals.map((t) => t.label)).toEqual(["Subtotal", "VAT", "Total", "Amount paid", "Balance due"]);
    expect(v.totals[v.totals.length - 1].value).toBe("0 RWF");
    expect(v.payment.rows.map((r) => r.label)).toEqual(["Paid on", "Method", "Reference", "Receipt"]);
    const reversed = buildDocumentView(entry({ status: "rejected" }), "invoice", "en");
    expect(reversed.totals.map((t) => t.label)).not.toContain("Balance due");
  });
});

let root: Root | null = null;
let host: HTMLDivElement | null = null;

async function render(node: React.ReactNode) {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root!.render(node));
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
  return host;
}

beforeEach(() => {
  localStorage.setItem("sella_app_language_v1", "en");
});

afterEach(() => {
  localStorage.removeItem("sella_app_language_v1");
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

const buttons = (el: HTMLElement) => Array.from(el.querySelectorAll("button")).map((b) => b.textContent?.trim());

describe("subscription success screen", () => {
  it("shows both documents and the four actions once the server confirmed the payment", async () => {
    const download = vi.fn(async () => "file.pdf");
    const onViewHistory = vi.fn();
    const el = await render(
      <SubscriptionDocumentsSuccess
        paymentId="p1"
        onViewHistory={onViewHistory}
        onDashboard={() => {}}
        loadEntry={async () => entry()}
        download={download}
      />
    );
    expect(el.querySelector('[aria-label="Invoice INV-2026-000007"]')).not.toBeNull();
    expect(el.querySelector('[aria-label="Payment receipt RCT-2026-000007"]')).not.toBeNull();
    const labels = buttons(el);
    expect(labels).toEqual(
      expect.arrayContaining([
        "Download invoice PDF",
        "Download receipt PDF",
        "View billing history",
        "Return to dashboard",
      ])
    );
    const invoiceBtn = Array.from(el.querySelectorAll("button")).find((b) => b.textContent?.includes("invoice PDF"))!;
    await act(async () => invoiceBtn.click());
    expect(download).toHaveBeenCalledWith(expect.objectContaining({ invoiceNumber: "INV-2026-000007" }), "invoice", "en");
    // Both papers show the official logo and the reserved RRA space.
    expect(Array.from(el.querySelectorAll("img")).map((i) => i.getAttribute("src"))).toEqual([
      "/brand/sella-brand/assets/sella-horizontal-glass-light.svg",
      "/brand/sella-brand/assets/sella-horizontal-glass-light.svg",
    ]);
    expect(el.querySelectorAll("[data-rra-certification]")).toHaveLength(2);
  });

  it("opens a paper full size when tapped", async () => {
    const el = await render(
      <SubscriptionDocumentsSuccess paymentId="p1" onViewHistory={() => {}} onDashboard={() => {}} loadEntry={async () => entry()} />
    );
    const open = el.querySelector<HTMLButtonElement>('button[aria-label="View Payment receipt RCT-2026-000007"]')!;
    expect(open).not.toBeNull();
    await act(async () => open.click());
    const dialog = document.body.querySelector('[role="dialog"]');
    expect(dialog?.querySelector('[aria-label="Payment receipt RCT-2026-000007"]')).not.toBeNull();
    expect(dialog?.textContent).toContain("Download receipt PDF");
  });

  it("shows no document while the payment is pending", async () => {
    const onConfirmed = vi.fn();
    const el = await render(
      <SubscriptionDocumentsSuccess
        paymentId="p1"
        onViewHistory={() => {}}
        onDashboard={() => {}}
        onConfirmed={onConfirmed}
        loadEntry={async () => pending()}
      />
    );
    expect(el.querySelector("article")).toBeNull();
    expect(el.textContent).toContain("Confirming your payment");
    expect(onConfirmed).not.toHaveBeenCalled();
  });

  it("tells the page once when the server confirms, so the history reloads", async () => {
    const onConfirmed = vi.fn();
    await render(
      <SubscriptionDocumentsSuccess
        paymentId="p1"
        onViewHistory={() => {}}
        onDashboard={() => {}}
        onConfirmed={onConfirmed}
        loadEntry={async () => entry()}
      />
    );
    expect(onConfirmed).toHaveBeenCalledTimes(1);
    expect(onConfirmed).toHaveBeenCalledWith(expect.objectContaining({ invoiceNumber: "INV-2026-000007" }));
  });

  it("shows no document for a failed payment or someone else's payment", async () => {
    let el = await render(
      <SubscriptionDocumentsSuccess
        paymentId="p1"
        onViewHistory={() => {}}
        onDashboard={() => {}}
        loadEntry={async () => ({ ...pending(), status: "rejected" })}
      />
    );
    expect(el.querySelector("article")).toBeNull();
    expect(el.textContent).toContain("no invoice or receipt was issued");
    act(() => root?.unmount());
    host?.remove();

    el = await render(
      <SubscriptionDocumentsSuccess paymentId="other" onViewHistory={() => {}} onDashboard={() => {}} loadEntry={async () => null} />
    );
    expect(el.querySelector("article")).toBeNull();
    expect(el.textContent).toContain("could not find this payment");
  });
});

describe("billing history", () => {
  it("offers invoice and receipt downloads only for confirmed payments, and filters by date", async () => {
    const loadHistory = vi.fn(async () => [entry(), { ...pending(), paymentId: "p2" }]);
    const el = await render(<BillingDocumentsSection loadHistory={loadHistory} />);
    expect(loadHistory).toHaveBeenCalledWith({ from: undefined, to: undefined });
    const items = el.querySelectorAll("li");
    expect(items).toHaveLength(2);
    expect(items[0].querySelectorAll("button")).toHaveLength(2);
    expect(items[0].textContent).toContain("INV-2026-000007");
    expect(items[0].textContent).toContain("Paid");
    expect(items[1].querySelectorAll("button")).toHaveLength(0);
    expect(items[1].textContent).toContain("Pending");

    const fromInput = el.querySelector<HTMLInputElement>("#billing-from")!;
    expect(el.querySelector('label[for="billing-from"]')?.textContent).toContain("From");
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
      setter.call(fromInput, "2026-12-01");
      fromInput.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(loadHistory).toHaveBeenLastCalledWith({ from: "2026-12-01", to: undefined });
  });

  it("keeps the newest filter's answer when an older request finishes last", async () => {
    // First answer (no filter) is slow; the filtered one comes back first.
    let finishSlow: (rows: BillingHistoryEntry[]) => void = () => {};
    const loadHistory = vi
      .fn()
      .mockImplementationOnce(() => new Promise<BillingHistoryEntry[]>((r) => (finishSlow = r)))
      .mockImplementation(async () => []);
    const el = await render(<BillingDocumentsSection loadHistory={loadHistory} />);
    const fromInput = el.querySelector<HTMLInputElement>("#billing-from")!;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
      setter.call(fromInput, "2027-01-01");
      fromInput.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(el.textContent).toContain("No payments in this period");
    await act(async () => finishSlow([entry()]));
    expect(el.querySelectorAll("li")).toHaveLength(0);
    expect(el.textContent).toContain("No payments in this period");
  });
});

describe("no fake confirmations, no paid delivery", () => {
  it("checkout no longer shows a confirmed payment without the server", () => {
    const s = src("src/components/payments/WebMomoCheckout.tsx");
    expect(s).not.toContain("MTN-SANDBOX-");
    expect(s).toContain("/billing?paid=");
  });

  it("documents are drawn in the browser, not emailed", () => {
    const s = src("src/lib/billingDocumentPdf.ts") + src("src/components/billing/SubscriptionDocumentsSuccess.tsx");
    expect(s).not.toMatch(/resend|send-email|functions\.invoke/i);
  });

  it("numbers come from the database trigger and shops can only edit the proof image", () => {
    const sql = src("supabase/migrations/20261208130000_billing_documents.sql");
    expect(sql).toContain("CREATE TRIGGER subscription_payments_guard");
    expect(sql).toContain("Only the proof of payment can be changed");
    expect(sql).toMatch(/WHERE sp\.user_id = auth\.uid\(\)/);
  });

  it("PIN reset codes are only sent to an email or phone on an account", () => {
    const email = src("supabase/functions/send-email-otp/index.ts");
    const wa = src("supabase/functions/send-whatsapp-otp/index.ts");
    expect(email).toMatch(/purpose === "reset_pin"[\s\S]{0,200}email_normalized/);
    expect(wa).toMatch(/purpose === "reset_pin"[\s\S]{0,200}phone_normalized/);
  });
});
