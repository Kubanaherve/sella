import { describe, expect, it } from "vitest";
import { ideniMessage, smsLink, whatsAppLink } from "@/lib/ideniMessage";

describe("Ideni message", () => {
  const base = {
    shopName: "Test Duka",
    customerName: "Aline Mukamana",
    lines: [
      { name: "Bread", quantity: 1 },
      { name: "Fanta 50 cl", quantity: 2 },
    ],
    total: 2400,
    paid: 0,
    owed: 2400,
  };

  it("says what was taken and what is owed, in Kinyarwanda and English", () => {
    const rw = ideniMessage({ ...base, lang: "rw" });
    expect(rw).toContain("Muraho Aline");
    expect(rw).toContain("Bread, Fanta 50 cl ×2");
    expect(rw).toContain("Ideni: 2,400 FRW");
    const en = ideniMessage({ ...base, lang: "en" });
    expect(en).toContain("Hello Aline");
    expect(en).toContain("Balance owed: 2,400 FRW");
    expect(en).not.toContain("paid");
  });

  it("mentions a part payment", () => {
    const en = ideniMessage({ ...base, paid: 400, owed: 2000, lang: "en" });
    expect(en).toContain("Total 2,400 FRW, paid 400 FRW.");
    expect(en).toContain("Balance owed: 2,000 FRW");
  });

  it("builds WhatsApp and SMS links for a Rwandan number", () => {
    expect(whatsAppLink("0788 123 456", "Hi")).toBe("https://wa.me/250788123456?text=Hi");
    expect(smsLink("0788 123 456", "Hi there")).toBe("sms:0788123456?body=Hi%20there");
  });
});
