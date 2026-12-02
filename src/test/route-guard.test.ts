import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { isAppPath } from "@/components/SubscriptionGuard";

const appSource = readFileSync(resolve(__dirname, "../App.tsx"), "utf8");

function shellRoutes(): string[] {
  const start = appSource.indexOf("<Route element={<AppShell />}>");
  const end = appSource.indexOf("</Route>", start);
  return [...appSource.slice(start, end).matchAll(/path="([^"]+)"/g)].map((m) => m[1]);
}

// Shell routes that are intentionally reachable without the PIN gate.
const OPEN_SHELL_ROUTES = new Set(["/account", "/subscribe", "/billing"]);

describe("route guard", () => {
  it("guards every signed-in route rendered inside AppShell", () => {
    const routes = shellRoutes();
    expect(routes.length).toBeGreaterThan(15);
    const unguarded = routes.filter((r) => !OPEN_SHELL_ROUTES.has(r) && !isAppPath(r));
    expect(unguarded).toEqual([]);
  });

  it("treats sub-paths of app routes as app routes", () => {
    expect(isAppPath("/admin/payments")).toBe(true);
    expect(isAppPath("/dashboard")).toBe(true);
  });

  it("does not treat unknown or look-alike paths as app routes", () => {
    expect(isAppPath("/this-page-does-not-exist")).toBe(false);
    expect(isAppPath("/dashboards")).toBe(false);
    expect(isAppPath("/marketplace")).toBe(false);
  });
});
