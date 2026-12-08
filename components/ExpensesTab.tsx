"use client";
import { Bed, CircleDollarSign, Lock, Pencil, Plus, Receipt, ShoppingBag, Ticket, Truck, UtensilsCrossed } from "lucide-react";
import { useMemo, useState } from "react";
import { CATEGORIES } from "@/lib/constants";
import { dayKey, formatDateTime, formatDayLabel, formatMoney } from "@/lib/format";
import type { Category, ExpenseDTO } from "@/lib/types";
import { ExpenseSheet } from "./ExpenseSheet";
import { isAdmin, isOpen, memberName, type TabProps } from "./tabs";
import { Badge, Button, Card, Empty, Sheet } from "./ui";

const ICONS: Record<Category, typeof Bed> = {
  stay: Bed,
  food: UtensilsCrossed,
  transport: Truck,
  activities: Ticket,
  shopping: ShoppingBag,
  other: CircleDollarSign,
};

const FALLBACK_CATEGORY = { id: "other" as const, label: "Other", color: "#64748b" };

export function ExpensesTab({ state, act, nowMs }: TabProps) {
  const [form, setForm] = useState<{ editing: ExpenseDTO | null; fixed: boolean } | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const open = isOpen(state);
  const cur = state.trip.currency;
  const detail = state.expenses.find((e) => e.id === detailId) ?? null;
  const canEdit = (e: ExpenseDTO) => open && (isAdmin(state) || e.createdBy === state.me.memberId);

  const dayGroups = useMemo(() => {
    const groups = new Map<string, ExpenseDTO[]>();
    for (const e of state.expenses) {
      const k = dayKey(e.expenseDate);
      const list = groups.get(k);
      if (list) list.push(e);
      else groups.set(k, [e]);
    }
    return [...groups.entries()];
  }, [state.expenses]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-xs text-slate-500">Total spent</p>
          <p className="text-2xl font-bold tabular-nums">{formatMoney(state.analysis.totalMinor, cur)}</p>
        </div>
        {open && <Button variant="secondary" size="sm" onClick={() => setForm({ editing: null, fixed: true })}>Add planned cost</Button>}
      </div>
      {!open && (
        <p className="flex items-center gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
          <Lock className="h-4 w-4" aria-hidden="true" /> Trip is closed. Expenses are read-only.
        </p>
      )}

      {state.expenses.length === 0 ? (
        <Empty
          icon={<Receipt className="h-8 w-8" />}
          title="No expenses yet"
          hint="Add what you've paid for. Pick who it's split with and everyone's balance updates."
          action={
            open ? (
              <Button onClick={() => setForm({ editing: null, fixed: false })}>
                <Plus className="h-4 w-4" aria-hidden="true" /> Add expense
              </Button>
            ) : undefined
          }
        />
      ) : (
        dayGroups.map(([day, list]) => (
          <section key={day}>
            <h3 className="mb-1 flex justify-between px-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <span>{formatDayLabel(day)}</span>
              <span className="tabular-nums">{formatMoney(list.reduce((s, e) => s + e.amountMinor, 0), cur)}</span>
            </h3>
            <ul className="space-y-2">
              {list.map((e) => {
                const cat = CATEGORIES.find((c) => c.id === e.category) ?? FALLBACK_CATEGORY;
                const Icon = ICONS[e.category];
                return (
                  <li key={e.id}>
                    <button
                      type="button"
                      onClick={() => setDetailId(e.id)}
                      className="flex w-full items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3 text-left shadow-sm transition hover:border-indigo-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                    >
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white" style={{ background: cat.color }}>
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5">
                          <span className="truncate font-medium">{e.title}</span>
                          {e.isFixed && <Badge tone="indigo">Planned</Badge>}
                        </span>
                        <span className="block truncate text-xs text-slate-500">
                          Paid by {e.paidBy === state.me.memberId ? "you" : memberName(state, e.paidBy)} · split {e.shares.length} way{e.shares.length === 1 ? "" : "s"}
                          {e.shares.some((s) => s.adminOverride) && " · override"}
                        </span>
                      </span>
                      <span className="font-semibold tabular-nums">{formatMoney(e.amountMinor, cur)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}

      {state.activity.length > 0 && (
        <Card>
          <h3 className="mb-2 text-sm font-semibold">Recent activity</h3>
          <ul className="space-y-1.5 text-sm text-slate-600">
            {state.activity.slice(0, 8).map((a) => (
              <li key={a.id} className="flex justify-between gap-3">
                <span>{a.text}</span>
                <span className="shrink-0 text-xs text-slate-500">{formatDateTime(a.createdAt)}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {open && state.expenses.length > 0 && (
        <button
          type="button"
          onClick={() => setForm({ editing: null, fixed: false })}
          aria-label="Add expense"
          className="no-print fixed bottom-24 right-4 z-30 flex h-14 items-center gap-2 rounded-full bg-indigo-600 px-5 font-semibold text-white shadow-lg hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 active:scale-95"
        >
          <Plus className="h-5 w-5" aria-hidden="true" /> Expense
        </button>
      )}

      <Sheet open={Boolean(detail)} onClose={() => setDetailId(null)} title={detail?.title ?? ""}>
        {detail && (
          <div className="space-y-3">
            <div className="flex items-baseline justify-between">
              <span className="text-3xl font-bold tabular-nums">{formatMoney(detail.amountMinor, cur)}</span>
              <span className="text-sm text-slate-500">{formatDateTime(detail.expenseDate)}</span>
            </div>
            <p className="text-sm text-slate-600">
              Paid by <b>{memberName(state, detail.paidBy)}</b> · {detail.splitType === "equal" ? "equal split" : "exact amounts"}
              {detail.isFixed ? " · planned cost" : ""}
            </p>
            <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
              {detail.shares.map((s) => (
                <li key={s.memberId} className="flex items-center justify-between px-3 py-2 text-sm">
                  <span>{memberName(state, s.memberId)} {s.adminOverride && <Badge tone="amber">Admin override</Badge>}</span>
                  <span className="tabular-nums">{formatMoney(s.shareMinor, cur)}</span>
                </li>
              ))}
            </ul>
            {canEdit(detail) && (
              <Button className="w-full" variant="secondary" onClick={() => { setForm({ editing: detail, fixed: detail.isFixed }); setDetailId(null); }}>
                <Pencil className="h-4 w-4" aria-hidden="true" /> Edit or delete
              </Button>
            )}
          </div>
        )}
      </Sheet>
      <ExpenseSheet open={form !== null} onClose={() => setForm(null)} state={state} act={act} nowMs={nowMs} editing={form?.editing ?? null} startFixed={form?.fixed} />
    </div>
  );
}
