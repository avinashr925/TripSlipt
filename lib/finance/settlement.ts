import type { Balance } from "./balances";
import { FinanceError } from "./money";

export interface Transfer {
  from: string; // debtor
  to: string; // creditor
  amountMinor: number;
}

const MAX_DP_MEMBERS = 16;

/** Greedy min-cash-flow inside one zero-sum group: largest creditor <-> largest debtor. */
function greedy(nets: { id: string; net: number }[]): Transfer[] {
  const byAmountThenId = (a: { id: string; net: number }, b: { id: string; net: number }) =>
    Math.abs(b.net) - Math.abs(a.net) || (a.id < b.id ? -1 : 1);
  const creditors = nets.filter((n) => n.net > 0).map((n) => ({ ...n })).sort(byAmountThenId);
  const debtors = nets.filter((n) => n.net < 0).map((n) => ({ ...n, net: -n.net })).sort(byAmountThenId);
  const out: Transfer[] = [];
  while (creditors.length && debtors.length) {
    creditors.sort(byAmountThenId);
    debtors.sort((a, b) => b.net - a.net || (a.id < b.id ? -1 : 1));
    const c = creditors[0]!;
    const d = debtors[0]!;
    const amt = Math.min(c.net, d.net);
    out.push({ from: d.id, to: c.id, amountMinor: amt });
    c.net -= amt;
    d.net -= amt;
    if (c.net === 0) creditors.shift();
    if (d.net === 0) debtors.shift();
  }
  return out;
}

/** Split people into the maximum number of independent zero-sum groups (bitmask DP). */
function maxZeroSumGroups(items: { id: string; net: number }[]): { id: string; net: number }[][] {
  const n = items.length;
  const size = 1 << n;
  const sum = new Float64Array(size);
  const dp = new Int32Array(size);
  const par = new Int8Array(size);
  for (let mask = 1; mask < size; mask++) {
    const low = 31 - Math.clz32(mask & -mask);
    sum[mask] = sum[mask & (mask - 1)]! + items[low]!.net;
    let best = -1;
    let bi = 0;
    for (let i = 0; i < n; i++) {
      if (!(mask & (1 << i))) continue;
      const v = dp[mask ^ (1 << i)]!;
      if (v > best) {
        best = v;
        bi = i;
      }
    }
    dp[mask] = best + (sum[mask] === 0 ? 1 : 0);
    par[mask] = bi;
  }
  const chain: number[] = [];
  for (let cur = size - 1; cur; cur ^= 1 << par[cur]!) chain.push(cur);
  chain.reverse();
  const groups: { id: string; net: number }[][] = [];
  let prev = 0;
  for (const mask of chain) {
    if (sum[mask] !== 0) continue;
    const g: { id: string; net: number }[] = [];
    const diff = mask ^ prev;
    for (let i = 0; i < n; i++) if (diff & (1 << i)) g.push(items[i]!);
    groups.push(g);
    prev = mask;
  }
  return groups;
}

/**
 * Minimised settlement. Circular debts collapse because only net balances are used.
 * For up to 16 people with non-zero balance, uses the true minimum
 * (n - maxZeroSumGroups); beyond that falls back to greedy (<= n-1 transfers).
 */
export function settle(balances: Pick<Balance, "memberId" | "net">[]): Transfer[] {
  const total = balances.reduce((s, b) => s + b.net, 0);
  if (total !== 0) throw new FinanceError(`balances must sum to 0, got ${total}`);
  const items = balances
    .filter((b) => b.net !== 0)
    .map((b) => ({ id: b.memberId, net: b.net }))
    .sort((a, b) => (a.id < b.id ? -1 : 1));
  if (items.length === 0) return [];
  const groups = items.length <= MAX_DP_MEMBERS ? maxZeroSumGroups(items) : [items];
  return groups.flatMap(greedy).sort((a, b) => b.amountMinor - a.amountMinor || (a.from < b.from ? -1 : 1));
}

export function settleGreedyOnly(balances: Pick<Balance, "memberId" | "net">[]): Transfer[] {
  return greedy(balances.filter((b) => b.net !== 0).map((b) => ({ id: b.memberId, net: b.net })));
}
