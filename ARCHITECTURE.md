# Architecture

## What I Built and Why

A **fully static React web app** — no backend, no database. The Python pipeline (`process_data.py`) pre-processes 1,243 parquet files into a single `processed_data.json` (~2.5MB) that ships as a static asset. The browser loads it once and renders everything client-side on HTML5 Canvas.

**Why static?** The Level Design team needs a shareable URL, not a login screen or a server to maintain. Vercel free tier, zero ops.

**Why Canvas over a map library?** No geo-projection needed. Full pixel-level control for 86k events, zoom/pan, 4-layer compositing, and custom heatmap blending — none of which Leaflet/MapboxGL is designed for.

---

## Data Flow

```
1,243 .nakama-0 files (parquet)
        ↓  process_data.py  (pandas + pyarrow)
        ↓  — deduplicate, fix bot events, exclude bot-only matches
        ↓  — compute per-match stats, heatmaps, dead zones
processed_data.json  (~2.5MB)
        ↓  /public/ → bundled by Vite
React App in browser
        ↓
4-layer Canvas stack
  [0] bg     — minimap PNG/JPG
  [1] hm     — simpleheat.js heatmap (or raw rects for dead zones)
  [2] evt    — player paths + event markers
  [3] dot    — live player dots (current playback position)
```

---

## Coordinate Mapping

The key insight: `y` in the data is **elevation** — ignore it for 2D. Use `x` and `z`.

```
u       = (world_x - origin_x) / scale
v       = (world_z - origin_z) / scale
pixel_x = u * 1024
pixel_y = (1 - v) * 1024    ← Y-flip: image top-left vs world bottom-left
```

At render time, all pixel coords scale by `displaySize / 1024` to fit the viewport. Zoom and pan are implemented by passing `scale` and `offX/offY` offsets directly into every draw call — no CSS transform, so the canvas stays crisp at all zoom levels.

Per-map config (from the provided README):

| Map | Scale | Origin X | Origin Z |
|---|---|---|---|
| AmbroseValley | 900 | -370 | -473 |
| GrandRift | 581 | -290 | -290 |
| Lockdown | 1000 | -500 | -500 |

---

## Assumptions Made

| Issue | What I found | How I handled it |
|---|---|---|
| `ts` parses as 1970 in pandas | Values are ms from Unix epoch as datetime64[ms]. Matches span 13–890ms wall-clock. | Used relative timestamps (0 → max_ms per match). Playback scaled to 60s at 1× via `match_duration / 60000`. |
| 1,591 duplicate rows | Identical user_id / match_id / ts / event combos. | Dropped — telemetry double-writes. |
| 3 Kill + 3 Killed in solo matches | Same player as killer and victim, same timestamp and coordinates — physically impossible. | Dropped as server-side logging bug. 6 events removed. |
| 1,219 invalid bot events | Bots should only emit BotPosition. Found Position ×636, BotKilled ×297, BotKill ×183, Loot ×103. | Removed using numeric user_id as source of truth. |
| 16 bot-only matches (0 humans) | Including them showed loot counts on the match card with nothing on the map. | Excluded entirely — no human journey to visualize. 796 → 780 matches. |
| 115 Loot events from 2 specific bots | 0.9% of all loot, only 2 bots ever looted out of hundreds. | Covered by Fix 2 above. Likely misconfigured bot AI script. |
| `event` stored as bytes | — | Decoded with `.decode('utf-8')`. |
| `match_id` has `.nakama-0` suffix | — | Stripped for display. |
| Dead zones definition | Cells below 50% of mean traffic still appeared on the Traffic heatmap — visible contradiction. | Redefined as strictly zero-traffic cells. No ambiguity. AmbroseValley 126/256, GrandRift 141/256, Lockdown 157/256. |

---

## Major Tradeoffs

| Decision | Options | Chose | Reason |
|---|---|---|---|
| Data delivery | Backend API vs static JSON | Static JSON | No server, Vercel free tier, 2.5MB loads in <1s |
| Map rendering | Leaflet / MapboxGL vs Canvas | Canvas | No geo-projection needed; full control for zoom, pan, 4-layer compositing |
| Heatmap library | heatmap.js vs custom vs simpleheat | simpleheat | 2KB, exactly fits the use case; dead zones use raw canvas rects instead |
| Timeline events | Position-only vs all events | All events | Enables accurate kill/loot/storm marker placement during playback |
| Traffic density | Sampled (5k cap) vs full set | Full set | Removed cap — 47,994 / 5,705 / 18,514 points per map for accurate density |

---

## Three Insights from the Data

See `INSIGHTS.md`.
