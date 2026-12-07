-- Idempotent migration for Trip Memories & Trip Chat.
-- Run once in Supabase: SQL Editor -> New query -> paste -> Run.
-- Preserves all existing tables and data.

create extension if not exists pgcrypto;

-- 1. Trip Memories (photos & videos linked optionally to route stops)
create table if not exists trip_memories (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips(id) on delete cascade,
  member_id uuid references members(id) on delete set null,
  uploader_name text not null,
  stop_id uuid references stops(id) on delete set null,
  storage_path text not null,
  thumbnail_path text,
  media_type text not null check (media_type in ('image', 'video')),
  mime_type text not null,
  file_size bigint not null check (file_size > 0),
  caption text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists trip_memories_trip_created_idx on trip_memories(trip_id, created_at desc);
create index if not exists trip_memories_trip_stop_idx on trip_memories(trip_id, stop_id);

alter table trip_memories enable row level security;
revoke all on table trip_memories from public, anon, authenticated;
grant all on table trip_memories to service_role;

-- 2. Trip Chat (persistent group messages & trip-aware system messages)
create table if not exists trip_messages (
  id bigserial primary key,
  trip_id uuid not null references trips(id) on delete cascade,
  member_id uuid references members(id) on delete set null,
  sender_name text not null,
  kind text not null default 'user' check (kind in ('user', 'system')),
  message text not null check (char_length(message) between 1 and 2000),
  meta jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists trip_messages_trip_id_idx on trip_messages(trip_id, id desc);

alter table trip_messages enable row level security;
revoke all on table trip_messages from public, anon, authenticated;
grant all on table trip_messages to service_role;
grant usage, select on sequence trip_messages_id_seq to service_role;

-- Enable Supabase Realtime publication for trip_messages (idempotent)
do $$
begin
  alter publication supabase_realtime add table trip_messages;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

-- 3. Private storage bucket for trip media (50 MB max per object)
insert into storage.buckets (id, name, public, file_size_limit)
values ('trip-memories', 'trip-memories', false, 52428800)
on conflict (id) do update set public = false, file_size_limit = 52428800;
