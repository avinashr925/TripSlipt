# TripSplit

Collaborative group trip planner: multi-stop routes with travel modes, shared expense tracking with late-joiner and early-leaver logic, live balances, a private location-aware **Trip Memories** journal, real-time **Trip Chat**, a **Gemini Trip Intelligence Assistant**, and end-of-trip analysis with a minimised settlement plan.

Built on the GDG IIT Patna × Hack2Skill TripSplit foundation and upgraded for production multi-user collaboration.

- **Live app:** https://trip-slipt.vercel.app/ (click **"Try the Rajasthan demo trip"**, no sign-up)
- **GitHub repo:** https://github.com/avinashr925/TripSlipt
- **Requirements traceability:** [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md)
- **2-minute demo script:** [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md)

---

## Features

### Core Trip & Expense Workflows
- **Trip & group management:** Create trips with name, origin, destination, dates, and currency (`INR`, `USD`, `EUR`, `GBP`, `AED`, `SGD`, `THB`). Invite via shareable `/join/CODE` link or 6-character join code, with copy and WhatsApp share actions.
- **Roles & membership lifecycle:** Admin and Member roles. Server records exact `joined_at` timestamps when joining ongoing trips. Admins can mark members as left from a chosen time, reactivate them, promote/demote roles, correct join times, and remove unused members (never the last admin).
- **Multi-stop route planning:** Origin, destination, and unlimited intermediate stops. Add, edit, delete, reorder (up/down), and **insert a stop between any two legs** ("stop here" button). Per-leg travel modes (`car_cab`, `bus`, `train`, `flight`, `bike`, `walk`), arrival/departure times, stay duration, notes, and Leaflet + OpenStreetMap visualization.
- **Expense management:** Title, amount, category (`stay`, `food`, `transport`, `activities`, `shopping`, `other`), date/time, payer, Equal or Exact split, pre-booked/planned flag, optimistic locking (`version`), and soft delete.
- **Balances & settlement:** Running paid/consumed/net balances, "who owes whom right now", circular debt collapse, minimum-transaction settlement plan, category donut, zero-filled day-wise spending bars, paid-vs-consumed breakdown, UPI deep links, WhatsApp summary share, Print/PDF, and CSV export. Admin can close/reopen trips (enforced on server).

### Signature Feature A — Trip Memories
- **Shared digital travel journal:** Dedicated **Memories** tab inside every trip (open or closed).
- **Photos & videos:** Multi-file upload (photos up to 15 MB, videos up to 50 MB), mobile camera/gallery selection, client-side thumbnail generation for fast gallery/timeline loading, real per-file upload progress bars, and retry on failed uploads.
- **Location-aware filtering:** Associate each photo or video with any route stop (e.g. Delhi, Jaipur, Pushkar, Udaipur) and filter memories by stop with per-stop counts.
- **Timeline & Gallery views:** Chronological day-grouped journal timeline and responsive grid gallery, plus a keyboard-accessible Lightbox viewer with image zoom-fit, HTML5 video playback, caption/stop editing, pagination, and uploader/admin delete authorization.
- **Private storage security:** Stored in a private Supabase Storage bucket (`trip-memories`) with short-lived signed upload and signed read URLs issued strictly after server-side trip membership verification.

### Signature Feature B — Trip Chat
- **Persistent group chat:** Dedicated **Chat** tab for every trip with sender avatar, name, timestamps, pagination ("Load earlier messages"), auto-scroll, and "New messages" jump control.
- **Real-time synchronization:** Server-Sent Events (`/api/chat/stream`) backed by Supabase Realtime (`postgres_changes` on `trip_messages`) with automatic reconnection and polling catch-up fallback so messages stay synchronized without exposing database credentials to the browser.
- **Trip-aware system updates:** Automatic system messages in chat when a member joins or leaves, a stop is added/updated/removed, an expense is added/edited, a memory is shared, or a trip is closed/reopened — with clickable tab shortcuts.

### Gemini Trip Intelligence Assistant
- **Per-stop travel guide & trip-wide Q&A:** Powered server-side by Google Gemini (`GEMINI_API_KEY`, default `gemini-3.5-flash-lite` with automatic model fallback on transient `404`/`429`/`503`).
- **Contextual guidance:** Recommends nearby destinations/places, local food, group activities, realistic visit durations, quieter alternatives, daily itinerary steps, route/travel-mode improvements, and answers custom traveler questions grounded in the trip's route and dates.
- **Cached & resilient:** Per-stop guides are cached in `stops.suggestions` JSONB with a manual Refresh button; strict JSON parsing and plain-text markdown sanitization (no stray asterisks); meaningful error feedback when API is unconfigured or unavailable. Never used in financial math.

---

## Tech Stack & Architecture

- **Frontend:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, `lucide-react`, Recharts, Leaflet / `react-leaflet`
- **Backend & Database:** Next.js Route Handlers, Supabase PostgreSQL + Supabase Storage + Supabase Realtime (`@supabase/supabase-js` via server-only `SUPABASE_SERVICE_ROLE_KEY`)
- **AI:** Google Gemini API (`generativelanguage.googleapis.com/v1beta`, server-only)
- **Testing:** Vitest (unit, golden, property, validation, AI, memories & chat tests) + Playwright (multi-context mobile & desktop E2E)
- **Hosting:** Vercel

