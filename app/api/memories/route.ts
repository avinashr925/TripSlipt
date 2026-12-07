import { NextRequest } from "next/server";
import { commitMemory, deleteMemory, listMemories, updateMemory } from "@/lib/server/memories";
import { getSession, reply, replyError } from "@/lib/server/session";

export async function GET(req: NextRequest) {
  const session = getSession(req);
  try {
    const sp = req.nextUrl.searchParams;
    const tripId = sp.get("tripId");
    const stopId = sp.get("stopId");
    const cursor = sp.get("cursor");
    const limitRaw = sp.get("limit");
    const limit = limitRaw ? Number(limitRaw) : 12;
    const data = await listMemories(session.uid, tripId, {
      stopId: stopId || null,
      cursor: cursor || null,
      limit: Number.isFinite(limit) ? limit : 12,
    });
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
    const data = await commitMemory(session.uid, body);
    return reply(session, { ok: true, data }, 201);
  } catch (e) {
    return replyError(session, e);
  }
}

export async function PATCH(req: NextRequest) {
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
    const data = await updateMemory(session.uid, body);
    return reply(session, { ok: true, data });
  } catch (e) {
    return replyError(session, e);
  }
}

export async function DELETE(req: NextRequest) {
  const session = getSession(req);
  try {
    const sp = req.nextUrl.searchParams;
    const tripId = sp.get("tripId");
    const memoryId = sp.get("memoryId");
    const data = await deleteMemory(session.uid, tripId, memoryId);
    return reply(session, { ok: true, data });
  } catch (e) {
    return replyError(session, e);
  }
}
