import { FinanceError, findIneligible, isEligible, splitEqual, validateExact, type MemberTiming } from "../finance";
import { CATEGORY_IDS, CURRENCIES, MODE_IDS } from "../constants";
import { dayStartMs } from "../format";
import { assertOpen, logActivity, requireAdmin, requireMember } from "./access";
import { postSystemMessage } from "./chat";
import { db, dbError, must } from "./db";
import type { ExpenseWithSharesRow, MemberRow, StopRow, TripRow } from "./db-types";
import { createDemoTrip } from "./demo";
import { AppError } from "./errors";
import { answerTripQuestion, generateStopIntelligence, normalizeSuggestions } from "./gemini";
import * as v from "./validate";

type Body = Record<string, unknown>;
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function newJoinCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length] ?? "A").join("");
}

/* ---------------- trips ---------------- */

async function createTrip(uid: string, b: Body) {
  const name = v.str(b, "name", 80);
  const origin = v.str(b, "origin", 80);
  const destination = v.str(b, "destination", 80);
  const startDate = v.dateOnly(b, "startDate");
  const endDate = v.dateOnly(b, "endDate");
  if (endDate < startDate) throw new AppError(400, "invalid_input", "End date cannot be before the start date.");
  const currency = v.oneOf(b, "currency", CURRENCIES);
  const displayName = v.str(b, "displayName", 40);

  let trip: TripRow | null = null;
  for (let i = 0; i < 5 && !trip; i++) {
    const { data, error } = await db()
      .from("trips")
      .insert({ name, origin, destination, start_date: startDate, end_date: endDate, currency, join_code: newJoinCode(), created_by: uid })
      .select()
      .single();
    if (!error) trip = data as TripRow;
    else if (error.code !== "23505") dbError(error);
  }
  if (!trip) throw new AppError(500, "join_code", "Could not generate a join code. Try again.");

  // The creator is on the trip from day 1 even if the trip is created after it started.
  const joinedAt = new Date(Math.min(Date.now(), dayStartMs(startDate))).toISOString();
  const member = await must<{ id: string }>(
    db().from("members")
      .insert({ trip_id: trip.id, user_id: uid, display_name: displayName, role: "admin", joined_at: joinedAt })
      .select("id")
      .single(),
  );
  await must(
    db().from("stops").insert([
      { trip_id: trip.id, kind: "origin", position: 1000, name: origin, mode_to_next: "car_cab" },
      { trip_id: trip.id, kind: "destination", position: 2000, name: destination, mode_to_next: "car_cab" },
    ]),
  );
  await logActivity(trip.id, member.id, `${displayName} created the trip`);
  return { tripId: trip.id };
}

async function joinTrip(uid: string, b: Body) {
  const code = v.str(b, "code", 12).toUpperCase();
  const displayName = v.str(b, "displayName", 40);
  const trip = await must<TripRow | null>(db().from("trips").select("*").eq("join_code", code).maybeSingle());
  if (!trip) throw new AppError(404, "bad_code", "No trip found for that code.");
  const existing = await must<{ id: string } | null>(
    db().from("members").select("id").eq("trip_id", trip.id).eq("user_id", uid).maybeSingle(),
  );
  if (existing) return { tripId: trip.id };
  if (trip.status !== "open") throw new AppError(409, "trip_closed", "This trip is closed, so new members cannot join.");
  // joined_at is recorded by the server at the moment of joining: this drives the late-joiner rule.
  const { data, error } = await db()
    .from("members")
    .insert({ trip_id: trip.id, user_id: uid, display_name: displayName, role: "member", joined_at: new Date().toISOString() })
    .select("id")
    .single();
  if (error && error.code !== "23505") dbError(error);
  const joined = data as { id: string } | null;
  if (joined) {
    await logActivity(trip.id, joined.id, `${displayName} joined the trip`);
    await postSystemMessage(trip.id, joined.id, displayName, `${displayName} joined the trip`, {
      event: "member_joined",
      tab: "people",
      refId: joined.id,
    });
  }
  return { tripId: trip.id };
}

async function updateTrip(uid: string, b: Body) {
  const { trip } = await requireAdmin(b.tripId, uid);
  assertOpen(trip);
  const name = v.str(b, "name", 80);
  const startDate = v.dateOnly(b, "startDate");
  const endDate = v.dateOnly(b, "endDate");
  if (endDate < startDate) throw new AppError(400, "invalid_input", "End date cannot be before the start date.");
  await must(db().from("trips").update({ name, start_date: startDate, end_date: endDate }).eq("id", trip.id));
  return {};
}

