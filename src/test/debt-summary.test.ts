import { describe, expect, it } from "vitest";
import { summarizeOpenDebts } from "@/lib/debtSummary";

const TODAY = "2026-12-08";

describe("open debt summary", () => {
  it("counts every open debt, people once, and overdue by Kigali day", () => {
    const s = summarizeOpenDebts(
      [
        { amount: 5000, due_date: "2026-12-01", name: "Uwase Aline", phone: "0788123456" },
        { amount: 2500, due_date: "2026-12-08", name: "uwase  aline", phone: "+250 788 123 456" }, // same person, due today
        { amount: 1200, due_date: null, name: "Mugisha", phone: null },
        { amount: 800, due_date: "2026-12-07T21:30:00Z", name: "Mugisha", phone: null }, // 23:30 in Kigali on the 7th
        { amount: 0, due_date: "2026-11-01", name: "Paid off", phone: null }, // settled: ignored
      ],
      TODAY
    );
    expect(s.total).toBe(9500);
    expect(s.debts).toBe(4);
    expect(s.customers).toBe(2);
    expect(s.overdueDebts).toBe(2);
    expect(s.overdueAmount).toBe(5800);
  });

  it("is not limited to a loaded page of rows", () => {
    const many = Array.from({ length: 180 }, (_, i) => ({
      amount: 1000,
      due_date: null,
      name: `Customer ${i}`,
      phone: null,
    }));
    const s = summarizeOpenDebts(many, TODAY);
    expect(s.debts).toBe(180);
    expect(s.customers).toBe(180);
    expect(s.total).toBe(180_000);
  });
});
