"""
LILA BLACK - Data Pipeline
Reads all .nakama-0 parquet files and outputs processed_data.json
for the React visualization frontend.
"""

import pyarrow.parquet as pq
import pandas as pd
import os
import json
from collections import defaultdict

# ── Map coordinate config (from README) ──────────────────────────────────────
MAP_CONFIG = {
    "AmbroseValley": {"scale": 900,  "origin_x": -370, "origin_z": -473},
    "GrandRift":     {"scale": 581,  "origin_x": -290, "origin_z": -290},
    "Lockdown":      {"scale": 1000, "origin_x": -500, "origin_z": -500},
}
MINIMAP_SIZE = 1024

def world_to_pixel(x, z, map_name):
    """Convert world (x, z) to minimap pixel (px, py)."""
    cfg = MAP_CONFIG[map_name]
    u = (x - cfg["origin_x"]) / cfg["scale"]
    v = (z - cfg["origin_z"]) / cfg["scale"]
    px = u * MINIMAP_SIZE
    py = (1 - v) * MINIMAP_SIZE
    return round(px, 1), round(py, 1)

def is_bot(user_id):
    """Bot user_ids are short numeric strings."""
    return str(user_id).isdigit()

# ── Load all files ────────────────────────────────────────────────────────────
DAYS = {
    "February_10": "2026-02-10",
    "February_11": "2026-02-11",
    "February_12": "2026-02-12",
    "February_13": "2026-02-13",
    "February_14": "2026-02-14",
}

print("Loading parquet files...")
frames = []
for folder_name, date_str in DAYS.items():
    folder = f"player_data/{folder_name}"
    if not os.path.exists(folder):
        continue
    for filename in os.listdir(folder):
        filepath = os.path.join(folder, filename)
        try:
            df = pq.read_table(filepath).to_pandas()
            df['event'] = df['event'].apply(
                lambda x: x.decode('utf-8') if isinstance(x, bytes) else x
            )
            df['date'] = date_str
            # Strip .nakama-0 suffix from match_id for cleaner keys
            df['match_id_clean'] = df['match_id'].str.replace('.nakama-0', '', regex=False)
            df['is_bot'] = df['user_id'].apply(is_bot)
            frames.append(df)
        except Exception as e:
            print(f"  Skipping {filepath}: {e}")

all_df = pd.concat(frames, ignore_index=True)
print(f"Loaded {len(all_df):,} rows from {len(frames)} files")

# ── Deduplicate (some files had duplicate rows) ───────────────────────────────
before = len(all_df)
all_df = all_df.drop_duplicates(subset=['user_id', 'match_id', 'ts', 'event'])
print(f"After dedup: {len(all_df):,} rows (removed {before - len(all_df):,} dupes)")

# ── Fix 1: Remove fake PvP events ─────────────────────────────────────────────
# Kill/Killed in matches with only 1 human and 0 opponents are server-side bugs
# where the same player is recorded as both killer and victim.
human_counts = all_df[~all_df['is_bot']].groupby('match_id_clean')['user_id'].nunique().rename('n_humans')
all_df = all_df.join(human_counts, on='match_id_clean')
fake_pvp_mask = (all_df['event'].isin(['Kill', 'Killed'])) & (all_df['n_humans'] <= 1)
fix1_removed = fake_pvp_mask.sum()
all_df = all_df[~fake_pvp_mask].copy()
all_df.drop(columns=['n_humans'], inplace=True)

# ── Fix 2: Remove invalid bot events ─────────────────────────────────────────
# Per README, bots should only generate BotPosition events.
invalid_bot_mask = (all_df['is_bot']) & (all_df['event'] != 'BotPosition')
fix2_removed = invalid_bot_mask.sum()
all_df = all_df[~invalid_bot_mask].copy()

