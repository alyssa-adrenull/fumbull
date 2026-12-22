#!/usr/bin/env python3
"""Play by play for every finished season's games, playoffs included: web/data/pastgames/<year>-<week>.json, one file per week.

  python3 scripts/build_pastgames.py            finished seasons without files (none on most days)
  python3 scripts/build_pastgames.py --all      every season since 1999 (about 2 minutes, plus 450 MB of downloads)
  python3 scripts/build_pastgames.py 2011 2024  just these

Past game pages (#hg-<game id>, web/history.js) load the game's week from here for the same sections as this season's game
pages. Each file is pbp.py's week file (plays, drives, and team stats by game id), with teams filed under their abbreviation
that season (2003 Oakland is OAK) and two extras:

  fl    [accepted penalties on the away team, on the home team]
  pick  [team, predicted home margin, 1 right, 0 wrong, or null for a tie], what the pick model (predict.py) would have picked
        from earlier results only; regular season only, like this season's picks

About 8 MB a season, so the yearly history build only adds the new season instead of rewriting them all. nflverse has no
play by play for three games: 1999_01_BAL_STL, 2000_03_SD_KC, and 2000_06_BUF_MIA.
"""
import glob
import json
import os
import sys
from collections import Counter
from concurrent.futures import ProcessPoolExecutor

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pbp  # noqa: E402
import predict  # noqa: E402
from build_teamhist import fr  # noqa: E402
from build_teamseasons import DATA, RAW, load, past, rows  # noqa: E402

OUT = os.path.join(DATA, "pastgames")


def picks(y):
    """{game id: [pick, predicted home margin, result]}, with ratings that follow a team through a move."""
    games = [{**g, "home_team": fr(g["home_team"]), "away_team": fr(g["away_team"])} for g in rows(os.path.join(RAW, "games.csv"))]
    win = {True: 1, False: 0, None: None}
    return {p["gid"]: [p["pick"], p["pred"], win[p["win"]]] for p in predict.run(games, y, "")["games"]}


def build(y):
    plays = list(pbp.plays_in(past(f"pbp/play_by_play_{y}.csv.gz")))
    flags, pick = Counter(), picks(y)
    for r in plays:  # counted like build_refs.py
        if r["penalty"] == "1" and r["penalty_team"] and "declined" not in r["desc"].lower():
            flags[r["game_id"], r["penalty_team"] == r["home_team"]] += 1

    def edit(g):
        gid = g["id"]
        a, h = gid.split("_")[2:]
        old = {g["away"]: a, g["home"]: h}  # nflverse's play by play uses today's abbreviations for every season
        for p in g["plays"]:
            p[2] = old.get(p[2], p[2])
        for d in g["drives"]:
            d["team"] = old.get(d["team"], d["team"])
        out = {"id": gid, "week": g["week"], "home": h, "away": a, "hs": g["hs"], "as": g["as"], "plays": g["plays"], "drives": g["drives"],
               "box": {old[t]: {k: int(v) if v == int(v) else v for k, v in b.items()} for t, b in g["box"].items()},
               "fl": [flags[gid, False], flags[gid, True]]}
        if gid in pick:
            t, pred, won = pick[gid]
            out["pick"] = [old[t], pred, won]
        return out

    for f in glob.glob(os.path.join(OUT, f"{y}-*.json")):
        os.remove(f)
    _, _, ids = pbp.build(plays, OUT, name=str(y) + "-{:02d}.json", edit=edit, post=True)
    size = sum(os.path.getsize(f) for f in glob.glob(os.path.join(OUT, f"{y}-*.json")))
    return f"pastgames {y}: {len(ids)} games, {size / 1e6:.1f} MB"


def main():
    done = [s["season"] for s in load(os.path.join(DATA, "history", "seasons.json"))["seasons"]]
    args = sys.argv[1:]
    want = done if "--all" in args else [int(a) for a in args] if args else [y for y in done if not glob.glob(os.path.join(OUT, f"{y}-*.json"))]
    if not want:
        print("pastgames: every finished season is built")
        return
    os.makedirs(OUT, exist_ok=True)
    with ProcessPoolExecutor(min(3, os.cpu_count() or 1)) as pool:
        for line in pool.map(build, want):
            print(line, flush=True)


if __name__ == "__main__":
    main()
