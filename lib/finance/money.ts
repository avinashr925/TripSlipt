/** All money is integer minor units (paise). Never floats. */
export class FinanceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FinanceError";
  }
}

export function assertMinor(n: number, label = "amount"): void {
  if (!Number.isSafeInteger(n)) throw new FinanceError(`${label} must be an integer in minor units`);
}

export function sumValues(shares: Record<string, number>): number {
  let s = 0;
  for (const v of Object.values(shares)) s += v;
  return s;
}

/**
 * Equal split, largest-remainder method.
 * Every member has the same fractional remainder, so leftover minor units go
 * to members in stable sorted-id order. Result always sums exactly to total.
 */
export function splitEqual(totalMinor: number, memberIds: string[]): Record<string, number> {
  assertMinor(totalMinor, "total");
  if (totalMinor < 0) throw new FinanceError("total must be non-negative");
  const ids = [...new Set(memberIds)].sort();
  if (ids.length === 0) throw new FinanceError("at least one participant is required");
  const base = Math.floor(totalMinor / ids.length);
  const remainder = totalMinor - base * ids.length;
  const out: Record<string, number> = {};
  ids.forEach((id, i) => {
    out[id] = base + (i < remainder ? 1 : 0);
  });
  return out;
}

/** Exact split: shares must be non-negative integers summing to total. */
export function validateExact(totalMinor: number, shares: Record<string, number>): Record<string, number> {
  assertMinor(totalMinor, "total");
  const entries = Object.entries(shares);
  if (entries.length === 0) throw new FinanceError("at least one participant is required");
  for (const [id, v] of entries) {
    assertMinor(v, `share of ${id}`);
    if (v < 0) throw new FinanceError(`share of ${id} cannot be negative`);
  }
  const sum = sumValues(shares);
  if (sum !== totalMinor) {
    throw new FinanceError(`shares add up to ${sum} but the expense total is ${totalMinor}`);
  }
  return { ...shares };
}
