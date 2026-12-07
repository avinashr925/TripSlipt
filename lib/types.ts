import type { Balance, Transfer } from "./finance";
import type { Analysis } from "./analysis";

export type Role = "admin" | "member";
export type Mode = "car_cab" | "bus" | "train" | "flight" | "bike" | "walk";
export type Category = "stay" | "food" | "transport" | "activities" | "shopping" | "other";
export type SplitType = "equal" | "exact";

export interface TripDTO {
  id: string; name: string; origin: string; destination: string;
  startDate: string; endDate: string; currency: string; joinCode: string;
  status: "open" | "closed"; closedAt: string | null;
}
export interface MemberDTO {
  id: string; displayName: string; role: Role; joinedAt: string; leftAt: string | null;
  upiId: string | null; isMe: boolean; claimed: boolean;
}
export interface Suggestions {
  places: string[];
  food: string[];
  activities: string[];
  alternatives: string[];
  visitDuration: string;
  dailyItinerary: string[];
  travelTip: string;
  model?: string;
  generatedAt?: string;
}
export interface StopDTO {
  id: string; kind: "origin" | "stop" | "destination"; name: string;
  lat: number | null; lng: number | null; arrivalAt: string | null; departureAt: string | null;
  stayMinutes: number | null; notes: string | null; modeToNext: Mode; version: number;
  suggestions: Suggestions | null;
}
export interface ShareDTO { memberId: string; shareMinor: number; adminOverride: boolean }
export interface ExpenseDTO {
  id: string; title: string; amountMinor: number; category: Category; expenseDate: string;
  paidBy: string; splitType: SplitType; isFixed: boolean; createdBy: string | null;
  version: number; createdAt: string; shares: ShareDTO[];
}
export interface ActivityDTO { id: number; text: string; createdAt: string }
export interface StateDTO {
  trip: TripDTO; me: { memberId: string; role: Role };
  members: MemberDTO[]; stops: StopDTO[]; expenses: ExpenseDTO[];
  balances: Balance[]; settlement: Transfer[]; analysis: Analysis;
  activity: ActivityDTO[]; serverTime: number;
}
