import type { MediaType, MemoryDTO } from "../types";
import { logActivity, requireMember } from "./access";
import { postSystemMessage } from "./chat";
import { db, dbError } from "./db";
import { AppError } from "./errors";
import * as v from "./validate";

/* eslint-disable @typescript-eslint/no-explicit-any */

export const MEMORIES_BUCKET = "trip-memories";
export const MAX_IMAGE_BYTES = 15 * 1024 * 1024; // 15 MB
export const MAX_VIDEO_BYTES = 50 * 1024 * 1024; // 50 MB
export const MAX_THUMB_BYTES = 2 * 1024 * 1024; // 2 MB
const SIGNED_READ_TTL_SECONDS = 3600;

const IMAGE_EXT_BY_MIME: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
  "image/heic": "heic",
  "image/heif": "heif",
};

const VIDEO_EXT_BY_MIME: Record<string, string> = {
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
  "video/x-m4v": "m4v",
};

let bucketReady = false;

export async function ensureMemoriesBucket(): Promise<void> {
  if (bucketReady) return;
  const { data: buckets, error } = await db().storage.listBuckets();
  if (error) {
    console.error("listBuckets failed", error);
    throw new AppError(500, "storage_error", "Could not access media storage.");
  }
  if (!buckets?.some((b) => b.name === MEMORIES_BUCKET)) {
    const { error: createErr } = await db().storage.createBucket(MEMORIES_BUCKET, {
      public: false,
      fileSizeLimit: MAX_VIDEO_BYTES,
    });
    if (createErr && !createErr.message?.toLowerCase().includes("already exists")) {
      console.error("createBucket failed", createErr);
      throw new AppError(500, "storage_error", "Could not initialize private media storage.");
    }
  }
  bucketReady = true;
}

function handleMemoriesDbError(error: { message: string; code?: string }): never {
  if (error.message?.includes("trip_memories") || error.code === "42P01") {
    throw new AppError(
      503,
      "migration_required",
      "Trip Memories database table is not set up yet. Run supabase/migrations/20261207_memories_and_chat.sql in Supabase SQL Editor.",
    );
  }
  dbError(error);
}

export function validateMediaSpec(mimeType: string, fileSize: number): { mediaType: MediaType; ext: string } {
  const normalized = mimeType.toLowerCase().split(";")[0]!.trim();
  if (normalized in IMAGE_EXT_BY_MIME) {
    if (fileSize <= 0 || fileSize > MAX_IMAGE_BYTES) {
      throw new AppError(400, "file_too_large", "Photos must be between 1 byte and 15 MB.");
    }
    return { mediaType: "image", ext: IMAGE_EXT_BY_MIME[normalized]! };
  }
  if (normalized in VIDEO_EXT_BY_MIME) {
    if (fileSize <= 0 || fileSize > MAX_VIDEO_BYTES) {
      throw new AppError(400, "file_too_large", "Videos must be between 1 byte and 50 MB.");
    }
    return { mediaType: "video", ext: VIDEO_EXT_BY_MIME[normalized]! };
  }
  throw new AppError(
    400,
    "unsupported_media_type",
    "Unsupported file type. Upload JPG, PNG, WebP, GIF, HEIC photos or MP4, WebM, MOV videos.",
  );
}

export function isValidTripObjectPath(path: string, tripId: string, memberId: string): boolean {
  if (!path || path.includes("..") || path.startsWith("/")) return false;
  const prefix = `${tripId}/${memberId}/`;
  return path.startsWith(prefix) && path.length > prefix.length && /^[0-9a-f\-/_.a-z]+$/i.test(path);
}

async function assertStopInTrip(tripId: string, stopId: string | null): Promise<string | null> {
  if (!stopId) return null;
  const { data, error } = await db()
    .from("stops")
    .select("id,name")
    .eq("id", stopId)
    .eq("trip_id", tripId)
    .maybeSingle();
  if (error) dbError(error);
  if (!data) throw new AppError(400, "stop_not_found", "Selected stop was not found on this trip.");
  return data.name as string;
}

export async function createUploadUrls(uid: string, body: Record<string, unknown>) {
  const { trip, me } = await requireMember(body.tripId, uid);
  const mimeType = v.str(body, "mimeType", 100);
  const fileSize = v.int(body, "fileSize", 1, MAX_VIDEO_BYTES);
  const stopId = v.optUuid(body, "stopId");
  const wantThumbnail = body.wantThumbnail === true;
  await assertStopInTrip(trip.id, stopId);
  const { mediaType, ext } = validateMediaSpec(mimeType, fileSize);

  await ensureMemoriesBucket();

  const fileId = crypto.randomUUID();
  const storagePath = `${trip.id}/${me.id}/${fileId}.${ext}`;
  const { data: up, error: upErr } = await db().storage.from(MEMORIES_BUCKET).createSignedUploadUrl(storagePath);
  if (upErr || !up) {
    console.error("createSignedUploadUrl error", upErr);
    throw new AppError(500, "storage_error", "Could not create upload URL.");
  }

  let thumbnailPath: string | null = null;
  let thumbnailSignedUrl: string | null = null;
  if (wantThumbnail) {
    thumbnailPath = `${trip.id}/${me.id}/thumb_${fileId}.jpg`;
    const { data: thumbUp, error: thumbErr } = await db()
      .storage
      .from(MEMORIES_BUCKET)
      .createSignedUploadUrl(thumbnailPath);
    if (!thumbErr && thumbUp) {
      thumbnailSignedUrl = thumbUp.signedUrl;
    } else {
      thumbnailPath = null;
    }
  }

  return {
    mediaType,
    storagePath,
    signedUrl: up.signedUrl,
    token: up.token,
    thumbnailPath,
    thumbnailSignedUrl,
  };
}

