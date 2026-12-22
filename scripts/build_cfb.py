"""College football (FBS) data for the College section -> web/data/cfb/.

Source: CollegeFootballData.com (key in CFBD_API_KEY; without it this prints a notice and exits).
Five requests per run, whatever the week:
  /teams/fbs?year=Y                         FBS teams and conferences
  /games?year=Y&seasonType=both             every game, scores and line scores (records are worked out here)
  /stats/player/season?year=Y&seasonType=both  every player's season totals (kept for FBS teams)
  /roster?year=Y                                class year, height, weight per player (fields 6-8 of a player row)
  /rankings?year=Y&seasonType=both          AP and CFP polls (latest week used)
The GitHub Action runs it after Saturday games and on Sunday morning (about 9 runs, 45 calls a month).
Live scores come from scripts/cfb_live.py on the droplet, not from here.

Files: meta.json, teams.json, games.json, players.json (stats as arrays to keep it small).
Usage: CFBD_API_KEY=... python3 scripts/build_cfb.py [season]
"""
import datetime
import json
import os
import sys
import time
import urllib.error
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "web", "data", "cfb")
API = "https://api.collegefootballdata.com"
# category -> stat types kept (display order). Rates (YPC, PCT, ...) are worked out in the browser.
CATS = {
    "passing": ["COMPLETIONS", "ATT", "YDS", "TD", "INT"],
    "rushing": ["CAR", "YDS", "TD", "LONG"],
    "receiving": ["REC", "YDS", "TD", "LONG"],
    "defensive": ["TOT", "SOLO", "TFL", "SACKS", "QB HUR", "PD", "TD"],
    "interceptions": ["INT", "YDS", "TD"],
    "kicking": ["FGM", "FGA", "XPM", "XPA", "LONG", "PTS"],
    "punting": ["NO", "YDS", "LONG", "In 20"],
    "kickReturns": ["NO", "YDS", "TD"],
    "puntReturns": ["NO", "YDS", "TD"],
}


def g(r, *keys, default=None):
    for k in keys:
        if k in r and r[k] is not None:
            return r[k]
    return default


def call(path, key, calls):
    req = urllib.request.Request(API + path, headers={"Authorization": f"Bearer {key}", "Accept": "application/json", "User-Agent": "fumbull-build"})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=90) as r:
                calls.append(path)
                return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code == 401:
                sys.exit("CollegeFootballData said 401: the API key is missing, wrong, or expired.")
            if e.code == 429:
                sys.exit("CollegeFootballData said 429: this month's call allowance is used up.")
            if e.code >= 500 and attempt < 2:
                time.sleep(15 * (attempt + 1))
                continue
            raise


def num(v):
    try:
        f = float(v)
        return int(f) if f.is_integer() else round(f, 1)
    except (TypeError, ValueError):
        return None


ALT = {183: "#000e54"}  # Syracuse: navy, since both listed colours are nearly the same orange


def alt_color(t):
    """The school's second colour, for its team badge (web/cfb.js)."""
    c = ALT.get(t["id"]) or g(t, "alternateColor", "alternate_color", "alt_color", default="")
    return c if not c or c.startswith("#") else "#" + c


