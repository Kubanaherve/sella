import { beforeEach, describe, expect, it } from "vitest";
import { claimSignupAcceptance, hasAcceptedLocally, markAcceptedAtSignup, recordAcceptance } from "@/lib/legalConsent";

describe("Terms and Privacy agreement", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it("asks each account once, then remembers", () => {
    expect(hasAcceptedLocally("acct-1")).toBe(false);
    recordAcceptance("acct-1");
    expect(hasAcceptedLocally("acct-1")).toBe(true);
    expect(hasAcceptedLocally("acct-2")).toBe(false);
  });

  it("counts the tick on the sign-up form for the new account, once", () => {
    expect(claimSignupAcceptance("new")).toBe(false);
    markAcceptedAtSignup();
    expect(claimSignupAcceptance("new")).toBe(true);
    expect(hasAcceptedLocally("new")).toBe(true);
    expect(claimSignupAcceptance("someone-else")).toBe(false);
  });
});
