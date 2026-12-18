"""Draft and combine details for every player with a stat this season -> web/data/bio.json.

Sources (nflverse, CC-BY 4.0): draft_picks.csv (has gsis ids) and combine.csv (pfr ids, joined to
gsis ids through players.csv). Combine percentiles compare each result with every combine result
at the same position group since 2000 (for 40, cone, and shuttle, faster is better).
Output: {id: {"dr": [season, round, pick, team] | absent, "cmb": {metric: value}, "pc": {metric: percentile}}}
"""
import bisect
import csv
import json
import os
from collections import defaultdict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "raw")
OUT = os.path.join(ROOT, "web", "data")
METRICS = {"forty": "40-yard dash", "bench": "Bench press", "vertical": "Vertical jump", "broad_jump": "Broad jump",
           "cone": "3-cone drill", "shuttle": "Shuttle"}
LOWER_BETTER = {"forty", "cone", "shuttle"}
# draft_picks uses Pro Football Reference team codes
PFR_TEAM = {"KAN": "KC", "GNB": "GB", "NWE": "NE", "NOR": "NO", "SFO": "SF", "TAM": "TB", "LVR": "LV", "RAI": "LV", "OAK": "LV",
            "SDG": "LAC", "RAM": "LA", "STL": "LA", "LAR": "LA", "HTX": "HOU", "CLT": "IND", "OTI": "TEN", "CRD": "ARI", "RAV": "BAL"}
GROUP = {"QB": "QB", "RB": "RB", "FB": "RB", "WR": "WR", "TE": "TE", "OT": "OL", "OG": "OL", "C": "OL", "OL": "OL", "G": "OL", "T": "OL",
         "DE": "EDGE", "EDGE": "EDGE", "OLB": "LB", "DT": "DL", "DL": "DL", "NT": "DL", "ILB": "LB", "LB": "LB", "MLB": "LB",
         "CB": "CB", "S": "S", "SAF": "S", "FS": "S", "SS": "S", "DB": "CB", "K": "K", "P": "P", "LS": "LS"}


def rows(name):
    path = os.path.join(RAW, name)
    if not os.path.exists(path):
        return []
    with open(path, newline="", encoding="utf-8") as fh:
        return list(csv.DictReader(fh))


def fnum(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def inches(ht):
    try:
        f, i = ht.split("-")
        return int(f) * 12 + int(i)
    except (AttributeError, ValueError):
        return None


def main():
    combine, draft = rows("combine.csv"), rows("draft_picks.csv")
    if not combine and not draft:
        print("bio.json: no draft or combine files, skipped")
        return
    ids = {p["id"] for p in json.load(open(os.path.join(OUT, "stats.json"))) if p.get("id")}
    pfr2gsis = {r["pfr_id"]: r["gsis_id"] for r in rows("players.csv") if r.get("pfr_id") and r.get("gsis_id")}
    for r in draft:
        if r.get("pfr_player_id") and r.get("gsis_id"):
            pfr2gsis.setdefault(r["pfr_player_id"], r["gsis_id"])
    # every combine result by position group, for percentiles
    pool = defaultdict(list)
    for r in combine:
        g = GROUP.get(r["pos"])
        for m in METRICS:
            v = fnum(r[m])
            if g and v is not None:
                pool[(g, m)].append(v)
    for k in pool:
        pool[k].sort()

    def pct(g, m, v):
        a = pool.get((g, m)) or []
        if len(a) < 30:
            return None
        lo, hi = bisect.bisect_left(a, v), bisect.bisect_right(a, v)
        share = (lo + hi) / 2 / len(a)  # share of results below this one
        return round(100 * (1 - share if m in LOWER_BETTER else share))

    out = defaultdict(dict)
    for r in draft:
        gid = r.get("gsis_id")
        if gid in ids:
            out[gid]["dr"] = [int(r["season"]), int(r["round"]), int(r["pick"]), PFR_TEAM.get(r["team"], r["team"])]
    for r in combine:
        gid = pfr2gsis.get(r.get("pfr_id"))
        if gid not in ids:
            continue
        g = GROUP.get(r["pos"])
        cmb = {m: fnum(r[m]) for m in METRICS if fnum(r[m]) is not None}
        h, w = inches(r.get("ht")), fnum(r.get("wt"))
        if h:
            cmb["ht"] = h
        if w:
            cmb["wt"] = int(w)
        if not cmb:
            continue
        out[gid]["cmb"] = cmb
        out[gid]["cpos"] = r["pos"]
        out[gid]["cyr"] = int(r["season"])
        pc = {m: pct(g, m, cmb[m]) for m in METRICS if m in cmb and g}
        pc = {k: v for k, v in pc.items() if v is not None}
        if pc:
            out[gid]["pc"] = pc
    with open(os.path.join(OUT, "bio.json"), "w") as fh:
        json.dump(out, fh, separators=(",", ":"), sort_keys=True)
    n_c = sum(1 for v in out.values() if "cmb" in v)
    print(f"bio.json: {len(out)} players, {n_c} with combine results")


if __name__ == "__main__":
    main()
