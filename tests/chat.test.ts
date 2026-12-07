import { describe, expect, it } from "vitest";
import { mapMessageRow } from "../lib/server/chat";

describe("trip chat message mapping", () => {
  it("maps user messages and computes isMe per viewer", () => {
    const row = {
      id: 42,
      trip_id: "11111111-1111-1111-1111-111111111111",
      member_id: "22222222-2222-2222-2222-222222222222",
      sender_name: "Aman",
      kind: "user",
      message: "Meet at Hawa Mahal at 9 AM",
      meta: null,
      created_at: "2026-12-07T10:00:00.000Z",
    };

    const forAman = mapMessageRow(row, "22222222-2222-2222-2222-222222222222");
    expect(forAman.isMe).toBe(true);
    expect(forAman.kind).toBe("user");
    expect(forAman.senderName).toBe("Aman");

    const forRiya = mapMessageRow(row, "33333333-3333-3333-3333-333333333333");
    expect(forRiya.isMe).toBe(false);
  });

  it("maps system messages with trip metadata", () => {
    const row = {
      id: 43,
      trip_id: "11111111-1111-1111-1111-111111111111",
      member_id: "22222222-2222-2222-2222-222222222222",
      sender_name: "Aman",
      kind: "system",
      message: "Aman added stop Ajmer",
      meta: { event: "stop_added", tab: "route" },
      created_at: "2026-12-07T10:05:00.000Z",
    };
    const dto = mapMessageRow(row, "33333333-3333-3333-3333-333333333333");
    expect(dto.kind).toBe("system");
    expect(dto.meta).toEqual({ event: "stop_added", tab: "route" });
  });
});
