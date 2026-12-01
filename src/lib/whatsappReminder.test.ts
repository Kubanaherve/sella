import { describe, expect, it } from "vitest";
import { debtWhatsAppMessage, orderPreparingMessage, shopInquiryMessage } from "@/i18n/customerMessages";
import { buildWhatsAppReceiptMessage, type ReceiptData } from "@/lib/receipt";
import { validateCustomerPhone } from "@/lib/whatsappReminder";

const SHOP = "SELLA DEMO HARDWARE & GENERAL STORE";
const OTHER = "Nyiramana Chantal";

describe("validateCustomerPhone", () => {
  it("rejects missing phone", () => {
    const r = validateCustomerPhone(null);
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/nta numero/i);
  });

  it("accepts Rwandan local format", () => {
    const r = validateCustomerPhone("0781234567");
    expect(r.ok).toBe(true);
    expect(r.e164).toBe("+250781234567");
    expect(r.waDigits).toBe("250781234567");
  });

  it("accepts +250 format", () => {
    const r = validateCustomerPhone("+250 788 123 456");
    expect(r.ok).toBe(true);
    expect(r.waDigits).toBe("250788123456");
  });

  it("rejects incomplete Rwanda numbers", () => {
    const r = validateCustomerPhone("07812");
    expect(r.ok).toBe(false);
  });

  it("rejects overlong local numbers instead of truncating into collisions", () => {
    const r = validateCustomerPhone("07881111001");
    expect(r.ok).toBe(false);
  });
});

