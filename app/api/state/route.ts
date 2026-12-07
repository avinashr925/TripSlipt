import { NextRequest } from "next/server";
import { AppError } from "@/lib/server/errors";
import { getSession, reply, replyError } from "@/lib/server/session";
import { loadState } from "@/lib/server/state";
import { isUuid } from "@/lib/server/validate";

export async function GET(req: NextRequest) {
  const session = getSession(req);
  try {
    const tripId = req.nextUrl.searchParams.get("tripId");
    if (!isUuid(tripId)) throw new AppError(400, "invalid_input", "tripId is invalid");
    return reply(session, { ok: true, data: await loadState(tripId, session.uid) });
  } catch (e) {
    return replyError(session, e);
  }
}
