import { beforeEach, describe, expect, it, vi } from "vitest";
import { classifyFile, formatBytes, resolveFileMime } from "../lib/media";
import { AppError } from "../lib/server/errors";
import {
  clearSignedUrlCache,
  commitMemory,
  createUploadUrls,
  deleteMemory,
  isValidTripObjectPath,
  MAX_IMAGE_BYTES,
  MAX_VIDEO_BYTES,
  validateMediaSpec,
} from "../lib/server/memories";
import * as access from "../lib/server/access";
import * as dbMod from "../lib/server/db";

const TRIP_ID = "11111111-1111-1111-1111-111111111111";
const ADMIN_ID = "22222222-2222-2222-2222-222222222222";
const MEMBER_ID = "33333333-3333-3333-3333-333333333333";
const MEMORY_ID = "44444444-4444-4444-4444-444444444444";

describe("memories validation and security", () => {
  beforeEach(() => {
    clearSignedUrlCache();
    vi.restoreAllMocks();
  });

  it("accepts valid photo and video specs within size limits", () => {
    expect(validateMediaSpec("image/jpeg", 1024 * 500)).toEqual({ mediaType: "image", ext: "jpg" });
    expect(validateMediaSpec("image/png; charset=binary", MAX_IMAGE_BYTES)).toEqual({ mediaType: "image", ext: "png" });
    expect(validateMediaSpec("video/mp4", 10 * 1024 * 1024)).toEqual({ mediaType: "video", ext: "mp4" });
    expect(validateMediaSpec("video/webm", MAX_VIDEO_BYTES)).toEqual({ mediaType: "video", ext: "webm" });
  });

  it("rejects oversized or unsupported media files", () => {
    expect(() => validateMediaSpec("image/jpeg", MAX_IMAGE_BYTES + 1)).toThrow(AppError);
    expect(() => validateMediaSpec("video/mp4", MAX_VIDEO_BYTES + 1)).toThrow(AppError);
    expect(() => validateMediaSpec("application/pdf", 1000)).toThrow(AppError);
    expect(() => validateMediaSpec("text/html", 100)).toThrow(AppError);
  });

  it("classifies client files and resolves missing MIME types by extension", () => {
    expect(resolveFileMime({ type: "", name: "photo.HEIC" })).toBe("image/heic");
    expect(classifyFile({ type: "", name: "clip.mp4", size: 2048 })).toEqual({
      mediaType: "video",
      mimeType: "video/mp4",
      error: null,
    });
    expect(classifyFile({ type: "image/png", name: "huge.png", size: MAX_IMAGE_BYTES + 1 }).error).toMatch(/15 MB/);
    expect(classifyFile({ type: "application/zip", name: "bad.zip", size: 100 }).mediaType).toBeNull();
    expect(formatBytes(512)).toBe("1 KB");
    expect(formatBytes(3 * 1024 * 1024)).toBe("3.0 MB");
  });

  it("prevents cross-trip and path-traversal object paths", () => {
    expect(isValidTripObjectPath(`${TRIP_ID}/${ADMIN_ID}/abc.jpg`, TRIP_ID, ADMIN_ID)).toBe(true);
    expect(isValidTripObjectPath(`${TRIP_ID}/${ADMIN_ID}/../other.jpg`, TRIP_ID, ADMIN_ID)).toBe(false);
    expect(isValidTripObjectPath(`other-trip/${ADMIN_ID}/abc.jpg`, TRIP_ID, ADMIN_ID)).toBe(false);
    expect(isValidTripObjectPath(`/${TRIP_ID}/${ADMIN_ID}/abc.jpg`, TRIP_ID, ADMIN_ID)).toBe(false);
  });

  it("blocks non-members from requesting upload URLs or committing memories", async () => {
    vi.spyOn(access, "requireMember").mockRejectedValue(new AppError(403, "not_a_member", "You are not a member of this trip."));
    await expect(
      createUploadUrls("outsider-uid", { tripId: TRIP_ID, mimeType: "image/jpeg", fileSize: 1024 }),
    ).rejects.toMatchObject({ status: 403, code: "not_a_member" });

    await expect(
      commitMemory("outsider-uid", {
        tripId: TRIP_ID,
        storagePath: `${TRIP_ID}/${MEMBER_ID}/a.jpg`,
        mimeType: "image/jpeg",
        fileSize: 1024,
      }),
    ).rejects.toMatchObject({ status: 403, code: "not_a_member" });
  });

  it("rejects cross-member storagePath on commitMemory", async () => {
    vi.spyOn(access, "requireMember").mockResolvedValue({
      trip: { id: TRIP_ID, status: "open" } as never,
      me: { id: MEMBER_ID, role: "member", display_name: "Riya" } as never,
    });

    await expect(
      commitMemory("riya-uid", {
        tripId: TRIP_ID,
        storagePath: `${TRIP_ID}/${ADMIN_ID}/forged.jpg`,
        mimeType: "image/jpeg",
        fileSize: 1024,
      }),
    ).rejects.toMatchObject({ status: 400, code: "invalid_input" });
  });

  it("enforces uploader/admin authorization on deleteMemory and deletes DB row before storage", async () => {
    const removeSpy = vi.fn().mockResolvedValue({ error: null });
    const dbDeleteEq2 = vi.fn().mockResolvedValue({ error: null });
    const dbDeleteEq1 = vi.fn(() => ({ eq: dbDeleteEq2 }));
    const memoryRow = {
      id: MEMORY_ID,
      trip_id: TRIP_ID,
      member_id: ADMIN_ID,
      uploader_name: "Aman",
      stop_id: null,
      storage_path: `${TRIP_ID}/${ADMIN_ID}/photo.png`,
      thumbnail_path: null,
      media_type: "image",
      mime_type: "image/png",
      file_size: 1234,
      caption: null,
      created_at: "2026-12-07T10:00:00Z",
      updated_at: "2026-12-07T10:00:00Z",
    };

    const mockClient = {
      from: vi.fn(() => ({
        select: () => ({
          eq: () => ({
            eq: () => ({
              maybeSingle: vi.fn().mockResolvedValue({ data: memoryRow, error: null }),
            }),
          }),
        }),
        delete: () => ({ eq: dbDeleteEq1 }),
      })),
      storage: {
        from: vi.fn(() => ({ remove: removeSpy })),
      },
    };
    vi.spyOn(dbMod, "db").mockReturnValue(mockClient as never);

    // Non-admin member cannot delete Aman's memory
    vi.spyOn(access, "requireMember").mockResolvedValueOnce({
      trip: { id: TRIP_ID, status: "open" } as never,
      me: { id: MEMBER_ID, role: "member", display_name: "Riya" } as never,
    });
    await expect(deleteMemory("riya-uid", TRIP_ID, MEMORY_ID)).rejects.toMatchObject({
      status: 403,
      code: "forbidden",
    });
    expect(removeSpy).not.toHaveBeenCalled();

    // Admin can delete; DB delete runs before storage remove
    vi.spyOn(access, "requireMember").mockResolvedValueOnce({
      trip: { id: TRIP_ID, status: "open" } as never,
      me: { id: ADMIN_ID, role: "admin", display_name: "Aman" } as never,
    });
    const res = await deleteMemory("aman-uid", TRIP_ID, MEMORY_ID);
    expect(res).toEqual({ deleted: true });
    expect(dbDeleteEq2).toHaveBeenCalledTimes(1);
    expect(removeSpy).toHaveBeenCalledWith([memoryRow.storage_path]);
  });
});
