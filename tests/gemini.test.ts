import { afterEach, describe, expect, it, vi } from "vitest";
import { AppError } from "../lib/server/errors";
import {
  answerTripQuestion,
  candidateModels,
  cleanText,
  extractGeminiJson,
  generateStopIntelligence,
  normalizeSuggestions,
  normalizeTripAnswer,
} from "../lib/server/gemini";

const STOP_CTX = {
  tripName: "Rajasthan Trip",
  origin: "Delhi",
  destination: "Udaipur",
  startDate: "2026-12-01",
  endDate: "2026-12-06",
  stopName: "Jaipur",
  stopKind: "stop",
  stayMinutes: 1440,
  prevStopName: "Delhi",
  prevMode: "train",
  nextStopName: "Ajmer",
  nextMode: "car_cab",
};

describe("gemini trip intelligence helpers", () => {
  const origKey = process.env.GEMINI_API_KEY;
  const origModel = process.env.GEMINI_MODEL;

  afterEach(() => {
    if (origKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = origKey;
    if (origModel === undefined) delete process.env.GEMINI_MODEL;
    else process.env.GEMINI_MODEL = origModel;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("normalizes full and legacy suggestions cleanly without markdown artifacts", () => {
    const legacy = normalizeSuggestions({
      places: ["- **Amber Fort**", "City Palace"],
      food: ["* Dal Baati Churma"],
      travelTip: "Take the **morning** train.",
    });
    expect(legacy).toEqual({
      places: ["Amber Fort", "City Palace"],
      food: ["Dal Baati Churma"],
      activities: [],
      alternatives: [],
      visitDuration: "",
      dailyItinerary: [],
      travelTip: "Take the morning train.",
    });

    const full = normalizeSuggestions({
      places: ["Hawa Mahal"],
      food: ["LMB"],
      activities: ["Heritage walk"],
      alternatives: ["Nahargarh Fort"],
      visitDuration: "2 days",
      dailyItinerary: ["Morning: Amber Fort"],
      travelTip: "Leave early to beat traffic.",
    });
    expect(full?.activities).toEqual(["Heritage walk"]);
    expect(full?.alternatives).toEqual(["Nahargarh Fort"]);
    expect(full?.visitDuration).toBe("2 days");
    expect(full?.dailyItinerary).toEqual(["Morning: Amber Fort"]);
  });

  it("extracts JSON even when wrapped in markdown code fences and rejects non-objects", () => {
    const body = {
      candidates: [
        { content: { parts: [{ text: "```json\n{\"places\":[\"Ghat\"],\"food\":[],\"travelTip\":\"Walk\"}\n```" }] } },
      ],
    };
    expect(extractGeminiJson(body)).toEqual({ places: ["Ghat"], food: [], travelTip: "Walk" });
    expect(() => extractGeminiJson({ candidates: [{ content: { parts: [{ text: "[]" }] } }] })).toThrow();
  });

  it("includes fallback models in candidate list without duplicates", () => {
    const models = candidateModels();
    expect(models.length).toBeGreaterThanOrEqual(2);
    expect(new Set(models).size).toBe(models.length);
  });

  it("strips markdown headings, backticks, and stray asterisks cleanly", () => {
    expect(cleanText("### *Must* visit **Amber Fort** `early`", 100)).toBe("Must visit Amber Fort early");
    expect(cleanText("- *Try* Dal **Baati**", 100)).toBe("Try Dal Baati");
  });

  it("normalizes trip-level AI answers cleanly", () => {
    const ans = normalizeTripAnswer(
      {
        answer: "**Take the morning train** to Jaipur and add *Ajmer*.",
        highlights: ["- **Ajmer**: Ana Sagar Lake", "* **Pushkar**: Sunset Ghat"],
        travelTip: "`Book Shatabdi` early.",
      },
      "Suggest stops",
    );
    expect(ans).toEqual({
      question: "Suggest stops",
      answer: "Take the morning train to Jaipur and add Ajmer.",
      highlights: ["Ajmer: Ana Sagar Lake", "Pushkar: Sunset Ghat"],
      travelTip: "Book Shatabdi early.",
    });
  });

  it("returns 503 ai_unavailable when GEMINI_API_KEY is missing", async () => {
    delete process.env.GEMINI_API_KEY;
    await expect(generateStopIntelligence(STOP_CTX)).rejects.toMatchObject({
      status: 503,
      code: "ai_unavailable",
    });
  });

  it("falls back to secondary model on 429/503/404 and succeeds", async () => {
    process.env.GEMINI_API_KEY = "test-key";
    delete process.env.GEMINI_MODEL;
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("rate limited", { status: 429 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        places: ["Amber Fort"],
                        food: ["Dal Baati"],
                        activities: ["City Palace tour"],
                        alternatives: ["Nahargarh"],
                        visitDuration: "2 days",
                        dailyItinerary: ["Morning: Fort"],
                        travelTip: "Start early.",
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200 },
        ),
      );
    vi.stubGlobal("fetch", fetchMock);

    const res = await generateStopIntelligence(STOP_CTX);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(res.places).toEqual(["Amber Fort"]);
    expect(res.model).toBe("gemini-3.5-flash");
  });

  it("fails fast on 401 auth errors without retrying all fallback models", async () => {
    process.env.GEMINI_API_KEY = "bad-key";
    vi.spyOn(console, "error").mockImplementation(() => {});
    const fetchMock = vi.fn().mockResolvedValue(new Response("unauthorized", { status: 401 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(generateStopIntelligence(STOP_CTX)).rejects.toMatchObject({
      status: 502,
      code: "ai_failed",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("handles trip question answers and network failures gracefully", async () => {
    process.env.GEMINI_API_KEY = "test-key";
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("timeout")));

    await expect(
      answerTripQuestion({
        tripName: "Rajasthan Trip",
        origin: "Delhi",
        destination: "Udaipur",
        startDate: "2026-12-01",
        endDate: "2026-12-06",
        stops: [{ name: "Delhi", kind: "origin", modeToNext: "train", stayMinutes: null }],
        question: "Any stops to add?",
      }),
    ).rejects.toBeInstanceOf(AppError);
  });
});
