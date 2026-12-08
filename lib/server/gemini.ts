import type { Suggestions, TripAiAnswer } from "../types";
import { AppError } from "./errors";

const DEFAULT_MODEL = "gemini-3.5-flash-lite";
const FALLBACK_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.5-flash",
  "gemini-flash-lite-latest",
];

export interface StopContext {
  tripName: string;
  origin: string;
  destination: string;
  startDate: string;
  endDate: string;
  stopName: string;
  stopKind: string;
  stayMinutes: number | null;
  prevStopName: string | null;
  prevMode: string | null;
  nextStopName: string | null;
  nextMode: string | null;
}

export interface TripQuestionContext {
  tripName: string;
  origin: string;
  destination: string;
  startDate: string;
  endDate: string;
  stops: { name: string; kind: string; modeToNext: string; stayMinutes: number | null }[];
  question: string;
}

export function cleanText(s: string, maxLen: number): string {
  // Strip accidental markdown bullets, headings, backticks, and asterisks so UI stays clean.
  return s
    .replace(/^\s*(?:#{1,6}\s*|[-*•]+\s*)+/gm, "")
    .replace(/\*{1,3}([^*\n]+?)\*{1,3}/g, "$1")
    .replace(/\*+/g, "")
    .replace(/`+/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

function cleanList(x: unknown, maxItems: number, maxLen = 140): string[] {
  if (!Array.isArray(x)) return [];
  const out: string[] = [];
  for (const item of x) {
    if (typeof item !== "string") continue;
    const cleaned = cleanText(item, maxLen);
    if (cleaned) out.push(cleaned);
    if (out.length >= maxItems) break;
  }
  return out;
}

export function normalizeSuggestions(raw: unknown): Suggestions | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const places = cleanList(r.places, 5);
  const food = cleanList(r.food, 4);
  const activities = cleanList(r.activities, 4);
  const alternatives = cleanList(r.alternatives, 3);
  const dailyItinerary = cleanList(r.dailyItinerary, 5, 180);
  const visitDuration = typeof r.visitDuration === "string" ? cleanText(r.visitDuration, 80) : "";
  const travelTip = typeof r.travelTip === "string" ? cleanText(r.travelTip, 320) : "";
  if (!places.length && !food.length && !activities.length && !travelTip) return null;
  return {
    places,
    food,
    activities,
    alternatives,
    visitDuration,
    dailyItinerary,
    travelTip,
    ...(typeof r.model === "string" ? { model: r.model } : {}),
    ...(typeof r.generatedAt === "string" ? { generatedAt: r.generatedAt } : {}),
  };
}

export function extractGeminiJson(responseBody: unknown): Record<string, unknown> {
  const json = responseBody as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  let text = json?.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
  text = text.trim();
  if (text.startsWith("```")) {
    text = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
  }
  const parsed = JSON.parse(text || "{}");
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Invalid JSON object from Gemini");
  }
  return parsed as Record<string, unknown>;
}

function buildPrompt(ctx: StopContext): string {
  const stayHint = ctx.stayMinutes && ctx.stayMinutes > 0
    ? ` Planned stay: ${Math.round((ctx.stayMinutes / 60) * 10) / 10} hours.`
    : "";
  const prevHint = ctx.prevStopName
    ? ` Arriving from ${ctx.prevStopName} via ${(ctx.prevMode ?? "car_cab").replace("_", "/")}.`
    : "";
  const nextHint = ctx.nextStopName
    ? ` Next stop is ${ctx.nextStopName} via ${(ctx.nextMode ?? "car_cab").replace("_", "/")}.`
    : "";

  return (
    `You are a practical travel planning assistant for a group trip named "${ctx.tripName}" ` +
    `(${ctx.origin} to ${ctx.destination}, ${ctx.startDate} to ${ctx.endDate}). ` +
    `Provide concise, realistic guidance for the ${ctx.stopKind} stop "${ctx.stopName}".` +
    `${prevHint}${nextHint}${stayHint}\n` +
    `Reply ONLY with a valid JSON object matching this exact schema (plain text items, no markdown or asterisks):\n` +
    `{\n` +
    `  "places": ["up to 5 top attractions near this stop"],\n` +
    `  "food": ["up to 4 local dishes or well-known food spots"],\n` +
    `  "activities": ["up to 4 practical group activities"],\n` +
    `  "alternatives": ["up to 3 quieter or backup spots if crowded/closed"],\n` +
    `  "visitDuration": "realistic recommended stay duration, e.g. 1.5 to 2 days or 4 to 6 hours",\n` +
    `  "dailyItinerary": ["2 to 4 short time-of-day itinerary steps, e.g. Morning: ..."],\n` +
    `  "travelTip": "1-2 practical sentences on transit/timing/local logistics without mentioning prices or currency math"\n` +
    `}`
  );
}

export function candidateModels(): string[] {
  const configured = process.env.GEMINI_MODEL?.trim();
  const list = configured ? [configured, ...FALLBACK_MODELS] : [DEFAULT_MODEL, ...FALLBACK_MODELS];
  return [...new Set(list)];
}

async function callGeminiJson<T>(
  prompt: string,
  normalize: (raw: Record<string, unknown>, model: string) => T | null,
): Promise<T> {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) {
    throw new AppError(503, "ai_unavailable", "AI travel assistant is not configured on this deployment.");
  }

  const models = candidateModels();
  let lastError: unknown = null;

  for (const model of models) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": key },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: "application/json", temperature: 0.4 },
          }),
          signal: AbortSignal.timeout(12000),
        },
      );
      if (!res.ok) {
        // Invalid/rejected API key fails fast instead of burning latency across fallback models.
        if (res.status === 401 || res.status === 403) {
          lastError = new Error(`gemini ${model} auth error ${res.status}`);
          break;
        }
        // Retry fallback models on unavailable/deprecated/overloaded/rate-limit statuses.
        if (res.status === 404 || res.status === 429 || res.status === 503) {
          lastError = new Error(`gemini ${model} returned ${res.status}`);
          continue;
        }
        throw new Error(`gemini ${model} returned ${res.status}`);
      }
      const raw = await res.json();
      const parsed = extractGeminiJson(raw);
      const normalized = normalize(parsed, model);
      if (!normalized) {
        lastError = new Error(`gemini ${model} returned empty suggestions`);
        continue;
      }
      return normalized;
    } catch (e) {
      lastError = e;
    }
  }

  console.error("Gemini Trip Intelligence failed", lastError instanceof Error ? lastError.message : "unknown");
  throw new AppError(
    502,
    "ai_failed",
    "Travel suggestions are temporarily unavailable. All trip planning and expense splitting features continue working normally.",
  );
}

