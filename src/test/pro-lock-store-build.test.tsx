import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProLockCard } from "@/components/pro/ProLockCard";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => vi.unstubAllEnvs());

function renderCard(): { host: HTMLElement; unmount: () => void } {
  const host = document.createElement("div");
  const root = createRoot(host);
  act(() => {
    root.render(createElement(MemoryRouter, null, createElement(ProLockCard, { feature: "Kitchen" })));
  });
  return { host, unmount: () => act(() => root.unmount()) };
}

describe("ProLockCard and store builds", () => {
  it("hides every upgrade link when VITE_IS_STORE_BUILD is true", () => {
    vi.stubEnv("VITE_IS_STORE_BUILD", "true");
    const { host, unmount } = renderCard();
    expect(host.querySelector("a")).toBeNull();
    expect(host.textContent).toContain("Kitchen");
    unmount();
  });

  it("keeps the upgrade link on the web when it is not a store build", () => {
    vi.stubEnv("VITE_IS_STORE_BUILD", "false");
    vi.stubEnv("VITE_IS_NATIVE_APP", "false");
    const { host, unmount } = renderCard();
    expect(host.querySelector("a")?.getAttribute("href")).toContain("/subscribe?product=pro");
    unmount();
  });
});
