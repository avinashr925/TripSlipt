# TripSplit Requirements Traceability Matrix

Verified against local production build and live deployment `https://trip-slipt.vercel.app/` using Vitest (`35/35`), Playwright E2E (`6/6` multi-context tests covering E1–E9, Gemini AI, Trip Memories, and Trip Chat), and browser inspection at `360px`/`390px` and `1280px`.

| ID | Requirement | Status | Verification / Proof |
|---|---|---|---|
| **R1** | Create trip with name, origin, destination, start/end dates, base currency | PASS | `app/page.tsx`, `lib/server/actions.ts` (`createTrip`); Playwright Test 3 & Test 4 on live URL |
| **R2** | Invite via shareable link AND join code (copy buttons + WhatsApp share) | PASS | `components/ShareCard.tsx`, `app/join/[code]/page.tsx`; Browser check & Playwright Test 3 |
| **R3** | Anyone can join ongoing trip; server records join date/time | PASS | `lib/server/actions.ts` (`joinTrip`); Playwright Test 3 (`Riya`, `Neha` join via `/join/CODE`) |
| **R4** | Mark left/inactive from chosen point; not charged later; reactivation possible | PASS | `lib/server/actions.ts` (`updateMember`), `components/MembersTab.tsx`; Playwright Test 3 (`E2` + `Mark active again`) |
| **R5** | Two roles (Admin, Member); prevent removing/demoting last admin | PASS | `lib/server/actions.ts` (`otherAdminExists`, `removeMember`), `supabase/schema.sql` (`on delete set null`); Browser Manage sheet check |
| **R6** | Multiple users see same data without manual reload (polling / live sync) | PASS | `components/useTrip.ts` (3s poll + focus/online refetch); Playwright Test 3 (`Aman` edits synced to `Riya` without reload) |
| **R7** | Origin, destination and any number of intermediate stops | PASS | `supabase/schema.sql`, `components/RouteTab.tsx`; Demo trip & Playwright Test 3 |
| **R8** | Add, remove, edit, reorder stops; insert between two stops ("+" on every leg) | PASS | `ts_insert_stop`, `ts_move_stop`, `components/RouteTab.tsx`; Playwright Test 3 (`Jaipur`, mid-insert `Ajmer`) |
| **R9** | Travel mode per leg (car/cab, bus, train, flight, bike, walk); mid-insert inherits mode | PASS | `ts_insert_stop`, `components/RouteTab.tsx`; Playwright Test 3 (`Delhi -> Jaipur` changed to `Train`) |
| **R10** | Each stop has planned arrival/departure date-time, duration of stay, notes | PASS | `components/StopSheet.tsx`, `lib/server/actions.ts`; Demo trip & Browser StopSheet check |
| **R11** | Route is shared; every change visible to all members | PASS | `components/useTrip.ts`, `lib/server/state.ts`; Playwright Test 3 (`Riya` sees `Delhi -> Jaipur -> Ajmer -> Udaipur`) |
| **R12** | Expense fields: title, amount, category, date, one payer, split participants | PASS | `components/ExpenseSheet.tsx`, `lib/server/actions.ts`; Playwright Test 3 & Browser check |
| **R13** | Split types: Equal and Exact (must sum to total, else clear error) | PASS | `lib/finance/money.ts`, `components/ExpenseSheet.tsx`; `tests/finance.test.ts` + Playwright Test 3 (`Left to assign` error) |
| **R14** | Late-joiner & early-leaver eligibility; Admin override badge | PASS | `lib/finance/eligibility.ts`, `components/ExpenseSheet.tsx`; `tests/finance.test.ts` + Playwright Test 3 & Browser check |
| **R15** | Fixed/pre-booked costs entered up front with explicit participant list | PASS | `expenses.is_fixed`, `components/ExpenseSheet.tsx`, `lib/server/demo.ts`; Demo trip `Jaipur hotel (2 nights)` |
| **R16** | Rounding: shares always sum exactly to total (largest-remainder, stable order) | PASS | `lib/finance/money.ts` (`splitEqual`), `tests/finance.test.ts` (17 tests) + Playwright Test 3 (`333.34 / 333.33 / 333.33`) |
| **R17** | Server-side validation re-checks eligibility, share sums, and payer | PASS | `lib/server/actions.ts` (`saveExpense`), `ts_save_expense`, `tests/validate.test.ts` |
| **R18** | Running net balance per person (paid, consumed, net) + "who owes whom right now" | PASS | `lib/finance/balances.ts`, `components/BalancesTab.tsx`; Browser Balances tab check |
| **R19** | Total trip cost and per-person spend | PASS | `lib/analysis.ts`, `components/SummaryTab.tsx`; Browser Summary tab check |
| **R20** | Category-wise breakdown with chart | PASS | `components/SummaryTab.tsx` (Recharts `PieChart`); Browser & Playwright Test 1 |
| **R21** | Day-wise spending trend chart (zero-filled days) | PASS | `lib/analysis.ts`, `tests/format.test.ts`, `components/SummaryTab.tsx`; Playwright Test 1 & Browser check |
| **R22** | Paid vs actually consumed per person | PASS | `components/SummaryTab.tsx` (Recharts `BarChart` + breakdown table); Browser check |
| **R23** | Minimum-transaction settlement plan; Admin close/reopen locks expenses and route | PASS | `lib/finance/settlement.ts`, `lib/server/actions.ts` (`assertOpen`), `components/SummaryTab.tsx`; Playwright Test 3 (`409` on closed trip) & Browser Close/Reopen |
| **R24** | Modern, clean, consistent design system | PASS | `app/layout.tsx`, `components/ui.tsx`; Browser visual inspection across all tabs |
| **R25** | Fully responsive mobile-first; no horizontal scroll at 360px; touch targets >= 40px | PASS | `components/ui.tsx`, `RouteTab.tsx`, `ExpenseSheet.tsx`; Playwright Test 1 (`360px`/`390px`/`1280px`) & Browser check |
| **R26** | Meaningful loading, empty, and error states on every screen/list/action | PASS | `Spinner`, `Empty`, `ErrorBox`; Playwright Test 2 (`/join/NOPE99`, invalid trip) & Browser checks |
| **R27** | Quick expense entry & route editing | PASS | `components/ExpenseSheet.tsx`, `components/RouteTab.tsx`; Browser walkthrough |
| **R28** | Live on public URL (Vercel) with GitHub repo linked; reachable with no sign-up | PASS | Live at `https://trip-slipt.vercel.app/`, repo `https://github.com/avinashr925/TripSlipt` |
| **E1** | Person joins mid-trip: not charged for earlier expenses unless explicitly included | PASS | `tests/finance.test.ts` + Playwright Test 3 (`Neha` excluded from Day 2 dinner) |
| **E2** | Person leaves early: not charged for expenses after exit | PASS | `tests/finance.test.ts` + Playwright Test 3 (`Riya` excluded after `leftAt`) |
| **E3** | Expense split among only some people: only those affected | PASS | `tests/finance.test.ts` + Playwright Test 3 (`Museum Aman+Neha` excludes `Riya`) |
| **E4** | Payer also in split: own share not counted as owed to themselves | PASS | `tests/finance.test.ts` (`balances`) + Playwright Test 3 & 1 |
| **E5** | Odd amounts divide evenly without penny loss (e.g. 1000.00 / 3) | PASS | `tests/finance.test.ts` + Playwright Test 3 (`333.34`, `333.33`, `333.33`) |
| **E6** | Circular debts A->B->C->A collapse in final settlement | PASS | `tests/finance.test.ts` + Playwright Test 4 (`Everyone is settled`) |
| **E7** | Simultaneous edits: optimistic locking, atomic RPCs, conflict preserves input | PASS | `patchStop`, `ts_save_expense`, `StopSheet.tsx`, `ExpenseSheet.tsx`; Playwright Test 3 (409 conflict keeps `Riya preserved note`) |
| **E8** | New stop inserted between two existing stops updates order for everyone | PASS | `ts_insert_stop`; Playwright Test 3 (`Delhi -> Jaipur -> Ajmer -> Udaipur` synced to `Riya`) |
| **E9** | Travel mode changed between two stops saved and shown for everyone | PASS | `updateStop` field-level update; Playwright Test 3 (`Train` synced to `Riya`) |
| **T1** | Free stack + persistent database | PASS | Next.js + Vercel + Supabase Postgres |
| **T2** | No keys in repo; `.env.example` provided; secret scan clean | PASS | `.env.example`, `.gitignore`, `git log -p` secret scan clean |
| **T3** | Deterministic expense/settlement code, never LLM output | PASS | `lib/finance/*` (0 LLM calls in calculations) |
| **T4** | External API failures handled gracefully | PASS | `/api/geocode` (`degraded: true`), `suggest` (`502`/`503` friendly message, automatic Gemini fallback models) |
| **T5** | Deployment alive + health endpoint verified after final push | PASS | `GET /api/health` returns `200 { ok: true, db: "connected" }` |
| **T6** | Pre-filled demo trip reachable in one click without login | PASS | `lib/server/demo.ts`, `app/page.tsx`; Playwright Test 1 & Browser check |
| **T7** | Open-source libraries, boilerplate, and AI assistance declared in README | PASS | `README.md` |
| **T8** | All extras work on deployed site and are listed in README | PASS | `README.md` + live site verification |
| **S1** | Signature Feature A: Trip Memories (photos/videos, private bucket, signed URLs, stop filter, timeline/gallery, lightbox, refresh persistence) | PASS | `supabase/migrations/20261207_memories_and_chat.sql`, `lib/server/memories.ts`, `app/api/memories/*`, `components/MemoriesTab.tsx`; Playwright Test 5 (real PNG + WebM playback + reload persistence + 403 guards) |
| **S2** | Signature Feature B: Trip Chat (persistent, realtime SSE + fallback, system activity messages, pagination) | PASS | `supabase/migrations/20261207_memories_and_chat.sql`, `lib/server/chat.ts`, `app/api/chat/*`, `components/ChatTab.tsx`; Playwright Test 6 (multi-user sync + 42-msg pagination + 403 guards) |
| **AI1** | Repaired Gemini integration & upgraded Trip Intelligence Assistant (per-stop guides + trip-wide Q&A) | PASS | `lib/server/gemini.ts` (`generateStopIntelligence`, `answerTripQuestion`), `components/RouteTab.tsx`, `tests/gemini.test.ts` (`35/35`) & Playwright Test 1 |
