export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
    this.name = "ApiError";
  }
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  const headers: HeadersInit = init?.body !== undefined
    ? { "Content-Type": "application/json", ...init.headers }
    : { ...init?.headers };
  try {
    res = await fetch(path, { ...init, cache: "no-store", headers });
  } catch {
    throw new ApiError(0, "network", "Can't reach the server. Check your connection.");
  }
  let json: { ok?: boolean; data?: T; code?: string; message?: string } | null = null;
  try {
    json = (await res.json()) as { ok?: boolean; data?: T; code?: string; message?: string };
  } catch {
    /* non-JSON error page */
  }
  if (!res.ok || !json?.ok) {
    throw new ApiError(res.status, json?.code ?? "error", json?.message ?? `Request failed (${res.status})`);
  }
  return json.data as T;
}

export const act = <T = unknown>(type: string, payload: Record<string, unknown> = {}) =>
  api<T>("/api/action", { method: "POST", body: JSON.stringify({ type, ...payload }) });
