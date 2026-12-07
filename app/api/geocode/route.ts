import { NextRequest, NextResponse } from "next/server";


/** Proxy to OpenStreetMap Nominatim. Any failure degrades to an empty list; the UI then lets the user type the stop manually. */
export async function GET(req: NextRequest) {
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 100);
  if (q.length < 2) return NextResponse.json({ results: [] });
  try {
    const res = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&q=${encodeURIComponent(q)}`, {
      headers: { "User-Agent": "TripSplit-Hackathon/1.0 (student project)", "Accept-Language": "en" },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) throw new Error(`nominatim ${res.status}`);
    const rows = (await res.json()) as { display_name: string; lat: string; lon: string }[];
    return NextResponse.json({
      results: rows.map((r) => ({ label: r.display_name, lat: Number(r.lat), lng: Number(r.lon) })).filter((r) => Number.isFinite(r.lat) && Number.isFinite(r.lng)),
    });
  } catch {
    return NextResponse.json({ results: [], degraded: true });
  }
}
