#!/usr/bin/env python3
"""Draft pick hit rates -> web/data/drafthits.json.

How often QBs, RBs, WRs, and TEs drafted in each round became fantasy starters in their first four seasons, for every
draft class since 1999 that has played four seasons. A "starter season" is a top-12 QB or TE, top-24 RB or top-36 WR
finish in full-season PPR points (the usual 12-team starter cut-offs).

Reads raw/draft_picks.csv (nflverse, CC-BY 4.0: draft year, round, pick, gsis id, position only) and
web/data/history/season-*.json (regular-season totals). Output:
  {"first": 1999, "last": 2022, "cut": {pos: n},
   "rounds": {pos: [[picks, hit, repeat], ...rounds 1-7]},     hit = 1+ starter seasons, repeat = 2+
   "r1": {pos: [[picks, hit, repeat] for picks 1-10, 11-20, 21-32]},
   "best": {pos: [[name, year, round, pick, starter seasons], ...]}   (the latest-round multi-season starters)}
Runs yearly with the history build (build-history.yml); needs no network beyond the draft file.
"""
import csv
import glob
import json
import os
import re

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
DATA = os.path.join(ROOT, "web", "data")
CUT = {"QB": 12, "RB": 24, "WR": 36, "TE": 12}
YEARS = 4


def main():
    seasons = {}
    for f in glob.glob(os.path.join(DATA, "history", "season-*.json")):
        s = json.load(open(f))
        ppr = s["cols"].index("fantasy_points_ppr") + 4
        by = {}
        for r in s["players"]:
            if r[2] in CUT:
                by.setdefault(r[2], []).append((r[ppr] or 0, r[0]))
        top = set()
        for pos, a in by.items():
            top |= {pid for _, pid in sorted(a, reverse=True)[:CUT[pos]]}
        seasons[s["season"]] = top
    first, last_season = min(seasons), max(seasons)
    last = last_season - YEARS + 1
    rounds = {p: [[0, 0, 0] for _ in range(7)] for p in CUT}
    r1 = {p: [[0, 0, 0] for _ in range(3)] for p in CUT}
    best = {p: [] for p in CUT}
    with open(os.path.join(ROOT, "raw", "draft_picks.csv"), newline="", encoding="utf-8") as fh:
        for r in csv.DictReader(fh):
            yr, rd, pk, pos, gid = int(r["season"]), int(r["round"] or 0), int(r["pick"] or 0), r["position"], r["gsis_id"]
            if pos == "FB":
                pos = "RB"
            if pos not in CUT or not first <= yr <= last or not 1 <= rd <= 7:
                continue
            n = sum(1 for y in range(yr, yr + YEARS) if gid and gid in seasons.get(y, ()))
            for cell in [rounds[pos][rd - 1]] + ([r1[pos][0 if pk <= 10 else 1 if pk <= 20 else 2]] if rd == 1 else []):
                cell[0] += 1
                cell[1] += n >= 1
                cell[2] += n >= 2
            if n >= 2 and rd >= 3:
                best[pos].append([re.sub(r"\s+", " ", r["pfr_player_name"]).strip(), yr, rd, pk, n])
    for pos in best:
        best[pos] = sorted(best[pos], key=lambda x: (-x[2], -x[4], x[3]))[:6]
    out = {"first": first, "last": last, "years": YEARS, "cut": CUT, "rounds": rounds, "r1": r1, "best": best}
    with open(os.path.join(DATA, "drafthits.json"), "w") as f:
        json.dump(out, f, separators=(",", ":"))
    print(f"drafthits.json: classes {first}-{last}; " + ", ".join(f"{p} R1 {rounds[p][0][1]}/{rounds[p][0][0]}" for p in CUT))


if __name__ == "__main__":
    main()
