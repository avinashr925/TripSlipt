import { NextRequest, NextResponse } from "next/server";
import { AppError } from "./errors";

const COOKIE = "ts_uid";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export interface Session {
  uid: string;
  isNew: boolean;
}

/** Guest identity: a random id in an httpOnly cookie. It is never exposed in API responses. */
export function getSession(req: NextRequest): Session {
  const v = req.cookies.get(COOKIE)?.value;
  if (v && UUID.test(v)) return { uid: v, isNew: false };
  return { uid: crypto.randomUUID(), isNew: true };
}

/**
 * Defense-in-depth CSRF check for state-changing endpoints.
 * Rejects browser requests whose Origin or Sec-Fetch-Site indicates a cross-site request,
 * while allowing same-origin browsers and non-browser API clients without an Origin header.
 */
export function assertSameOrigin(req: NextRequest): void {
  const fetchSite = req.headers.get("sec-fetch-site");
  if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "same-site" && fetchSite !== "none") {
    throw new AppError(403, "csrf_rejected", "Cross-site requests are not allowed.");
  }
  const origin = req.headers.get("origin");
  if (!origin) return;
  if (origin === "null") {
    throw new AppError(403, "csrf_rejected", "Untrusted request origin.");
  }
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (!host) return;
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    throw new AppError(403, "csrf_rejected", "Invalid request origin.");
  }
  if (originHost.toLowerCase() !== host.split(",")[0]!.trim().toLowerCase()) {
    throw new AppError(403, "csrf_rejected", "Cross-origin requests are not allowed.");
  }
}

/** Parse a JSON request body into a plain object; rejects malformed JSON or non-object payloads. */
export async function readJsonBody(req: NextRequest): Promise<Record<string, unknown>> {
  const raw = await req.text();
  if (!raw.trim()) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new AppError(400, "invalid_json", "Invalid JSON request body.");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new AppError(400, "invalid_input", "Request body must be a JSON object.");
  }
  return parsed as Record<string, unknown>;
}

export function reply(session: Session, body: unknown, status = 200): NextResponse {
  const res = NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
  if (session.isNew) {
    res.cookies.set(COOKIE, session.uid, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
    });
  }
  return res;
}

export function replyError(session: Session, e: unknown): NextResponse {
  if (e instanceof AppError) return reply(session, { ok: false, code: e.code, message: e.message }, e.status);
  console.error("unhandled api error", e instanceof Error ? { name: e.name, message: e.message } : "unknown");
  return reply(session, { ok: false, code: "internal", message: "Something went wrong. Please try again." }, 500);
}
