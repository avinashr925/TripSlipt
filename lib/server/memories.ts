import type { MediaType, MemoryDTO } from "../types";
import { logActivity, requireMember } from "./access";
import { postSystemMessage } from "./chat";
import { db, dbError, type DbErrorLike } from "./db";
import type { MemoryRow } from "./db-types";
import { AppError } from "./errors";
import * as v from "./validate";

export const MEMORIES_BUCKET = "trip-memories";
export const MAX_IMAGE_BYTES = 15 * 1024 * 1024; // 15 MB
export const MAX_VIDEO_BYTES = 50 * 1024 * 1024; // 50 MB
export const MAX_THUMB_BYTES = 2 * 1024 * 1024; // 2 MB
const SIGNED_READ_TTL_SECONDS = 3600;
const SIGNED_CACHE_TTL_MS = 45 * 60 * 1000; // reuse signed read URLs for 45m (1h TTL)
const SIGNED_CACHE_MAX_ENTRIES = 500;

interface CachedSignedUrl {
  url: string;
  expiresAt: number;
}

const signedUrlCache = new Map<string, CachedSignedUrl>();

export function clearSignedUrlCache(): void {
  signedUrlCache.clear();
}

function getCachedSignedUrl(path: string, now: number): string | null {
  const hit = signedUrlCache.get(path);
  if (!hit) return null;
  if (hit.expiresAt <= now) {
    signedUrlCache.delete(path);
    return null;
  }
  return hit.url;
}

function setCachedSignedUrl(path: string, url: string, now: number): void {
  if (signedUrlCache.size >= SIGNED_CACHE_MAX_ENTRIES) {
    const oldestKey = signedUrlCache.keys().next().value;
    if (oldestKey) signedUrlCache.delete(oldestKey);
  }
  signedUrlCache.set(path, { url, expiresAt: now + SIGNED_CACHE_TTL_MS });
}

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
    console.error("listBuckets failed", { message: error.message });
    throw new AppError(500, "storage_error", "Could not access media storage.");
  }
  if (!buckets?.some((b) => b.name === MEMORIES_BUCKET)) {
    const { error: createErr } = await db().storage.createBucket(MEMORIES_BUCKET, {
      public: false,
      fileSizeLimit: MAX_VIDEO_BYTES,
    });
    if (createErr && !createErr.message?.toLowerCase().includes("already exists")) {
      console.error("createBucket failed", { message: createErr.message });
      throw new AppError(500, "storage_error", "Could not initialize private media storage.");
    }
  }
  bucketReady = true;
}

function handleMemoriesDbError(error: DbErrorLike): never {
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
  const normalized = (mimeType.toLowerCase().split(";")[0] ?? "").trim();
  const imageExt = IMAGE_EXT_BY_MIME[normalized];
  if (imageExt) {
    if (fileSize <= 0 || fileSize > MAX_IMAGE_BYTES) {
      throw new AppError(400, "file_too_large", "Photos must be between 1 byte and 15 MB.");
    }
    return { mediaType: "image", ext: imageExt };
  }
  const videoExt = VIDEO_EXT_BY_MIME[normalized];
  if (videoExt) {
    if (fileSize <= 0 || fileSize > MAX_VIDEO_BYTES) {
      throw new AppError(400, "file_too_large", "Videos must be between 1 byte and 50 MB.");
    }
    return { mediaType: "video", ext: videoExt };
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
  return (data as { id: string; name: string }).name;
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
    console.error("createSignedUploadUrl error", { message: upErr?.message });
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
  const normalizedMime = (mimeType.toLowerCase().split(";")[0] ?? "").trim();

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
      mime_type: normalizedMime,
      file_size: fileSize,
      caption,
    })
    .select()
    .single();
  if (error) handleMemoriesDbError(error);
  const inserted = data as MemoryRow;

  const label = mediaType === "video" ? "video" : "photo";
  const where = stopName ? ` at ${stopName}` : "";
  await logActivity(trip.id, me.id, `${me.display_name} added a ${label}${where}`);
  await postSystemMessage(
    trip.id,
    me.id,
    me.display_name,
    `${me.display_name} shared a ${label}${where}`,
    { event: "memory_added", tab: "memories", refId: inserted.id },
  );

  const [signed] = await signMemoryUrls([inserted]);
  return mapMemoryRow(inserted, stopName, signed?.url ?? "", signed?.thumbnailUrl ?? null, me);
}