describe("WhatsApp message generation", () => {
  const cases = [
    { language: "rw" as const, amount: 80000, name: "Mukamana Aline" },
    { language: "en" as const, amount: 20000, name: "Habimana Jean" },
    { language: "fr" as const, amount: 15000, name: "Uwase Claire" },
    { language: "sw" as const, amount: 25000, name: "Niyonsenga Eric" },
    { language: "rn" as const, amount: 4500, name: "Ingabire Diane" },
    { language: "lg" as const, amount: 1000, name: "Mugisha Patrick" },
    { language: "es" as const, amount: 500, name: "Keza Amina" },
    { language: "pt" as const, amount: 3500, name: "Bizimana Olivier" },
    { language: "ar" as const, amount: 12500, name: "Uwimana Sandrine" },
    { language: "zh" as const, amount: 48000, name: "Ndayishimiye Felix" },
  ];

  it.each(cases)("includes the shop, customer, and $amount RWF in $language", ({ language, amount, name }) => {
    const message = debtWhatsAppMessage({
      itemsParen: "(Cement 50kg: 2 )",
      shopName: SHOP,
      payPhone: "+250700000101",
      customerName: name,
      amount,
      currency: "RWF",
      language,
    });
    expect(message).toContain(SHOP);
    expect(message).toContain(name);
    expect(message).toContain(amount.toLocaleString("en-US"));
    expect(message).toContain("RWF");
    expect(message).toContain("+250700000101");
    expect(message).not.toContain(OTHER);
  });

  it("shows partial payment and due day in the reminder", () => {
    const message = debtWhatsAppMessage({
      itemsParen: "(Cement 50kg: 2 )",
      shopName: SHOP,
      payPhone: "+250700000101",
      customerName: "Mukamana Aline",
      amount: 30000,
      paidAmount: 20000,
      dueDate: "Monday, 30 Nov 2026",
      currency: "RWF",
      language: "en",
    });
    expect(message).toContain("Already paid: 20,000 RWF");
    expect(message).toContain("Outstanding balance: 30,000 RWF");
    expect(message).toContain("Due day: Monday, 30 Nov 2026");
  });

  it("encodes a click-to-chat link without sending it", () => {
    const message = debtWhatsAppMessage({
      itemsParen: "(Soap: 1 )",
      shopName: SHOP,
      payPhone: "+250700000101",
      customerName: "Mukamana Aline",
      amount: 80000,
      currency: "RWF",
      language: "en",
    });
    const url = new URL(`https://wa.me/250700000101?text=${encodeURIComponent(message)}`);
    expect(url.hostname).toBe("wa.me");
    expect(url.pathname).toBe("/250700000101");
    const text = url.searchParams.get("text") || "";
    expect(text).toContain("Outstanding balance: 80,000 RWF");
    expect(text).toContain("Mukamana Aline");
    expect(text).not.toContain(OTHER);
  });

  it("builds order and storefront messages with the right names", () => {
    expect(orderPreparingMessage("Mukamana Aline", "ORD-1001", "en")).toContain("ORD-1001");
    expect(orderPreparingMessage("Mukamana Aline", "ORD-1001", "rw")).toContain("Mukamana Aline");
    expect(shopInquiryMessage(SHOP, "en")).toContain(SHOP);
    expect(shopInquiryMessage(SHOP, "rw")).toContain("Sella");
    expect(shopInquiryMessage(SHOP, "en")).not.toContain(OTHER);
  });

  it("keeps a second customer's balance out of the first message", () => {
    const first = debtWhatsAppMessage({
      itemsParen: "(Rice: 5 )",
      shopName: SHOP,
      payPhone: "+250700000101",
      customerName: "Mukamana Aline",
      amount: 11000,
      currency: "RWF",
      language: "rw",
    });
    const second = debtWhatsAppMessage({
      itemsParen: "(Sugar: 2 )",
      shopName: SHOP,
      payPhone: "+250700000101",
      customerName: OTHER,
      amount: 3600,
      currency: "RWF",
      language: "rw",
    });
    expect(first).toContain("11,000 RWF");
    expect(first).not.toContain(OTHER);
    expect(first).not.toContain("3,600");
    expect(second).toContain(OTHER);
    expect(second).toContain("3,600 RWF");
    expect(second).not.toContain("Mukamana Aline");
  });

  const receipts: Array<{ label: string; data: ReceiptData; expectText: string }> = [
    {
      label: "cash receipt",
      expectText: "Laundry soap",
      data: {
        shopName: SHOP,
        receiptNumber: "R-CASH1",
        createdAt: "2026-11-27T10:00:00.000Z",
        customerName: "Habimana Jean de Dieu",
        lines: [{ name: "Laundry soap", quantity: 1, unitPrice: 1000 }],
        total: 1000,
        paid: 1000,
        remaining: 0,
        payments: [{ method: "cash", amount: 1000 }],
        paymentStatus: "paid",
      },
    },
    {
      label: "credit receipt",
      expectText: "None yet (credit)",
      data: {
        shopName: SHOP,
        receiptNumber: "R-CREDIT",
        createdAt: "2026-11-22T10:00:00.000Z",
        customerName: "Mukamana Aline",
        lines: [{ name: "Cement 50kg", quantity: 2, unitPrice: 14000 }],
        total: 80000,
        paid: 0,
        remaining: 80000,
        payments: [],
        paymentStatus: "credit",
      },
    },
    {
      label: "partial receipt",
      expectText: "MTN MoMo",
      data: {
        shopName: SHOP,
        receiptNumber: "R-PART",
        createdAt: "2026-11-27T10:00:00.000Z",
        customerName: "Uwase Claire",
        lines: [{ name: "Rice", quantity: 5, unitPrice: 2200 }],
        total: 11000,
        paid: 5000,
        remaining: 6000,
        payments: [{ method: "momo", amount: 5000 }],
        paymentStatus: "partial",
      },
    },
    {
      label: "discount receipt",
      expectText: "Change:",
      data: {
        shopName: SHOP,
        receiptNumber: "R-DISC",
        createdAt: "2026-11-27T10:00:00.000Z",
        customerName: "Ingabire Diane",
        lines: [{ name: "Sugar", quantity: 2, unitPrice: 1800 }],
        total: 2600,
        paid: 3000,
        remaining: 0,
        discountAmount: 1000,
        changeDue: 400,
        payments: [{ method: "cash", amount: 3000 }],
        paymentStatus: "paid",
      },
    },
  ];

  it.each(receipts)("builds a $label without another customer's name", ({ data, expectText }) => {
    const message = buildWhatsAppReceiptMessage(data);
    const url = new URL(`https://wa.me/250700001001?text=${encodeURIComponent(message)}`);
    expect(message).toContain(data.shopName);
    expect(message).toContain(data.customerName);
    expect(message).toContain(data.receiptNumber);
    expect(message).toContain(expectText);
    expect(message).not.toContain(OTHER);
    expect(url.searchParams.get("text")).toContain(data.receiptNumber);
  });
});
