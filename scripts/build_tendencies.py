"""Coach and play-calling tendencies for every offense this season -> web/data/tendencies.json.

From nflverse play-by-play (raw/pbp.csv.gz, regular season and playoffs): pass rate by down and distance,
by score, in neutral situations and in the red zone, pass rate over expected, shotgun and no-huddle use,
how deep and where the ball goes, run direction, and fourth-down decisions. The same numbers for the
whole league are under "lg", so every team can be read against average. Head coach from raw/games.csv.
Used by web/tendencies.js (#tendencies, #tendencies-<team>, and a card on team pages).
"""
import csv, json, os, sys
from collections import defaultdict
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pbp import plays_in  # noqa: E402

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
FR = {"OAK": "LV", "SD": "LAC", "STL": "LA"}
DIST = [("1-3", 1, 3), ("4-7", 4, 7), ("8-10", 8, 10), ("11+", 11, 99)]
SCORE = [("Down 9+", -99, -9), ("Down 1-8", -8, -1), ("Tied", 0, 0), ("Up 1-8", 1, 8), ("Up 9+", 9, 99)]


def f(v):
    try:
        x = float(v)
        return None if x != x else x
    except (TypeError, ValueError):
        return None


class Acc:
    def __init__(self):
        self.c = defaultdict(float)

    def rate(self, k, hit):  # share: counts k/n and k/y
        self.c[k + "/n"] += 1
        self.c[k + "/y"] += 1 if hit else 0

    def add(self, k, v):
        self.c[k + "/s"] += v
        self.c[k + "/n"] += 1

    def out(self):
        o = {}
        for key in {k.rsplit("/", 1)[0] for k in self.c}:
            n = self.c[key + "/n"]
            if key + "/s" in self.c:
                o[key] = [round(self.c[key + "/s"] / n, 3) if n else None, int(n)]
            else:
                o[key] = [round(self.c[key + "/y"] / n, 3) if n else None, int(n)]
        return o


def compute(plays):
    """(season, {team: Acc}, with "lg" for the league) from one season's plays. Also used by build_teamseasons.py."""
    acc = defaultdict(Acc)
    season = None
    for r in plays:
        team = FR.get(r["posteam"], r["posteam"])
        if not team or r["season_type"] not in ("REG", "POST"):
            continue
        season = season or r["game_id"][:4]
        down = f(r["down"])
        pt = r["play_type"]
        # fourth-down decisions: go for it, punt, or kick (plays wiped out by penalties are skipped)
        if down == 4 and pt in ("pass", "run", "punt", "field_goal") and r.get("aborted_play") != "1":
            ytg, yl = f(r["ydstogo"]) or 0, f(r["yardline_100"]) or 0
            go = pt in ("pass", "run")
            for a in (acc[team], acc["lg"]):
                a.rate("go4", go)
                if ytg <= 2:
                    a.rate("go4s", go)
                if ytg <= 2 and yl <= 60 and yl > 2:  # 4th and short past their own 40
                    a.rate("go4sm", go)
                if go:
                    a.rate("conv4", r["fourth_down_converted"] == "1")
        if not (r["pass"] == "1" or r["rush"] == "1") or r["two_point_attempt"] == "1" or r["qb_kneel"] == "1" or r["qb_spike"] == "1" or down is None:
            continue
        p = r["pass"] == "1"
        ytg, sd, wp, hs = f(r["ydstogo"]) or 0, f(r["score_differential"]) or 0, f(r["wp"]), f(r["half_seconds_remaining"]) or 0
        neutral = wp is not None and 0.2 <= wp <= 0.8 and hs > 120 and down <= 3
        for a in (acc[team], acc["lg"]):
            a.rate("pass", p)
            if neutral:
                a.rate("neu", p)
                if down <= 2:
                    a.rate("neu12", p)
            if f(r["xpass"]) is not None:
                a.add("proe", (1 if p else 0) - f(r["xpass"]))
            if down <= 3:
                d = next(k for k, lo, hi in DIST if lo <= ytg <= hi)
                a.rate(f"d{int(down)}_{d}", p)
            if hs > 120:
                s = next(k for k, lo, hi in SCORE if lo <= sd <= hi)
                a.rate("s_" + s, p)
            if (f(r["yardline_100"]) or 99) <= 20:
                a.rate("rz", p)
            if r["goal_to_go"] == "1":
                a.rate("gl", p)
            a.rate("gun", r["shotgun"] == "1")
            a.rate("nohud", r["no_huddle"] == "1")
            ay = f(r["air_yards"])
            if p and ay is not None and r["play_type"] == "pass" and r["qb_scramble"] != "1":
                a.add("air", ay)
                a.rate("deep", ay >= 20)
                a.rate("behind", ay <= 0)
                for loc in ("left", "middle", "right"):
                    if r["pass_location"]:
                        a.rate("pl_" + loc, r["pass_location"] == loc)
            if not p and r["run_location"] and r["qb_scramble"] != "1":
                for loc in ("left", "middle", "right"):
                    a.rate("rl_" + loc, r["run_location"] == loc)
                a.rate("outside", r["run_gap"] == "end")
    return season, acc


def main():
    path = os.path.join(ROOT, "raw", "pbp.csv.gz")
    if not os.path.exists(path):
        print("tendencies: raw/pbp.csv.gz missing, skipped")
        return
    season, acc = compute(plays_in(path))
    if not acc:
        print("tendencies: no plays")
        return
    # head coach: the latest game each team played this season
    coach = {}
    gpath = os.path.join(ROOT, "raw", "games.csv")
    if os.path.exists(gpath):
        for g in sorted((g for g in csv.DictReader(open(gpath, newline="")) if g["season"] == season and g["home_score"] not in ("", "NA")), key=lambda g: g["gameday"]):
            coach[FR.get(g["home_team"], g["home_team"])] = g["home_coach"]
            coach[FR.get(g["away_team"], g["away_team"])] = g["away_coach"]
    out = {"season": int(season), "dist": [d[0] for d in DIST], "score": [s[0] for s in SCORE],
           "lg": acc["lg"].out(), "teams": {t: {"coach": coach.get(t), **a.out()} for t, a in sorted(acc.items()) if t != "lg"}}
    dst = os.path.join(ROOT, "web", "data", "tendencies.json")
    json.dump(out, open(dst, "w"), separators=(",", ":"))
    print(f"tendencies: {len(out['teams'])} teams, {os.path.getsize(dst) // 1024} KB")


if __name__ == "__main__":
    main()
