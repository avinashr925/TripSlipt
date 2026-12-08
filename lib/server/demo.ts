import { eligibleMembers, splitEqual, type MemberTiming } from "../finance";
import { addDays, dayKey } from "../format";
import { db, dbError, must } from "./db";
import type { MemberRow, TripRow } from "./db-types";
import { logActivity } from "./access";

const DEMO_NAME = "Rajasthan Trip (Demo)";
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const code = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => ALPHABET[b % ALPHABET.length] ?? "A").join("");

/**
 * Reproduces the sample scenario from the problem statement (+ a few extra expenses for richer charts).
 * Day 1 = five days ago, so "today" is Day 6 and the Admin can close the trip right away.
 * The visitor becomes Aman (admin). Riya, Karan and Neha are pre-filled members with no login.
 */
export async function createDemoTrip(uid: string, displayName: string): Promise<{ tripId: string }> {
  const c = db();
  const existing = await must<{ id: string }[]>(c.from("trips").select("id").eq("created_by", uid).eq("name", DEMO_NAME).limit(1));
  if (existing[0]) {
    const mine = await must<{ id: string } | null>(c.from("members").select("id").eq("trip_id", existing[0].id).eq("user_id", uid).maybeSingle());
    if (mine) return { tripId: existing[0].id };
  }

  const start = addDays(dayKey(Date.now()), -5);
  const end = addDays(start, 5);
  const at = (day: number, hhmm: string) => new Date(`${addDays(start, day - 1)}T${hhmm}:00+05:30`).toISOString();

  const trip = await must<TripRow>(
    c.from("trips").insert({
      name: DEMO_NAME,
      origin: "Delhi",
      destination: "Udaipur",
      start_date: start,
      end_date: end,
      currency: "INR",
      join_code: code(),
      created_by: uid,
    }).select().single(),
  );

  const people = [
    { key: "aman", display_name: displayName, user_id: uid, role: "admin" as const, joined_at: at(1, "00:00"), upi_id: "aman@okhdfcbank" },
    { key: "riya", display_name: "Riya", user_id: null, role: "member" as const, joined_at: at(1, "00:00"), upi_id: "riya@oksbi" },
    { key: "karan", display_name: "Karan", user_id: null, role: "member" as const, joined_at: at(1, "00:00"), upi_id: null },
    { key: "neha", display_name: "Neha", user_id: null, role: "member" as const, joined_at: at(4, "10:00"), upi_id: "neha@okicici" },
  ];
  const rows = await must<MemberRow[]>(
    c.from("members").insert(
      people.map((p) => ({
        trip_id: trip.id,
        display_name: p.display_name,
        user_id: p.user_id,
        role: p.role,
        joined_at: p.joined_at,
        upi_id: p.upi_id,
      })),
    ).select(),
  );
  const id: Record<string, string> = {};
  people.forEach((p, i) => {
    const row = rows[i];
    if (row) id[p.key] = row.id;
  });
  const timings: MemberTiming[] = rows.map((r) => ({ id: r.id, joinedAt: Date.parse(r.joined_at), leftAt: null }));

  await must(
    c.from("stops").insert([
      { trip_id: trip.id, kind: "origin", position: 1000, name: "Delhi", lat: 28.6139, lng: 77.209, departure_at: at(1, "06:00"), mode_to_next: "train", notes: "Shatabdi from New Delhi station" },
      { trip_id: trip.id, kind: "stop", position: 1333, name: "Jaipur", lat: 26.9124, lng: 75.7873, arrival_at: at(1, "11:30"), departure_at: at(3, "09:00"), stay_minutes: 2 * 24 * 60, mode_to_next: "car_cab", notes: "Hotel booked for 2 nights. Amber Fort + City Palace." },
      { trip_id: trip.id, kind: "stop", position: 1666, name: "Pushkar", lat: 26.4897, lng: 74.5511, arrival_at: at(4, "14:00"), departure_at: at(5, "08:00"), stay_minutes: 18 * 60, mode_to_next: "bus" },
      { trip_id: trip.id, kind: "destination", position: 2000, name: "Udaipur", lat: 24.5854, lng: 73.7125, arrival_at: at(5, "17:00"), departure_at: at(6, "12:00"), stay_minutes: 19 * 60, mode_to_next: "car_cab", notes: "Lake Pichola sunset" },
    ]),
  );
  const jaipur = await must<{ id: string }>(c.from("stops").select("id").eq("trip_id", trip.id).eq("name", "Jaipur").single());
  // Day 3: the group inserts Ajmer between Jaipur and Pushkar (exercises the mid-route insert RPC)
  const { error } = await c.rpc("ts_insert_stop", {
    p_trip: trip.id,
    p_after: jaipur.id,
    p_name: "Ajmer",
    p_lat: 26.4499,
    p_lng: 74.6399,
    p_arrival: at(3, "12:30"),
    p_departure: at(4, "11:00"),
    p_stay: 22 * 60,
    p_notes: "Added on Day 3. Ana Sagar Lake + Dargah.",
  });
  if (error) dbError(error);

  const expense = async (
    title: string,
    amount: number,
    category: string,
    payer: string,
    day: number,
    hhmm: string,
    opts: { fixed?: boolean; only?: string[] } = {},
  ) => {
    const when = at(day, hhmm);
    const eligible = eligibleMembers(timings, Date.parse(when)).map((t) => t.id);
    const parts = opts.only ? opts.only.map((k) => id[k]).filter((v): v is string => Boolean(v)) : eligible;
    const shares = splitEqual(amount, parts);
    const payerId = id[payer];
    if (!payerId) return;
    const { error: e } = await c.rpc("ts_save_expense", {
      p: {
        trip_id: trip.id,
        title,
        amount_minor: amount,
        category,
        expense_date: when,
        paid_by: payerId,
        split_type: "equal",
        is_fixed: opts.fixed ?? false,
        created_by: payerId,
        shares: Object.entries(shares).map(([member_id, share_minor]) => ({ member_id, share_minor, admin_override: false })),
      },
    });
    if (e) dbError(e);
  };

  // --- the problem statement's scenario ---
  await expense("Jaipur hotel (2 nights)", 900000, "stay", "aman", 1, "12:00", { fixed: true });
  await expense("Dinner at Chokhi Dhani", 240000, "food", "riya", 2, "20:30");
  await expense("Scooter rental", 120000, "transport", "karan", 4, "12:00"); // all four, Neha included from Day 4
  // --- extras so the charts have something to show ---
  await expense("Delhi to Jaipur train tickets", 180000, "transport", "riya", 1, "06:00");
  await expense("Amber Fort entry + guide", 150000, "activities", "karan", 2, "10:30");
  await expense("Ajmer lake snacks", 100000, "food", "aman", 4, "16:00"); // Rs 1,000 / 4 -> exact
  await expense("Pushkar camel safari", 100000, "activities", "neha", 5, "09:00", { only: ["riya", "karan", "neha"] }); // partial split, 3-way odd paise
  await expense("Udaipur boat ride", 240000, "activities", "aman", 5, "18:00");
  await expense("Rajasthani handicrafts", 320000, "shopping", "riya", 5, "20:00", { only: ["aman", "riya", "neha"] });

  await logActivity(trip.id, id.aman ?? null, `${displayName} created the trip`);
  await logActivity(trip.id, id.neha ?? null, "Neha joined the trip on Day 4");
  return { tripId: trip.id };
}
