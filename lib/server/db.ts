import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "./errors";

let client: SupabaseClient | null = null;

/** Service-role client. Server-only: never import this from a client component. */
export function db(): SupabaseClient {
  if (!client) {
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) {
      throw new AppError(500, "server_not_configured", "Server is missing SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
    }
    client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  }
  return client;
}

export interface DbErrorLike {
  message: string;
  code?: string;
}

const KNOWN_RPC_ERRORS: Record<string, [number, string]> = {
  trip_closed: [409, "This trip is closed. Reopen it to make changes."],
  trip_not_found: [404, "Trip not found."],
  version_conflict: [409, "Someone else just changed this. Here is the latest version."],
  expense_not_found: [404, "Expense not found (it may have been deleted)."],
  stop_not_found: [404, "Stop not found (it may have been deleted)."],
  shares_mismatch: [422, "Shares do not add up to the total."],
  cannot_move_endpoint: [422, "Origin and destination cannot be moved."],
  cannot_insert_after_destination: [422, "Nothing can come after the destination."],
  route_has_no_destination: [422, "Trip route is missing its destination stop."],
};

/** Turn a Postgres/PostgREST error into an AppError, mapping our RAISE EXCEPTION codes. */
export function dbError(error: DbErrorLike): never {
  const m = error.message ?? "";
  for (const [code, [status, msg]] of Object.entries(KNOWN_RPC_ERRORS)) {
    if (m.includes(code)) throw new AppError(status, code, msg);
  }
  if (error.code === "22P02") {
    throw new AppError(400, "invalid_input", "Invalid identifier format.");
  }
  if (error.code === "23503") {
    throw new AppError(400, "invalid_input", "Referenced record was not found.");
  }
  if (error.code === "23505") {
    throw new AppError(409, "conflict", "This record already exists.");
  }
  console.error("db error", { code: error.code, message: m });
  throw new AppError(500, "db_error", "Database error. Please try again.");
}

export async function must<T>(
  p: PromiseLike<{ data: T | null; error: DbErrorLike | null }>,
): Promise<T> {
  const { data, error } = await p;
  if (error) dbError(error);
  return data as T;
}
