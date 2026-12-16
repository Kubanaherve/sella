import { describe, expect, it } from "vitest";
import { parseOpenFoodFacts } from "@/services/productLookup";

const off = (product: Record<string, unknown>) => ({ status: 1, product });

describe("barcode name lookup", () => {
  it("leaves out a company name in the brand field", () => {
    const r = parseOpenFoodFacts(off({ product_name: "Coca-Cola Original", brands: "COCA-COLA SERVICES SA/NV", quantity: "330 ml" }));
    expect(r?.name).toBe("Coca-Cola Original");
    expect(r?.size).toBe("330 ml");
  });

  it("adds a short brand the name does not already have", () => {
    expect(parseOpenFoodFacts(off({ product_name: "Lait entier", brands: "Inyange" }))?.name).toBe("Inyange Lait entier");
    expect(parseOpenFoodFacts(off({ product_name: "Inyange Milk", brands: "Inyange" }))?.name).toBe("Inyange Milk");
  });

  it("returns nothing when the database has no name", () => {
    expect(parseOpenFoodFacts(off({ brands: "X" }))).toBeNull();
    expect(parseOpenFoodFacts({ status: 0 })).toBeNull();
  });
});
