#!/usr/bin/env python3
"""Builds Fumbull's history back to 1999 from nflverse: past seasons and player careers.

Usage: python3 scripts/build_history.py [first_season] [last_season]
       (defaults: 1999 to the last finished season)

Downloads (cached in raw/history/, not committed):
  nflverse-data stats_player_reg_<season>.csv and stats_player_post_<season>.csv,
  players.csv (bio) and nfldata games.csv (results).

Writes web/data/history/ (loaded lazily by web/history.js, so the home page stays small):
  seasons.json          one line per season: champion, runner-up, MVP-style leaders
  season-<year>.json    standings, playoff results, and every player's season line
  weeks-<year>.json     every week of that season: scores, top performers, and game details
  box/<year>-<week>.json  every player's line in every game of that week (past game pages)
  index.json            every player since 1999 for search: id, name, position, years, last team
  careers/<xx>.json     career lines, split into 64 files by player id so a career page loads ~100 KB

Finished seasons never change, so .github/workflows/build-history.yml runs this once a year
(March 1, after the Super Bowl) or by hand.
The current season comes from the daily build (stats.json) and is added in the browser.
"""
import csv, json, os, sys, datetime, urllib.request
from collections import defaultdict

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
RAW = os.path.join(ROOT, "raw", "history")
OUT = os.path.join(ROOT, "web", "data", "history")
REL = "https://github.com/nflverse/nflverse-data/releases/download"
GAMES_URL = "https://raw.githubusercontent.com/nflverse/nfldata/master/data/games.csv"
SHARDS = 64

# The stats kept for every season line, named as in nflverse (and in web/data/catalog.json).
COLS = [
    "games",
    "completions", "attempts", "passing_yards", "passing_tds", "passing_interceptions", "sacks_suffered", "passing_epa",
    "carries", "rushing_yards", "rushing_tds", "rushing_epa",
    "targets", "receptions", "receiving_yards", "receiving_tds", "receiving_epa",
    "fumbles_lost_total",
    "def_tackles_solo", "def_tackle_assists", "def_tackles_for_loss", "def_sacks", "def_qb_hits",
    "def_interceptions", "def_pass_defended", "def_fumbles_forced", "def_tds",
    "fg_made", "fg_att", "fg_long", "pat_made", "pat_att", "pt_att", "pt_yards",
    "punt_return_yards", "kickoff_return_yards", "special_teams_tds",
    "fantasy_points", "fantasy_points_ppr",
]
MAXC = {"fg_long"}  # combine with max, not sum

# 1999-2001 alignment (six divisions); 2002 onwards uses today's eight.
OLD_DIV = {
    "AFC East": "BUF IND MIA NE NYJ", "AFC Central": "BAL CIN CLE JAX PIT TEN", "AFC West": "DEN KC OAK SD SEA",
    "NFC East": "ARI DAL NYG PHI WAS", "NFC Central": "CHI DET GB MIN TB", "NFC West": "ATL CAR NO SF STL",
}
NEW_DIV = {
    "AFC East": "BUF MIA NE NYJ", "AFC North": "BAL CIN CLE PIT", "AFC South": "HOU IND JAX TEN", "AFC West": "DEN KC LV LAC",
    "NFC East": "DAL NYG PHI WAS", "NFC North": "CHI DET GB MIN", "NFC South": "ATL CAR NO TB", "NFC West": "ARI LA SF SEA",
}
CITY = {
    "ARI": "Arizona Cardinals", "ATL": "Atlanta Falcons", "BAL": "Baltimore Ravens", "BUF": "Buffalo Bills",
    "CAR": "Carolina Panthers", "CHI": "Chicago Bears", "CIN": "Cincinnati Bengals", "CLE": "Cleveland Browns",
    "DAL": "Dallas Cowboys", "DEN": "Denver Broncos", "DET": "Detroit Lions", "GB": "Green Bay Packers",
    "HOU": "Houston Texans", "IND": "Indianapolis Colts", "JAX": "Jacksonville Jaguars", "KC": "Kansas City Chiefs",
    "LA": "Los Angeles Rams", "LAC": "Los Angeles Chargers", "LV": "Las Vegas Raiders", "MIA": "Miami Dolphins",
    "MIN": "Minnesota Vikings", "NE": "New England Patriots", "NO": "New Orleans Saints", "NYG": "New York Giants",
    "NYJ": "New York Jets", "OAK": "Oakland Raiders", "PHI": "Philadelphia Eagles", "PIT": "Pittsburgh Steelers",
    "SD": "San Diego Chargers", "SEA": "Seattle Seahawks", "SF": "San Francisco 49ers", "STL": "St. Louis Rams",
    "TB": "Tampa Bay Buccaneers", "TEN": "Tennessee Titans", "WAS": "Washington",
}
# today's team id for each old one, so history links to the current team page
FRANCHISE = {"STL": "LA", "SD": "LAC", "OAK": "LV"}
ROUND = {"WC": "Wild card", "DIV": "Divisional round", "CON": "Conference title game", "SB": "Super Bowl"}


