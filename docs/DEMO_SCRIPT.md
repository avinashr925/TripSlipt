# TripSplit 2-Minute Demo Script

Target runtime: **~1:55** | View: Mobile (390px) or Desktop (1280px) side-by-side with a second browser window for live sync.

## Shot 1 (0:00 - 0:20) — Landing & One-Click Demo Trip
- **Screen**: Open the live Vercel URL (`/`).
- **Action**: Highlight the clean landing page, no login wall. Click **"Try the Rajasthan demo trip"**.
- **Narration**: *"TripSplit is a collaborative group trip planner and expense splitter — no sign-up required. Let's open the pre-filled Rajasthan demo trip, which reproduces the exact 6-day scenario."*

## Shot 2 (0:20 - 0:45) — Route Planning, Mid-Insert & Live Sync
- **Screen**: Trip opens on **Route** tab (`Delhi -> Jaipur -> Ajmer -> Pushkar -> Udaipur`). Open a second browser window side-by-side joined via the invite link.
- **Action**:
  1. Click **"stop here"** on a leg to show inserting a stop between two existing stops (inheriting the leg's travel mode).
  2. Tap a travel-mode pill (e.g. Train -> Bus) and show it appearing automatically in the second window within 3 seconds.
  3. Toggle to **Map** view to show colour-coded Leaflet legs and markers.
- **Narration**: *"Anyone can insert stops on any leg, reorder them, set per-leg travel modes, and see the route on a colour-coded map — synced automatically across all members."*

## Shot 3 (0:45 - 1:15) — Late Joiner Rule, Exact Split & Admin Override
- **Screen**: Switch to **Expenses** tab and tap **+ Expense**.
- **Action**:
  1. Enter amount `1000` and title `Camel safari`. Show **Equal** split (`₹333.34, ₹333.33, ₹333.33` — largest-remainder paise math).
  2. Change the expense date to **Day 2** (before Neha joined on Day 4). Point out **Neha** automatically greying out with *"Joined after this date"* and the Admin override toggle.
  3. Switch briefly to **Exact** to show live sum validation.
- **Narration**: *"All money math uses integer paise — never floats or LLMs. Late joiners like Neha are automatically excluded from earlier expenses unless an Admin explicitly applies an override."*

## Shot 4 (1:15 - 1:35) — Live Balances & People Management
- **Screen**: Switch to **Balances** tab, then **People** tab.
- **Action**:
  1. Show each member's Paid, Share, Net, and *"Who owes whom right now"*.
  2. Open **People** tab, show the invite code, copy link / WhatsApp share, and **Manage** sheet (Admin role, Mark as left, Reactivate).
- **Narration**: *"Balances update live after every expense, and Admins can mark members as left from a chosen time or reactivate them."*

## Shot 5 (1:35 - 1:55) — Close Trip, Analysis Charts & Minimised Settlement
- **Screen**: Switch to **Summary** tab.
- **Action**:
  1. Click **Close trip -> Yes, close trip** (locking expenses and route on the server).
  2. Scroll through Total / Per-person spend, Category donut, Day-wise zero-filled bars, Paid vs Consumed chart, and the **Minimised Settlement Plan** (with UPI pay link, WhatsApp share, Print/PDF, and CSV export).
- **Narration**: *"Closing the trip locks expenses and route, revealing the full category and day-wise analysis alongside the minimum-transfer settlement plan."*