# ── Data quality summary ──────────────────────────────────────────────────────
print(f"\nData quality fixes:")
print(f"  Fix 1 (fake PvP events removed):        {fix1_removed:,}")
print(f"  Fix 2 (invalid bot events removed):      {fix2_removed:,}")
print(f"  Final row count:                         {len(all_df):,}")
remaining_kill    = all_df['event'].isin(['Kill', 'Killed']).sum()
remaining_bot_bad = (all_df['is_bot'] & (all_df['event'] != 'BotPosition')).sum()
print(f"  Kill/Killed events remaining (expect 0): {remaining_kill}")
print(f"  Invalid bot events remaining (expect 0): {remaining_bot_bad}")
print()

# ── Compute pixel coordinates ─────────────────────────────────────────────────
print("Computing minimap pixel coordinates...")
px_list, py_list = [], []
for _, row in all_df.iterrows():
    map_name = row['map_id']
    if map_name in MAP_CONFIG:
        px, py = world_to_pixel(row['x'], row['z'], map_name)
    else:
        px, py = 0, 0
    px_list.append(px)
    py_list.append(py)

all_df['px'] = px_list
all_df['py'] = py_list

# ── Compute relative timestamp per match (ms from match start) ───────────────
all_df['ts_ms'] = all_df['ts'].astype('int64')
match_start = all_df.groupby('match_id_clean')['ts_ms'].min().rename('match_start_ms')
all_df = all_df.join(match_start, on='match_id_clean')
all_df['ts_rel'] = (all_df['ts_ms'] - all_df['match_start_ms']).astype(int)

# ── Build match index ─────────────────────────────────────────────────────────
print("Building match index...")

match_meta = {}
total_matches_raw = all_df['match_id_clean'].nunique()
for match_id, group in all_df.groupby('match_id_clean'):
    map_name = group['map_id'].iloc[0]
    date = group['date'].iloc[0]
    n_humans = group[~group['is_bot']]['user_id'].nunique()
    n_bots = group[group['is_bot']]['user_id'].nunique()

    # Skip bot-only matches — no human player journey to visualize
    if n_humans == 0:
        continue

    duration_ms = int(group['ts_rel'].max())
    kills = int(group['event'].isin(['Kill', 'BotKill']).sum())
    deaths = int(group['event'].isin(['Killed', 'BotKilled', 'KilledByStorm']).sum())
    storm_deaths = int((group['event'] == 'KilledByStorm').sum())
    loots = int((group['event'] == 'Loot').sum())

    match_meta[match_id] = {
        "id": match_id,
        "map": map_name,
        "date": date,
        "n_humans": n_humans,
        "n_bots": n_bots,
        "duration_ms": duration_ms,
        "kills": kills,
        "deaths": deaths,
        "storm_deaths": storm_deaths,
        "loots": loots,
    }

print(f"  Matches with humans: {len(match_meta)} (excluded {total_matches_raw - len(match_meta)} bot-only matches)")

# ── Build per-match event data ────────────────────────────────────────────────
print("Building per-match event tracks...")

# Event type short codes to reduce JSON size
EVENT_CODE = {
    "Position": "P",
    "BotPosition": "BP",
    "Kill": "K",
    "Killed": "KD",
    "BotKill": "BK",
    "BotKilled": "BKD",
    "KilledByStorm": "ST",
    "Loot": "L",
}

matches_data = {}
for match_id, group in all_df.groupby('match_id_clean'):
    # Skip bot-only matches
    if match_id not in match_meta:
        continue
    group = group.sort_values('ts_rel')
    players = {}
    for user_id, player_group in group.groupby('user_id'):
        player_group = player_group.sort_values('ts_rel')
        events = []
        for _, row in player_group.iterrows():
            events.append([
                int(row['ts_rel']),
                round(float(row['px']), 1),
                round(float(row['py']), 1),
                EVENT_CODE.get(row['event'], row['event']),
            ])
        players[str(user_id)] = {
            "is_bot": bool(player_group['is_bot'].iloc[0]),
            "events": events,
        }
    matches_data[match_id] = players

