#!/usr/bin/env python3
"""Offseason team needs -> web/data/needs.json.

Rates every team's position groups from this season's nflverse play-by-play (regular season and
playoffs) and ranks them 1-32, so the weakest spots stand out for draft season:
  offense: QB (EPA per dropback, CPOE), RB (EPA and success per RB carry), WR and TE (EPA and
           yards per target), offensive line (sack rate, QB hit rate, RB stuff rate allowed)
  defense: pass rush (sack + hit rate), run defense (EPA per rush, stuff rate), coverage (EPA and
           yards per pass attempt, 20+ yard completions allowed)
Each metric becomes a z-score across the 32 teams (signed so higher is better); a group's score is
the average of its metrics. Also lists each team's lead QB, RB, WR, and TE with age (from
web/data/players.json), so ageing starters can be flagged. Used by web/needs.js (#needs, team pages).
Positions come from raw/players.csv. Runs daily; needs raw/pbp.csv.gz.
"""
import csv, json, math, os, sys
from collections import defaultdict
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pbp import plays_in  # noqa: E402

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
FR = {"OAK": "LV", "SD": "LAC", "STL": "LA"}
# id, label, side, [(metric, label, higher_is_better, format)]
UNITS = [
    ("qb", "Quarterback", "off", [("epa_db", "EPA per dropback", 1, "epa"), ("cpoe", "CPOE", 1, "pts")]),
    ("rb", "Running back", "off", [("rb_epa", "EPA per RB carry", 1, "epa"), ("rb_succ", "RB run success", 1, "pct")]),
    ("wr", "Wide receiver", "off", [("wr_epa", "EPA per WR target", 1, "epa"), ("wr_ypt", "Yards per WR target", 1, "f1")]),
    ("te", "Tight end", "off", [("te_epa", "EPA per TE target", 1, "epa"), ("te_ypt", "Yards per TE target", 1, "f1")]),
    ("ol", "Offensive line", "off", [("sack", "Sack rate allowed", 0, "pct"), ("hit", "QB hit rate allowed", 0, "pct"), ("stuff", "RB runs stuffed", 0, "pct")]),
    ("rush", "Pass rush", "def", [("d_press", "Sack + hit rate", 1, "pct"), ("d_sack", "Sack rate", 1, "pct")]),
    ("run", "Run defense", "def", [("d_epa_rush", "EPA per rush allowed", 0, "epa"), ("d_stuff", "Runs stuffed", 1, "pct")]),
    ("cov", "Coverage", "def", [("d_epa_pass", "EPA per pass allowed", 0, "epa"), ("d_ypa", "Yards per attempt allowed", 0, "f1"), ("d_exp", "20+ yard completions allowed", 0, "pct")]),
]
LEAD = {"QB": "att", "RB": "car", "WR": "tgt", "TE": "tgt"}


def f(v):
    try:
        x = float(v)
        return None if x != x else x
    except (TypeError, ValueError):
        return None


class Acc:
    def __init__(self):
        self.s, self.n = defaultdict(float), defaultdict(int)

    def add(self, k, v):
        if v is not None:
            self.s[k] += v
            self.n[k] += 1

    def mean(self, k):
        return self.s[k] / self.n[k] if self.n[k] else None


