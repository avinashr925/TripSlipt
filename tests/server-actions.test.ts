import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as access from "../lib/server/access";
import { runAction } from "../lib/server/actions";
import * as dbMod from "../lib/server/db";
import { dbError } from "../lib/server/db";
import { AppError } from "../lib/server/errors";
import { assertSameOrigin, getSession, readJsonBody, replyError } from "../lib/server/session";

const TRIP_ID = "11111111-1111-1111-1111-111111111111";
const ADMIN_ID = "22222222-2222-2222-2222-222222222222";
const MEMBER_ID = "33333333-3333-3333-3333-333333333333";
const STOP_ID = "44444444-4444-4444-4444-444444444444";
const EXPENSE_ID = "55555555-5555-5555-5555-555555555555";

describe("session, CSRF, JSON parsing, and error mapping", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("generates new UUID session or reuses valid ts_uid cookie", () => {
    const req1 = new NextRequest("http://localhost:3000/api/trips");
    const s1 = getSession(req1);
    expect(s1.isNew).toBe(true);
    expect(s1.uid).toMatch(/^[0-9a-f-]{36}$/);

    const req2 = new NextRequest("http://localhost:3000/api/trips", {
      headers: { cookie: `ts_uid=${ADMIN_ID}` },
    });
    const s2 = getSession(req2);
    expect(s2).toEqual({ uid: ADMIN_ID, isNew: false });
  });

  it("blocks cross-origin and cross-site mutating requests while allowing same-origin", () => {
    const sameOrigin = new NextRequest("https://trip-slipt.vercel.app/api/action", {
      method: "POST",
      headers: {
        host: "trip-slipt.vercel.app",
        origin: "https://trip-slipt.vercel.app",
        "sec-fetch-site": "same-origin",
      },
    });
    expect(() => assertSameOrigin(sameOrigin)).not.toThrow();

    const evilOrigin = new NextRequest("https://trip-slipt.vercel.app/api/action", {
      method: "POST",
      headers: {
        host: "trip-slipt.vercel.app",
        origin: "https://evil.example",
      },
    });
    expect(() => assertSameOrigin(evilOrigin)).toThrowError(AppError);

    const crossSiteFetch = new NextRequest("https://trip-slipt.vercel.app/api/action", {
      method: "POST",
      headers: {
        host: "trip-slipt.vercel.app",
        "sec-fetch-site": "cross-site",
      },
    });
    expect(() => assertSameOrigin(crossSiteFetch)).toThrowError(AppError);
  });

  it("rejects malformed JSON and non-object request bodies", async () => {
    const badJson = new NextRequest("http://localhost:3000/api/action", {
      method: "POST",
      body: "{bad",
    });
    await expect(readJsonBody(badJson)).rejects.toMatchObject({ status: 400, code: "invalid_json" });

    const arrayBody = new NextRequest("http://localhost:3000/api/action", {
      method: "POST",
      body: "[1, 2, 3]",
    });
    await expect(readJsonBody(arrayBody)).rejects.toMatchObject({ status: 400, code: "invalid_input" });
  });

  it("maps database errors predictably and never leaks internal error details", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => dbError({ message: "trip_closed" })).toThrowError(expect.objectContaining({ status: 409, code: "trip_closed" }));
    expect(() => dbError({ message: "version_conflict" })).toThrowError(
      expect.objectContaining({ status: 409, code: "version_conflict" }),
    );
    expect(() => dbError({ message: "bad uuid", code: "22P02" })).toThrowError(
      expect.objectContaining({ status: 400, code: "invalid_input" }),
    );
    expect(() => dbError({ message: "secret internal pg details", code: "XX000" })).toThrowError(
      expect.objectContaining({ status: 500, code: "db_error", message: "Database error. Please try again." }),
    );

    const session = { uid: ADMIN_ID, isNew: false };
    const res = replyError(session, new Error("SUPABASE_SERVICE_ROLE_KEY leak should never appear"));
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body).toEqual({ ok: false, code: "internal", message: "Something went wrong. Please try again." });
  });
});