def old_id(t, season):
    """nflverse player stats use today's ids for every year; show the abbreviation of that season."""
    if t == "LA" and season < 2016: return "STL"
    if t == "LAC" and season < 2017: return "SD"
    if t == "LV" and season < 2020: return "OAK"
    return t


def team_name(t, season):
    if t == "WAS" and season >= 2022:
        return "Washington Commanders"
    return CITY.get(t, t)


def fetch(url, name, force=False):
    os.makedirs(RAW, exist_ok=True)
    path = os.path.join(RAW, name)
    if force or not os.path.exists(path):
        print("->", name, flush=True)
        for attempt in range(4):
            try:
                with urllib.request.urlopen(url, timeout=120) as r, open(path + ".part", "wb") as f:
                    f.write(r.read())
                os.replace(path + ".part", path)
                break
            except Exception as e:  # network hiccup: retry, then give up loudly
                if attempt == 3:
                    raise SystemExit(f"Could not download {url}: {e}")
    with open(path, newline="") as f:
        return list(csv.DictReader(f))


def num(v):
    try:
        x = float(v)
    except (TypeError, ValueError):
        return 0
    if x != x:
        return 0
    x = round(x, 2)
    return int(x) if x.is_integer() else x


def line(r):
    return [num(r.get(c)) for c in COLS]


def has_stats(vals):
    return any(v for c, v in zip(COLS, vals) if c != "games")