export async function commitMemory(uid: string, body: Record<string, unknown>): Promise<MemoryDTO> {
  const { trip, me } = await requireMember(body.tripId, uid);
  const storagePath = v.str(body, "storagePath", 300);
  if (!isValidTripObjectPath(storagePath, trip.id, me.id)) {
    throw new AppError(400, "invalid_input", "Invalid storage path.");
  }
  const thumbnailPath = v.optStr(body, "thumbnailPath", 300);
  if (thumbnailPath && !isValidTripObjectPath(thumbnailPath, trip.id, me.id)) {
    throw new AppError(400, "invalid_input", "Invalid thumbnail path.");
  }
  const mimeType = v.str(body, "mimeType", 100);
  const fileSize = v.int(body, "fileSize", 1, MAX_VIDEO_BYTES);
  const { mediaType } = validateMediaSpec(mimeType, fileSize);
  const stopId = v.optUuid(body, "stopId");
  const stopName = await assertStopInTrip(trip.id, stopId);
  const caption = v.optStr(body, "caption", 300);

  const { data, error } = await db()
    .from("trip_memories")
    .insert({
      trip_id: trip.id,
      member_id: me.id,
      uploader_name: me.display_name,
      stop_id: stopId,
      storage_path: storagePath,
      thumbnail_path: thumbnailPath,
      media_type: mediaType,
      mime_type: mimeType.toLowerCase().split(";")[0]!.trim(),
      file_size: fileSize,
      caption,
    })
    .select()
    .single();
  if (error) handleMemoriesDbError(error);

  const label = mediaType === "video" ? "video" : "photo";
  const where = stopName ? ` at ${stopName}` : "";
  await logActivity(trip.id, me.id, `${me.display_name} added a ${label}${where}`);
  await postSystemMessage(
    trip.id,
    me.id,
    me.display_name,
    `${me.display_name} shared a ${label}${where}`,
    { event: "memory_added", tab: "memories", refId: data.id },
  );

  const [signed] = await signMemoryUrls([data]);
  return mapMemoryRow(data, stopName, signed?.url ?? "", signed?.thumbnailUrl ?? null, me);
}

async function signMemoryUrls(rows: any[]): Promise<{ url: string; thumbnailUrl: string | null }[]> {
  if (rows.length === 0) return [];
  const paths: string[] = [];
  for (const r of rows) {
    paths.push(r.storage_path);
    if (r.thumbnail_path) paths.push(r.thumbnail_path);
  }
  const { data, error } = await db().storage.from(MEMORIES_BUCKET).createSignedUrls(paths, SIGNED_READ_TTL_SECONDS);
  if (error || !data) {
    console.error("createSignedUrls error", error);
    return rows.map(() => ({ url: "", thumbnailUrl: null }));
  }
  const map = new Map<string, string>();
  for (const entry of data) {
    if (entry.path && entry.signedUrl) map.set(entry.path, entry.signedUrl);
  }
  return rows.map((r) => ({
    url: map.get(r.storage_path) ?? "",
    thumbnailUrl: r.thumbnail_path ? map.get(r.thumbnail_path) ?? null : null,
  }));
}

function mapMemoryRow(
  row: any,
  stopName: string | null,
  url: string,
  thumbnailUrl: string | null,
  me: { id: string; role: string },
): MemoryDTO {
  return {
    id: row.id,
    tripId: row.trip_id,
    memberId: row.member_id ?? null,
    uploaderName: row.uploader_name,
    stopId: row.stop_id ?? null,
    stopName,
    mediaType: row.media_type,
    mimeType: row.mime_type,
    fileSize: Number(row.file_size),
    caption: row.caption ?? null,
    url,
    thumbnailUrl,
    createdAt: row.created_at,
    canDelete: me.role === "admin" || row.member_id === me.id,
  };
}

