import { FinanceError } from "./money";

export interface MemberTiming {
  id: string;
  joinedAt: number; // epoch ms
  leftAt: number | null; // epoch ms, null = still active
}

/** Single source of truth: joinedAt <= date and (leftAt is null or date < leftAt). */
export function isEligible(m: MemberTiming, expenseAt: number): boolean {
  return m.joinedAt <= expenseAt && (m.leftAt === null || expenseAt < m.leftAt);
}

export function eligibleMembers(members: MemberTiming[], expenseAt: number): MemberTiming[] {
  return members.filter((m) => isEligible(m, expenseAt));
}

/**
 * Server-side check. Returns ids that are selected but ineligible and NOT
 * explicitly overridden. Only an admin may supply overrides (enforce in the RPC).
 */
export function findIneligible(
  members: MemberTiming[],
  expenseAt: number,
  participantIds: string[],
  overrideIds: string[] = [],
): string[] {
  const byId = new Map(members.map((m) => [m.id, m]));
  const overrides = new Set(overrideIds);
  const bad: string[] = [];
  for (const id of participantIds) {
    const m = byId.get(id);
    if (!m) throw new FinanceError(`unknown member ${id}`);
    if (!isEligible(m, expenseAt) && !overrides.has(id)) bad.push(id);
  }
  return bad;
}
