"use client";
import {
  Camera, ChevronLeft, ChevronRight, Clock, Film, ImagePlus, LayoutGrid,
  List, MapPin, Pencil, Play, RefreshCw, Trash2, Upload, X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "@/lib/client";
import { dayKey, formatDateTime, formatDayLabel } from "@/lib/format";
import type { MediaType, MemoryDTO } from "@/lib/types";
import type { TabProps } from "./tabs";
import { Avatar, Badge, Button, Card, Empty, ErrorBox, Field, Input, Select, Sheet, Spinner } from "./ui";

interface MemoriesResponse {
  items: MemoryDTO[];
  nextCursor: string | null;
  totalCount: number;
  stopCounts: Record<string, number>;
}

interface UploadUrlResponse {
  mediaType: MediaType;
  storagePath: string;
  signedUrl: string;
  thumbnailPath: string | null;
  thumbnailSignedUrl: string | null;
}

interface QueuedFile {
  id: string;
  file: File;
  mimeType: string;
  previewUrl: string;
  mediaType: MediaType | null;
  caption: string;
  stopId: string;
  progress: number;
  status: "ready" | "uploading" | "done" | "error" | "invalid";
  error: string | null;
}

const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
const MAX_VIDEO_BYTES = 50 * 1024 * 1024;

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

function resolveFileMime(file: File): string {
  const raw = file.type.toLowerCase().split(";")[0]!.trim();
  if (raw) return raw;
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  return EXT_TO_MIME[ext] ?? "";
}

function classifyFile(file: File): { mediaType: MediaType | null; mimeType: string; error: string | null } {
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
  return { mediaType: null, mimeType: mime, error: "Unsupported format. Pick a JPG, PNG, WebP, GIF photo or MP4, WebM, MOV video." };
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

async function generateThumbnail(file: File, mediaType: MediaType): Promise<Blob | null> {
  if (typeof document === "undefined") return null;
  const url = URL.createObjectURL(file);
  try {
    if (mediaType === "image") {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        const t = setTimeout(() => reject(new Error("timeout")), 4000);
        el.onload = () => { clearTimeout(t); resolve(el); };
        el.onerror = () => { clearTimeout(t); reject(new Error("decode")); };
        el.src = url;
      });
      const maxDim = 480;
      const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      ctx.drawImage(img, 0, 0, w, h);
      return await new Promise<Blob | null>((res) => canvas.toBlob((b) => res(b), "image/jpeg", 0.8));
    }
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "metadata";
    video.src = url;
    await new Promise<void>((resolve, reject) => {
      const t = setTimeout(() => reject(new Error("timeout")), 4000);
      video.onloadeddata = () => { clearTimeout(t); resolve(); };
      video.onerror = () => { clearTimeout(t); reject(new Error("decode")); };
    });
    if (video.videoWidth > 0 && video.videoHeight > 0) {
      const maxDim = 480;
      const scale = Math.min(1, maxDim / Math.max(video.videoWidth, video.videoHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
      canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      return await new Promise<Blob | null>((res) => canvas.toBlob((b) => res(b), "image/jpeg", 0.8));
    }
    return null;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function putSignedFile(url: string, body: Blob, contentType: string, onProgress?: (pct: number) => void): Promise<void> {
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

export function MemoriesTab({ state }: TabProps) {
  const tripId = state.trip.id;
  const [view, setView] = useState<"timeline" | "gallery">("timeline");
  const [selectedStopId, setSelectedStopId] = useState<string>("all");
  const [items, setItems] = useState<MemoryDTO[] | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [totalCount, setTotalCount] = useState(0);
  const [stopCounts, setStopCounts] = useState<Record<string, number>>({});
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);

  const loadMemories = useCallback(async (stopFilter: string, cursor: string | null = null, append = false) => {
    try {
      if (append) setLoadingMore(true);
      const params = new URLSearchParams({ tripId, limit: "12" });
      if (stopFilter !== "all") params.set("stopId", stopFilter);
      if (cursor) params.set("cursor", cursor);
      const res = await api<MemoriesResponse>(`/api/memories?${params.toString()}`);
      setItems((prev) => (append && prev ? [...prev, ...res.items] : res.items));
      setNextCursor(res.nextCursor);
      setTotalCount(res.totalCount);
      setStopCounts(res.stopCounts);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
      if (!append) setItems((prev) => prev ?? []);
    } finally {
      setLoadingMore(false);
    }
  }, [tripId]);

  useEffect(() => {
    const t = setTimeout(() => { void loadMemories(selectedStopId, null, false); }, 0);
    const onVisible = () => {
      if (document.visibilityState === "visible") void loadMemories(selectedStopId, null, false);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(t);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [selectedStopId, loadMemories]);

  const selectStop = (stopId: string) => {
    if (stopId === selectedStopId) return;
    setItems(null);
    setSelectedStopId(stopId);
  };

  const groupedTimeline = useMemo(() => {
    if (!items) return [];
    const groups = new Map<string, MemoryDTO[]>();
    for (const item of items) {
      const k = dayKey(item.createdAt);
      groups.set(k, [...(groups.get(k) ?? []), item]);
    }
    return [...groups.entries()];
  }, [items]);

  const activeStopName = selectedStopId === "all"
    ? null
    : state.stops.find((s) => s.id === selectedStopId)?.name ?? null;

  const viewerItem = viewerIndex !== null && items ? items[viewerIndex] ?? null : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Trip Memories</h2>
          <p className="text-xs text-slate-500">Shared travel journal linked to your route stops.</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-xl bg-slate-200 p-1 text-xs">
            <button
              type="button"
              onClick={() => setView("timeline")}
              className={`flex min-h-8 items-center gap-1 rounded-lg px-2.5 font-medium ${view === "timeline" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"}`}
            >
              <List className="h-3.5 w-3.5" /> Timeline
            </button>
            <button
              type="button"
              onClick={() => setView("gallery")}
              className={`flex min-h-8 items-center gap-1 rounded-lg px-2.5 font-medium ${view === "gallery" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"}`}
            >
              <LayoutGrid className="h-3.5 w-3.5" /> Gallery
            </button>
          </div>
          <button
            type="button"
            onClick={() => void loadMemories(selectedStopId, null, false)}
            aria-label="Refresh memories"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
          <Button size="sm" onClick={() => setUploadOpen(true)} aria-label="Add photos / videos" className="whitespace-nowrap">
            <ImagePlus className="h-4 w-4 shrink-0" />
            <span className="sm:hidden">Add media</span>
            <span className="hidden sm:inline">Add photos / videos</span>
          </Button>
        </div>
      </div>

      {/* Location-aware stop filter */}
      <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1" role="tablist" aria-label="Filter memories by stop">
        <button
          type="button"
          role="tab"
          aria-selected={selectedStopId === "all"}
          onClick={() => selectStop("all")}
          className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
            selectedStopId === "all"
              ? "border-indigo-600 bg-indigo-600 text-white"
              : "border-slate-300 bg-white text-slate-700 hover:border-indigo-300"
          }`}
        >
          All ({totalCount})
        </button>
        {state.stops.map((stop) => {
          const count = stopCounts[stop.id] ?? 0;
          const active = selectedStopId === stop.id;
          return (
            <button
              key={stop.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => selectStop(stop.id)}
              className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                active
                  ? "border-indigo-600 bg-indigo-600 text-white"
                  : "border-slate-300 bg-white text-slate-700 hover:border-indigo-300"
              }`}
            >
              <MapPin className="h-3 w-3" />
              {stop.name}
              <span className={`rounded-full px-1.5 py-0.5 text-[10px] ${active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600"}`}>
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {error && <ErrorBox message={error} onRetry={() => loadMemories(selectedStopId, null, false)} />}

      {items === null ? (
        <Spinner label="Loading memories…" />
      ) : items.length === 0 ? (
        <Empty
          icon={<Camera className="h-8 w-8" />}
          title={activeStopName ? `No memories at ${activeStopName} yet` : "No trip memories yet"}
          hint={
            activeStopName
              ? `Capture photos or videos from ${activeStopName} to build your location scrapbook.`
              : "Upload photos and videos from each stop so everyone can relive the journey."
          }
          action={
            <Button onClick={() => setUploadOpen(true)}>
              <Upload className="h-4 w-4" /> Upload first memory
            </Button>
          }
        />
      ) : view === "gallery" ? (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {items.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setViewerIndex(idx)}
              className="group relative aspect-square overflow-hidden rounded-2xl border border-slate-200 bg-slate-200 text-left shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              {item.mediaType === "image" ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={item.thumbnailUrl || item.url}
                  alt={item.caption || `Memory by ${item.uploaderName}`}
                  loading="lazy"
                  className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                />
              ) : item.thumbnailUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={item.thumbnailUrl}
                  alt={item.caption || `Video by ${item.uploaderName}`}
                  loading="lazy"
                  className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                />
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center gap-1 bg-slate-800 text-white">
                  <Film className="h-7 w-7 opacity-80" />
                  <span className="text-[11px] opacity-75">Video</span>
                </div>
              )}

              {item.mediaType === "video" && (
                <span className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-slate-900/75 text-white">
                  <Play className="h-3.5 w-3.5 fill-current" />
                </span>
              )}

              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/80 via-slate-950/35 to-transparent p-2 text-white">
                {item.stopName && (
                  <p className="flex items-center gap-1 truncate text-[11px] font-medium">
                    <MapPin className="h-3 w-3 shrink-0" /> {item.stopName}
                  </p>
                )}
                <p className="truncate text-[11px] text-white/85">{item.caption || item.uploaderName}</p>
              </div>
            </button>
          ))}
        </div>
      ) : (
        <div className="space-y-5">
          {groupedTimeline.map(([day, list]) => (
            <section key={day} className="space-y-2.5">
              <h3 className="px-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
                {formatDayLabel(day)}
              </h3>
              <div className="space-y-3">
                {list.map((item) => {
                  const idx = items.findIndex((x) => x.id === item.id);
                  return (
                    <Card key={item.id} className="overflow-hidden !p-0">
                      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <Avatar name={item.uploaderName} size={30} />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-slate-900">{item.uploaderName}</p>
                            <p className="flex items-center gap-1 text-[11px] text-slate-500">
                              <Clock className="h-3 w-3" /> {formatDateTime(item.createdAt)}
                            </p>
                          </div>
                        </div>
                        {item.stopName && (
                          <Badge tone="indigo">
                            <MapPin className="mr-1 h-3 w-3" /> {item.stopName}
                          </Badge>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => setViewerIndex(idx)}
                        className="relative block w-full bg-slate-950 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                      >
                        {item.mediaType === "image" ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={item.thumbnailUrl || item.url}
                            alt={item.caption || `Memory by ${item.uploaderName}`}
                            loading="lazy"
                            className="max-h-80 w-full object-cover"
                          />
                        ) : item.thumbnailUrl ? (
                          <div className="relative">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={item.thumbnailUrl}
                              alt={item.caption || `Video by ${item.uploaderName}`}
                              loading="lazy"
                              className="max-h-80 w-full object-cover opacity-90"
                            />
                            <span className="absolute inset-0 flex items-center justify-center">
                              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-slate-900/75 text-white shadow-lg">
                                <Play className="h-6 w-6 fill-current" />
                              </span>
                            </span>
                          </div>
                        ) : (
                          <div className="flex h-52 w-full flex-col items-center justify-center gap-2 bg-slate-900 text-white">
                            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-white/15">
                              <Play className="h-5 w-5 fill-current" />
                            </span>
                            <span className="text-xs text-slate-300">Tap to play video ({formatBytes(item.fileSize)})</span>
                          </div>
                        )}
                      </button>

                      {item.caption && (
                        <p className="px-3.5 py-2.5 text-sm text-slate-700">{item.caption}</p>
                      )}
                    </Card>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {nextCursor && (
        <div className="flex justify-center pt-1">
          <Button variant="secondary" loading={loadingMore} onClick={() => loadMemories(selectedStopId, nextCursor, true)}>
            Load older memories
          </Button>
        </div>
      )}

      {uploadOpen && (
        <UploadMemoriesSheet
          tripId={tripId}
          stops={state.stops}
          defaultStopId={selectedStopId !== "all" ? selectedStopId : state.stops[0]?.id ?? ""}
          onClose={() => setUploadOpen(false)}
          onUploaded={() => {
            void loadMemories(selectedStopId, null, false);
          }}
        />
      )}

      {viewerItem && viewerIndex !== null && items && (
        <MemoryLightbox
          key={viewerItem.id}
          item={viewerItem}
          stops={state.stops}
          hasPrev={viewerIndex > 0}
          hasNext={viewerIndex < items.length - 1}
          onPrev={() => setViewerIndex((i) => (i !== null && i > 0 ? i - 1 : i))}
          onNext={() => setViewerIndex((i) => (i !== null && i < items.length - 1 ? i + 1 : i))}
          onClose={() => setViewerIndex(null)}
          onUpdated={(updated) => {
            setItems((prev) => prev ? prev.map((x) => (x.id === updated.id ? updated : x)) : prev);
            void loadMemories(selectedStopId, null, false);
          }}
          onDeleted={(deletedId) => {
            setViewerIndex(null);
            setItems((prev) => prev ? prev.filter((x) => x.id !== deletedId) : prev);
            void loadMemories(selectedStopId, null, false);
          }}
        />
      )}
    </div>
  );
}

function UploadMemoriesSheet({
  tripId,
  stops,
  defaultStopId,
  onClose,
  onUploaded,
}: {
  tripId: string;
  stops: TabProps["state"]["stops"];
  defaultStopId: string;
  onClose: () => void;
  onUploaded: () => void;
}) {
  const [queue, setQueue] = useState<QueuedFile[]>([]);
  const [globalStopId, setGlobalStopId] = useState(defaultStopId);
  const [uploading, setUploading] = useState(false);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const galleryRef = useRef<HTMLInputElement | null>(null);
  const cameraRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      setQueue((prev) => {
        for (const q of prev) URL.revokeObjectURL(q.previewUrl);
        return prev;
      });
    };
  }, []);

  const addFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setSheetError(null);
    const additions: QueuedFile[] = [];
    for (const file of Array.from(files)) {
      const { mediaType, mimeType, error } = classifyFile(file);
      additions.push({
        id: crypto.randomUUID(),
        file,
        mimeType,
        previewUrl: URL.createObjectURL(file),
        mediaType,
        caption: "",
        stopId: globalStopId,
        progress: 0,
        status: error ? "invalid" : "ready",
        error,
      });
    }
    setQueue((prev) => [...prev, ...additions]);
  };

  const removeQueued = (id: string) => {
    setQueue((prev) => {
      const target = prev.find((q) => q.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((q) => q.id !== id);
    });
  };

  const updateQueued = (id: string, patch: Partial<QueuedFile>) => {
    setQueue((prev) => prev.map((q) => (q.id === id ? { ...q, ...patch } : q)));
  };

  const uploadAll = async () => {
    const targets = queue.filter((q) => q.mediaType && (q.status === "ready" || q.status === "error"));
    if (targets.length === 0) return;
    setUploading(true);
    setSheetError(null);
    let anySuccess = false;

    for (const item of targets) {
      updateQueued(item.id, { status: "uploading", progress: 5, error: null });
      try {
        const thumbBlob = await generateThumbnail(item.file, item.mediaType!);
        const resolvedMime = item.mimeType || (item.mediaType === "video" ? "video/mp4" : "image/jpeg");
        const urls = await api<UploadUrlResponse>("/api/memories/upload-url", {
          method: "POST",
          body: JSON.stringify({
            tripId,
            mimeType: resolvedMime,
            fileSize: item.file.size,
            stopId: item.stopId || null,
            wantThumbnail: Boolean(thumbBlob),
          }),
        });

        await putSignedFile(
          urls.signedUrl,
          item.file,
          resolvedMime,
          (pct) => updateQueued(item.id, { progress: pct }),
        );

        if (thumbBlob && urls.thumbnailSignedUrl) {
          try {
            await putSignedFile(urls.thumbnailSignedUrl, thumbBlob, "image/jpeg");
          } catch {
            // Thumbnail upload failure is non-fatal
          }
        }

        await api<MemoryDTO>("/api/memories", {
          method: "POST",
          body: JSON.stringify({
            tripId,
            stopId: item.stopId || null,
            storagePath: urls.storagePath,
            thumbnailPath: urls.thumbnailPath,
            mimeType: resolvedMime,
            fileSize: item.file.size,
            caption: item.caption.trim() || null,
          }),
        });

        updateQueued(item.id, { status: "done", progress: 100 });
        anySuccess = true;
      } catch (e) {
        updateQueued(item.id, { status: "error", error: (e as Error).message || "Upload failed" });
      }
    }

    setUploading(false);
    if (anySuccess) onUploaded();
    setQueue((current) => {
      const hasFailures = current.some((q) => q.status === "error");
      if (!hasFailures && anySuccess) {
        setTimeout(() => onClose(), 200);
      } else if (hasFailures) {
        setSheetError("Some files failed to upload. You can retry them individually.");
      }
      return current;
    });
  };

  const readyCount = queue.filter((q) => q.mediaType && (q.status === "ready" || q.status === "error")).length;

  return (
    <Sheet open onClose={() => { if (!uploading) onClose(); }} title="Add trip memories">
      <div className="space-y-4">
        <Field label="Default route stop">
          <Select
            value={globalStopId}
            onChange={(e) => {
              const val = e.target.value;
              setGlobalStopId(val);
              setQueue((prev) => prev.map((q) => (q.status === "ready" ? { ...q, stopId: val } : q)));
            }}
          >
            <option value="">General trip memory (no specific stop)</option>
            {stops.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </Select>
        </Field>

        <input
          ref={galleryRef}
          type="file"
          multiple
          accept="image/*,video/*"
          className="hidden"
          onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }}
        />
        <input
          ref={cameraRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }}
        />

        <div className="grid grid-cols-2 gap-2">
          <Button type="button" variant="secondary" disabled={uploading} onClick={() => galleryRef.current?.click()}>
            <ImagePlus className="h-4 w-4" /> Choose files
          </Button>
          <Button type="button" variant="secondary" disabled={uploading} onClick={() => cameraRef.current?.click()}>
            <Camera className="h-4 w-4" /> Take photo
          </Button>
        </div>
        <p className="text-xs text-slate-500">Photos up to 15 MB, videos up to 50 MB. Stored privately for trip members only.</p>

        {queue.length > 0 && (
          <ul className="space-y-3">
            {queue.map((q) => (
              <li key={q.id} className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
                <div className="flex items-start gap-3">
                  <div className="h-16 w-16 shrink-0 overflow-hidden rounded-lg bg-slate-100">
                    {q.mediaType === "video" ? (
                      <video src={q.previewUrl} muted playsInline preload="metadata" className="h-full w-full object-cover" />
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={q.previewUrl} alt={q.file.name} className="h-full w-full object-cover" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="truncate text-sm font-medium text-slate-900">{q.file.name}</p>
                    <p className="text-xs text-slate-500">{formatBytes(q.file.size)} · {q.mediaType ?? "unsupported"}</p>
                    {q.status === "uploading" && (
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                        <div className="h-full bg-indigo-600 transition-all" style={{ width: `${q.progress}%` }} />
                      </div>
                    )}
                    {q.status === "done" && <p className="text-xs font-medium text-emerald-700">Uploaded</p>}
                    {q.error && <p className="text-xs text-rose-700">{q.error}</p>}
                  </div>
                  {q.status !== "uploading" && q.status !== "done" && (
                    <button type="button" aria-label="Remove file" onClick={() => removeQueued(q.id)} className="flex h-8 w-8 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700">
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>

                {q.mediaType && q.status !== "done" && q.status !== "invalid" && (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <Input
                      value={q.caption}
                      disabled={q.status === "uploading"}
                      onChange={(e) => updateQueued(q.id, { caption: e.target.value })}
                      placeholder="Add a caption (optional)"
                      maxLength={300}
                      className="h-9 text-xs"
                    />
                    <Select
                      value={q.stopId}
                      disabled={q.status === "uploading"}
                      onChange={(e) => updateQueued(q.id, { stopId: e.target.value })}
                      className="h-9 text-xs"
                    >
                      <option value="">No specific stop</option>
                      {stops.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </Select>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}

        {sheetError && <ErrorBox message={sheetError} />}

        <Button
          type="button"
          size="lg"
          className="w-full"
          loading={uploading}
          disabled={readyCount === 0 || uploading}
          onClick={uploadAll}
        >
          <Upload className="h-4 w-4" /> Upload {readyCount > 0 ? `${readyCount} ${readyCount === 1 ? "memory" : "memories"}` : ""}
        </Button>
      </div>
    </Sheet>
  );
}

function MemoryLightbox({
  item,
  stops,
  hasPrev,
  hasNext,
  onPrev,
  onNext,
  onClose,
  onUpdated,
  onDeleted,
}: {
  item: MemoryDTO;
  stops: TabProps["state"]["stops"];
  hasPrev: boolean;
  hasNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  onClose: () => void;
  onUpdated: (m: MemoryDTO) => void;
  onDeleted: (id: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [caption, setCaption] = useState(item.caption ?? "");
  const [stopId, setStopId] = useState(item.stopId ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowLeft" && hasPrev) onPrev();
      else if (e.key === "ArrowRight" && hasNext) onNext();
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [onClose, onPrev, onNext, hasPrev, hasNext]);

  const saveEdit = async () => {
    setBusy(true); setError(null);
    try {
      const updated = await api<MemoryDTO>("/api/memories", {
        method: "PATCH",
        body: JSON.stringify({
          tripId: item.tripId,
          memoryId: item.id,
          caption: caption.trim() || null,
          stopId: stopId || null,
        }),
      });
      setEditing(false);
      onUpdated(updated);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!window.confirm("Delete this memory permanently?")) return;
    setBusy(true); setError(null);
    try {
      await api("/api/memories?" + new URLSearchParams({ tripId: item.tripId, memoryId: item.id }).toString(), {
        method: "DELETE",
      });
      onDeleted(item.id);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/90 p-3 sm:p-6" role="dialog" aria-modal="true" aria-label="Memory viewer">
      <div className="relative flex max-h-[94dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <Avatar name={item.uploaderName} size={30} />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-slate-900">{item.uploaderName}</p>
              <p className="text-xs text-slate-500">{formatDateTime(item.createdAt)}</p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            {item.stopName && (
              <Badge tone="indigo"><MapPin className="mr-1 h-3 w-3" /> {item.stopName}</Badge>
            )}
            <button type="button" onClick={onClose} aria-label="Close viewer" className="flex h-9 w-9 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100">
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="relative flex flex-1 items-center justify-center overflow-hidden bg-slate-950">
          {item.mediaType === "image" ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={item.url}
              alt={item.caption || `Photo by ${item.uploaderName}`}
              className="max-h-[60dvh] w-full object-contain"
            />
          ) : (
            <video
              key={item.id}
              src={item.url}
              poster={item.thumbnailUrl ?? undefined}
              controls
              playsInline
              preload="metadata"
              className="max-h-[60dvh] w-full"
            />
          )}

          {hasPrev && (
            <button type="button" onClick={onPrev} aria-label="Previous memory" className="absolute left-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-slate-900/70 text-white hover:bg-slate-900">
              <ChevronLeft className="h-5 w-5" />
            </button>
          )}
          {hasNext && (
            <button type="button" onClick={onNext} aria-label="Next memory" className="absolute right-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-slate-900/70 text-white hover:bg-slate-900">
              <ChevronRight className="h-5 w-5" />
            </button>
          )}
        </div>

        <div className="space-y-3 p-4">
          {error && <ErrorBox message={error} />}
          {editing ? (
            <div className="space-y-2.5">
              <Field label="Caption"><Input value={caption} onChange={(e) => setCaption(e.target.value)} maxLength={300} placeholder="Write a caption…" /></Field>
              <Field label="Route stop">
                <Select value={stopId} onChange={(e) => setStopId(e.target.value)}>
                  <option value="">General trip memory</option>
                  {stops.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </Select>
              </Field>
              <div className="flex gap-2">
                <Button size="sm" loading={busy} onClick={saveEdit}>Save</Button>
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => setEditing(false)}>Cancel</Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-slate-700">{item.caption || <span className="text-slate-400">No caption</span>}</p>
              {item.canDelete && (
                <div className="flex items-center gap-1.5">
                  <Button size="sm" variant="secondary" onClick={() => setEditing(true)} disabled={busy}>
                    <Pencil className="h-3.5 w-3.5" /> Edit
                  </Button>
                  <Button size="sm" variant="danger" onClick={handleDelete} loading={busy}>
                    <Trash2 className="h-3.5 w-3.5" /> Delete
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