async function setTripStatus(uid: string, b: Body, status: "open" | "closed") {
  const { trip, me } = await requireAdmin(b.tripId, uid);
  if (trip.status === status) return {};
  // Updating the trip row takes the same row lock as ts_save_expense, so a close can't interleave with a save.
  await must(
    db().from("trips")
      .update({ status, closed_at: status === "closed" ? new Date().toISOString() : null })
      .eq("id", trip.id),
  );
  const msg = status === "closed" ? `${me.display_name} closed the trip` : `${me.display_name} reopened the trip`;
  await logActivity(trip.id, me.id, msg);
  await postSystemMessage(trip.id, me.id, me.display_name, msg, {
    event: status === "closed" ? "trip_closed" : "trip_reopened",
    tab: "summary",
  });
  return {};
}

/* ---------------- members ---------------- */

async function updateProfile(uid: string, b: Body) {
  const { trip, me } = await requireMember(b.tripId, uid);
  const patch: Record<string, unknown> = {};
  if ("displayName" in b) patch.display_name = v.str(b, "displayName", 40);
  if ("upiId" in b) {
    const upi = v.optStr(b, "upiId", 80);
    if (upi && !/^[\w.\-]{2,}@[\w.\-]{2,}$/.test(upi)) {
      throw new AppError(400, "invalid_input", "UPI ID looks invalid (example: name@bank).");
    }
    patch.upi_id = upi;
  }
  if (Object.keys(patch).length) {
    await must(db().from("members").update(patch).eq("id", me.id).eq("trip_id", trip.id));
  }
  return {};
}

async function otherAdminExists(tripId: string, exceptMemberId: string): Promise<boolean> {
  const rows = await must<{ id: string }[]>(
    db().from("members").select("id").eq("trip_id", tripId).eq("role", "admin").neq("id", exceptMemberId),
  );
  return rows.length > 0;
}

async function updateMember(uid: string, b: Body) {
  const { trip, me } = await requireAdmin(b.tripId, uid);
  assertOpen(trip);
  const memberId = v.uuid(b, "memberId");
  const target = await must<MemberRow | null>(
    db().from("members").select("*").eq("id", memberId).eq("trip_id", trip.id).maybeSingle(),
  );
  if (!target) throw new AppError(404, "member_not_found", "Member not found.");
  const patch: Record<string, unknown> = {};
  if ("role" in b) {
    const role = v.oneOf(b, "role", ["admin", "member"] as const);
    if (role === "member" && target.role === "admin" && !(await otherAdminExists(trip.id, target.id))) {
      throw new AppError(422, "last_admin", "A trip needs at least one admin.");
    }
    patch.role = role;
  }
  const joinedAt = "joinedAt" in b ? (v.iso(b, "joinedAt") ?? target.joined_at) : target.joined_at;
  const leftAt = "leftAt" in b ? v.iso(b, "leftAt", false) : target.left_at;
  if (leftAt && Date.parse(leftAt) < Date.parse(joinedAt)) {
    throw new AppError(422, "invalid_input", "Leave time cannot be before the join time.");
  }
  if ("joinedAt" in b) patch.joined_at = joinedAt;
  if ("leftAt" in b) patch.left_at = leftAt;
  if (Object.keys(patch).length === 0) return {};
  await must(db().from("members").update(patch).eq("id", target.id).eq("trip_id", trip.id));
  if ("leftAt" in b) {
    const msg = leftAt ? `${target.display_name} left the trip` : `${target.display_name} is active again`;
    await logActivity(trip.id, me.id, leftAt ? `${target.display_name} was marked as left` : `${target.display_name} is active again`);
    await postSystemMessage(trip.id, me.id, me.display_name, msg, {
      event: leftAt ? "member_left" : "member_active",
      tab: "people",
      refId: target.id,
    });
  }
  return {};
}

async function countRows(table: string, col: string, id: string): Promise<number> {
  const { count, error } = await db().from(table).select("*", { count: "exact", head: true }).eq(col, id);
  if (error) dbError(error);
  return count ?? 0;
}

