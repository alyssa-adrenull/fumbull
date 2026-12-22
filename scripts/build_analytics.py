#!/usr/bin/env python3
"""Advanced analytics for every team, passer, runner, and receiver, one file a season: web/data/analytics/<year>.json,
and index.json with the seasons and each team's Bull rating and rank in every one.
Used by web/analytics.js (#analytics, and cards on team and player pages).

  python3 scripts/build_analytics.py             this season (raw/pbp.csv.gz), and any finished season without a file
  python3 scripts/build_analytics.py --all       every season since 1999 (about a minute, plus 450 MB of downloads)
  python3 scripts/build_analytics.py 2011 2024   just these

From nflverse play by play, regular season, runs and passes only (no kneel-downs, spikes, two-point tries, or plays wiped out by a penalty).

  EPA    nflverse's expected points added
  ysr    yardage success rate: 40% of the yards to go on 1st down, 60% on 2nd, all of them on 3rd and 4th, and no turnover
  sr     EPA success rate: EPA above zero (the success rate on the rest of the site)
  wpa    nflverse's win probability added, in wins (1.00 = from no chance to a sure win)
  cpoe, adot   from 2006, when air yards begin
  Bull rating  our own opponent-adjusted value (the same idea as FTN's DVOA, but not its formula or its numbers):
    1. A play is worth 70% its EPA (capped at 4 either way) and 30% its yardage success, put on the same scale.
    2. Take away what the league averaged that season on the same down, distance, and part of the field.
    3. Plays when a team's win chance is under 5% or over 95% count 40%.
    4. A ridge regression splits what's left between the offense, the defense, and home field, for every team at once.
       The ridge (PRIOR average plays for each unit) pulls small samples toward average.
    Teams: points a game better than average. Players: points per 100 plays better than average, after taking out the
    defenses they faced and home field; not pulled toward average, so the page asks for a minimum number of plays.
  Checked on 2006 to 2025: ratings through each week, from week 4 on, against the next week's margins (3,944 games). The correlation is
  0.388, against 0.372 for plain EPA per play and 0.309 for success rate.
"""
import json
import os
import sys
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_special import FIRST, RAW, ROOT, fr, names, pages, past_path  # noqa: E402
from pbp import f, plays_in  # noqa: E402

OUT = os.path.join(ROOT, "web", "data", "analytics")
AIR = 2006  # the first season with air yards and CPOE
NO_TARGETS = range(2003, 2009)  # incomplete passes don't name the receiver
CAP, MIX, PRIOR, BLOWOUT = 4, 0.7, 400, 0.4
LEAST = {"pass": 20, "rush": 10, "rec": 10}  # plays needed to be in the file at all

# bull, off, def: points a game (off + def = bull). po, ro, pd, rd: passing and rushing offense and defense, points per 100 plays.
# For the defense, bull numbers are better when higher; the rest is what it allowed. wpa_d is wins added by the defense.
TEAM = ["g", "bull", "off", "def", "po", "ro", "pd", "rd", "epa", "epa_d", "ysr", "ysr_d", "sr", "sr_d", "wpa", "wpa_d", "adot", "adot_d", "cpoe", "cpoe_d"]
# n: dropbacks, designed runs, or targets. page: 1 if the player has a career page. tw: WPA on passes, runs, and targets together.
PLAYER = ["id", "name", "page", "team", "n", "bull", "epa", "epa_n", "ysr", "sr", "wpa", "tw", "adot", "cpoe"]


def zone(yl):
    return 0 if yl <= 10 else 1 if yl <= 20 else 2 if yl <= 50 else 3 if yl <= 80 else 4


def dist(tg):
    return 0 if tg <= 2 else 1 if tg <= 6 else 2 if tg <= 9 else 3 if tg == 10 else 4


def solve(A, b):
    """x for Ax = b, by Gaussian elimination (A is symmetric and positive definite, so no pivoting)."""
    n = len(b)
    A = [row[:] + [v] for row, v in zip(A, b)]
    for i in range(n):
        p = A[i]
        for r in range(i + 1, n):
            row = A[r]
            m = row[i] / p[i]
            if m:
                for c in range(i, n + 1):
                    row[c] -= m * p[c]
    x = [0.0] * n
    for i in range(n - 1, -1, -1):
        x[i] = (A[i][n] - sum(A[i][c] * x[c] for c in range(i + 1, n))) / A[i][i]
    return x


