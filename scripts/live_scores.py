#!/usr/bin/env python3
"""Live NFL scores (and, on the ALL-STAR plan, live player stats) for fumbull.com, from BALLDONTLIE.

The server runs this every 15 seconds (deploy/setup-live.sh installs a systemd timer).
It only calls the API on game days: when a game in web/data/teams.json is dated
today or yesterday (US Eastern), so late games past midnight are covered. Playoff games come from
build_bracket.py's field instead (teams.json only has the regular season), with ESPN's score for any
playoff game BALLDONTLIE doesn't list.

Free plan (5 requests a minute): scores every 30 seconds, 2 requests a minute.
ALL-STAR plan (60 a minute): scores plus player box scores every 15 seconds, about
4 + 4 x (pages of stats) requests a minute, under 30 on a full Sunday.
The plan is detected by itself: if the stats endpoint answers 401, it's treated as
free and checked again every 10 minutes.

Writes web/data/live.json (not tracked in git):
  {"updated": "...Z", "week": 15, "plan": "free"|"allstar", "games": {"2026_15_SF_LAC": {"st": "in_progress",
   "status": "...", "as": 7, "hs": 10, "aq": [...], "hq": [...], "box": [player rows, ALL-STAR only],
   "drive": {pos, ytg, dd, spot, wp, plays: [latest first]} (GOAT plan only, live games),
   "q": quarter (5 = overtime), "left": seconds left in it, "el": seconds of game played,
   "tr": [[el, away score, home score], ...] (the score through the game, for the live win probability chart),
   "sit": {pos, rz, dd, spot, ytg, to, plays} (live games, from ESPN's public scoreboard), "tv": "CBS" (ESPN),
   "brk": {k: "half" | "end1".."end4", since: "...Z"} (during halftime or a break between quarters),
   "ts": {team: {pen, peny, d3, d4, rzs, rza, top, yds, tov, fd, sk}} (live team stats, ALL-STAR),
   "off": [[position, name], ...] (officiating crew, from ESPN's game summary, fetched once per game),
   "src": "espn" when the score itself is ESPN's (a playoff game BALLDONTLIE doesn't list),
   "wx": {t (F), c (conditions), g (wind gusts, mph)} (outdoor games before and during the game, ESPN/AccuWeather)}}}

Also writes web/data/drives/<game id>.json (not tracked in git) for the live game page's drive chart, from ESPN's
public game summary every 45 seconds per live game and once at the final (scripts/espn_common.py drives()). The
game page uses nflverse's drive chart instead once the full play-by-play data is published. The same summary marks the
squares for football bingo, in web/data/bingo/<game id>.json (scripts/bingo.py), and scores playoff fantasy, in
web/data/pofantasy-live.json (scripts/playoff_fantasy.py).

Best ball leagues get their live points from BALLDONTLIE's box scores, in web/data/bestball-live.json (scripts/bestball_points.py).

Ball position: BALLDONTLIE's play by play ("drive", GOAT plan) is used when it's there. Otherwise one request to
ESPN's public scoreboard each run fills "sit" (who has the ball, down and distance, red zone, timeouts, latest play)
and "tv". That feed is unofficial and undocumented, so any error or change in it just leaves those out; scores and
stats never use it.

The API key comes from the BDL_API_KEY environment variable and never reaches the browser.
Standard library only.
"""
import datetime as dt
import json
import os
import re
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from zoneinfo import ZoneInfo

import bestball_points
import bingo
import live_record
import playoff_fantasy
import superbowl
from espn_common import ABBR, drives, hold, weather

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "web", "data")
OUT = os.path.join(DATA, "live.json")
STATE = os.path.join(DATA, ".live-state.json")
DRIVES = os.path.join(DATA, "drives")  # web/data/drives/<game id>.json (not tracked in git)
DRIVE_GAP = 45       # seconds between drive chart refreshes of one live game (ESPN's game summary)
API = "https://api.balldontlie.io/nfl/v1"
FREE_GAP = 28        # seconds between calls on the free plan (timer fires every 15)
PLAN_RECHECK = 600   # seconds before asking the stats endpoint again after a 401
PLAYS_RECHECK = 1800 # seconds before asking the plays endpoint (GOAT plan) again after a 401
# site.api.espn.com answers 403 to the droplet (12-20); site.web.api.espn.com serves the same JSON and works.
ESPN = ["https://site.web.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard",
        "https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard"]
