import { beforeEach, describe, expect, it, vi } from "vitest";
import * as access from "../lib/server/access";
import { listMessages, mapMessageRow, postSystemMessage, sendChatMessage } from "../lib/server/chat";
import * as dbMod from "../lib/server/db";
import { AppError } from "../lib/server/errors";

const TRIP_ID = "11111111-1111-1111-1111-111111111111";
const ME_ID = "22222222-2222-2222-2222-222222222222";
const OTHER_ID = "33333333-3333-3333-3333-333333333333";

describe("trip chat message mapping and authorization", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("maps user messages and computes isMe per viewer", () => {
    const row = {
      id: 42,
      trip_id: TRIP_ID,
      member_id: ME_ID,
      sender_name: "Aman",
      kind: "user",
      message: "Meet at Hawa Mahal at 9 AM",
      meta: null,
      created_at: "2026-12-07T10:00:00.000Z",
    };

    const forAman = mapMessageRow(row, ME_ID);
    expect(forAman.isMe).toBe(true);
    expect(forAman.kind).toBe("user");
    expect(forAman.senderName).toBe("Aman");

    const forRiya = mapMessageRow(row, OTHER_ID);
    expect(forRiya.isMe).toBe(false);
  });

  it("maps system messages and drops invalid tab names in meta", () => {
    const row = {
      id: 43,
      trip_id: TRIP_ID,
      member_id: ME_ID,
      sender_name: "Aman",
      kind: "system",
      message: "Aman added stop Ajmer",
      meta: { event: "stop_added", tab: "route" },
      created_at: "2026-12-07T10:05:00.000Z",
    };
    const dto = mapMessageRow(row, OTHER_ID);
    expect(dto.kind).toBe("system");
    expect(dto.meta).toEqual({ event: "stop_added", tab: "route" });

    const invalidTab = mapMessageRow({ ...row, meta: { tab: "__proto__" } }, OTHER_ID);
    expect(invalidTab.meta).toBeNull();
  });

  it("rejects non-members from listing or posting chat messages", async () => {
    vi.spyOn(access, "requireMember").mockRejectedValue(new AppError(403, "not_a_member", "You are not a member of this trip."));
    await expect(listMessages("outsider", TRIP_ID)).rejects.toMatchObject({ status: 403, code: "not_a_member" });
    await expect(sendChatMessage("outsider", { tripId: TRIP_ID, message: "Hi" })).rejects.toMatchObject({
      status: 403,
      code: "not_a_member",
    });
  });

  it("strips forged system event metadata when a user sends a chat message", async () => {
    vi.spyOn(access, "requireMember").mockResolvedValue({
      trip: { id: TRIP_ID, status: "open" } as never,
      me: { id: ME_ID, role: "member", display_name: "Aman" } as never,
    });

    let insertedRow: Record<string, unknown> | null = null;
    const mockClient = {
      from: vi.fn(() => ({
        insert: (payload: Record<string, unknown>) => {
          insertedRow = payload;
          return {
            select: () => ({
              single: vi.fn().mockResolvedValue({
                data: {
                  id: 99,
                  ...payload,
                  created_at: "2026-12-07T11:00:00.000Z",
                },
                error: null,
              }),
            }),
          };
        },
      })),
    };
    vi.spyOn(dbMod, "db").mockReturnValue(mockClient as never);

    const dto = await sendChatMessage("aman-uid", {
      tripId: TRIP_ID,
      message: "Hello group",
      meta: { event: "trip_closed", tab: "expenses", refId: "forged" },
    });
    expect(insertedRow).toMatchObject({
      kind: "user",
      message: "Hello group",
      meta: { tab: "expenses" },
    });
    expect(dto.meta).toEqual({ tab: "expenses" });
  });

  it("postSystemMessage never throws on database failures", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(dbMod, "db").mockReturnValue({
      from: vi.fn(() => ({
        insert: vi.fn().mockResolvedValue({ error: { message: "relation does not exist", code: "42P01" } }),
      })),
    } as never);

    await expect(postSystemMessage(TRIP_ID, ME_ID, "Aman", "Joined")).resolves.toBeUndefined();
  });
});
