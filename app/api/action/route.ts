import { NextRequest } from "next/server";
import { runAction } from "@/lib/server/actions";
import { getSession, reply, replyError } from "@/lib/server/session";


export async function POST(req: NextRequest) {
  const session = getSession(req);
  try {
    let body: unknown;
    try { body = await req.json(); } catch { body = null; }
    const data = await runAction(session.uid, body);
    return reply(session, { ok: true, data });
  } catch (e) {
    return replyError(session, e);
  }
}
