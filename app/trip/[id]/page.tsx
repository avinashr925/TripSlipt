"use client";
import { ArrowLeft, Lock, PieChart, Receipt, Route as RouteIcon, Scale, Users, WifiOff } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { BalancesTab } from "@/components/BalancesTab";
import { ExpensesTab } from "@/components/ExpensesTab";
import { MembersTab } from "@/components/MembersTab";
import { RouteTab } from "@/components/RouteTab";
import { SummaryTab } from "@/components/SummaryTab";
import { useTrip } from "@/components/useTrip";
import { Badge, buttonClass, ErrorBox, Spinner } from "@/components/ui";

const TABS = [
  { id: "route", label: "Route", icon: RouteIcon },
  { id: "expenses", label: "Expenses", icon: Receipt },
  { id: "balances", label: "Balances", icon: Scale },
  { id: "people", label: "People", icon: Users },
  { id: "summary", label: "Summary", icon: PieChart },
] as const;
type TabId = (typeof TABS)[number]["id"];

export default function TripPage() {
  const { id } = useParams<{ id: string }>();
  const { state, error, offline, lastSync, refresh, act, nowMs } = useTrip(id);
  const [tab, setTab] = useState<TabId>("route");
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    queueMicrotask(() => {
      const h = window.location.hash.slice(1) as TabId;
      if (TABS.some((t) => t.id === h)) setTab(h);
      setNow(Date.now());
    });
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const choose = (t: TabId) => { setTab(t); history.replaceState(null, "", `#${t}`); window.scrollTo({ top: 0 }); };

  if (error) {
    return (
      <main className="mx-auto max-w-md space-y-4 px-4 py-16 text-center">
        <ErrorBox
          message={error.code === "not_a_member" ? "You're not a member of this trip. Ask the admin for the invite link or code." : error.message}
          onRetry={error.code === "not_a_member" || error.code === "trip_not_found" ? undefined : refresh}
        />
        <Link href="/" className={buttonClass({ variant: "secondary" })}>Back to home</Link>
      </main>
    );
  }
  if (!state) return <main className="mx-auto max-w-md px-4 py-10">{offline ? <ErrorBox message="Can't reach the server. Retrying…" onRetry={refresh} /> : <Spinner label="Loading trip…" />}</main>;

  const props = { state, act, nowMs };
  const ago = lastSync && now ? Math.max(0, Math.round((now - lastSync) / 1000)) : null;
  return (
    <div className="mx-auto min-h-dvh max-w-2xl">
      <header className="no-print sticky top-0 z-20 border-b border-slate-200 bg-white/95 px-4 pb-2 pt-3 backdrop-blur">
        <div className="flex items-center gap-2">
          <Link href="/" aria-label="All trips" className="flex h-10 w-10 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100"><ArrowLeft className="h-5 w-5" /></Link>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-base font-bold leading-tight">{state.trip.name}</h1>
            <p className="truncate text-xs text-slate-500">{state.trip.origin} → {state.trip.destination}</p>
          </div>
          {state.trip.status === "closed" ? <Badge tone="slate"><Lock className="mr-1 h-3 w-3" />Closed</Badge> : <Badge tone="green">Live</Badge>}
        </div>
        <p className="mt-1 flex items-center gap-1 pl-9 text-[11px] text-slate-400">
          {offline ? <><WifiOff className="h-3 w-3 text-amber-600" /><span className="text-amber-700">Offline, showing last known data</span></> : ago !== null && <>Synced {ago < 2 ? "just now" : `${ago}s ago`}</>}
        </p>
      </header>

      <main className="px-4 pb-32 pt-4">
        {tab === "route" && <RouteTab {...props} />}
        {tab === "expenses" && <ExpensesTab {...props} />}
        {tab === "balances" && <BalancesTab {...props} />}
        {tab === "people" && <MembersTab {...props} />}
        {tab === "summary" && <SummaryTab {...props} />}
      </main>

      <nav className="no-print fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)]" aria-label="Trip sections">
        <div className="mx-auto grid max-w-2xl grid-cols-5">
          {TABS.map(({ id: tid, label, icon: Icon }) => (
            <button key={tid} onClick={() => choose(tid)} aria-current={tab === tid ? "page" : undefined}
              className={`flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-medium ${tab === tid ? "text-indigo-600" : "text-slate-500"}`}>
              <Icon className="h-5 w-5" />{label}
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
}
