import type { MediaType } from "./types";

export const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 50 * 1024 * 1024;

const EXT_TO_MIME: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  avif: "image/avif",
  heic: "image/heic",
  heif: "image/heif",
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  m4v: "video/x-m4v",
};

export function resolveFileMime(file: Pick<File, "type" | "name">): string {
  const raw = (file.type.toLowerCase().split(";")[0] ?? "").trim();
  if (raw) return raw;
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  return EXT_TO_MIME[ext] ?? "";
}

export function classifyFile(
  file: Pick<File, "type" | "name" | "size">,
): { mediaType: MediaType | null; mimeType: string; error: string | null } {
  const mime = resolveFileMime(file);
  if (mime.startsWith("image/")) {
    if (file.size <= 0 || file.size > MAX_IMAGE_BYTES) {
      return { mediaType: "image", mimeType: mime, error: "Photo must be between 1 byte and 15 MB." };
    }
    return { mediaType: "image", mimeType: mime, error: null };
  }
  if (mime.startsWith("video/")) {
    if (file.size <= 0 || file.size > MAX_VIDEO_BYTES) {
      return { mediaType: "video", mimeType: mime, error: "Video must be between 1 byte and 50 MB." };
    }
    return { mediaType: "video", mimeType: mime, error: null };
  }
  return {
    mediaType: null,
    mimeType: mime,
    error: "Unsupported format. Pick a JPG, PNG, WebP, GIF photo or MP4, WebM, MOV video.",
  };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function drawScaledThumbnail(source: CanvasImageSource, width: number, height: number): Promise<Blob | null> {
  if (width <= 0 || height <= 0) return Promise.resolve(null);
  const maxDim = 480;
  const scale = Math.min(1, maxDim / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) return Promise.resolve(null);
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return new Promise<Blob | null>((res) => canvas.toBlob((b) => res(b), "image/jpeg", 0.8));
}

export async function generateThumbnail(file: File, mediaType: MediaType): Promise<Blob | null> {
  if (typeof document === "undefined") return null;
  const url = URL.createObjectURL(file);
  try {
    if (mediaType === "image") {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        const t = setTimeout(() => reject(new Error("timeout")), 4000);
        el.onload = () => {
          clearTimeout(t);
          resolve(el);
        };
        el.onerror = () => {
          clearTimeout(t);
          reject(new Error("decode"));
        };
        el.src = url;
      });
      return await drawScaledThumbnail(img, img.width || 1, img.height || 1);
    }

    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "metadata";
    video.src = url;
    await new Promise<void>((resolve, reject) => {
      const t = setTimeout(() => reject(new Error("timeout")), 4000);
      video.onloadeddata = () => {
        clearTimeout(t);
        resolve();
      };
      video.onerror = () => {
        clearTimeout(t);
        reject(new Error("decode"));
      };
    });
    return await drawScaledThumbnail(video, video.videoWidth, video.videoHeight);
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function putSignedFile(
  url: string,
  body: Blob,
  contentType: string,
  onProgress?: (pct: number) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Type", contentType);
    if (onProgress) {
      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable && ev.total > 0) {
          onProgress(Math.min(99, Math.round((ev.loaded / ev.total) * 100)));
        }
      };
    }
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve();
      else reject(new Error(`Upload failed (${xhr.status})`));
    };
    xhr.onerror = () => reject(new Error("Network error while uploading media."));
    xhr.send(body);
  });
}
