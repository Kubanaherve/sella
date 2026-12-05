import { describe, expect, it } from "vitest";
import { translatePair } from "@/i18n";

describe("translatePair", () => {
  it("keeps English and Kinyarwanda as written", () => {
    expect(translatePair("Murakoze", "Thank you", "en")).toBe("Thank you");
    expect(translatePair("Murakoze", "Thank you", "rw")).toBe("Murakoze");
  });

  it("never shows Kinyarwanda to French, Swahili or Chinese users when no translation exists", () => {
    const rw = "Ijambo ritazwi rwose";
    const en = "A phrase no dictionary has 12345";
    for (const lang of ["fr", "sw", "zh", "ar", "es", "pt", "lg"] as const) {
      expect(translatePair(rw, en, lang)).toBe(en);
    }
  });

  it("falls back to Kinyarwanda for Ikirundi", () => {
    expect(translatePair("Ijambo ritazwi rwose", "A phrase no dictionary has 12345", "rn")).toBe(
      "Ijambo ritazwi rwose"
    );
  });
});
