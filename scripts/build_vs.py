#!/usr/bin/env python3
"""How each player has done against every team and head coach since 1999 (#vs, player pages): web/data/vs/.

  python3 scripts/build_vs.py          this season's head coaches, now.json; the rest too when a new season starts (daily refresh)
  python3 scripts/build_vs.py --all    every finished season's games too (yearly, after build_finder.py --all)

Reads web/data/finder/<season>.json (every player game) and raw/games.csv (each team's head coach, by game).

  <xx>.json   players split into 64 files by id, like history/careers/: {player id: [name, position, [game, ...]]}
              game: [season, week, kind, team, opponent, opponent's coach (index in coaches.json), home 1/0,
                     team's score, opponent's score, *stats in finder order, trailing zeros cut]
              Teams go by today's franchise. Quarterbacks, backs, receivers, tight ends, and kickers with MIN_GAMES or more games.
  coaches.json  {"last": last finished season, "c": [coach, ...], "k": [stat, ...]}
  now.json      this season: {"season", "g": {game id: [away coach, home coach]}, "t": {team: its coach now}}
The browser adds this season's games from finder/<season>.json, so the big files only change once a year.
"""
import csv
import json
import os
import sys
from collections import defaultdict

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_dayofweek import SHARDS, fr, shard  # noqa: E402
from pbp_hist import current_season  # noqa: E402

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
DATA = os.path.join(ROOT, "web", "data")
OUT = os.path.join(DATA, "vs")
POS = {"QB", "RB", "FB", "WR", "TE", "K"}
KEYS = ["cmp", "att", "pyd", "ptd", "int", "car", "ryd", "rtd", "rec", "tgt", "reyd", "retd", "fl", "fgm", "fga", "ppr"]
MIN_GAMES = 8


def dump(name, obj):
    with open(os.path.join(OUT, name), "w") as f:
        json.dump(obj, f, separators=(",", ":"), ensure_ascii=False)


def main():
    os.makedirs(OUT, exist_ok=True)
    cur = current_season()
    with open(os.path.join(ROOT, "raw", "games.csv"), newline="") as f:
        games = list(csv.DictReader(f))
    now, latest = {}, {}
    for g in sorted((g for g in games if int(g["season"]) == cur), key=lambda g: (g["gameday"], g["game_id"])):
        if g["home_coach"] and g["away_coach"]:
            now[g["game_id"]] = [g["away_coach"], g["home_coach"]]
            if g["home_score"] not in ("", "NA") or fr(g["home_team"]) not in latest:
                latest[fr(g["home_team"])] = g["home_coach"]
            if g["home_score"] not in ("", "NA") or fr(g["away_team"]) not in latest:
                latest[fr(g["away_team"])] = g["away_coach"]
    dump("now.json", {"season": cur, "g": now, "t": latest})
    print(f"vs/now.json: {len(now)} games, {len(latest)} teams")
    path = os.path.join(OUT, "coaches.json")
    if "--all" not in sys.argv and os.path.exists(path) and json.load(open(path))["last"] == cur - 1:
        return

    coach = {g["game_id"]: (g["away_coach"], g["home_coach"]) for g in games}
    names, players, who = {}, defaultdict(list), {}
    for season in range(1999, cur):
        with open(os.path.join(DATA, "finder", f"{season}.json")) as f:
            d = json.load(f)
        ix = [d["c"].index(k) for k in KEYS]
        for r in d["r"]:
            pid, name, pos = d["p"][r[0]]
            _, away, home, as_, hs, week, kind, *_, gid = d["g"][r[1]]
            st = [r[3 + i] for i in ix]
            if pos not in POS or not any(st):
                continue
            at_home = r[2]
            me, opp = (home, away) if at_home else (away, home)
            while st and not st[-1]:
                st.pop()
            c = names.setdefault(coach[gid][0 if at_home else 1], len(names))
            players[pid].append([season, week, kind, fr(me), fr(opp), c, at_home, hs if at_home else as_, as_ if at_home else hs, *st])
            who[pid] = (name, pos)
    parts = [{} for _ in range(SHARDS)]
    n = 0
    for pid, gs in players.items():
        if len(gs) >= MIN_GAMES:
            gs.sort(key=lambda g: (g[0], g[1]))
            parts[shard(pid)][pid] = [*who[pid], gs]
            n += 1
    for i, p in enumerate(parts):
        dump(f"{i:02d}.json", p)
    dump("coaches.json", {"last": cur - 1, "c": list(names), "k": KEYS})
    print(f"vs: {n} players, {len(names)} coaches")


if __name__ == "__main__":
    main()