async function signMemoryUrls(rows: MemoryRow[]): Promise<{ url: string; thumbnailUrl: string | null }[]> {
  if (rows.length === 0) return [];
  const now = Date.now();
  const urlMap = new Map<string, string>();
  const missingPaths: string[] = [];

  for (const r of rows) {
    const mainCached = getCachedSignedUrl(r.storage_path, now);
    if (mainCached) urlMap.set(r.storage_path, mainCached);
    else missingPaths.push(r.storage_path);

    if (r.thumbnail_path) {
      const thumbCached = getCachedSignedUrl(r.thumbnail_path, now);
      if (thumbCached) urlMap.set(r.thumbnail_path, thumbCached);
      else missingPaths.push(r.thumbnail_path);
    }
  }

  if (missingPaths.length > 0) {
    const uniqueMissing = [...new Set(missingPaths)];
    const { data, error } = await db().storage.from(MEMORIES_BUCKET).createSignedUrls(uniqueMissing, SIGNED_READ_TTL_SECONDS);
    if (error || !data) {
      console.error("createSignedUrls error", { message: error?.message });
    } else {
      for (const entry of data) {
        if (entry.path && entry.signedUrl) {
          urlMap.set(entry.path, entry.signedUrl);
          setCachedSignedUrl(entry.path, entry.signedUrl, now);
        }
      }
    }
  }

  return rows.map((r) => ({
    url: urlMap.get(r.storage_path) ?? "",
    thumbnailUrl: r.thumbnail_path ? urlMap.get(r.thumbnail_path) ?? null : null,
  }));
}

function mapMemoryRow(
  row: MemoryRow,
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
  const limit = Math.min(Math.max(Math.trunc(opts.limit ?? 12), 1), 30);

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

  const stopRows = (stopsRes.data ?? []) as { id: string; name: string }[];
  const stopNameById = new Map<string, string>(stopRows.map((s) => [s.id, s.name]));
  const countRows = (countsRes.data ?? []) as { stop_id: string | null }[];
  const stopCounts: Record<string, number> = {};
  for (const r of countRows) {
    if (r.stop_id) stopCounts[r.stop_id] = (stopCounts[r.stop_id] ?? 0) + 1;
  }

  const rows = (memRes.data ?? []) as MemoryRow[];
  const hasMore = rows.length > limit;
  const pageRows = hasMore ? rows.slice(0, limit) : rows;
  const signed = await signMemoryUrls(pageRows);

  const items = pageRows.map((row, i) =>
    mapMemoryRow(
      row,
      row.stop_id ? stopNameById.get(row.stop_id) ?? null : null,
      signed[i]?.url ?? "",
      signed[i]?.thumbnailUrl ?? null,
      me,
    ),
  );
  const lastRow = pageRows[pageRows.length - 1];
  const nextCursor = hasMore && lastRow ? lastRow.created_at : null;

  return {
    items,
    nextCursor,
    totalCount: countRows.length,
    stopCounts,
  };
}

export async function updateMemory(uid: string, body: Record<string, unknown>): Promise<MemoryDTO> {
  const { trip, me } = await requireMember(body.tripId, uid);
  const memoryId = v.uuid(body, "memoryId");
  const { data: existingRaw, error } = await db()
    .from("trip_memories")
    .select("*")
    .eq("id", memoryId)
    .eq("trip_id", trip.id)
    .maybeSingle();
  if (error) handleMemoriesDbError(error);
  const existing = existingRaw as MemoryRow | null;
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

  const { data: updatedRaw, error: upErr } = await db()
    .from("trip_memories")
    .update(patch)
    .eq("id", memoryId)
    .eq("trip_id", trip.id)
    .select()
    .single();
  if (upErr) handleMemoriesDbError(upErr);
  const updated = updatedRaw as MemoryRow;
  const [signed] = await signMemoryUrls([updated]);
  return mapMemoryRow(updated, stopName, signed?.url ?? "", signed?.thumbnailUrl ?? null, me);
}

export async function deleteMemory(uid: string, tripId: unknown, memoryIdRaw: unknown): Promise<{ deleted: boolean }> {
  const { trip, me } = await requireMember(tripId, uid);
  if (!v.isUuid(memoryIdRaw)) throw new AppError(400, "invalid_input", "memoryId is invalid");
  const memoryId = memoryIdRaw;

  const { data: existingRaw, error } = await db()
    .from("trip_memories")
    .select("*")
    .eq("id", memoryId)
    .eq("trip_id", trip.id)
    .maybeSingle();
  if (error) handleMemoriesDbError(error);
  const existing = existingRaw as MemoryRow | null;
  if (!existing) return { deleted: false };
  if (me.role !== "admin" && existing.member_id !== me.id) {
    throw new AppError(403, "forbidden", "Only the uploader or a trip admin can delete this memory.");
  }

  // Delete the DB record first so a DB failure never leaves an orphaned row pointing to deleted files.
  const { error: delErr } = await db()
    .from("trip_memories")
    .delete()
    .eq("id", memoryId)
    .eq("trip_id", trip.id);
  if (delErr) handleMemoriesDbError(delErr);

  const toRemove = [existing.storage_path, existing.thumbnail_path].filter((p): p is string => Boolean(p));
  for (const p of toRemove) signedUrlCache.delete(p);
  if (toRemove.length) {
    const { error: rmErr } = await db().storage.from(MEMORIES_BUCKET).remove(toRemove);
    if (rmErr) {
      console.warn("memory storage cleanup failed", { memoryId, message: rmErr.message });
    }
  }

  return { deleted: true };
}
