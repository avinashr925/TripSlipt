"use client";
import { Loader2, MapPin, Search } from "lucide-react";
import { useId, useState } from "react";
import { formatStay, fromLocalInput, toLocalInput } from "@/lib/format";
import type { StateDTO, StopDTO } from "@/lib/types";
import { useRunner, type ActFn } from "./tabs";
import { Button, ErrorBox, Field, Input, Sheet, Textarea } from "./ui";

export type StopTarget = { mode: "add"; afterStopId: string | null } | { mode: "edit"; stopId: string };

export function StopSheet({
  open,
  onClose,
  target,
  state,
  act,
}: {
  open: boolean;
  onClose: () => void;
  target: StopTarget | null;
  state: StateDTO;
  act: ActFn;
}) {
  if (!open || !target) return null;
  return <StopForm onClose={onClose} target={target} state={state} act={act} />;
}

function StopForm({
  onClose,
  target,
  state,
  act,
}: {
  onClose: () => void;
  target: StopTarget;
  state: StateDTO;
  act: ActFn;
}) {
  const [gen, setGen] = useState(0); // bump to reload the latest server copy after a conflict
  const latest = target.mode === "edit" ? state.stops.find((s) => s.id === target.stopId) ?? null : null;
  return (
    <Fields
      key={gen}
      onClose={onClose}
      target={target}
      initial={latest}
      act={act}
      onReload={() => setGen((g) => g + 1)}
      deleted={target.mode === "edit" && !latest}
    />
  );
}

function Fields({
  onClose,
  target,
  initial,
  act,
  onReload,
  deleted,
}: {
  onClose: () => void;
  target: StopTarget;
  initial: StopDTO | null;
  act: ActFn;
  onReload: () => void;
  deleted: boolean;
}) {
  const placeInputId = useId();
  const [name, setName] = useState(initial?.name ?? "");
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(
    initial && initial.lat !== null && initial.lng !== null ? { lat: initial.lat, lng: initial.lng } : null,
  );
  const [arrival, setArrival] = useState(toLocalInput(initial?.arrivalAt));
  const [departure, setDeparture] = useState(toLocalInput(initial?.departureAt));
  const [stayHours, setStayHours] = useState(initial?.stayMinutes ? String(Math.round((initial.stayMinutes / 60) * 100) / 100) : "");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const version = useState(initial?.version ?? null)[0];
  const { busy, error, run } = useRunner();
  const [conflict, setConflict] = useState(false);
  const [results, setResults] = useState<{ label: string; lat: number; lng: number }[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [geoNote, setGeoNote] = useState<string | null>(null);

  const find = async () => {
    setSearching(true);
    setGeoNote(null);
    setResults(null);
    try {
      const res = await fetch(`/api/geocode?q=${encodeURIComponent(name)}`);
      if (!res.ok) throw new Error(`geocode ${res.status}`);
      const r = (await res.json()) as { results?: { label: string; lat: number; lng: number }[]; degraded?: boolean };
      setResults(r.results ?? []);
      if (r.degraded) setGeoNote("Map search is unavailable right now. You can still save the stop without a location.");
      else if (!r.results?.length) setGeoNote("No match found. Try a more specific name.");
    } catch {
      setGeoNote("Map search is unavailable right now. You can still save the stop without a location.");
    } finally {
      setSearching(false);
    }
  };

  const arrIso = fromLocalInput(arrival);
  const depIso = fromLocalInput(departure);
  const autoStay =
    arrIso && depIso && Date.parse(depIso) > Date.parse(arrIso)
      ? Math.round((Date.parse(depIso) - Date.parse(arrIso)) / 60000)
      : null;

  const save = () =>
    run(async () => {
      const stayMinutes = stayHours.trim() ? Math.round(Number(stayHours) * 60) : autoStay;
      if (stayHours.trim() && (!Number.isFinite(Number(stayHours)) || Number(stayHours) < 0)) {
        throw new Error("Stay duration must be a positive number of hours.");
      }
      const payload = {
        name,
        lat: coords?.lat ?? null,
        lng: coords?.lng ?? null,
        arrivalAt: arrIso,
        departureAt: depIso,
        stayMinutes,
        notes,
      };
      try {
        if (target.mode === "add") await act("addStop", { ...payload, afterStopId: target.afterStopId });
        else await act("updateStop", { ...payload, stopId: target.stopId, version });
        onClose();
      } catch (e) {
        if ((e as { code?: string }).code === "version_conflict") setConflict(true);
        throw e;
      }
    });

  return (
    <Sheet open onClose={onClose} title={target.mode === "add" ? "Add a stop" : `Edit ${initial?.name ?? "stop"}`}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        {deleted && <ErrorBox message="This stop was deleted by someone else." />}
        <div className="space-y-1">
          <label htmlFor={placeInputId} className="block text-xs font-medium text-slate-600">Place</label>
          <div className="flex gap-2">
            <Input id={placeInputId} required autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Ajmer" maxLength={80} />
            <Button type="button" variant="secondary" onClick={() => void find()} disabled={name.trim().length < 2 || searching} aria-label="Find on map">
              {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
            </Button>
          </div>
        </div>
        {coords && (
          <p className="flex items-center gap-1 text-xs text-emerald-700">
            <MapPin className="h-3 w-3" aria-hidden="true" /> Location set ({coords.lat.toFixed(3)}, {coords.lng.toFixed(3)})
            <button type="button" className="ml-2 underline" onClick={() => setCoords(null)}>clear</button>
          </p>
        )}
        {geoNote && <p className="text-xs text-amber-700">{geoNote}</p>}
        {results && results.length > 0 && (
          <ul className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white text-sm">
            {results.map((r, i) => (
              <li key={i}>
                <button
                  type="button"
                  className="w-full px-3 py-2 text-left hover:bg-indigo-50"
                  onClick={() => { setCoords({ lat: r.lat, lng: r.lng }); setResults(null); }}
                >
                  {r.label}
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Arrival"><Input type="datetime-local" value={arrival} onChange={(e) => setArrival(e.target.value)} /></Field>
          <Field label="Departure"><Input type="datetime-local" min={arrival} value={departure} onChange={(e) => setDeparture(e.target.value)} /></Field>
        </div>
        <Field label="Stay (hours)" hint={autoStay ? `Leave blank to use arrival → departure (${formatStay(autoStay)})` : undefined}>
          <Input inputMode="decimal" value={stayHours} onChange={(e) => setStayHours(e.target.value)} placeholder="e.g. 24" />
        </Field>
        <Field label="Notes"><Textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} placeholder="Hotel, bookings, things to see…" /></Field>
        {error && <ErrorBox message={error} />}
        {conflict && (
          <Button type="button" variant="secondary" className="w-full" onClick={onReload}>
            Load the latest version (discards my changes)
          </Button>
        )}
        <Button type="submit" size="lg" className="w-full" loading={busy} disabled={deleted}>
          {target.mode === "add" ? "Add stop" : "Save changes"}
        </Button>
      </form>
    </Sheet>
  );
}
