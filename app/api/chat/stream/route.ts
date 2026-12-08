import { NextRequest } from "next/server";
import { requireMember } from "@/lib/server/access";
import { listMessages, mapMessageRow } from "@/lib/server/chat";
import { db } from "@/lib/server/db";
import type { ChatMessageRow } from "@/lib/server/db-types";
import { getSession, replyError } from "@/lib/server/session";

export const dynamic = "force-dynamic";

function parseAfterId(raw: string | null): number {
  if (!raw || !/^\d+$/.test(raw)) return 0;
  const n = Number(raw);
  return Number.isSafeInteger(n) ? n : 0;
}

export async function GET(req: NextRequest) {
  const session = getSession(req);
  const sp = req.nextUrl.searchParams;
  const tripId = sp.get("tripId");
  const initialAfterId = parseAfterId(sp.get("afterId") ?? req.headers.get("last-event-id"));

  try {
    const { trip, me } = await requireMember(tripId, session.uid);

    const encoder = new TextEncoder();
    let closed = false;
    let channel: ReturnType<ReturnType<typeof db>["channel"]> | null = null;
    let pingTimer: ReturnType<typeof setInterval> | null = null;
    let maxTimer: ReturnType<typeof setTimeout> | null = null;
    let onAbort: (() => void) | null = null;

    const cleanup = () => {
      if (closed) return;
      closed = true;
      if (pingTimer) clearInterval(pingTimer);
      if (maxTimer) clearTimeout(maxTimer);
      if (onAbort) {
        req.signal.removeEventListener("abort", onAbort);
        onAbort = null;
      }
      if (channel) {
        void db().removeChannel(channel);
        channel = null;
      }
    };

    const stream = new ReadableStream({
      async start(controller) {
        const send = (event: string, data: unknown, id?: number) => {
          if (closed) return;
          try {
            let chunk = "";
            if (id !== undefined) chunk += `id: ${id}\n`;
            chunk += `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
            controller.enqueue(encoder.encode(chunk));
          } catch {
            cleanup();
          }
        };

        onAbort = () => {
          cleanup();
          try {
            controller.close();
          } catch {
            // already closed
          }
        };
        req.signal.addEventListener("abort", onAbort, { once: true });

        channel = db()
          .channel(`trip_chat_${trip.id}_${crypto.randomUUID()}`)
          .on(
            "postgres_changes",
            { event: "INSERT", schema: "public", table: "trip_messages", filter: `trip_id=eq.${trip.id}` },
            (payload) => {
              const row = payload.new as ChatMessageRow;
              const dto = mapMessageRow(row, me.id);
              send("message", dto, dto.id);
            },
          )
          .subscribe((status) => {
            if (status === "SUBSCRIBED") {
              send("ready", { status: "subscribed" });
            } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
              send("status", { status: "degraded" });
            }
          });

        // Catch up any messages inserted right before subscription finished.
        if (initialAfterId > 0) {
          try {
            const { messages } = await listMessages(session.uid, trip.id, { afterId: initialAfterId, limit: 100 });
            for (const m of messages) send("message", m, m.id);
          } catch {
            // ignore catch-up failure; client also polls on reconnect
          }
        }

        pingTimer = setInterval(() => send("ping", { t: Date.now() }), 15000);
        // Close gracefully before serverless hard timeout so EventSource reconnects cleanly.
        maxTimer = setTimeout(() => {
          cleanup();
          try {
            controller.close();
          } catch {
            // already closed
          }
        }, 50000);
      },
      cancel() {
        cleanup();
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      },
    });
  } catch (e) {
    return replyError(session, e);
  }
}
