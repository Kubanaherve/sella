import { describe, expect, it } from "vitest";
import { hasSupabaseConfig, isCloudMode } from "@/integrations/supabase/client";
import { handleLookupShopCode } from "@/server/staffApiHandler";

describe("test isolation from real backends", () => {
  it("does not load Supabase settings from the project .env", () => {
    expect(import.meta.env.VITE_SUPABASE_URL || "").toBe("");
    expect(import.meta.env.VITE_SUPABASE_ANON_KEY || "").toBe("");
    expect(hasSupabaseConfig()).toBe(false);
    expect(isCloudMode()).toBe(false);
  });

  it("has no server secrets in the process environment", () => {
    expect(process.env.SUPABASE_SERVICE_ROLE_KEY || "").toBe("");
    expect(process.env.SUPABASE_URL || "").toBe("");
    expect(process.env.RESEND_API_KEY || "").toBe("");
    expect(process.env.PAYPACK_WEBHOOK_SECRET || "").toBe("");
  });

  it("rejects outbound network requests", async () => {
    await expect(fetch("https://example.supabase.co/rest/v1/profiles")).rejects.toThrow(
      /Network access is blocked in tests/
    );
  });

  it("server handlers refuse to build an admin client without explicit configuration", async () => {
    const res = await handleLookupShopCode("SEL-TEST01");
    expect(res.ok).toBe(false);
  });
});
