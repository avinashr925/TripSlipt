import { NextRequest } from "next/server";
import { createUploadUrls } from "@/lib/server/memories";
import { assertSameOrigin, getSession, readJsonBody, reply, replyError } from "@/lib/server/session";

export async function POST(req: NextRequest) {
  const session = getSession(req);
  try {
    assertSameOrigin(req);
    const body = await readJsonBody(req);
    const data = await createUploadUrls(session.uid, body);
    return reply(session, { ok: true, data });
  } catch (e) {
    return replyError(session, e);
  }
}
