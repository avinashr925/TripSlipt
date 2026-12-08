"use client";
import { ChevronDown, ChevronUp, Send, Sparkles } from "lucide-react";
import { useState } from "react";
import type { StateDTO, TripAiAnswer } from "@/lib/types";
import { useRunner, type TabProps } from "../tabs";
import { Button, Card, ErrorBox, Input, Spinner } from "../ui";

const QUICK_AI_PROMPTS = [
  "Suggest stops or destinations to add",
  "How can we improve our route and travel modes?",
  "Recommend the best group activities",
  "Build a realistic day-by-day itinerary",
] as const;

export function TripAiAdvisor({ state, act }: { state: StateDTO; act: TabProps["act"] }) {
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<TripAiAnswer | null>(null);
  const { busy, error, run } = useRunner();

  const ask = (promptText: string) => {
    const q = promptText.trim();
    if (!q || busy) return;
    setQuestion(q);
    void run(async () => {
      const res = await act<{ answer: TripAiAnswer }>("askTripAi", { question: q });
      setAnswer(res.answer);
    });
  };

  return (
    <Card className="border-indigo-100 bg-gradient-to-br from-white to-indigo-50/40">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
        aria-expanded={open}
      >
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <p className="text-sm font-semibold text-slate-900">Gemini Trip Assistant</p>
            <p className="text-xs text-slate-500">Ask for destinations, route improvements, activities, or itinerary advice.</p>
          </div>
        </div>
        {open ? (
          <ChevronUp className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
        ) : (
          <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
        )}
      </button>

      {open && (
        <div className="mt-3 space-y-3 border-t border-indigo-100 pt-3">
          <div className="flex flex-wrap gap-1.5">
            {QUICK_AI_PROMPTS.map((p) => (
              <button
                key={p}
                type="button"
                disabled={busy}
                onClick={() => ask(p)}
                className="rounded-full border border-indigo-200 bg-white px-3 py-1.5 text-xs font-medium text-indigo-700 transition hover:bg-indigo-50 disabled:opacity-50"
              >
                {p}
              </button>
            ))}
          </div>

          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              ask(question);
            }}
          >
            <Input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder={`Ask about ${state.trip.name}…`}
              aria-label="Ask Gemini about your trip"
              maxLength={300}
              disabled={busy}
            />
            <Button type="submit" loading={busy} disabled={!question.trim() || busy} aria-label="Ask Gemini">
              <Send className="h-4 w-4" />
            </Button>
          </form>

          {busy && <Spinner label="Asking Gemini for trip recommendations…" />}
          {error && <ErrorBox message={error} onRetry={() => ask(question)} />}

          {answer && !busy && (
            <div className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-3.5 text-sm">
              <p className="font-medium text-slate-900">{answer.answer}</p>
              {answer.highlights.length > 0 && (
                <ul className="space-y-1.5 text-xs text-slate-700">
                  {answer.highlights.map((h, i) => (
                    <li key={i} className="rounded-lg bg-slate-50 px-2.5 py-1.5">{h}</li>
                  ))}
                </ul>
              )}
              {answer.travelTip && (
                <p className="rounded-lg border border-indigo-100 bg-indigo-50/70 px-2.5 py-2 text-xs text-slate-700">
                  {answer.travelTip}
                </p>
              )}
              <p className="text-[11px] text-slate-500">
                Powered by Gemini{answer.model ? ` (${answer.model})` : ""}. Travel suggestions only; never used for expense calculations.
              </p>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
