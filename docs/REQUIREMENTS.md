# TripSplit Requirements Traceability Matrix

| ID | Requirement | Status | Verification / Proof |
|---|---|---|---|
| **R1** | Create trip with name, origin, destination, start/end dates, base currency | PENDING | `app/page.tsx`, `lib/server/actions.ts` (`createTrip`) |
| **R2** | Invite via shareable link AND join code (copy buttons + WhatsApp share) | PENDING | `components/ShareCard.tsx`, `app/join/[code]/page.tsx` |
| **R3** | Anyone can join ongoing trip; server records join date/time | PENDING | `lib/server/actions.ts` (`joinTrip`) |
| **R4** | Mark left/inactive from chosen point; not charged later; reactivation possible | PENDING | `lib/server/actions.ts` (`updateMember`), `components/MembersTab.tsx` |
| **R5** | Two roles (Admin, Member); prevent removing/demoting last admin | PENDING | `lib/server/actions.ts` (`updateMember`, `removeMember`) |
| **R6** | Multiple users see same data without manual reload (polling / live sync) | PENDING | `components/useTrip.ts` (3s polling + focus/online refetch) |
| **R7** | Origin, destination and any number of intermediate stops | PENDING | `supabase/schema.sql`, `components/RouteTab.tsx` |
| **R8** | Add, remove, edit, reorder stops; insert between two stops ("+" on every leg) | PENDING | `ts_insert_stop`, `ts_move_stop`, `components/RouteTab.tsx` |
| **R9** | Travel mode per leg (car/cab, bus, train, flight, bike, walk); mid-insert inherits mode | PENDING | `ts_insert_stop`, `components/RouteTab.tsx` |
| **R10** | Each stop has planned arrival/departure date-time, duration of stay, notes | PENDING | `components/StopSheet.tsx`, `lib/server/actions.ts` |
| **R11** | Route is shared; every change visible to all members | PENDING | `components/useTrip.ts`, `lib/server/state.ts` |
| **R12** | Expense fields: title, amount, category, date, one payer, split participants | PENDING | `components/ExpenseSheet.tsx`, `lib/server/actions.ts` |
| **R13** | Split types: Equal and Exact (must sum to total, else clear error) | PENDING | `lib/finance/money.ts`, `components/ExpenseSheet.tsx` |
| **R14** | Late-joiner & early-leaver eligibility; Admin override badge | PENDING | `lib/finance/eligibility.ts`, `components/ExpenseSheet.tsx` |
| **R15** | Fixed/pre-booked costs entered up front with explicit participant list | PENDING | `expenses.is_fixed`, `components/ExpenseSheet.tsx` |
| **R16** | Rounding: shares always sum exactly to total (largest-remainder, stable order) | PENDING | `lib/finance/money.ts` (`splitEqual`), `tests/finance.test.ts` |
| **R17** | Server-side validation re-checks eligibility, share sums, and payer | PENDING | `lib/server/actions.ts` (`saveExpense`), `ts_save_expense` |
| **R18** | Running net balance per person (paid, consumed, net) + "who owes whom right now" | PENDING | `lib/finance/balances.ts`, `components/BalancesTab.tsx` |
| **R19** | Total trip cost and per-person spend | PENDING | `lib/analysis.ts`, `components/SummaryTab.tsx` |
| **R20** | Category-wise breakdown with chart | PENDING | `components/SummaryTab.tsx` |
| **R21** | Day-wise spending trend chart (zero-filled days) | PENDING | `lib/analysis.ts`, `tests/format.test.ts`, `components/SummaryTab.tsx` |
| **R22** | Paid vs actually consumed per person | PENDING | `components/SummaryTab.tsx` |
| **R23** | Minimum-transaction settlement plan; Admin close/reopen locks expenses and route | PENDING | `lib/finance/settlement.ts`, `lib/server/actions.ts`, `components/SummaryTab.tsx` |
| **R24** | Modern, clean, consistent design system | PENDING | `app/layout.tsx`, `components/ui.tsx` |
| **R25** | Fully responsive mobile-first; no horizontal scroll at 360px; touch targets >= 40px | PENDING | Browser verification at 360px/390px and 1280px |
| **R26** | Meaningful loading, empty, and error states on every screen/list/action | PENDING | Manual + Playwright failure simulations |
| **R27** | Quick expense entry & route editing | PENDING | `components/ExpenseSheet.tsx`, `components/RouteTab.tsx` |
| **R28** | Live on public URL (Vercel) with GitHub repo linked; reachable with no sign-up | PENDING | Deployed URL + Playwright production run |
| **E1** | Person joins mid-trip: not charged for earlier expenses unless explicitly included | PENDING | `tests/finance.test.ts` + Playwright E2E |
| **E2** | Person leaves early: not charged for expenses after exit | PENDING | `tests/finance.test.ts` + Playwright E2E |
| **E3** | Expense split among only some people: only those affected | PENDING | `tests/finance.test.ts` + Playwright E2E |
| **E4** | Payer also in split: own share not counted as owed to themselves | PENDING | `tests/finance.test.ts` + Playwright E2E |
| **E5** | Odd amounts divide evenly without penny loss (e.g. 1000.00 / 3) | PENDING | `tests/finance.test.ts` + Playwright E2E |
| **E6** | Circular debts A->B->C->A collapse in final settlement | PENDING | `tests/finance.test.ts` + Playwright E2E |
| **E7** | Simultaneous edits: optimistic locking, atomic RPCs, conflict preserves input | PENDING | Playwright 2-context concurrent edit test |
| **E8** | New stop inserted between two existing stops updates order for everyone | PENDING | Playwright 2-context route test |
| **E9** | Travel mode changed between two stops saved and shown for everyone | PENDING | Playwright 2-context mode test |
| **T1** | Free stack + persistent database | PENDING | Next.js + Vercel + Supabase Postgres |
| **T2** | No keys in repo; `.env.example` provided; secret scan clean | PENDING | `.env.example`, `.gitignore`, `git log -p` scan |
| **T3** | Deterministic expense/settlement code, never LLM output | PENDING | `lib/finance/*` |
| **T4** | External API failures handled gracefully | PENDING | `/api/geocode`, `suggest` action |
| **T5** | Deployment alive + health endpoint verified after final push | PENDING | `/api/health` + live URL check |
| **T6** | Pre-filled demo trip reachable in one click without login | PENDING | `lib/server/demo.ts`, `app/page.tsx` |
| **T7** | Open-source libraries, boilerplate, and AI assistance declared in README | PENDING | `README.md` |
| **T8** | All extras work on deployed site and are listed in README | PENDING | `README.md` + live site verification |
