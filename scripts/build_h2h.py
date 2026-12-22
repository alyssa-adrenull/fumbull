"""Head-to-head history for every game still to play this season -> web/data/h2h.json.

For each unplayed game in raw/games.csv (nfldata), the last 8 meetings between the two franchises since 1999,
regular season and playoffs, plus the all-time series record over that span. Old abbreviations are mapped to
today's franchises (OAK->LV, SD->LAC, STL->LA). Used by the matchup preview pages (web/preview.js).
Also writes web/data/po.json: this season's playoff games, for the NFL bracket (web/bracket.js).
"""
import csv
import json
import os
import sys
from collections import defaultdict

ROOT = os.path.join(os.path.dirname(__file__), "..")
FR = {"OAK": "LV", "SD": "LAC", "STL": "LA"}


def main(season=None):
    path = os.path.join(ROOT, "raw", "games.csv")
    if not os.path.exists(path):
        print("h2h: raw/games.csv missing, skipped")
        return
    rows = list(csv.DictReader(open(path, newline="")))
    season = str(season or max(int(r["season"]) for r in rows if r["home_score"] not in ("", "NA")))
    fr = lambda t: FR.get(t, t)
    met = defaultdict(list)
    for r in rows:
        if r["home_score"] in ("", "NA"):
            continue
        key = tuple(sorted((fr(r["away_team"]), fr(r["home_team"]))))
        met[key].append([int(r["season"]), r["game_type"], r["week"], fr(r["away_team"]), fr(r["home_team"]),
                         int(r["away_score"]), int(r["home_score"]), r["gameday"]])
    out = {}
    for r in rows:
        if r["season"] != season or r["home_score"] not in ("", "NA"):
            continue
        a, h = fr(r["away_team"]), fr(r["home_team"])
        games = sorted(met[tuple(sorted((a, h)))], key=lambda g: g[7])
        rec = {a: 0, h: 0, "tie": 0}
        for g in games:
            if g[5] == g[6]:
                rec["tie"] += 1
            else:
                rec[g[3] if g[5] > g[6] else g[4]] += 1
        out[r["game_id"]] = {"rec": rec, "n": len(games), "first": games[0][0] if games else None,
                             "last": [g[:7] for g in games[-8:][::-1]]}
    # this season's playoff games (scheduled or played), for the bracket on #playoffs
    po = [[r["game_type"], r["game_id"], r["gameday"], r["gametime"], fr(r["away_team"]), fr(r["home_team"]),
           None if r["away_score"] in ("", "NA") else int(r["away_score"]), None if r["home_score"] in ("", "NA") else int(r["home_score"]),
           *(None if r.get(k) in (None, "", "NA") else float(r[k]) for k in ("spread_line", "total_line"))]  # line: + means the home team is favoured
          for r in rows if r["season"] == season and r["game_type"] in ("WC", "DIV", "CON", "SB")]
    json.dump(po, open(os.path.join(ROOT, "web", "data", "po.json"), "w"), separators=(",", ":"))
    dst = os.path.join(ROOT, "web", "data", "h2h.json")
    json.dump(out, open(dst, "w"), separators=(",", ":"))
    print(f"h2h: {len(po)} playoff games, {len(out)} upcoming games, {os.path.getsize(dst) // 1024} KB")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else None)
