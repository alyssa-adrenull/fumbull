#!/usr/bin/env python3
"""The Hall of Fame tracker (#halltracker, player pages): active players next to Hall of Famers at the same age.

  python3 scripts/build_halltracker.py      (daily refresh, after build_legacy.py and build_alltime.py)

Every finished season gets points:
  production, 0 to 20: the player's stats against that year's top players at the position (10 is one of the top
    starters; season_scores() in build_numbers.py). Offensive linemen have no stats, so theirs is always 0.
  honors: first-team All-Pro 20, second team 8 (when not on the first), Pro Bowl 12 (scripts/facts/honors.txt).
    Receivers and backs need some production that year (RETURN), so a returner's honors don't count
The score is those points added up through an age. Weights are rounded from a logistic regression of who got in on
career production and honors.

The chance: for each age, a logistic regression on every player whose career ended at least WAIT seasons ago (and
started late enough for the numbers to exist: START) asks how often a score like that by that age ended in Canton.
Positions share the slope and each has its own starting point. Tested by holding out a tenth of the players at a time
(--test), the chances match what happened. Kickers, punters, returners, and fullbacks are left out: too few have made it.

Writes web/data/halltracker.json:
  {"thru": last season with honors, "w": [first team, second team, pro bowl], "stats": {group: [stat, ...]},
   "n": {group: [players in the model, Hall of Famers among them]},
   "a": [[id, name, group, pos, team, page, chance on pace, chance if retired today, track], ...]   active, best chance first
   "h": [[id, name, group, pos, class, page, track], ...]                                           Hall of Famers
  track: [first age, [score, ...], [first team, ...], [second, ...], [pro bowls, ...], [[stat, ...], ...]], one entry per
  age, each a running career total; null for a stat not kept from the start of the career
"""
import glob
import os
import sys
from collections import Counter, defaultdict

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_alltime import gather, hall_flags, key  # noqa: E402
from build_numbers import DATA, dump, load  # noqa: E402

FIRST, SECOND, BOWL = 20, 8, 12
GROUPS = ["QB", "RB", "WR", "TE", "OL", "DL", "LB", "DB"]
START = {"QB": 1978, "RB": 1978, "WR": 1978, "TE": 1978, "OL": 1975, "DL": 1993, "LB": 1993, "DB": 1993}
WAIT = 7             # five years to be eligible, and a little time to get voted in
OLDEST = 42
KEEP = 0.01          # active players under a 1% chance both ways are left out
RETURN = 6           # honors for a receiver or back with less production than this were for returns or blocking
RETURNERS = {"devinhester"}
STATS = {"QB": ["passing_yards", "passing_tds"], "RB": ["rushing_yards", "tds"], "WR": ["receptions", "receiving_yards", "receiving_tds"],
         "TE": ["receptions", "receiving_yards", "receiving_tds"], "OL": [], "DL": ["def_sacks"], "LB": ["def_sacks", "def_interceptions"],
         "DB": ["def_interceptions"]}


def age(born, year):
    """Age on September 1 of the season, as on the rest of the site."""
    y, m, d = map(int, born.split("-"))
    return year - y - (1 if (m, d) > (9, 1) else 0)


def fit(x, y, ridge):
    w = np.zeros(x.shape[1])
    for _ in range(100):
        p = 1 / (1 + np.exp(-np.clip(x @ w, -30, 30)))
        step = np.linalg.solve((x.T * (p * (1 - p) + 1e-9)) @ x + ridge, x.T @ (p - y) + ridge @ w)
        w -= step
        if abs(step).max() < 1e-8:
            break
    return w


class Model:
    """One regression per age: a starting point for each position group and one shared slope on the square root of the
    score (the plain score was too sure of itself about players under 26 in --test)."""

    def __init__(self, rows, ages, use=None):
        self.w = {}
        for a in ages:
            r = [(g, s(a), hof) for n, (g, s, start, hof) in enumerate(rows) if start <= a and (use is None or use[n])]
            y = np.array([h for *_, h in r], float)
            self.w[a] = fit(self.x([g for g, *_ in r], [s for _, s, _ in r]), y, np.diag([0.02] * len(GROUPS) + [1e-3]))

    @staticmethod
    def x(gs, ss):
        return np.c_[np.eye(len(GROUPS))[[GROUPS.index(g) for g in gs]], np.sqrt(np.array(ss, float))]

    def __call__(self, g, score, a):
        a = min(max(a, min(self.w)), max(self.w))
        return float(1 / (1 + np.exp(-(self.x([g], [score]) @ self.w[a])[0])))


def season_lines():
    """{id: {year: {stat: value or None}}} for every regular season, before 1999 too when there's a line."""
    out = defaultdict(dict)
    for kind in ("legacy", "careers"):
        for path in glob.glob(os.path.join(DATA, "history", kind, "[0-9]*.json")):
            d = load(path)
            for pid, p in d["players"].items():
                for r in p["s"]:
                    v = dict(zip(d["cols"], r[2:]))
                    v["tds"] = (v["rushing_tds"] or 0) + (v["receiving_tds"] or 0)
                    out[pid][r[0]] = v
    return out


