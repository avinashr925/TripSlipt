import { describe, expect, it } from "vitest";
import { AppError } from "../lib/server/errors";
import * as v from "../lib/server/validate";

describe("server input validation", () => {
  it("validates required trimmed strings and max length", () => {
    expect(v.str({ name: "  Jaipur  " }, "name", 20)).toBe("Jaipur");
    expect(() => v.str({ name: "   " }, "name", 20)).toThrow(AppError);
    expect(() => v.str({ name: "x".repeat(21) }, "name", 20)).toThrow(AppError);
  });

  it("validates dates, ISO timestamps, integers, and UUIDs", () => {
    expect(v.dateOnly({ d: "2026-12-07" }, "d")).toBe("2026-12-07");
    expect(() => v.dateOnly({ d: "07-12-2026" }, "d")).toThrow(AppError);
    expect(v.int({ n: 100 }, "n", 1, 1000)).toBe(100);
    expect(() => v.int({ n: 10.5 }, "n", 1, 1000)).toThrow(AppError);
    expect(v.isUuid("11111111-1111-1111-1111-111111111111")).toBe(true);
    expect(v.isUuid("not-a-uuid")).toBe(false);
  });

  it("validates enum values and optional fields", () => {
    expect(v.oneOf({ m: "train" }, "m", ["car_cab", "train"] as const)).toBe("train");
    expect(() => v.oneOf({ m: "rocket" }, "m", ["car_cab", "train"] as const)).toThrow(AppError);
    expect(v.optStr({ note: "  " }, "note")).toBeNull();
    expect(v.optUuid({ id: null }, "id")).toBeNull();
  });
});
