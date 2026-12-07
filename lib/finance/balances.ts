import { FinanceError, assertMinor, sumValues } from "./money";

export interface ExpenseRecord {
  id: string;
  amountMinor: number;
  paidBy: string;
  shares: Record<string, number>; // memberId -> share in minor units
}

export interface Balance {
  memberId: string;
  paid: number;
  consumed: number;
  net: number; // paid - consumed. >0 gets back, <0 owes
}

/** Payer who is also in the split is naturally handled: net = paid - own share. */
export function computeBalances(memberIds: string[], expenses: ExpenseRecord[]): Balance[] {
  const map = new Map<string, Balance>();
  for (const id of [...new Set(memberIds)].sort()) map.set(id, { memberId: id, paid: 0, consumed: 0, net: 0 });

  for (const e of expenses) {
    assertMinor(e.amountMinor, `expense ${e.id}`);
    if (sumValues(e.shares) !== e.amountMinor) throw new FinanceError(`expense ${e.id}: shares do not add up to the total`);
    const payer = map.get(e.paidBy);
    if (!payer) throw new FinanceError(`expense ${e.id}: unknown payer ${e.paidBy}`);
    payer.paid += e.amountMinor;
    for (const [id, share] of Object.entries(e.shares)) {
      const b = map.get(id);
      if (!b) throw new FinanceError(`expense ${e.id}: unknown participant ${id}`);
      b.consumed += share;
    }
  }

  let total = 0;
  const out = [...map.values()];
  for (const b of out) {
    b.net = b.paid - b.consumed;
    total += b.net;
  }
  if (total !== 0) throw new FinanceError(`invariant violated: balances sum to ${total}, expected 0`);
  return out;
}
