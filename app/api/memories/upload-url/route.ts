import { NextRequest } from "next/server";
import { createUploadUrls } from "@/lib/server/memories";
import { getSession, reply, replyError } from "@/lib/server/session";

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
    const data = await createUploadUrls(session.uid, body);
    return reply(session, { ok: true, data });
  } catch (e) {
    return replyError(session, e);
  }
}
