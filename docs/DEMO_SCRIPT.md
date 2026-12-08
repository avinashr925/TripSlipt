# TripSplit — 2-Minute Product Demo Script & Recording Plan

**Target Runtime:** 2:00 (120 seconds)  
**Resolution:** `1920x1080` (16:9, 30 fps) — clean Chrome/Chromium browser window (hide bookmarks bar & DevTools)  
**Voice:** Gumma Avinash (live voice recording using `docs/demo/NARRATION_SCRIPT.md`)  
**Subtitles:** `docs/demo/captions.srt`  
**Live App:** `https://trip-slipt.vercel.app/`  
**GitHub:** `https://github.com/avinashr925/TripSlipt`

---

## Scene-by-Scene Breakdown

### Scene 1 (0:00 – 0:12) — Introduction & Landing Page
- **Visual:** Open `https://trip-slipt.vercel.app/` showing the TripSplit logo, value props (`Multi-stop route`, `Late joiners handled`, `Minimal settlement`), and the one-click `"Try the Rajasthan demo trip"` button. Smooth subtle zoom on the TripSplit header.
- **Narration (0:00–0:12):**  
  > "Hello, I am Gumma Avinash. Today, I am excited to introduce TripSplit, a collaborative travel planning and expense management platform designed to make group trips easier."

### Scene 2 (0:12 – 0:32) — Trip Creation, Multi-Stop Route & Group Collaboration
- **Visual:**
  1. Click **"Create a trip"** (or open the pre-filled Rajasthan Trip) and show the **Route** tab (`Delhi -> Jaipur -> Ajmer -> Pushkar -> Udaipur`).
  2. Click **"+ stop here"** on a leg to insert an intermediate stop (e.g. `Ajmer`), switch a leg's travel mode pill (e.g. `Train`), and toggle briefly to **Map** view to show the color-coded Leaflet route.
  3. Switch to **People** tab to show the 6-character invite code, shareable `/join/CODE` link, and Admin/Member roles with `joined_at` timestamps.
- **Narration (0:12–0:32):**  
  > "Creating a trip takes seconds. Friends join through a shareable link or code, and everyone collaborates on a shared multi-stop route—adding stops between legs, choosing travel modes for each journey, and viewing the full trip on an interactive map."

### Scene 3 (0:32 – 0:52) — Expense Management, Late-Joiner Guard & Settlement Optimization
- **Visual:**
  1. Open **Expenses** tab and click **"+ Expense"**. Enter `1000` (`Camel safari`), show deterministic Equal split (`₹333.34, ₹333.33, ₹333.33`) and change date to Day 2 so late joiner **Neha** automatically greys out (`Joined after this date`).
  2. Switch to **Balances** tab showing running Paid, Share, and Net balances, then **Summary** tab showing **Category donut**, **Day-wise trend**, **Paid vs Consumed**, and the **Minimised Settlement Plan** (circular debts collapsed, fewest transfers).
- **Narration (0:32–0:52):**  
  > "As expenses are logged, TripSplit tracks exact integer-paise splits, automatically excludes late joiners and early leavers from out-of-range costs, updates live balances, and collapses circular debts into the fewest possible settlement payments."

### Scene 4 (0:52 – 1:10) — Gemini AI Trip Intelligence
- **Visual:**
  1. On **Route** tab, expand **"Trip guide for Jaipur"** (showing Places to visit, Local food, Activities, Day plan, and Transit tip).
  2. Expand **"Gemini Trip Assistant"**, click **"Suggest stops or destinations to add"**, and show the real-time Gemini response appear cleanly.
- **Narration (0:52–1:10):**  
  > "Need inspiration on the road? Our Gemini-powered Trip Intelligence Assistant suggests nearby destinations, local food, activities, and route improvements tailored to your itinerary—while keeping all financial math strictly deterministic."

### Scene 5 (1:10 – 1:30) — Trip Memories (Private Photos & Videos)
- **Visual:**
  1. Switch to **Memories** tab. Click **"Add photos / videos"**, select a real photo and video, tag them to **Jaipur** with a caption, and upload with the live progress bar.
  2. Filter by **Jaipur** stop pill, switch between **Timeline** and **Gallery** views, and open a photo and video in the **Lightbox** viewer.
- **Narration (1:10–1:30):**  
  > "In Trip Memories, everyone uploads photos and videos to private cloud storage, tags them to specific stops, filters by destination, and revisits moments in a chronological timeline or interactive lightbox gallery."

### Scene 6 (1:30 – 1:47) — Trip Chat (Real-Time Multi-User Sync)
- **Visual:**
  1. Switch to **Chat** tab with two browser windows side-by-side (Aman and Riya).
  2. Show automatic trip-aware system updates (`Riya shared a photo at Jaipur · Memories ↗`).
  3. Aman sends a message (`"Meet at Hawa Mahal at 9 AM!"`); it appears immediately in Riya's window, and Riya replies (`"See you there!"`).
- **Narration (1:30–1:47):**  
  > "And with built-in Trip Chat, your group coordinates in real time alongside automatic trip activity updates—so plans, memories, and messages never get lost across separate apps."

### Scene 7 (1:47 – 2:00) — Closing Card
- **Visual:** Smooth pull-back to the TripSplit overview & end card displaying:
  - **TripSplit** logo
  - Live URL: `https://trip-slipt.vercel.app/`
  - GitHub: `https://github.com/avinashr925/TripSlipt`
- **Narration (1:47–2:00):**  
  > "TripSplit brings planning, expenses, memories and communication together in one place. Thank you for watching!"
