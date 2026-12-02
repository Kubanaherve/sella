import { afterEach, describe, expect, it, vi } from "vitest";
import { isNativeApp, isStoreBuild } from "@/lib/platform";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("store build billing gates", () => {
  it("uses the store-compliant billing flow when VITE_IS_STORE_BUILD is true", () => {
    vi.stubEnv("VITE_IS_STORE_BUILD", "true");
    vi.stubEnv("VITE_IS_NATIVE_APP", "false");

    expect(isStoreBuild()).toBe(true);
    expect(isNativeApp()).toBe(true);
  });

  it("keeps browser checkout enabled when the store-build flag is false", () => {
    vi.stubEnv("VITE_IS_STORE_BUILD", "false");
    vi.stubEnv("VITE_IS_NATIVE_APP", "false");

    expect(isStoreBuild()).toBe(false);
    expect(isNativeApp()).toBe(false);
  });
});
