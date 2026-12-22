#!/usr/bin/env python3
"""The era adjuster (#era, career pages): how much of everything the whole league did, season by season since 1999.

  python3 scripts/build_era.py      (daily refresh; needs raw/ from fetch_data.sh)

The browser moves a stat from one season to another with
  stat x (league average per team game there / here) x (games on the schedule there / here)
so all it needs is each season's league average. Reads web/data/history/season-<year>.json and this season's
raw/stats_player_week.csv and raw/games.csv. Regular season only.

Writes web/data/era.json:
  {"season", "c": [stat, ...], "y": {year: [games on the schedule, team games played, [average per team game or null, ...]]},
   "top": {stat: [[id, name, pos, year, team, games, total, times the schedule-long league average], ...]}}  best TOP first
null means nobody kept the stat that year (targets, tackles for loss, and quarterback hits have gaps).
The order in "top" is the same for every target season, because everyone in a year is moved by the same amount.
"""
import csv
import json
import os
from collections import Counter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "raw")
DATA = os.path.join(ROOT, "web", "data")
COLS = ["attempts", "completions", "passing_yards", "passing_tds", "passing_interceptions", "sacks_suffered", "carries", "rushing_yards",
        "rushing_tds", "targets", "receptions", "receiving_yards", "receiving_tds", "fumbles_lost_total", "tackles", "def_tackles_for_loss",
        "def_sacks", "def_qb_hits", "def_interceptions", "def_pass_defended", "def_fumbles_forced", "fg_made", "fg_att", "pat_made", "pat_att"]
RANKED = ["passing_yards", "passing_tds", "rushing_yards", "rushing_tds", "receptions", "receiving_yards", "receiving_tds", "tackles",
          "def_sacks", "def_interceptions", "fg_made"]
TOP = 60
MIN_WEEKS = 4        # a season younger than this says too little about its own league averages
MIN_KEPT = 0.25      # a stat below this share of its usual level wasn't really kept that year


def load(p):
    with open(p) as f:
        return json.load(f)


def num(x):
    try:
        return float(x or 0)
    except ValueError:
        return 0.0


def past(year):
    """(team games, [(id, name, pos, team, games, {stat: total}), ...]) for a finished season"""
    d = load(os.path.join(DATA, "history", f"season-{year}.json"))
    out = []
    for p in d["players"]:
        v = Counter({c: x or 0 for c, x in zip(d["cols"], p[4:])})
        v["tackles"] = v["def_tackles_solo"] + v["def_tackle_assists"]
        out.append((*p[:4], round(v["games"]), v))
    return sum(t["w"] + t["l"] + t["t"] for t in d["teams"]), out


def current(season):
    with open(os.path.join(RAW, "games.csv"), newline="") as f:
        games = 2 * sum(1 for g in csv.DictReader(f) if g["season"] == str(season) and g["game_type"] == "REG" and g["home_score"] not in ("", "NA"))
    who, tot, seen = {}, {}, set()
    with open(os.path.join(RAW, "stats_player_week.csv"), newline="") as f:
        for r in csv.DictReader(f):
            if r["season_type"] != "REG" or r["season"] != str(season):
                continue
            pid = r["player_id"]
            seen.add((r["team"], r["week"]))
            who[pid] = (pid, r["player_display_name"], r["position"], r["team"])
            v = tot.setdefault(pid, Counter())
            v["games"] += 1
            v["tackles"] += num(r["def_tackles_solo"]) + num(r["def_tackle_assists"])
            for c in COLS:
                if c != "tackles":
                    v[c] += num(r[c])
    # stats arrive a few hours after scores do: only count the games that have both
    return min(games, len(seen)), [(*who[i], round(v["games"]), v) for i, v in tot.items()]


def main():
    season = load(os.path.join(DATA, "meta.json"))["season"]
    last = load(os.path.join(DATA, "history", "index.json"))["last"]
    data = {y: past(y) for y in range(1999, last + 1)}
    if season > last:
        tg, rows = current(season)
        if tg >= 32 * MIN_WEEKS:
            data[season] = (tg, rows)
    years = {}
    for y, (tg, rows) in data.items():
        years[y] = [17 if y >= 2021 else 16, tg, [sum(r[5][c] for r in rows) / tg for c in COLS]]
    for i in range(len(COLS)):  # stats nobody kept that year
        usual = sorted(v[2][i] for v in years.values())[len(years) * 3 // 4]
        for v in years.values():
            v[2][i] = round(v[2][i], 4) if v[2][i] > usual * MIN_KEPT else None
    top = {}
    for c in RANKED:
        i, all_ = COLS.index(c), []
        for y, (_, rows) in data.items():
            sched, _, rate = years[y]
            if rate[i]:
                all_ += [[*r[:3], y, r[3], r[4], round(r[5][c], 1), round(r[5][c] / rate[i] / sched, 4)] for r in rows if r[5][c] > 0]
        top[c] = sorted(all_, key=lambda r: (-r[7], r[0]))[:TOP]
    path = os.path.join(DATA, "era.json")
    with open(path, "w") as f:
        json.dump({"season": season, "c": COLS, "y": years, "top": top}, f, separators=(",", ":"), ensure_ascii=False)
    print(f"era.json: {len(years)} seasons, {os.path.getsize(path) // 1024} KB")


if __name__ == "__main__":
    main()
