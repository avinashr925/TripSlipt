import { NextResponse } from "next/server";
import { db } from "@/lib/server/db";

/** Liveness and database connectivity check for deployment verification. */
export async function GET() {
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json(
      { ok: false, db: "unconfigured", message: "Missing database configuration." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
  try {
    const { error } = await db().from("trips").select("id").limit(1);
    if (error) {
      return NextResponse.json(
        { ok: false, db: "error", message: "Database check failed." },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }
    return NextResponse.json(
      { ok: true, db: "connected", time: new Date().toISOString() },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json(
      { ok: false, db: "error", message: "Database check failed." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
