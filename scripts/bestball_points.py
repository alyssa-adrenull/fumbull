"""Weekly fantasy points for best ball leagues (accounts/fumbull_accounts.py scores them, web/bestball.js shows them).

Two files, and nflverse's game always wins:
  web/data/bestball-points/<season>.json  official stats, from this script in the daily refresh. One per season, kept in git
      for good, so finished leagues can still be opened years later:
        {"season": 2027, "games": {game id: [week, away, home, kickoff (unix) or null, 1 once its official stats are in]},
         "p": {game id: {player id: [PPR, half PPR, standard, "stat line"]}}}
  web/data/bestball-live.json             during and after games, from BALLDONTLIE's box scores through live_scores.py ->
      save_live() (not tracked in git): {"season": 2027, "games": {game id: {"st": "live"|"final", "p": the same}}}

Weeks 1 to 17 only: best ball leagues end there. A player missing from a game's "p" has no stats in it: 0 points.
Scoring is playoff_fantasy.py's (every lost fumble costs 2, returns included), kept to the hundredth so ties are rare.
BALLDONTLIE has no 2-point conversions, so those arrive with the official stats the next morning. ESPN's data is never
used here, because leagues also have to work in the phone app.
Usage: python3 scripts/bestball_points.py [season]   (after build_data.py and build_bestball.py)
Standard library only.
"""
import csv
import datetime as dt
import json
import os
import sys
from zoneinfo import ZoneInfo

from fantasy import num
from playoff_fantasy import read, skill_line, write

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA, RAW = os.path.join(ROOT, "web", "data"), os.path.join(ROOT, "raw")
OUT, LIVE = os.path.join(DATA, "bestball-points"), os.path.join(DATA, "bestball-live.json")
POS, LAST = ("QB", "RB", "FB", "WR", "TE"), 17


def points(s):
    """[PPR, half PPR, standard] for a player's stats in playoff_fantasy.py's short names."""
    v = lambda k: s.get(k) or 0
    std = (v("pyd") * 0.04 + v("ptd") * 4 - v("int") * 2 + (v("ryd") + v("reyd")) * 0.1 + (v("rtd") + v("retd") + v("sttd")) * 6
           + v("two") * 2 - v("fl") * 2)
    return [round(std + v("rec") * x, 2) for x in (1, 0.5, 0)]


def entry(s):
    """What a game's "p" holds for one player, or None if they did nothing that counts."""
    line = skill_line(s)
    return [*points(s), line] if line else None


def official(rows, games, pool):
    """Rows of stats_player_week and games.csv (one season's) -> ({game id: [...]}, {game id: {player id: [...]}}).
    pool: ids of players who can be drafted, scored wherever nflverse lists them now."""
    G, by, seen, out = {}, {}, {}, {}
    for g in games:
        wk = int(g["week"])
        if g["game_type"] != "REG" or wk > LAST:
            continue
        try:
            ko = int(dt.datetime.fromisoformat(f"{g['gameday']}T{g['gametime']}").replace(tzinfo=ZoneInfo("America/New_York")).timestamp())
        except ValueError:  # no time set yet
            ko = None
        G[g["game_id"]] = [wk, g["away_team"], g["home_team"], ko, 0]
        by[wk, g["away_team"]] = by[wk, g["home_team"]] = g["game_id"]
    for r in rows:
        gid = by.get((int(r["week"]), r["team"])) if r["season_type"] == "REG" else None
        if not gid:
            continue
        seen.setdefault(gid, set()).add(r["team"])
        if r["position"] not in POS and r["player_id"] not in pool:
            continue
        e = entry({"cmp": num(r["completions"]), "att": num(r["attempts"]), "pyd": num(r["passing_yards"]), "ptd": num(r["passing_tds"]),
                   "int": num(r["passing_interceptions"]), "car": num(r["carries"]), "ryd": num(r["rushing_yards"]), "rtd": num(r["rushing_tds"]),
                   "rec": num(r["receptions"]), "reyd": num(r["receiving_yards"]), "retd": num(r["receiving_tds"]), "sttd": num(r["special_teams_tds"]),
                   "two": sum(num(r[y + "_2pt_conversions"]) for y in ("passing", "rushing", "receiving")), "fl": num(r["fumbles_lost_total"])})
        if e:
            out.setdefault(gid, {})[r["player_id"]] = e
    results = {g["game_id"] for g in games if g["result"] != ""}
    for gid in G:
        G[gid][4] = int(gid in results and len(seen.get(gid, ())) == 2)  # both teams' players are in
    return G, {gid: p for gid, p in out.items() if G[gid][4]}


def live_stats(s):
    """live_scores.py's short stat names -> playoff_fantasy.py's."""
    return {**{k: s.get(k) for k in ("cmp", "att", "pyd", "ptd", "int", "car", "ryd", "rtd", "rec", "reyd", "retd", "fl")},
            "sttd": (s.get("krtd") or 0) + (s.get("prtd") or 0)}


def save_live(season, week, games):
    """Called by live_scores.py with live.json's games. Earlier games stay until the next week is under way, in case the
    official stats are late."""
    if week > LAST:
        return
    old = read(LIVE)
    keep = {gid: g for gid, g in (old.get("games") or {}).items() if int(gid.split("_")[1]) >= week - 1} if old.get("season") == season else {}
    new = dict(keep)
    for gid, g in games.items():
        if g["st"] not in ("in_progress", "final"):
            continue
        p = {r["id"]: e for r in g.get("box") or [] if r["id"] and (e := entry(live_stats(r["s"])))}
        new[gid] = {"st": "final" if g["st"] == "final" else "live", "p": p or (keep.get(gid) or {}).get("p", {})}
    if new != old.get("games"):
        write(LIVE, {"season": season, "games": new})


def main():
    def rows(name):
        with open(os.path.join(RAW, name), newline="", encoding="utf-8") as f:
            return list(csv.DictReader(f))
    season = int(sys.argv[1] if len(sys.argv) > 1 else read(os.path.join(DATA, "meta.json"))["season"])
    pool = {p[0] for p in read(os.path.join(DATA, "bestball.json")).get("players", [])}
    games, p = official(rows("stats_player_week.csv"), [g for g in rows("games.csv") if g["season"] == str(season)], pool)
    os.makedirs(OUT, exist_ok=True)
    write(os.path.join(OUT, f"{season}.json"), {"season": season, "games": games, "p": p})
    print(f"best ball points: {len(p)} of {len(games)} games through week {LAST} of {season}")


if __name__ == "__main__":
    main()
