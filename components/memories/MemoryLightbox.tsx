"use client";
import { ChevronLeft, ChevronRight, MapPin, Pencil, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/client";
import { formatDateTime } from "@/lib/format";
import type { MemoryDTO, StopDTO } from "@/lib/types";
import { Avatar, Badge, Button, ErrorBox, Field, Input, Select, useDialogAccessibility } from "../ui";

export function MemoryLightbox({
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
  stops: StopDTO[];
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
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useDialogAccessibility(true, dialogRef, onClose);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target;
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) {
        return;
      }
      if (e.key === "ArrowLeft" && hasPrev) onPrev();
      else if (e.key === "ArrowRight" && hasNext) onNext();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onPrev, onNext, hasPrev, hasNext]);

  const saveEdit = async () => {
    setBusy(true);
    setError(null);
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
    setBusy(true);
    setError(null);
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
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="relative flex max-h-[94dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl focus:outline-none"
      >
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
              <Badge tone="indigo"><MapPin className="mr-1 h-3 w-3" aria-hidden="true" /> {item.stopName}</Badge>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close viewer"
              className="flex h-9 w-9 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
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
            <button
              type="button"
              onClick={onPrev}
              aria-label="Previous memory"
              className="absolute left-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-slate-900/70 text-white hover:bg-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
          )}
          {hasNext && (
            <button
              type="button"
              onClick={onNext}
              aria-label="Next memory"
              className="absolute right-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-slate-900/70 text-white hover:bg-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          )}
        </div>

        <div className="space-y-3 p-4">
          {error && <ErrorBox message={error} />}
          {editing ? (
            <div className="space-y-2.5">
              <Field label="Caption">
                <Input value={caption} onChange={(e) => setCaption(e.target.value)} maxLength={300} placeholder="Write a caption…" />
              </Field>
              <Field label="Route stop">
                <Select value={stopId} onChange={(e) => setStopId(e.target.value)}>
                  <option value="">General trip memory</option>
                  {stops.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </Select>
              </Field>
              <div className="flex gap-2">
                <Button size="sm" loading={busy} onClick={() => void saveEdit()}>Save</Button>
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => setEditing(false)}>Cancel</Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-slate-700">{item.caption || <span className="text-slate-500">No caption</span>}</p>
              {item.canDelete && (
                <div className="flex items-center gap-1.5">
                  <Button size="sm" variant="secondary" onClick={() => setEditing(true)} disabled={busy}>
                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Edit
                  </Button>
                  <Button size="sm" variant="danger" onClick={() => void handleDelete()} loading={busy}>
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Delete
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
