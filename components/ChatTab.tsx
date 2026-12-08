"use client";
import { ArrowDown, ArrowUpRight, MessageSquare, RefreshCw, Send } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/client";
import { formatDateTime } from "@/lib/format";
import type { ChatMessageDTO, TripTabId } from "@/lib/types";
import type { TabProps } from "./tabs";
import { Avatar, Button, Card, Empty, ErrorBox, Spinner } from "./ui";

interface ChatListResponse {
  messages: ChatMessageDTO[];
  hasMore: boolean;
}

const TAB_LABELS: Record<TripTabId, string> = {
  route: "Route",
  expenses: "Expenses",
  balances: "Balances",
  people: "People",
  memories: "Memories",
  chat: "Chat",
  summary: "Summary",
};

function mergeMessages(prev: ChatMessageDTO[], incoming: ChatMessageDTO[]): ChatMessageDTO[] {
  if (incoming.length === 0) return prev;
  const byId = new Map<number, ChatMessageDTO>();
  for (const m of prev) byId.set(m.id, m);
  for (const m of incoming) byId.set(m.id, m);
  return [...byId.values()].sort((a, b) => a.id - b.id);
}

export function ChatTab({
  state,
  onNavigateTab,
}: TabProps & { onNavigateTab?: (tab: TripTabId) => void }) {
  const tripId = state.trip.id;
  const [messages, setMessages] = useState<ChatMessageDTO[] | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [connState, setConnState] = useState<"connecting" | "live" | "reconnecting">("connecting");
  const [showJump, setShowJump] = useState(false);

  const listRef = useRef<HTMLDivElement | null>(null);
  const lastIdRef = useRef<number>(0);
  const nearBottomRef = useRef(true);

  const scrollToBottom = useCallback((smooth = false) => {
    const el = listRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "auto" });
    setShowJump(false);
  }, []);

  const fetchInitial = useCallback(async () => {
    try {
      const res = await api<ChatListResponse>(`/api/chat?tripId=${tripId}&limit=40`);
      setMessages((prev) => mergeMessages(prev ?? [], res.messages));
      setHasMore(res.hasMore);
      if (res.messages.length) {
        lastIdRef.current = Math.max(lastIdRef.current, res.messages[res.messages.length - 1]!.id);
      }
      setError(null);
      requestAnimationFrame(() => scrollToBottom(false));
    } catch (e) {
      setError((e as Error).message);
      setMessages((prev) => prev ?? []);
    }
  }, [tripId, scrollToBottom]);

  const fetchNewer = useCallback(async () => {
    try {
      const params = new URLSearchParams({ tripId, limit: "100" });
      if (lastIdRef.current > 0) params.set("afterId", String(lastIdRef.current));
      const res = await api<ChatListResponse>(`/api/chat?${params.toString()}`);
      if (res.messages.length > 0) {
        setMessages((prev) => mergeMessages(prev ?? [], res.messages));
        lastIdRef.current = Math.max(lastIdRef.current, res.messages[res.messages.length - 1]!.id);
        if (nearBottomRef.current) {
          requestAnimationFrame(() => scrollToBottom(true));
        } else {
          setShowJump(true);
        }
      }
      setError(null);
    } catch {
      // keep existing messages; status pill handles degraded state
    }
  }, [tripId, scrollToBottom]);

  useEffect(() => {
    const t = setTimeout(() => { void fetchInitial(); }, 0);
    return () => clearTimeout(t);
  }, [fetchInitial]);

  // Real-time SSE backed by Supabase Realtime + automatic reconnect + fallback poll
  useEffect(() => {
    let closed = false;
    let es: EventSource | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pollTimer: ReturnType<typeof setInterval> | null = null;

    const connect = () => {
      if (closed) return;
      setConnState((c) => (c === "live" ? "live" : "connecting"));
      const after = lastIdRef.current;
      es = new EventSource(`/api/chat/stream?tripId=${encodeURIComponent(tripId)}&afterId=${after}`);

      es.addEventListener("ready", () => {
        if (!closed) setConnState("live");
      });

      es.addEventListener("message", (ev) => {
        if (closed) return;
        try {
          const msg = JSON.parse((ev as MessageEvent).data) as ChatMessageDTO;
          setMessages((prev) => mergeMessages(prev ?? [], [msg]));
          lastIdRef.current = Math.max(lastIdRef.current, msg.id);
          setConnState("live");
          if (nearBottomRef.current) {
            requestAnimationFrame(() => scrollToBottom(true));
          } else {
            setShowJump(true);
          }
        } catch {
          // ignore malformed event
        }
      });

      es.addEventListener("status", () => {
        if (!closed) setConnState("reconnecting");
      });

      es.onerror = () => {
        if (closed) return;
        setConnState("reconnecting");
        es?.close();
        es = null;
        if (reconnectTimer) clearTimeout(reconnectTimer);
        reconnectTimer = setTimeout(() => {
          void fetchNewer();
          connect();
        }, 2500);
      };
    };

    connect();
    // Resilient fallback poll every 4s in case SSE is buffered or reconnecting
    pollTimer = setInterval(() => {
      if (document.visibilityState === "visible") {
        void fetchNewer();
      }
    }, 4000);

    const onVisible = () => {
      if (document.visibilityState === "visible") void fetchNewer();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", fetchNewer);

    return () => {
      closed = true;
      es?.close();
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (pollTimer) clearInterval(pollTimer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", fetchNewer);
    };
  }, [tripId, fetchNewer, scrollToBottom]);

  const loadOlder = async () => {
    if (!messages || messages.length === 0 || loadingOlder) return;
    setLoadingOlder(true);
    const oldestId = messages[0]!.id;
    const el = listRef.current;
    const prevHeight = el?.scrollHeight ?? 0;
    try {
      const res = await api<ChatListResponse>(`/api/chat?tripId=${tripId}&beforeId=${oldestId}&limit=40`);
      setMessages((prev) => mergeMessages(res.messages, prev ?? []));
      setHasMore(res.hasMore);
      requestAnimationFrame(() => {
        if (el) el.scrollTop = el.scrollHeight - prevHeight;
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoadingOlder(false);
    }
  };

  const send = async () => {
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    setSendError(null);
    try {
      const created = await api<ChatMessageDTO>("/api/chat", {
        method: "POST",
        body: JSON.stringify({ tripId, message: text }),
      });
      setDraft("");
      setMessages((prev) => mergeMessages(prev ?? [], [created]));
      lastIdRef.current = Math.max(lastIdRef.current, created.id);
      nearBottomRef.current = true;
      requestAnimationFrame(() => scrollToBottom(true));
    } catch (e) {
      setSendError((e as Error).message || "Could not send message.");
    } finally {
      setSending(false);
    }
  };

  const onScroll = () => {
    const el = listRef.current;
    if (!el) return;
    const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
    nearBottomRef.current = dist < 80;
    if (nearBottomRef.current) setShowJump(false);
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Trip Chat</h2>
          <p className="text-xs text-slate-500">Group conversation &amp; trip updates.</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600">
            <span className={`h-2 w-2 rounded-full ${connState === "live" ? "bg-emerald-500" : connState === "connecting" ? "bg-indigo-400" : "bg-amber-500"}`} />
            {connState === "live" ? "Live" : connState === "connecting" ? "Connecting" : "Reconnecting"}
          </span>
          <button
            type="button"
            onClick={() => fetchNewer()}
            aria-label="Refresh chat"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      </div>

      {error && <ErrorBox message={error} onRetry={fetchInitial} />}

      <Card className="relative flex h-[56dvh] min-h-[340px] flex-col overflow-hidden !p-0">
        <div ref={listRef} onScroll={onScroll} className="flex-1 space-y-3 overflow-y-auto p-3.5">
          {hasMore && (
            <div className="flex justify-center">
              <Button size="sm" variant="secondary" loading={loadingOlder} onClick={loadOlder}>
                Load earlier messages
              </Button>
            </div>
          )}

          {messages === null ? (
            <Spinner label="Loading conversation…" />
          ) : messages.length === 0 ? (
            <div className="py-6">
              <Empty
                icon={<MessageSquare className="h-8 w-8" />}
                title="No messages yet"
                hint="Coordinate stops, meeting times, or travel updates right here with everyone on the trip."
              />
            </div>
          ) : (
            messages.map((m) => {
              if (m.kind === "system") {
                return (
                  <div key={m.id} className="flex flex-col items-center gap-1 py-1 text-center">
                    <div className="inline-flex max-w-full flex-wrap items-center justify-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs text-slate-600">
                      <span>{m.message}</span>
                      {m.meta?.tab && onNavigateTab && (
                        <button
                          type="button"
                          onClick={() => onNavigateTab(m.meta!.tab!)}
                          className="inline-flex items-center gap-0.5 font-semibold text-indigo-700 hover:underline"
                        >
                          {TAB_LABELS[m.meta.tab]} <ArrowUpRight className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                    <span className="text-[10px] text-slate-400">{formatDateTime(m.createdAt)}</span>
                  </div>
                );
              }

              return (
                <div key={m.id} className={`flex items-end gap-2 ${m.isMe ? "flex-row-reverse" : ""}`}>
                  {!m.isMe && <Avatar name={m.senderName} size={28} />}
                  <div className={`max-w-[82%] space-y-0.5 ${m.isMe ? "items-end text-right" : "items-start"}`}>
                    <p className="px-1 text-[11px] font-medium text-slate-500">
                      {m.isMe ? "You" : m.senderName} · <span className="font-normal text-slate-400">{formatDateTime(m.createdAt)}</span>
                    </p>
                    <div
                      className={`whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2 text-left text-sm leading-relaxed ${
                        m.isMe
                          ? "rounded-br-sm bg-indigo-600 text-white"
                          : "rounded-bl-sm border border-slate-200 bg-slate-50 text-slate-900"
                      }`}
                    >
                      {m.message}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {showJump && (
          <button
            type="button"
            onClick={() => scrollToBottom(true)}
            className="absolute bottom-20 right-4 inline-flex items-center gap-1 rounded-full bg-slate-900/85 px-3 py-1.5 text-xs font-medium text-white shadow-lg"
          >
            <ArrowDown className="h-3.5 w-3.5" /> New messages
          </button>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
          className="border-t border-slate-200 bg-white p-2.5"
        >
          {sendError && <p className="mb-1.5 text-xs text-rose-700">{sendError}</p>}
          <div className="flex items-end gap-2">
            <textarea
              rows={1}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void send();
                }
              }}
              placeholder="Message the group…"
              aria-label="Message input"
              maxLength={1500}
              className="max-h-28 min-h-11 flex-1 resize-none rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-200"
            />
            <Button type="submit" size="md" loading={sending} disabled={!draft.trim() || sending} aria-label="Send message" className="h-11 px-4">
              <Send className="h-4 w-4" />
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
