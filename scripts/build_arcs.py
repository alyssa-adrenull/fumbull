#!/usr/bin/env python3
"""Career arcs: fantasy points per game by age for this season's QBs, RBs, WRs, and TEs, against the
typical arc of every player at the same position since 1999.

Reads web/data/history/season-*.json (regular-season lines), web/data/history/careers/*.json (birth
dates) and web/data/players.json (this season). Writes web/data/arcs.json:
  {"season": 2026, "min_g": 6,
   "curve": {pos: {age: [ppr, half, std]}}   (typical starter's points per game at that age),
   "peak": {pos: age},
   "players": {player_id: [[season, age, games, ppr, half, std], ...]}}   (totals, not per game)
Age is the player's age on September 1 of that season. Curves use seasons of min_g games or more. Runs daily; needs no network.
"""
import datetime
import glob
import json
import os

ROOT = os.path.join(os.path.dirname(__file__), "..", "web", "data")
HIST = os.path.join(ROOT, "history")
POS = ("QB", "RB", "WR", "TE")
MIN_G = 6
AGES = range(21, 41)


def load(p):
    with open(p) as f:
        return json.load(f)


def age_on(born, season):
    d = datetime.date.fromisoformat(born)
    return season - d.year - (1 if (d.month, d.day) > (9, 1) else 0)


def main():
    born = {}
    for f in glob.glob(os.path.join(HIST, "careers", "*.json")):
        for pid, p in load(f)["players"].items():
            if p.get("born"):
                born[pid] = p["born"]
    players = load(os.path.join(ROOT, "players.json"))
    meta = load(os.path.join(ROOT, "meta.json"))
    season = int(meta.get("season") or max(int(os.path.basename(f)[7:11]) for f in glob.glob(os.path.join(HIST, "season-*.json"))) + 1)
    now = {p["id"]: p for p in players if p.get("pos") in POS}

    pairs = {p: {} for p in POS}      # pos -> player -> {age: (games, (ppr, half, std) per game)}
    by_year = {p: {} for p in POS}    # pos -> season -> [(ppr, half, std) per game] for MIN_G+ seasons
    lines = {pid: [] for pid in now}
    for f in sorted(glob.glob(os.path.join(HIST, "season-*.json"))):
        d = load(f)
        yr, cols = d["season"], d["cols"]
        if yr >= season:
            continue
        gi, si, pi = cols.index("games") + 4, cols.index("fantasy_points") + 4, cols.index("fantasy_points_ppr") + 4
        for r in d["players"]:
            pid, pos = r[0], r[2]
            if pos not in POS or pid not in born:
                continue
            g, std, ppr = r[gi] or 0, r[si] or 0, r[pi] or 0
            if g <= 0:
                continue
            a = age_on(born[pid], yr)
            half = (ppr + std) / 2
            if g >= MIN_G:
                v = (ppr / g, half / g, std / g)
                pairs[pos].setdefault(pid, {})[a] = (g, v)
                by_year[pos].setdefault(yr, []).append(v)
            if pid in lines:
                lines[pid].append([yr, a, g, round(ppr, 1), round(half, 1), round(std, 1)])

    for pid, p in now.items():
        wk = [w for w in p.get("wk", []) if w]
        b = born.get(pid)
        if not wk or not b:
            continue
        lines[pid].append([season, age_on(b, season), len(wk), round(sum(w.get("ppr", 0) for w in wk), 1),
                           round(sum(w.get("half", 0) for w in wk), 1), round(sum(w.get("std", 0) for w in wk), 1)])

    # Typical arc by the "delta method": for every player with qualifying seasons at ages a and a+1,
    # the change in points per game, weighted by the smaller games count. Chaining the average changes
    # gives the shape of the curve without the survivor bias of simply averaging each age. The shape is
    # then lifted so its peak equals an average starter season (top 12 QBs and TEs, top 24 RBs and WRs).
    curve, peak = {}, {}
    for pos in POS:
        top = {"QB": 12, "TE": 12}.get(pos, 24)
        starter = [0.0, 0.0, 0.0]
        for i in range(3):
            per = []
            for yr, rows in by_year[pos].items():
                vs = sorted((r[i] for r in rows), reverse=True)[:top]
                per += vs
            starter[i] = sum(per) / len(per) if per else 0
        shape = {}
        for i in range(3):
            lvl, cur = {AGES[0]: 0.0}, 0.0
            for a in AGES[:-1]:
                num = den = 0.0
                for pid, seq in pairs[pos].items():
                    if a in seq and a + 1 in seq:
                        (g0, v0), (g1, v1) = seq[a], seq[a + 1]
                        w = min(g0, g1)
                        num += w * (v1[i] - v0[i])
                        den += w
                if den < 15 * 8:  # need roughly 15 players' worth of pairs
                    break
                cur += num / den
                lvl[a + 1] = cur
            shape[i] = lvl
        curve[pos] = {}
        ages = sorted(set(shape[0]) & set(shape[1]) & set(shape[2]))
        tops = [max(shape[i][a] for a in ages) for i in range(3)]
        for a in ages:
            curve[pos][a] = [round(starter[i] + shape[i][a] - tops[i], 2) for i in range(3)]
        peak[pos] = max(ages, key=lambda a: shape[0][a])

    out = {"season": season, "min_g": MIN_G, "curve": curve, "peak": peak,
           "players": {pid: sorted(v) for pid, v in lines.items() if v}}
    with open(os.path.join(ROOT, "arcs.json"), "w") as f:
        json.dump(out, f, separators=(",", ":"))
    print(f"arcs.json: {len(out['players'])} players, peaks {peak}")


if __name__ == "__main__":
    main()
