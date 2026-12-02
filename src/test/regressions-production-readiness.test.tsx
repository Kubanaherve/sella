import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { Seo } from "@/components/marketing/Seo";
import { buildSubscriptionReceipt } from "@/lib/subscriptionReceipt";
import { COMPANY } from "@/lib/company";
import { useCashierMode } from "@/hooks/useCashierMode";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("Seo", () => {
  it("unmounts without throwing and restores the previous document language", () => {
    document.documentElement.lang = "fr";
    const host = document.createElement("div");
    const root = createRoot(host);
    act(() => {
      root.render(createElement(Seo, { title: "Pricing", description: "Plans", path: "/pricing" }));
    });
    expect(document.title).toBe("Pricing");
    // Before the fix the cleanup referenced an undeclared variable and threw,
    // which took the whole app down when leaving any marketing page.
    expect(() => act(() => root.unmount())).not.toThrow();
    expect(document.documentElement.lang).toBe("fr");
  });
});

describe("buildSubscriptionReceipt", () => {
  const row = {
    id: "0f3c9d2a-aaaa-bbbb-cccc-1234567890ab",
    amount: 48500,
    currency: "RWF",
    plan_tier: "monthly",
    payment_method: "mtn_momo",
    status: "completed",
    reference_id: "PP-123",
    created_at: "2026-11-30T10:00:00Z",
  };

  it("includes the subscription as a line item that matches the total", () => {
    const r = buildSubscriptionReceipt(row, { shopName: "Kigali Boutique", ownerName: "Jean" });
    expect(r.lines).toHaveLength(1);
    expect(r.lines[0].quantity * r.lines[0].unitPrice).toBe(r.total);
    expect(r.total).toBe(48500);
    expect(r.remaining).toBe(0);
    expect(r.customerName).toBe("Kigali Boutique (Jean)");
  });

  it("uses the configured company email and never a placeholder phone", () => {
    const r = buildSubscriptionReceipt(row, { shopName: "Shop" });
    expect(r.shopEmail).toBe(COMPANY.businessEmail);
    expect(r.shopPhone).toBe("");
    expect(JSON.stringify(r)).not.toContain("788 123 456");
  });

  it("falls back to a REC- number when the payment has no reference", () => {
    const r = buildSubscriptionReceipt({ ...row, reference_id: null }, { shopName: "Shop" }, "rw");
    expect(r.invoiceNumber).toBe("REC-0F3C9D2A");
    expect(r.paymentMethodLabel).toBe("MTN MOMO");
  });
});

describe("useCashierMode", () => {
  it("exposes isCashierMode, which Debts and SyncConflicts read", () => {
    let value: ReturnType<typeof useCashierMode> | null = null;
    function Probe() {
      value = useCashierMode();
      return null;
    }
    const root = createRoot(document.createElement("div"));
    act(() => root.render(createElement(Probe)));
    expect(value).not.toBeNull();
    expect(typeof value!.isCashierMode).toBe("boolean");
    act(() => value!.enterCashierMode());
    expect(value!.isCashierMode).toBe(true);
    act(() => root.unmount());
  });
});
