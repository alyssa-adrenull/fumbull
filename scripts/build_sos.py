"""Next season's strength of schedule for every team and fantasy position -> web/data/sos.json.

Until the NFL releases next season's schedule (usually May), the opponents come from the scheduling formula:
  6 division games, 4 against a rotating same-conference division (3-year cycle), 4 against a rotating
  other-conference division (4-year cycle), 2 against same-place finishers from the other two same-conference
  divisions, and a 17th game against the same-place finisher from a rotating other-conference division
  (also a 4-year cycle). Same-place games use this season's division finish (current standings until it ends).
The rotations are read from past schedules in raw/games.csv, so nothing is hard-coded per year.
Once raw/games.csv has next season's regular-season games, those are used instead (with weeks and home/away).

Strength measures, from this season's data in web/data/teams.json:
  - opponents' combined record and win %
  - average opponent point differential per game
  - fantasy points the opponents allow per game to QB, RB, WR, TE, K, and D/ST (higher = easier)
"""
import csv
import json
import os
from collections import Counter, defaultdict

ROOT = os.path.join(os.path.dirname(__file__), "..")
DATA = os.path.join(ROOT, "web", "data")
POS = ["QB", "RB", "WR", "TE", "K", "DEF"]
FIX = {"OAK": "LV", "SD": "LAC", "STL": "LA"}


def load():
    t = json.load(open(os.path.join(DATA, "teams.json")))
    teams = t if isinstance(t, list) else t["teams"]
    meta = json.load(open(os.path.join(DATA, "meta.json")))
    with open(os.path.join(ROOT, "raw", "games.csv"), newline="") as f:
        games = [g for g in csv.DictReader(f) if g["game_type"] == "REG"]
    return teams, meta, games


def div_pairs(games, season, divof):
    """Division pairs that played all 16 games between them in a season, and the 17th-game pairs."""
    c = Counter()
    for g in games:
        if int(g["season"]) != season:
            continue
        a, h = divof.get(FIX.get(g["away_team"], g["away_team"])), divof.get(FIX.get(g["home_team"], g["home_team"]))
        if a and h and a != h:
            c[tuple(sorted((a, h)))] += 1
    full = {k for k, v in c.items() if v >= 15}  # 15 allows one cancelled game (2022)
    seventeenth = {k for k, v in c.items() if v == 4 and k[0][:3] != k[1][:3]}
    return full, seventeenth


def standings_place(teams):
    """Division finish 1-4 by win %, then point differential (a simplification of the tiebreakers)."""
    place, by = {}, defaultdict(list)
    for t in teams:
        by[t["conf"] + " " + t["div"]].append(t)
    for d, ts in by.items():
        ts.sort(key=lambda t: (-(t["w"] + t["t"] / 2) / max(1, t["w"] + t["l"] + t["t"]), -(t["pf"] - t["pa"])))
        for i, t in enumerate(ts):
            place[t["id"]] = i + 1
    return place, by


def formula_opponents(teams, games, season, nxt):
    divof = {t["id"]: t["conf"] + " " + t["div"] for t in teams}
    intra, _ = div_pairs(games, nxt - 3, divof)
    inter, _ = div_pairs(games, nxt - 4, divof)
    _, sev = div_pairs(games, nxt - 4, divof)
    place, by = standings_place(teams)
    pair = lambda pairs, d, same_conf: next((b if a == d else a for a, b in pairs if d in (a, b) and (a[:3] == b[:3]) == same_conf), None)
    out = {}
    for t in teams:
        d = divof[t["id"]]
        opp = [(x["id"], "Division") for x in by[d] if x["id"] != t["id"]] * 2
        rd = pair(intra, d, True)
        xd = pair(inter, d, False)
        sd = pair(sev, d, False)
        opp += [(x["id"], "Rotation") for x in by[rd]] if rd else []
        opp += [(x["id"], "Rotation") for x in by[xd]] if xd else []
        others = [x for x in by if x[:3] == d[:3] and x not in (d, rd)]
        for od in others:
            opp += [(x["id"], "Same place") for x in by[od] if place[x["id"]] == place[t["id"]]]
        if sd:
            opp += [(x["id"], "17th game") for x in by[sd] if place[x["id"]] == place[t["id"]]]
        out[t["id"]] = [{"o": o, "why": why} for o, why in opp]
    return out, place


def released_opponents(games, nxt):
    out = defaultdict(list)
    for g in games:
        if int(g["season"]) != nxt:
            continue
        a, h, wk = FIX.get(g["away_team"], g["away_team"]), FIX.get(g["home_team"], g["home_team"]), int(g["week"])
        out[a].append({"o": h, "wk": wk, "at": 1})
        out[h].append({"o": a, "wk": wk, "at": 0})
    for v in out.values():
        v.sort(key=lambda x: x["wk"])
    return dict(out)


def main():
    teams, meta, games = load()
    season = meta["season"]
    nxt = season + 1
    T = {t["id"]: t for t in teams}
    rel = released_opponents(games, nxt)
    released = len(rel) >= 32 and all(len(v) >= 17 for v in rel.values())
    if released:
        opps, place = rel, standings_place(teams)[0]
    else:
        opps, place = formula_opponents(teams, games, season, nxt)
    gp = lambda t: max(1, t["w"] + t["l"] + t["t"])
    rows = []
    for tid, os_ in opps.items():
        if tid not in T:
            continue
        o = [T[x["o"]] for x in os_ if x["o"] in T]
        w = sum(x["w"] for x in o) + sum(x["t"] for x in o) / 2
        g = sum(gp(x) for x in o)
        rows.append({
            "id": tid, "n": len(o), "w": sum(x["w"] for x in o), "l": sum(x["l"] for x in o), "t": sum(x["t"] for x in o),
            "pct": round(w / g, 3) if g else 0,
            "pd": round(sum((x["pf"] - x["pa"]) / gp(x) for x in o) / len(o), 2) if o else 0,
            "fp": {p: round(sum((x.get("allowed") or {}).get(p, 0) for x in o) / len(o), 2) if o else 0 for p in POS},
            "opps": os_,
        })
    # ranks: 1 = easiest schedule
    for key, lo_easy in (("pct", True), ("pd", True)):
        for i, r in enumerate(sorted(rows, key=lambda r: r[key] if lo_easy else -r[key])):
            r.setdefault("rk", {})[key] = i + 1
    for p in POS:
        for i, r in enumerate(sorted(rows, key=lambda r: -r["fp"][p])):
            r["rk"][p] = i + 1
    rows.sort(key=lambda r: r["rk"]["pct"])
    final = all(gp(t) >= 17 for t in teams)
    out = {"season": nxt, "from": season, "released": released, "final": final, "week": meta.get("lastWeek"),
           "place": place, "teams": rows}
    with open(os.path.join(DATA, "sos.json"), "w") as f:
        json.dump(out, f, separators=(",", ":"))
    print(f"sos.json: {nxt}, {'released schedule' if released else 'formula'}, {len(rows)} teams, opponents {sorted(set(r['n'] for r in rows))}")


if __name__ == "__main__":
    main()
