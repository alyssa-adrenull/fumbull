"""Rookie tracker data -> web/data/rookies.json (daily) and web/data/rookies-past.json (yearly).

  rookies.json       this season's rookies: ids of players in players.json whose rookie season is this one,
                     with draft slot (from raw/players.csv). The browser works out their totals from players.json.
  rookies-past.json  every rookie season since 1999 for QBs, RBs, WRs, and TEs worth comparing (the best of each
                     class at each position), as running totals through each week of the regular season:
                     fantasy points (PPR), yards (passing for QBs, scrimmage for RBs, receiving for WR/TE),
                     touchdowns and games. Lets #rookies rank this class against past ones at the same point.

  python3 scripts/build_rookies.py          daily (refresh-data.yml)
  python3 scripts/build_rookies.py --all    also the past file (build-history.yml; uses raw/history/week_<year>.csv)
"""
import csv, json, os, sys
from collections import defaultdict

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
KEEP = {"QB": 10, "RB": 24, "WR": 30, "TE": 12}  # per class, by season fantasy points
WEEKS = 18


def num(v):
    try:
        x = float(v)
        return 0.0 if x != x else x
    except (TypeError, ValueError):
        return 0.0


def yards(pos, r):
    if pos == "QB":
        return num(r["passing_yards"])
    if pos == "RB":
        return num(r["rushing_yards"]) + num(r["receiving_yards"])
    return num(r["receiving_yards"])


def draft(b):
    if b.get("draft_round") and b.get("draft_pick"):
        return f"R{int(num(b['draft_round']))} #{int(num(b['draft_pick']))}"
    return "UDFA"


def players():
    for p in (os.path.join(ROOT, "raw", "players.csv"), os.path.join(ROOT, "raw", "history", "players.csv")):
        if os.path.exists(p):
            return {r["gsis_id"]: r for r in csv.DictReader(open(p, newline=""))}
    return {}


def past(bio, last):
    out = []
    for season in range(1999, last + 1):
        path = os.path.join(ROOT, "raw", "history", f"week_{season}.csv")
        if not os.path.exists(path):
            print(f"rookies: {path} missing, skipped")
            continue
        wk = defaultdict(dict)
        meta = {}
        for r in csv.DictReader(open(path, newline="")):
            pid = r["player_id"]
            b = bio.get(pid)
            if r["season_type"] != "REG" or not b or (b.get("rookie_season") or b.get("draft_year")) != str(season):
                continue
            pos = r["position"] if r["position"] in KEEP else b.get("position")
            if pos not in KEEP:
                continue
            w = int(r["week"])
            if w > WEEKS:
                continue
            td = num(r["passing_tds"]) + num(r["rushing_tds"]) + num(r["receiving_tds"])
            wk[pid][w] = (num(r["fantasy_points_ppr"]), yards(pos, r), td)
            meta[pid] = (r["player_display_name"], pos, r["team"])
        by_pos = defaultdict(list)
        for pid, ws in wk.items():
            by_pos[meta[pid][1]].append((sum(x[0] for x in ws.values()), pid))
        for pos, lst in by_pos.items():
            for _, pid in sorted(lst, reverse=True)[:KEEP[pos]]:
                cp, cy, ct, cg, a = [], [], [], [], [0, 0, 0, 0]
                for w in range(1, WEEKS + 1):
                    if w in wk[pid]:
                        x = wk[pid][w]
                        a = [a[0] + x[0], a[1] + x[1], a[2] + x[2], a[3] + 1]
                    cp.append(round(a[0], 1)); cy.append(int(a[1])); ct.append(int(a[2])); cg.append(a[3])
                name, pos_, team = meta[pid]
                out.append([pid, name, pos_, season, team, draft(bio[pid]), cp, cy, ct, cg])
        print(f"rookies: {season}", flush=True)
    return out


def main():
    bio = players()
    meta = json.load(open(os.path.join(ROOT, "web", "data", "meta.json")))
    season = str(meta["season"])
    ids = {p["id"] for p in json.load(open(os.path.join(ROOT, "web", "data", "players.json")))}
    cur = {pid: draft(b) for pid, b in bio.items() if pid in ids and (b.get("rookie_season") or b.get("draft_year")) == season}
    json.dump({"season": int(season), "ids": cur}, open(os.path.join(ROOT, "web", "data", "rookies.json"), "w"), separators=(",", ":"))
    print(f"rookies: {len(cur)} rookies this season")
    if "--all" in sys.argv:
        # every finished season (the history build's last one), so the file stays right after a season ends
        idx = os.path.join(ROOT, "web", "data", "history", "index.json")
        last = json.load(open(idx))["last"] if os.path.exists(idx) else int(season) - 1
        rows = past(bio, last)
        dst = os.path.join(ROOT, "web", "data", "rookies-past.json")
        json.dump({"weeks": WEEKS, "rows": rows}, open(dst, "w"), separators=(",", ":"))
        print(f"rookies: {len(rows)} past rookie seasons, {os.path.getsize(dst) // 1024} KB")


if __name__ == "__main__":
    main()
