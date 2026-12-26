"""Past college football seasons for Fumbull College History -> web/data/cfb/history/.

Source: CollegeFootballData.com (key in CFBD_API_KEY; without it this prints a notice and exits).
Four requests per season, run once per season (past seasons don't change):
  /teams/fbs?year=Y                          FBS teams that year (conference, colours)
  /games?year=Y&seasonType=both              every game, for records, conference title games, and bowls
  /rankings?year=Y&seasonType=both           the final AP Top 25
  /stats/player/season?year=Y&seasonType=both  only the top 10 in a few categories are kept
Seasons already built are skipped, so the first run backfills (1978 to last season, about 190 calls) and
later runs add one season a year. Seasons before 2004 have no stat leaders (no player stats that far back),
so they cost three calls each. Pass --force to rebuild, or years to build only those.

Files: history/<year>.json and history/index.json (season, champion, AP No. 1).
Usage: CFBD_API_KEY=... python3 scripts/build_cfb_history.py [--force] [year ...]
"""
import datetime
import json
import os
import re
import sys
from zoneinfo import ZoneInfo

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_cfb import OUT, call, g, num  # noqa: E402

HIST = os.path.join(OUT, "history")
FIRST = 1978  # Division I-A (today's FBS) began in 1978
STATS_FROM = 2004  # CollegeFootballData's player season stats start here
# leaders kept per season: category, stat, label
LEAD = [("passing", "YDS", "Passing yards"), ("passing", "TD", "Passing TDs"), ("rushing", "YDS", "Rushing yards"), ("rushing", "TD", "Rushing TDs"),
        ("receiving", "YDS", "Receiving yards"), ("receiving", "REC", "Receptions"), ("defensive", "TOT", "Tackles"), ("defensive", "SACKS", "Sacks"),
        ("interceptions", "INT", "Interceptions")]
TITLE = re.compile(r"national championship", re.I)
NY = ZoneInfo("America/New_York")
# CollegeFootballData's last 2002 poll is the one before the bowls; this is the final one (Wikipedia's AP poll tables)
FINAL_AP = {2002: ["Ohio State", "Miami", "Georgia", "USC", "Oklahoma", "Texas", "Kansas State", "Iowa", "Michigan", "Washington State", "Alabama",
                   "NC State", "Maryland", "Auburn", "Boise State", "Penn State", "Notre Dame", "Virginia Tech", "Pittsburgh", "Colorado",
                   "Florida State", "Virginia", "TCU", "Marshall", "West Virginia"]}


def et_day(start):
    """The calendar date a game was played on, in US Eastern time. Kickoffs come in UTC, where a Saturday night game
    is already Sunday. Seasons before 2001 have no kickoff times (midnight UTC stands in), so their date is as given."""
    if not start or start[:10] < "2001-08-01":
        return (start or "")[:10]
    return datetime.datetime.fromisoformat(start.replace("Z", "+00:00")).astimezone(NY).date().isoformat()


def all_games(games_raw, teams):
    """Every finished game with an FBS team, for the week-by-week scores and game pages: [week, postseason 0/1,
    home id, away id, home pts, away pts, home name or None, away name or None, date (US Eastern), game id, venue,
    home points by quarter, away points by quarter, notes, attendance, neutral 0/1]. Names only for non-FBS
    teams, to keep files small."""
    out = []
    for r in games_raw:
        hid, aid = g(r, "homeId", "home_id"), g(r, "awayId", "away_id")
        hp, ap = g(r, "homePoints", "home_points"), g(r, "awayPoints", "away_points")
        if (hid not in teams and aid not in teams) or hp is None or ap is None:
            continue
        post = g(r, "seasonType", "season_type") == "postseason"
        out.append([g(r, "week", default=0), 1 if post else 0, hid, aid, hp, ap, None if hid in teams else g(r, "homeTeam", "home_team"),
                    None if aid in teams else g(r, "awayTeam", "away_team"), et_day(g(r, "startDate", "start_date")),
                    g(r, "id"), g(r, "venue") or "", g(r, "homeLineScores", "home_line_scores") or [], g(r, "awayLineScores", "away_line_scores") or [],
                    g(r, "notes") or "", g(r, "attendance") or 0, 1 if g(r, "neutralSite", "neutral_site") else 0])
    out.sort(key=lambda x: (x[1], x[0], x[8]))
    return out


TOPN = 60  # leaders kept per category, so the season page's position filter still has names to show


def leaders_of(year, key, calls, by_name):
    """Top TOPN in each LEAD category: [name, team id or None, team, position, value]."""
    leaders = {}
    try:
        vals = {}
        for r in call(f"/stats/player/season?year={year}&seasonType=both", key, calls) or []:
            k = (r.get("category"), r.get("statType"))
            v = num(r.get("stat"))
            if v is not None and any(k == (c, s) for c, s, _ in LEAD):
                vals.setdefault(k, []).append([r.get("player"), by_name.get(r.get("team")), r.get("team"), r.get("position") or "", v])
        for c, s, label in LEAD:
            top = sorted(vals.get((c, s), []), key=lambda x: -x[4])[:TOPN]
            if top:
                leaders[f"{c}.{s}"] = {"label": label, "top": top}
    except Exception as ex:  # nice-to-have
        print(year, "leaders skipped:", ex)
    return leaders


