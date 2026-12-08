import { NextRequest } from "next/server";
import { listMessages, sendChatMessage } from "@/lib/server/chat";
import { AppError } from "@/lib/server/errors";
import { assertSameOrigin, getSession, readJsonBody, reply, replyError } from "@/lib/server/session";

function parseOptionalInt(raw: string | null, name: string): number | null {
  if (raw === null || raw === "") return null;
  if (!/^\d+$/.test(raw)) throw new AppError(400, "invalid_input", `${name} must be a non-negative integer`);
  const parsed = Number(raw);
  if (!Number.isSafeInteger(parsed)) throw new AppError(400, "invalid_input", `${name} is out of range`);
  return parsed;
}

export async function GET(req: NextRequest) {
  const session = getSession(req);
  try {
    const sp = req.nextUrl.searchParams;
    const tripId = sp.get("tripId");
    const beforeId = parseOptionalInt(sp.get("beforeId"), "beforeId");
    const afterId = parseOptionalInt(sp.get("afterId"), "afterId");
    const limit = parseOptionalInt(sp.get("limit"), "limit") ?? 40;
    const data = await listMessages(session.uid, tripId, { beforeId, afterId, limit });
    return reply(session, { ok: true, data });
  } catch (e) {
    return replyError(session, e);
  }
}

export async function POST(req: NextRequest) {
  const session = getSession(req);
  try {
    assertSameOrigin(req);
    const body = await readJsonBody(req);
    const data = await sendChatMessage(session.uid, body);
    return reply(session, { ok: true, data }, 201);
  } catch (e) {
    return replyError(session, e);
  }
}
