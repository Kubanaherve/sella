import { describe, expect, it } from "vitest";
import {
  DEFAULT_RECEIPT_BRANDING,
  brandingToPdfParts,
  sealForBalance,
  stampSpecFor,
} from "@/lib/receiptBranding";

describe("receipt stamp reflects the balance", () => {
  const branding = { ...DEFAULT_RECEIPT_BRANDING, stampMode: "auto" as const, stampSeal: "PAID" as const };

  it("keeps PAID only when the balance is settled", () => {
    expect(sealForBalance("PAID", true)).toBe("PAID");
    expect(sealForBalance("PAID", false)).not.toBe("PAID");
  });

  it("never stamps PAID on a part-paid receipt", () => {
    expect(stampSpecFor(branding, "Shop", false)?.seal).not.toBe("PAID");
    expect(brandingToPdfParts(branding, "Shop", false).stamp?.seal).not.toBe("PAID");
    expect(brandingToPdfParts(branding, "Shop", true).stamp?.seal).toBe("PAID");
  });

  it("omits the stamp entirely when it is switched off", () => {
    expect(stampSpecFor({ ...branding, stampMode: "off" }, "Shop", true)).toBeNull();
  });
});
