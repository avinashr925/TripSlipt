"use client";
import {
  ArrowDown, ArrowUp, ChevronDown, ChevronUp, Clock, Compass, List,
  Map as MapIcon, MapPin, Pencil, Plus, RefreshCw, Sparkles, Trash2, UtensilsCrossed,
} from "lucide-react";
import dynamic from "next/dynamic";
import { useState } from "react";
import { MODES } from "@/lib/constants";
import { formatDateTime, formatStay } from "@/lib/format";
import type { Mode, StateDTO, StopDTO } from "@/lib/types";
import { ModeIcon } from "./modes";
import { TripAiAdvisor } from "./route/TripAiAdvisor";
import { StopSheet, type StopTarget } from "./StopSheet";
import { isOpen, useRunner, type TabProps } from "./tabs";
import { Badge, Button, Card, Empty, ErrorBox, Spinner } from "./ui";

const RouteMap = dynamic(() => import("./RouteMap"), { ssr: false, loading: () => <Spinner label="Loading map…" /> });

export function RouteTab({ state, act }: TabProps) {
  const [view, setView] = useState<"list" | "map">("list");
  const [target, setTarget] = useState<StopTarget | null>(null);
  const { error, run, setError } = useRunner();
  const open = isOpen(state);
  const stops = state.stops;
  const lastBeforeDest = stops.length >= 2 ? stops[stops.length - 2] ?? null : null;
  const located = stops.filter((s) => s.lat !== null).length;

  const setMode = (stop: StopDTO, mode: Mode) => {
    if (stop.modeToNext === mode) return;
    void run(() =>
      act("updateStop", { stopId: stop.id, modeToNext: mode }, (s) => ({
        ...s,
        stops: s.stops.map((x) => (x.id === stop.id ? { ...x, modeToNext: mode } : x)),
      })),
    );
  };

  const move = (i: number, dir: -1 | 1) => {
    const stop = stops[i];
    const targetAfter = dir === -1 ? stops[i - 2] : stops[i + 1];
    if (!stop || !targetAfter) return;
    const reorder = (s: StateDTO): StateDTO => {
      const arr = [...s.stops];
      const [m] = arr.splice(i, 1);
      if (m) arr.splice(i + dir, 0, m);
      return { ...s, stops: arr };
    };
    void run(() => act("moveStop", { stopId: stop.id, afterStopId: targetAfter.id }, reorder));
  };

  const remove = (stop: StopDTO) => {
    if (!window.confirm(`Remove ${stop.name} from the route?`)) return;
    void run(() =>
      act("deleteStop", { stopId: stop.id }, (s) => ({
        ...s,
        stops: s.stops.filter((x) => x.id !== stop.id),
      })),
    );
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="inline-flex rounded-xl bg-slate-200 p-1 text-sm" role="group" aria-label="Route view">
          {([["list", List, "List"], ["map", MapIcon, "Map"]] as const).map(([id, Icon, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={view === id}
              onClick={() => setView(id)}
              className={`flex items-center gap-1 rounded-lg px-3 py-1 font-medium ${view === id ? "bg-white shadow-sm" : "text-slate-600"}`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />{label}
            </button>
          ))}
        </div>
        {open && (
          <Button
            size="sm"
            onClick={() => setTarget({ mode: "add", afterStopId: lastBeforeDest?.kind === "origin" ? null : lastBeforeDest?.id ?? null })}
          >
            <Plus className="h-4 w-4" aria-hidden="true" /> Add stop
          </Button>
        )}
      </div>
      {error && <ErrorBox message={error} onRetry={() => setError(null)} />}
      {!open && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">Trip is closed. The route is read-only.</p>}

      {view === "map" ? (
        located === 0 ? (
          <Empty icon={<MapPin className="h-8 w-8" />} title="No locations yet" hint="Edit a stop and use the search button to place it on the map." />
        ) : (
          <RouteMap stops={stops} />
        )
      ) : (
        <ol className="space-y-0">
          {stops.map((stop, i) => {
            const nextStop = stops[i + 1];
            return (
              <li key={stop.id}>
                <StopCard
                  stop={stop}
                  index={i}
                  total={stops.length}
                  open={open}
                  onEdit={() => setTarget({ mode: "edit", stopId: stop.id })}
                  onUp={() => move(i, -1)}
                  onDown={() => move(i, 1)}
                  onDelete={() => remove(stop)}
                  act={act}
                />
                {nextStop && (
                  <div className="ml-4 flex flex-wrap items-center gap-2 border-l-2 border-dashed border-slate-300 py-2 pl-4 sm:ml-5 sm:pl-5">
                    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={`Travel mode from ${stop.name}`}>
                      {MODES.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          title={m.label}
                          aria-label={m.label}
                          aria-pressed={stop.modeToNext === m.id}
                          disabled={!open}
                          onClick={() => setMode(stop, m.id)}
                          className={`flex h-10 w-10 items-center justify-center rounded-full border transition disabled:cursor-not-allowed ${
                            stop.modeToNext === m.id
                              ? "border-indigo-600 bg-indigo-600 text-white"
                              : "border-slate-300 bg-white text-slate-500 hover:border-indigo-300"
                          } ${!open && stop.modeToNext !== m.id ? "hidden" : ""}`}
                        >
                          <ModeIcon mode={m.id} />
                        </button>
                      ))}
                      <span className="ml-1 text-xs font-medium text-slate-600">
                        {MODES.find((m) => m.id === stop.modeToNext)?.label}
                      </span>
                    </div>
                    {open && (
                      <button
                        type="button"
                        onClick={() => setTarget({ mode: "add", afterStopId: stop.id })}
                        aria-label={`Add a stop between ${stop.name} and ${nextStop.name}`}
                        className="ml-auto flex h-10 items-center gap-1 rounded-full border border-dashed border-indigo-300 px-3.5 text-xs font-medium text-indigo-700 hover:bg-indigo-50"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" /> stop here
                      </button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
      <TripAiAdvisor state={state} act={act} />
      <StopSheet open={target !== null} onClose={() => setTarget(null)} target={target} state={state} act={act} />
    </div>
  );
}

function StopCard({
  stop,
  index,
  total,
  open,
  onEdit,
  onUp,
  onDown,
  onDelete,
  act,
}: {
  stop: StopDTO;
  index: number;
  total: number;
  open: boolean;
  onEdit: () => void;
  onUp: () => void;
  onDown: () => void;
  onDelete: () => void;
  act: TabProps["act"];
}) {
  const [showIdeas, setShowIdeas] = useState(false);
  const { busy, error, run } = useRunner();
  const intermediate = stop.kind === "stop";
  const label = stop.kind === "origin" ? "Start" : stop.kind === "destination" ? "End" : `Stop ${index}`;
  const tone = stop.kind === "origin" ? "green" : stop.kind === "destination" ? "red" : "indigo";
  const ideas = stop.suggestions;

  return (
    <Card className="relative">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <div className={`mt-1.5 h-3 w-3 shrink-0 rounded-full ${stop.kind === "origin" ? "bg-emerald-500" : stop.kind === "destination" ? "bg-rose-500" : "bg-indigo-500"}`} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-semibold text-slate-900">{stop.name}</h3>
              <Badge tone={tone}>{label}</Badge>
              {stop.lat !== null && <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-label="Has map location" />}
            </div>
            {(stop.arrivalAt || stop.departureAt || stop.stayMinutes) && (
              <p className="mt-1 text-xs text-slate-600">
                {stop.arrivalAt && <>Arrive {formatDateTime(stop.arrivalAt)}</>}
                {stop.arrivalAt && stop.departureAt && " · "}
                {stop.departureAt && <>Leave {formatDateTime(stop.departureAt)}</>}
                {stop.stayMinutes ? <> · Stay {formatStay(stop.stayMinutes)}</> : null}
              </p>
            )}
            {stop.notes && <p className="mt-1 whitespace-pre-line text-sm text-slate-600">{stop.notes}</p>}
          </div>
        </div>
        {open && (
          <div className="ml-auto flex shrink-0 gap-0.5">
            <button type="button" onClick={onEdit} aria-label={`Edit ${stop.name}`} className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100">
              <Pencil className="h-4 w-4" />
            </button>
            {intermediate && (
              <>
                <button type="button" onClick={onUp} disabled={index < 2} aria-label="Move up" className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-30">
                  <ArrowUp className="h-4 w-4" />
                </button>
                <button type="button" onClick={onDown} disabled={index > total - 3} aria-label="Move down" className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-30">
                  <ArrowDown className="h-4 w-4" />
                </button>
                <button type="button" onClick={onDelete} aria-label={`Delete ${stop.name}`} className="flex h-10 w-10 items-center justify-center rounded-lg text-rose-500 hover:bg-rose-50">
                  <Trash2 className="h-4 w-4" />
                </button>
              </>
            )}
          </div>
        )}
      </div>
      <div className="mt-2 border-t border-slate-100 pt-1">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            aria-expanded={showIdeas}
            onClick={() => setShowIdeas((v) => !v)}
            className="flex min-h-10 items-center gap-1.5 text-xs font-medium text-indigo-700"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" /> Trip guide for {stop.name}
            {showIdeas ? <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" /> : <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />}
          </button>
          {showIdeas && ideas && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void run(() => act("suggest", { stopId: stop.id, refresh: true }))}
              aria-label={`Refresh AI guide for ${stop.name}`}
              className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-indigo-700 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`} aria-hidden="true" /> Refresh
            </button>
          )}
        </div>
        {showIdeas && (
          <div className="mt-2 space-y-2.5 rounded-xl bg-slate-50 p-3 text-sm">
            {ideas ? (
              <>
                {ideas.visitDuration && (
                  <p className="flex items-center gap-1.5 text-xs font-medium text-indigo-700">
                    <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> Suggested duration: {ideas.visitDuration}
                  </p>
                )}
                {ideas.places.length > 0 && (
                  <div>
                    <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                      <Compass className="h-3.5 w-3.5" aria-hidden="true" /> Places to visit
                    </p>
                    <p className="mt-0.5 text-slate-800">{ideas.places.join(" · ")}</p>
                  </div>
                )}
                {ideas.food.length > 0 && (
                  <div>
                    <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                      <UtensilsCrossed className="h-3.5 w-3.5" aria-hidden="true" /> Local food
                    </p>
                    <p className="mt-0.5 text-slate-800">{ideas.food.join(" · ")}</p>
                  </div>
                )}
                {ideas.activities.length > 0 && (
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Activities</p>
                    <p className="mt-0.5 text-slate-800">{ideas.activities.join(" · ")}</p>
                  </div>
                )}
                {ideas.dailyItinerary.length > 0 && (
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Day plan</p>
                    <ul className="mt-1 space-y-1 text-xs text-slate-700">
                      {ideas.dailyItinerary.map((item, idx) => (
                        <li key={idx} className="rounded-lg border border-slate-200/70 bg-white px-2.5 py-1.5">{item}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {ideas.alternatives.length > 0 && (
                  <p className="text-xs text-slate-600"><span className="font-semibold text-slate-700">Alternatives:</span> {ideas.alternatives.join(" · ")}</p>
                )}
                {ideas.travelTip && (
                  <p className="rounded-lg border border-indigo-100 bg-indigo-50/70 px-2.5 py-2 text-xs text-slate-700">{ideas.travelTip}</p>
                )}
                <p className="text-[11px] text-slate-500">AI travel suggestions only. Double-check timings locally; never used for money math.</p>
              </>
            ) : busy ? (
              <Spinner label={`Generating Gemini guide for ${stop.name}…`} />
            ) : (
              <div className="flex flex-col items-start gap-2">
                <p className="text-xs text-slate-600">Get attractions, local food, activities, a day plan, and transit tips for {stop.name}.</p>
                <Button size="sm" variant="secondary" loading={busy} onClick={() => void run(() => act("suggest", { stopId: stop.id }))}>
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" /> Get AI travel guide
                </Button>
              </div>
            )}
            {error && <ErrorBox message={error} onRetry={() => void run(() => act("suggest", { stopId: stop.id, refresh: Boolean(ideas) }))} />}
          </div>
        )}
      </div>
    </Card>
  );
}
