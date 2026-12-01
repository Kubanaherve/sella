import { describe, expect, it } from "vitest";
import {
  renderInvoiceSvgPages,
  renderReceiptSvgPages,
  renderStatementSvgPages,
} from "@/lib/blueGlass/renderSvg";

const ICON =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const WORDMARK =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

describe("blue glass SVG docs", () => {
  it("embeds the glass handwritten Sella wordmark image", () => {
    const invoice = renderInvoiceSvgPages(
      {
        id: "INV-1",
        date: "Nov 12, 2026",
        due: "Nov 20, 2026",
        customer: "Aline Mukamana",
        phone: "0780000000",
        address: "Kigali, Rwanda",
        currency: "RWF",
        paid: 15000,
        items: [
          { description: "Chainette", qty: 2, unit: 25000 },
          { description: "Bracelet", qty: 1, unit: 10000 },
        ],
        note: ["Thank you for choosing Isoko rya Kacyiru.", "Pay to shop: 0781111111."],
        contacts: ["www.sella.app", "support@sella.app", "0781111111"],
      },
      ICON,
      WORDMARK
    );
    expect(invoice[0]).toContain(WORDMARK);
    expect(invoice[0]).toContain("Aline Mukamana");
    expect(invoice[0]).toContain("Partial");
    expect(invoice[0]).toContain("Already paid");
    expect(invoice[0]).toContain("Still owed");
    expect(invoice[0]).toContain("#b45309");
    expect(invoice[0]).toContain("statusAmber");
  });

  it("keeps a long shop email clear of the pay phone", () => {
    const email = "sella.demo.hardware@sella.test";
    const phone = "+250700000101";
    const [svg] = renderInvoiceSvgPages(
      {
        id: "INV-LONG",
        date: "Nov 22, 2026",
        due: "Dec 15, 2026",
        customer: "Mugisha Patrick",
        phone: "+250700001006",
        address: "Kigali, Rwanda",
        currency: "RWF",
        paid: 0,
        items: [{ description: "Switch socket", qty: 3, unit: 2500 }],
        note: ["Thank you.", "Pay to shop: +250700000101."],
        contacts: ["www.sella.app", email, phone],
      },
      ICON,
      WORDMARK
    );
    const nodes = [...svg.matchAll(/<text x="([\d.]+)"[^>]*>([^<]*)<\/text>/g)].map(
      (match) => ({ x: Number(match[1]), value: match[2] })
    );
    const emailNode = nodes.find((node) => node.value.includes("sella.demo"));
    const phoneNode = nodes.find((node) => node.value === phone);
    expect(emailNode).toBeTruthy();
    expect(phoneNode).toBeTruthy();
    expect(phoneNode!.x).toBeGreaterThan(emailNode!.x + 40);
    expect(phoneNode!.x).toBeLessThan(400);
    expect(svg).toContain("Unpaid");
    expect(svg).toContain("statusRed");
    expect(svg).toContain("pillRed");
    expect(svg).toContain("#b91c1c");
    expect(svg).toContain("Still owed");
  });

  it("renders receipt and statement with glass script mark", () => {
    const receipt = renderReceiptSvgPages(
      {
        shop: "Isoko rya Kacyiru",
        customer: "Aline Mukamana",
        address: "Kacyiru, Kigali",
        date: "Nov 12, 2026",
        id: "RC-1",
        invoice: "INV-1",
        method: "MTN MoMo",
        ref: "MOMO-1",
        currency: "RWF",
        previousBalance: 60000,
        payment: 15000,
        contacts: ["Isoko rya Kacyiru", "Kacyiru, Kigali"],
      },
      ICON,
      WORDMARK
    );
    expect(receipt[0]).toContain(WORDMARK);
    expect(receipt[0]).toContain("Received");

    const statement = renderStatementSvgPages(
      {
        shop: "Isoko rya Kacyiru",
        id: "ST-261112",
        asOf: "2026-11-12",
        date: "Nov 12, 2026",
        currency: "RWF",
        rows: [
          { name: "Claude Nkurunziza", due: "2026-11-08", original: 78000, paid: 18000 },
          { name: "Aline Mukamana", due: "2026-11-20", original: 85000, paid: 35000 },
        ],
      },
      ICON,
      WORDMARK
    );
    expect(statement[0]).toContain(WORDMARK);
    expect(statement[0]).toContain("Open debt");
  });
});