describe("server action validation and authorization", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("rejects unknown or malformed actions", async () => {
    await expect(runAction(ADMIN_ID, null)).rejects.toMatchObject({ status: 400, code: "invalid_input" });
    await expect(runAction(ADMIN_ID, { type: "nope" })).rejects.toMatchObject({ status: 400, code: "unknown_action" });
  });

  it("enforces closed-trip lock and non-admin restrictions", async () => {
    vi.spyOn(access, "requireMember").mockResolvedValue({
      trip: { id: TRIP_ID, status: "closed" } as never,
      me: { id: MEMBER_ID, role: "member", display_name: "Riya" } as never,
    });

    await expect(
      runAction(MEMBER_ID, { type: "addStop", tripId: TRIP_ID, name: "Ajmer" }),
    ).rejects.toMatchObject({ status: 409, code: "trip_closed" });
  });

  it("prevents deleting origin/destination stops and rejects departure before arrival", async () => {
    vi.spyOn(access, "requireMember").mockResolvedValue({
      trip: { id: TRIP_ID, status: "open" } as never,
      me: { id: ADMIN_ID, role: "admin", display_name: "Aman" } as never,
    });

    await expect(
      runAction(ADMIN_ID, {
        type: "addStop",
        tripId: TRIP_ID,
        name: "Jaipur",
        arrivalAt: "2026-12-03T12:00:00Z",
        departureAt: "2026-12-02T12:00:00Z",
      }),
    ).rejects.toMatchObject({ status: 400, code: "invalid_input" });

    vi.spyOn(dbMod, "db").mockReturnValue({
      from: vi.fn(() => ({
        select: () => ({
          eq: () => ({
            eq: () => ({
              maybeSingle: vi.fn().mockResolvedValue({ data: { kind: "origin", name: "Delhi" }, error: null }),
            }),
          }),
        }),
      })),
    } as never);

    await expect(
      runAction(ADMIN_ID, { type: "deleteStop", tripId: TRIP_ID, stopId: STOP_ID }),
    ).rejects.toMatchObject({ status: 422, code: "cannot_delete_endpoint" });
  });

  it("prevents regular members from editing another member's expense or overriding ineligible members", async () => {
    const members = [
      { id: ADMIN_ID, display_name: "Aman", role: "admin", joined_at: "2026-12-01T00:00:00Z", left_at: null },
      { id: MEMBER_ID, display_name: "Riya", role: "member", joined_at: "2026-12-05T00:00:00Z", left_at: null },
    ];

    vi.spyOn(access, "requireMember").mockResolvedValue({
      trip: { id: TRIP_ID, status: "open" } as never,
      me: { id: MEMBER_ID, role: "member", display_name: "Riya" } as never,
    });

    vi.spyOn(dbMod, "db").mockReturnValue({
      from: vi.fn((table: string) => {
        if (table === "members") {
          return { select: () => ({ eq: vi.fn().mockResolvedValue({ data: members, error: null }) }) };
        }
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                is: () => ({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: { id: EXPENSE_ID, created_by: ADMIN_ID, expense_shares: [] },
                    error: null,
                  }),
                }),
              }),
            }),
          }),
        };
      }),
    } as never);

    // Regular member cannot include themselves for an expense before their join time
    await expect(
      runAction(MEMBER_ID, {
        type: "saveExpense",
        tripId: TRIP_ID,
        title: "Day 2 Dinner",
        amountMinor: 10000,
        category: "food",
        splitType: "equal",
        expenseDate: "2026-12-02T12:00:00Z",
        paidBy: ADMIN_ID,
        participants: [ADMIN_ID, MEMBER_ID],
      }),
    ).rejects.toMatchObject({ status: 422, code: "ineligible_participants" });

    // Regular member cannot edit an expense created by Aman
    await expect(
      runAction(MEMBER_ID, {
        type: "saveExpense",
        tripId: TRIP_ID,
        expenseId: EXPENSE_ID,
        title: "Day 5 Lunch",
        amountMinor: 10000,
        category: "food",
        splitType: "equal",
        expenseDate: "2026-12-06T12:00:00Z",
        paidBy: ADMIN_ID,
        participants: [ADMIN_ID, MEMBER_ID],
      }),
    ).rejects.toMatchObject({ status: 403, code: "forbidden" });
  });

  it("prevents demoting or removing the last admin and validates leave time >= join time", async () => {
    vi.spyOn(access, "requireAdmin").mockResolvedValue({
      trip: { id: TRIP_ID, status: "open" } as never,
      me: { id: ADMIN_ID, role: "admin", display_name: "Aman" } as never,
    });

    vi.spyOn(dbMod, "db").mockReturnValue({
      from: vi.fn(() => ({
        select: () => ({
          eq: () => ({
            eq: () => ({
              maybeSingle: vi.fn().mockResolvedValue({
                data: {
                  id: ADMIN_ID,
                  role: "admin",
                  display_name: "Aman",
                  joined_at: "2026-12-03T10:00:00Z",
                  left_at: null,
                },
                error: null,
              }),
              neq: vi.fn().mockResolvedValue({ data: [], error: null }),
            }),
          }),
        }),
      })),
    } as never);

    await expect(
      runAction(ADMIN_ID, { type: "updateMember", tripId: TRIP_ID, memberId: ADMIN_ID, role: "member" }),
    ).rejects.toMatchObject({ status: 422, code: "last_admin" });

    await expect(
      runAction(ADMIN_ID, {
        type: "updateMember",
        tripId: TRIP_ID,
        memberId: ADMIN_ID,
        leftAt: "2026-12-02T10:00:00Z",
      }),
    ).rejects.toMatchObject({ status: 422, code: "invalid_input" });

    await expect(
      runAction(ADMIN_ID, { type: "removeMember", tripId: TRIP_ID, memberId: ADMIN_ID }),
    ).rejects.toMatchObject({ status: 422, code: "last_admin" });
  });
});
