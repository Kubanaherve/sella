import { describe, expect, it } from "vitest";
import { formatDateRw } from "@/lib/kinyarwanda";

describe("formatDateRw", () => {
  it("uses Kinyarwanda weekday and month names", () => {
    expect(formatDateRw(new Date(2026, 11, 2), { weekday: true })).toBe(
      "Kuwa Gatatu, 2 Ukuboza"
    );
  });

  it("includes the year when requested", () => {
    expect(formatDateRw(new Date(2026, 11, 2), { year: true })).toBe(
      "2 Ukuboza 2026"
    );
  });
});
