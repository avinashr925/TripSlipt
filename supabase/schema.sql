-- TripSplit schema. Run once in Supabase: SQL Editor -> New query -> paste -> Run.
-- All access goes through Next.js server routes using the service-role key.
-- RLS is enabled with NO policies, so the public anon key can read/write nothing.

create extension if not exists pgcrypto;

create table if not exists trips (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  origin text not null,
  destination text not null,
  start_date date not null,
  end_date date not null,
  currency text not null default 'INR',
  join_code text not null unique,
  status text not null default 'open' check (status in ('open','closed')),
  closed_at timestamptz,
  created_by text not null,
  created_at timestamptz not null default now()
);

create table if not exists members (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips(id) on delete cascade,
  user_id text,
  display_name text not null,
  role text not null default 'member' check (role in ('admin','member')),
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  upi_id text,
  created_at timestamptz not null default now(),
  unique (trip_id, user_id)
);
create index if not exists members_user_idx on members(user_id);

create table if not exists stops (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips(id) on delete cascade,
  kind text not null default 'stop' check (kind in ('origin','stop','destination')),
  position numeric not null,
  name text not null,
  lat double precision,
  lng double precision,
  arrival_at timestamptz,
  departure_at timestamptz,
  stay_minutes integer,
  notes text,
  mode_to_next text not null default 'car_cab'
    check (mode_to_next in ('car_cab','bus','train','flight','bike','walk')),
  version integer not null default 1,
  suggestions jsonb,
  updated_at timestamptz not null default now()
);
create index if not exists stops_trip_pos_idx on stops(trip_id, position);

