# TripSplit

Collaborative group trip planner: multi-stop routes with travel modes, shared expense tracking with late-joiner / early-leaver logic, live balances, and an end-of-trip analysis with a minimised settlement plan.

Built solo for the GDG IIT Patna x Hack2Skill 1-day hackathon.

- **Live demo:** _add your Vercel URL_ (click "Try the Rajasthan demo trip", no sign-up)
- **Demo video:** _add link_

## Features

**Core**
- Create a trip (name, origin, destination, dates, currency). Invite via link `/join/CODE` or a 6-character code, with a WhatsApp share button.
- Roles: Admin (members, settings, overrides, close/reopen) and Member. Admin can mark someone left from a chosen time, promote/demote, correct join times, remove (only if they have no expenses).
- Route: origin, destination, any number of stops. Add, edit, delete, reorder (up/down), **insert a stop between any two stops** ("stop here" button on every leg). Travel mode per leg (car/cab, bus, train, flight, bike, walk). Arrival/departure, stay duration, notes.
- Expenses: title, amount, category, date, one payer, split Equal or Exact. Pre-booked "planned costs". Edit/delete (soft delete) with optimistic locking.
- Live balances (paid, consumed, net) and "who owes whom right now".
- Close trip: total and per-person spend, category donut, day-wise bars, paid vs consumed, minimised settlement.
- Multi-user sync by polling every 3 s plus on tab focus.

**Extras (all work on the deployed site)**
- One-click **demo trip** reproducing the problem statement's Rajasthan scenario.
- **Route map** (Leaflet + OpenStreetMap), legs colour-coded by travel mode; place search via Nominatim with graceful fallback.
- **AI suggestions per stop** (places, food, travel tip) via Gemini. Optional, cached, suggestions only. The app works without a key.
- **UPI pay links**, **WhatsApp settlement share**, print/PDF view, CSV export, activity feed, offline/reconnect banner.

## Tech stack

Next.js (App Router) + TypeScript, Tailwind CSS, Supabase Postgres (server-side access only), Recharts, Leaflet / react-leaflet, lucide-react, Vitest. Deployed on Vercel. All libraries are open source and listed in `package.json`; the only boilerplate is `create-next-app`.

## Setup

1. `npm install`
2. Create a Supabase project, open **SQL Editor**, paste and run `supabase/schema.sql`.
3. Copy `.env.example` to `.env.local`, fill in `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` (Supabase Settings -> API). Optionally add `GEMINI_API_KEY`.
4. `npm run dev` then open http://localhost:3000. `npm test` runs the unit tests.

### Environment variables

| Name | Required | Purpose |
|---|---|---|
| `SUPABASE_URL` | yes | Supabase project URL (server only) |
| `SUPABASE_SERVICE_ROLE_KEY` | yes | Server-only key. Never prefix with `NEXT_PUBLIC_`, never commit |
| `GEMINI_API_KEY` | no | Enables AI stop suggestions |
| `GEMINI_MODEL` | no | Defaults to `gemini-2.5-flash` |

## How it works

**Security model.** The browser never talks to Supabase. All reads and writes go through Next.js route handlers using the service-role key. RLS is enabled with no policies, so the public anon key can access nothing. Identity is a random guest id in an httpOnly cookie; membership and admin checks run on the server for every action.

**Money.** Everything is integer paise (`lib/finance`): pure deterministic TypeScript, no LLM involvement, covered by tests in `tests/`.

**Equal split.** Largest-remainder: base = floor(total / n); leftover paise go one each to participants in stable id order, so shares always sum exactly to the total. Exact splits are rejected unless they sum to the total.

**Late joiner / early leaver rule.** A member is eligible for an expense iff `joined_at <= expense_date` and (`left_at` is null or `expense_date < left_at`). `joined_at` is recorded by the server when someone joins (the trip creator counts from day 1). The expense form greys out ineligible people and the server re-checks. Only an Admin can include an ineligible person explicitly; this is stored per share as `admin_override` and shown as a badge.

**Balances and settlement.** net = paid - own share, so a payer inside the split is never owed their own share. Nets always sum to exactly 0 (asserted). Settlement uses nets only, so circular debts (A->B->C->A) cancel. People with a non-zero balance are partitioned into the maximum number of independent zero-sum groups (bitmask DP, up to 16 people) and each group is settled greedily (largest creditor against largest debtor). That gives the true minimum number of transfers; larger groups fall back to plain greedy (at most n-1).

**Concurrency.** An expense and its shares are written in one Postgres transaction (`ts_save_expense`) that locks the trip row. Rows carry a `version`; saving with a stale version returns a conflict and the user's input is kept until they choose to reload. Stop insert/move run in `ts_insert_stop` / `ts_move_stop` using fractional `numeric` positions under the same lock, so simultaneous inserts never corrupt order. Travel-mode changes are field-level updates so they never overwrite someone else's edits to other fields. Closing the trip takes the same lock.

**Known limits.** Sync is polling (3 s), not websockets. Day buckets use IST. Amounts assume 2-decimal currencies. No API rate limiting.

## Screenshots

_Add: route list, map, expense sheet with a greyed-out late joiner, balances, summary charts, settlement._
