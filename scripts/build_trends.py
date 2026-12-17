"""Compact season-by-season fantasy lines for recent skill players, for the Trends page (#trends)
and the "Season by season" chart on player pages.

Reads the career shards that scripts/build_history.py writes (web/data/history/careers/*.json) and
writes web/data/history/trends.json:
  {"first": 1999, "last": 2025, "cols": [...], "players": {id: [name, pos, [[season, team, ...cols], ...]]}}
Only QB/RB/WR/TE (FB counts as RB) who played in one of the last four seasons are kept.
Run after build_history.py; the yearly history workflow does both.
"""
import glob
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HIST = os.path.join(ROOT, "web", "data", "history")
COLS = ["games", "fantasy_points", "fantasy_points_ppr", "receptions", "targets", "carries", "attempts",
        "passing_yards", "rushing_yards", "receiving_yards", "passing_tds", "rushing_tds", "receiving_tds"]
POS = {"QB": "QB", "RB": "RB", "FB": "RB", "WR": "WR", "TE": "TE"}


def main():
    seasons = json.load(open(os.path.join(HIST, "seasons.json")))
    first, last = seasons["first"], seasons["last"]
    out = {}
    for f in sorted(glob.glob(os.path.join(HIST, "careers", "*.json"))):
        shard = json.load(open(f))
        idx = [shard["cols"].index(c) for c in COLS]
        for pid, p in shard["players"].items():
            pos = POS.get(p.get("pos"))
            rows = p.get("s") or []
            if not pos or not rows or max(r[0] for r in rows) < last - 3:
                continue
            out[pid] = [p["name"], pos, [[r[0], r[1]] + [round(r[2 + i] or 0, 1) for i in idx] for r in sorted(rows, key=lambda r: r[0])]]
    path = os.path.join(HIST, "trends.json")
    with open(path, "w") as fh:
        json.dump({"first": first, "last": last, "cols": COLS, "players": out}, fh, separators=(",", ":"))
    print(f"trends.json: {len(out)} players, {os.path.getsize(path) // 1024} KB")


if __name__ == "__main__":
    main()
