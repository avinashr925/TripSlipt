import type { Category, Mode } from "./types";

export const MODES: { id: Mode; label: string }[] = [
  { id: "car_cab", label: "Car / Cab" },
  { id: "bus", label: "Bus" },
  { id: "train", label: "Train" },
  { id: "flight", label: "Flight" },
  { id: "bike", label: "Bike / Scooter" },
  { id: "walk", label: "Walk" },
];
export const CATEGORIES: { id: Category; label: string; color: string }[] = [
  { id: "stay", label: "Stay", color: "#6366f1" },
  { id: "food", label: "Food", color: "#f59e0b" },
  { id: "transport", label: "Transport", color: "#0ea5e9" },
  { id: "activities", label: "Activities", color: "#10b981" },
  { id: "shopping", label: "Shopping", color: "#ec4899" },
  { id: "other", label: "Other", color: "#64748b" },
];
export const CURRENCIES = ["INR", "USD", "EUR", "GBP", "AED", "SGD", "THB"] as const;
export const MODE_IDS = MODES.map((m) => m.id);
export const CATEGORY_IDS = CATEGORIES.map((c) => c.id);
