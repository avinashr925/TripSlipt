"use client";
import { Download, Lock, Printer, Share2, Unlock, Wallet } from "lucide-react";
import { useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CATEGORIES } from "@/lib/constants";
import { formatDateTime, formatMoney, minorToInput, upiAmount } from "@/lib/format";
import { isAdmin, isOpen, memberName, useRunner, type TabProps } from "./tabs";
import { Badge, Button, Card, Empty, ErrorBox } from "./ui";

const FALLBACK_CAT = { id: "other" as const, label: "Other", color: "#64748b" };
const catMeta = (id: string) => CATEGORIES.find((c) => c.id === id) ?? FALLBACK_CAT;

export function SummaryTab({ state, act }: TabProps) {
  const { analysis: a, trip } = state;
  const cur = trip.currency;
  const open = isOpen(state);
  const { busy, error, run } = useRunner();
  const [confirmClose, setConfirmClose] = useState(false);
  const money = (v: unknown) => formatMoney(Math.round(Number(v) * 100), cur);
  const major = (m: number) => m / 100; // chart axes only

  const settlementText = () =>
    `TripSplit settlement for "${trip.name}":\n` +
    (state.settlement.length
      ? state.settlement.map((t) => `${memberName(state, t.from)} pays ${memberName(state, t.to)} ${formatMoney(t.amountMinor, cur)}`).join("\n")
      : "Everyone is settled.");

  const exportCsv = () => {
    const q = (s: string) => `"${s.replace(/"/g, '""')}"`;
    const rows = [["Date", "Title", "Category", `Amount (${cur})`, "Paid by", "Split among", "Planned"].map(q).join(",")];
    for (const e of [...state.expenses].reverse()) {
      rows.push(
        [
          formatDateTime(e.expenseDate),
          e.title,
          e.category,
          minorToInput(e.amountMinor),
          memberName(state, e.paidBy),
          e.shares.map((s) => memberName(state, s.memberId)).join("; "),
          e.isFixed ? "yes" : "no",
        ]
          .map(q)
          .join(","),
      );
    }
    const url = URL.createObjectURL(new Blob([rows.join("\n")], { type: "text/csv" }));
    const link = Object.assign(document.createElement("a"), {
      href: url,
      download: `${trip.name.replace(/\W+/g, "_")}_expenses.csv`,
    });
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <Card className={open ? "" : "border-emerald-300 bg-emerald-50"}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="flex items-center gap-2 font-semibold">
              {open ? "Trip in progress" : "Trip closed"} <Badge tone={open ? "green" : "slate"}>{trip.status}</Badge>
            </p>
            <p className="text-sm text-slate-600">
              {open
                ? "Live preview of the final analysis. Close the trip to lock it in."
                : `Closed ${formatDateTime(trip.closedAt)}. Figures are final and read-only.`}
            </p>
          </div>
          {isAdmin(state) &&
            (open ? (
              <Button size="sm" onClick={() => setConfirmClose(true)} className="no-print">
                <Lock className="h-4 w-4" aria-hidden="true" /> Close trip
              </Button>
            ) : (
              <Button size="sm" variant="secondary" loading={busy} onClick={() => void run(() => act("reopenTrip"))} className="no-print">
                <Unlock className="h-4 w-4" aria-hidden="true" /> Reopen
              </Button>
            ))}
        </div>
        {confirmClose && (
          <div className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
            Closing locks all expenses and the route. You can reopen later.
            <div className="mt-2 flex gap-2">
              <Button size="sm" loading={busy} onClick={() => void run(async () => { await act("closeTrip"); setConfirmClose(false); })}>
                Yes, close trip
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirmClose(false)}>Cancel</Button>
            </div>
          </div>
        )}
        {error && <div className="mt-3"><ErrorBox message={error} /></div>}
      </Card>

      {state.expenses.length === 0 ? (
        <Empty icon={<Wallet className="h-8 w-8" />} title="No spending to analyse yet" hint="Add expenses and charts appear here." />
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2 text-center">
            {[
              ["Total cost", formatMoney(a.totalMinor, cur)],
              ["Per person (avg)", formatMoney(Math.round(a.totalMinor / Math.max(1, state.members.length)), cur)],
              ["Expenses", String(a.expenseCount)],
            ].map(([k, v]) => (
              <Card key={k} className="!p-3">
                <p className="text-xs text-slate-500">{k}</p>
                <p className="text-base font-bold tabular-nums sm:text-lg">{v}</p>
              </Card>
            ))}
          </div>

          <Card>
            <h3 className="mb-1 font-semibold">{open ? "If everyone settled now" : "Settlement plan"}</h3>
            <p className="mb-3 text-xs text-slate-500">
              {state.settlement.length === 0
                ? "No payments needed."
                : `${state.settlement.length} payment${state.settlement.length === 1 ? "" : "s"}, the minimum possible.`}
            </p>
            <ul className="space-y-2">
              {state.settlement.map((t, i) => {
                const to = state.members.find((m) => m.id === t.to);
                const toName = to?.displayName ?? memberName(state, t.to);
                const canUpi = cur === "INR" && Boolean(to?.upiId) && t.from === state.me.memberId;
                return (
                  <li key={i} className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 p-3 text-sm">
                    <span><b>{memberName(state, t.from)}</b> pays <b>{toName}</b></span>
                    <span className="ml-auto font-bold tabular-nums">{formatMoney(t.amountMinor, cur)}</span>
                    {canUpi && to?.upiId && (
                      <a
                        className="no-print w-full rounded-lg bg-emerald-600 py-2 text-center font-medium text-white sm:w-auto sm:px-3"
                        href={`upi://pay?pa=${encodeURIComponent(to.upiId)}&pn=${encodeURIComponent(toName)}&am=${upiAmount(t.amountMinor)}&cu=INR&tn=${encodeURIComponent(trip.name)}`}
                      >
                        Pay via UPI
                      </a>
                    )}
                  </li>
                );
              })}
            </ul>
            <div className="no-print mt-3 flex flex-wrap gap-2">
              <a
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-emerald-600 px-3.5 text-sm font-medium text-white hover:bg-emerald-700"
                target="_blank"
                rel="noreferrer"
                href={`https://wa.me/?text=${encodeURIComponent(settlementText())}`}
              >
                <Share2 className="h-4 w-4" aria-hidden="true" />WhatsApp
              </a>
              <Button size="sm" variant="secondary" onClick={() => window.print()}><Printer className="h-4 w-4" aria-hidden="true" /> Print / PDF</Button>
              <Button size="sm" variant="secondary" onClick={exportCsv}><Download className="h-4 w-4" aria-hidden="true" /> CSV</Button>
            </div>
          </Card>

          <Card>
            <h3 className="mb-2 font-semibold">Spending by category</h3>
            <div className="h-56" role="img" aria-label="Spending by category chart">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={a.byCategory.map((c) => ({ name: catMeta(c.category).label, value: major(c.amountMinor), id: c.category }))}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={50}
                    outerRadius={85}
                    paddingAngle={2}
                  >
                    {a.byCategory.map((c) => <Cell key={c.category} fill={catMeta(c.category).color} />)}
                  </Pie>
                  <Tooltip formatter={money} />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <ul className="mt-1 grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
              {a.byCategory.map((c) => (
                <li key={c.category} className="flex justify-between">
                  <span className="text-slate-600">{catMeta(c.category).label}</span>
                  <span className="tabular-nums">{formatMoney(c.amountMinor, cur)}</span>
                </li>
              ))}
            </ul>
          </Card>

          <Card>
            <h3 className="mb-2 font-semibold">Day-wise spending</h3>
            <div className="h-56" role="img" aria-label="Day-wise spending chart">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={a.byDay.map((d) => ({ label: d.label, amount: major(d.amountMinor) }))}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="label" fontSize={12} />
                  <YAxis fontSize={12} width={48} />
                  <Tooltip formatter={money} />
                  <Bar dataKey="amount" name="Spent" fill="#4f46e5" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card>
            <h3 className="mb-2 font-semibold">Paid vs consumed</h3>
            <div className="h-56" role="img" aria-label="Paid versus consumed per person chart">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={a.perPerson.map((p) => ({ name: p.name, Paid: major(p.paid), Consumed: major(p.consumed) }))}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="name" fontSize={12} />
                  <YAxis fontSize={12} width={48} />
                  <Tooltip formatter={money} />
                  <Legend />
                  <Bar dataKey="Paid" fill="#10b981" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Consumed" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-slate-500">
                    <th className="py-1">Person</th>
                    <th className="text-right">Paid</th>
                    <th className="text-right">Consumed</th>
                    <th className="text-right">Net</th>
                  </tr>
                </thead>
                <tbody>
                  {a.perPerson.map((p) => (
                    <tr key={p.memberId} className="border-t border-slate-100">
                      <td className="py-1.5">{p.name}</td>
                      <td className="text-right tabular-nums">{formatMoney(p.paid, cur)}</td>
                      <td className="text-right tabular-nums">{formatMoney(p.consumed, cur)}</td>
                      <td className={`text-right font-medium tabular-nums ${p.net > 0 ? "text-emerald-600" : p.net < 0 ? "text-rose-600" : "text-slate-500"}`}>
                        {p.net > 0 ? "+" : ""}{formatMoney(p.net, cur)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
