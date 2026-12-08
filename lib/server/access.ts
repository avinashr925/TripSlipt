import { db, must } from "./db";
import type { MemberRow, TripRow } from "./db-types";
import { AppError } from "./errors";
import { isUuid } from "./validate";

export interface Ctx {
  trip: TripRow;
  me: MemberRow;
}

export async function requireMember(tripId: unknown, uid: string): Promise<Ctx> {
  if (!isUuid(tripId)) throw new AppError(400, "invalid_input", "tripId is invalid");
  const [trip, me] = await Promise.all([
    must<TripRow | null>(db().from("trips").select("*").eq("id", tripId).maybeSingle()),
    must<MemberRow | null>(db().from("members").select("*").eq("trip_id", tripId).eq("user_id", uid).maybeSingle()),
  ]);
  if (!trip) throw new AppError(404, "trip_not_found", "Trip not found.");
  if (!me) throw new AppError(403, "not_a_member", "You are not a member of this trip.");
  return { trip, me };
}

export async function requireAdmin(tripId: unknown, uid: string): Promise<Ctx> {
  const ctx = await requireMember(tripId, uid);
  if (ctx.me.role !== "admin") throw new AppError(403, "admin_only", "Only a trip admin can do this.");
  return ctx;
}

export function assertOpen(trip: Pick<TripRow, "status">): void {
  if (trip.status !== "open") throw new AppError(409, "trip_closed", "This trip is closed. Reopen it to make changes.");
}

export async function logActivity(tripId: string, memberId: string | null, text: string): Promise<void> {
  const { error } = await db().from("activity_log").insert({ trip_id: tripId, actor_member: memberId, text });
  if (error) {
    console.warn("logActivity failed", { tripId, code: error.code });
  }
}