# Stat fields kept from /stats, renamed short for the browser.
FIELDS = {
    "passing_completions": "cmp", "passing_attempts": "att", "passing_yards": "pyd", "passing_touchdowns": "ptd",
    "passing_interceptions": "int", "sacks": "sk", "rushing_attempts": "car", "rushing_yards": "ryd",
    "rushing_touchdowns": "rtd", "long_rushing": "rlng", "receptions": "rec", "receiving_targets": "tgt",
    "receiving_yards": "reyd", "receiving_touchdowns": "retd", "long_reception": "relng", "fumbles": "fum",
    "fumbles_lost": "fl", "total_tackles": "tkl", "solo_tackles": "solo", "defensive_sacks": "dsk",
    "tackles_for_loss": "tfl", "passes_defended": "pd", "qb_hits": "qbh", "defensive_interceptions": "dint",
    "interception_touchdowns": "dtd", "fumbles_touchdowns": "ftd", "kick_returns": "kr", "kick_return_yards": "kryd",
    "kick_return_touchdowns": "krtd", "punt_returns": "pr", "punt_return_yards": "pryd", "punt_return_touchdowns": "prtd",
    "field_goals_made": "fgm", "field_goal_attempts": "fga", "long_field_goal_made": "fglng", "extra_points_made": "xpm",
    "punts": "punts", "punt_yards": "puyd",
}

def game_clock(g, status, ot=600):
    """Quarter and seconds left in it, from the game's own fields when it has them, else from the status text
    ("2nd 8:42", "Q3 - 05:21", "Halftime", "End of 1st", "OT 3:00"). None when the game hasn't started or is final. Overtime is 10 minutes a period, or 15 in the playoffs (ot)."""
    st = (status or "").lower()
    if (g.get("status_state") or "") != "in_progress":
        return None
    q = g.get("period") or g.get("quarter")
    clk = g.get("clock") or g.get("time") or g.get("display_clock") or ""
    if "half" in st and "1st half" not in st and "2nd half" not in st:
        return 2, 0
    if not q:
        m = re.search(r"\b(\d)(?:st|nd|rd|th)\b|\bq(\d)\b", st)
        q = 5 if re.search(r"\bot\b|overtime", st) else int(m.group(1) or m.group(2)) if m else None
    if not q:
        return None
    q = int(q)
    if re.search(r"\bend\b", st):
        return q, 0
    m = re.search(r"(\d{1,2}):(\d{2})", str(clk) or "") or re.search(r"(\d{1,2}):(\d{2})", st)
    full = ot if q > 4 else 900
    left = min(full, int(m.group(1)) * 60 + int(m.group(2))) if m else full
    return q, left


def elapsed(q, left, ot=600):
    return (q - 1) * 900 + 900 - left if q <= 4 else 3600 + (q - 5) * ot + ot - left


def log(msg):
    print(msg, file=sys.stderr)


def write(payload):
    fd, tmp = tempfile.mkstemp(dir=DATA, prefix=".live.", suffix=".json")
    with os.fdopen(fd, "w") as f:
        json.dump(payload, f, separators=(",", ":"))
    os.chmod(tmp, 0o644)
    os.replace(tmp, OUT)  # atomic, so the site never serves half a file


def norm(name):
    name = re.sub(r"[^a-z ]", "", name.lower().replace("-", " "))
    return " ".join(w for w in name.split() if w not in ("jr", "sr", "ii", "iii", "iv", "v"))