def main():
    season = load(os.path.join(DATA, "meta.json"))["season"]
    P, has_page, _ = gather(season)
    hall_flags(P)
    first = Counter(y for p in P.values() for y in p.ap)
    thru = max(y for y, n in first.items() if n >= 20 and y <= season)  # the last season whose All-Pro teams are on file
    lines = season_lines()

    def years(p):
        return {y for v in p.on.values() for y in v} | {y for _, y in p.val}

    def points(p):
        """{year: points}, finished seasons only"""
        out = Counter()
        if p.g != "OL":
            for (_, y), v in p.val.items():
                out[y] += v
        made = Counter(out)
        for ys, w in ((p.ap, FIRST), (p.ap2 - p.ap, SECOND), (p.pb, BOWL)):
            for y in ys:
                if p.g not in ("WR", "RB") or made[y] >= RETURN:
                    out[y] += w
        return {y: v for y, v in out.items() if y <= thru}

    def by_age(p, vals):
        """age -> total so far"""
        ages = sorted((age(p.born, y), v) for y, v in vals.items())
        return lambda a: sum(v for b, v in ages if b <= a)

    pool = {pid: p for pid, p in P.items() if p.g in GROUPS and p.born and years(p) and key(p.name) not in RETURNERS}
    done = [p for p in pool.values() if min(years(p)) >= START[p.g] and max(years(p)) <= thru - WAIT]
    rows = [(p.g, by_age(p, points(p)), age(p.born, min(years(p))), p.hof) for p in done]
    ages = range(22, OLDEST + 1)
    model = Model(rows, ages)
    if "--test" in sys.argv:
        test(rows, ages)

    def track(p):
        pts, ys = points(p), sorted(y for y in years(p) if y <= thru)
        a0, a1 = age(p.born, ys[0]), min(OLDEST + 3, age(p.born, ys[-1]))
        at = {age(p.born, y): y for y in ys}
        have = lines.get(p.pid, {})
        # a career total only means something when the first seasons have lines too
        whole = bool(have) and min(have) <= ys[0] + 1
        span, score, fst, snd, bowl, stat = range(a0, a1 + 1), [], [], [], [], []
        for a in span:
            upto = [y for b, y in at.items() if b <= a]
            last = max(upto)
            score.append(round(sum(v for y, v in pts.items() if y <= last)))
            fst.append(sum(y <= last for y in p.ap))
            snd.append(sum(y <= last for y in p.ap2 - p.ap))
            bowl.append(sum(y <= last for y in p.pb))
            stat.append([tidy(sum(v.get(k) or 0 for y, v in have.items() if y <= last)) if whole else None for k in STATS[p.g]])
        return [a0, score, fst, snd, bowl, stat]

    for pid, p in pool.items():
        p.pid = pid
    team = latest_team(season)
    active, hall = [], []
    for pid, p in pool.items():
        ys = years(p)
        if p.hof and min(ys) >= START[p.g]:
            hall.append([pid, p.name, p.g, p.pos, klass(p), int(pid in has_page), track(p)])
        elif not p.hof and p.pos != "FB" and pid in team and min(ys) <= thru:
            t = track(p)
            now, final = (round(model(p.g, t[1][-1], a), 3) for a in (t[0] + len(t[1]) - 1, OLDEST))
            if max(now, final) >= KEEP and t[1][-1]:  # no points yet says nothing either way
                active.append([pid, p.name, p.g, p.pos, team[pid], int(pid in has_page), now, final, t])
    active.sort(key=lambda r: (-r[6], -r[7], r[1]))
    hall.sort(key=lambda r: (r[2], -r[6][1][-1], r[1]))
    n = Counter(p.g for p in done)
    made = Counter(p.g for p in done if p.hof)
    path = os.path.join(DATA, "halltracker.json")
    dump(path, {"thru": thru, "w": [FIRST, SECOND, BOWL], "stats": STATS, "n": {g: [n[g], made[g]] for g in GROUPS}, "a": active, "h": hall})
    print(f"halltracker.json: {len(active)} active players and {len(hall)} Hall of Famers through {thru}, {os.path.getsize(path) // 1024} KB")


def tidy(x):
    return int(x) if x == int(x) else round(x, 1)


CLASS = {}


def klass(p):
    if not CLASS:
        for m in load(os.path.join(DATA, "legacy", "hof.json"))["m"]:
            CLASS.setdefault(key(m[1]), []).append(m)
    ms = CLASS.get(key(p.name), [])
    return max(m[0] for m in ms) if ms else None


def latest_team(season):
    """{id: team} for everyone on a roster this season"""
    import csv
    from build_alltime import fr
    from build_numbers import RAW, WORE
    out = {}
    with open(os.path.join(RAW, "roster_weekly.csv"), newline="") as fh:
        for r in csv.DictReader(fh):
            if r["season"] == str(season) and r["status"] in WORE and r["gsis_id"]:
                wk = int(float(r["week"] or 0))
                if wk >= out.get(r["gsis_id"], (0,))[0]:
                    out[r["gsis_id"]] = (wk, fr(r["team"]))
    return {i: t for i, (_, t) in out.items()}


def test(rows, ages):
    """Hold out a tenth of the players at a time and compare the chances with who got in."""
    fold = np.random.default_rng(1).integers(0, 10, len(rows))
    seen = []
    for f in range(10):
        m = Model(rows, ages, fold != f)
        for n in np.where(fold == f)[0]:
            g, s, start, hof = rows[n]
            seen += [(m(g, s(a), a), hof) for a in (25, 28, 31, 34) if a >= start]
    c = np.array(seen, float)
    for lo, hi in ((0, 0.02), (0.02, 0.1), (0.1, 0.25), (0.25, 0.5), (0.5, 0.75), (0.75, 0.9), (0.9, 1.01)):
        q = c[(c[:, 0] >= lo) & (c[:, 0] < hi)]
        print(f"  {lo:.0%} to {min(hi, 1):.0%}: {len(q)} cases, average chance {q[:, 0].mean():.0%}, got in {q[:, 1].mean():.0%}")


if __name__ == "__main__":
    main()
