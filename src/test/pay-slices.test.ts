import { describe, expect, it } from "vitest";
import { choosePaymentMethod } from "@/lib/paySlices";

describe("choosePaymentMethod", () => {
  it("fills an empty line with the whole order total", () => {
    const out = choosePaymentMethod([{ method: "cash", amount: 0 }], 0, "cash", 4500);
    expect(out).toEqual([{ method: "cash", amount: 4500 }]);
  });

  it("fills only the balance left after other lines", () => {
    const out = choosePaymentMethod(
      [
        { method: "cash", amount: 3000 },
        { method: "momo", amount: 0 },
      ],
      1,
      "airtel",
      4500
    );
    expect(out[0]).toEqual({ method: "cash", amount: 3000 });
    expect(out[1]).toEqual({ method: "airtel", amount: 1500 });
  });

  it("keeps an amount the cashier already typed", () => {
    const out = choosePaymentMethod([{ method: "cash", amount: 2000 }], 0, "momo", 4500);
    expect(out).toEqual([{ method: "momo", amount: 2000 }]);
  });

  it("never fills a negative amount when other lines already cover the total", () => {
    const out = choosePaymentMethod(
      [
        { method: "cash", amount: 5000 },
        { method: "momo", amount: 0 },
      ],
      1,
      "momo",
      4500
    );
    expect(out[1].amount).toBe(0);
  });

  it("keeps the reference number and does not touch other lines", () => {
    const slices = [
      { method: "momo" as const, amount: 0, referenceNumber: "TX1" },
      { method: "cash" as const, amount: 100 },
    ];
    const out = choosePaymentMethod(slices, 0, "airtel", 1000);
    expect(out[0]).toEqual({ method: "airtel", amount: 900, referenceNumber: "TX1" });
    expect(out[1]).toBe(slices[1]);
  });
});
