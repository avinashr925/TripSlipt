"use client";
import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { CircleMarker, MapContainer, Polyline, TileLayer, Tooltip, useMap } from "react-leaflet";
import { useEffect } from "react";
import type { StopDTO } from "@/lib/types";
import { MODE_COLOR } from "./modes";

function Fit({ points }: { points: [number, number][] }) {
  const map = useMap();
  const key = points.map(([lat, lng]) => `${lat.toFixed(4)},${lng.toFixed(4)}`).join("|");
  useEffect(() => {
    if (points.length === 0) return;
    if (points.length === 1) map.setView(points[0]!, 8);
    else map.fitBounds(L.latLngBounds(points), { padding: [30, 30] });
    // Only re-fit when stop coordinates actually change, not on every 3s poll.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, key]);
  return null;
}

export default function RouteMap({ stops }: { stops: StopDTO[] }) {
  const located = stops.filter((s) => s.lat !== null && s.lng !== null);
  const points = located.map((s) => [s.lat!, s.lng!] as [number, number]);
  return (
    <MapContainer center={points[0] ?? [22.5, 79]} zoom={5} scrollWheelZoom={false} className="h-80 w-full rounded-2xl">
      <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
      {stops.map((s, i) => {
        const next = stops[i + 1];
        if (!next || s.lat === null || s.lng === null || next.lat === null || next.lng === null) return null;
        return <Polyline key={`l-${s.id}`} positions={[[s.lat, s.lng], [next.lat, next.lng]]} pathOptions={{ color: MODE_COLOR[s.modeToNext], weight: 4, dashArray: s.modeToNext === "walk" ? "2 8" : s.modeToNext === "flight" ? "10 8" : undefined }} />;
      })}
      {located.map((s) => (
        <CircleMarker key={s.id} center={[s.lat!, s.lng!]} radius={s.kind === "stop" ? 7 : 10}
          pathOptions={{ color: "#fff", weight: 2, fillColor: s.kind === "origin" ? "#10b981" : s.kind === "destination" ? "#f43f5e" : "#4f46e5", fillOpacity: 1 }}>
          <Tooltip direction="top" offset={[0, -8]} permanent={located.length <= 3}>{s.name}</Tooltip>
        </CircleMarker>
      ))}
      <Fit points={points} />
    </MapContainer>
  );
}