async function removeMember(uid: string, b: Body) {
  const { trip, me } = await requireAdmin(b.tripId, uid);
  assertOpen(trip);
  const memberId = v.uuid(b, "memberId");
  const target = await must<MemberRow | null>(
    db().from("members").select("*").eq("id", memberId).eq("trip_id", trip.id).maybeSingle(),
  );
  if (!target) throw new AppError(404, "member_not_found", "Member not found.");
  if (target.role === "admin" && !(await otherAdminExists(trip.id, target.id))) {
    throw new AppError(422, "last_admin", "A trip needs at least one admin.");
  }
  const [paidCount, shareCount] = await Promise.all([
    countRows("expenses", "paid_by", memberId),
    countRows("expense_shares", "member_id", memberId),
  ]);
  if (paidCount + shareCount > 0) {
    throw new AppError(422, "member_has_expenses", "This member is part of expenses. Mark them as left instead of removing.");
  }
  await must(db().from("members").delete().eq("id", memberId).eq("trip_id", trip.id));
  await logActivity(trip.id, me.id, `${target.display_name} was removed`);
  return {};
}

/* ---------------- route ---------------- */

async function patchStop(
  tripId: string,
  stopId: string,
  fields: Record<string, unknown>,
  expectedVersion: number | null,
): Promise<StopRow["kind"]> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const cur = await must<Pick<StopRow, "version" | "kind"> | null>(
      db().from("stops").select("version,kind").eq("id", stopId).eq("trip_id", tripId).maybeSingle(),
    );
    if (!cur) throw new AppError(404, "stop_not_found", "Stop not found (it may have been deleted).");
    const conflict = new AppError(409, "version_conflict", "Someone else just changed this stop. Here is the latest version.");
    if (expectedVersion !== null && cur.version !== expectedVersion) throw conflict;
    const rows = await must<{ id: string }[]>(
      db().from("stops")
        .update({ ...fields, version: cur.version + 1, updated_at: new Date().toISOString() })
        .eq("id", stopId)
        .eq("trip_id", tripId)
        .eq("version", cur.version)
        .select("id"),
    );
    if (rows.length) return cur.kind;
    if (expectedVersion !== null) throw conflict;
    // field-level change (e.g. travel mode) raced with another write: retry on the fresh version
  }
  throw new AppError(409, "version_conflict", "Too many simultaneous edits. Please try again.");
}

function stopFields(b: Body, partial: boolean) {
  const f: Record<string, unknown> = {};
  const has = (k: string) => !partial || k in b;
  if (has("name")) f.name = v.str(b, "name", 80);
  if (has("lat") || has("lng")) {
    f.lat = v.optNum(b, "lat", -90, 90);
    f.lng = v.optNum(b, "lng", -180, 180);
  }
  if (has("arrivalAt")) f.arrival_at = v.iso(b, "arrivalAt", false);
  if (has("departureAt")) f.departure_at = v.iso(b, "departureAt", false);
  if (has("stayMinutes")) f.stay_minutes = v.optInt(b, "stayMinutes", 0, 60 * 24 * 60);
  if (has("notes")) f.notes = v.optStr(b, "notes", 1000);
  if (typeof f.arrival_at === "string" && typeof f.departure_at === "string" && Date.parse(f.departure_at) < Date.parse(f.arrival_at)) {
    throw new AppError(400, "invalid_input", "Departure cannot be before arrival.");
  }
  return f;
}

async function addStop(uid: string, b: Body) {
  const { trip, me } = await requireMember(b.tripId, uid);
  assertOpen(trip);
  const f = stopFields(b, false);
  const after = v.optUuid(b, "afterStopId");
  const { data, error } = await db().rpc("ts_insert_stop", {
    p_trip: trip.id,
    p_after: after,
    p_name: f.name,
    p_lat: f.lat ?? null,
    p_lng: f.lng ?? null,
    p_arrival: f.arrival_at ?? null,
    p_departure: f.departure_at ?? null,
    p_stay: f.stay_minutes ?? null,
    p_notes: f.notes ?? null,
  });
  if (error) dbError(error);
  const stopName = String(f.name);
  await logActivity(trip.id, me.id, `${me.display_name} added stop ${stopName}`);
  await postSystemMessage(trip.id, me.id, me.display_name, `${me.display_name} added stop ${stopName}`, {
    event: "stop_added",
    tab: "route",
    refId: String(data),
  });
  return { stopId: data };
}

