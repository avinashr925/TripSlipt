"use client";
import { ArrowRight, PartyPopper } from "lucide-react";
import { formatMoney } from "@/lib/format";
import { isOpen, memberName, type TabProps } from "./tabs";
import { Avatar, Card, Empty } from "./ui";

export function BalancesTab({ state }: TabProps) {
  const cur = state.trip.currency;
  const rows = [...state.balances].sort((a, b) => b.net - a.net || (a.memberId < b.memberId ? -1 : 1));
  const byId = new Map(state.members.map((m) => [m.id, m]));
  const allZero = rows.every((r) => r.net === 0);

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-bold">Live balances</h2>
        <p className="text-sm text-slate-500">Paid minus own share. Updates as soon as anyone adds an expense.</p>
      </div>
      <ul className="space-y-2">
        {rows.map((r) => {
          const m = byId.get(r.memberId);
          if (!m) return null;
          return (
            <li key={r.memberId}>
              <Card className="flex items-center gap-3 !p-3">
                <Avatar name={m.displayName} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">
                    {m.isMe ? `${m.displayName} (you)` : m.displayName}
                    {m.leftAt && <span className="ml-1 text-xs text-slate-500">· left</span>}
                  </p>
                  <p className="text-xs text-slate-500">Paid {formatMoney(r.paid, cur)} · Share {formatMoney(r.consumed, cur)}</p>
                </div>
                <div className="text-right">
                  <p className={`font-bold tabular-nums ${r.net > 0 ? "text-emerald-600" : r.net < 0 ? "text-rose-600" : "text-slate-500"}`}>
                    {r.net === 0 ? "Settled" : formatMoney(Math.abs(r.net), cur)}
                  </p>
                  <p className="text-xs text-slate-500">{r.net > 0 ? "gets back" : r.net < 0 ? "owes" : ""}</p>
                </div>
              </Card>
            </li>
          );
        })}
      </ul>
      <section>
        <h3 className="mb-2 text-sm font-semibold text-slate-700">{isOpen(state) ? "Who owes whom right now" : "Final settlement"}</h3>
        {state.settlement.length === 0 ? (
          <Empty
            icon={<PartyPopper className="h-8 w-8" />}
            title={allZero && state.expenses.length ? "Everyone is settled" : "Nothing to settle yet"}
            hint="Add expenses and the minimum set of payments appears here."
          />
        ) : (
          <ul className="space-y-2">
            {state.settlement.map((t, i) => (
              <li
                key={i}
                className={`flex items-center gap-2 rounded-2xl border bg-white p-3 text-sm shadow-sm ${
                  t.from === state.me.memberId || t.to === state.me.memberId ? "border-indigo-300" : "border-slate-200"
                }`}
              >
                <span className="font-medium">{memberName(state, t.from)}</span>
                <ArrowRight className="h-4 w-4 text-slate-400" aria-hidden="true" />
                <span className="font-medium">{memberName(state, t.to)}</span>
                <span className="ml-auto font-bold tabular-nums">{formatMoney(t.amountMinor, cur)}</span>
              </li>
            ))}
          </ul>
        )}
        {state.settlement.length > 0 && (
          <p className="mt-2 text-xs text-slate-500">
            {state.settlement.length} payment{state.settlement.length === 1 ? "" : "s"} settle everything. Circular debts are cancelled automatically.
          </p>
        )}
      </section>
    </div>
  );
}