def roster_index():
    """Map BALLDONTLIE players to nflverse ids: by team and jersey number, then by team and name."""
    by_jersey, by_name = {}, {}
    rows = json.load(open(os.path.join(DATA, "stats.json"))) + json.load(open(os.path.join(DATA, "players.json")))
    for r in rows:
        if not r.get("id"):
            continue
        if r.get("jersey") not in (None, ""):
            by_jersey.setdefault((r["team"], str(r["jersey"])), []).append(r)
        by_name[(r["team"], norm(r.get("name", "")))] = r["id"]
        by_name.setdefault(("*", norm(r.get("name", ""))), r["id"])
    try:  # everyone on a roster, so rookies are found before their first stats
        with open(os.path.join(DATA, "bestball.json")) as f:
            pool = json.load(f)
            for pid, name, _, team, *_ in pool["players"] + [r for r in pool.get("more", []) if r[2] == "K"]:
                by_name.setdefault((team, norm(name)), pid)
                by_name.setdefault(("*", norm(name)), pid)
    except (OSError, ValueError, KeyError):
        pass
    return by_jersey, by_name


def get(path, params, key):
    req = urllib.request.Request(f"{API}/{path}?{urllib.parse.urlencode(params)}",
                                 headers={"Authorization": key, "User-Agent": "fumbull-live/1"})
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.load(r)


def fetch_box(key, bdl_ids, gid_of, team_fix, rec=None):
    """Player box scores for the given BALLDONTLIE game ids, grouped by nflverse game id. rec, if given, is filled with
    every stat as sent, zeros included, for live_record.py."""
    by_jersey, by_name = roster_index()
    box, cursor, pages = {}, None, 0
    while True:
        params = [("game_ids[]", i) for i in bdl_ids] + [("per_page", 100)] + ([("cursor", cursor)] if cursor else [])
        body = get("stats", params, key)
        pages += 1
        for r in body.get("data", []):
            gid = gid_of.get(r["game"]["id"])
            if not gid:
                continue
            pl, team = r["player"], team_fix(r["team"]["abbreviation"])
            name = f"{pl.get('first_name', '')} {pl.get('last_name', '')}".strip()
            jm = [x for x in by_jersey.get((team, str(pl.get("jersey_number") or "")), []) if norm(x["name"]).split()[-1:] == norm(name).split()[-1:]]
            pid = jm[0]["id"] if jm else by_name.get((team, norm(name))) or by_name.get(("*", norm(name)))
            st = {v: r[k] for k, v in FIELDS.items() if r.get(k) not in (None, 0)}
            pos = pl.get("position_abbreviation") or ""
            if rec is not None:
                raw = {v: r[k] for k, v in {**FIELDS, "fumbles_recovered": "fr"}.items() if r.get(k) is not None}
                rec.setdefault(gid, {})[str(pl["id"])] = {"id": pid or "", "n": name, "tm": team, "pos": pos, "s": raw}
            if st:
                box.setdefault(gid, []).append({"id": pid or "", "n": name, "t": team, "pos": "S" if pos in ("SAF", "FS", "SS") else pos, "s": st})
        cursor = (body.get("meta") or {}).get("next_cursor")
        if not cursor or pages >= 15:
            return box


TS = {"penalties": "pen", "penalty_yards": "peny", "third_down_efficiency": "d3", "fourth_down_efficiency": "d4",
      "red_zone_scores": "rzs", "red_zone_attempts": "rza", "possession_time": "top", "total_yards": "yds",
      "turnovers": "tov", "first_downs": "fd", "sacks": "sk"}


def fetch_team_stats(key, bdl_ids, gid_of, team_fix):
    """Live team stats (ALL-STAR plan) for the given BALLDONTLIE game ids: {gid: {team: {short field: value}}}."""
    body = get("team_stats", [("game_ids[]", i) for i in bdl_ids] + [("per_page", 100)], key)
    out = {}
    for r in body.get("data", []):
        gid = gid_of.get((r.get("game") or {}).get("id"))
        team = team_fix(((r.get("team") or {}).get("abbreviation")) or "")
        if gid and team:
            out.setdefault(gid, {})[team] = {v: r[k] for k, v in TS.items() if r.get(k) is not None}
    return out


def fetch_summary(eid):
    """ESPN's public game summary for one game (drives, officials, weather), or None on any error."""
    for base in ESPN:
        try:
            url = base.replace("/scoreboard", "/summary") + "?event=" + urllib.parse.quote(str(eid))
            req = urllib.request.Request(url, headers={"User-Agent": "fumbull-live/1"})
            with urllib.request.urlopen(req, timeout=8) as r:
                return json.load(r)
        except Exception as e:
            log(f"ESPN summary request failed ({urllib.parse.urlparse(base).netloc}): {e}")
    return None


