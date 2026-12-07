import { NextRequest } from "next/server";
import { requireMember } from "@/lib/server/access";
import { loadState } from "@/lib/server/state";
import { getSession, reply, replyError } from "@/lib/server/session";


export async function GET(req: NextRequest) {
  const session = getSession(req);
  try {
    const { trip } = await requireMember(req.nextUrl.searchParams.get("tripId"), session.uid);
    return reply(session, { ok: true, data: await loadState(trip.id, session.uid) });
  } catch (e) {
    return replyError(session, e);
  }
}
