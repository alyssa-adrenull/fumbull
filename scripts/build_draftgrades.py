"""Draft class report cards: how every team's draft class since 2000 turned out, graded against the league.

  python3 scripts/build_draftgrades.py     raw/draft_picks.csv (nflverse, with Pro Football Reference's Approximate Value)
                                            -> web/data/draftgrades/index.json and web/data/draftgrades/<year>.json

How a class is graded: each pick is worth its player's career Approximate Value (AV, weighted, from Pro Football
Reference via nflverse; a player who never played counts 0). What a pick "should" have given is the AV a pick in
that slot got in the same class, from a curve AV = a + b x ln(pick) fitted to the whole class, so every class is
judged against its own draft year (older classes have had longer to pile up AV, newer ones less). A team's class
score is the sum of AV over expected across its picks; teams are ranked within the year and given a letter, from
A+ (top 6%) to F (bottom 10%). The last three classes are early grades: players are still growing into them.

index.json: {"built", "years", "early": [years], "t": {year: {team: [score, grade, rank, picks, AV, expected AV]}},
             "best": [[year, team, score, grade], ...20], "worst": [...20]}
<year>.json: {"year", "p": [[team, round, pick, name, pos, college, AV, expected, pro bowls, all-pros, games,
                             seasons started, gsis id, verdict], ...]}   verdict: "Star", "Steal", "Bust" or ""
"""
import csv
import datetime as dt
import json
import math
import os
import sys
from collections import defaultdict

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
OUT = os.path.join(ROOT, "web", "data", "draftgrades")
# Pro Football Reference team codes -> Fumbull's (franchises keep their history through moves)
TM = {"GNB": "GB", "KAN": "KC", "LAR": "LA", "STL": "LA", "LVR": "LV", "OAK": "LV", "NOR": "NO", "NWE": "NE",
      "SDG": "LAC", "SFO": "SF", "TAM": "TB"}
GRADES = [(0.94, "A+"), (0.84, "A"), (0.75, "A-"), (0.66, "B+"), (0.56, "B"), (0.47, "B-"), (0.38, "C+"),
          (0.28, "C"), (0.19, "C-"), (0.10, "D")]


def num(v):
    try:
        x = float(v)
        return 0.0 if x != x else x
    except (TypeError, ValueError):
        return 0.0


def fit(rows):
    """Least squares AV = a + b ln(pick) for one class."""
    xs = [math.log(int(r["pick"])) for r in rows]
    ys = [num(r["w_av"]) for r in rows]
    n = len(xs)
    mx, my = sum(xs) / n, sum(ys) / n
    sxx = sum((x - mx) ** 2 for x in xs) or 1
    b = sum((x - mx) * (y - my) for x, y in zip(xs, ys, strict=True)) / sxx
    return lambda pick: max(0.0, my + b * (math.log(pick) - mx))


def grade(p):
    return next((g for cut, g in GRADES if p >= cut), "F")


def main():
    path = os.path.join(ROOT, "raw", "draft_picks.csv")
    if not os.path.exists(path):
        print("build_draftgrades: raw/draft_picks.csv missing, skipped")
        return 0
    rows = [r for r in csv.DictReader(open(path)) if int(r["season"]) >= 2000 and r["pick"]]
    by_year = defaultdict(list)
    for r in rows:
        by_year[int(r["season"])].append(r)
    years = sorted(y for y, rs in by_year.items() if sum(num(r["w_av"]) for r in rs) > 0)
    os.makedirs(OUT, exist_ok=True)
    idx = {"built": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d %H:%M UTC"), "years": years, "early": years[-3:], "t": {}}
    allc = []
    for y in years:
        rs = sorted(by_year[y], key=lambda r: int(r["pick"]))
        exp = fit(rs)
        resid = sorted(num(r["w_av"]) - exp(int(r["pick"])) for r in rs)
        steal = resid[int(len(resid) * 0.9)]  # top tenth of the class over expectation
        team = defaultdict(lambda: [0.0, 0, 0.0, 0.0])
        out = []
        for r in rs:
            pk, av = int(r["pick"]), num(r["w_av"])
            e = exp(pk)
            t = TM.get(r["team"], r["team"])
            pb, ap = int(num(r["probowls"])), int(num(r["allpro"]))
            if ap or pb >= 3:
                v = "Star"
            elif av - e >= max(steal, 6):
                v = "Steal"
            elif int(r["round"]) <= 2 and e >= 8 and av < 0.35 * e and y <= years[-3]:
                v = "Bust"
            else:
                v = ""
            out.append([t, int(r["round"]), pk, r["pfr_player_name"], r["position"], r["college"], round(av), round(e, 1), pb, ap,
                        int(num(r["games"])), int(num(r["seasons_started"])), r["gsis_id"] or None, v])
            tt = team[t]
            tt[0] += av - e
            tt[1] += 1
            tt[2] += av
            tt[3] += e
        ranked = sorted(team, key=lambda t: -team[t][0])
        n = len(ranked)
        idx["t"][y] = {}
        for i, t in enumerate(ranked):
            s, k, av, e = team[t]
            g = grade(1 - i / max(1, n - 1)) if n > 1 else "C"
            idx["t"][y][t] = [round(s, 1), g, i + 1, k, round(av), round(e)]
            allc.append([y, t, round(s, 1), g])
        with open(os.path.join(OUT, f"{y}.json"), "w") as f:
            json.dump({"year": y, "p": out}, f, separators=(",", ":"))
    done = [c for c in allc if c[0] not in idx["early"]]
    idx["best"] = sorted(done, key=lambda c: -c[2])[:20]
    idx["worst"] = sorted(done, key=lambda c: c[2])[:20]
    with open(os.path.join(OUT, "index.json"), "w") as f:
        json.dump(idx, f, separators=(",", ":"))
    print(f"draftgrades: {len(years)} classes ({years[0]}-{years[-1]}), best {idx['best'][0]}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