def season_of(year, key, calls):
    teams = {}
    for t in call(f"/teams/fbs?year={year}", key, calls) or []:
        teams[t["id"]] = [t["id"], t["school"], g(t, "abbreviation", default=""), g(t, "conference", default=""), g(t, "color", default=""), 0, 0, 0, 0, 0, 0]
    by_name = {t[1]: t[0] for t in teams.values()}
    keep, champ = [], None
    games_raw = call(f"/games?year={year}&seasonType=both", key, calls) or []
    allg = all_games(games_raw, teams)
    for r in games_raw:
        hid, aid = g(r, "homeId", "home_id"), g(r, "awayId", "away_id")
        hp, ap = g(r, "homePoints", "home_points"), g(r, "awayPoints", "away_points")
        if (hid not in teams and aid not in teams) or hp is None or ap is None:
            continue
        conf = bool(g(r, "conferenceGame", "conference_game", default=False))
        for me, op, mp, opp in ((hid, aid, hp, ap), (aid, hid, ap, hp)):
            t = teams.get(me)
            if not t:
                continue
            t[9] += mp; t[10] += opp
            if mp != opp:
                t[5 if mp > opp else 6] += 1
                if conf and op in teams:
                    t[7 if mp > opp else 8] += 1
        notes = g(r, "notes") or ""
        post = g(r, "seasonType", "season_type") == "postseason"
        if post or "championship" in notes.lower():
            keep.append([r["id"], g(r, "startDate", "start_date"), hid, aid, g(r, "homeTeam", "home_team"), g(r, "awayTeam", "away_team"), hp, ap, notes, 1 if post else 0])
            if post and TITLE.search(notes):
                champ = hid if hp > ap else aid
    keep.sort(key=lambda x: x[1] or "")
    ap_final = []
    try:
        polls = call(f"/rankings?year={year}&seasonType=both", key, calls) or []
        latest = max(polls, key=lambda w: ((g(w, "seasonType", "season_type") == "postseason"), g(w, "week", default=0)), default=None)
        for poll in (latest or {}).get("polls", []):
            if poll.get("poll") == "AP Top 25":
                ap_final = [[g(x, "rank"), g(x, "teamId", "team_id") or by_name.get(g(x, "school")), g(x, "school")] for x in poll.get("ranks", [])]
        ap_final.sort(key=lambda x: x[0] or 99)
    except Exception as ex:  # nice-to-have
        print(year, "rankings skipped:", ex)
    if year in FINAL_AP:
        ap_final = [[i, by_name.get(n), n] for i, n in enumerate(FINAL_AP[year], 1)]
    leaders = leaders_of(year, key, calls, by_name) if year >= STATS_FROM else {}
    if champ is None and ap_final:
        champ = ap_final[0][1]
    return {"season": year, "teams": sorted(teams.values(), key=lambda t: t[1]), "games": keep, "all": allg, "ap": ap_final, "leaders": leaders, "champ": champ, "lv": 2, "av": 3,
            "built": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d")}


def main():
    key = os.environ.get("CFBD_API_KEY", "").strip()
    if not key:
        print("CFBD_API_KEY is not set: skipping college history.")
        return
    args = [a for a in sys.argv[1:] if a != "--force"]
    force = "--force" in sys.argv
    today = datetime.date.today()
    current = today.year if today.month >= 8 else today.year - 1
    # last season is complete once January's title game is played; the current season stays on the live pages
    years = [int(a) for a in args] or list(range(FIRST, current))
    os.makedirs(HIST, exist_ok=True)
    calls = []
    for y in years:
        path = os.path.join(HIST, f"{y}.json")
        if os.path.exists(path) and not force:
            d = json.load(open(path))
            T = {t[0]: t for t in d["teams"]}
            changed = False
            if "all" not in d or d.get("av", 1) < 2:  # built before game pages: (re)fetch every game with its id (one call)
                d["all"] = all_games(call(f"/games?year={y}&seasonType=both", key, calls) or [], T)
                d["av"] = 3
                changed = True
                print(f"cfb history {y}: {len(d['all'])} games with ids")
            if y >= STATS_FROM and d.get("lv", 1) < 2:  # leaders were top 10 only: keep TOPN (one call)
                d["leaders"] = leaders_of(y, key, calls, {t[1]: t[0] for t in d["teams"]})
                d["lv"] = 2
                changed = True
                print(f"cfb history {y}: leaders now top {TOPN}")
            if changed:
                with open(path, "w") as fh:
                    json.dump(d, fh, separators=(",", ":"))
            continue
        d = season_of(y, key, calls)
        if not d["teams"]:
            print(f"cfb history {y}: no FBS team list for this season, skipped")
            continue
        with open(path, "w") as fh:
            json.dump(d, fh, separators=(",", ":"))
        print(f"cfb history {y}: {len(d['teams'])} teams, {len(d['games'])} title and bowl games, champion {d['champ']}")
    index = []
    for f in sorted(os.listdir(HIST)):
        if not re.fullmatch(r"\d{4}\.json", f):
            continue
        d = json.load(open(os.path.join(HIST, f)))
        T = {t[0]: t for t in d["teams"]}
        ch = T.get(d["champ"])
        no1 = d["ap"][0] if d["ap"] else None
        tg = next((x for x in d["games"] if x[9] and TITLE.search(x[8] or "") and d["champ"] in (x[2], x[3])), None)
        ru = sc = None
        if tg:
            ru = tg[5] if tg[2] == d["champ"] else tg[4]
            sc = [max(tg[6], tg[7]), min(tg[6], tg[7])]
        index.append({"y": d["season"], "champ": d["champ"], "cs": ch[1] if ch else None, "crec": f"{ch[5]}-{ch[6]}" if ch else None,
                      "ap1": no1[1] if no1 else None, "ap1s": no1[2] if no1 else None, "n": len(d["teams"]), "ru": ru, "sc": sc})
    index.sort(key=lambda x: -x["y"])
    with open(os.path.join(HIST, "index.json"), "w") as fh:
        json.dump(index, fh, separators=(",", ":"))
    print(f"cfb history: {len(index)} seasons, {len(calls)} calls this run")


if __name__ == "__main__":
    main()
