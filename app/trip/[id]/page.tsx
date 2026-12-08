"use client";
import { ArrowLeft, Camera, Lock, MessageSquare, PieChart, Receipt, Route as RouteIcon, Scale, Users, WifiOff } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { BalancesTab } from "@/components/BalancesTab";
import { ChatTab } from "@/components/ChatTab";
import { ExpensesTab } from "@/components/ExpensesTab";
import { MembersTab } from "@/components/MembersTab";
import { MemoriesTab } from "@/components/MemoriesTab";
import { RouteTab } from "@/components/RouteTab";
import { SummaryTab } from "@/components/SummaryTab";
import { useTrip } from "@/components/useTrip";
import { Badge, buttonClass, ErrorBox, Spinner } from "@/components/ui";
import type { TripTabId } from "@/lib/types";

const TABS: readonly { id: TripTabId; label: string; icon: typeof RouteIcon }[] = [
  { id: "route", label: "Route", icon: RouteIcon },
  { id: "expenses", label: "Expenses", icon: Receipt },
  { id: "balances", label: "Balances", icon: Scale },
  { id: "people", label: "People", icon: Users },
  { id: "memories", label: "Memories", icon: Camera },
  { id: "chat", label: "Chat", icon: MessageSquare },
  { id: "summary", label: "Summary", icon: PieChart },
] as const;

/** Isolated 1s ticker so live sync label updates without re-rendering the entire trip view and charts. */
function SyncStatusLine({ offline, lastSync }: { offline: boolean; lastSync: number | null }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    queueMicrotask(() => setNow(Date.now()));
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const ago = lastSync && now ? Math.max(0, Math.round((now - lastSync) / 1000)) : null;

  return (
    <p className="mt-1 flex items-center gap-1 pl-9 text-[11px] text-slate-500">
      {offline ? (
        <>
          <WifiOff className="h-3 w-3 text-amber-600" aria-hidden="true" />
          <span className="text-amber-700">Offline, showing last known data</span>
        </>
      ) : (
        ago !== null && <>Synced {ago < 2 ? "just now" : `${ago}s ago`}</>
      )}
    </p>
  );
}

export default function TripPage() {
  const { id } = useParams<{ id: string }>();
  const { state, error, offline, lastSync, refresh, act, nowMs } = useTrip(id);
  const [tab, setTab] = useState<TripTabId>("route");

  useEffect(() => {
    queueMicrotask(() => {
      const h = window.location.hash.slice(1) as TripTabId;
      if (TABS.some((t) => t.id === h)) setTab(h);
    });
  }, []);

  const choose = (t: TripTabId) => {
    setTab(t);
    history.replaceState(null, "", `#${t}`);
    window.scrollTo({ top: 0 });
  };

  if (error) {
    return (
      <main className="mx-auto max-w-md space-y-4 px-4 py-16 text-center">
        <ErrorBox
          message={
            error.code === "not_a_member"
              ? "You're not a member of this trip. Ask the admin for the invite link or code."
              : error.message
          }
          onRetry={error.code === "not_a_member" || error.code === "trip_not_found" ? undefined : refresh}
        />
        <Link href="/" className={buttonClass({ variant: "secondary" })}>Back to home</Link>
      </main>
    );
  }
  if (!state) {
    return (
      <main className="mx-auto max-w-md px-4 py-10">
        {offline ? <ErrorBox message="Can't reach the server. Retrying…" onRetry={refresh} /> : <Spinner label="Loading trip…" />}
      </main>
    );
  }

  const props = { state, act, nowMs };
  return (
    <div className="mx-auto min-h-dvh max-w-3xl">
      <header className="no-print sticky top-0 z-20 border-b border-slate-200 bg-white/95 px-4 pb-2 pt-3 backdrop-blur">
        <div className="flex items-center gap-2">
          <Link
            href="/"
            aria-label="All trips"
            className="flex h-10 w-10 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-base font-bold leading-tight">{state.trip.name}</h1>
            <p className="truncate text-xs text-slate-500">{state.trip.origin} → {state.trip.destination}</p>
          </div>
          {state.trip.status === "closed" ? (
            <Badge tone="slate"><Lock className="mr-1 h-3 w-3" aria-hidden="true" />Closed</Badge>
          ) : (
            <Badge tone="green">Live</Badge>
          )}
        </div>
        <SyncStatusLine offline={offline} lastSync={lastSync} />
      </header>

      <main className="px-4 pb-32 pt-4">
        {tab === "route" && <RouteTab {...props} />}
        {tab === "expenses" && <ExpensesTab {...props} />}
        {tab === "balances" && <BalancesTab {...props} />}
        {tab === "people" && <MembersTab {...props} />}
        {tab === "memories" && <MemoriesTab {...props} />}
        {tab === "chat" && <ChatTab {...props} onNavigateTab={choose} />}
        {tab === "summary" && <SummaryTab {...props} />}
      </main>

      <nav
        className="no-print fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur"
        aria-label="Trip sections"
      >
        <div className="no-scrollbar mx-auto flex max-w-3xl overflow-x-auto sm:grid sm:grid-cols-7">
          {TABS.map(({ id: tid, label, icon: Icon }) => (
            <button
              key={tid}
              type="button"
              onClick={() => choose(tid)}
              aria-current={tab === tid ? "page" : undefined}
              className={`flex min-h-[52px] min-w-[54px] flex-1 shrink-0 flex-col items-center justify-center gap-0.5 px-1 py-2 text-[10px] font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500 sm:min-w-0 sm:px-2 sm:text-[11px] ${
                tab === tid ? "text-indigo-600" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Icon className="h-5 w-5" aria-hidden="true" />{label}
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
}
