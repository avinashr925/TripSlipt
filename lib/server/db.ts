import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "./errors";

let client: SupabaseClient | null = null;

/** Service-role client. Server-only: never import this from a client component. */
export function db(): SupabaseClient {
  if (!client) {
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw new AppError(500, "server_not_configured", "Server is missing SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
    client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  }
  return client;
}

/** Turn a Postgres/PostgREST error into an AppError, mapping our RAISE EXCEPTION codes. */
export function dbError(error: { message: string; code?: string }): never {
  const m = error.message ?? "";
  const known: Record<string, [number, string]> = {
    trip_closed: [409, "This trip is closed. Reopen it to make changes."],
    trip_not_found: [404, "Trip not found."],
    version_conflict: [409, "Someone else just changed this. Here is the latest version."],
    expense_not_found: [404, "Expense not found (it may have been deleted)."],
    stop_not_found: [404, "Stop not found (it may have been deleted)."],
    shares_mismatch: [422, "Shares do not add up to the total."],
    cannot_move_endpoint: [422, "Origin and destination cannot be moved."],
    cannot_insert_after_destination: [422, "Nothing can come after the destination."],
  };
  for (const [code, [status, msg]] of Object.entries(known)) {
    if (m.includes(code)) throw new AppError(status, code, msg);
  }
  console.error("db error", error);
  throw new AppError(500, "db_error", "Database error. Please try again.");
}

export async function must<T>(p: PromiseLike<{ data: T | null; error: { message: string; code?: string } | null }>): Promise<T> {
  const { data, error } = await p;
  if (error) dbError(error);
  return data as T;
}
