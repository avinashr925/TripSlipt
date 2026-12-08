"use client";
import {
  Camera, Clock, Film, ImagePlus, LayoutGrid,
  List, MapPin, Play, RefreshCw, Upload,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "@/lib/client";
import { dayKey, formatDateTime, formatDayLabel } from "@/lib/format";
import { formatBytes } from "@/lib/media";
import type { MemoryDTO } from "@/lib/types";
import { MemoryLightbox } from "./memories/MemoryLightbox";
import { UploadMemoriesSheet } from "./memories/UploadMemoriesSheet";
import type { TabProps } from "./tabs";
import { Avatar, Badge, Button, Card, Empty, ErrorBox, Spinner } from "./ui";

interface MemoriesResponse {
  items: MemoryDTO[];
  nextCursor: string | null;
  totalCount: number;
  stopCounts: Record<string, number>;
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
  const requestSeqRef = useRef(0);

  const loadMemories = useCallback(async (stopFilter: string, cursor: string | null = null, append = false) => {
    const reqId = ++requestSeqRef.current;
    try {
      if (append) setLoadingMore(true);
      const params = new URLSearchParams({ tripId, limit: "12" });
      if (stopFilter !== "all") params.set("stopId", stopFilter);
      if (cursor) params.set("cursor", cursor);
      const res = await api<MemoriesResponse>(`/api/memories?${params.toString()}`);
      if (reqId !== requestSeqRef.current) return;
      setItems((prev) => (append && prev ? [...prev, ...res.items] : res.items));
      setNextCursor(res.nextCursor);
      setTotalCount(res.totalCount);
      setStopCounts(res.stopCounts);
      setError(null);
    } catch (e) {
      if (reqId !== requestSeqRef.current) return;
      setError((e as Error).message);
      if (!append) setItems((prev) => prev ?? []);
    } finally {
      if (reqId === requestSeqRef.current) setLoadingMore(false);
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

  const { groupedTimeline, indexById } = useMemo(() => {
    if (!items) return { groupedTimeline: [] as [string, MemoryDTO[]][], indexById: new Map<string, number>() };
    const groups = new Map<string, MemoryDTO[]>();
    const idxMap = new Map<string, number>();
    items.forEach((item, idx) => {
      idxMap.set(item.id, idx);
      const k = dayKey(item.createdAt);
      const existing = groups.get(k);
      if (existing) existing.push(item);
      else groups.set(k, [item]);
    });
    return { groupedTimeline: [...groups.entries()], indexById: idxMap };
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
          <div className="inline-flex rounded-xl bg-slate-200 p-1 text-xs" role="group" aria-label="Memories view">
            <button
              type="button"
              aria-pressed={view === "timeline"}
              onClick={() => setView("timeline")}
              className={`flex min-h-8 items-center gap-1 rounded-lg px-2.5 font-medium ${view === "timeline" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"}`}
            >
              <List className="h-3.5 w-3.5" aria-hidden="true" /> Timeline
            </button>
            <button
              type="button"
              aria-pressed={view === "gallery"}
              onClick={() => setView("gallery")}
              className={`flex min-h-8 items-center gap-1 rounded-lg px-2.5 font-medium ${view === "gallery" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"}`}
            >
              <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" /> Gallery
            </button>
          </div>
          <button
            type="button"
            onClick={() => void loadMemories(selectedStopId, null, false)}
            aria-label="Refresh memories"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
          <Button size="sm" onClick={() => setUploadOpen(true)} aria-label="Add photos / videos" className="whitespace-nowrap">
            <ImagePlus className="h-4 w-4 shrink-0" aria-hidden="true" />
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
              <MapPin className="h-3 w-3" aria-hidden="true" />
              {stop.name}
              <span className={`rounded-full px-1.5 py-0.5 text-[10px] ${active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600"}`}>
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {error && <ErrorBox message={error} onRetry={() => void loadMemories(selectedStopId, null, false)} />}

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
              <Upload className="h-4 w-4" aria-hidden="true" /> Upload first memory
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
                  <Film className="h-7 w-7 opacity-80" aria-hidden="true" />
                  <span className="text-[11px] opacity-75">Video</span>
                </div>
              )}

              {item.mediaType === "video" && (
                <span className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-slate-900/75 text-white" aria-hidden="true">
                  <Play className="h-3.5 w-3.5 fill-current" />
                </span>
              )}

              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/80 via-slate-950/35 to-transparent p-2 text-white">
                {item.stopName && (
                  <p className="flex items-center gap-1 truncate text-[11px] font-medium">
                    <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" /> {item.stopName}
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
                  const idx = indexById.get(item.id) ?? 0;
                  return (
                    <Card key={item.id} className="overflow-hidden !p-0">
                      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <Avatar name={item.uploaderName} size={30} />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-slate-900">{item.uploaderName}</p>
                            <p className="flex items-center gap-1 text-[11px] text-slate-500">
                              <Clock className="h-3 w-3" aria-hidden="true" /> {formatDateTime(item.createdAt)}
                            </p>
                          </div>
                        </div>
                        {item.stopName && (
                          <Badge tone="indigo">
                            <MapPin className="mr-1 h-3 w-3" aria-hidden="true" /> {item.stopName}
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
                            <span className="absolute inset-0 flex items-center justify-center" aria-hidden="true">
                              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-slate-900/75 text-white shadow-lg">
                                <Play className="h-6 w-6 fill-current" />
                              </span>
                            </span>
                          </div>
                        ) : (
                          <div className="flex h-52 w-full flex-col items-center justify-center gap-2 bg-slate-900 text-white">
                            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-white/15" aria-hidden="true">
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
          <Button variant="secondary" loading={loadingMore} onClick={() => void loadMemories(selectedStopId, nextCursor, true)}>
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
            setItems((prev) => (prev ? prev.map((x) => (x.id === updated.id ? updated : x)) : prev));
            void loadMemories(selectedStopId, null, false);
          }}
          onDeleted={(deletedId) => {
            setViewerIndex(null);
            setItems((prev) => (prev ? prev.filter((x) => x.id !== deletedId) : prev));
            void loadMemories(selectedStopId, null, false);
          }}
        />
      )}
    </div>
  );
}
