#!/usr/bin/env python3
"""Playoff seeds for every finished season since 1999 -> web/data/history/seeds.json, for the past playoff brackets.

  {"1999": {"AFC": ["JAX", "IND", "TEN", ...1 seed first], "NFC": [...]}, ...}   team ids as they were that season

nflverse doesn't list seeds, but the results give them away. Teams that skipped the wild card round are the top seeds,
wild card hosts come next, and the visitors last; better records come first within each group; and the matchups have to
fit the bracket (3 v 6, 4 v 5, and 2 v 7 since 2020; the 1 seed hosts the lowest seed left; the better seed hosts the
conference title game). That leaves exactly one order for all but three conferences since 1999, listed in KNOWN.
A season that fits no order, or more than one, is left out rather than guessed.

Run after build_history.py. Standard library only. Usage: build_seeds.py
"""
import glob
import itertools
import json
import os
import sys

HIST = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "web", "data", "history")
# two orders fit these: the seeds that year
KNOWN = {(2001, "AFC"): ["PIT", "NE", "OAK", "MIA", "BAL", "NYJ"], (2004, "AFC"): ["PIT", "NE", "IND", "SD", "NYJ", "DEN"],
         (2017, "AFC"): ["NE", "PIT", "JAX", "KC", "TEN", "BUF"]}


def orders(year, conf, teams, playoffs):
    """Every seeding of one conference that fits its records and results."""
    pct = {t["id"]: (t["w"] + t["t"] / 2) / (t["w"] + t["l"] + t["t"]) for t in teams}
    mine = {t["id"] for t in teams if t["div"].startswith(conf)}
    rd = {k: [(g["a"], g["h"], g["a"] if g["as"] > g["hs"] else g["h"]) for g in playoffs if g["rd"] == k and g["h"] in mine]
          for k in ("WC", "DIV", "CON")}
    if not (rd["WC"] and len(rd["DIV"]) == 2 and len(rd["CON"]) == 1):
        return []
    wild = {t for g in rd["WC"] for t in g[:2]}
    byes = [t for g in rd["DIV"] for t in g[:2] if t not in wild]
    n = len(wild) + len(byes)
    winners = 3 if year < 2002 else 4  # division winners take the top seeds, wild cards the rest
    out = []
    for top in itertools.permutations(byes):
        for games in itertools.permutations(rd["WC"]):
            order = list(top) + [g[1] for g in games] + [g[0] for g in games][::-1]  # hosts 3, 4 then visitors 5, 6
            seed = {t: i for i, t in enumerate(order, 1)}
            left = sorted([seed[t] for t in top] + [seed[g[2]] for g in games])
            if {(seed[a], seed[h]) for a, h, _ in rd["DIV"]} != {(left[3], left[0]), (left[2], left[1])}:
                continue
            if any(seed[h] > seed[a] for a, h, _ in rd["CON"]):
                continue
            if all(pct[order[i]] >= pct[order[i + 1]] for i in range(n - 1) if i + 1 != winners):
                out.append(order)
    return out


def main():
    out = {}
    for path in sorted(glob.glob(os.path.join(HIST, "season-*.json"))):
        with open(path) as f:
            s = json.load(f)
        year, got = s["season"], {}
        for conf in ("AFC", "NFC"):
            fits = orders(year, conf, s["teams"], s["playoffs"])
            known = KNOWN.get((year, conf))
            if known in fits:
                fits = [known]
            if len(fits) == 1:
                got[conf] = fits[0]
        if len(got) == 2:
            out[year] = got
        elif s["playoffs"]:
            print(f"seeds: {year} left out", file=sys.stderr)
    with open(os.path.join(HIST, "seeds.json"), "w") as f:
        json.dump(out, f, separators=(",", ":"))
    print(f"seeds: {len(out)} seasons")


if __name__ == "__main__":
    main()
