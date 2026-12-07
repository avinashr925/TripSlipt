"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { act as rawAct, api, ApiError } from "@/lib/client";
import type { StateDTO } from "@/lib/types";

const POLL_MS = 3000;

/**
 * Loads the trip and keeps it in sync by polling every few seconds (and on tab focus).
 * `act` runs a server action, optionally applies an optimistic patch first, and always
 * re-syncs afterwards so the UI converges to the server's truth (rolls back on error).
 */
export function useTrip(tripId: string) {
  const [state, setState] = useState<StateDTO | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [offline, setOffline] = useState(false);
  const [lastSync, setLastSync] = useState<number | null>(null);
  const skew = useRef(0);
  const inflight = useRef(false);
  const pending = useRef(0);

  const refresh = useCallback(async () => {
    if (inflight.current) return;
    inflight.current = true;
    try {
      const data = await api<StateDTO>(`/api/state?tripId=${tripId}`);
      skew.current = data.serverTime - Date.now();
      if (pending.current === 0) setState(data);
      setError(null); setOffline(false); setLastSync(Date.now());
    } catch (e) {
      const err = e as ApiError;
      if (err.status === 0 || err.status >= 500) setOffline(true);
      else setError(err);
    } finally {
      inflight.current = false;
    }
  }, [tripId]);

  useEffect(() => {
    const init = setTimeout(() => { void refresh(); }, 0);
    const t = setInterval(() => { if (document.visibilityState === "visible") void refresh(); }, POLL_MS);
    const onVis = () => { if (document.visibilityState === "visible") void refresh(); };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("online", refresh);
    return () => { clearTimeout(init); clearInterval(t); document.removeEventListener("visibilitychange", onVis); window.removeEventListener("online", refresh); };
  }, [refresh]);

  const act = useCallback(async <T,>(type: string, payload: Record<string, unknown> = {}, optimistic?: (s: StateDTO) => StateDTO): Promise<T> => {
    pending.current++;
    if (optimistic) setState((s) => (s ? optimistic(s) : s));
    try {
      return await rawAct<T>(type, { tripId, ...payload });
    } finally {
      pending.current--;
      inflight.current = false;
      await refresh();
    }
  }, [tripId, refresh]);

  /** Server-synced "now" so default expense times never land before a just-recorded join time. */
  const nowMs = useCallback(() => Date.now() + skew.current, []);

  return { state, error, offline, lastSync, refresh, act, nowMs };
}
