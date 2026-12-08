"use client";
import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect } from "react";
import { CircleMarker, MapContainer, Polyline, TileLayer, Tooltip, useMap } from "react-leaflet";
import type { StopDTO } from "@/lib/types";
import { MODE_COLOR } from "./modes";

function Fit({ pointsKey }: { pointsKey: string }) {
  const map = useMap();
  useEffect(() => {
    if (!pointsKey) return;
    const coords = pointsKey.split("|").map((pair) => {
      const [lat, lng] = pair.split(",").map(Number);
      return [lat ?? 0, lng ?? 0] as [number, number];
    });
    const first = coords[0];
    if (!first) return;
    if (coords.length === 1) map.setView(first, 8);
    else map.fitBounds(L.latLngBounds(coords), { padding: [30, 30] });
  }, [map, pointsKey]);
  return null;
}

export default function RouteMap({ stops }: { stops: StopDTO[] }) {
  const located = stops.filter((s): s is StopDTO & { lat: number; lng: number } => s.lat !== null && s.lng !== null);
  const firstPoint: [number, number] = located[0] ? [located[0].lat, located[0].lng] : [22.5, 79];
  const pointsKey = located.map((s) => `${s.lat.toFixed(4)},${s.lng.toFixed(4)}`).join("|");

  return (
    <MapContainer center={firstPoint} zoom={5} scrollWheelZoom={false} className="h-80 w-full rounded-2xl">
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      {stops.map((s, i) => {
        const next = stops[i + 1];
        if (!next || s.lat === null || s.lng === null || next.lat === null || next.lng === null) return null;
        return (
          <Polyline
            key={`l-${s.id}`}
            positions={[[s.lat, s.lng], [next.lat, next.lng]]}
            pathOptions={{
              color: MODE_COLOR[s.modeToNext],
              weight: 4,
              dashArray: s.modeToNext === "walk" ? "2 8" : s.modeToNext === "flight" ? "10 8" : undefined,
            }}
          />
        );
      })}
      {located.map((s) => (
        <CircleMarker
          key={s.id}
          center={[s.lat, s.lng]}
          radius={s.kind === "stop" ? 7 : 10}
          pathOptions={{
            color: "#fff",
            weight: 2,
            fillColor: s.kind === "origin" ? "#10b981" : s.kind === "destination" ? "#f43f5e" : "#4f46e5",
            fillOpacity: 1,
          }}
        >
          <Tooltip direction="top" offset={[0, -8]} permanent={located.length <= 3}>
            {s.name}
          </Tooltip>
        </CircleMarker>
      ))}
      <Fit pointsKey={pointsKey} />
    </MapContainer>
  );
}
