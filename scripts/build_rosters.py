#!/usr/bin/env python3
"""Every team's roster in every season since 1999: web/data/rosters/<year>.json (all teams in one file, about 200 KB).
Used by web/roster.js, the Roster card on team season pages (#ts-<team>-<year>).

  python3 scripts/build_rosters.py             this season (daily refresh; needs raw/ from fetch_data.sh), and any finished season not done yet
  python3 scripts/build_rosters.py --all       every season since 1999 (about 1 minute, plus 330 MB of downloads into raw/)
  python3 scripts/build_rosters.py 2011 2024   just these

Source: nflverse rosters, weekly since 2002 and one a season from 1999 to 2001. What they hold changes over the years:
  1999-2001  one row per player and team, with no weeks
  2002-2015  only the 53 on the roster each week. status_description_abbr is that week's (A.. = dressed, I.. = inactive);
             status is how the season ended for the player, and a player who changed teams has a row for each status
  2016 on    status is that week's, and injured reserve is listed too; practice squads start in 2017. Week 1 of 2016
             is the summer roster of about 75, so that season counts from week 2 (plus anyone who played in week 1)
Games are regular-season games for that team: with a snap since 2013 (snap counts), dressed for 2002 to 2012, and with
a stat before that (blank for players without one, like most offensive linemen).

  {"season", "week" (the last one, regular season), "done" (1 once the season is over), "t": {team: [row, ...]}}
  row = [id, name, number, position, age on September 1, height in inches, weight, seasons before this one (0 = rookie),
         college, games, status, first week, last week, 1 if he has a page on Fumbull, 1 if he was never on the 53]
  status: 0 on the team to the end (or now), 1 injured reserve, 2 PUP list, 3 non-football injury list, 4 suspended,
          5 another reserve list, 6 practice squad, 7 left
  first week is 0 for players there from the start, and last week is 0 for players there to the end. Unknowns are null.
Teams are filed under today's abbreviation (2003 Oakland is LV).
"""
import os
import sys
from collections import Counter, defaultdict

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_numbers import DATA, FIRST, RAW, REL, TEAM, WEEKLY, dump, f, fetch, load, number, roster_file, rows  # noqa: E402
from build_teamhist import fr  # noqa: E402

OUT = os.path.join(DATA, "rosters")
BY_WEEK, SNAPS = 2016, 2013
ACTIVE, IR, PUP, NFI, SUSPENDED, RESERVE, PRACTICE, LEFT = range(8)
STATUS = {"ACT": ACTIVE, "INA": ACTIVE, "RES": IR, "PUP": PUP, "RSN": NFI, "SUS": SUSPENDED, "RSR": RESERVE, "EXE": RESERVE, "DEV": PRACTICE}
# reserve lists other than injured reserve, by their code (listed since 2020)
CODE = {"R04": PUP, "R05": NFI, "R47": NFI, **{k: RESERVE for k in ("R03", "R06", "R27", "R30", "R33", "R34", "R40", "R42", "R59", "R62")}}
GONE = {"R02", "R09", "R23", "R36", "W03"}  # retired, signed for next season, released
POS = {"OT": "T", "OG": "G", "HB": "RB", "SAF": "S", "PK": "K", "PR": "WR"}
COARSE = {"OL", "DL", "DB", "LB", "SPEC", ""}


def team(t):
    return fr(TEAM.get(t, t))


def state(r, y):
    """The status of one roster row, or None when it only says the player is gone."""
    code = r.get("status_description_abbr") or ""
    if y >= BY_WEEK:
        if y == BY_WEEK and (r["wk"] == 1 or r["status"] == "DEV"):
            return None
        if r["status"] == "RES":
            return None if code in GONE else CODE.get(code, IR)
        return STATUS.get(r["status"])
    if y >= WEEKLY:
        return ACTIVE if code[:1] in ("A", "I") else None
    return STATUS.get(r["status"], LEFT)


def position(r):
    p = r["depth_chart_position"] if r["position"] in COARSE and r["depth_chart_position"] else r["position"]
    return POS.get(p, p)


def games(y, season, pfr):
    """{(id, team): games}, or None when the rosters themselves say who dressed."""
    out = Counter()
    if y >= SNAPS:
        path = os.path.join(RAW, "snap_counts.csv") if y == season else fetch(f"{REL}/snap_counts/snap_counts_{y}.csv", os.path.join(RAW, "past", f"snap_counts_{y}.csv"))
        for r in rows(path):
            if r["game_type"] == "REG" and f(r["offense_snaps"]) + f(r["defense_snaps"]) + f(r["st_snaps"]) > 0:
                out[pfr.get(r["pfr_player_id"]), team(r["team"])] += 1
    elif y < WEEKLY:
        for r in rows(fetch(f"{REL}/stats_player/stats_player_week_{y}.csv", os.path.join(RAW, "past", f"stats_player_week_{y}.csv"))):
            if r["season_type"] == "REG":
                out[r["player_id"], team(r["team"])] += 1
    else:
        return None
    return out