# ── Build heatmap data (per map, per event category) ─────────────────────────
print("Building heatmap data...")

heatmaps = {}
for map_name in MAP_CONFIG.keys():
    map_df = all_df[all_df['map_id'] == map_name]
    heatmaps[map_name] = {}

    # Kill positions (where kills happened)
    kills_df = map_df[map_df['event'].isin(['Kill', 'BotKill'])]
    heatmaps[map_name]['kills'] = [
        [round(float(r['px']), 1), round(float(r['py']), 1)]
        for _, r in kills_df.iterrows()
    ]

    # Death positions
    deaths_df = map_df[map_df['event'].isin(['Killed', 'BotKilled', 'KilledByStorm'])]
    heatmaps[map_name]['deaths'] = [
        [round(float(r['px']), 1), round(float(r['py']), 1)]
        for _, r in deaths_df.iterrows()
    ]

    # Storm deaths
    storm_df = map_df[map_df['event'] == 'KilledByStorm']
    heatmaps[map_name]['storm'] = [
        [round(float(r['px']), 1), round(float(r['py']), 1)]
        for _, r in storm_df.iterrows()
    ]

    # Loot positions
    loot_df = map_df[map_df['event'] == 'Loot']
    heatmaps[map_name]['loot'] = [
        [round(float(r['px']), 1), round(float(r['py']), 1)]
        for _, r in loot_df.iterrows()
    ]

 
    traffic_df = map_df[map_df['event'].isin(['Position', 'BotPosition'])]
    traffic_df = traffic_df.drop_duplicates(subset=['user_id', 'match_id', 'ts', 'event'])
    heatmaps[map_name]['traffic'] = [
        [round(float(r['px']), 1), round(float(r['py']), 1)]
        for _, r in traffic_df.iterrows()
    ]

    # Dead zones: 16x16 grid, strictly zero-traffic cells (no player ever visited)
    GRID = 16
    CELL = MINIMAP_SIZE // GRID  # 64px per cell
    counts = [[0] * GRID for _ in range(GRID)]
    for px, py in heatmaps[map_name]['traffic']:
        col = min(int(px // CELL), GRID - 1)
        row = min(int(py // CELL), GRID - 1)
        counts[row][col] += 1
    heatmaps[map_name]['dead_zones'] = [
        [c, r] for r in range(GRID) for c in range(GRID)
        if counts[r][c] == 0
    ]

    print(f"  {map_name}: {len(heatmaps[map_name]['kills'])} kills, "
          f"{len(heatmaps[map_name]['deaths'])} deaths, "
          f"{len(heatmaps[map_name]['loot'])} loots, "
          f"{len(heatmaps[map_name]['traffic'])} traffic pts")

# ── Assemble final output ─────────────────────────────────────────────────────
output = {
    "meta": {
        "total_matches": len(match_meta),
        "total_events": len(all_df),
        "maps": list(MAP_CONFIG.keys()),
        "dates": sorted(DAYS.values()),
        "event_codes": {v: k for k, v in EVENT_CODE.items()},
        "map_config": MAP_CONFIG,
        "minimap_size": MINIMAP_SIZE,
    },
    "matches": match_meta,
    "match_data": matches_data,
    "heatmaps": heatmaps,
}

# ── Write output ──────────────────────────────────────────────────────────────
out_path = "processed_data.json"
print(f"\nWriting {out_path}...")
with open(out_path, 'w') as f:
    json.dump(output, f, separators=(',', ':'))  # compact JSON

size_mb = os.path.getsize(out_path) / (1024 * 1024)
print(f"Done! {out_path} = {size_mb:.1f} MB")
print(f"\nSummary:")
print(f"  Matches: {len(match_meta)}")
print(f"  Events:  {len(all_df):,}")
print(f"  Maps:    {list(MAP_CONFIG.keys())}")
