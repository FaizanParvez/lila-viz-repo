# LILA BLACK — Player Journey Visualizer

A web-based telemetry visualization tool for the Level Design team at LILA Games. Visualizes player movement, fight locations, storm deaths, and ignored map areas across 780 matches on 3 maps.

**Live URL:** https://lila-app-ten.vercel.app/

---

## Repo Contents

| File / Folder | What it is |
|---|---|
| `src/` | React frontend source (App.jsx, index.css, main.jsx) |
| `public/processed_data.json` | Pre-built data (~2.5MB) served as static asset |
| `public/minimaps/` | Minimap images for all 3 maps |
| `process_data.py` | Python pipeline: parquet files → processed_data.json |
| `ARCHITECTURE.md` | How it was built, data flow, coordinate mapping, assumptions, tradeoffs |
| `INSIGHTS.md` | Three data-backed insights for the Level Design team |
| `vercel.json` | Vercel deployment config |

---

## Tech Stack

| Layer | Choice | Why |
|---|---|---|
| Frontend | React 19 + Vite 5 | Fast dev, trivial static deploy |
| Map rendering | HTML5 Canvas (4 layers) | Full control, handles 86k events without dropping frames |
| Heatmaps | simpleheat.js (2KB) | Lightweight, exactly fits the use case |
| Data pipeline | Python + PyArrow + Pandas | Standard parquet tooling |
| Hosting | Vercel | Free tier, one command deploy |

---

## Environment Variables

None. All data is static JSON served from `/public`. No API keys, no backend, no database.

---

## Setup & Run Locally

### Prerequisites
- Node.js 18+
- Python 3.9+

### 1. Clone the repo
```bash
git clone <repo-url>
cd lila-app
```

### 2. Install frontend dependencies
```bash
npm install
```

### 3. Run the app (uses pre-built data — no pipeline needed)
```bash
npm run dev
```
Open http://localhost:5173

### 4. (Optional) Re-run the data pipeline
Only needed if you have new parquet source files.
```bash
pip install pyarrow pandas
# Place player_data/ folder inside lila-app/
python process_data.py
cp processed_data.json public/processed_data.json
npm run build
```

### 5. Deploy to Vercel
```bash
npx vercel --prod
```

---

## What It Shows

| Feature | Description |
|---|---|
| **Player journeys** | Cyan path = human, grey = bot. Each player individually colored when multiple humans in a match. |
| **Event markers** | ✕ orange = Bot Kill, ◆ red = Killed by Bot, ○ purple = Storm Death, ■ yellow = Loot Pickup |
| **Timeline playback** | Play/scrub the match at 0.5×/1×/2×/4× speed. Every match scaled to 60s at 1× for consistent viewing. |
| **Heatmap overlays** | Kill Zones, Deaths, Traffic, Loot Zones, Storm Deaths, Dead Zones — toggle on/off |
| **Dead Zones** | 16×16 grid overlay highlighting cells no human player ever visited (49–61% of each map) |
| **Match browser** | 780 matches, sortable by kills / loots / duration / bot count |
| **Filter by map & date** | AmbroseValley, GrandRift, Lockdown · Feb 10–14 |
| **Zoom & pan** | Scroll to zoom 1×–8×, drag to pan, +/− buttons, Reset |
| **Live coordinates** | Hover the map to see world x/z coords |

---

## Data Quality

All fixes applied before any stats or heatmaps are computed:

| Fix | Detail |
|---|---|
| 1,591 duplicate rows dropped | Identical user_id / match_id / ts / event — telemetry double-writes |
| 6 fake PvP events removed | Kill + Killed at same timestamp/position in solo matches — server logging bug |
| 1,219 invalid bot events removed | Bots should only generate BotPosition; 636 Position, 297 BotKilled, 183 BotKill, 103 Loot events removed |
| 16 bot-only matches excluded | Zero human players — no journey to visualize; match count 796 → 780 |

**Final dataset:** 780 matches · 86,288 events · 3 maps

---

## Color Reference

### Players
| Type | Color | Hex |
|---|---|---|
| Human | Cyan | `#00e5ff` |
| Bot | Grey | `#8899aa` |

### Event Markers
| Event | Shape | Hex |
|---|---|---|
| Bot Kill | ✕ cross | `#ff6b35` |
| Killed by Bot | ◆ diamond | `#f85149` |
| Storm Death | ○ circle | `#a371f7` |
| Loot Pickup | ■ square | `#e3b341` |

### Heatmap Overlays
| Overlay | Gradient | What it shows |
|---|---|---|
| Kill Zones | Orange → Red | Where humans killed bots |
| Deaths | Dark → Red | Where humans died |
| Traffic | Dark → Cyan | Where players moved |
| Loot Zones | Dark → Yellow | Where loot was picked up |
| Storm Deaths | Dark → Purple | Where storm killed players |
| Dead Zones | Red grid | Cells with zero traffic ever |