def dump(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w") as f:
        json.dump(obj, f, separators=(",", ":"))


def shard(pid):
    # same hash as shardOf() in web/history.js
    h = 2166136261  # 32-bit FNV-1a
    for ch in pid:
        h = ((h ^ ord(ch)) * 16777619) & 0xFFFFFFFF
    return h % SHARDS


def standings(season, games):
    reg = [g for g in games if g["season"] == str(season) and g["game_type"] == "REG" and g["result"] != ""]
    rec = defaultdict(lambda: {"w": 0, "l": 0, "t": 0, "pf": 0, "pa": 0})
    for g in reg:
        a, h, sa, sh = g["away_team"], g["home_team"], int(g["away_score"]), int(g["home_score"])
        for me, us, them in ((a, sa, sh), (h, sh, sa)):
            r = rec[me]
            r["pf"] += us; r["pa"] += them
            r["w" if us > them else "l" if us < them else "t"] += 1
    po = [g for g in games if g["season"] == str(season) and g["game_type"] in ROUND and g["result"] != ""]
    exit_round, playoffs = {}, []
    order = list(ROUND)
    for g in sorted(po, key=lambda g: (order.index(g["game_type"]), g["gameday"])):
        a, h, sa, sh = g["away_team"], g["home_team"], int(g["away_score"]), int(g["home_score"])
        win, lose = (a, h) if sa > sh else (h, a)
        exit_round[lose] = f"Lost {ROUND[g['game_type']].lower().replace('super bowl', 'Super Bowl')}"
        if g["game_type"] == "SB":
            exit_round[win] = "Won Super Bowl"
        exit_round.setdefault(win, "")
        playoffs.append({"rd": g["game_type"], "a": a, "h": h, "as": sa, "hs": sh, "ot": g["overtime"] == "1", "day": g["gameday"]})
    divs = OLD_DIV if season < 2002 else NEW_DIV
    teams = []
    for div, ids in divs.items():
        for t in ids.split():
            # the year a team moved: games.csv uses the abbreviation of that season
            tid = t
            if t == "LV" and season < 2020: tid = "OAK"
            if t == "LAC" and season < 2017: tid = "SD"
            if t == "LA" and season < 2016: tid = "STL"
            if tid not in rec:
                continue
            r = rec[tid]
            teams.append({"id": tid, "fr": FRANCHISE.get(tid, tid), "name": team_name(tid, season), "div": div,
                          **r, "po": exit_round.get(tid)})
    return teams, playoffs


# per-week stats kept for a week's top performers (fantasy order); names as in nflverse
WEEK_COLS = ["fantasy_points_ppr", "fantasy_points", "receptions", "completions", "attempts", "passing_yards",
             "passing_tds", "passing_interceptions", "carries", "rushing_yards", "rushing_tds", "targets",
             "receiving_yards", "receiving_tds", "def_sacks", "def_interceptions", "def_tackles_solo",
             "def_tackle_assists", "fg_made", "fg_att"]
WEEK_LEADS = ["passing_yards", "rushing_yards", "receiving_yards", "def_sacks"]


def game_info(g):
    """Game page details from nfldata games.csv: stadium, roof, surface, weather, line, coaches, starting QBs, referee."""
    f = lambda k: (g.get(k) or "").strip()
    out = {"stad": f("stadium"), "roof": f("roof"), "surf": f("surface"), "temp": f("temp"), "wind": f("wind"),
           "sp": f("spread_line"), "tot": f("total_line"), "ac": f("away_coach"), "hc": f("home_coach"),
           "aq": f("away_qb_name"), "hq": f("home_qb_name"), "ref": f("referee"), "neu": f("location") == "Neutral"}
    return {k: v for k, v in out.items() if v not in ("", False, "NA")}


# Box score columns for past game pages (box-<year>.json)
BOX_COLS = ["completions", "attempts", "passing_yards", "passing_tds", "passing_interceptions", "sacks_suffered",
            "carries", "rushing_yards", "rushing_tds", "receptions", "targets", "receiving_yards", "receiving_tds",
            "def_tackles_solo", "def_tackle_assists", "def_tackles_for_loss", "def_sacks", "def_qb_hits", "def_interceptions",
            "def_pass_defended", "fg_made", "fg_att", "fg_long", "pat_made", "pat_att", "pt_att", "pt_yards",
            "punt_returns", "punt_return_yards", "kickoff_returns", "kickoff_return_yards", "fantasy_points_ppr"]


def box_files(season, week_rows):
    """Every player's line in every game of one season, for past game pages, one small file per week:
    {week: {"cols": BOX_COLS, "g": {game id: [[player id, name, position, team, [col index, value, ...]]]}}}.
    Only non-zero stats are kept (index, value pairs), which keeps a week's file around 20 KB."""
    out = defaultdict(lambda: defaultdict(list))
    for r in week_rows:
        gid = r.get("game_id")
        if not gid or not r["player_id"] or not r["player_display_name"]:
            continue
        vals = [num(r.get(c)) for c in BOX_COLS]
        vals = [int(v) if v == int(v) else round(v, 1) for v in vals]
        if not any(vals[:-1]):
            continue
        sparse = [x for i, v in enumerate(vals) if v for x in (i, v)]
        out[int(r["week"])][gid].append([r["player_id"], r["player_display_name"], r["position"], old_id(r["team"], season), sparse])
    return {wk: {"season": season, "cols": BOX_COLS, "g": g} for wk, g in out.items()}


def weeks_file(season, games, week_rows):
    """Every week of one season: scores and top performers, for the week picker on #s-<year>."""
    sg = [g for g in games if g["season"] == str(season) and g["result"] != ""]
    by_wk = defaultdict(list)
    for r in week_rows:
        if r["player_id"] and r["player_display_name"]:
            by_wk[int(r["week"])].append(r)
    out = []
    for wk in sorted({int(g["week"]) for g in sg}):
        gs = sorted((g for g in sg if int(g["week"]) == wk), key=lambda g: (g["gameday"], g["gametime"]))
        kind = gs[0]["game_type"]
        rows = by_wk.get(wk, [])
        pick = sorted(rows, key=lambda r: -num(r["fantasy_points_ppr"]))[:15]
        for c in WEEK_LEADS:
            pick += sorted(rows, key=lambda r: -num(r[c]))[:5]
        seen, top = set(), []
        for r in pick:
            if r["player_id"] in seen:
                continue
            seen.add(r["player_id"])
            top.append([r["player_id"], r["player_display_name"], r["position"], old_id(r["team"], season),
                        old_id(r["opponent_team"], season), *[num(r.get(c)) for c in WEEK_COLS]])
        out.append({"wk": wk, "kind": kind,
                    "games": [{"a": g["away_team"], "h": g["home_team"], "as": int(g["away_score"]), "hs": int(g["home_score"]),
                               "ot": g["overtime"] == "1", "day": g["gameday"], "gid": g["game_id"], **game_info(g)} for g in gs],
                    "top": top})
    return {"season": season, "cols": WEEK_COLS, "weeks": out}


def main():
    today = datetime.date.today()
    # a season runs September to February: from March on, last year's season is finished
    finished = today.year - 1 if today.month >= 3 else today.year - 2
    first = int(sys.argv[1]) if len(sys.argv) > 1 else 1999
    last = int(sys.argv[2]) if len(sys.argv) > 2 else finished

    games = fetch(GAMES_URL, "games.csv", force=True)
    bio = {p["gsis_id"]: p for p in fetch(f"{REL}/players/players.csv", "players.csv", force=True)}

    careers = defaultdict(lambda: {"s": [], "p": []})
    names = {}
    seasons = []
    for season in range(first, last + 1):
        reg = fetch(f"{REL}/stats_player/stats_player_reg_{season}.csv", f"reg_{season}.csv")
        post = fetch(f"{REL}/stats_player/stats_player_post_{season}.csv", f"post_{season}.csv")
        weekly = fetch(f"{REL}/stats_player/stats_player_week_{season}.csv", f"week_{season}.csv")
        dump(os.path.join(OUT, f"weeks-{season}.json"), weeks_file(season, games, weekly))
        os.makedirs(os.path.join(OUT, "box"), exist_ok=True)
        for wk, bx in box_files(season, weekly).items():
            dump(os.path.join(OUT, "box", f"{season}-{wk:02d}.json"), bx)
        del weekly
        teams, playoffs = standings(season, games)
        rows, post_rows = [], []
        for r in reg:
            pid = r["player_id"]
            if not pid or pid == "0" or not r["player_display_name"]:
                continue  # team-level leftovers
            vals = line(r)
            if not has_stats(vals):
                continue
            pos = r["position"] or bio.get(pid, {}).get("position", "")
            names[pid] = (r["player_display_name"], pos)
            team = old_id(r["recent_team"], season)
            rows.append([pid, r["player_display_name"], pos, team, *vals])
            careers[pid]["s"].append([season, team, *vals])
        for r in post:
            pid = r["player_id"]
            if not pid or pid == "0" or not r["player_display_name"]:
                continue
            vals = line(r)
            if not has_stats(vals):
                continue
            names.setdefault(pid, (r["player_display_name"], r["position"]))
            post_rows.append([pid, *vals])
            careers[pid]["p"].append([season, old_id(r["recent_team"], season), *vals])
        sb = next((g for g in playoffs if g["rd"] == "SB"), None)
        champ = runner = None
        if sb:
            champ, runner = (sb["a"], sb["h"]) if sb["as"] > sb["hs"] else (sb["h"], sb["a"])
        best = lambda key: max(rows, key=lambda r: r[4 + COLS.index(key)], default=None)
        leaders = {}
        for key in ("passing_yards", "rushing_yards", "receiving_yards", "def_sacks", "fantasy_points_ppr"):
            b = best(key)
            if b:
                leaders[key] = [b[0], b[1], b[3], b[4 + COLS.index(key)]]
        dump(os.path.join(OUT, f"season-{season}.json"), {
            "season": season, "cols": COLS, "teams": teams, "playoffs": playoffs,
            "players": rows, "post": post_rows,
        })
        seasons.append({"season": season, "champ": champ, "runner": runner,
                        "sb": [sb["as"], sb["hs"]] if sb else None, "sbA": sb["a"] if sb else None,
                        "champName": team_name(champ, season) if champ else None,
                        "runnerName": team_name(runner, season) if runner else None,
                        "leaders": leaders,
                        # every team's record: id -> [franchise id, wins, losses, ties, points for, against, playoff result]
                        "teams": {t["id"]: [t["fr"], t["w"], t["l"], t["t"], t["pf"], t["pa"], t["po"]] for t in teams}})
        print(f"{season}: {len(rows)} players, champion {champ}", flush=True)

    # careers, split into shards
    shards = defaultdict(dict)
    index = []
    for pid, c in careers.items():
        b = bio.get(pid, {})
        name, pos = names[pid]
        draft = ""
        if b.get("draft_year") and b.get("draft_round"):
            draft = f"{b['draft_year']} round {b['draft_round']}, pick {b.get('draft_pick') or '?'}" + (f" ({b['draft_team']})" if b.get("draft_team") else "")
        elif b.get("rookie_season"):
            draft = "Undrafted"
        shards[shard(pid)][pid] = {
            "name": name, "pos": pos or b.get("position", ""), "born": b.get("birth_date") or None,
            "college": b.get("college_name") or None, "draft": draft or None,
            "ht": num(b.get("height")) or None, "wt": num(b.get("weight")) or None,
            "s": c["s"], "p": c["p"],
        }
        yrs = [s[0] for s in c["s"]] or [s[0] for s in c["p"]]
        last_team = (c["s"] or c["p"])[-1][1]
        ppr = round(sum(s[2 + COLS.index("fantasy_points_ppr")] for s in c["s"]), 1)
        index.append([pid, name, pos, min(yrs), max(yrs), FRANCHISE.get(last_team, last_team), ppr])
    for k, v in shards.items():
        dump(os.path.join(OUT, "careers", f"{k:02d}.json"), {"cols": COLS, "players": v})
    index.sort(key=lambda r: -r[6])
    # all-time leaders since the first season (regular season)
    alltime = {}
    for key in ("passing_yards", "passing_tds", "rushing_yards", "rushing_tds", "receiving_yards", "receptions",
                "receiving_tds", "def_sacks", "def_interceptions", "fg_made", "fantasy_points_ppr"):
        i = 2 + COLS.index(key)
        tot = sorted(((round(sum(x[i] for x in c["s"]), 1), pid) for pid, c in careers.items()), reverse=True)[:25]
        alltime[key] = [[pid, names[pid][0], names[pid][1], v] for v, pid in tot if v]
    dump(os.path.join(OUT, "index.json"), {"shards": SHARDS, "first": first, "last": last, "players": index})
    dump(os.path.join(OUT, "seasons.json"), {"cols": COLS, "built": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
                                             "first": first, "last": last, "alltime": alltime, "seasons": seasons[::-1]})
    print(f"Done: {len(seasons)} seasons, {len(index)} players.")


if __name__ == "__main__":
    main()
