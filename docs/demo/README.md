# TripSplit 2-Minute Demo Production Folder

This folder contains everything prepared from the verified live deployment (`https://trip-slipt.vercel.app/`):

- **`NARRATION_SCRIPT.md`** — Full timed 2-minute script starting with `"Hello, I am Gumma Avinash."`
- **`captions.srt`** — Synchronized SRT subtitles for the 2-minute cut
- **`clips/`** — Real 1280×720 live-app screen recordings captured from `https://trip-slipt.vercel.app/`:
  - `scene1_intro.webm` — Landing page & one-click Rajasthan demo trip
  - `scene2_route_and_people.webm` — Multi-stop route, interactive Leaflet map & People invite code
  - `scene3_expenses_and_settlement.webm` — Equal split rounding, Day 2 late-joiner guard, Balances & Summary charts
  - `scene4_gemini_ai.webm` — Per-stop Jaipur guide & Gemini Trip Assistant live query
  - `scene5_6_memories_and_chat.webm` — Private photo upload to Memories, Gallery/Lightbox & live multi-user Trip Chat

## Final Assembly (with Your Own Voice)

1. Record your narration reading `NARRATION_SCRIPT.md` using QuickTime Player, Voice Memos, or a microphone (save as `docs/demo/voiceover.m4a` or `.wav`).
2. Install `ffmpeg` if not already installed (`brew install ffmpeg`) and run:

```bash
# Concatenate recorded clips, overlay your voiceover, burn captions, and export MP4:
printf "file '%s'\n" \
  clips/scene1_intro.webm \
  clips/scene2_route_and_people.webm \
  clips/scene3_expenses_and_settlement.webm \
  clips/scene4_gemini_ai.webm \
  clips/scene5_6_memories_and_chat.webm > docs/demo/concat.txt

ffmpeg -y -f concat -safe 0 -i docs/demo/concat.txt -i docs/demo/voiceover.m4a \
  -vf "subtitles=docs/demo/captions.srt:force_style='FontSize=20,PrimaryColour=&H00FFFFFF,OutlineColour=&H80000000,BorderStyle=3'" \
  -c:v libx264 -preset medium -crf 18 -pix_fmt yuv420p \
  -c:a aac -b:a 192k -shortest docs/demo/TripSplit_Demo_2min.mp4
```

Or provide your recorded audio file here and I will assemble, color/pacing-trim, add smooth transitions + closing card, and verify the final `TripSplit_Demo_2min.mp4`.
