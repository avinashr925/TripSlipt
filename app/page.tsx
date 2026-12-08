"use client";
import { ArrowRight, Calendar, MapPinned, Plus, Sparkles, Users, Wallet } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Badge, Button, Card, ErrorBox, Field, Input, Select, Sheet, Spinner } from "@/components/ui";
import { act, api } from "@/lib/client";
import { CURRENCIES } from "@/lib/constants";
import { addDays, dayKey, formatDate } from "@/lib/format";

interface MyTrip {
  id: string;
  name: string;
  origin: string;
  destination: string;
  startDate: string;
  endDate: string;
  status: string;
  role: string;
}

const FEATURES = [
  { icon: MapPinned, label: "Multi-stop route" },
  { icon: Users, label: "Late joiners handled" },
  { icon: Wallet, label: "Minimal settlement" },
] as const;

const savedName = () => {
  try {
    return localStorage.getItem("ts_name") ?? "";
  } catch {
    return "";
  }
};
const saveName = (n: string) => {
  try {
    localStorage.setItem("ts_name", n);
  } catch {
    /* private mode */
  }
};

export default function Home() {
  const router = useRouter();
  const [trips, setTrips] = useState<MyTrip[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState<"demo" | "create" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState(() => {
    const today = dayKey(Date.now());
    return { name: "", origin: "", destination: "", startDate: today, endDate: addDays(today, 3), currency: "INR", displayName: "" };
  });

  const loadTrips = useCallback(async (isActive?: () => boolean) => {
    try {
      const list = await api<MyTrip[]>("/api/trips");
      if (isActive && !isActive()) return;
      setTrips(list);
      setLoadError(null);
    } catch (e) {
      if (isActive && !isActive()) return;
      setTrips([]);
      setLoadError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      void loadTrips(() => active);
      const name = savedName();
      if (active && name) setForm((f) => ({ ...f, displayName: name }));
    });
    return () => {
      active = false;
    };
  }, [loadTrips]);

  const go = async (kind: "demo" | "create", fn: () => Promise<{ tripId: string }>) => {
    setBusy(kind);
    setError(null);
    try {
      const { tripId } = await fn();
      router.push(`/trip/${tripId}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(null);
    }
  };
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <main className="mx-auto max-w-xl px-4 pb-16">
      <section className="py-10 text-center">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-600 text-white shadow-lg">
          <MapPinned className="h-7 w-7" aria-hidden="true" />
        </div>
        <h1 className="text-4xl font-extrabold tracking-tight text-slate-900">
          Trip<span className="text-orange-500">Split</span>
        </h1>
        <p className="mx-auto mt-2 max-w-sm text-slate-600">
          Plan multi-stop routes together, track shared costs, and settle up with the fewest payments.
        </p>
        <div className="mt-6 grid grid-cols-3 gap-2 text-xs text-slate-600">
          {FEATURES.map(({ icon: Icon, label }) => (
            <div key={label} className="flex flex-col items-center gap-1 rounded-xl bg-white p-3 shadow-sm">
              <Icon className="h-5 w-5 text-indigo-600" aria-hidden="true" />
              {label}
            </div>
          ))}
        </div>
      </section>

      {error && <div className="mb-4"><ErrorBox message={error} /></div>}

      <div className="space-y-3">
        <Button
          size="lg"
          className="w-full bg-orange-500 hover:bg-orange-600"
          loading={busy === "demo"}
          onClick={() => go("demo", () => act<{ tripId: string }>("createDemo", { displayName: savedName() || "Aman" }))}
        >
          <Sparkles className="h-5 w-5" aria-hidden="true" /> Try the Rajasthan demo trip
        </Button>
        <p className="text-center text-xs text-slate-500">
          Pre-filled with a late joiner, an inserted stop and real expenses. No sign-up.
        </p>

        <Button size="lg" variant="secondary" className="w-full" onClick={() => { setError(null); setCreating(true); }}>
          <Plus className="h-5 w-5" aria-hidden="true" /> Create a trip
        </Button>

        <Card>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (code.trim()) router.push(`/join/${code.trim().toUpperCase()}`);
            }}
          >
            <Input
              placeholder="Join code (e.g. K7M3QX)"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              maxLength={12}
              className="font-mono uppercase tracking-widest placeholder:font-sans placeholder:normal-case placeholder:tracking-normal"
              aria-label="Join code"
            />
            <Button type="submit" disabled={!code.trim()}>
              Join <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </form>
        </Card>
      </div>

      <section className="mt-8">
        <h2 className="mb-2 text-sm font-semibold text-slate-700">Your trips</h2>
        {trips === null ? (
          <Spinner />
        ) : loadError ? (
          <ErrorBox message={loadError} onRetry={() => void loadTrips()} />
        ) : trips.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">
            No trips yet. Create one or try the demo.
          </p>
        ) : (
          <ul className="space-y-2">
            {trips.map((t) => (
              <li key={t.id}>
                <Link
                  href={`/trip/${t.id}`}
                  className="block rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-indigo-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900">{t.name}</span>
                    <span className="flex gap-1">
                      {t.role === "admin" && <Badge tone="indigo">Admin</Badge>}
                      <Badge tone={t.status === "open" ? "green" : "slate"}>{t.status}</Badge>
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-slate-600">{t.origin} → {t.destination}</p>
                  <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">
                    <Calendar className="h-3 w-3" aria-hidden="true" />
                    {formatDate(t.startDate)} – {formatDate(t.endDate)}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Sheet open={creating} onClose={() => { setCreating(false); setError(null); }} title="Create a trip">
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            saveName(form.displayName);
            void go("create", () => act<{ tripId: string }>("createTrip", form));
          }}
        >
          {error && <ErrorBox message={error} />}
          <Field label="Trip name"><Input required value={form.name} onChange={set("name")} placeholder="Rajasthan Trip" maxLength={80} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="From"><Input required value={form.origin} onChange={set("origin")} placeholder="Delhi" maxLength={80} /></Field>
            <Field label="To"><Input required value={form.destination} onChange={set("destination")} placeholder="Udaipur" maxLength={80} /></Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Start date"><Input required type="date" value={form.startDate} onChange={set("startDate")} /></Field>
            <Field label="End date"><Input required type="date" min={form.startDate} value={form.endDate} onChange={set("endDate")} /></Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Currency">
              <Select value={form.currency} onChange={set("currency")}>
                {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
              </Select>
            </Field>
            <Field label="Your name"><Input required value={form.displayName} onChange={set("displayName")} placeholder="Aman" maxLength={40} /></Field>
          </div>
          <Button type="submit" size="lg" className="w-full" loading={busy === "create"}>Create trip</Button>
        </form>
      </Sheet>
    </main>
  );
}
