#!/usr/bin/env python3
"""Scorigami (#scorigami, game pages, team pages): every final score in pro football history and how often it has happened.

Every NFL game since 1920, playoffs included, plus the AFL (1960 to 1969) and the AAFC (1946 to 1949), which is how
scorigami is usually counted: 1,103 different scores through December 21, 2026, the same as the published count.

Inputs (build_legacy.py's games() downloads the first one when it's missing):
  raw/nfl_games_538.csv        FiveThirtyEight's games before 1999 (CC BY 4.0)
  raw/games.csv                nfldata schedules and results, 1999 on
  scripts/facts/franchises.txt, old_teams.txt   team names over the years

A game is a row [date as yyyymmdd, away, home, away score, home score, kind, week]: kind 0 regular season, 1 playoffs.
Since 1999 teams have that season's abbreviation (OAK, SD, STL), so <season>_<week>_<away>_<home> is the game's id;
before that the week is 0 and teams are FiveThirtyEight's codes with today's abbreviation for today's teams.

Writes web/data/scorigami/:
  scores.json   {"n": games, "s": [[winner, loser, times, first game, last game], ...], "cur": [this season's game ids],
                 "names": {code: [[from season, name], ...]}, "t": {team: [games, different scores, NFL firsts, last first]}}
  games.json    every game, oldest first
  <TEAM>.json   the team's games, oldest first. The 1943 Steagles and the 1944 Card-Pitt count for both of their teams.
"""
import csv
import json
import os

from build_legacy import RAW, TEAMS, WEB, eras, facts, games

OUT = os.path.join(WEB, "scorigami")


def rows():
    """(sort key, row, home and away as today's codes) for every finished game."""
    old = {}
    with open(os.path.join(RAW, "games.csv"), newline="") as f:
        for x in csv.DictReader(f):
            old[x["game_id"]] = (x["away_team"], x["home_team"], int(x["week"]), x["gametime"])
    out = []
    for g in games():
        if g["hs"] is None or g["as"] is None:
            continue
        a, h, wk, tm = old[g["gid"]] if g["gid"] else (g["away"], g["home"], 0, "")
        r = [int(g["date"].replace("-", "")), a, h, g["as"], g["hs"], 1 if g["po"] else 0, wk]
        out.append(((r[0], tm, a), r, (g["away"], g["home"]), g["season"]))
    out.sort(key=lambda x: x[0])
    return out


def save(name, d):
    with open(os.path.join(OUT, name), "w", encoding="utf-8") as f:
        json.dump(d, f, separators=(",", ":"), ensure_ascii=False)


def main():
    os.makedirs(OUT, exist_ok=True)
    names, both = {t: v for t, v in eras().items()}, {}
    for r in facts("old_teams.txt"):
        code, _, y = r[0].partition("@")
        names.setdefault(code, []).append([int(y or 0), r[1]])
        if len(r) > 2:
            both[code] = r[2].split()
    R = rows()
    last = R[-1][3]
    missing = {t for _, _, ts, _ in R for t in ts} - set(names)
    if missing:
        raise SystemExit(f"old_teams.txt has no name for {sorted(missing)}")
    score, team, first = {}, {t: [] for t in TEAMS}, {t: [0, None] for t in TEAMS}
    for _, r, ts, _ in R:
        k = (max(r[3], r[4]), min(r[3], r[4]))
        new = k not in score
        s = score.setdefault(k, [k[0], k[1], 0, r, r])
        s[2] += 1
        s[4] = r
        for t in dict.fromkeys(x for c in ts for x in both.get(c, [c])):
            if t in team:
                team[t].append(r)
                if new:
                    first[t] = [first[t][0] + 1, r]
    save("scores.json", {"n": len(R), "s": sorted(score.values(), key=lambda s: (s[0], s[1])),
                         "cur": [f"{y}_{r[6]:02d}_{r[1]}_{r[2]}" for _, r, _, y in R if y == last], "names": names,
                         "t": {t: [len(g), len({(max(r[3:5]), min(r[3:5])) for r in g}), *first[t]] for t, g in team.items()}})
    save("games.json", [r for _, r, _, _ in R])
    for t, g in team.items():
        save(f"{t}.json", g)
    print(f"scorigami: {len(R)} games, {len(score)} different scores")


if __name__ == "__main__":
    main()
