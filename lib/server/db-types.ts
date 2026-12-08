import type { Category, ChatMessageKind, MediaType, Mode, Role, SplitType } from "../types";

export interface TripRow {
  id: string;
  name: string;
  origin: string;
  destination: string;
  start_date: string;
  end_date: string;
  currency: string;
  join_code: string;
  status: "open" | "closed";
  closed_at: string | null;
  created_by: string;
  created_at: string;
}

export interface MemberRow {
  id: string;
  trip_id: string;
  user_id: string | null;
  display_name: string;
  role: Role;
  joined_at: string;
  left_at: string | null;
  upi_id: string | null;
  created_at: string;
}

export interface StopRow {
  id: string;
  trip_id: string;
  kind: "origin" | "stop" | "destination";
  position: number;
  name: string;
  lat: number | null;
  lng: number | null;
  arrival_at: string | null;
  departure_at: string | null;
  stay_minutes: number | null;
  notes: string | null;
  mode_to_next: Mode;
  version: number;
  suggestions: unknown;
  updated_at: string;
}

export interface ExpenseShareRow {
  expense_id: string;
  member_id: string;
  share_minor: number | string;
  admin_override: boolean;
}

export interface ExpenseRow {
  id: string;
  trip_id: string;
  title: string;
  amount_minor: number | string;
  category: Category;
  expense_date: string;
  paid_by: string;
  split_type: SplitType;
  is_fixed: boolean;
  created_by: string | null;
  version: number;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ExpenseWithSharesRow extends ExpenseRow {
  expense_shares: ExpenseShareRow[];
}

export interface ActivityRow {
  id: number;
  trip_id?: string;
  actor_member?: string | null;
  text: string;
  created_at: string;
}

export interface MemoryRow {
  id: string;
  trip_id: string;
  member_id: string | null;
  uploader_name: string;
  stop_id: string | null;
  storage_path: string;
  thumbnail_path: string | null;
  media_type: MediaType;
  mime_type: string;
  file_size: number | string;
  caption: string | null;
  created_at: string;
  updated_at: string;
}

export interface ChatMessageRow {
  id: number | string;
  trip_id: string;
  member_id: string | null;
  sender_name: string;
  kind: ChatMessageKind | string;
  message: string;
  meta: unknown;
  created_at: string;
  updated_at?: string;
}
