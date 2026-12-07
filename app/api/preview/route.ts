import { NextRequest } from "next/server";
import { previewTrip } from "@/lib/server/actions";
import { getSession, reply, replyError } from "@/lib/server/session";


export async function GET(req: NextRequest) {
  const session = getSession(req);
  try {
    const code = (req.nextUrl.searchParams.get("code") ?? "").trim();
    return reply(session, { ok: true, data: await previewTrip(session.uid, code) });
  } catch (e) {
    return replyError(session, e);
  }
}
