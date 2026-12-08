"use client";
import { ShieldCheck } from "lucide-react";
import { useMemo, useState } from "react";
import { CATEGORIES } from "@/lib/constants";
import { FinanceError, isEligible, splitEqual, type MemberTiming } from "@/lib/finance";
import { formatMoney, fromLocalInput, minorToInput, parseAmountToMinor, toLocalInput } from "@/lib/format";
import type { Category, ExpenseDTO, SplitType, StateDTO } from "@/lib/types";
import { isAdmin, useRunner, type ActFn } from "./tabs";
import { Avatar, Badge, Button, ErrorBox, Field, Input, Select, Sheet } from "./ui";

interface Props {
  open: boolean;
  onClose: () => void;
  state: StateDTO;
  act: ActFn;
  nowMs: () => number;
  editing: ExpenseDTO | null;
  startFixed?: boolean;
}

export function ExpenseSheet(p: Props) {
  const [gen, setGen] = useState(0); // bump = reload latest server copy after a conflict
  const expense = p.editing ? p.state.expenses.find((e) => e.id === p.editing?.id) ?? null : null;
  if (!p.open) return null;
  return (
    <ExpenseForm
      key={gen}
      {...p}
      editing={p.editing ? expense : null}
      gone={Boolean(p.editing) && !expense}
      onReload={() => setGen((g) => g + 1)}
    />
  );
}