### Architecture & Security Design
- **Zero direct browser-to-Supabase access:** All reads, writes, signed URL generation, and real-time streams go through Next.js API routes (`/api/*`) using `SUPABASE_SERVICE_ROLE_KEY`.
- **Row-Level Security:** RLS is enabled on all tables (`trips`, `members`, `stops`, `expenses`, `expense_shares`, `activity_log`, `trip_memories`, `trip_messages`) with zero public `anon` or `authenticated` policies.
- **Session & authorization:** Guest identity uses an `httpOnly`, `sameSite=lax` cookie (`ts_uid`). Every trip endpoint validates `requireMember(tripId, uid)` (and `requireAdmin` where required), preventing cross-trip reads, uploads, chats, or unauthorized deletions.
- **Storage path isolation:** Upload paths are server-generated under `${tripId}/${memberId}/...` and strictly verified on commit to prevent path traversal or cross-trip access.

### Expense Splitting & Late-Joiner Logic
- **Integer minor units (paise):** All money math in `lib/finance/*` uses integer minor units (`bigint` in Postgres, safe integers in TypeScript) — never floating-point arithmetic or LLMs.
- **Equal split (largest-remainder):** `base = floor(total / n)`; leftover paise are distributed 1 each to participants in deterministic sorted-ID order so shares always sum exactly to the expense total.
- **Exact split:** Server rejects any split whose integer shares do not sum to `amountMinor`.
- **Late-joiner / early-leaver rule:** A member is eligible for an expense iff `joined_at <= expense_date` and (`left_at` is null or `expense_date < left_at`). Ineligible members are greyed out in the UI and rejected by the server unless an Admin explicitly includes them (`admin_override`).
- **Circular debt simplification & minimum transfers:** Computed strictly from net balances (`paid - consumed`), collapsing circular debts automatically. Uses bitmask DP (`<= 16` non-zero members) to partition into maximum independent zero-sum groups, then greedy settlement inside each group.

---

## Local Setup & Migrations

### 1. Install dependencies
```bash
npm install
```

### 2. Supabase Database & Storage Setup
- **Fresh database:** Open Supabase Dashboard → **SQL Editor** → paste and run [supabase/schema.sql](supabase/schema.sql).
- **Existing database (upgrade for Memories & Chat):** Open Supabase Dashboard → **SQL Editor** → paste and run [supabase/migrations/20261207_memories_and_chat.sql](supabase/migrations/20261207_memories_and_chat.sql). This safely preserves all existing data, creates `trip_memories` and `trip_messages`, enables Realtime on `trip_messages`, and ensures the private `trip-memories` storage bucket exists (50 MB max object size, `public = false`).

### 3. Environment Variables
Copy `.env.example` to `.env.local` and configure:

| Variable | Required | Scope | Purpose |
|---|---|---|---|
| `SUPABASE_URL` | Yes | Server only | Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | Server only | Supabase service-role key (never prefix with `NEXT_PUBLIC_`, never commit) |
| `GEMINI_API_KEY` | Optional | Server only | Enables Gemini Trip Intelligence Assistant |
| `GEMINI_MODEL` | Optional | Server only | Defaults to `gemini-3.5-flash-lite` (with automatic fallback) |

### 4. Run locally
```bash
npm run dev
```
Open `http://localhost:3000`.

---

## Testing

```bash
# Unit, finance golden/property, validation, AI, memories & chat tests
npm test

# TypeScript & ESLint checks
npx tsc --noEmit && npm run lint

# Production build
npm run build

# Playwright E2E (start app on port 3000 first, or set PLAYWRIGHT_BASE_URL)
npm run test:e2e
```

---

## Deployment (Vercel)

1. Connect the GitHub repository (`avinashr925/TripSlipt`) to Vercel.
2. In Vercel **Project Settings → Environment Variables** (Production & Preview), configure:
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `GEMINI_API_KEY`
   - `GEMINI_MODEL` = `gemini-3.5-flash-lite` (optional; if previously set to `gemini-2.5-flash`, update or remove it)
3. Ensure [supabase/migrations/20261207_memories_and_chat.sql](supabase/migrations/20261207_memories_and_chat.sql) has been executed in Supabase SQL Editor.
4. Redeploy and verify `GET /api/health` returns `200 {"ok":true,"db":"connected"}`.

---

## Screenshots

| Landing (Desktop) | Route (390px mobile) | Route Map (Leaflet) |
|---|---|---|
| ![Landing](docs/screenshots/landing-desktop.png) | ![Route mobile](docs/screenshots/route-mobile.png) | ![Route map](docs/screenshots/map-mobile.png) |

| Gemini Trip Assistant (Desktop) | Trip Memories (390px mobile) | Trip Chat (Desktop) |
|---|---|---|
| ![Gemini AI](docs/screenshots/gemini-ai-desktop.png) | ![Memories mobile](docs/screenshots/memories-mobile.png) | ![Chat desktop](docs/screenshots/chat-desktop.png) |

| Late-joiner guard (Expense Sheet) | Live Balances (390px) | Settlement Plan (Desktop) |
|---|---|---|
| ![Expense sheet](docs/screenshots/expense-late-joiner.png) | ![Balances](docs/screenshots/balances-mobile.png) | ![Settlement](docs/screenshots/settlement-desktop.png) |

| Analysis Charts (Desktop) |
|---|
| ![Charts](docs/screenshots/charts-desktop.png) |

---

## Known Limitations & Acknowledgements

- **Guest cookie session:** Uses a passwordless `httpOnly` browser cookie (`ts_uid`) so evaluators and travelers can collaborate immediately without sign-up; clearing site cookies starts a fresh guest identity.
- **Serverless SSE window:** On serverless hosts (Vercel), `/api/chat/stream` cycles gracefully every ~50s and automatically reconnects with `afterId` catch-up and a 4s polling fallback.
- **Open-source stack:** Next.js, React, Tailwind CSS, `lucide-react`, Recharts, Leaflet / `react-leaflet`, `@supabase/supabase-js`, Vitest, and Playwright. Built with AI-assisted code review and testing.