def compute(plays, pos, skip=()):
    """(league averages, {team: ranks and metrics}) from one season's plays. Metrics in skip, or that no team has, don't
    count, and a group with none left isn't ranked. Also used by build_teamseasons.py."""
    acc = defaultdict(Acc)
    for r in plays:
        if r["season_type"] not in ("REG", "POST") or r["two_point_attempt"] == "1" or r.get("aborted_play") == "1":
            continue
        o, d = FR.get(r["posteam"], r["posteam"]), FR.get(r["defteam"], r["defteam"])
        if not o or not d:
            continue
        O, D = acc[o], acc[d]
        epa = f(r["epa"])
        if r["qb_dropback"] == "1" and r["qb_spike"] != "1":
            sk = 1 if r["sack"] == "1" else 0
            hit = 1 if r["qb_hit"] == "1" or sk else 0
            O.add("epa_db", epa); O.add("sack", sk); O.add("hit", hit)
            D.add("d_press", hit); D.add("d_sack", sk)
        if r["pass_attempt"] == "1" and r["sack"] != "1" and (r["complete_pass"] == "1" or r["incomplete_pass"] == "1" or r["interception"] == "1"):
            comp = r["complete_pass"] == "1"
            yds = (f(r["passing_yards"]) or 0) if comp else 0
            O.add("cpoe", f(r["cpoe"]))
            D.add("d_epa_pass", epa); D.add("d_ypa", yds); D.add("d_exp", 1 if yds >= 20 else 0)
            rp = pos.get(r["receiver_player_id"], "")
            if rp in ("WR", "TE"):
                k = rp.lower()
                O.add(k + "_epa", epa); O.add(k + "_ypt", yds)
        if r["rush_attempt"] == "1" and r["qb_scramble"] != "1" and r["qb_kneel"] != "1":
            y = f(r["rushing_yards"]) or 0
            D.add("d_epa_rush", epa); D.add("d_stuff", 1 if y <= 0 else 0)
            if pos.get(r["rusher_player_id"], "") in ("RB", "FB"):
                O.add("rb_epa", epa); O.add("stuff", 1 if y <= 0 else 0)
                if r["success"] in ("0", "1"):
                    O.add("rb_succ", int(r["success"]))
    teams = sorted(t for t in acc if len(t) <= 3)
    vals = {t: {k: None if k in skip else acc[t].mean(k) for _, _, _, ms in UNITS for k, *_ in ms} for t in teams}
    lg = {}
    z = {t: {} for t in teams}
    for _, _, _, ms in UNITS:
        for k, _, hi, _ in ms:
            xs = [vals[t][k] for t in teams if vals[t][k] is not None]
            if not xs:
                continue
            m = sum(xs) / len(xs)
            sd = math.sqrt(sum((x - m) ** 2 for x in xs) / len(xs)) or 1
            lg[k] = round(m, 4)
            for t in teams:
                v = vals[t][k]
                z[t][k] = 0 if v is None else (v - m) / sd * (1 if hi else -1)
    out_t = {t: {"u": {}, "m": {k: (None if v is None else round(v, 4)) for k, v in vals[t].items()}} for t in teams}
    for uid, _, _, ms in UNITS:
        ks = [k for k, *_ in ms if k in lg]
        if not ks:
            continue
        sc = {t: sum(z[t][k] for k in ks) / len(ks) for t in teams}
        order = sorted(teams, key=lambda t: -sc[t])
        for i, t in enumerate(order):
            out_t[t]["u"][uid] = [i + 1, round(sc[t], 2)]
    return lg, out_t


def main():
    path = os.path.join(ROOT, "raw", "pbp.csv.gz")
    if not os.path.exists(path):
        print("needs: raw/pbp.csv.gz missing, skipped")
        return
    pos = {}
    pp = os.path.join(ROOT, "raw", "players.csv")
    if os.path.exists(pp):
        pos = {r["gsis_id"]: r["position"] for r in csv.DictReader(open(pp, newline=""))}
    lg, out_t = compute(plays_in(path), pos)
    # lead skill players and their ages
    players = json.load(open(os.path.join(ROOT, "web", "data", "players.json")))
    best = {}
    for p in players:
        k = LEAD.get(p.get("pos"))
        if not k or p.get("team") not in out_t:
            continue
        vol = sum(w.get(k, 0) or 0 for w in p.get("wk", []) if w)
        key = (p["team"], p["pos"])
        if vol and (key not in best or vol > best[key][0]):
            best[key] = (vol, p)
    for (t, ps), (_, p) in best.items():
        age = p.get("age")
        out_t[t].setdefault("lead", {})[ps] = [p["id"], p["name"], int(age) if str(age or "").isdigit() else None]
    meta = json.load(open(os.path.join(ROOT, "web", "data", "meta.json")))
    out = {"season": meta.get("season"), "units": [{"id": u, "l": l, "side": s, "m": [[k, ml, hi, fm] for k, ml, hi, fm in ms]} for u, l, s, ms in UNITS],
           "lg": lg, "teams": out_t}
    dst = os.path.join(ROOT, "web", "data", "needs.json")
    json.dump(out, open(dst, "w"), separators=(",", ":"))
    print(f"needs: {len(out_t)} teams, {os.path.getsize(dst) // 1024} KB")


if __name__ == "__main__":
    main()
