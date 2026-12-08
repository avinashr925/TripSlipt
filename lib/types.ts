import type { Balance, Transfer } from "./finance";
import type { Analysis } from "./analysis";

export type Role = "admin" | "member";
export type Mode = "car_cab" | "bus" | "train" | "flight" | "bike" | "walk";
export type Category = "stay" | "food" | "transport" | "activities" | "shopping" | "other";
export type SplitType = "equal" | "exact";
export type MediaType = "image" | "video";
export type ChatMessageKind = "user" | "system";
export type TripTabId = "route" | "expenses" | "balances" | "people" | "memories" | "chat" | "summary";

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
export interface TripAiAnswer {
  question: string;
  answer: string;
  highlights: string[];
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
export interface MemoryDTO {
  id: string;
  tripId: string;
  memberId: string | null;
  uploaderName: string;
  stopId: string | null;
  stopName: string | null;
  mediaType: MediaType;
  mimeType: string;
  fileSize: number;
  caption: string | null;
  url: string;
  thumbnailUrl: string | null;
  createdAt: string;
  canDelete: boolean;
}
export interface ChatMessageMeta {
  event?: string;
  tab?: TripTabId;
  refId?: string;
}
export interface ChatMessageDTO {
  id: number;
  tripId: string;
  memberId: string | null;
  senderName: string;
  kind: ChatMessageKind;
  message: string;
  meta: ChatMessageMeta | null;
  createdAt: string;
  isMe: boolean;
}
export interface StateDTO {
  trip: TripDTO; me: { memberId: string; role: Role };
  members: MemberDTO[]; stops: StopDTO[]; expenses: ExpenseDTO[];
  balances: Balance[]; settlement: Transfer[]; analysis: Analysis;
  activity: ActivityDTO[]; serverTime: number;
}
