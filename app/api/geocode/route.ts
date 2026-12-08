import { NextRequest, NextResponse } from "next/server";

interface NominatimRow {
  display_name?: unknown;
  lat?: unknown;
  lon?: unknown;
}

/** Proxy to OpenStreetMap Nominatim. Any failure degrades to an empty list; the UI then lets the user type the stop manually. */
export async function GET(req: NextRequest) {
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 100);
  if (q.length < 2) return NextResponse.json({ results: [] }, { headers: { "Cache-Control": "no-store" } });
  try {
    const res = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&q=${encodeURIComponent(q)}`, {
      headers: { "User-Agent": "TripSplit-App/1.0", "Accept-Language": "en" },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) throw new Error(`nominatim ${res.status}`);
    const rows = (await res.json()) as NominatimRow[];
    const results = Array.isArray(rows)
      ? rows
          .map((r) => ({
            label: typeof r.display_name === "string" ? r.display_name : "",
            lat: Number(r.lat),
            lng: Number(r.lon),
          }))
          .filter((r) => r.label.length > 0 && Number.isFinite(r.lat) && Number.isFinite(r.lng))
      : [];
    return NextResponse.json({ results }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ results: [], degraded: true }, { headers: { "Cache-Control": "no-store" } });
  }
}
