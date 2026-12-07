# TripSplit

Collaborative group trip planner: multi-stop routes with travel modes, shared expense tracking with late-joiner / early-leaver logic, live balances, and an end-of-trip analysis with a minimised settlement plan.

Built solo for the GDG IIT Patna x Hack2Skill 1-day hackathon.

- **Live app:** https://trip-slipt.vercel.app/ (click **"Try the Rajasthan demo trip"**, no sign-up)
- **GitHub repo:** https://github.com/avinashr925/TripSlipt
- **Requirements traceability:** [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md)
- **2-minute demo script:** [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md)

## Features

**Core**
- Create a trip (name, origin, destination, dates, currency). Invite via link `/join/CODE` or a 6-character code, with copy buttons and a WhatsApp share button.
- Roles: Admin (members, settings, overrides, close/reopen) and Member. Admin can mark someone left from a chosen time, reactivate them, promote/demote, correct join times, and remove unused members (never the last admin).
- Route: origin, destination, any number of stops. Add, edit, delete, reorder (up/down), **insert a stop between any two stops** ("stop here" button on every leg). Travel mode per leg (car/cab, bus, train, flight, bike, walk). Arrival/departure, stay duration, notes.
- Expenses: title, amount, category, date, one payer, split Equal or Exact. Pre-booked "planned costs". Edit/delete (soft delete) with optimistic locking.
- Live balances (paid, consumed, net) and "who owes whom right now".
- Close trip: locks expenses, route, and membership on the server and shows total and per-person spend, category donut, zero-filled day-wise bars, paid vs consumed chart/table, and minimised settlement. Admin can reopen.
- Multi-user sync by polling every 3 s plus on tab focus and reconnect.

**Extras (verified on the deployed site)**
- One-click **Rajasthan demo trip** reproducing the problem statement's scenario.
- **Route map** (Leaflet + OpenStreetMap), legs colour-coded by travel mode; place search via Nominatim with graceful fallback.
- **UPI pay links**, **WhatsApp settlement share**, print/PDF view, CSV export, activity feed, offline/reconnect banner.
- **AI suggestions per stop** (optional, cached, server-side via Gemini when `GEMINI_API_KEY` is configured; falls back gracefully with a friendly message when unconfigured or unavailable, with zero impact on core flows or calculations).

## Tech stack & libraries

- **Framework:** Next.js 16 (App Router), React 19, TypeScript (scaffolded with `create-next-app`)
- **Styling & Icons:** Tailwind CSS v4, `lucide-react`
- **Database:** Supabase Postgres (`@supabase/supabase-js`, server-side service-role access only, RLS enabled with zero public policies)
- **Charts & Maps:** Recharts, Leaflet, `react-leaflet` (OpenStreetMap + Nominatim)
- **Testing:** Vitest (unit, golden, and property tests), Playwright (`@playwright/test` multi-context E2E)
- **Hosting:** Vercel

## Setup

1. `npm install`
2. Create a Supabase project, open **SQL Editor**, paste and run `supabase/schema.sql`.
3. Copy `.env.example` to `.env.local`, fill in `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` (Supabase Settings -> API). Optionally add `GEMINI_API_KEY`.
4. `npm run dev` then open http://localhost:3000. `npm test` runs the unit tests and `npm run test:e2e` runs the Playwright suite.

### Environment variables

| Name | Required | Purpose |
|---|---|---|
| `SUPABASE_URL` | yes | Supabase project URL (server only) |
| `SUPABASE_SERVICE_ROLE_KEY` | yes | Server-only key. Never prefix with `NEXT_PUBLIC_`, never commit |
| `GEMINI_API_KEY` | no | Enables optional AI stop suggestions |
| `GEMINI_MODEL` | no | Defaults to `gemini-2.5-flash` |

## How it works

**Security model.** The browser never talks to Supabase. All reads and writes go through Next.js route handlers using the service-role key. RLS is enabled with no public policies, so the public anon key can access nothing. Identity is a random guest id in an `httpOnly` cookie; membership and admin checks run on the server for every action.

**Money.** Everything is integer paise (`lib/finance`): pure deterministic TypeScript, no floats, and no LLM involvement, covered by golden and property tests in `tests/`.

**Equal split.** Largest-remainder: `base = floor(total / n)`; leftover paise go one each to participants in stable sorted-id order, so shares always sum exactly to the total. Exact splits are rejected unless they sum to the total.

**Late joiner / early leaver rule.** A member is eligible for an expense iff `joined_at <= expense_date` and (`left_at` is null or `expense_date < left_at`). `joined_at` is recorded by the server when someone joins (the trip creator counts from day 1). The expense form greys out ineligible people and the server re-checks. Only an Admin can include an ineligible person explicitly; this is stored per share as `admin_override` and shown as a badge.

**Balances and settlement (Golden example).** `net = paid - own share`, so a payer inside the split is never owed their own share. Nets always sum to exactly 0 (asserted). Settlement uses nets only, so circular debts (`A -> B -> C -> A`) cancel. People with a non-zero balance are partitioned into the maximum number of independent zero-sum groups (bitmask DP, up to 16 people) and each group is settled greedily (largest creditor against largest debtor).
In the Rajasthan golden scenario (Jaipur hotel ₹9,000 paid by Aman for 3; Day 2 dinner ₹2,400 paid by Riya for 3; Day 4 Neha joins; scooter ₹1,200 paid by Karan for 4), nets are Aman `+₹4,900`, Riya `-₹1,700`, Karan `-₹2,900`, Neha `-₹300`, settling in **3 transfers**: Karan → Aman ₹2,900, Riya → Aman ₹1,700, Neha → Aman ₹300.

**Concurrency.** An expense and its shares are written in one Postgres transaction (`ts_save_expense`) that locks the trip row. Rows carry a `version`; saving with a stale version returns a `409` conflict and the user's input is preserved until they choose to reload. Stop insert/move run in `ts_insert_stop` / `ts_move_stop` using fractional `numeric` positions under the same lock, so simultaneous inserts never corrupt order. Travel-mode changes are field-level updates so they never overwrite edits to other fields. Closing the trip locks expenses, route, and membership on the server.

**Known limits.** Sync is polling (3 s), not websockets. Day buckets use IST. Amounts assume 2-decimal currencies. No API rate limiting.

## AI assistance

AI coding assistance (Google Antigravity / Gemini) was used as a pair engineer for codebase auditing, server/UI bug fixes, Playwright E2E test authoring, and documentation. All financial calculations are 100% deterministic TypeScript verified by Vitest tests with no LLM in any calculation path.

## Screenshots

| Route (390px mobile) | Route Map (Leaflet) | Late-joiner guard (Expense Sheet) |
|---|---|---|
| ![Route mobile](docs/screenshots/route-mobile.png) | ![Route map](docs/screenshots/map-mobile.png) | ![Expense sheet](docs/screenshots/expense-late-joiner.png) |

| Live Balances (390px) | Settlement Plan (Desktop) | Analysis Charts (Desktop) |
|---|---|---|
| ![Balances](docs/screenshots/balances-mobile.png) | ![Settlement](docs/screenshots/settlement-desktop.png) | ![Charts](docs/screenshots/charts-desktop.png) |
