import { describe, expect, it } from "vitest";
import {
  computeBalances,
  eligibleMembers,
  findIneligible,
  FinanceError,
  settle,
  settleGreedyOnly,
  splitEqual,
  validateExact,
  type ExpenseRecord,
  type MemberTiming,
} from "../lib/finance";

const sum = (r: Record<string, number>) => Object.values(r).reduce((a, b) => a + b, 0);
const apply = (ids: string[], t: { from: string; to: string; amountMinor: number }[], nets: Record<string, number>) => {
  const n = { ...nets };
  for (const x of t) {
    n[x.from] = (n[x.from] ?? 0) + x.amountMinor;
    n[x.to] = (n[x.to] ?? 0) - x.amountMinor;
  }
  return ids.map((i) => n[i]);
};

describe("split", () => {
  it("equal split sums exactly with odd paise", () => {
    const s = splitEqual(10000, ["c", "a", "b"]);
    expect(sum(s)).toBe(10000);
    expect(s).toEqual({ a: 3334, b: 3333, c: 3333 });
  });
  it("is deterministic regardless of input order", () => {
    expect(splitEqual(100, ["x", "y", "z"])).toEqual(splitEqual(100, ["z", "x", "y"]));
  });
  it("handles total smaller than participants", () => {
    const s = splitEqual(2, ["a", "b", "c"]);
    expect(sum(s)).toBe(2);
  });
  it("rejects floats, negative totals, and empty lists", () => {
    expect(() => splitEqual(10.5, ["a"])).toThrow(FinanceError);
    expect(() => splitEqual(-1, ["a"])).toThrow(FinanceError);
    expect(() => splitEqual(100, [])).toThrow(FinanceError);
  });
  it("exact split validates sum, non-negative, and zero-share participants", () => {
    expect(validateExact(1000, { a: 400, b: 600 })).toEqual({ a: 400, b: 600 });
    expect(validateExact(1000, { a: 0, b: 1000 })).toEqual({ a: 0, b: 1000 });
    expect(() => validateExact(1000, { a: 400, b: 500 })).toThrow(/add up/);
    expect(() => validateExact(1000, { a: -100, b: 1100 })).toThrow(FinanceError);
    expect(() => validateExact(1000, { a: 500.5, b: 499.5 })).toThrow(FinanceError);
  });
});

describe("eligibility (late joiner / early leaver)", () => {
  const D = 86400000;
  const members: MemberTiming[] = [
    { id: "aman", joinedAt: 0, leftAt: null },
    { id: "neha", joinedAt: 4 * D, leftAt: null },
    { id: "karan", joinedAt: 0, leftAt: 3 * D },
  ];
  it("late joiner is excluded from earlier expenses", () => {
    expect(eligibleMembers(members, 2 * D).map((m) => m.id)).toEqual(["aman", "karan"]);
  });
  it("includes joiner on exact join time", () => {
    expect(eligibleMembers(members, 4 * D).map((m) => m.id)).toEqual(["aman", "neha"]);
  });
  it("early leaver excluded at and after leave time", () => {
    expect(eligibleMembers(members, 3 * D).map((m) => m.id)).toEqual(["aman"]);
  });
  it("admin override allows an ineligible participant and rejects unknown member ids", () => {
    expect(findIneligible(members, 2 * D, ["aman", "neha"])).toEqual(["neha"]);
    expect(findIneligible(members, 2 * D, ["aman", "neha"], ["neha"])).toEqual([]);
    expect(() => findIneligible(members, 2 * D, ["unknown"])).toThrow(FinanceError);
  });
});

describe("balances", () => {
  it("payer inside the split does not owe themselves", () => {
    const e: ExpenseRecord = { id: "1", amountMinor: 300, paidBy: "a", shares: { a: 100, b: 100, c: 100 } };
    const b = Object.fromEntries(computeBalances(["a", "b", "c"], [e]).map((x) => [x.memberId, x.net]));
    expect(b).toEqual({ a: 200, b: -100, c: -100 });
  });
  it("only participants are affected", () => {
    const e: ExpenseRecord = { id: "1", amountMinor: 200, paidBy: "a", shares: { a: 100, b: 100 } };
    const b = Object.fromEntries(computeBalances(["a", "b", "c"], [e]).map((x) => [x.memberId, x.net]));
    expect(b.c).toBe(0);
  });
  it("rejects inconsistent expenses", () => {
    expect(() => computeBalances(["a"], [{ id: "1", amountMinor: 100, paidBy: "a", shares: { a: 99 } }])).toThrow(FinanceError);
    expect(() => computeBalances(["a"], [{ id: "1", amountMinor: 100, paidBy: "zzz", shares: { a: 100 } }])).toThrow(FinanceError);
    expect(() => computeBalances(["a"], [{ id: "1", amountMinor: 100, paidBy: "a", shares: { a: 50, b: 50 } }])).toThrow(FinanceError);
  });
});