def officials_of(summary):
    """The officiating crew from a game summary: [[position, name], ...], referee first."""
    offs = ((summary or {}).get("gameInfo") or {}).get("officials") or []
    return [[((o.get("position") or {}).get("name") or "")[:20], (o.get("displayName") or o.get("fullName") or "")[:40]]
            for o in sorted(offs, key=lambda o: o.get("order") or 9) if o.get("displayName") or o.get("fullName")]


def save_drives(gid, summary, st):
    """web/data/drives/<game id>.json for the live game page's drive chart: {"v", "upd", "st", "dr", "cur"}."""
    rows, cur = drives(summary)
    if not rows:
        return False
    os.makedirs(DRIVES, exist_ok=True)
    path = os.path.join(DRIVES, f"{gid}.json")
    with tempfile.NamedTemporaryFile("w", dir=DRIVES, delete=False, suffix=".tmp") as f:
        json.dump({"v": 1, "upd": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"), "st": st, "dr": rows, "cur": cur}, f, separators=(",", ":"))
    os.chmod(f.name, 0o644)
    os.replace(f.name, path)
    return True


def prune_drives(keep):
    """Drop drive files from earlier weeks (nflverse's full drive chart has taken over by then)."""
    try:
        for n in os.listdir(DRIVES):
            if n.endswith(".json") and n[:-5] not in keep:
                os.remove(os.path.join(DRIVES, n))
    except OSError:
        pass


def fetch_plays(key, bdl_id, team_fix):
    """Ball position, down and distance and the latest plays for one live game (GOAT plan only).
    Plays come oldest first, so page to the end (a full game is about 2 pages of 100)."""
    rows, cursor, pages = [], None, 0
    while True:
        body = get("plays", [("game_id", bdl_id), ("per_page", 100)] + ([("cursor", cursor)] if cursor else []), key)
        rows += body.get("data", [])
        pages += 1
        cursor = (body.get("meta") or {}).get("next_cursor")
        if not cursor or pages >= 5:
            break
    if not rows:
        return None
    def team(p):
        t = p.get("team") or {}
        return team_fix(t.get("abbreviation") or "") if isinstance(t, dict) else ""
    last = rows[-1]
    recent = [{"t": (p.get("text") or p.get("short_text") or "").strip()[:220], "q": p.get("period"), "c": p.get("clock_display") or "",
               "tm": team(p), "sc": bool(p.get("scoring_play")), "yd": p.get("stat_yardage")} for p in rows[-6:]][::-1]
    return {"pos": team(last), "ytg": last.get("end_yards_to_endzone"), "dd": last.get("end_down_distance_text") or "",
            "spot": last.get("end_possession_text") or "", "wp": last.get("home_win_probability"), "plays": recent}


def espn_ytg(pos, spot, team_fix=lambda a: a):
    """Yards to the opponent's end zone from ESPN's "BUF 42" spot text and the team with the ball.
    The spot uses ESPN's own abbreviations ("WSH 30", "LAR 25"), so they go through the same fix as pos."""
    m = re.match(r"^\s*([A-Z]{2,3})?\s*(\d{1,2})\s*$", spot or "")
    if not m:
        return None
    n = int(m.group(2))
    if n == 50 or not m.group(1):
        return n if n == 50 else None
    return 100 - n if team_fix(m.group(1)) == pos else n


def fetch_espn(team_fix):
    """Extras from ESPN's public scoreboard that BALLDONTLIE's ALL-STAR plan lacks, by frozenset({away, home}):
    "tv" (national TV channel) for every game, and for live games "sit": {pos, rz, dd, spot, ytg, to: [away, home]
    timeouts left, plays: [latest play]}, and "score": {st, status, period, clock, side: {team: [score, [by quarter]]}}. Unofficial feed: returns {} on any error, and leaves out a field it can't read."""
    body = None
    for url in ESPN:  # first address that answers
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "fumbull-live/1"})
            with urllib.request.urlopen(req, timeout=8) as r:
                body = json.load(r)
            break
        except Exception as e:
            log(f"ESPN scoreboard request failed ({urllib.parse.urlparse(url).netloc}): {e}")
    if body is None:
        return {}
    out = {}
    for ev in body.get("events") or []:
        try:
            comp = (ev.get("competitions") or [{}])[0]
            side, ids = {}, {}
            for c in comp.get("competitors") or []:
                t = c.get("team") or {}
                ab = team_fix(t.get("abbreviation") or "")
                side[c.get("homeAway")] = ab
                ids[str(t.get("id") or c.get("id") or "")] = ab
            if "home" not in side or "away" not in side:
                continue
            info = {"eid": ev.get("id")}
            state = comp.get("status") or ev.get("status") or {}
            stype = state.get("type") or {}
            info["score"] = {"st": {"in": "in_progress", "post": "final"}.get(stype.get("state"), "scheduled"),
                             "status": stype.get("shortDetail") or "", "period": state.get("period"), "clock": state.get("displayClock"),
                             "side": {team_fix((c.get("team") or {}).get("abbreviation") or ""): [
                                 int(c["score"]) if str(c.get("score") or "").isdigit() else None,
                                 [int(q["value"]) for q in c.get("linescores") or [] if q.get("value") is not None]] for c in comp.get("competitors") or []}}
            if stype.get("name") == "STATUS_HALFTIME":
                info["brk"] = "half"
            elif stype.get("name") == "STATUS_END_PERIOD":
                info["brk"] = f"end{(comp.get('status') or ev.get('status') or {}).get('period') or ''}"
            tv = [n for b in comp.get("broadcasts") or [] if b.get("market") == "national" for n in b.get("names") or []]
            if tv:
                info["tv"] = ", ".join(dict.fromkeys(tv))[:40]
            wx = weather(ev.get("weather"), (comp.get("venue") or {}).get("indoor"))
            if wx and ((comp.get("status") or ev.get("status") or {}).get("type") or {}).get("state") != "post":
                info["wx"] = wx
            sit = comp.get("situation") or {}
            pos = ids.get(str(sit.get("possession") or ""))
            live = ((comp.get("status") or ev.get("status") or {}).get("type") or {}).get("state") == "in"
            if live and pos and "isRedZone" in sit:
                spot = sit.get("possessionText") or ""
                x = {"pos": pos, "rz": bool(sit.get("isRedZone")), "dd": sit.get("downDistanceText") or sit.get("shortDownDistanceText") or "",
                     "spot": spot, "ytg": espn_ytg(pos, spot, team_fix)}
                if isinstance(sit.get("awayTimeouts"), int) and isinstance(sit.get("homeTimeouts"), int):
                    x["to"] = [sit["awayTimeouts"], sit["homeTimeouts"]]
                lp = sit.get("lastPlay") or {}
                if (lp.get("text") or "").strip():
                    x["plays"] = [{"t": lp["text"].strip()[:220], "sc": bool(lp.get("scoreValue"))}]
                info["sit"] = x
            out[frozenset((side["away"], side["home"]))] = info
        except Exception as e:  # one odd event shouldn't drop the rest
            log(f"ESPN scoreboard event skipped: {e}")
    return out