export async function generateStopIntelligence(ctx: StopContext): Promise<Suggestions> {
  const prompt = buildPrompt(ctx);
  return callGeminiJson(prompt, (parsed, model) =>
    normalizeSuggestions({
      ...parsed,
      model,
      generatedAt: new Date().toISOString(),
    }),
  );
}

export function normalizeTripAnswer(raw: unknown, question: string): TripAiAnswer | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const answer = typeof r.answer === "string" ? cleanText(r.answer, 600) : "";
  const highlights = cleanList(r.highlights, 6, 180);
  const travelTip = typeof r.travelTip === "string" ? cleanText(r.travelTip, 300) : "";
  if (!answer && highlights.length === 0) return null;
  return {
    question: cleanText(question, 300),
    answer: answer || highlights[0] || "",
    highlights,
    travelTip,
    ...(typeof r.model === "string" ? { model: r.model } : {}),
    ...(typeof r.generatedAt === "string" ? { generatedAt: r.generatedAt } : {}),
  };
}

function buildTripQuestionPrompt(ctx: TripQuestionContext): string {
  const routeSummary = ctx.stops
    .map((s, i) => {
      const stay = s.stayMinutes && s.stayMinutes > 0 ? ` (${Math.round((s.stayMinutes / 60) * 10) / 10}h)` : "";
      const leg = i < ctx.stops.length - 1 ? ` --[${s.modeToNext.replace("_", "/")}]--> ` : "";
      return `${s.name}${stay}${leg}`;
    })
    .join("");

  return (
    `You are a practical travel planning assistant for a group trip named "${ctx.tripName}" ` +
    `from ${ctx.origin} to ${ctx.destination} (${ctx.startDate} to ${ctx.endDate}).\n` +
    `Current route: ${routeSummary}\n` +
    `Traveler question: "${ctx.question}"\n` +
    `Answer concisely based on the route and dates. Never mention prices, currency calculations, or expense splits.\n` +
    `Reply ONLY with a valid JSON object matching this exact schema (plain text only, no markdown or asterisks):\n` +
    `{\n` +
    `  "answer": "2 to 4 clear sentences directly answering the question",\n` +
    `  "highlights": ["3 to 5 specific destinations, itinerary improvements, or activities"],\n` +
    `  "travelTip": "1 practical logistics tip"\n` +
    `}`
  );
}

export async function answerTripQuestion(ctx: TripQuestionContext): Promise<TripAiAnswer> {
  const prompt = buildTripQuestionPrompt(ctx);
  return callGeminiJson(prompt, (parsed, model) =>
    normalizeTripAnswer(
      {
        ...parsed,
        model,
        generatedAt: new Date().toISOString(),
      },
      ctx.question,
    ),
  );
}
