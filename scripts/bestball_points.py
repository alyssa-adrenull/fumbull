"""Weekly stats for best ball leagues (accounts/fumbull_accounts.py scores them, web/bestball.js shows them).

Two files, and nflverse's game always wins:
  web/data/bestball-points/<season>.json  official stats, from this script in the daily refresh. One per season, kept in git
      for good, so finished leagues can still be opened years later:
        {"season": 2027, "games": {game id: [week, away, home, kickoff (unix) or null, 1 once its official stats are in]},
         "p": {game id: {player id: [{stat: value}, "stat line"]}}}
  web/data/bestball-live.json             during and after games, from BALLDONTLIE's box scores through live_scores.py ->
      save_live() (not tracked in git): {"season": 2027, "games": {game id: {"st": "live"|"final", "p": the same}}}

Leagues choose their own points, so these are stats, not points. The names are the keys of the server's BB_PTS, plus "pap":
fantasy points for points allowed, which no league can change. Defenses are "DEF-<team>".
Weeks 1 to 17 only: best ball leagues end there. A player missing from a game's "p" has no stats in it: 0 points.
Every lost fumble counts, returns included, as in playoff_fantasy.py. BALLDONTLIE has no 2-point conversions, missed extra
points, safeties, or blocked kicks, and only a kicker's longest field goal has a distance, so those settle with the official
stats the next morning. ESPN's data is never used here, because leagues also have to work in the phone app.
Usage: python3 scripts/bestball_points.py [season]   (after build_data.py and build_bestball.py)
Standard library only.
"""
import csv
import datetime as dt
import json
import os
import sys
from zoneinfo import ZoneInfo

from fantasy import dst_tds, dst_week, kicker_week, num, pa_points
from pbp import plays_in
from playoff_fantasy import dst_line, kick_line, read, skill_line, write

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA, RAW = os.path.join(ROOT, "web", "data"), os.path.join(ROOT, "raw")
OUT, LIVE = os.path.join(DATA, "bestball-points"), os.path.join(DATA, "bestball-live.json")
POS, LAST = ("QB", "RB", "FB", "WR", "TE"), 17
SKILL = ("pyd", "ptd", "int", "ryd", "rtd", "rec", "reyd", "retd", "sttd", "two", "fl")
DST = ("dsk", "dint", "fr", "sfty", "blk", "dtd")


def skill(s):
    """What a game's "p" holds for one player, or None if they did nothing that counts. s: playoff_fantasy.py's short names."""
    line = skill_line(s)
    return [{k: s[k] for k in SKILL if s.get(k)}, line] if line else None


def kicker(made, tried, f40, f50, miss, xp, xptried, xpmiss, line=""):
    s = {"fg": made - f40 - f50, "fg40": f40, "fg50": f50, "fgmiss": miss, "xp": xp, "xpmiss": xpmiss}
    return [{k: v for k, v in s.items() if v}, line or kick_line(made, tried, xp, xptried)] if tried or xptried else None


def defense(w):
    """w: fantasy.py's dst_week."""
    return [{**{k: w[k] for k in DST if w[k]}, "pap": pa_points(w["pa"])}, dst_line(w)]


