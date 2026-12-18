"""Head-to-head series between every pair of franchises since 1999 -> web/data/series/.

  series/<A>-<B>.json  every meeting (A and B in alphabetical order): score, overtime, and the best passing,
                       rushing and receiving lines on each side, for the series pages (#h2h-<A>-<B>, web/series.js)
  series/index.json    the record of every pair, for the "Series records" card on team pages

Old abbreviations are folded into today's franchises (OAK->LV, SD->LAC, STL->LA); each game keeps the
abbreviation of its season for display.

  python3 scripts/build_series.py --all   rebuild every season (needs raw/history/week_<year>.csv, downloaded
                                          if missing; run by build-history.yml after build_history.py)
  python3 scripts/build_series.py         daily: redo only the current season from raw/games.csv and
                                          raw/stats_player_week.csv, keeping older seasons from the files
"""
import csv, json, os, sys, urllib.request
from collections import defaultdict

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
OUT = os.path.join(ROOT, "web", "data", "series")
RAWH = os.path.join(ROOT, "raw", "history")
REL = "https://github.com/nflverse/nflverse-data/releases/download/stats_player"
FR = {"OAK": "LV", "SD": "LAC", "STL": "LA"}
fr = lambda t: FR.get(t, t)


def num(v):
    try:
        x = float(v)
    except (TypeError, ValueError):
        return 0
    return 0 if x != x else int(x)


def week_rows(season):
    path = os.path.join(RAWH, f"week_{season}.csv")
    if not os.path.exists(path):
        os.makedirs(RAWH, exist_ok=True)
        print("->", os.path.basename(path), flush=True)
        with urllib.request.urlopen(f"{REL}/stats_player_week_{season}.csv", timeout=120) as r, open(path + ".part", "wb") as f:
            f.write(r.read())
        os.replace(path + ".part", path)
    return list(csv.DictReader(open(path, newline="")))


def perfs(rows):
    """game id -> best lines: per team the top passer, two top rushers, and two top receivers.
    Line: [kind, player id, name, franchise, yards, tds, a, b, ppr]; kind p: a=completions b=attempts (+ ints at end),
    r: a=carries, c: a=receptions b=targets."""
    by = defaultdict(lambda: defaultdict(list))
    for r in rows:
        if r["player_id"] and r["player_display_name"] and r.get("game_id"):
            by[r["game_id"]][fr(r["team"])].append(r)
    out = {}
    for gid, teams in by.items():
        lines = []
        for t, rs in teams.items():
            ppr = lambda r: round(float(r.get("fantasy_points_ppr") or 0), 1)
            for r in sorted(rs, key=lambda r: -num(r["passing_yards"]))[:1]:
                if num(r["attempts"]) >= 5:
                    lines.append(["p", r["player_id"], r["player_display_name"], t, num(r["passing_yards"]), num(r["passing_tds"]),
                                  num(r["completions"]), num(r["attempts"]), ppr(r), num(r["passing_interceptions"])])
            for r in sorted(rs, key=lambda r: -num(r["rushing_yards"]))[:2]:
                if num(r["carries"]) and num(r["rushing_yards"]) >= 20:
                    lines.append(["r", r["player_id"], r["player_display_name"], t, num(r["rushing_yards"]), num(r["rushing_tds"]),
                                  num(r["carries"]), 0, ppr(r)])
            for r in sorted(rs, key=lambda r: -num(r["receiving_yards"]))[:2]:
                if num(r["receptions"]) and num(r["receiving_yards"]) >= 20:
                    lines.append(["c", r["player_id"], r["player_display_name"], t, num(r["receiving_yards"]), num(r["receiving_tds"]),
                                  num(r["receptions"]), num(r["targets"]), ppr(r)])
        out[gid] = lines
    return out


def meeting(g, lines):
    # [season, type, week, away, home, away score, home score, overtime, day, game id, lines]
    return [int(g["season"]), g["game_type"], int(g["week"]), g["away_team"], g["home_team"], int(g["away_score"]),
            int(g["home_score"]), 1 if g["overtime"] == "1" else 0, g["gameday"], g["game_id"], lines]


def pair_of(g):
    return "-".join(sorted((fr(g["away_team"]), fr(g["home_team"]))))


def dump(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    txt = json.dumps(obj, separators=(",", ":"))
    if os.path.exists(path) and open(path).read() == txt:
        return False
    open(path, "w").write(txt)
    return True


def main():
    full = "--all" in sys.argv
    gpath = os.path.join(ROOT, "raw", "games.csv")
    if not os.path.exists(gpath):
        print("series: raw/games.csv missing, skipped")
        return
    games = [g for g in csv.DictReader(open(gpath, newline="")) if g["home_score"] not in ("", "NA") and int(g["season"]) >= 1999]
    cur = max(int(g["season"]) for g in games)
    seasons = range(1999, cur + 1) if full else [cur]
    pairs = defaultdict(list)
    if not full:  # keep older seasons from what is already built
        for name in os.listdir(OUT) if os.path.isdir(OUT) else []:
            if name.endswith(".json") and name != "index.json":
                d = json.load(open(os.path.join(OUT, name)))
                pairs[name[:-5]] = [m for m in d["games"] if m[0] != cur]
    for season in seasons:
        if season == cur:
            p = os.path.join(ROOT, "raw", "stats_player_week.csv")
            rows = [r for r in csv.DictReader(open(p, newline="")) if r["season"] == str(cur)] if os.path.exists(p) else week_rows(cur)
        else:
            rows = week_rows(season)
        lines = perfs(rows)
        del rows
        for g in games:
            if int(g["season"]) == season:
                pairs[pair_of(g)].append(meeting(g, lines.get(g["game_id"], [])))
        print(f"series: {season}", flush=True)
    index, wrote = {}, 0
    for key, ms in sorted(pairs.items()):
        ms.sort(key=lambda m: m[8])
        a, b = key.split("-")
        w = {a: 0, b: 0, "t": 0}
        for m in ms:
            if m[5] == m[6]:
                w["t"] += 1
            else:
                w[fr(m[3] if m[5] > m[6] else m[4])] += 1
        last = ms[-1]
        index[key] = [w[a], w[b], w["t"], len(ms), last[0], last[9]]
        wrote += dump(os.path.join(OUT, key + ".json"), {"a": a, "b": b, "games": ms})
    dump(os.path.join(OUT, "index.json"), {"first": 1999, "last": cur, "pairs": index})
    size = sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT)) // 1024
    print(f"series: {len(index)} pairs, {wrote} files changed, {size} KB")


if __name__ == "__main__":
    main()
