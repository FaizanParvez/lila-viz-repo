# Player Insights — LILA BLACK

All numbers below are computed from clean data: 780 matches across 3 maps (AmbroseValley ×553, GrandRift ×57, Lockdown ×170), 86,288 total events after all data quality fixes applied. 99.9% of matches have exactly 1 human player.

---

## Insight 1: Lockdown Has the Lowest Kill Efficiency of All Three Maps

**What caught my eye:** Lockdown's kill-to-death ratio (3.86) is significantly lower than both AmbroseValley (5.20) and GrandRift (6.07) — despite being positioned as a close-quarters map where combat should be more decisive.

**Concrete evidence:**

| Map | Matches | Total Kills | Total Deaths | K/D Ratio | Loot / Match |
|---|---|---|---|---|---|
| AmbroseValley | 553 | 1,629 | 313 | **5.20** | 16.0 |
| GrandRift | 57 | 176 | 29 | **6.07** | 13.1 |
| Lockdown | 170 | 374 | 97 | **3.86** | 11.1 |

Lockdown also has the lowest loot-per-match (11.1 vs 16.0 on AmbroseValley). Players are fighting less, dying more proportionally, and finding less loot.

**Why a Level Designer should care:** A close-quarters map with the *lowest* K/D ratio is a design contradiction. Players are dying before they can gear up — likely because encounters are forced too early before loot is found. The Kill Zones heatmap shows combat clustering in a small area while large sections of the map go unused (61% dead zone coverage vs 49% on AmbroseValley). The map is funnelling players into a kill zone rather than distributing combat across the layout.

**Actionable items:**
- Increase loot density in early-access zones to reduce deaths before first engagement
- Review cover near spawn points — early exposure is a spawn design issue
- Metric to track: kills-per-death-per-match on Lockdown before and after layout changes; target K/D ≥ 5.0

---

## Insight 2: Storm Deaths Cluster Near Map Centre — Players Are Dying Mid-Rotation, Not at the Edge

**What caught my eye:** Storm death positions on all three maps cluster near the centre of the 1024×1024 coordinate space, not at the perimeter where you'd expect players pushed by a shrinking zone.

**Concrete evidence:**

| Map | Storm Deaths | Avg Death Position | Distance from Centre (512, 512) |
|---|---|---|---|
| AmbroseValley | 17 | (443, 520) | ~69 units |
| GrandRift | 5 | (518, 506) | ~12 units |
| Lockdown | 17 | (562, 467) | ~68 units |

All three maps show deaths within ~70 units of dead centre on a 1024-unit map. Players are being killed crossing the middle, not while loitering near the collapsing edge.

**Why a Level Designer should care:** Central storm deaths mean players are dying on legitimate rotation routes — they're trying to move to safety and not making it. This points to one of two problems: either the storm collapse origin is placed such that the safe zone requires crossing open centre ground with no cover, or storm speed punishes the crossing time for a route the level geometry forces players to take. Either way, the storm is penalising correct player decisions, not poor ones.

**Actionable items:**
- Overlay storm collapse direction on the Storm Deaths heatmap in the tool to determine if safe zone placement is the cause
- Add 2–3 mid-map cover structures along the highest-traffic corridors (visible in Traffic overlay) on AmbroseValley and Lockdown
- Metric to track: % of storm deaths within 200 units of map centre — target below 30%

---

## Insight 3: Over Half of Lockdown Is Never Visited — Dead Zone Coverage Is 61%

**What caught my eye:** Lockdown has the highest proportion of completely unvisited grid cells (61%), and all three maps show severe spatial concentration of player activity in just two quadrants.

**Concrete evidence (16×16 grid, strictly zero-traffic cells):**

| Map | Dead Zone Cells | Total Cells | % Unused |
|---|---|---|---|
| AmbroseValley | 126 | 256 | **49%** |
| GrandRift | 141 | 256 | **55%** |
| Lockdown | 157 | 256 | **61%** |

Loot quadrant analysis (4×4 grid, 256-unit quadrants) confirms the same concentration:

| Map | Top 2 Quadrants | Loot in Top 2 | Total Loot | Share |
|---|---|---|---|---|
| AmbroseValley | Q(1,1) + Q(1,3) | 1,387 + 1,381 | 8,932 | 31% |
| GrandRift | Q(1,1) + Q(1,2) | 178 + 139 | 750 | **42%** |
| Lockdown | Q(2,1) + Q(1,1) | 534 + 416 | 1,879 | **51%** |

On Lockdown, 2 of 16 quadrants contain 51% of all loot pickups. Players are not exploring — they are converging on the same zones every match.

**Why a Level Designer should care:** More than half of each map's area is producing zero gameplay value across hundreds of matches. This wastes art budget, nav mesh, cover placement, and encounter design on areas players never reach. Matches are predictable — fights always happen in the same 2–3 zones — which directly reduces replayability and makes the game feel smaller than it is. The Dead Zones overlay in the tool lets a designer immediately see which zones to prioritise for iteration without reading through raw data.

**Actionable items:**
- Add named POIs or high-value loot caches to the lowest-traffic quadrants (use Dead Zones overlay to identify them)
- Increase loot spawn rates in corner quadrants Q(0,0), Q(0,3), Q(3,0), Q(3,3) by 50% as an initial test
- Metric to track: Gini coefficient of loot distribution across quadrants — lower is more even; target < 0.3 (estimated ~0.5 on Lockdown currently)