def official(rows, games, pool, teams=(), tds=None):
    """Rows of stats_player_week and games.csv (one season's) -> ({game id: [...]}, {game id: {player id: [...]}}).
    pool: ids of players who can be drafted, scored wherever nflverse lists them now. teams: rows of stats_team_week, tds:
    fantasy.dst_tds."""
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
        if r["position"] == "K":
            w = kicker_week(r)
            e = kicker(w["fgm"], w["fga"], w["fg40"], w["fg50"], num(r["fg_missed"]), w["xpm"], w["xpa"], num(r["pat_missed"]))
            if e:
                out.setdefault(gid, {})[r["player_id"]] = e
            continue
        if r["position"] not in POS and r["player_id"] not in pool:
            continue
        e = skill({"cmp": num(r["completions"]), "att": num(r["attempts"]), "pyd": num(r["passing_yards"]), "ptd": num(r["passing_tds"]),
                   "int": num(r["passing_interceptions"]), "car": num(r["carries"]), "ryd": num(r["rushing_yards"]), "rtd": num(r["rushing_tds"]),
                   "rec": num(r["receptions"]), "reyd": num(r["receiving_yards"]), "retd": num(r["receiving_tds"]), "sttd": num(r["special_teams_tds"]),
                   "two": sum(num(r[y + "_2pt_conversions"]) for y in ("passing", "rushing", "receiving")), "fl": num(r["fumbles_lost_total"])})
        if e:
            out.setdefault(gid, {})[r["player_id"]] = e
    results = {g["game_id"]: {g["away_team"]: num(g["home_score"]), g["home_team"]: num(g["away_score"])} for g in games if g["result"] != ""}
    for r in teams:  # results: the points each team allowed
        gid = by.get((int(r["week"]), r["team"])) if r["season_type"] == "REG" else None
        if gid in results:
            out.setdefault(gid, {})["DEF-" + r["team"]] = defense(dst_week(r, results[gid][r["team"]], (tds or {}).get((r["team"], int(r["week"])), 0)))
    for gid in G:
        G[gid][4] = int(gid in results and len(seen.get(gid, ())) == 2 and (not teams or sum(i.startswith("DEF-") for i in out.get(gid, {})) == 2))  # everyone is in
    return G, {gid: p for gid, p in out.items() if G[gid][4]}


def live_stats(s):
    """live_scores.py's short stat names -> playoff_fantasy.py's."""
    return {**{k: s.get(k) for k in ("cmp", "att", "pyd", "ptd", "int", "car", "ryd", "rtd", "rec", "reyd", "retd", "fl")},
            "sttd": (s.get("krtd") or 0) + (s.get("prtd") or 0)}


def live_entry(r):
    s = r["s"]
    if r["pos"] not in ("K", "PK"):
        return skill(live_stats(s))
    v = lambda k: s.get(k) or 0
    far = v("fglng")
    return kicker(v("fgm"), v("fga"), int(40 <= far < 50), int(far >= 50), v("fga") - v("fgm"), v("xpm"), v("xpm"), 0, f"{v('fgm'):g}/{v('fga'):g} FG, {v('xpm'):g} XP")


def live_defenses(gid, g):
    """Both team defenses, added up from the players' box scores and the score."""
    away, home = gid.split("_")[2:]
    out = {}
    for t, o, allowed in ((away, home, g.get("hs")), (home, away, g.get("as"))):
        tot = lambda team, *ks: sum(r["s"].get(k) or 0 for r in g["box"] if r["t"] == team for k in ks)
        fum = sum(r["s"].get("ftd") or 0 for r in g["box"] if r["t"] == t and r["pos"] not in POS)  # a fumble run in by the offense isn't theirs
        out["DEF-" + t] = defense({"dsk": tot(t, "dsk"), "dint": tot(t, "dint"), "fr": tot(o, "fl"), "sfty": 0, "blk": 0,
                                   "dtd": tot(t, "dtd", "krtd", "prtd") + fum, "pa": allowed or 0})
    return out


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
        p = {r["id"]: e for r in g.get("box") or [] if r["id"] and (e := live_entry(r))}
        if g.get("box"):
            p.update(live_defenses(gid, g))
        new[gid] = {"st": "final" if g["st"] == "final" else "live", "p": p or (keep.get(gid) or {}).get("p", {})}
    if new != old.get("games"):
        write(LIVE, {"season": season, "games": new})


def main():
    def rows(name):
        with open(os.path.join(RAW, name), newline="", encoding="utf-8") as f:
            return list(csv.DictReader(f))
    season = int(sys.argv[1] if len(sys.argv) > 1 else read(os.path.join(DATA, "meta.json"))["season"])
    pool = {p[0] for p in read(os.path.join(DATA, "bestball.json")).get("players", [])}
    games, p = official(rows("stats_player_week.csv"), [g for g in rows("games.csv") if g["season"] == str(season)], pool,
                        rows("stats_team_week.csv"), dst_tds(plays_in(os.path.join(RAW, "pbp.csv.gz"))))
    os.makedirs(OUT, exist_ok=True)
    write(os.path.join(OUT, f"{season}.json"), {"season": season, "games": games, "p": p})
    print(f"best ball points: {len(p)} of {len(games)} games through week {LAST} of {season}")


if __name__ == "__main__":
    main()
