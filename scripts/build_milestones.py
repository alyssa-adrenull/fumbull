#!/usr/bin/env python3
"""Records and milestones tracker: which players are close to a round-number career or season mark,
and who is on pace to chase the best single season since 1999.

Career totals = history (web/data/history/careers, 1999 to last season) + this season so far
(web/data/players.json). Every active player started after 1999, so their careers are complete.
"Rate" is this season's per-game average (career average if he has fewer than 3 games this year).
Writes web/data/milestones.json:
  {"season", "week", "items": [{id, name, pos, team, kind, stat, label, cur, target, need, rate, games_left, eta}],
   "records": {stat: [season, name, team, value]}}
kind: "career" | "season" | "record". eta: "week" (a typical game gets him there), "season" (on pace before
the regular season ends) or "close" (just out of reach on pace). Run by the daily refresh; no network.
"""
import glob
import json
import os

ROOT = os.path.join(os.path.dirname(__file__), "..", "web", "data")
HIST = os.path.join(ROOT, "history")

# stat key in history cols -> (key in this season's weekly rows, label, unit)
STATS = {
    "passing_yards": ("pyd", "passing yards", "yards"), "passing_tds": ("ptd", "passing TDs", "TDs"),
    "rushing_yards": ("ryd", "rushing yards", "yards"), "rushing_tds": ("rtd", "rushing TDs", "TDs"),
    "receptions": ("rec", "catches", "catches"), "receiving_yards": ("yd", "receiving yards", "yards"),
    "receiving_tds": ("td", "receiving TDs", "TDs"),
}
CAREER = {
    "passing_yards": list(range(10000, 90001, 5000)), "passing_tds": list(range(50, 701, 25)),
    "rushing_yards": list(range(3000, 20001, 1000)), "rushing_tds": list(range(30, 201, 10)),
    "receptions": list(range(300, 1601, 50)), "receiving_yards": list(range(3000, 23001, 1000)),
    "receiving_tds": list(range(30, 201, 10)),
}
SEASON = {
    "passing_yards": [3000, 4000, 4500, 5000], "passing_tds": [20, 25, 30, 35, 40, 45, 50],
    "rushing_yards": [1000, 1250, 1500, 1750, 2000], "rushing_tds": [10, 12, 15, 18, 20],
    "receptions": [80, 90, 100, 110, 120], "receiving_yards": [1000, 1250, 1500, 1750],
    "receiving_tds": [10, 12, 14, 16],
}
MIN_RATE = {"passing_yards": 120, "passing_tds": 0.8, "rushing_yards": 35, "rushing_tds": 0.25, "receptions": 3,
            "receiving_yards": 35, "receiving_tds": 0.25}  # ignore players who barely touch this stat


def load(p):
    with open(p) as f:
        return json.load(f)


def eta(need, rate, left):
    if rate <= 0:
        return None
    if need <= rate:
        return "week"
    if need <= rate * left:
        return "season"
    if need <= rate * left * 1.25:
        return "close"
    return None


def main():
    meta = load(os.path.join(ROOT, "meta.json"))
    season, nxt = meta["season"], meta["nextWeek"]
    teams = {t["id"]: t for t in load(os.path.join(ROOT, "teams.json"))}
    left = {k: sum(1 for g in t["games"] if g["wk"] >= nxt and g["wk"] <= 18) for k, t in teams.items()}
    car = {}
    for f in glob.glob(os.path.join(HIST, "careers", "*.json")):
        sh = load(f)
        ix = {c: i + 2 for i, c in enumerate(sh["cols"])}
        for pid, p in sh["players"].items():
            car[pid] = {"g": sum(r[ix["games"]] or 0 for r in p["s"]), **{k: sum(r[ix[k]] or 0 for r in p["s"]) for k in STATS}}
    best = {}
    for f in glob.glob(os.path.join(HIST, "season-*.json")):
        d = load(f)
        ix = {c: i + 4 for i, c in enumerate(d["cols"])}
        for r in d["players"]:
            for k in STATS:
                v = r[ix[k]] or 0
                if k not in best or v > best[k][3]:
                    best[k] = [d["season"], r[1], r[3], v]
    items = []
    for p in load(os.path.join(ROOT, "players.json")):
        if p["pos"] not in ("QB", "RB", "WR", "TE") or not p["wk"]:
            continue
        g = len(p["wk"])
        gl = left.get(p["team"], 0)
        if gl == 0 or p["wk"][-1]["wk"] < meta["lastWeek"] - 2:  # hurt or inactive lately: skip
            continue
        c = car.get(p["id"], {"g": 0, **{k: 0 for k in STATS}})
        base = {"id": p["id"], "name": p["name"], "pos": p["pos"], "team": p["team"], "games_left": gl}
        for k, (wk_key, label, unit) in STATS.items():
            cur = sum(w.get(wk_key) or 0 for w in p["wk"])
            rate = cur / g if g >= 3 else (c[k] + cur) / max(1, c["g"] + g)
            if rate < MIN_RATE[k]:
                continue
            tot = c[k] + cur
            nxt_c = next((t for t in CAREER[k] if t > tot), None)
            if nxt_c:
                e = eta(nxt_c - tot, rate, gl)
                if e:
                    items.append({**base, "kind": "career", "stat": k, "label": label, "unit": unit, "cur": round(tot), "target": nxt_c, "need": round(nxt_c - tot, 1), "rate": round(rate, 2), "eta": e})
            nxt_s = next((t for t in SEASON[k] if t > cur), None)
            if nxt_s:
                e = eta(nxt_s - cur, rate, gl)
                if e:
                    items.append({**base, "kind": "season", "stat": k, "label": label, "unit": unit, "cur": round(cur), "target": nxt_s, "need": round(nxt_s - cur, 1), "rate": round(rate, 2), "eta": e})
            rec = best.get(k)
            if rec and cur + rate * gl >= rec[3] * 0.92:
                e = eta(rec[3] + (1 if unit != "yards" else 1) - cur, rate, gl) or "close"
                items.append({**base, "kind": "record", "stat": k, "label": label, "unit": unit, "cur": round(cur), "target": rec[3], "need": round(rec[3] - cur + 1, 1), "rate": round(rate, 2), "eta": e, "pace": round(cur + rate * gl), "holder": rec})
    order = {"week": 0, "season": 1, "close": 2}
    items.sort(key=lambda x: (order[x["eta"]], x["need"] / max(x["rate"], 1e-9)))
    with open(os.path.join(ROOT, "milestones.json"), "w") as f:
        json.dump({"season": season, "week": nxt, "items": items, "records": best}, f, separators=(",", ":"))
    by = {k: sum(1 for i in items if i["eta"] == k) for k in order}
    print(f"milestones.json: {len(items)} milestones ({by['week']} this week, {by['season']} this season, {by['close']} close)")


if __name__ == "__main__":
    main()
