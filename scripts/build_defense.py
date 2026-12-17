"""Defense deep dive for every team this season -> web/data/defense.json.

From nflverse play-by-play (raw/pbp.csv.gz, regular season and playoffs), each defense's pass rush (sack rate,
QB hit rate), coverage (completion %, yards per attempt, CPOE, EPA per dropback, explosive passes, deep balls),
targets allowed by receiver position, where passes beat them (6 zones: short/deep by left/middle/right),
run defense (EPA per rush, yards per carry, stuffs, 10+ yard runs, by direction) and situations (3rd down,
red zone). "lg" holds the same for the whole league. Receiver positions come from raw/players.csv.
Used by web/defense.js (#defense, #defense-<team>, card on team pages).
"""
import csv, gzip, json, os
from collections import defaultdict

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
FR = {"OAK": "LV", "SD": "LAC", "STL": "LA"}


def f(v):
    try:
        x = float(v)
        return None if x != x else x
    except (TypeError, ValueError):
        return None


class Acc:
    def __init__(self):
        self.s = defaultdict(float)
        self.n = defaultdict(int)
        self.games = set()

    def add(self, k, v, n=1):
        self.s[k] += v
        self.n[k] += n

    def out(self):
        o = {k: [round(self.s[k] / self.n[k], 4) if self.n[k] else None, self.n[k]] for k in self.n}
        o["g"] = len(self.games)
        return o


def main():
    path = os.path.join(ROOT, "raw", "pbp.csv.gz")
    if not os.path.exists(path):
        print("defense: raw/pbp.csv.gz missing, skipped")
        return
    pos = {}
    pp = os.path.join(ROOT, "raw", "players.csv")
    if os.path.exists(pp):
        pos = {r["gsis_id"]: r["position"] for r in csv.DictReader(open(pp, newline=""))}
    acc = defaultdict(Acc)
    with gzip.open(path, "rt", newline="") as fh:
        for r in csv.DictReader(fh):
            d = FR.get(r["defteam"], r["defteam"])
            if not d or r["season_type"] not in ("REG", "POST") or r["two_point_attempt"] == "1" or r.get("aborted_play") == "1":
                continue
            for a in (acc[d], acc["lg"]):
                a.games.add(r["game_id"])
                epa = f(r["epa"])
                down, ytg, yl = f(r["down"]), f(r["ydstogo"]), f(r["yardline_100"])
                if r["qb_dropback"] == "1" and r["qb_spike"] != "1":
                    a.add("db", 1, 0)
                    if epa is not None:
                        a.add("epa_db", epa)
                    a.add("sack", 1 if r["sack"] == "1" else 0)
                    a.add("hit", 1 if r["qb_hit"] == "1" or r["sack"] == "1" else 0)
                    if r["success"] in ("0", "1"):
                        a.add("succ_db", int(r["success"]))
                if r["pass_attempt"] == "1" and r["sack"] != "1" and (r["complete_pass"] == "1" or r["incomplete_pass"] == "1" or r["interception"] == "1"):
                    comp = r["complete_pass"] == "1"
                    yds = f(r["passing_yards"]) or 0 if comp else 0
                    a.add("cmp", 1 if comp else 0)
                    a.add("ypa", yds)
                    a.add("int", 1 if r["interception"] == "1" else 0)
                    a.add("ptd", 1 if r["pass_touchdown"] == "1" else 0)
                    a.add("exp_p", 1 if yds >= 20 else 0)
                    c = f(r["cpoe"])
                    if c is not None:
                        a.add("cpoe", c)
                    ay = f(r["air_yards"])
                    if ay is not None:
                        a.add("ay", ay)
                    if comp and f(r["yards_after_catch"]) is not None:
                        a.add("yac", f(r["yards_after_catch"]))
                    if r["pass_length"] and r["pass_location"]:
                        z = f"z_{r['pass_length']}_{r['pass_location']}"
                        a.add(z + "_epa", epa or 0)
                        a.add(z + "_cmp", 1 if comp else 0)
                        a.add(z + "_ypa", yds)
                    if r["pass_length"] == "deep":
                        a.add("deep_cmp", 1 if comp else 0)
                    rp = pos.get(r["receiver_player_id"], "")
                    rp = "WR" if rp in ("WR",) else "TE" if rp == "TE" else "RB" if rp in ("RB", "FB") else None
                    if rp:
                        a.add(f"t_{rp}", 1, 0)
                        a.add(f"t_{rp}_cmp", 1 if comp else 0)
                        a.add(f"t_{rp}_ypt", yds)
                        a.add(f"t_{rp}_epa", epa or 0)
                        a.add(f"t_{rp}_td", 1 if r["pass_touchdown"] == "1" else 0)
                if r["rush_attempt"] == "1" and r["qb_scramble"] != "1" and r["qb_kneel"] != "1":
                    y = f(r["rushing_yards"]) or 0
                    a.add("ypc", y)
                    if epa is not None:
                        a.add("epa_rush", epa)
                    a.add("stuff", 1 if y <= 0 else 0)
                    a.add("exp_r", 1 if y >= 10 else 0)
                    if r["success"] in ("0", "1"):
                        a.add("succ_rush", int(r["success"]))
                    loc = r["run_location"]
                    if loc:
                        a.add(f"r_{loc}_ypc", y)
                        a.add(f"r_{loc}_epa", epa or 0)
                if down == 3 and (r["pass"] == "1" or r["rush"] == "1"):
                    a.add("third", 1 if r["first_down"] == "1" or r["touchdown"] == "1" else 0)
                    if ytg is not None and ytg >= 7:
                        a.add("third_long", 1 if r["first_down"] == "1" or r["touchdown"] == "1" else 0)
    # red zone trips: drives that reached the 20, and how often they ended in a touchdown
    rz = defaultdict(dict)
    with gzip.open(path, "rt", newline="") as fh:
        for r in csv.DictReader(fh):
            d = FR.get(r["defteam"], r["defteam"])
            if not d or r["season_type"] not in ("REG", "POST") or not r["drive"]:
                continue
            yl = f(r["yardline_100"])
            if yl is not None and yl <= 20:
                rz[d][(r["game_id"], r["drive"])] = r["fixed_drive_result"] == "Touchdown"
    for d, trips in rz.items():
        for td in trips.values():
            acc[d].add("rz_td", 1 if td else 0)
            acc["lg"].add("rz_td", 1 if td else 0)
    out = {"lg": acc["lg"].out(), "teams": {t: a.out() for t, a in sorted(acc.items()) if t != "lg"}}
    dst = os.path.join(ROOT, "web", "data", "defense.json")
    json.dump(out, open(dst, "w"), separators=(",", ":"))
    print(f"defense: {len(out['teams'])} teams, {os.path.getsize(dst) // 1024} KB")


if __name__ == "__main__":
    main()
