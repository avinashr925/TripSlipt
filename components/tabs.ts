"use client";
import { useCallback, useState } from "react";
import type { StateDTO } from "@/lib/types";

export type ActFn = <T = unknown>(type: string, payload?: Record<string, unknown>, optimistic?: (s: StateDTO) => StateDTO) => Promise<T>;
export interface TabProps { state: StateDTO; act: ActFn; nowMs: () => number }

/** Wraps an async action with busy + error state so every button gets loading and error handling for free. */
export function useRunner() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = useCallback(async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
    setBusy(true); setError(null);
    try { return await fn(); } catch (e) { setError((e as Error).message || "Something went wrong"); return undefined; } finally { setBusy(false); }
  }, []);
  return { busy, error, setError, run };
}

export const memberName = (state: StateDTO, id: string | null | undefined) =>
  state.members.find((m) => m.id === id)?.displayName ?? "Someone";
export const isAdmin = (s: StateDTO) => s.me.role === "admin";
export const isOpen = (s: StateDTO) => s.trip.status === "open";
