import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    subscription: {
      workspaceId: "ws_1",
      status: "expired",
      planTier: "monthly",
      provider: "paypack",
      priceRwf: 27000,
      trialEndsAt: null,
      currentPeriodEnd: new Date(Date.now() - 86400000 * 10).toISOString(),
      cancelAtPeriodEnd: false,
    },
    refreshSubscription: async () => {},
    canWrite: false,
    mode: "cloud",
    profile: { business_name: "Test Shop" },
  }),
}));

import { AccountStatusModal } from "@/components/AccountStatusModal";
import type { SubscriptionSnapshot } from "@/lib/entitlements";
import { ProMembershipNotice } from "@/components/ProMembershipNotice";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Apple 3.1.1 / 3.1.3(f) and Google Play's Payments policy: the phone apps must
// not tell people where or how to pay outside the store.
const STEERING = /momo|airtel|visa|mastercard|browser|mushakisha|sella\.app|https?:|rwf|frw|pay with|ishyura|wishyure|how to pay|uko wishyura/i;

let root: Root | null = null;
let host: HTMLDivElement | null = null;

beforeEach(() => {
  vi.stubEnv("VITE_IS_STORE_BUILD", "true");
});

afterEach(() => {
  vi.unstubAllEnvs();
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
  localStorage.removeItem("sella_app_language_v1");
});

async function render(node: React.ReactNode) {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root!.render(node));
}

describe.each(["en", "rw"])("phone-app plan screens (%s)", (lang) => {
  it("the plan status window shows the status and a refresh, nothing about paying elsewhere", async () => {
    localStorage.setItem("sella_app_language_v1", lang);
    await render(<AccountStatusModal open onClose={() => {}} />);
    const dialog = document.body.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog!.textContent).not.toMatch(STEERING);
    expect(dialog!.querySelector("a")).toBeNull();
    expect(dialog!.textContent).toContain(lang === "rw" ? "Reba uko bihagaze" : "Check status");
  });

  it("the locked-feature card shows the status and a refresh, nothing about paying elsewhere", async () => {
    localStorage.setItem("sella_app_language_v1", lang);
    await render(<ProMembershipNotice />);
    expect(host!.textContent).not.toMatch(STEERING);
    expect(host!.querySelector("a")).toBeNull();
    expect(host!.textContent).toContain(lang === "rw" ? "Ifatabuguzi ntirikora" : "Plan not active");
  });
});

describe("plan status window on the website", () => {
  it("offers the way to renew", async () => {
    vi.stubEnv("VITE_IS_STORE_BUILD", "false");
    vi.stubEnv("VITE_IS_NATIVE_APP", "false");
    localStorage.setItem("sella_app_language_v1", "en");
    await render(<AccountStatusModal open onClose={() => {}} />);
    const link = document.body.querySelector<HTMLAnchorElement>('[role="dialog"] a');
    expect(link?.getAttribute("href")).toBe("/subscribe");
    expect(link?.textContent).toBe("Renew plan");
  });
});

describe("plan status label", () => {
  it("asks for payment on the website but not in store builds", async () => {
    localStorage.setItem("sella_app_language_v1", "en");
    const { accessLabel } = await import("@/lib/entitlements");
    const ended: SubscriptionSnapshot = {
      workspaceId: "ws_1",
      status: "expired",
      planTier: "monthly",
      provider: "paypack",
      priceRwf: 27000,
      trialEndsAt: null,
      currentPeriodEnd: new Date(Date.now() - 86400000 * 10).toISOString(),
      cancelAtPeriodEnd: false,
    };
    const grace = { ...ended, currentPeriodEnd: new Date(Date.now() - 86400000).toISOString() };
    expect(accessLabel(ended)).toBe("Ended");
    expect(accessLabel(grace)).toMatch(/^The plan ended\. Still open for \d+ days\.$/);
    vi.stubEnv("VITE_IS_STORE_BUILD", "false");
    vi.stubEnv("VITE_IS_NATIVE_APP", "false");
    expect(accessLabel(ended)).toMatch(/Renew from RWF/);
    expect(accessLabel(grace)).toMatch(/days left to pay/);
  });
});

describe("phone-app billing page", () => {
  it("does not mention the website or paying there", () => {
    const s = readFileSync(path.resolve(__dirname, "../pages/Billing.tsx"), "utf8");
    const nativeBranch = s.slice(s.indexOf("if (isWrapper) {"), s.indexOf("if (isWrapper) {") + 1200);
    expect(nativeBranch).not.toMatch(/sella\.app|browser|in-app purchase/i);
  });
});
