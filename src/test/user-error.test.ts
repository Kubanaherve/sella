import { describe, expect, it } from "vitest";
import { rawErrorText, toAppError, userErrorMessage } from "@/lib/userError";

describe("userErrorMessage", () => {
  it("reads Postgrest-shaped objects that are not Error instances", () => {
    const err = {
      message: "duplicate key value violates unique constraint",
      code: "23505",
      details: "Key (sku)=(ABC) already exists.",
    };
    const msg = userErrorMessage(err, "fallback");
    expect(msg.toLowerCase()).toMatch(/sku|already/);
    expect(msg).not.toBe("fallback");
  });

  it("maps network failures clearly", () => {
    const msg = userErrorMessage(new Error("Failed to fetch"), "fallback");
    expect(msg.toLowerCase()).toMatch(/connection|server|interineti/);
  });

  it("maps not-signed-in", () => {
    const msg = userErrorMessage(new Error("Not signed in"), "fallback");
    expect(msg.toLowerCase()).toMatch(/sign in|injira/);
  });

  it("maps duplicate SKU messages clearly", () => {
    const msg = userErrorMessage(new Error("SKU X is already used by Rice"), "fallback");
    expect(msg.toLowerCase()).toMatch(/sku/);
    expect(msg).not.toBe("fallback");
  });

  it("toAppError always returns an Error", () => {
    const err = toAppError({ message: "permission denied", code: "42501" });
    expect(err).toBeInstanceOf(Error);
    expect(err.message.toLowerCase()).toMatch(/permission|uburenganzira/);
  });

  it("rawErrorText handles null safely", () => {
    expect(rawErrorText(null)).toBe("");
  });
});
