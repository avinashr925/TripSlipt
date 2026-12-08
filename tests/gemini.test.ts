import { describe, expect, it } from "vitest";
import { candidateModels, cleanText, extractGeminiJson, normalizeSuggestions, normalizeTripAnswer } from "../lib/server/gemini";

describe("gemini trip intelligence helpers", () => {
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

  it("extracts JSON even when wrapped in markdown code fences", () => {
    const body = {
      candidates: [
        { content: { parts: [{ text: "```json\n{\"places\":[\"Ghat\"],\"food\":[],\"travelTip\":\"Walk\"}\n```" }] } },
      ],
    };
    expect(extractGeminiJson(body)).toEqual({ places: ["Ghat"], food: [], travelTip: "Walk" });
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
});