async function updateStop(uid: string, b: Body) {
  const { trip, me } = await requireMember(b.tripId, uid);
  assertOpen(trip);
  const stopId = v.uuid(b, "stopId");
  const fields = stopFields(b, true);
  if ("modeToNext" in b) fields.mode_to_next = v.oneOf(b, "modeToNext", MODE_IDS);
  const expected = v.optInt(b, "version", 0, 1_000_000);
  if (Object.keys(fields).length === 0) return {};
  const kind = await patchStop(trip.id, stopId, fields, expected);
  if (typeof fields.name === "string" && (kind === "origin" || kind === "destination")) {
    const tripPatch = kind === "origin" ? { origin: fields.name } : { destination: fields.name };
    await must(db().from("trips").update(tripPatch).eq("id", trip.id));
  }
  if (fields.mode_to_next) {
    await logActivity(trip.id, me.id, `${me.display_name} changed a travel mode`);
    await postSystemMessage(trip.id, me.id, me.display_name, `${me.display_name} updated the route travel mode`, {
      event: "route_updated",
      tab: "route",
      refId: stopId,
    });
  } else if (fields.name || fields.arrival_at || fields.departure_at) {
    const label = typeof fields.name === "string" ? fields.name : "details";
    await postSystemMessage(trip.id, me.id, me.display_name, `${me.display_name} updated stop ${label}`, {
      event: "route_updated",
      tab: "route",
      refId: stopId,
    });
  }
  return {};
}

async function deleteStop(uid: string, b: Body) {
  const { trip, me } = await requireMember(b.tripId, uid);
  assertOpen(trip);
  const stopId = v.uuid(b, "stopId");
  const stop = await must<Pick<StopRow, "kind" | "name"> | null>(
    db().from("stops").select("kind,name").eq("id", stopId).eq("trip_id", trip.id).maybeSingle(),
  );
  if (!stop) return {}; // already deleted by someone else: idempotent
  if (stop.kind !== "stop") throw new AppError(422, "cannot_delete_endpoint", "Origin and destination cannot be deleted.");
  await must(db().from("stops").delete().eq("id", stopId).eq("trip_id", trip.id));
  await logActivity(trip.id, me.id, `${me.display_name} removed stop ${stop.name}`);
  await postSystemMessage(trip.id, me.id, me.display_name, `${me.display_name} removed stop ${stop.name}`, {
    event: "stop_removed",
    tab: "route",
  });
  return {};
}

async function moveStop(uid: string, b: Body) {
  const { trip } = await requireMember(b.tripId, uid);
  assertOpen(trip);
  const { error } = await db().rpc("ts_move_stop", {
    p_trip: trip.id,
    p_stop: v.uuid(b, "stopId"),
    p_after: v.optUuid(b, "afterStopId"),
  });
  if (error) dbError(error);
  return {};
}

async function suggest(uid: string, b: Body) {
  const { trip } = await requireMember(b.tripId, uid);
  const stopId = v.uuid(b, "stopId");
  const stops = await must<StopRow[]>(db().from("stops").select("*").eq("trip_id", trip.id).order("position"));
  const idx = stops.findIndex((s) => s.id === stopId);
  const stop = idx >= 0 ? stops[idx] : undefined;
  if (!stop) throw new AppError(404, "stop_not_found", "Stop not found.");
  const cached = normalizeSuggestions(stop.suggestions);
  if (cached && b.refresh !== true) return { suggestions: cached };
  const prev = idx > 0 ? stops[idx - 1] ?? null : null;
  const next = idx < stops.length - 1 ? stops[idx + 1] ?? null : null;
  const suggestions = await generateStopIntelligence({
    tripName: trip.name,
    origin: trip.origin,
    destination: trip.destination,
    startDate: trip.start_date,
    endDate: trip.end_date,
    stopName: stop.name,
    stopKind: stop.kind,
    stayMinutes: stop.stay_minutes ?? null,
    prevStopName: prev?.name ?? null,
    prevMode: prev?.mode_to_next ?? null,
    nextStopName: next?.name ?? null,
    nextMode: stop.kind !== "destination" ? stop.mode_to_next : null,
  });
  await must(db().from("stops").update({ suggestions }).eq("id", stopId).eq("trip_id", trip.id));
  return { suggestions };
}

async function askTripAi(uid: string, b: Body) {
  const { trip } = await requireMember(b.tripId, uid);
  const question = v.str(b, "question", 300);
  const stops = await must<Pick<StopRow, "name" | "kind" | "mode_to_next" | "stay_minutes">[]>(
    db().from("stops").select("name,kind,mode_to_next,stay_minutes").eq("trip_id", trip.id).order("position"),
  );
  const answer = await answerTripQuestion({
    tripName: trip.name,
    origin: trip.origin,
    destination: trip.destination,
    startDate: trip.start_date,
    endDate: trip.end_date,
    stops: stops.map((s) => ({
      name: s.name,
      kind: s.kind,
      modeToNext: s.mode_to_next,
      stayMinutes: s.stay_minutes ?? null,
    })),
    question,
  });
  return { answer };
}

