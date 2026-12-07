import { describe, expect, it } from "vitest";
import { AppError } from "../lib/server/errors";
import { isValidTripObjectPath, MAX_IMAGE_BYTES, MAX_VIDEO_BYTES, validateMediaSpec } from "../lib/server/memories";

describe("memories validation and security", () => {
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

  it("prevents cross-trip and path-traversal object paths", () => {
    const tripId = "11111111-1111-1111-1111-111111111111";
    const memberId = "22222222-2222-2222-2222-222222222222";
    expect(isValidTripObjectPath(`${tripId}/${memberId}/abc.jpg`, tripId, memberId)).toBe(true);
    expect(isValidTripObjectPath(`${tripId}/${memberId}/../other.jpg`, tripId, memberId)).toBe(false);
    expect(isValidTripObjectPath(`other-trip/${memberId}/abc.jpg`, tripId, memberId)).toBe(false);
    expect(isValidTripObjectPath(`/${tripId}/${memberId}/abc.jpg`, tripId, memberId)).toBe(false);
  });
});
