import { NextRequest } from "next/server";
import { AppError } from "@/lib/server/errors";
import { commitMemory, deleteMemory, listMemories, updateMemory } from "@/lib/server/memories";
import { assertSameOrigin, getSession, readJsonBody, reply, replyError } from "@/lib/server/session";

export async function GET(req: NextRequest) {
  const session = getSession(req);
  try {
    const sp = req.nextUrl.searchParams;
    const tripId = sp.get("tripId");
    const stopId = sp.get("stopId");
    const cursor = sp.get("cursor");
    const limitRaw = sp.get("limit");
    let limit = 12;
    if (limitRaw !== null && limitRaw !== "") {
      if (!/^\d+$/.test(limitRaw)) throw new AppError(400, "invalid_input", "limit must be a positive integer");
      limit = Number(limitRaw);
    }
    const data = await listMemories(session.uid, tripId, {
      stopId: stopId || null,
      cursor: cursor || null,
      limit,
    });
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
    const data = await commitMemory(session.uid, body);
    return reply(session, { ok: true, data }, 201);
  } catch (e) {
    return replyError(session, e);
  }
}

export async function PATCH(req: NextRequest) {
  const session = getSession(req);
  try {
    assertSameOrigin(req);
    const body = await readJsonBody(req);
    const data = await updateMemory(session.uid, body);
    return reply(session, { ok: true, data });
  } catch (e) {
    return replyError(session, e);
  }
}

export async function DELETE(req: NextRequest) {
  const session = getSession(req);
  try {
    assertSameOrigin(req);
    const sp = req.nextUrl.searchParams;
    const tripId = sp.get("tripId");
    const memoryId = sp.get("memoryId");
    const data = await deleteMemory(session.uid, tripId, memoryId);
    return reply(session, { ok: true, data });
  } catch (e) {
    return replyError(session, e);
  }
}
