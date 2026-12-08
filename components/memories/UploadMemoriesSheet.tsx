"use client";
import { Camera, ImagePlus, Upload, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/client";
import { classifyFile, formatBytes, generateThumbnail, putSignedFile } from "@/lib/media";
import type { MediaType, MemoryDTO, StopDTO } from "@/lib/types";
import { Button, ErrorBox, Field, Input, Select, Sheet } from "../ui";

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

export function UploadMemoriesSheet({
  tripId,
  stops,
  defaultStopId,
  onClose,
  onUploaded,
}: {
  tripId: string;
  stops: StopDTO[];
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
  const previewUrlsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const urls = previewUrlsRef.current;
    return () => {
      for (const u of urls) URL.revokeObjectURL(u);
      urls.clear();
    };
  }, []);

  const addFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setSheetError(null);
    const additions: QueuedFile[] = [];
    for (const file of Array.from(files)) {
      const { mediaType, mimeType, error } = classifyFile(file);
      const previewUrl = URL.createObjectURL(file);
      previewUrlsRef.current.add(previewUrl);
      additions.push({
        id: crypto.randomUUID(),
        file,
        mimeType,
        previewUrl,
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
    const target = queue.find((q) => q.id === id);
    if (target) {
      URL.revokeObjectURL(target.previewUrl);
      previewUrlsRef.current.delete(target.previewUrl);
    }
    setQueue((prev) => prev.filter((q) => q.id !== id));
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
    let hasFailures = false;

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

        let committedThumbnailPath: string | null = null;
        if (thumbBlob && urls.thumbnailSignedUrl && urls.thumbnailPath) {
          try {
            await putSignedFile(urls.thumbnailSignedUrl, thumbBlob, "image/jpeg");
            committedThumbnailPath = urls.thumbnailPath;
          } catch {
            // Thumbnail upload failure is non-fatal; avoid persisting a dangling path.
          }
        }

        await api<MemoryDTO>("/api/memories", {
          method: "POST",
          body: JSON.stringify({
            tripId,
            stopId: item.stopId || null,
            storagePath: urls.storagePath,
            thumbnailPath: committedThumbnailPath,
            mimeType: resolvedMime,
            fileSize: item.file.size,
            caption: item.caption.trim() || null,
          }),
        });

        updateQueued(item.id, { status: "done", progress: 100 });
        anySuccess = true;
      } catch (e) {
        hasFailures = true;
        updateQueued(item.id, { status: "error", error: (e as Error).message || "Upload failed" });
      }
    }

    setUploading(false);
    if (anySuccess) onUploaded();
    if (!hasFailures && anySuccess) {
      setTimeout(() => onClose(), 200);
    } else if (hasFailures) {
      setSheetError("Some files failed to upload. You can retry them individually.");
    }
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
            <ImagePlus className="h-4 w-4" aria-hidden="true" /> Choose files
          </Button>
          <Button type="button" variant="secondary" disabled={uploading} onClick={() => cameraRef.current?.click()}>
            <Camera className="h-4 w-4" aria-hidden="true" /> Take photo
          </Button>
        </div>
        <p className="text-xs text-slate-500">Photos up to 15 MB, videos up to 50 MB. Stored privately for trip members only.</p>

        {queue.length > 0 && (
          <ul className="space-y-3">
            {queue.map((q) => (
              <li key={q.id} className="space-y-2 rounded-xl border border-slate-200 bg-white p-3">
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
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={q.progress} aria-valuemin={0} aria-valuemax={100}>
                        <div className="h-full bg-indigo-600 transition-all" style={{ width: `${q.progress}%` }} />
                      </div>
                    )}
                    {q.status === "done" && <p className="text-xs font-medium text-emerald-700">Uploaded</p>}
                    {q.error && <p className="text-xs text-rose-700">{q.error}</p>}
                  </div>
                  {q.status !== "uploading" && q.status !== "done" && (
                    <button
                      type="button"
                      aria-label={`Remove ${q.file.name}`}
                      onClick={() => removeQueued(q.id)}
                      className="flex h-8 w-8 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 hover:text-slate-700"
                    >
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
                      aria-label={`Caption for ${q.file.name}`}
                      maxLength={300}
                      className="h-9 text-xs"
                    />
                    <Select
                      value={q.stopId}
                      disabled={q.status === "uploading"}
                      onChange={(e) => updateQueued(q.id, { stopId: e.target.value })}
                      aria-label={`Route stop for ${q.file.name}`}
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
          onClick={() => void uploadAll()}
        >
          <Upload className="h-4 w-4" aria-hidden="true" /> Upload {readyCount > 0 ? `${readyCount} ${readyCount === 1 ? "memory" : "memories"}` : ""}
        </Button>
      </div>
    </Sheet>
  );
}
