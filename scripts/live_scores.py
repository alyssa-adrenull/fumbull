#!/usr/bin/env python3
"""Live NFL scores for fumbull.com, from the BALLDONTLIE API.

Run every 30 seconds on the server (deploy/setup-live.sh installs a systemd timer).
It only calls the API on game days: when a game in web/data/teams.json is dated
today or yesterday (US Eastern), so late games past midnight are covered.
One request per run (2 a minute), inside the free tier's 5 requests a minute.

Writes web/data/live.json (not tracked in git):
  {"updated": "...Z", "week": 15, "games": {"2026_15_SF_LAC": {"st": "in_progress",
   "status": "...", "as": 7, "hs": 10, "aq": [...], "hq": [...]}}}

The API key comes from the BDL_API_KEY environment variable and never reaches the browser.
Standard library only.
"""
import datetime as dt
import json
import os
import sys
import tempfile
import urllib.parse
import urllib.request
from zoneinfo import ZoneInfo

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "web", "data")
OUT = os.path.join(DATA, "live.json")
API = "https://api.balldontlie.io/nfl/v1/games"
# BALLDONTLIE abbreviations that differ from nflverse's.
ABBR = {"LAR": "LA", "WSH": "WAS", "JAC": "JAX", "LVR": "LV", "OAK": "LV", "SD": "LAC", "STL": "LA"}


def log(msg):
    print(msg, file=sys.stderr)


def write(payload):
    fd, tmp = tempfile.mkstemp(dir=DATA, prefix=".live.", suffix=".json")
    with os.fdopen(fd, "w") as f:
        json.dump(payload, f, separators=(",", ":"))
    os.chmod(tmp, 0o644)
    os.replace(tmp, OUT)  # atomic, so the site never serves half a file


def week_games(teams, season, wk):
    """{home team: gid, away team: gid} for one week, from nflverse ids like 2026_15_SF_LAC."""
    by_team = {}
    for t in teams:
        for g in t["games"]:
            if g["wk"] == wk:
                by_team[t["id"]] = g["gid"]
    return by_team


def main():
    key = os.environ.get("BDL_API_KEY", "").strip()
    meta = json.load(open(os.path.join(DATA, "meta.json")))
    teams = json.load(open(os.path.join(DATA, "teams.json")))
    now = dt.datetime.now(ZoneInfo("America/New_York"))
    days = {now.date().isoformat(), (now.date() - dt.timedelta(days=1)).isoformat()}
    today = [g for t in teams for g in t["games"] if g["date"] in days and g.get("res") is None]
    if not today and "--force" not in sys.argv:
        return 0  # no game day: no API call
    if not key:
        log("BDL_API_KEY is not set; skipping.")
        return 1
    season, wk = meta["season"], meta["nextWeek"]
    q = urllib.parse.urlencode([("seasons[]", season), ("weeks[]", wk), ("per_page", 100)])
    req = urllib.request.Request(f"{API}?{q}", headers={"Authorization": key, "User-Agent": "fumbull-live/1"})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            body = json.load(r)
    except Exception as e:  # keep the last good file on any error
        log(f"BALLDONTLIE request failed: {e}")
        return 1
    gids = week_games(teams, season, wk)
    out = {}
    for g in body.get("data", []):
        h = ABBR.get(g["home_team"]["abbreviation"], g["home_team"]["abbreviation"])
        a = ABBR.get(g["visitor_team"]["abbreviation"], g["visitor_team"]["abbreviation"])
        gid = gids.get(h) or gids.get(a)
        if not gid:
            log(f"No nflverse game for {a} at {h} in week {wk}")
            continue
        flip = not gid.endswith("_" + h)  # nflverse lists the home team last
        qs = lambda side: [g.get(f"{side}_team_q{i}") for i in (1, 2, 3, 4)] + ([g[f"{side}_team_ot"]] if g.get(f"{side}_team_ot") else [])
        hs, as_, hq, aq = g.get("home_team_score"), g.get("visitor_team_score"), qs("home"), qs("visitor")
        if flip:
            hs, as_, hq, aq = as_, hs, aq, hq
        out[gid] = {"st": g.get("status_state") or "unknown", "status": g.get("status") or "", "hs": hs, "as": as_, "hq": hq, "aq": aq}
    write({"updated": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"), "season": season, "week": wk,
           "source": "BALLDONTLIE", "games": out})
    return 0


if __name__ == "__main__":
    sys.exit(main())