def ridge(plays, teams, prior):
    """({team: offense}, {team: defense}, average, home edge) in value per play. Defense is what it allows, so lower is better."""
    n = len(teams)
    ix = {t: i for i, t in enumerate(teams)}
    A = [[0.0] * (2 * n + 2) for _ in range(2 * n + 2)]
    b = [0.0] * (2 * n + 2)
    pairs = defaultdict(lambda: [0.0, 0.0])
    for p in plays:  # every play between the same two teams at the same site looks alike to the regression
        s = pairs[(p["o"], p["d"], p["home"])]
        s[0] += p["w"]
        s[1] += p["w"] * p["v"]
    for (o, d, h), (w, wv) in pairs.items():
        cols = ((ix[o], 1), (n + ix[d], 1), (2 * n, 1), (2 * n + 1, h))
        for i, a in cols:
            b[i] += a * wv
            for j, c in cols:
                A[i][j] += a * c * w
    for i in range(2 * n):
        A[i][i] += prior
    A[2 * n + 1][2 * n + 1] += 1e-6
    x = solve(A, b)
    return {t: x[i] for t, i in ix.items()}, {t: x[n + i] for t, i in ix.items()}, x[2 * n], x[2 * n + 1]


def read(path):
    """The plays that count, each a dict."""
    out = []
    for r in plays_in(path):
        if (r["season_type"] != "REG" or r["play_type"] not in ("pass", "run") or not r["posteam"] or r["qb_kneel"] == "1" or r["qb_spike"] == "1"
                or r["two_point_attempt"] == "1" or r["epa"] in ("", "NA") or not f(r["down"])):
            continue
        down, togo, yds, epa = int(f(r["down"])), f(r["ydstogo"]), f(r["yards_gained"]), f(r["epa"])
        is_pass = r["qb_dropback"] == "1"
        throw = is_pass and r["pass_attempt"] == "1" and r["sack"] != "1" and r["qb_scramble"] != "1"
        turnover = r["interception"] == "1" or r["fumble_lost"] == "1"
        wp = f(r["wp"]) if r["wp"] not in ("", "NA") else 0.5
        out.append({
            "wk": int(r["week"]), "gid": r["game_id"], "o": fr(r["posteam"]), "d": fr(r["defteam"]), "home": 1 if r["posteam"] == r["home_team"] else -1,
            "pass": is_pass, "epa": epa, "ys": int(yds >= {1: 0.4, 2: 0.6}.get(down, 1) * togo - 1e-9 and not turnover), "s": int(epa > 0), "wpa": f(r["wpa"]),
            "sit": (down, dist(togo), zone(f(r["yardline_100"]))), "w": BLOWOUT if wp < 0.05 or wp > 0.95 else 1,
            "air": f(r["air_yards"]) if throw and r["air_yards"] not in ("", "NA") else None,
            "cpoe": f(r["cpoe"]) if throw and r["cpoe"] not in ("", "NA") else None,
            "qb": (r["passer_player_id"] or (r["rusher_player_id"] if r["qb_scramble"] == "1" else ""), r["passer_player_name"] or r["rusher_player_name"]) if is_pass else None,
            "rb": (r["rusher_player_id"], r["rusher_player_name"]) if not is_pass else None,
            "wr": (r["receiver_player_id"], r["receiver_player_name"]) if throw else None})
    return out


def value(plays):
    """Sets v on every play: how much better it went than an average one in the same situation."""
    def over(vals):
        s = defaultdict(lambda: [0.0, 0])
        for p, v in zip(plays, vals):
            s[p["sit"]][0] += v
            s[p["sit"]][1] += 1
        mean = sum(vals) / len(vals)
        return [v - (s[p["sit"]][0] + mean * 20) / (s[p["sit"]][1] + 20) for p, v in zip(plays, vals)]  # rare spots lean on the overall average
    e, s = over([max(-CAP, min(CAP, p["epa"])) for p in plays]), over([p["ys"] for p in plays])
    k = (sum(x * x for x in e) / max(1e-9, sum(x * x for x in s))) ** 0.5
    for p, a, b in zip(plays, e, s):
        p["v"] = MIX * a + (1 - MIX) * k * b


def mean(vals, d):
    vals = [v for v in vals if v is not None]
    return round(sum(vals) / len(vals), d) if vals else None


def stats(plays, y):
    air = y >= AIR
    return {"epa": mean((p["epa"] for p in plays), 3), "ysr": mean((p["ys"] for p in plays), 3), "sr": mean((p["s"] for p in plays), 3),
            "adot": mean((p["air"] for p in plays), 1) if air else None, "cpoe": mean((p["cpoe"] for p in plays), 1) if air else None}


