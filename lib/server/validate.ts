import { AppError } from "./errors";

type Obj = Record<string, unknown>;
const bad = (m: string) => new AppError(400, "invalid_input", m);

export function str(o: Obj, k: string, max = 200, required = true): string {
  const v = o[k];
  if (v === undefined || v === null || v === "") {
    if (required) throw bad(`${k} is required`);
    return "";
  }
  if (typeof v !== "string") throw bad(`${k} must be text`);
  const t = v.trim();
  if (required && !t) throw bad(`${k} is required`);
  if (t.length > max) throw bad(`${k} is too long (max ${max})`);
  return t;
}
export function optStr(o: Obj, k: string, max = 500): string | null {
  const s = str(o, k, max, false);
  return s === "" ? null : s;
}
export function int(o: Obj, k: string, min = -Infinity, max = Infinity): number {
  const v = o[k];
  if (typeof v !== "number" || !Number.isSafeInteger(v) || v < min || v > max) throw bad(`${k} must be a whole number`);
  return v;
}
export function optInt(o: Obj, k: string, min = 0, max = 1_000_000): number | null {
  return o[k] === undefined || o[k] === null || o[k] === "" ? null : int(o, k, min, max);
}
export function optNum(o: Obj, k: string, min: number, max: number): number | null {
  const v = o[k];
  if (v === undefined || v === null || v === "") return null;
  if (typeof v !== "number" || !Number.isFinite(v) || v < min || v > max) throw bad(`${k} is out of range`);
  return v;
}
export function oneOf<T extends string>(o: Obj, k: string, allowed: readonly T[]): T {
  const v = o[k];
  if (typeof v !== "string" || !allowed.includes(v as T)) throw bad(`${k} must be one of ${allowed.join(", ")}`);
  return v as T;
}
export function iso(o: Obj, k: string, required = true): string | null {
  const v = o[k];
  if (v === undefined || v === null || v === "") {
    if (required) throw bad(`${k} is required`);
    return null;
  }
  if (typeof v !== "string" || Number.isNaN(Date.parse(v))) throw bad(`${k} must be a valid date-time`);
  return new Date(v).toISOString();
}
export function dateOnly(o: Obj, k: string): string {
  const v = o[k];
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))) throw bad(`${k} must be a date (YYYY-MM-DD)`);
  return v;
}
export function strArray(o: Obj, k: string, maxLen = 50): string[] {
  const v = o[k];
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v) || v.length > maxLen || v.some((x) => typeof x !== "string")) throw bad(`${k} must be a list of ids`);
  return v as string[];
}
export const isUuid = (s: unknown): s is string =>
  typeof s === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(s);
export function uuid(o: Obj, k: string): string {
  const v = o[k];
  if (!isUuid(v)) throw bad(`${k} is invalid`);
  return v;
}
export function optUuid(o: Obj, k: string): string | null {
  return o[k] === undefined || o[k] === null || o[k] === "" ? null : uuid(o, k);
}