function ExpenseForm({
  onClose,
  state,
  act,
  nowMs,
  editing,
  startFixed,
  gone,
  onReload,
}: Props & { gone: boolean; onReload: () => void }) {
  const admin = isAdmin(state);
  const currency = state.trip.currency;
  const timingById = useMemo(
    () =>
      new Map<string, MemberTiming>(
        state.members.map((m) => [
          m.id,
          { id: m.id, joinedAt: Date.parse(m.joinedAt), leftAt: m.leftAt ? Date.parse(m.leftAt) : null },
        ]),
      ),
    [state.members],
  );

  const [title, setTitle] = useState(editing?.title ?? "");
  const [amountStr, setAmountStr] = useState(editing ? minorToInput(editing.amountMinor) : "");
  const [category, setCategory] = useState<Category>(editing?.category ?? "food");
  const initialDateInput = editing ? toLocalInput(editing.expenseDate) : toLocalInput(Math.ceil(nowMs() / 60000) * 60000);
  const [dateStr, setDateStr] = useState(initialDateInput);
  const [paidBy, setPaidBy] = useState(editing?.paidBy ?? state.me.memberId);
  const [splitType, setSplitType] = useState<SplitType>(editing?.splitType ?? "equal");
  const [isFixed, setIsFixed] = useState(editing?.isFixed ?? startFixed ?? false);
  const startVersion = useState(editing?.version ?? null)[0];
  const resolvedIso = editing && dateStr === initialDateInput ? editing.expenseDate : fromLocalInput(dateStr);
  const at = Date.parse(resolvedIso ?? "") || nowMs();

  const eligible = (id: string) => {
    const t = timingById.get(id);
    return t ? isEligible(t, at) : false;
  };

  // unchecked: eligible people the user switched off. overrides: ineligible people an admin switched on.
  const [unchecked, setUnchecked] = useState<Set<string>>(() => {
    if (!editing) return new Set();
    const inSplit = new Set(editing.shares.map((s) => s.memberId));
    return new Set(state.members.filter((m) => !inSplit.has(m.id)).map((m) => m.id));
  });
  const [overrides, setOverrides] = useState<Set<string>>(() => {
    if (!editing) return new Set();
    const editAt = Date.parse(editing.expenseDate);
    return new Set(
      editing.shares
        .map((s) => s.memberId)
        .filter((id) => {
          const t = timingById.get(id);
          return t ? !isEligible(t, editAt) : false;
        }),
    );
  });
  const [exact, setExact] = useState<Record<string, string>>(() =>
    editing?.splitType === "exact" ? Object.fromEntries(editing.shares.map((s) => [s.memberId, minorToInput(s.shareMinor)])) : {},
  );
  const { busy, error, run } = useRunner();
  const [conflict, setConflict] = useState(false);

  const included = (id: string) => (eligible(id) ? !unchecked.has(id) : overrides.has(id));
  const participants = state.members.filter((m) => included(m.id)).map((m) => m.id);
  const amountMinor = parseAmountToMinor(amountStr);

  let preview: Record<string, number> | null = null;
  let exactSum = 0;
  let exactInvalid = false;
  if (amountMinor && participants.length && splitType === "equal") {
    try {
      preview = splitEqual(amountMinor, participants);
    } catch (e) {
      if (!(e instanceof FinanceError)) throw e;
    }
  }
  if (splitType === "exact") {
    for (const id of participants) {
      const raw = (exact[id] ?? "").trim();
      if (raw !== "") {
        const parsed = parseAmountToMinor(raw);
        if (parsed === null) exactInvalid = true;
        else exactSum += parsed;
      }
    }
  }
  const remaining = (amountMinor ?? 0) - exactSum;

  const toggle = (id: string) => {
    if (eligible(id)) {
      setUnchecked((s) => {
        const n = new Set(s);
        if (n.has(id)) n.delete(id);
        else n.add(id);
        return n;
      });
    } else if (admin) {
      setOverrides((s) => {
        const n = new Set(s);
        if (n.has(id)) n.delete(id);
        else n.add(id);
        return n;
      });
    }
  };
  const fillEqual = () => {
    if (!amountMinor || !participants.length) return;
    const eq = splitEqual(amountMinor, participants);
    setExact(Object.fromEntries(Object.entries(eq).map(([id, v]) => [id, minorToInput(v)])));
  };

  const valid =
    Boolean(title.trim()) &&
    Boolean(amountMinor && amountMinor > 0) &&
    participants.length > 0 &&
    (splitType === "equal" || (!exactInvalid && remaining === 0));

  const save = () =>
    run(async () => {
      if (!amountMinor) throw new Error("Enter a valid amount, e.g. 1200 or 1200.50");
      if (splitType === "exact" && exactInvalid) throw new Error("Enter valid numbers (up to 2 decimals) for each person.");
      if (splitType === "exact" && remaining !== 0) {
        throw new Error(`Amounts differ from the total by ${formatMoney(Math.abs(remaining), currency)}`);
      }
      const payload: Record<string, unknown> = {
        expenseId: editing?.id ?? null,
        version: startVersion,
        title,
        amountMinor,
        category,
        splitType,
        paidBy,
        isFixed,
        expenseDate: resolvedIso,
        participants,
        overrideIds: participants.filter((id) => !eligible(id)),
      };
      if (splitType === "exact") {
        payload.exact = Object.fromEntries(participants.map((id) => [id, parseAmountToMinor(exact[id] ?? "") ?? 0]));
      }
      try {
        await act("saveExpense", payload);
        onClose();
      } catch (e) {
        if ((e as { code?: string }).code === "version_conflict") setConflict(true);
        throw e;
      }
    });

  const remove = () => {
    if (!editing || !window.confirm(`Delete "${editing.title}"?`)) return;
    void run(async () => {
      await act("deleteExpense", { expenseId: editing.id });
      onClose();
    });
  };

  return (
    <Sheet open onClose={onClose} title={editing ? "Edit expense" : isFixed ? "Add planned cost" : "Add expense"}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        {gone && <ErrorBox message="This expense was deleted by someone else." />}
        <div className="grid grid-cols-5 gap-3">
          <div className="col-span-3">
            <Field label={`Amount (${currency})`}>
              <Input
                required
                autoFocus={!editing}
                inputMode="decimal"
                value={amountStr}
                onChange={(e) => setAmountStr(e.target.value)}
                placeholder="1200"
                className="h-14 text-2xl font-semibold"
              />
            </Field>
          </div>
          <div className="col-span-2">
            <Field label="Paid by">
              <Select value={paidBy} onChange={(e) => setPaidBy(e.target.value)} className="h-14">
                {state.members.map((m) => <option key={m.id} value={m.id}>{m.isMe ? "You" : m.displayName}</option>)}
              </Select>
            </Field>
          </div>
        </div>
        {amountStr && !amountMinor && <p className="-mt-2 text-xs text-rose-600">Use digits with up to 2 decimals, e.g. 1200 or 1200.50</p>}
        <Field label="What for?"><Input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Dinner at Jaipur" maxLength={120} /></Field>

        <div role="radiogroup" aria-label="Category" className="flex flex-wrap gap-2">
          {CATEGORIES.map((c) => (
            <button
              type="button"
              key={c.id}
              role="radio"
              aria-checked={category === c.id}
              onClick={() => setCategory(c.id)}
              className={`min-h-10 rounded-full border px-3.5 py-2 text-sm font-medium transition ${category === c.id ? "border-transparent text-white" : "border-slate-300 bg-white text-slate-700"}`}
              style={category === c.id ? { background: c.color } : undefined}
            >
              {c.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Date & time"><Input type="datetime-local" value={dateStr} onChange={(e) => setDateStr(e.target.value)} required /></Field>
          <label className="flex min-h-11 items-center gap-2 text-sm text-slate-700 sm:items-end sm:pb-2.5">
            <input type="checkbox" className="h-5 w-5 rounded accent-indigo-600" checked={isFixed} onChange={(e) => setIsFixed(e.target.checked)} />
            Pre-booked / fixed cost
          </label>
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-medium text-slate-600">Split between</span>
            <div className="inline-flex rounded-lg bg-slate-200 p-0.5 text-xs" role="group" aria-label="Split type">
              {(["equal", "exact"] as const).map((t) => (
                <button
                  type="button"
                  key={t}
                  aria-pressed={splitType === t}
                  onClick={() => setSplitType(t)}
                  className={`rounded-md px-3 py-1 font-medium ${splitType === t ? "bg-white shadow-sm" : "text-slate-600"}`}
                >
                  {t === "equal" ? "Equal" : "Exact"}
                </button>
              ))}
            </div>
          </div>
          <ul className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white">
            {state.members.map((m) => {
              const t = timingById.get(m.id);
              const ok = t ? isEligible(t, at) : false;
              const why = t && t.joinedAt > at ? "Joined after this date" : "Left before this date";
              const on = included(m.id);
              const disabled = !ok && !admin;
              return (
                <li key={m.id} className={`flex min-h-12 items-center gap-3 px-3 py-2 ${disabled ? "bg-slate-50 opacity-60" : ""}`}>
                  <label className={`flex min-w-0 flex-1 items-center gap-3 ${disabled ? "cursor-not-allowed" : "cursor-pointer"}`}>
                    <input
                      type="checkbox"
                      className="h-5 w-5 shrink-0 rounded accent-indigo-600"
                      checked={on}
                      disabled={disabled}
                      onChange={() => toggle(m.id)}
                      aria-label={`Include ${m.displayName}`}
                    />
                    <Avatar name={m.displayName} size={28} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{m.isMe ? "You" : m.displayName}</p>
                      {!ok && <p className="text-xs text-slate-500">{why}{admin ? (on ? "" : ". Tick to include anyway") : ""}</p>}
                    </div>
                  </label>
                  {!ok && on && <Badge tone="amber"><ShieldCheck className="mr-1 h-3 w-3" aria-hidden="true" />Admin override</Badge>}
                  {on && splitType === "equal" && preview && (
                    <span className="text-sm tabular-nums text-slate-600">{formatMoney(preview[m.id] ?? 0, currency)}</span>
                  )}
                  {on && splitType === "exact" && (
                    <Input
                      inputMode="decimal"
                      value={exact[m.id] ?? ""}
                      onChange={(e) => setExact((x) => ({ ...x, [m.id]: e.target.value }))}
                      placeholder="0"
                      className="h-10 w-24 text-right"
                      aria-label={`Amount for ${m.displayName}`}
                    />
                  )}
                </li>
              );
            })}
          </ul>
          {splitType === "exact" && (
            <div className="mt-2 flex items-center justify-between gap-2 text-sm">
              <span className={exactInvalid ? "text-rose-600" : remaining === 0 ? "text-emerald-700" : "text-rose-600"}>
                {exactInvalid
                  ? "Enter valid numbers (up to 2 decimals)"
                  : remaining === 0
                    ? "Amounts match the total"
                    : `${remaining > 0 ? "Left to assign" : "Over by"} ${formatMoney(Math.abs(remaining), currency)}`}
              </span>
              <Button type="button" size="sm" variant="secondary" onClick={fillEqual} disabled={!amountMinor}>Split equally</Button>
            </div>
          )}
          {splitType === "equal" && participants.length > 0 && (
            <p className="mt-2 text-xs text-slate-500">Leftover paise are assigned deterministically so shares always add up exactly.</p>
          )}
        </div>

        {error && <ErrorBox message={error} />}
        {conflict && (
          <Button type="button" variant="secondary" className="w-full" onClick={onReload}>
            Load the latest version (discards my changes)
          </Button>
        )}
        <div className="flex gap-2">
          {editing && <Button type="button" variant="danger" onClick={remove} disabled={busy}>Delete</Button>}
          <Button type="submit" size="lg" className="flex-1" loading={busy} disabled={!valid || gone}>
            {editing ? "Save changes" : "Add expense"}
          </Button>
        </div>
      </form>
    </Sheet>
  );
}
