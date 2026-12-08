import type { ChatMessageDTO, ChatMessageMeta, TripTabId } from "../types";
import { requireMember } from "./access";
import { db, dbError, type DbErrorLike } from "./db";
import type { ChatMessageRow } from "./db-types";
import { AppError } from "./errors";
import * as v from "./validate";

const ALLOWED_TABS = new Set<TripTabId>(["route", "expenses", "balances", "people", "memories", "chat", "summary"]);

function sanitizeMeta(raw: unknown): ChatMessageMeta | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const tab = typeof obj.tab === "string" && ALLOWED_TABS.has(obj.tab as TripTabId)
    ? (obj.tab as TripTabId)
    : undefined;
  const refId = typeof obj.refId === "string" ? obj.refId.slice(0, 64) : undefined;
  const event = typeof obj.event === "string" ? obj.event.slice(0, 64) : undefined;
  if (!tab && !refId && !event) return null;
  return {
    ...(event ? { event } : {}),
    ...(tab ? { tab } : {}),
    ...(refId ? { refId } : {}),
  };
}

export function mapMessageRow(row: ChatMessageRow, myMemberId: string): ChatMessageDTO {
  return {
    id: Number(row.id),
    tripId: row.trip_id,
    memberId: row.member_id ?? null,
    senderName: row.sender_name,
    kind: row.kind === "system" ? "system" : "user",
    message: row.message,
    meta: sanitizeMeta(row.meta),
    createdAt: row.created_at,
    isMe: Boolean(row.member_id && row.member_id === myMemberId),
  };
}

function handleChatDbError(error: DbErrorLike): never {
  if (error.message?.includes("trip_messages") || error.code === "42P01") {
    throw new AppError(
      503,
      "migration_required",
      "Trip Chat database table is not set up yet. Run supabase/migrations/20261207_memories_and_chat.sql in Supabase SQL Editor.",
    );
  }
  dbError(error);
}

export async function listMessages(
  uid: string,
  tripId: unknown,
  opts: { beforeId?: number | null; afterId?: number | null; limit?: number } = {},
): Promise<{ messages: ChatMessageDTO[]; hasMore: boolean }> {
  const { trip, me } = await requireMember(tripId, uid);
  const limit = Math.min(Math.max(opts.limit ?? 40, 1), 100);

  if (opts.afterId !== null && opts.afterId !== undefined) {
    const { data, error } = await db()
      .from("trip_messages")
      .select("*")
      .eq("trip_id", trip.id)
      .gt("id", opts.afterId)
      .order("id", { ascending: true })
      .limit(limit);
    if (error) handleChatDbError(error);
    const rows = (data ?? []) as ChatMessageRow[];
    return {
      messages: rows.map((r) => mapMessageRow(r, me.id)),
      hasMore: false,
    };
  }

  let q = db()
    .from("trip_messages")
    .select("*")
    .eq("trip_id", trip.id)
    .order("id", { ascending: false })
    .limit(limit + 1);
  if (opts.beforeId !== null && opts.beforeId !== undefined) {
    q = q.lt("id", opts.beforeId);
  }
  const { data, error } = await q;
  if (error) handleChatDbError(error);
  const rows = (data ?? []) as ChatMessageRow[];
  const hasMore = rows.length > limit;
  const sliced = (hasMore ? rows.slice(0, limit) : rows).reverse();
  return {
    messages: sliced.map((r) => mapMessageRow(r, me.id)),
    hasMore,
  };
}

export async function sendChatMessage(uid: string, body: Record<string, unknown>): Promise<ChatMessageDTO> {
  const { trip, me } = await requireMember(body.tripId, uid);
  const message = v.str(body, "message", 1500);
  // User-submitted messages may optionally include a validated tab hint, never forged system events.
  const parsedMeta = sanitizeMeta(body.meta);
  const meta = parsedMeta?.tab ? { tab: parsedMeta.tab } : null;

  const { data, error } = await db()
    .from("trip_messages")
    .insert({
      trip_id: trip.id,
      member_id: me.id,
      sender_name: me.display_name,
      kind: "user",
      message,
      meta,
    })
    .select()
    .single();
  if (error) handleChatDbError(error);
  return mapMessageRow(data as ChatMessageRow, me.id);
}

/** Best-effort system message for trip events; never throws so core flows stay resilient. */
export async function postSystemMessage(
  tripId: string,
  memberId: string | null,
  senderName: string,
  message: string,
  meta?: ChatMessageMeta,
): Promise<void> {
  try {
    const { error } = await db()
      .from("trip_messages")
      .insert({
        trip_id: tripId,
        member_id: memberId,
        sender_name: senderName,
        kind: "system",
        message: message.slice(0, 1500),
        meta: meta ?? null,
      });
    if (error) {
      console.warn("postSystemMessage skipped", { tripId, code: error.code });
    }
  } catch {
    // Non-fatal: chat table may not be migrated yet or transient DB hiccup.
  }
}
