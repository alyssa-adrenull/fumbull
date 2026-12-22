#!/usr/bin/env python3
"""How often each square of a football squares grid has hit: web/data/squares.json, for the #squares page.

A square is the last digit of each team's score at the end of the 1st quarter, halftime, the 3rd quarter, and the
game (overtime included). Counted from web/data/pastgames, every finished season since 1999, playoffs included, so it
only changes once a year (the yearly history build runs it).

  {"from", "to",
   "all" | "post" | "sb": {"n": games, "c": [4 lists, one per checkpoint, of 100 counts]},
        count d1 * 10 + d2: a Super Bowl has no home team, so every game counts both ways round (7-0 and 0-7) and each
        list adds up to twice the number of games
   "past": [[Super Bowl's roman numeral, season, AFC team, NFC team, [[AFC score, NFC score] at the 4 checkpoints]]], newest first}
"""
import glob
import json
import os

from espn_common import ABBR
from superbowl import DATA, confs, write


def scores(g):
    """[[away, home]] at the four checkpoints."""
    out, now, left = [], [0, 0], [1, 2, 3]
    for p in g["plays"]:
        while left and p[0] > left[0]:
            out.append(now)
            left.pop(0)
        now = [p[12], p[11]]
    return out + [now] * len(left) + [[g["as"], g["hs"]]]


def main():
    sets = {k: {"n": 0, "c": [[0] * 100 for _ in range(4)]} for k in ("all", "post", "sb")}
    conf, past, years = confs(), [], set()
    with open(os.path.join(DATA, "legacy", "superbowls.json")) as f:
        roman = {s["season"]: s["n"] for s in json.load(f)["sb"]}
    for path in sorted(glob.glob(os.path.join(DATA, "pastgames", "*.json"))):
        year, wk = map(int, os.path.basename(path)[:-5].split("-"))
        years.add(year)
        new = year >= 2021  # 17 games
        with open(path) as f:
            games = json.load(f).values()
        for g in games:
            pts = scores(g)
            for k in ["all"] + ["post"] * (wk > 17 + new) + ["sb"] * (wk == 21 + new):
                sets[k]["n"] += 1
                for c, (a, h) in zip(sets[k]["c"], pts):
                    c[a % 10 * 10 + h % 10] += 1
                    c[h % 10 * 10 + a % 10] += 1
            if wk == 21 + new:
                a, h = (ABBR.get(g[k], g[k]) for k in ("away", "home"))
                if conf[a] == "NFC":
                    a, h, pts = h, a, [x[::-1] for x in pts]
                past.append([roman.get(year, ""), year, a, h, pts])
    write(os.path.join(DATA, "squares.json"), {"from": min(years), "to": max(years), **sets, "past": past[::-1]})
    print(f"squares: {sets['all']['n']} games, {sets['post']['n']} playoff games, {sets['sb']['n']} Super Bowls")


if __name__ == "__main__":
    main()