def build(y, season, bio, pages):
    path = os.path.join(RAW, "roster_weekly.csv") if y == season else roster_file(y)
    rs = list(rows(path))
    pfr = {b["pfr_id"]: i for i, b in bio.items() if b["pfr_id"]}
    pfr.update({r["pfr_id"]: r["gsis_id"] for r in rs if r["pfr_id"] and r["gsis_id"]})
    played = games(y, season, pfr)
    gamedays = {(team(g[k]), int(g["week"])) for g in rows(os.path.join(RAW, "games.csv")) if g["season"] == str(y) and g["game_type"] == "REG" for k in ("away_team", "home_team")}
    mine, last = defaultdict(list), Counter()
    for r in rs:
        r["wk"] = int(f(r.get("week")))
        t = team(r["team"])
        last[t] = max(last[t], r["wk"])
        mine[r["gsis_id"] or r["full_name"], t].append(r)
    first = 2 if y == BY_WEEK else min(r["wk"] for r in rs)
    seen = defaultdict(dict)  # {player: {team: the last week there}}
    for (pid, t), rr in mine.items():
        seen[pid][t] = max(r["wk"] for r in rr)

    out = defaultdict(list)
    for (pid, t), rr in mine.items():
        weeks = {}  # week: the best status that week (a player can be listed twice, like cut and back on the practice squad)
        for r in rr:
            s = state(r, y)
            if s is not None:
                weeks[r["wk"]] = min(s, weeks.get(r["wk"], LEFT))
        on = [w for w, s in weeks.items() if s == ACTIVE]
        if played is None:
            g = len({r["wk"] for r in rr if (t, r["wk"]) in gamedays and r["status_description_abbr"].startswith("A")})  # not the bye week
        else:
            g = played[pid, t]
        if not weeks and not g:
            continue
        came, went = (min(weeks), max(weeks)) if weeks else (first, 1)
        end = weeks.get(went, LEFT) if went == last[t] else LEFT
        if end == LEFT and WEEKLY <= y < BY_WEEK and went == max(seen[pid].values()):  # gone from the 53, and not to another team: the season-long status says why
            said = {r["status"] for r in rr}
            end = next((STATUS[s] for s in ("RES", "PUP", "RSN", "SUS") if s in said), LEFT)
        r = max(rr, key=lambda r: (r["wk"], state(r, y) is not None))
        b = bio.get(pid, {})
        nums = Counter(n for x in rr if (n := number(x, y)) is not None)
        born = r["birth_date"] or b.get("birth_date") or ""
        exp = r.get("years_exp") or (y - int(b["rookie_season"]) if b.get("rookie_season") else None)
        pos = Counter(position(x) for x in rr).most_common(1)[0][0]
        name = pages.get(pid) or r["full_name"]
        out[t].append([pid if r["gsis_id"] else "", name, nums.most_common(1)[0][0] if nums else None, pos,
                       y - int(born[:4]) - (born[5:] > "09-01") if born[:4].isdigit() else None,
                       int(f(r["height"] or b.get("height"))) or None, int(f(r["weight"] or b.get("weight"))) or None,
                       max(0, int(float(exp))) if exp not in (None, "") else None,
                       (b.get("college_name") or r["college"] or "").split(";")[0].strip(), g or (None if y < WEEKLY else 0), end,
                       came if came > first else 0, went if end != ACTIVE and went < last[t] else 0,
                       int(pid in pages), int(y >= WEEKLY and not on and not g)])
    for v in out.values():
        v.sort(key=lambda p: (-(p[9] or 0), p[10], p[1]))
    reg = max((r["wk"] for r in rs if r.get("game_type") == "REG"), default=0)
    dump(os.path.join(OUT, f"{y}.json"), {"season": y, "week": reg, "done": int(y < season), "t": dict(sorted(out.items()))})
    return sum(map(len, out.values()))


def main():
    season = load(os.path.join(DATA, "meta.json"))["season"]
    asked = [int(a) for a in sys.argv[1:] if a.isdigit()]

    def done(y):
        p = os.path.join(OUT, f"{y}.json")
        return os.path.exists(p) and load(p)["done"]
    years = asked or [y for y in range(FIRST, season) if "--all" in sys.argv or not done(y)]
    if not asked and os.path.exists(os.path.join(RAW, "roster_weekly.csv")):  # the yearly history build has no file for this season
        years.append(season)
    players = fetch(f"{REL}/players/players.csv", os.path.join(RAW, "players.csv"))
    bio = {r["gsis_id"]: r for r in rows(players)}
    pages = {r[0]: r[1] for r in load(os.path.join(DATA, "history", "index.json"))["players"]}
    now = {p["id"]: p["name"] for p in load(os.path.join(DATA, "stats.json"))}
    for y in years:
        print(f"rosters {y}: {build(y, season, bio, {**pages, **now} if y == season else pages)} players")


if __name__ == "__main__":
    main()