export async function listMemories(
  uid: string,
  tripId: unknown,
  opts: { stopId?: string | null; cursor?: string | null; limit?: number } = {},
): Promise<{
  items: MemoryDTO[];
  nextCursor: string | null;
  totalCount: number;
  stopCounts: Record<string, number>;
}> {
  const { trip, me } = await requireMember(tripId, uid);
  const limit = Math.min(Math.max(opts.limit ?? 12, 1), 30);

  let q = db()
    .from("trip_memories")
    .select("*")
    .eq("trip_id", trip.id)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(limit + 1);

  if (opts.stopId) {
    if (!v.isUuid(opts.stopId)) throw new AppError(400, "invalid_input", "stopId is invalid");
    q = q.eq("stop_id", opts.stopId);
  }
  if (opts.cursor) {
    if (Number.isNaN(Date.parse(opts.cursor))) throw new AppError(400, "invalid_input", "cursor is invalid");
    q = q.lt("created_at", opts.cursor);
  }

  const [memRes, countsRes, stopsRes] = await Promise.all([
    q,
    db().from("trip_memories").select("stop_id").eq("trip_id", trip.id),
    db().from("stops").select("id,name").eq("trip_id", trip.id),
  ]);

  if (memRes.error) handleMemoriesDbError(memRes.error);
  if (countsRes.error) handleMemoriesDbError(countsRes.error);
  if (stopsRes.error) dbError(stopsRes.error);

  const stopNameById = new Map<string, string>((stopsRes.data ?? []).map((s: any) => [s.id, s.name]));
  const stopCounts: Record<string, number> = {};
  for (const r of countsRes.data ?? []) {
    if (r.stop_id) stopCounts[r.stop_id] = (stopCounts[r.stop_id] ?? 0) + 1;
  }

  const rows = memRes.data ?? [];
  const hasMore = rows.length > limit;
  const pageRows = hasMore ? rows.slice(0, limit) : rows;
  const signed = await signMemoryUrls(pageRows);

  const items = pageRows.map((row: any, i: number) =>
    mapMemoryRow(
      row,
      row.stop_id ? stopNameById.get(row.stop_id) ?? null : null,
      signed[i]?.url ?? "",
      signed[i]?.thumbnailUrl ?? null,
      me,
    ),
  );
  const nextCursor = hasMore ? pageRows[pageRows.length - 1]!.created_at : null;

  return {
    items,
    nextCursor,
    totalCount: (countsRes.data ?? []).length,
    stopCounts,
  };
}

export async function updateMemory(uid: string, body: Record<string, unknown>): Promise<MemoryDTO> {
  const { trip, me } = await requireMember(body.tripId, uid);
  const memoryId = v.uuid(body, "memoryId");
  const { data: existing, error } = await db()
    .from("trip_memories")
    .select("*")
    .eq("id", memoryId)
    .eq("trip_id", trip.id)
    .maybeSingle();
  if (error) handleMemoriesDbError(error);
  if (!existing) throw new AppError(404, "memory_not_found", "Memory not found.");
  if (me.role !== "admin" && existing.member_id !== me.id) {
    throw new AppError(403, "forbidden", "Only the uploader or a trip admin can edit this memory.");
  }

  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  let stopName: string | null = null;
  if ("caption" in body) patch.caption = v.optStr(body, "caption", 300);
  if ("stopId" in body) {
    const sid = v.optUuid(body, "stopId");
    stopName = await assertStopInTrip(trip.id, sid);
    patch.stop_id = sid;
  } else if (existing.stop_id) {
    stopName = await assertStopInTrip(trip.id, existing.stop_id);
  }

  const { data: updated, error: upErr } = await db()
    .from("trip_memories")
    .update(patch)
    .eq("id", memoryId)
    .eq("trip_id", trip.id)
    .select()
    .single();
  if (upErr) handleMemoriesDbError(upErr);
  const [signed] = await signMemoryUrls([updated]);
  return mapMemoryRow(updated, stopName, signed?.url ?? "", signed?.thumbnailUrl ?? null, me);
}

export async function deleteMemory(uid: string, tripId: unknown, memoryIdRaw: unknown): Promise<{ deleted: boolean }> {
  const { trip, me } = await requireMember(tripId, uid);
  if (!v.isUuid(memoryIdRaw)) throw new AppError(400, "invalid_input", "memoryId is invalid");
  const memoryId = memoryIdRaw;

  const { data: existing, error } = await db()
    .from("trip_memories")
    .select("*")
    .eq("id", memoryId)
    .eq("trip_id", trip.id)
    .maybeSingle();
  if (error) handleMemoriesDbError(error);
  if (!existing) return { deleted: false };
  if (me.role !== "admin" && existing.member_id !== me.id) {
    throw new AppError(403, "forbidden", "Only the uploader or a trip admin can delete this memory.");
  }

  const toRemove = [existing.storage_path, existing.thumbnail_path].filter(Boolean) as string[];
  if (toRemove.length) {
    await db().storage.from(MEMORIES_BUCKET).remove(toRemove);
  }

  const { error: delErr } = await db()
    .from("trip_memories")
    .delete()
    .eq("id", memoryId)
    .eq("trip_id", trip.id);
  if (delErr) handleMemoriesDbError(delErr);

  return { deleted: true };
}