/* ---------------- expenses ---------------- */

const timing = (m: MemberRow): MemberTiming => ({
  id: m.id,
  joinedAt: Date.parse(m.joined_at),
  leftAt: m.left_at ? Date.parse(m.left_at) : null,
});

async function saveExpense(uid: string, b: Body) {
  const { trip, me } = await requireMember(b.tripId, uid);
  assertOpen(trip);
  const title = v.str(b, "title", 120);
  const amountMinor = v.int(b, "amountMinor", 1, 100_000_000_00);
  const category = v.oneOf(b, "category", CATEGORY_IDS);
  const splitType = v.oneOf(b, "splitType", ["equal", "exact"] as const);
  const expenseDate = v.iso(b, "expenseDate");
  if (!expenseDate) throw new AppError(400, "invalid_input", "expenseDate is required");
  const paidBy = v.uuid(b, "paidBy");
  const participants = [...new Set(v.strArray(b, "participants"))];
  if (participants.length === 0) throw new AppError(400, "invalid_input", "Pick at least one person to split with.");
  const expenseId = v.optUuid(b, "expenseId");
  const expectedVersion = v.optInt(b, "version", 0, 1_000_000);

  const [members, existingExpense] = await Promise.all([
    must<MemberRow[]>(db().from("members").select("*").eq("trip_id", trip.id)),
    expenseId
      ? must<ExpenseWithSharesRow | null>(
          db().from("expenses").select("*, expense_shares(*)").eq("id", expenseId).eq("trip_id", trip.id).is("deleted_at", null).maybeSingle(),
        )
      : Promise.resolve(null),
  ]);

  const byId = new Map<string, MemberRow>(members.map((m) => [m.id, m]));
  const payer = byId.get(paidBy);
  if (!payer) throw new AppError(400, "invalid_input", "The payer is not a member of this trip.");
  for (const id of participants) {
    if (!byId.has(id)) throw new AppError(400, "invalid_input", "A participant is not a member of this trip.");
  }

  let allowedOverrides: string[] = [];
  if (expenseId) {
    if (!existingExpense) throw new AppError(404, "expense_not_found", "Expense not found (it may have been deleted).");
    if (me.role !== "admin" && existingExpense.created_by !== me.id) {
      throw new AppError(403, "forbidden", "Only the person who added this expense or an admin can edit it.");
    }
    if (me.role !== "admin") {
      allowedOverrides = (existingExpense.expense_shares ?? []).filter((s) => s.admin_override).map((s) => s.member_id);
    }
  }
  if (me.role === "admin") allowedOverrides = v.strArray(b, "overrideIds");

  const at = Date.parse(expenseDate);
  const timings = members.map(timing);
  const timingById = new Map<string, MemberTiming>(timings.map((t) => [t.id, t]));
  const blocked = findIneligible(timings, at, participants, allowedOverrides);
  if (blocked.length) {
    const names = blocked.map((id) => byId.get(id)?.display_name ?? "Member").join(", ");
    throw new AppError(
      422,
      "ineligible_participants",
      `${names} ${blocked.length > 1 ? "were" : "was"} not on the trip at that time. An admin can include them explicitly.`,
    );
  }

  let shares: Record<string, number>;
  try {
    if (splitType === "equal") shares = splitEqual(amountMinor, participants);
    else {
      const raw = b.exact;
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new FinanceError("Enter an amount for each person.");
      const exact = raw as Record<string, number>;
      const keys = Object.keys(exact);
      if (keys.length !== participants.length || keys.some((k) => !participants.includes(k))) {
        throw new FinanceError("Amounts must match the selected people.");
      }
      shares = validateExact(amountMinor, exact);
    }
  } catch (e) {
    if (e instanceof FinanceError) throw new AppError(422, "invalid_split", e.message);
    throw e;
  }

  const payload = {
    trip_id: trip.id,
    expense_id: expenseId,
    expected_version: expectedVersion,
    title,
    amount_minor: amountMinor,
    category,
    expense_date: expenseDate,
    paid_by: paidBy,
    split_type: splitType,
    is_fixed: b.isFixed === true,
    created_by: me.id,
    shares: Object.entries(shares).map(([member_id, share_minor]) => {
      const t = timingById.get(member_id);
      return {
        member_id,
        share_minor,
        admin_override: t ? !isEligible(t, at) : false,
      };
    }),
  };
  const { data, error } = await db().rpc("ts_save_expense", { p: payload });
  if (error) dbError(error);
  const msg = `${me.display_name} ${expenseId ? "edited" : "added"} ${title} (paid by ${payer.display_name})`;
  await logActivity(trip.id, me.id, msg);
  await postSystemMessage(trip.id, me.id, me.display_name, msg, {
    event: expenseId ? "expense_edited" : "expense_added",
    tab: "expenses",
  });
  return data;
}