create table if not exists expenses (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips(id) on delete cascade,
  title text not null,
  amount_minor bigint not null check (amount_minor > 0),
  category text not null check (category in ('stay','food','transport','activities','shopping','other')),
  expense_date timestamptz not null,
  paid_by uuid not null references members(id),
  split_type text not null check (split_type in ('equal','exact')),
  is_fixed boolean not null default false,
  created_by uuid references members(id) on delete set null,
  version integer not null default 1,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists expenses_trip_idx on expenses(trip_id, expense_date);
create index if not exists expenses_paid_by_idx on expenses(paid_by);

create table if not exists expense_shares (
  expense_id uuid not null references expenses(id) on delete cascade,
  member_id uuid not null references members(id),
  share_minor bigint not null check (share_minor >= 0),
  admin_override boolean not null default false,
  primary key (expense_id, member_id)
);
create index if not exists expense_shares_member_idx on expense_shares(member_id);

create table if not exists activity_log (
  id bigserial primary key,
  trip_id uuid not null references trips(id) on delete cascade,
  actor_member uuid references members(id) on delete set null,
  text text not null,
  created_at timestamptz not null default now()
);
create index if not exists activity_trip_idx on activity_log(trip_id, id desc);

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

alter table trips enable row level security;
alter table members enable row level security;
alter table stops enable row level security;
alter table expenses enable row level security;
alter table expense_shares enable row level security;
alter table activity_log enable row level security;
alter table trip_memories enable row level security;
alter table trip_messages enable row level security;

-- Insert a stop after p_after (null = right after the origin).
-- Locks the trip row so two simultaneous inserts can never corrupt ordering.
create or replace function ts_insert_stop(
  p_trip uuid, p_after uuid, p_name text, p_lat double precision, p_lng double precision,
  p_arrival timestamptz, p_departure timestamptz, p_stay integer, p_notes text
) returns uuid language plpgsql as $$
declare
  v_status text; a_pos numeric; a_mode text; a_kind text; n_pos numeric; new_id uuid;
begin
  select status into v_status from trips where id = p_trip for update;
  if v_status is null then raise exception 'trip_not_found'; end if;
  if v_status <> 'open' then raise exception 'trip_closed'; end if;

  if p_after is null then
    select position, mode_to_next, kind into a_pos, a_mode, a_kind
      from stops where trip_id = p_trip and kind = 'origin';
  else
    select position, mode_to_next, kind into a_pos, a_mode, a_kind
      from stops where id = p_after and trip_id = p_trip;
  end if;
  if a_pos is null then raise exception 'stop_not_found'; end if;
  if a_kind = 'destination' then raise exception 'cannot_insert_after_destination'; end if;

  select min(position) into n_pos from stops where trip_id = p_trip and position > a_pos;
  if n_pos is null then raise exception 'route_has_no_destination'; end if;

  -- new stop inherits the mode of the leg it splits: A->B and B->C both keep A's old mode
  insert into stops (trip_id, kind, position, name, lat, lng, arrival_at, departure_at, stay_minutes, notes, mode_to_next)
  values (p_trip, 'stop', (a_pos + n_pos) / 2, p_name, p_lat, p_lng, p_arrival, p_departure, p_stay, p_notes, a_mode)
  returning id into new_id;
  return new_id;
end $$;

-- Move an intermediate stop to sit right after p_after (null = right after the origin).
create or replace function ts_move_stop(p_trip uuid, p_stop uuid, p_after uuid)
returns void language plpgsql as $$
declare
  v_status text; v_kind text; a_pos numeric; a_kind text; n_pos numeric;
begin
  select status into v_status from trips where id = p_trip for update;
  if v_status is null then raise exception 'trip_not_found'; end if;
  if v_status <> 'open' then raise exception 'trip_closed'; end if;

  select kind into v_kind from stops where id = p_stop and trip_id = p_trip;
  if v_kind is null then raise exception 'stop_not_found'; end if;
  if v_kind <> 'stop' then raise exception 'cannot_move_endpoint'; end if;
  if p_after = p_stop then return; end if;

  if p_after is null then
    select position, kind into a_pos, a_kind from stops where trip_id = p_trip and kind = 'origin';
  else
    select position, kind into a_pos, a_kind from stops where id = p_after and trip_id = p_trip;
  end if;
  if a_pos is null then raise exception 'stop_not_found'; end if;
  if a_kind = 'destination' then raise exception 'cannot_insert_after_destination'; end if;

  select min(position) into n_pos from stops
    where trip_id = p_trip and position > a_pos and id <> p_stop;
  if n_pos is null then raise exception 'route_has_no_destination'; end if;

  update stops set position = (a_pos + n_pos) / 2, version = version + 1, updated_at = now()
    where id = p_stop;
end $$;

-- Create or update an expense and its shares in ONE transaction.
create or replace function ts_save_expense(p jsonb) returns jsonb language plpgsql as $$
declare
  v_trip uuid := (p->>'trip_id')::uuid;
  v_id uuid := nullif(p->>'expense_id', '')::uuid;
  v_expected integer := nullif(p->>'expected_version', '')::integer;
  v_status text; v_cur integer; v_sum bigint; v_new_version integer := 1;
begin
  select status into v_status from trips where id = v_trip for update;
  if v_status is null then raise exception 'trip_not_found'; end if;
  if v_status <> 'open' then raise exception 'trip_closed'; end if;

  select coalesce(sum((s->>'share_minor')::bigint), 0) into v_sum from jsonb_array_elements(p->'shares') s;
  if v_sum <> (p->>'amount_minor')::bigint then raise exception 'shares_mismatch'; end if;

  if v_id is null then
    insert into expenses (trip_id, title, amount_minor, category, expense_date, paid_by, split_type, is_fixed, created_by)
    values (v_trip, p->>'title', (p->>'amount_minor')::bigint, p->>'category', (p->>'expense_date')::timestamptz,
            (p->>'paid_by')::uuid, p->>'split_type', coalesce((p->>'is_fixed')::boolean, false),
            nullif(p->>'created_by', '')::uuid)
    returning id into v_id;
  else
    select version into v_cur from expenses
      where id = v_id and trip_id = v_trip and deleted_at is null for update;
    if v_cur is null then raise exception 'expense_not_found'; end if;
    if v_expected is not null and v_cur <> v_expected then raise exception 'version_conflict'; end if;
    v_new_version := v_cur + 1;
    update expenses set title = p->>'title', amount_minor = (p->>'amount_minor')::bigint,
      category = p->>'category', expense_date = (p->>'expense_date')::timestamptz,
      paid_by = (p->>'paid_by')::uuid, split_type = p->>'split_type',
      is_fixed = coalesce((p->>'is_fixed')::boolean, false), version = v_new_version, updated_at = now()
      where id = v_id;
    delete from expense_shares where expense_id = v_id;
  end if;

  insert into expense_shares (expense_id, member_id, share_minor, admin_override)
  select v_id, (s->>'member_id')::uuid, (s->>'share_minor')::bigint, coalesce((s->>'admin_override')::boolean, false)
  from jsonb_array_elements(p->'shares') s;

  return jsonb_build_object('id', v_id, 'version', v_new_version);
end $$;

revoke all on all tables in schema public from public, anon, authenticated;
grant all on table trips, members, stops, expenses, expense_shares, activity_log, trip_memories, trip_messages to service_role;
grant usage, select on sequence activity_log_id_seq, trip_messages_id_seq to service_role;

do $$
begin
  alter publication supabase_realtime add table trip_messages;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

insert into storage.buckets (id, name, public, file_size_limit)
values ('trip-memories', 'trip-memories', false, 52428800)
on conflict (id) do update set public = false, file_size_limit = 52428800;

revoke all on function ts_insert_stop(uuid, uuid, text, double precision, double precision, timestamptz, timestamptz, integer, text) from public, anon, authenticated;
revoke all on function ts_move_stop(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function ts_save_expense(jsonb) from public, anon, authenticated;
grant execute on function ts_insert_stop(uuid, uuid, text, double precision, double precision, timestamptz, timestamptz, integer, text) to service_role;
grant execute on function ts_move_stop(uuid, uuid, uuid) to service_role;
grant execute on function ts_save_expense(jsonb) to service_role;
