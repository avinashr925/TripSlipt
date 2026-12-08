import { describe, expect, it } from "vitest";
import { parseAmountToMinor, minorToInput, formatMoney, dayKey } from "../lib/format";
import { buildAnalysis } from "../lib/analysis";
import { computeBalances, splitEqual } from "../lib/finance";

describe("amount parsing (no floats)", () => {
  it("parses valid amounts", () => {
    expect(parseAmountToMinor("1,234.5")).toBe(123450);
    expect(parseAmountToMinor("9000")).toBe(900000);
    expect(parseAmountToMinor("0.07")).toBe(7);
    expect(parseAmountToMinor("19.99")).toBe(1999);
  });
  it("rejects garbage", () => {
    for (const bad of ["", "abc", "1.234", "-5", "1e5", "1..2"]) expect(parseAmountToMinor(bad)).toBeNull();
  });
  it("round-trips", () => {
    for (const n of [1, 99, 100, 123456, 1000001]) expect(parseAmountToMinor(minorToInput(n))).toBe(n);
  });
  it("formats money", () => {
    expect(formatMoney(900000)).toContain("9,000");
    expect(formatMoney(-12050)).toMatch(/^-/);
  });
});

describe("analysis", () => {
  it("buckets by IST day, zero-fills days, totals match", () => {
    const ex = [
      { id: "1", amountMinor: 1000, paidBy: "a", shares: splitEqual(1000, ["a", "b"]), category: "food", expenseDate: "2026-12-02T10:00:00+05:30" },
      { id: "2", amountMinor: 500, paidBy: "b", shares: splitEqual(500, ["a", "b"]), category: "stay", expenseDate: "2026-12-04T23:30:00+05:30" },
    ];
    const bal = computeBalances(["a", "b"], ex);
    const an = buildAnalysis(ex, bal, { a: "A", b: "B" }, "2026-12-01", "2026-12-05");
    expect(an.totalMinor).toBe(1500);
    expect(an.byDay.map((d) => d.amountMinor)).toEqual([0, 1000, 0, 500, 0]);
    expect(an.byDay[0]!.label).toBe("Day 1");
    expect(an.byCategory[0]).toEqual({ category: "food", amountMinor: 1000 });
    expect(an.perPerson.reduce((s, p) => s + p.consumed, 0)).toBe(1500);
    expect(dayKey("2026-12-04T23:30:00+05:30")).toBe("2026-12-04");
  });

  it("retains pre-booked out-of-range expenses and caps zero-fill span at 120 days", () => {
    const ex = [
      { id: "1", amountMinor: 2500, paidBy: "a", shares: splitEqual(2500, ["a", "b"]), category: "stay", expenseDate: "2026-01-01T12:00:00+05:30" },
    ];
    const bal = computeBalances(["a", "b"], ex);
    const an = buildAnalysis(ex, bal, { a: "A", b: "B" }, "2026-02-01", "2026-12-31");
    expect(an.totalMinor).toBe(2500);
    expect(an.byDay[0]).toEqual({ day: "2026-01-01", amountMinor: 2500, label: "Day -30" });
    expect(an.byDay.length).toBe(122); // 1 out-of-range + 121 zero-filled days
  });
});