describe("settlement", () => {
  it("circular debts A->B->C->A collapse to nothing", () => {
    const ex: ExpenseRecord[] = [
      { id: "1", amountMinor: 1000, paidBy: "b", shares: { a: 1000 } }, // A owes B
      { id: "2", amountMinor: 1000, paidBy: "c", shares: { b: 1000 } }, // B owes C
      { id: "3", amountMinor: 1000, paidBy: "a", shares: { c: 1000 } }, // C owes A
    ];
    expect(settle(computeBalances(["a", "b", "c"], ex))).toEqual([]);
  });
  it("partitioning beats plain greedy", () => {
    const bal = [
      { memberId: "a", net: 500 },
      { memberId: "b", net: -300 },
      { memberId: "c", net: -200 },
      { memberId: "d", net: 400 },
      { memberId: "e", net: -400 },
    ];
    expect(settleGreedyOnly(bal).length).toBe(4);
    expect(settle(bal).length).toBe(3);
  });
  it("falls back cleanly to greedy for >16 non-zero members", () => {
    const ids = Array.from({ length: 18 }, (_, i) => `m${String(i).padStart(2, "0")}`);
    const bal = ids.map((id, idx) => ({
      memberId: id,
      net: idx === 0 ? 1700 : -100,
    }));
    const plan = settle(bal);
    expect(plan.length).toBe(17);
    const nets = Object.fromEntries(bal.map((b) => [b.memberId, b.net]));
    expect(apply(ids, plan, nets).every((v) => v === 0)).toBe(true);
  });
  it("rejects balances that do not sum to zero", () => {
    expect(() => settle([{ memberId: "a", net: 5 }])).toThrow(FinanceError);
  });

  it("PDF sample scenario (Rajasthan trip)", () => {
    const D = 86400000;
    const members: MemberTiming[] = [
      { id: "aman", joinedAt: 0, leftAt: null },
      { id: "riya", joinedAt: 0, leftAt: null },
      { id: "karan", joinedAt: 0, leftAt: null },
      { id: "neha", joinedAt: 4 * D, leftAt: null },
    ];
    const mk = (id: string, amt: number, paidBy: string, day: number): ExpenseRecord => {
      const ids = eligibleMembers(members, day * D).map((m) => m.id);
      return { id, amountMinor: amt, paidBy, shares: splitEqual(amt, ids) };
    };
    const ex = [
      mk("hotel", 900000, "aman", 1), // Rs 9,000 (fixed, shared by the three)
      mk("dinner", 240000, "riya", 2), // Rs 2,400
      mk("scooter", 120000, "karan", 4), // Rs 1,200, all four
    ];
    const bal = computeBalances(members.map((m) => m.id), ex);
    const net = Object.fromEntries(bal.map((b) => [b.memberId, b.net]));
    expect(net).toEqual({ aman: 490000, riya: -170000, karan: -290000, neha: -30000 });
    const plan = settle(bal);
    expect(plan).toEqual([
      { from: "karan", to: "aman", amountMinor: 290000 },
      { from: "riya", to: "aman", amountMinor: 170000 },
      { from: "neha", to: "aman", amountMinor: 30000 },
    ]);
  });

  it("property: random trips always settle to zero with <= n-1 transfers", () => {
    let seed = 42;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
    for (let run = 0; run < 300; run++) {
      const n = 2 + Math.floor(rnd() * 8);
      const ids = Array.from({ length: n }, (_, i) => `m${i}`);
      const ex: ExpenseRecord[] = [];
      for (let k = 0; k < 1 + Math.floor(rnd() * 15); k++) {
        const amt = 1 + Math.floor(rnd() * 500000);
        const parts = ids.filter(() => rnd() > 0.4);
        const use = parts.length ? parts : [ids[0]!];
        ex.push({ id: `e${k}`, amountMinor: amt, paidBy: ids[Math.floor(rnd() * n)]!, shares: splitEqual(amt, use) });
      }
      const bal = computeBalances(ids, ex);
      expect(bal.reduce((s, b) => s + b.net, 0)).toBe(0);
      const plan = settle(bal);
      const nets = Object.fromEntries(bal.map((b) => [b.memberId, b.net]));
      expect(apply(ids, plan, nets).every((v) => v === 0)).toBe(true);
      expect(plan.length).toBeLessThanOrEqual(Math.max(0, bal.filter((b) => b.net !== 0).length - 1));
      expect(plan.length).toBeLessThanOrEqual(settleGreedyOnly(bal).length);
    }
  });
});
