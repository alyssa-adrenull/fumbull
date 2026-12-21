#!/usr/bin/env python3
"""Win rates by day of the week and home or away, for every team and player since 1999.

  python3 scripts/build_dayofweek.py

Reads raw/games.csv (nfldata schedules and results; downloaded if missing), web/data/history/box/*.json
(every player's line in every game of the finished seasons, from build_history.py), and, for this season,
raw/stats_player_week.csv (fetch_data.sh). Runs in the daily refresh.

Writes web/data/dayofweek/:
  teams.json   {"first", "last", "t": {team: {season: {cell: [W, L, T]}}}}
  <xx>.json    players, split into 64 files by player id like history/careers/: {pid: {season: {cell: [W, L, T]}}}
  players.json the leaderboard: {"p": [[id, name, position, last team, {cell: [W, L, T]}]]} career totals for
               players with 32+ games, so the league page doesn't need all 64 files
A cell is "<day><site><kind>": day 0 Sunday to 6 Saturday (the game's date in US Eastern time, as nfldata lists
it), site h home, a away, n neutral site, kind r regular season, p playoffs. A player's games are the ones where
the player recorded any stat; the result is the team's.
"""
import csv
import glob
import json
import os
import sys
import urllib.request
from collections import defaultdict

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
RAW = os.path.join(ROOT, "raw")
BOX = os.path.join(ROOT, "web", "data", "history", "box")
OUT = os.path.join(ROOT, "web", "data", "dayofweek")
GAMES_URL = "https://raw.githubusercontent.com/nflverse/nfldata/master/data/games.csv"
FIRST = 1999
SHARDS = 64
MIN_BOARD = 32  # career games to make the players leaderboard
DAY = {"Sunday": 0, "Monday": 1, "Tuesday": 2, "Wednesday": 3, "Thursday": 4, "Friday": 5, "Saturday": 6}
FR = {"SD": "LAC", "OAK": "LV", "STL": "LA"}  # nfldata keeps the old abbreviations; Fumbull files them under today's team
fr = lambda t: FR.get(t, t)


def shard(pid):
    # same hash as shardOf() in web/app.js and shard() in build_history.py
    h = 2166136261  # 32-bit FNV-1a
    for ch in pid:
        h = ((h ^ ord(ch)) * 16777619) & 0xFFFFFFFF
    return h % SHARDS


def games():
    path = os.path.join(RAW, "games.csv")
    if not os.path.exists(path):
        os.makedirs(RAW, exist_ok=True)
        urllib.request.urlretrieve(GAMES_URL, path)
    out = {}
    with open(path, newline="") as f:
        for g in csv.DictReader(f):
            if int(g["season"]) < FIRST or g["home_score"] in ("", "NA") or g["weekday"] not in DAY:
                continue
            hs, aw = int(float(g["home_score"])), int(float(g["away_score"]))
            day, kind = DAY[g["weekday"]], "r" if g["game_type"] == "REG" else "p"
            neutral = g["location"] == "Neutral"
            h, a = fr(g["home_team"]), fr(g["away_team"])
            res = lambda pf, pa: 0 if pf > pa else 1 if pf < pa else 2  # index into [W, L, T]
            out[g["game_id"]] = {"season": g["season"], h: (f"{day}{'n' if neutral else 'h'}{kind}", res(hs, aw)),
                                 a: (f"{day}{'n' if neutral else 'a'}{kind}", res(aw, hs))}
    return out


def add(store, season, cell, r):
    c = store.setdefault(season, {}).setdefault(cell, [0, 0, 0])
    c[r] += 1


def main():
    G = games()
    seasons = sorted({int(g["season"]) for g in G.values()})
    last = seasons[-1]
    teams = defaultdict(dict)
    for g in G.values():
        for t, v in g.items():
            if t != "season":
                add(teams[t], g["season"], *v)

    players, who = defaultdict(dict), {}
    seen = set()

    def played(pid, name, pos, team, gid):
        g = G.get(gid)
        if not g or (pid, gid) in seen:
            return
        v = g.get(fr(team))
        if not v:
            return
        seen.add((pid, gid))
        add(players[pid], g["season"], *v)
        if pid not in who or int(g["season"]) >= who[pid][3]:
            who[pid] = [name, pos, fr(team), int(g["season"])]

    box_seasons = set()
    for path in sorted(glob.glob(os.path.join(BOX, "*.json"))):
        with open(path) as f:
            d = json.load(f)
        box_seasons.add(int(d["season"]))
        for gid, rows in d["g"].items():
            for r in rows:
                played(r[0], r[1], r[2], r[3], gid)
    wk = os.path.join(RAW, "stats_player_week.csv")
    if os.path.exists(wk):
        with open(wk, newline="") as f:
            for r in csv.DictReader(f):
                if int(r["season"]) not in box_seasons:
                    played(r["player_id"], r.get("player_display_name") or r["player_name"], r.get("position") or "", r["team"], r["game_id"])
    else:
        print("No raw/stats_player_week.csv, so players skip this season (run scripts/fetch_data.sh)", file=sys.stderr)

    os.makedirs(OUT, exist_ok=True)
    dump = lambda name, obj: json.dump(obj, open(os.path.join(OUT, name), "w"), separators=(",", ":"), sort_keys=True)
    dump("teams.json", {"first": seasons[0], "last": last, "t": teams})
    parts = defaultdict(dict)
    for pid, v in players.items():
        parts[shard(pid)][pid] = v
    for k in range(SHARDS):
        dump(f"{k:02d}.json", parts.get(k, {}))
    board = []
    for pid, v in players.items():
        tot = {}
        for cells in v.values():
            for c, wlt in cells.items():
                tot[c] = [x + y for x, y in zip(tot.get(c, [0, 0, 0]), wlt)]
        if sum(sum(x) for x in tot.values()) >= MIN_BOARD:
            board.append([pid, *who[pid][:3], tot])
    board.sort(key=lambda r: r[1])
    dump("players.json", {"first": seasons[0], "last": last, "p": board})
    print(f"Day of week: {len(teams)} teams, {len(players)} players ({len(board)} on the leaderboard), {seasons[0]}-{last}", file=sys.stderr)


if __name__ == "__main__":
    main()
