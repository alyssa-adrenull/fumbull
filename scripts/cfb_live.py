"""Live college football scores for fumbull.com -> web/data/cfb/live.json.

Runs on the droplet from a systemd timer every 30 seconds (deploy/setup-cfb-live.sh), but only calls
CollegeFootballData's /scoreboard (one call covers every FBS game) when a game is on, and spaces
calls so the month stays under a cap:

    interval = time left in this month's game windows / calls left under the cap
    (every 2 minutes, stretching up to 5 only if the month runs heavy; CFB_LIVE_MIN / CFB_LIVE_MAX in seconds)

A game window is kickoff to kickoff + 4 h, from web/data/cfb/games.json; windows that overlap count
once, and finished games drop out. With the default cap of 3,800 calls a month (leaving room under a
5,000-call plan for the weekly data build), the 5-minute floor is what sets the pace: a busy November
(about 110 window hours) is about 1,320 calls; the cap only matters if the floor is lowered.

Env: CFBD_API_KEY (required), CFB_LIVE_CAP (default 3800), CFB_LIVE_MIN (120), CFB_LIVE_MAX (300). --force calls once regardless.
"""
import datetime as dt
import json
import os
import sys
import time
import urllib.error
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIR = os.path.join(ROOT, "web", "data", "cfb")
STATE = os.path.join(DIR, ".live-state.json")
OUT = os.path.join(DIR, "live.json")
API = "https://api.collegefootballdata.com/scoreboard?classification=fbs"
WINDOW = 4 * 3600
MIN_GAP = int(os.environ.get("CFB_LIVE_MIN", 120))
MAX_GAP = max(MIN_GAP, int(os.environ.get("CFB_LIVE_MAX", 300)))


def utc(s):
    return dt.datetime.fromisoformat(s.replace("Z", "+00:00")) if s else None


def load(path, default):
    try:
        return json.load(open(path))
    except (OSError, ValueError):
        return default


def windows(games, done, now, end):
    spans = []
    for gm in games:
        if gm.get("done") or str(gm["id"]) in done:
            continue
        k = utc(gm.get("date"))
        if not k:
            continue
        a, b = max(k, now), min(k + dt.timedelta(seconds=WINDOW), end)
        if b > a:
            spans.append((a, b))
    spans.sort()
    total, cur = 0.0, None
    for a, b in spans:
        if cur and a <= cur[1]:
            cur = (cur[0], max(cur[1], b))
        else:
            if cur:
                total += (cur[1] - cur[0]).total_seconds()
            cur = (a, b)
    if cur:
        total += (cur[1] - cur[0]).total_seconds()
    return total


def main():
    force = "--force" in sys.argv
    key = os.environ.get("CFBD_API_KEY", "").strip()
    if not key:
        sys.exit("CFBD_API_KEY is not set.")
    cap = int(os.environ.get("CFB_LIVE_CAP", "3800"))
    now = dt.datetime.now(dt.timezone.utc)
    month = now.strftime("%Y-%m")
    st = load(STATE, {})
    if st.get("month") != month:
        st = {"month": month, "calls": 0, "last": 0, "done": []}
    games = load(os.path.join(DIR, "games.json"), [])
    done = set(st.get("done", []))
    on_now = windows(games, done, now - dt.timedelta(seconds=WINDOW), now + dt.timedelta(seconds=1)) > 0 and any(
        not gm.get("done") and str(gm["id"]) not in done and utc(gm.get("date")) and utc(gm["date"]) <= now <= utc(gm["date"]) + dt.timedelta(seconds=WINDOW)
        for gm in games)
    if not on_now and not force:
        return
    month_end = (now.replace(day=1) + dt.timedelta(days=32)).replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    left = max(1, cap - st["calls"])
    gap = min(MAX_GAP, max(MIN_GAP, windows(games, done, now, month_end) / left))
    if st["calls"] >= cap and not force:
        return
    if not force and time.time() - st.get("last", 0) < gap - 5:
        return
    req = urllib.request.Request(API, headers={"Authorization": f"Bearer {key}", "Accept": "application/json", "User-Agent": "fumbull-live"})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            data = json.load(r)
    except urllib.error.HTTPError as e:
        st["last"] = time.time()
        json.dump(st, open(STATE, "w"))
        sys.exit(f"scoreboard: HTTP {e.code}" + (" (plan doesn't include the live scoreboard, or the month's calls are used up)" if e.code in (401, 403, 429) else ""))
    st["calls"] += 1
    st["last"] = time.time()
    out = {}
    for gm in data:
        h, a = gm.get("homeTeam") or {}, gm.get("awayTeam") or {}
        s = gm.get("status")
        out[str(gm["id"])] = {"st": s, "q": gm.get("period"), "clock": gm.get("clock"), "poss": gm.get("possession"), "sit": gm.get("situation"),
                              "last": gm.get("lastPlay"), "hp": h.get("points"), "ap": a.get("points"), "hl": h.get("lineScores"), "al": a.get("lineScores"),
                              "hwp": h.get("winProbability"), "tv": gm.get("tv")}
        if s == "completed":
            done.add(str(gm["id"]))
    st["done"] = sorted(done)[-400:]
    doc = {"updated": now.strftime("%Y-%m-%dT%H:%M:%SZ"), "gap": round(gap), "calls": st["calls"], "cap": cap, "games": out}
    tmp = OUT + ".tmp"
    with open(tmp, "w") as fh:
        json.dump(doc, fh, separators=(",", ":"))
    os.replace(tmp, OUT)
    json.dump(st, open(STATE, "w"))
    print(f"{len(out)} games, call {st['calls']}/{cap} this month, next in ~{round(gap)} s")


if __name__ == "__main__":
    main()
