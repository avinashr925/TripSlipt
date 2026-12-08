import { computeBalances, settle, type ExpenseRecord } from "../finance";
import { buildAnalysis } from "../analysis";
import type { ActivityDTO, ExpenseDTO, MemberDTO, StateDTO, StopDTO, TripDTO } from "../types";
import { db, must } from "./db";
import type { ActivityRow, ExpenseWithSharesRow, MemberRow, StopRow, TripRow } from "./db-types";
import { AppError } from "./errors";
import { normalizeSuggestions } from "./gemini";

export const tripFromRow = (r: TripRow): TripDTO => ({
  id: r.id,
  name: r.name,
  origin: r.origin,
  destination: r.destination,
  startDate: r.start_date,
  endDate: r.end_date,
  currency: r.currency,
  joinCode: r.join_code,
  status: r.status,
  closedAt: r.closed_at,
});

export async function loadState(tripId: string, uid: string): Promise<StateDTO> {
  const c = db();
  const [tripRow, memberRows, stopRows, expenseRows, activityRows] = await Promise.all([
    must<TripRow | null>(c.from("trips").select("*").eq("id", tripId).maybeSingle()),
    must<MemberRow[]>(c.from("members").select("*").eq("trip_id", tripId).order("joined_at").order("created_at")),
    must<StopRow[]>(c.from("stops").select("*").eq("trip_id", tripId).order("position")),
    must<ExpenseWithSharesRow[]>(
      c.from("expenses")
        .select("*, expense_shares(*)")
        .eq("trip_id", tripId)
        .is("deleted_at", null)
        .order("expense_date", { ascending: false }),
    ),
    must<ActivityRow[]>(
      c.from("activity_log").select("id,text,created_at").eq("trip_id", tripId).order("id", { ascending: false }).limit(40),
    ),
  ]);
  if (!tripRow) throw new AppError(404, "trip_not_found", "Trip not found.");
  const meRow = memberRows.find((m) => m.user_id === uid);
  if (!meRow) throw new AppError(403, "not_a_member", "You are not a member of this trip.");

  const trip = tripFromRow(tripRow);
  const members: MemberDTO[] = memberRows.map((m) => ({
    id: m.id,
    displayName: m.display_name,
    role: m.role,
    joinedAt: m.joined_at,
    leftAt: m.left_at,
    upiId: m.upi_id,
    isMe: m.user_id === uid,
    claimed: m.user_id !== null,
  }));
  const stops: StopDTO[] = stopRows.map((s) => ({
    id: s.id,
    kind: s.kind,
    name: s.name,
    lat: s.lat,
    lng: s.lng,
    arrivalAt: s.arrival_at,
    departureAt: s.departure_at,
    stayMinutes: s.stay_minutes,
    notes: s.notes,
    modeToNext: s.mode_to_next,
    version: s.version,
    suggestions: normalizeSuggestions(s.suggestions),
  }));
  const expenses: ExpenseDTO[] = expenseRows.map((e) => ({
    id: e.id,
    title: e.title,
    amountMinor: Number(e.amount_minor),
    category: e.category,
    expenseDate: e.expense_date,
    paidBy: e.paid_by,
    splitType: e.split_type,
    isFixed: e.is_fixed,
    createdBy: e.created_by,
    version: e.version,
    createdAt: e.created_at,
    shares: (e.expense_shares ?? []).map((s) => ({
      memberId: s.member_id,
      shareMinor: Number(s.share_minor),
      adminOverride: s.admin_override,
    })),
  }));

  const records: ExpenseRecord[] = expenses.map((e) => ({
    id: e.id,
    amountMinor: e.amountMinor,
    paidBy: e.paidBy,
    shares: Object.fromEntries(e.shares.map((s) => [s.memberId, s.shareMinor])),
  }));
  const balances = computeBalances(members.map((m) => m.id), records);
  const settlement = settle(balances);
  const names = Object.fromEntries(members.map((m) => [m.id, m.displayName]));
  const analysis = buildAnalysis(expenses, balances, names, trip.startDate, trip.endDate);
  const activity: ActivityDTO[] = activityRows.map((a) => ({ id: a.id, text: a.text, createdAt: a.created_at }));

  return {
    trip,
    me: { memberId: meRow.id, role: meRow.role },
    members,
    stops,
    expenses,
    balances,
    settlement,
    analysis,
    activity,
    serverTime: Date.now(),
  };
}
