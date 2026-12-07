import { NextRequest, NextResponse } from "next/server";
import { AppError } from "./errors";

const COOKIE = "ts_uid";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export interface Session { uid: string; isNew: boolean }

/** Guest identity: a random id in an httpOnly cookie. It is never exposed in API responses. */
export function getSession(req: NextRequest): Session {
  const v = req.cookies.get(COOKIE)?.value;
  if (v && UUID.test(v)) return { uid: v, isNew: false };
  return { uid: crypto.randomUUID(), isNew: true };
}

export function reply(session: Session, body: unknown, status = 200): NextResponse {
  const res = NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
  if (session.isNew) {
    res.cookies.set(COOKIE, session.uid, {
      httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production",
      path: "/", maxAge: 60 * 60 * 24 * 365,
    });
  }
  return res;
}

export function replyError(session: Session, e: unknown): NextResponse {
  if (e instanceof AppError) return reply(session, { ok: false, code: e.code, message: e.message }, e.status);
  console.error(e);
  return reply(session, { ok: false, code: "internal", message: "Something went wrong. Please try again." }, 500);
}