def build(y, path):
    plays = read(path)
    if not plays:
        return None
    value(plays)
    off, dfn, games = defaultdict(list), defaultdict(list), defaultdict(set)
    for p in plays:
        off[p["o"]].append(p)
        dfn[p["d"]].append(p)
        games[p["o"]].add(p["gid"])
    teams = sorted(off)
    per_game = len(plays) / sum(len(g) for g in games.values())  # an average offense's plays a game
    kinds = {k: [p for p in plays if p["pass"] == (k == "pass")] for k in ("pass", "rush")}
    O, D, _, _ = ridge(plays, teams, PRIOR)
    by = {k: ridge(v, teams, PRIOR * len(v) / len(plays)) for k, v in kinds.items()}

    T = {}
    for t in teams:
        a, b = stats(off[t], y), stats(dfn[t], y)
        o = {"g": len(games[t]), "off": O[t] * per_game, "def": -D[t] * per_game,
             "po": by["pass"][0][t] * 100, "ro": by["rush"][0][t] * 100, "pd": -by["pass"][1][t] * 100, "rd": -by["rush"][1][t] * 100,
             **a, **{k + "_d": v for k, v in b.items()}, "wpa": sum(p["wpa"] for p in off[t]), "wpa_d": -sum(p["wpa"] for p in dfn[t])}
        o["off"], o["def"] = round(o["off"], 1), round(o["def"], 1)
        o["bull"] = o["off"] + o["def"]  # from the rounded parts, so they add up on the page
        T[t] = [round(o[k], 2 if k.startswith("wpa") else 3 if k[:3] in ("epa", "ysr") or k in ("sr", "sr_d") else 1) + 0 if o[k] is not None else None for k in TEAM]

    full, known = names(), pages()
    wpa = defaultdict(float)
    groups = {"pass": ("qb", "pass"), "rush": ("rb", "rush"), "rec": ("wr", "pass")}
    G = {}
    for g, (who, _) in groups.items():
        G[g] = defaultdict(list)
        for p in plays:
            if p[who] and p[who][0]:
                G[g][p[who][0]].append(p)
                wpa[p[who][0]] += p["wpa"]
    out = {}
    for g, (_, kind) in groups.items():
        if g == "rec" and y in NO_TARGETS:
            out[g] = []
            continue
        D2, home = by[kind][1], by[kind][3]
        adj = {pid: sum(p["v"] - D2[p["d"]] - home * p["home"] for p in ps) for pid, ps in G[g].items()}
        avg = sum(adj.values()) / sum(len(ps) for ps in G[g].values())  # an average dropback, run, or target
        rows = []
        for pid, ps in G[g].items():
            if len(ps) < LEAST[g]:
                continue
            s, last = stats(ps, y), ps[-1]
            rows.append([pid, full.get(pid) or last[groups[g][0]][1], int(pid in known), last["o"], len(ps), round((adj[pid] / len(ps) - avg) * 100, 1),
                         round(sum(p["epa"] for p in ps), 1), s["epa"], s["ysr"], s["sr"], round(sum(p["wpa"] for p in ps), 2), round(wpa[pid], 2),
                         s["adot"] if g != "rush" else None, s["cpoe"] if g == "pass" else None])
        out[g] = sorted(rows, key=lambda r: -r[5])
    lg = {k: {x: v for x, v in stats(ps, y).items() if v is not None} for k, ps in
          (("all", plays), *kinds.items(), ("rec", [p for p in plays if p["wr"] and p["wr"][0]]))}
    os.makedirs(OUT, exist_ok=True)
    dst = os.path.join(OUT, f"{y}.json")
    with open(dst, "w", encoding="utf-8") as fh:
        json.dump({"season": y, "wk": max(p["wk"] for p in plays), "team": TEAM, "player": PLAYER, "lg": lg, "t": T, **out}, fh, separators=(",", ":"), ensure_ascii=False)
    return f"analytics {y}: {len(T)} teams, {sum(len(v) for v in out.values())} player rows, {os.path.getsize(dst) // 1024} KB"


def past(y):
    return build(y, past_path(y))


def main():
    with open(os.path.join(ROOT, "web", "data", "history", "seasons.json")) as fh:
        done = [s["season"] for s in json.load(fh)["seasons"] if s["season"] >= FIRST]
    args = sys.argv[1:]
    want = done if "--all" in args else [int(x) for x in args] if args else [y for y in done if not os.path.exists(os.path.join(OUT, f"{y}.json"))]
    with ProcessPoolExecutor(min(3, os.cpu_count() or 1)) as pool:
        for line in pool.map(past, want):
            print(line, flush=True)
    now = os.path.join(RAW, "pbp.csv.gz")
    if os.path.exists(now):
        y = int(next(plays_in(now))["game_id"][:4])
        if y not in done:
            print(build(y, now) or f"analytics {y}: no plays yet")
    years, by = sorted((int(x[:-5]) for x in os.listdir(OUT) if x[:-5].isdigit()), reverse=True), defaultdict(list)
    for y in years:
        with open(os.path.join(OUT, f"{y}.json"), encoding="utf-8") as fh:
            t = {k: v[TEAM.index("bull")] for k, v in json.load(fh)["t"].items()}
        for k, v in t.items():
            by[k].append([y, v, 1 + sum(o > v for o in t.values())])
    with open(os.path.join(OUT, "index.json"), "w") as fh:
        json.dump({"seasons": years, "t": dict(sorted(by.items()))}, fh, separators=(",", ":"))


if __name__ == "__main__":
    main()
