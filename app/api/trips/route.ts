import { NextRequest } from "next/server";
import { listMyTrips } from "@/lib/server/actions";
import { getSession, reply, replyError } from "@/lib/server/session";


export async function GET(req: NextRequest) {
  const session = getSession(req);
  try {
    return reply(session, { ok: true, data: await listMyTrips(session.uid) });
  } catch (e) {
    return replyError(session, e);
  }
}
