import { NextRequest } from "next/server";
import { listMessages, sendChatMessage } from "@/lib/server/chat";
import { getSession, reply, replyError } from "@/lib/server/session";

export async function GET(req: NextRequest) {
  const session = getSession(req);
  try {
    const sp = req.nextUrl.searchParams;
    const tripId = sp.get("tripId");
    const beforeIdRaw = sp.get("beforeId");
    const afterIdRaw = sp.get("afterId");
    const limitRaw = sp.get("limit");
    const beforeId = beforeIdRaw && /^\d+$/.test(beforeIdRaw) ? Number(beforeIdRaw) : null;
    const afterId = afterIdRaw && /^\d+$/.test(afterIdRaw) ? Number(afterIdRaw) : null;
    const limit = limitRaw && /^\d+$/.test(limitRaw) ? Number(limitRaw) : 40;
    const data = await listMessages(session.uid, tripId, { beforeId, afterId, limit });
    return reply(session, { ok: true, data });
  } catch (e) {
    return replyError(session, e);
  }
}

export async function POST(req: NextRequest) {
  const session = getSession(req);
  try {
    let body: Record<string, unknown> = {};
    try {
      const parsed = await req.json();
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        body = parsed as Record<string, unknown>;
      }
    } catch {
      body = {};
    }
    const data = await sendChatMessage(session.uid, body);
    return reply(session, { ok: true, data }, 201);
  } catch (e) {
    return replyError(session, e);
  }
}
