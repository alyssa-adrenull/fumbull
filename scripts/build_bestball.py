#!/usr/bin/env python3
"""The player list for best ball drafts: web/data/bestball.json, read by the draft room (web/bestball.js) and by the
accounts server, which checks picks against it and autopicks from it.

  {"season": 2027, "players": [[id, name, pos, team, age next September, [proj PPR, half, standard], [rank PPR, half, standard]], ...]}

Quarterbacks, running backs, receivers, and tight ends only. Projections follow the draft kit (web/draftkit.js): points per
game this season and last (last counts half), weighted by games played, times 17, adjusted for age. The rank is by points
over the last player a 12-team best ball league would start or lean on at the position. Players on a roster without enough
games to project are listed after everyone else, with a projection of 0, so they can still be drafted by name.
Usage: python3 scripts/build_bestball.py   (after build_data.py; raw/roster.csv and raw/roster_next.csv add the players without stats)
"""
import csv
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA, RAW = os.path.join(ROOT, "web", "data"), os.path.join(ROOT, "raw")
POS = ("QB", "RB", "WR", "TE")
FORMATS = ("ppr", "half", "std")
DEPTH = {"QB": 18, "RB": 40, "WR": 54, "TE": 16}  # the replacement player at each position in a 12-team best ball league
PEAK = {"QB": 36, "RB": 27, "WR": 30, "TE": 31}
MIN_GAMES = 4  # this season's games plus half of last season's


def load(name):
    with open(os.path.join(DATA, name)) as f:
        return json.load(f)


def age_factor(pos, age):
    """draftkit.js's age curve, for the age a player will be next September."""
    if not age or age <= PEAK[pos]:
        return 1.05 if age and age <= 23 else 1
    return max(0.7, 1 - 0.08 * (age - PEAK[pos]))


def last_season(trends, pid, season):
    """(games, [points per game in each format]) for one season, or (0, None)."""
    row = trends["players"].get(pid)
    ix = {k: i + 2 for i, k in enumerate(trends["cols"])}
    r = next((x for x in reversed(row[2]) if x[0] == season), None) if row else None
    if not r or not r[ix["games"]]:
        return 0, None
    g, std, ppr = r[ix["games"]], r[ix["fantasy_points"]] or 0, r[ix["fantasy_points_ppr"]] or 0
    return g, [ppr / g, (ppr + std) / 2 / g, std / g]


def main():
    season, trends = load("meta.json")["season"], load(os.path.join("history", "trends.json"))
    pool = {}
    for p in load("players.json"):
        if p["pos"] in POS:
            pool[p["id"]] = {"name": p["name"], "pos": p["pos"], "team": p.get("team") or "", "age": int(p.get("age") or 0), "wk": p["wk"]}
    for name in ("roster_next.csv", "roster.csv"):  # next season's rosters, once nflverse has them, win for teams and rookies
        path = os.path.join(RAW, name)
        if not os.path.exists(path):
            continue
        with open(path, newline="") as f:
            for r in csv.DictReader(f):
                pid = r["gsis_id"]
                if not pid or r["position"] not in POS or r["status"] in ("CUT", "RET"):
                    continue
                if pid in pool:
                    if name == "roster_next.csv":
                        pool[pid]["team"] = r["team"]
                else:
                    born = r.get("birth_date") or ""
                    pool[pid] = {"name": r["full_name"], "pos": r["position"], "team": r["team"], "age": season - int(born[:4]) if born else 0, "wk": []}
    rows = []
    for pid, p in pool.items():
        g, (pg, prev) = len(p["wk"]), last_season(trends, pid, season - 1)
        w, age = g + pg / 2, p["age"] + 1 if p["age"] else 0
        proj = [0, 0, 0]
        if w >= MIN_GAMES:
            f = age_factor(p["pos"], age)
            proj = [round((sum(x.get(k) or 0 for x in p["wk"]) + (prev[i] * pg / 2 if prev else 0)) / w * f * 17, 1) for i, k in enumerate(FORMATS)]
        rows.append([pid, p["name"], p["pos"], p["team"], age, proj, [0, 0, 0]])
    for i in range(len(FORMATS)):
        base = {}
        for pos in POS:
            best = sorted((r[5][i] for r in rows if r[2] == pos), reverse=True)
            base[pos] = best[min(DEPTH[pos], len(best)) - 1] if best else 0
        for n, r in enumerate(sorted(rows, key=lambda r: (r[5][i] <= 0, base[r[2]] - r[5][i], r[1])), 1):
            r[6][i] = n
    rows.sort(key=lambda r: r[6][0])
    with open(os.path.join(DATA, "bestball.json"), "w") as f:
        json.dump({"season": season + 1, "players": rows}, f, separators=(",", ":"), ensure_ascii=False)
    print(f"bestball: {len(rows)} players for {season + 1}, {sum(r[5][0] > 0 for r in rows)} projected")


if __name__ == "__main__":
    main()
