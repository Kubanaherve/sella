import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { paypackSignatureOk } from "@/services/payments/paypackSignature";

describe("Paypack webhook authenticity", () => {
  const secret = "whsec_test_sella";
  const body = JSON.stringify({
    event: "transaction:processed",
    data: { ref: "pay_123", status: "successful", amount: 48500 },
  });

  it("accepts the shared secret and an HMAC of the raw body", () => {
    const hex = createHmac("sha256", secret).update(body).digest("hex");
    expect(paypackSignatureOk(secret, secret, body)).toBe(true);
    expect(paypackSignatureOk(secret, hex, body)).toBe(true);
  });

  it("rejects a missing, forged, or body-mismatched signature", () => {
    const hex = createHmac("sha256", secret).update(body).digest("hex");
    expect(paypackSignatureOk("", hex, body)).toBe(false);
    expect(paypackSignatureOk(secret, "", body)).toBe(false);
    expect(paypackSignatureOk(secret, "forged", body)).toBe(false);
    expect(paypackSignatureOk(secret, hex, `${body} `)).toBe(false);
  });
});
