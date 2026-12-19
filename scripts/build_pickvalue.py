"""Draft pick value chart for real NFL draft trades (#pickvalue).

  python3 scripts/build_pickvalue.py     reads raw/draft_picks.csv (fetch_data.sh) -> web/data/pickvalue.json

What a pick is worth = the career value its player gave the team that drafted him (Pro Football Reference's
Approximate Value while on that team, "dr_av" in nflverse's draft picks), averaged over the 2000 to 2021 drafts
(so most careers are done or well along). One pick's average is noisy, so a smooth curve
value = a * exp(-b * (pick - 1) ** c) is fitted to all of them (least squares, weighted by drafts),
the value a late pick gives (the curve at pick 260, about what an undrafted player gives) is taken off,
and the result is scaled so the first pick is worth 1,000 points.
"""
import csv
import json
import math
import os
from collections import defaultdict

ROOT = os.path.join(os.path.dirname(__file__), "..")
RAW = os.path.join(ROOT, "raw", "draft_picks.csv")
WEB = os.path.join(ROOT, "web", "data")
FIRST, LAST, N = 2000, 2021, 262


def main():
    if not os.path.exists(RAW):
        print("build_pickvalue: raw/draft_picks.csv missing, skipped")
        return
    av = defaultdict(list)
    with open(RAW, newline="", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            try:
                y, p = int(r["season"]), int(r["pick"])
            except ValueError:
                continue
            if FIRST <= y <= LAST and p <= N:
                av[p].append(float(r["dr_av"] or 0))
    pts = [(p, sum(v) / len(v), len(v)) for p, v in sorted(av.items())]

    def err(a, b, c):
        return sum(w * (m - a * math.exp(-b * (p - 1) ** c)) ** 2 for p, m, w in pts)

    best = None
    for c in [x / 100 for x in range(30, 101, 2)]:
        for b in [x / 1000 for x in range(5, 400, 5)]:
            # for fixed b and c the best a has a closed form
            g = [(math.exp(-b * (p - 1) ** c), m, w) for p, m, w in pts]
            den = sum(w * e * e for e, m, w in g)
            a = sum(w * e * m for e, m, w in g) / den if den else 0
            e2 = err(a, b, c)
            if best is None or e2 < best[0]:
                best = (e2, a, b, c)
    _, a, b, c = best
    curve = [a * math.exp(-b * (p - 1) ** c) for p in range(1, N + 1)]
    floor = a * math.exp(-b * (260 - 1) ** c)
    top = curve[0] - floor
    vals = [round(max(0.0, (v - floor) / top * 1000), 1) for v in curve]
    out = {"drafts": [FIRST, LAST], "fit": {"a": round(a, 3), "b": b, "c": c, "floor": round(floor, 2)},
           "v": vals[:256], "avg": [round(m, 1) for p, m, w in pts if p <= 256]}
    with open(os.path.join(WEB, "pickvalue.json"), "w") as f:
        json.dump(out, f, separators=(",", ":"))
    print(f"pickvalue.json: a={a:.1f} b={b} c={c}; pick 1 {vals[0]}, 10 {vals[9]}, 32 {vals[31]}, 64 {vals[63]}, 100 {vals[99]}, 200 {vals[199]}")


if __name__ == "__main__":
    main()