async function deleteExpense(uid: string, b: Body) {
  const { trip, me } = await requireMember(b.tripId, uid);
  assertOpen(trip);
  const expenseId = v.uuid(b, "expenseId");
  const ex = await must<{ id: string; title: string; created_by: string | null } | null>(
    db().from("expenses").select("id,title,created_by").eq("id", expenseId).eq("trip_id", trip.id).is("deleted_at", null).maybeSingle(),
  );
  if (!ex) return {}; // already deleted: idempotent
  if (me.role !== "admin" && ex.created_by !== me.id) {
    throw new AppError(403, "forbidden", "Only the person who added this expense or an admin can delete it.");
  }
  await must(db().from("expenses").update({ deleted_at: new Date().toISOString() }).eq("id", expenseId).eq("trip_id", trip.id));
  await logActivity(trip.id, me.id, `${me.display_name} deleted ${ex.title}`);
  return {};
}

/* ---------------- dispatcher ---------------- */

const HANDLERS: Record<string, (uid: string, b: Body) => Promise<unknown>> = {
  createTrip,
  joinTrip,
  updateTrip,
  closeTrip: (u, b) => setTripStatus(u, b, "closed"),
  reopenTrip: (u, b) => setTripStatus(u, b, "open"),
  updateProfile,
  updateMember,
  removeMember,
  addStop,
  updateStop,
  deleteStop,
  moveStop,
  suggest,
  askTripAi,
  saveExpense,
  deleteExpense,
  createDemo: (u, b) => createDemoTrip(u, v.str(b, "displayName", 40, false) || "Aman"),
};

export async function runAction(uid: string, body: unknown): Promise<unknown> {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new AppError(400, "invalid_input", "Invalid request.");
  }
  const { type, ...rest } = body as Body;
  const handler = typeof type === "string" ? HANDLERS[type] : undefined;
  if (!handler) throw new AppError(400, "unknown_action", "Unknown action.");
  return handler(uid, rest);
}

/* ---------------- read helpers for GET routes ---------------- */

export async function previewTrip(uid: string, code: string) {
  const trip = await must<TripRow | null>(
    db().from("trips").select("*").eq("join_code", code.toUpperCase().slice(0, 12)).maybeSingle(),
  );
  if (!trip) throw new AppError(404, "bad_code", "No trip found for that code.");
  const members = await must<{ id: string; user_id: string | null; display_name: string }[]>(
    db().from("members").select("id,user_id,display_name").eq("trip_id", trip.id),
  );
  return {
    name: trip.name,
    origin: trip.origin,
    destination: trip.destination,
    startDate: trip.start_date,
    endDate: trip.end_date,
    status: trip.status,
    memberCount: members.length,
    memberNames: members.map((m) => m.display_name).slice(0, 6),
    alreadyMemberOf: members.some((m) => m.user_id === uid) ? trip.id : null,
  };
}

type JoinedTripSummary = Pick<TripRow, "id" | "name" | "origin" | "destination" | "start_date" | "end_date" | "status">;

interface JoinedTripRow {
  role: MemberRow["role"];
  trip: JoinedTripSummary | JoinedTripSummary[] | null;
}

export async function listMyTrips(uid: string) {
  const { data, error } = await db()
    .from("members")
    .select("role, trip:trips(id,name,origin,destination,start_date,end_date,status)")
    .eq("user_id", uid);
  if (error) dbError(error);
  const rows = (data ?? []) as JoinedTripRow[];
  return rows
    .flatMap((r) => {
      const trip = Array.isArray(r.trip) ? r.trip[0] : r.trip;
      if (!trip) return [];
      return [{
        id: trip.id,
        name: trip.name,
        origin: trip.origin,
        destination: trip.destination,
        startDate: trip.start_date,
        endDate: trip.end_date,
        status: trip.status,
        role: r.role,
      }];
    })
    .sort((a, b) => (a.startDate < b.startDate ? 1 : -1));
}