def week_games(teams, season, wk):
    """{home team: gid, away team: gid} for one week, from nflverse ids like 2026_15_SF_LAC."""
    by_team = {}
    for t in teams:
        for g in t["games"]:
            if g["wk"] == wk:
                by_team[t["id"]] = g["gid"]
    return by_team


def load_state():
    try:
        return json.load(open(STATE))
    except Exception:
        return {}


def main():
    force = "--force" in sys.argv
    key = os.environ.get("BDL_API_KEY", "").strip()
    meta = json.load(open(os.path.join(DATA, "meta.json")))
    teams = json.load(open(os.path.join(DATA, "teams.json")))
    now = dt.datetime.now(ZoneInfo("America/New_York"))
    post = []
    if now.month <= 2:  # the playoff field, for the bracket challenge and for live playoff games (teams.json has none)
        try:
            from build_bracket import playoff_games, tick
            tick(meta["season"])
            post = playoff_games(meta["season"])
        except Exception as e:  # never in the way of live scores
            log(f"bracket: {e}")
    days = {now.date().isoformat(), (now.date() - dt.timedelta(days=1)).isoformat()}
    today = [g for t in teams for g in t["games"] if g["date"] in days and g.get("res") is None]
    post_today = [] if today else [g for g in post if g.get("day") in days and not g.get("done")]
    if not today and not post_today and not force:
        return 0  # no game day: no API call
    if not key:
        log("BDL_API_KEY is not set; skipping.")
        return 1
    state, t0 = load_state(), time.time()
    plan = state.get("plan", "allstar")
    if plan == "free" and t0 - state.get("plan_checked", 0) > PLAN_RECHECK:
        plan = "allstar"  # ask the stats endpoint again, in case the plan was upgraded
    if plan == "free" and t0 - state.get("last_call", 0) < FREE_GAP and not force:
        return 0  # free plan: every other run

    season, wk = meta["season"], meta["nextWeek"]
    team_fix = lambda a: ABBR.get(a, a)
    ask, ot = [("seasons[]", season), ("weeks[]", wk), ("per_page", 100)], 600
    if post_today:  # the whole postseason is 13 games: ask for all of it and keep this round's
        wk = max(g["wk"] for g in post_today)
        ask, ot = [("seasons[]", season), ("season_types[]", 3), ("per_page", 100)], 900
        pairs = {frozenset((g["a"], g["h"])): g["gid"] for g in post if g["wk"] == wk}
    try:
        body = get("games", ask, key)
    except Exception as e:  # keep the last good file on any error
        log(f"BALLDONTLIE games request failed: {e}")
        if not post_today or not isinstance(e, urllib.error.HTTPError) or e.code not in (400, 401, 403, 404, 422):
            return 1
        body = {}  # it won't answer for the playoffs: use ESPN's scores
    state["last_call"] = t0
    gids = week_games(teams, season, wk)
    out, gid_of = {}, {}

    def add(gid, st, status, as_, hs, aq, hq, clock):
        """One game's score, with its trail through the game for the win probability chart."""
        out[gid] = {"st": st, "status": status, "hs": hs, "as": as_, "hq": hq, "aq": aq}
        trail = state.setdefault("trail", {}).setdefault(gid, [])
        if clock and hs is not None and as_ is not None:
            q, left = clock
            el = elapsed(q, left, ot)
            out[gid].update(q=q, left=left, el=el)
            last = trail[-1] if trail else None
            # a point when the score changes, or every game minute
            if not last or (last[1], last[2]) != (as_, hs) or el - last[0] >= 60:
                if last and el < last[0]:
                    el = last[0]  # the clock never runs backwards on the chart
                trail.append([el, as_, hs])
                del trail[:-400]
        elif st == "final" and trail and hs is not None and (trail[-1][1], trail[-1][2]) != (as_, hs):
            trail.append([max(3600, trail[-1][0]), as_, hs])
        if trail:
            out[gid]["tr"] = trail

    for g in body.get("data", []):
        h, a = team_fix(g["home_team"]["abbreviation"]), team_fix(g["visitor_team"]["abbreviation"])
        if post_today:
            gid = pairs.get(frozenset((h, a))) if g.get("postseason") else None
            if not gid:
                continue  # another round
        else:
            gid = gids.get(h) or gids.get(a)
        if not gid:
            log(f"No nflverse game for {a} at {h} in week {wk}")
            continue
        flip = not gid.endswith("_" + h)  # nflverse lists the home team last
        qs = lambda side: [g.get(f"{side}_team_q{i}") for i in (1, 2, 3, 4)] + ([g[f"{side}_team_ot"]] if g.get(f"{side}_team_ot") else [])
        hs, as_, hq, aq = g.get("home_team_score"), g.get("visitor_team_score"), qs("home"), qs("visitor")
        if flip:
            hs, as_, hq, aq = as_, hs, aq, hq
        st = g.get("status_state") or "unknown"
        status = g.get("status") or ""
        add(gid, st, status, as_, hs, aq, hq, game_clock(g, status, ot))
        if st in ("in_progress", "final"):
            gid_of[g["id"]] = gid
    espn, post_wk = None, {g["gid"]: g["wk"] for g in post}
    if post_today and any(g["gid"] not in out for g in post if g["wk"] == wk):
        espn = fetch_espn(team_fix)
        for g in post:
            x = (espn.get(frozenset((g["a"], g["h"]))) or {}).get("score") if g["wk"] == wk and g["gid"] not in out else None
            if not x or x["st"] != "scheduled" and any(x["side"][t][0] is None for t in (g["a"], g["h"])):
                continue
            on = x["st"] != "scheduled"
            (as_, aq), (hs, hq) = ((x["side"][t] if on else (None, [])) for t in (g["a"], g["h"]))
            add(g["gid"], x["st"], x["status"], as_, hs, aq, hq,
                game_clock({"status_state": x["st"], "period": x["period"], "clock": x["clock"]}, x["status"], ot))
            out[g["gid"]]["src"] = "espn"  # the Android app leaves these out (web/appmode.js)

    # Player box scores need the ALL-STAR plan. Final games keep theirs until nflverse posts the full data.
    rec = {} if live_record.on(now.date()) else None
    if plan == "allstar" and gid_of:
        try:
            for gid, rows in fetch_box(key, list(gid_of), gid_of, team_fix, rec).items():
                out[gid]["box"] = rows
        except Exception as e:
            if isinstance(e, urllib.error.HTTPError) and e.code == 401:
                plan, state["plan_checked"] = "free", t0
                log("Stats endpoint not in this plan; scores only. Checking again in 10 minutes.")
            else:  # keep the last box scores rather than blanking them
                log(f"BALLDONTLIE stats request failed: {e}")
                prev = load_prev()
                for gid in out:
                    if prev.get(gid, {}).get("box"):
                        out[gid]["box"] = prev[gid]["box"]
    try:
        bestball_points.save_live(season, wk, out)
    except Exception as e:  # never in the way of live scores
        log(f"best ball points: {e}")
    if rec:
        try:
            live_record.save(rec, out, t0)
        except Exception as e:  # never in the way of live scores
            log(f"recorder: {e}")
    # Live team stats (penalties, third and fourth downs, time of possession) for the game page's "Game calls" card.
    if plan == "allstar" and gid_of:
        try:
            for gid, ts in fetch_team_stats(key, list(gid_of), gid_of, team_fix).items():
                out[gid]["ts"] = ts
        except Exception as e:
            log(f"BALLDONTLIE team stats request failed: {e}")
            prev = load_prev()
            for gid in out:
                if prev.get(gid, {}).get("ts"):
                    out[gid]["ts"] = prev[gid]["ts"]
    # Field position and play by play need the GOAT plan; on a 401 the ticker just shows scores and stats.
    live_ids = [b for b, gid in gid_of.items() if out[gid]["st"] == "in_progress"]
    if live_ids and (state.get("plays") != "no" or t0 - state.get("plays_checked", 0) > PLAYS_RECHECK):
        for b in live_ids:
            gid = gid_of[b]
            try:
                d = fetch_plays(key, b, team_fix)
                state["plays"] = "yes"
                if d:
                    out[gid]["drive"] = d
            except Exception as e:
                if isinstance(e, urllib.error.HTTPError) and e.code in (401, 403):
                    state["plays"], state["plays_checked"] = "no", t0
                    break
                log(f"BALLDONTLIE plays request failed: {e}")
                prev = load_prev().get(gid, {})
                if prev.get("drive"):
                    out[gid]["drive"] = prev["drive"]
    # ESPN extras: TV channel and weather for every game, and for live games without BALLDONTLIE play by play the
    # ball, down and distance, red zone, timeouts, and latest play. Skipped once every game is final and has its
    # last drive chart.
    dr_t, dr_done = state.setdefault("dr_t", {}), set(state.get("dr_done", []))
    if any(g["st"] != "final" or gid not in dr_done for gid, g in out.items()):
        espn = fetch_espn(team_fix) if espn is None else espn
        offs, tried, gusts = state.setdefault("off", {}), state.setdefault("off_try", {}), state.setdefault("gust", {})
        for gid, g in out.items():
            parts = gid.split("_")  # nflverse ids: season_week_AWAY_HOME (either order matches, for neutral sites)
            x = espn.get(frozenset(parts[2:4])) if len(parts) == 4 else None
            if not x:
                continue
            if x.get("tv"):
                g["tv"] = x["tv"]
            if x.get("wx") and g["st"] != "final":
                g["wx"] = dict(x["wx"], **({"g": gusts[gid]} if gusts.get(gid) else {}))
            if x.get("sit") and g["st"] == "in_progress" and "drive" not in g:
                g["sit"] = x["sit"]
            if x.get("brk") and g["st"] == "in_progress":
                g["brk"] = {"k": x["brk"]}
            # ESPN's game summary, every 45 s per live game and once more at the final: the drive chart, wind gusts,
            # and the officiating crew (kept once found; ESPN can list no crew right at kickoff)
            due = (g["st"] == "in_progress" and t0 - dr_t.get(gid, 0) >= DRIVE_GAP) or (g["st"] == "final" and gid not in dr_done and t0 - dr_t.get(gid, 0) >= 60)
            if x.get("eid") and due:
                dr_t[gid] = t0
                summ = fetch_summary(x["eid"])
                if summ:
                    save_drives(gid, summ, g["st"])
                    try:
                        over = bingo.save(gid, summ, g["st"])
                    except Exception as e:  # never in the way of live scores
                        log(f"bingo: {e}")
                        over = True
                    if parts[1] == "22":  # the Super Bowl: the prop sheet's answers and the squares' quarter scores
                        try:
                            over = superbowl.save(gid, summ) and over
                        except Exception as e:
                            log(f"superbowl: {e}")
                    if gid in post_wk:
                        try:
                            playoff_fantasy.save_live(season, post_wk[gid], summ, g["st"], team_fix, (*roster_index(), norm))
                        except Exception as e:
                            log(f"playoff fantasy: {e}")
                    if g["st"] == "final" and (over or not summ.get("drives")):  # else ESPN hasn't caught up: ask again
                        dr_done.add(gid)
                    wx = weather((summ.get("gameInfo") or {}).get("weather"))
                    if wx and wx.get("g"):
                        gusts[gid] = wx["g"]
                    if not offs.get(gid) and t0 - tried.get(gid, 0) > 300:
                        tried[gid] = t0
                        crew = officials_of(summ)
                        if crew:
                            offs[gid] = crew
            if offs.get(gid):
                g["off"] = offs[gid]
    # Breaks (halftime, end of a quarter): BALLDONTLIE's status text is the fallback. Remember when each began, so
    # the live field can count down to the next period. Between plays, ESPN sometimes drops who has the ball: keep
    # the last known spot for up to 3 minutes so the field doesn't flicker away.
    brk, last_sit = state.setdefault("brk", {}), state.setdefault("sit", {})
    for gid, g in out.items():
        if g["st"] != "in_progress":
            brk.pop(gid, None)
            last_sit.pop(gid, None)
            continue
        if "brk" not in g and re.search(r"\bhalftime\b", g["status"], re.I):
            g["brk"] = {"k": "half"}
        hold(gid, g, brk, last_sit, t0, 180)
    for k in ("brk", "sit", "off", "off_try", "gust", "dr_t", "trail"):  # only this week's games
        state[k] = {gid: v for gid, v in state.get(k, {}).items() if gid in out}
    state["dr_done"] = sorted(k for k in dr_done if k in out)
    prune_drives(set(out))
    bingo.prune()
    state["plan"] = plan
    write({"updated": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"), "season": season, "week": wk,
           "plan": plan, "source": "BALLDONTLIE", "games": out})
    with open(STATE, "w") as f:
        json.dump(state, f)
    return 0


def load_prev():
    try:
        return json.load(open(OUT)).get("games", {})
    except Exception:
        return {}


if __name__ == "__main__":
    sys.exit(main())