def main():
    key = os.environ.get("CFBD_API_KEY", "").strip()
    if not key:
        print("CFBD_API_KEY is not set: skipping the College section data.")
        return
    today = datetime.date.today()
    season = int(sys.argv[1]) if len(sys.argv) > 1 else (today.year if today.month >= 8 else today.year - 1)
    calls = []
    os.makedirs(OUT, exist_ok=True)

    teams_raw = call(f"/teams/fbs?year={season}", key, calls)
    teams = {}
    for t in teams_raw:
        teams[t["id"]] = {"id": t["id"], "school": t["school"], "mascot": g(t, "mascot", default=""), "abbr": g(t, "abbreviation", default=""),
                          "conf": g(t, "conference", default=""), "div": g(t, "division", default=""), "color": g(t, "color", default=""), "alt": alt_color(t),
                          "w": 0, "l": 0, "cw": 0, "cl": 0, "pf": 0, "pa": 0}
    by_name = {t["school"]: t["id"] for t in teams.values()}

    games_raw = call(f"/games?year={season}&seasonType=both", key, calls)
    games = []
    for r in games_raw:
        hid, aid = g(r, "homeId", "home_id"), g(r, "awayId", "away_id")
        if hid not in teams and aid not in teams:
            continue  # neither side is FBS
        hp, ap = g(r, "homePoints", "home_points"), g(r, "awayPoints", "away_points")
        done = bool(g(r, "completed", default=False)) and hp is not None and ap is not None
        e = {"id": r["id"], "wk": g(r, "week"), "st": g(r, "seasonType", "season_type", default="regular"), "date": g(r, "startDate", "start_date"),
             "tbd": bool(g(r, "startTimeTBD", "start_time_tbd", default=False)), "h": hid, "a": aid,
             "hn": g(r, "homeTeam", "home_team"), "an": g(r, "awayTeam", "away_team"), "hc": g(r, "homeConference", "home_conference"),
             "ac": g(r, "awayConference", "away_conference"), "neutral": bool(g(r, "neutralSite", "neutral_site", default=False)),
             "conf": bool(g(r, "conferenceGame", "conference_game", default=False)), "done": done, "venue": g(r, "venue"), "notes": g(r, "notes")}
        if done:
            e.update(hp=hp, ap=ap, hl=g(r, "homeLineScores", "home_line_scores"), al=g(r, "awayLineScores", "away_line_scores"))
            for me, op, mp, opp in ((hid, aid, hp, ap), (aid, hid, ap, hp)):
                t = teams.get(me)
                if not t:
                    continue
                t["pf"] += mp; t["pa"] += opp
                if mp > opp:
                    t["w"] += 1
                elif mp < opp:
                    t["l"] += 1
                if e["conf"] and op in teams:
                    if mp > opp:
                        t["cw"] += 1
                    elif mp < opp:
                        t["cl"] += 1
        games.append(e)
    games.sort(key=lambda e: (e["date"] or "", e["id"]))

    stats_raw = call(f"/stats/player/season?year={season}&seasonType=both", key, calls)
    players = {}
    for r in stats_raw:
        cat, st = r.get("category"), r.get("statType")
        tid = by_name.get(r.get("team"))
        if cat not in CATS or st not in CATS[cat] or tid is None:
            continue
        v = num(r.get("stat"))
        if v is None:
            continue
        p = players.setdefault(r["playerId"], [r["playerId"], r["player"], r.get("position") or "", tid, {}])
        p[4].setdefault(cat, [None] * len(CATS[cat]))[CATS[cat].index(st)] = v
    # class year (1 freshman ... 4 senior, 5 fifth year) for draft eligibility in the incoming rookies board
    try:
        by_id = {str(k): v for k, v in players.items()}
        roster = call(f"/roster?year={season}", key, calls) or []
        from build_cfb_numbers import FRESH, roster_rows  # noqa: E402 (it imports this file)
        os.makedirs(os.path.dirname(FRESH), exist_ok=True)
        with open(FRESH, "w") as fh:  # jersey numbers, for build_cfb_numbers.py
            json.dump({"season": season, "rows": roster_rows(roster, by_name)}, fh)
        for r in roster:
            p = by_id.get(str(g(r, "id", default="")))
            if p is not None and len(p) == 5:
                p += [g(r, "year"), g(r, "height"), g(r, "weight")]  # class year, inches, pounds (prospect pages)
    except Exception as ex:  # nice-to-have
        print("roster skipped:", ex)
    plist = [p for p in players.values() if any(any(x for x in s if x) for s in p[4].values())]
    plist.sort(key=lambda p: p[1])

    ranks = {}
    try:
        polls = call(f"/rankings?year={season}&seasonType=both", key, calls) or []
        latest = max(polls, key=lambda w: ((g(w, "seasonType", "season_type") == "postseason"), g(w, "week", default=0)), default=None)
        if latest:
            for poll in latest.get("polls", []):
                name = poll.get("poll", "")
                if name in ("AP Top 25", "Playoff Committee Rankings"):
                    key_ = "cfp" if name.startswith("Playoff") else "ap"
                    ranks[key_] = {"week": g(latest, "week"), "type": g(latest, "seasonType", "season_type"),
                                   "teams": [[g(x, "rank"), g(x, "teamId", "team_id") or by_name.get(g(x, "school")), g(x, "points"), g(x, "firstPlaceVotes", "first_place_votes")] for x in poll.get("ranks", [])]}
    except Exception as ex:  # rankings are a nice-to-have
        print("rankings skipped:", ex)

    done_weeks = [e["wk"] for e in games if e["done"] and e["st"] == "regular"]
    meta = {"season": season, "built": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
            "week": max(done_weeks) if done_weeks else 0, "post": any(e["done"] and e["st"] == "postseason" for e in games),
            "calls": len(calls), "cats": CATS, "ranks": ranks, "source": "CollegeFootballData.com"}

    def dump(name, obj):
        with open(os.path.join(OUT, name), "w") as fh:
            json.dump(obj, fh, separators=(",", ":"))
    dump("teams.json", sorted(teams.values(), key=lambda t: t["school"]))
    dump("games.json", games)
    dump("players.json", {"cats": CATS, "players": plist})
    dump("meta.json", meta)
    sizes = {n: os.path.getsize(os.path.join(OUT, n)) // 1024 for n in ("teams.json", "games.json", "players.json")}
    print(f"cfb {season}: {len(teams)} FBS teams, {len(games)} games, {len(plist)} players, {len(calls)} calls; KB {sizes}")


if __name__ == "__main__":
    main()
