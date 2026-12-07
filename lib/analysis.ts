import type { Balance } from "./finance";
import { addDays, dayKey, daysBetween } from "./format";

export interface AnalysisInput { amountMinor: number; category: string; expenseDate: string }
export interface Analysis {
  totalMinor: number;
  expenseCount: number;
  byCategory: { category: string; amountMinor: number }[];
  byDay: { day: string; label: string; amountMinor: number }[];
  perPerson: { memberId: string; name: string; paid: number; consumed: number; net: number }[];
}

export function buildAnalysis(
  expenses: AnalysisInput[], balances: Balance[], names: Record<string, string>,
  startDate: string, endDate: string,
): Analysis {
  let total = 0;
  const cat = new Map<string, number>();
  const days = new Map<string, number>();
  for (const e of expenses) {
    total += e.amountMinor;
    cat.set(e.category, (cat.get(e.category) ?? 0) + e.amountMinor);
    const k = dayKey(e.expenseDate);
    days.set(k, (days.get(k) ?? 0) + e.amountMinor);
  }
  // zero-fill every trip day so the trend line has no gaps, keep out-of-range days too
  const span = Math.max(0, Math.min(daysBetween(startDate, endDate), 120));
  for (let i = 0; i <= span; i++) {
    const k = addDays(startDate, i);
    if (!days.has(k)) days.set(k, 0);
  }
  const byDay = [...days.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([day, amountMinor]) => ({ day, amountMinor, label: `Day ${daysBetween(startDate, day) + 1}` }));
  return {
    totalMinor: total,
    expenseCount: expenses.length,
    byCategory: [...cat.entries()].map(([category, amountMinor]) => ({ category, amountMinor })).sort((a, b) => b.amountMinor - a.amountMinor),
    byDay,
    perPerson: balances.map((b) => ({ memberId: b.memberId, name: names[b.memberId] ?? "?", paid: b.paid, consumed: b.consumed, net: b.net })),
  };
}
