"""All-time series between today's 32 franchises, for the rivalry pages (#rivalries, #rivalry-<A>-<B>).

Scores before 1999 come from FiveThirtyEight's historical NFL games file (1920 to 2020, every game with its
pregame Elo win chance); 1999 on from nfldata's games.csv (with the betting line). Franchises keep their history
through moves and renames (Oilers -> Titans, Cardinals in Chicago and St. Louis -> Arizona, and so on), the way
the NFL counts them; the Browns of 1946-95 are Cleveland's, and the Ravens start in 1996.

  rivalry/<TEAM>.json  every game the team played against another of today's franchises:
                       [date yyyymmdd, season, home, away, home score, away score, round, neutral, overtime, home win chance],
                       and for regular-season games since 1999: week, home offense EPA per play, away offense EPA per play,
                       home pass rate, away pass rate (null when not known)
                       round: "" regular season, P playoffs (before 1999), WC/DIV/CON/SB; overtime is null before 1999
  rivalry/index.json   each pair's all-time record and last meeting, for the rivalries index and team pages

Runs daily (cheap); the FiveThirtyEight file is downloaded once to raw/. Efficiency and pass rate come from
build_teamhist.py's team numbers for each game (nflverse's team stats by week).
"""
import csv, json, math, os, urllib.request
from collections import defaultdict

from build_teamhist import efficiency

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
RAW = os.path.join(ROOT, "raw")
OUT = os.path.join(ROOT, "web", "data", "rivalry")
URL538 = "https://raw.githubusercontent.com/fivethirtyeight/nfl-elo-game/master/data/nfl_games.csv"
TEAMS = "ARI ATL BAL BUF CAR CHI CIN CLE DAL DEN DET GB HOU IND JAX KC LA LAC LV MIA MIN NE NO NYG NYJ PHI PIT SEA SF TB TEN WAS".split()
M538 = {"WSH": "WAS", "LAR": "LA", "OAK": "LV"}
MNOW = {"OAK": "LV", "SD": "LAC", "STL": "LA"}


def num(v):
    try:
        x = float(v)
    except (TypeError, ValueError):
        return None
    return None if x != x else x


def phi(z):
    return 0.5 * (1 + math.erf(z / math.sqrt(2)))


def main():
    p538 = os.path.join(RAW, "nfl_games_538.csv")
    if not os.path.exists(p538):
        os.makedirs(RAW, exist_ok=True)
        with urllib.request.urlopen(URL538, timeout=120) as r, open(p538, "wb") as f:
            f.write(r.read())
    games = []
    rows = list(csv.DictReader(open(p538, newline="")))
    last_po = {}  # each season's last playoff game is the title game (the Super Bowl from 1966)
    for x in rows:
        if x["playoff"] == "1":
            last_po[x["season"]] = max(last_po.get(x["season"], ""), x["date"])
    for x in rows:
        s = int(x["season"])
        if s >= 1999:
            continue
        h, a = M538.get(x["team1"], x["team1"]), M538.get(x["team2"], x["team2"])
        if h not in TEAMS or a not in TEAMS:
            continue
        rd = ""
        if x["playoff"] == "1":
            rd = "SB" if s >= 1966 and x["date"] == last_po[x["season"]] else "P"
        games.append([int(x["date"].replace("-", "")), s, h, a, int(x["score1"]), int(x["score2"]), rd, int(x["neutral"]), None, round(float(x["elo_prob1"]), 3)])
    with open(os.path.join(ROOT, "web", "data", "meta.json")) as f:
        eff = efficiency(json.load(f)["season"])
    with open(os.path.join(RAW, "games.csv"), newline="") as f:
        for g in csv.DictReader(f):
            if g["home_score"] == "" or int(g["season"]) < 1999:
                continue
            h, a = MNOW.get(g["home_team"], g["home_team"]), MNOW.get(g["away_team"], g["away_team"])
            sp = num(g["spread_line"])
            row = [int(g["gameday"].replace("-", "")), int(g["season"]), h, a, int(g["home_score"]), int(g["away_score"]),
                          "" if g["game_type"] == "REG" else g["game_type"], 1 if g["location"] == "Neutral" else 0,
                          1 if g["overtime"] == "1" else 0, round(phi(sp / 13.5), 3) if sp is not None else None]
            if g["game_type"] == "REG":
                wk = {t: eff.get(row[1], {}).get(t, {}).get("wk", {}).get(g["week"]) or [None] * 3 for t in (h, a)}
                row += [int(g["week"]), wk[h][0], wk[a][0], wk[h][2], wk[a][2]]
            games.append(row)
    games.sort(key=lambda g: g[:4])
    by = defaultdict(list)
    for g in games:
        by[g[2]].append(g)
        by[g[3]].append(g)
    os.makedirs(OUT, exist_ok=True)
    for t in TEAMS:
        with open(os.path.join(OUT, f"{t}.json"), "w") as f:
            json.dump(by[t], f, separators=(",", ":"))
    pairs = {}
    for g in games:
        a, b = sorted((g[2], g[3]))
        r = pairs.setdefault(f"{a}-{b}", [0, 0, 0, 0, 0, 0])  # a wins, b wins, ties, playoff meetings, first season, last date
        hs, as_ = g[4], g[5]
        w = g[2] if hs > as_ else g[3] if as_ > hs else None
        r[0 if w == a else 1 if w == b else 2] += 1
        r[3] += g[6] != ""
        r[4] = r[4] or g[1]
        r[5] = g[0]
    with open(os.path.join(OUT, "index.json"), "w") as f:
        json.dump({"cols": ["aw", "bw", "t", "po", "first", "last"], "pairs": pairs}, f, separators=(",", ":"))
    print("rivalries:", len(games), "games,", len(pairs), "pairs")


if __name__ == "__main__":
    main()
