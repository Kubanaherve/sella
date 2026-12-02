import { describe, expect, it } from "vitest";
import { formatDate, formatDateRw, formatDateTime } from "@/lib/kinyarwanda";
import { setAppLanguage } from "@/lib/appLanguage";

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

describe("formatDate / formatDateTime", () => {
  it("never leaks a French or US locale format", () => {
    setAppLanguage("en");
    expect(formatDate(new Date(2026, 11, 3, 1, 26))).toBe("3 Dec 2026");
    expect(formatDateTime(new Date(2026, 11, 3, 1, 26))).toBe("3 Dec 2026, 01:26");
    setAppLanguage("rw");
    expect(formatDate("2026-12-03")).toBe("3 Ukuboza 2026");
    expect(formatDateTime(new Date(2026, 11, 3, 13, 5))).toBe("3 Ukuboza 2026, 13:05");
  });

  it("returns an empty string for invalid dates", () => {
    expect(formatDate("not-a-date")).toBe("");
  });
});
