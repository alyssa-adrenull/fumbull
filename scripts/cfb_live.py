"""Live college football for fumbull.com -> web/data/cfb/live.json.

Runs on the droplet from a systemd timer every 15 seconds (deploy/setup-cfb-live.sh). It does nothing unless an
FBS game is on (kickoff to kickoff + 4 h, from web/data/cfb/games.json). While one is:

  * ESPN's public college scoreboard (one request, every run, free and unofficial) gives the score, quarter, clock,
    who has the ball, down and distance, ball spot, red zone flag, timeouts, latest play, national TV channel,
    game-time weather for outdoor games (AccuWeather via ESPN, before and during the game), halftime and quarter
    breaks, and the game's passing, rushing, and receiving leaders. Its game and team ids are the
    same ones CollegeFootballData uses, so games match by id. Any error or change in that feed just leaves it out.
  * CollegeFootballData's /scoreboard (needs CFBD_API_KEY, Tier 1 or higher) is the backup for scores and adds the
    home win probability. It is spaced so the month stays under a cap:
        interval = time left in this month's game windows / calls left under the cap
    (every 2 minutes, stretching up to 5 only if the month runs heavy; CFB_LIVE_MIN / CFB_LIVE_MAX in seconds).
    With the default cap of 3,800 calls a month (room under a 5,000-call plan for the weekly data build), a busy
    November (about 110 window hours) is about 3,300 calls. When ESPN answered in the last minute its score and
    clock win, so the slower feed never moves a score backwards.

live.json: {"updated", "gap", "calls", "cap", "games": {"<game id>": {"st": "scheduled"|"in_progress"|"completed",
  "q", "clock", "left" (seconds left in the quarter), "hp", "ap", "hl", "al" (points by quarter), "hwp", "tv", "wx": {t (F), c (conditions)} (outdoor games, not once final),
  "sit": {pos: "h"|"a", rz, dd, spot, ytg, to: [away, home], plays: [{t, sc}]}, "brk": {k: "half"|"end1".., since},
  "ldr": [[category, name, "h"|"a", "22/31, 248 YDS, 3 TD"], ...]}}}

Env: CFBD_API_KEY (optional; without it ESPN alone), CFB_LIVE_CAP (3800), CFB_LIVE_MIN (120), CFB_LIVE_MAX (300).
--force runs once regardless of game windows.
"""
import datetime as dt
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request

from espn_common import weather

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIR = os.path.join(ROOT, "web", "data", "cfb")
STATE = os.path.join(DIR, ".live-state.json")
OUT = os.path.join(DIR, "live.json")
API = "https://api.collegefootballdata.com/scoreboard?classification=fbs"
# site.api.espn.com answers 403 to the droplet (DigitalOcean); site.web.api.espn.com serves the same JSON there.
ESPN = ["https://site.web.api.espn.com/apis/site/v2/sports/football/college-football/scoreboard?groups=80&limit=300",
        "https://site.api.espn.com/apis/site/v2/sports/football/college-football/scoreboard?groups=80&limit=300"]
ESPN_FRESH = 60      # seconds an ESPN score beats CollegeFootballData's
KEEP_SIT = 180       # ESPN sometimes drops who has the ball between plays: keep the last spot this long
DROP = 6 * 3600      # forget a game this long after its last update
WINDOW = 4 * 3600
BOX_LIVE = 90        # seconds between box score refreshes of one live game
BOX_LIVE_RUN = 6     # live box scores per run (every 15 s), longest-waiting first
BOX_BACKFILL = 2     # finished games per run that have no final box score yet
BOX_RETRY = 6 * 3600 # wait this long before trying a finished game again after a failed fetch
BOX_FROM = 2004      # past seasons' box scores (ESPN's summaries) go back to here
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


def log(msg):
    print(msg, file=sys.stderr)


def ytg_of(abbr, spot):
    """Yards to the opponent's end zone from ESPN's "ALA 35" spot text and the abbreviation of the team with the ball."""
    m = re.match(r"^\s*(.*?)\s*(\d{1,2})\s*$", spot or "")
    if not m:
        return None
    n = int(m.group(2))
    if n == 50:
        return 50
    if not m.group(1) or not abbr:
        return None
    return 100 - n if m.group(1).strip().upper() == abbr.upper() else n


def num(v):
    try:
        return int(float(v))
    except (TypeError, ValueError):
        return None


def fetch_espn():
    """{game id: fields} from ESPN's public college scoreboard, or {} on any error."""
    body = None
    for url in ESPN:
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "fumbull-live/1"}), timeout=10) as r:
                body = json.load(r)
            break
        except Exception as e:
            log(f"ESPN college scoreboard failed ({url.split('/')[2]}): {e}")
    if body is None:
        return {}
    out = {}
    for ev in body.get("events") or []:
        try:
            comp = (ev.get("competitions") or [{}])[0]
            status = comp.get("status") or ev.get("status") or {}
            typ = status.get("type") or {}
            name, state = typ.get("name") or "", typ.get("state")
            side, abbr = {}, {}
            for c in comp.get("competitors") or []:
                k = "h" if c.get("homeAway") == "home" else "a"
                side[k] = c
                t = c.get("team") or {}
                abbr[str(t.get("id") or c.get("id"))] = (k, t.get("abbreviation") or "")
            if set(side) != {"h", "a"}:
                continue
            x = {"t": time.time()}
            tv = [n for b in comp.get("broadcasts") or [] if b.get("market") == "national" for n in b.get("names") or []]
            if tv:
                x["tv"] = ", ".join(dict.fromkeys(tv))[:40]
            wx = weather(ev.get("weather"), (comp.get("venue") or {}).get("indoor"))
            if wx and state != "post":
                x["wx"] = wx
            if state == "pre" or name in ("STATUS_POSTPONED", "STATUS_CANCELED", "STATUS_DELAYED"):
                x["st"] = "scheduled"
                out[str(ev["id"])] = x
                continue
            x["st"] = "completed" if typ.get("completed") or name.startswith("STATUS_FINAL") else "in_progress"
            x["q"], x["clock"], x["left"] = num(status.get("period")), status.get("displayClock"), num(status.get("clock"))
            for k in "ha":
                c = side[k]
                x[k + "p"] = num(c.get("score"))
                ls = [num(q.get("value")) for q in c.get("linescores") or []]
                if ls:
                    x[k + "l"] = ls
            if x["st"] == "in_progress":
                if name == "STATUS_HALFTIME":
                    x["brk"] = "half"
                elif name == "STATUS_END_PERIOD":
                    x["brk"] = f"end{status.get('period') or ''}"
                sit = comp.get("situation") or {}
                pos = abbr.get(str(sit.get("possession") or ""))
                if pos and "isRedZone" in sit:
                    spot = sit.get("possessionText") or ""
                    y = {"pos": pos[0], "rz": bool(sit.get("isRedZone")), "dd": sit.get("downDistanceText") or sit.get("shortDownDistanceText") or "",
                         "spot": spot, "ytg": ytg_of(pos[1], spot)}
                    if isinstance(sit.get("awayTimeouts"), int) and isinstance(sit.get("homeTimeouts"), int):
                        y["to"] = [sit["awayTimeouts"], sit["homeTimeouts"]]
                    lp = sit.get("lastPlay") or {}
                    if (lp.get("text") or "").strip():
                        y["plays"] = [{"t": lp["text"].strip()[:220], "sc": bool(lp.get("scoreValue"))}]
                    x["sit"] = y
            ldr = []
            for cat in comp.get("leaders") or []:
                top = (cat.get("leaders") or [{}])[0]
                who = (top.get("athlete") or {}).get("displayName")
                tid = str((top.get("team") or {}).get("id") or ((top.get("athlete") or {}).get("team") or {}).get("id") or "")
                if who and top.get("displayValue") and tid in abbr:
                    ldr.append([(cat.get("displayName") or "").replace(" Leader", ""), who[:40], abbr[tid][0], top["displayValue"][:40]])
            if ldr:
                x["ldr"] = ldr[:3]
            out[str(ev["id"])] = x
        except Exception as e:  # one odd game shouldn't drop the rest
            log(f"ESPN college game skipped: {e}")
    return out


def fetch_cfbd(key):
    req = urllib.request.Request(API, headers={"Authorization": f"Bearer {key}", "Accept": "application/json", "User-Agent": "fumbull-live"})
    with urllib.request.urlopen(req, timeout=30) as r:
        data = json.load(r)
    out = {}
    for gm in data:
        h, a = gm.get("homeTeam") or {}, gm.get("awayTeam") or {}
        out[str(gm["id"])] = {"st": gm.get("status"), "q": gm.get("period"), "clock": gm.get("clock"), "hp": h.get("points"), "ap": a.get("points"),
                              "hl": h.get("lineScores"), "al": a.get("lineScores"), "hwp": h.get("winProbability"), "tv": gm.get("tv")}
    return out


def past_todo(st, t0, cfb_box):
    """The next past-season game (from web/data/cfb/history/<year>.json) with no saved box score. A cursor in the
    state file (hy) walks back one season at a time from the newest history season to BOX_FROM."""
    hdir = os.path.join(DIR, "history")
    years = sorted((int(f[:4]) for f in os.listdir(hdir) if re.fullmatch(r"\d{4}\.json", f)), reverse=True) if os.path.isdir(hdir) else []
    if not years:
        return []
    y = st.get("hy") or years[0]
    fails = st["hfail"] = {k: v for k, v in st.get("hfail", {}).items() if t0 - v < BOX_RETRY}
    for _ in range(3):
        if y < BOX_FROM:
            return []
        rows = load(os.path.join(hdir, f"{y}.json"), {}).get("all", [])
        ids = [str(r[9]) for r in rows if len(r) > 9 and r[9]]
        if rows and not ids:  # this season's file predates game ids: wait for the history rebuild
            return []
        out = [gid for gid in ids if gid not in fails and not os.path.exists(os.path.join(cfb_box.BOX, gid + ".json"))][:BOX_BACKFILL]
        if out:
            st["hy"] = y
            return out
        y -= 1
        st["hy"] = y
    return []


def boxes(games, live, t0, st):
    """Box scores for the game pages (scripts/cfb_box.py): live games every ~90 s (a few per run, the
    longest-waiting first), each finished game once, and a slow backfill of the season's earlier games."""
    try:
        import cfb_box
    except Exception as e:
        log(f"box scores: {e}")
        return 0
    tried, boxed = st.setdefault("bt", {}), set(st.get("boxed", []))
    live_ids = sorted((gid for gid, g in live.items() if g.get("st") == "in_progress" and t0 - tried.get(gid, 0) >= BOX_LIVE), key=lambda k: tried.get(k, 0))
    fin = [gid for gid, g in live.items() if g.get("st") == "completed"] + [str(gm["id"]) for gm in reversed(games) if gm.get("done")]
    todo, seen = live_ids[:BOX_LIVE_RUN], set()
    for gid in fin:
        if len(todo) >= BOX_LIVE_RUN + BOX_BACKFILL:
            break
        if gid in boxed or gid in seen or t0 - tried.get(gid, 0) < BOX_RETRY:
            continue
        seen.add(gid)
        if cfb_box.state(gid) == "post":
            boxed.add(gid)
            continue
        todo.append(gid)
    # nothing left this season: past seasons' games, newest season first, BOX_BACKFILL a run
    hist = []
    if not todo:
        hist = past_todo(st, t0, cfb_box)
        todo += hist
    n = 0
    for gid in todo:
        tried[gid] = t0
        try:
            if gid in hist:  # a past game: save even an empty summary, so it isn't asked for again
                cfb_box.update(int(gid), keep_empty=True)
                tried.pop(gid, None)
                n += 1
                continue
            if cfb_box.update(int(gid)) == "post":
                boxed.add(gid)
            n += 1
        except Exception as e:
            log(f"box {gid}: {e}")
            if gid in hist:
                st.setdefault("hfail", {})[gid] = t0
    keep = {str(gm["id"]) for gm in games} | set(live) | set(hist)
    st["boxed"] = sorted(b for b in boxed if b in keep)
    st["bt"] = {k: v for k, v in tried.items() if k in keep and k not in boxed}
    return n


def main():
    force = "--force" in sys.argv
    key = os.environ.get("CFBD_API_KEY", "").strip()
    cap = int(os.environ.get("CFB_LIVE_CAP", "3800"))
    now = dt.datetime.now(dt.timezone.utc)
    t0 = time.time()
    month = now.strftime("%Y-%m")
    st = load(STATE, {})
    if st.get("month") != month:
        st = {"month": month, "calls": 0, "last": 0, "done": st.get("done", []), "brk": st.get("brk", {}), "sit": st.get("sit", {})}
    games = load(os.path.join(DIR, "games.json"), [])
    done = set(st.get("done", []))
    on_now = any(not gm.get("done") and str(gm["id"]) not in done and utc(gm.get("date")) and utc(gm["date"]) - dt.timedelta(minutes=10) <= now <= utc(gm["date"]) + dt.timedelta(seconds=WINDOW)
                 for gm in games)
    if not on_now and not force:
        # between games: fill in box scores for the season's finished games, a couple at a time
        if boxes(games, load(OUT, {}).get("games", {}), t0, st):
            json.dump(st, open(STATE, "w"))
        return
    prev = load(OUT, {}).get("games", {})
    out = {gid: g for gid, g in prev.items() if t0 - g.get("t", 0) < DROP}
    msg = []

    # CollegeFootballData: backup scores and win probability, spaced to stay under the month's cap
    month_end = (now.replace(day=1) + dt.timedelta(days=32)).replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    gap = min(MAX_GAP, max(MIN_GAP, windows(games, done, now, month_end) / max(1, cap - st["calls"])))
    if key and (force or (st["calls"] < cap and t0 - st.get("last", 0) >= gap - 5)):
        st["last"] = t0
        try:
            cf = fetch_cfbd(key)
            st["calls"] += 1
            msg.append(f"CFBD call {st['calls']}/{cap} this month, next in ~{round(gap)} s")
            for gid, x in cf.items():
                g = out.setdefault(gid, {})
                fresh = t0 - g.get("et", 0) < ESPN_FRESH  # ESPN's newer score and clock win
                for k, v in x.items():
                    if v is not None and not (fresh and k in ("st", "q", "clock", "hp", "ap", "hl", "al")):
                        g[k] = v
                g["t"] = t0
        except urllib.error.HTTPError as e:
            log(f"scoreboard: HTTP {e.code}" + (" (plan doesn't include the live scoreboard, or the month's calls are used up)" if e.code in (401, 403, 429) else ""))
        except Exception as e:
            log(f"scoreboard failed: {e}")

    # ESPN: everything live, every run
    es = fetch_espn()
    msg.append(f"ESPN {len(es)} games")
    for gid, x in es.items():
        g = out.setdefault(gid, {})
        for k in ("sit", "brk", "ldr", "left", "wx"):
            g.pop(k, None)
        g.update({k: v for k, v in x.items() if k not in ("t", "brk") and v is not None})
        if x.get("brk"):
            g["brk"] = {"k": x["brk"]}
        g["t"] = g["et"] = t0

    # break countdown start times, and the last ball spot for a few minutes when ESPN drops it between plays
    brk, last_sit = st.setdefault("brk", {}), st.setdefault("sit", {})
    for gid, g in out.items():
        if g.get("st") == "completed":
            done.add(gid)
        if g.get("st") != "in_progress" or t0 - g.get("et", 0) > ESPN_FRESH:
            g.pop("brk", None)
            brk.pop(gid, None)
            continue
        if "brk" in g:
            if (brk.get(gid) or {}).get("k") != g["brk"]["k"]:
                brk[gid] = {"k": g["brk"]["k"], "t": t0}
            g["brk"]["since"] = dt.datetime.fromtimestamp(brk[gid]["t"], dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
            last_sit.pop(gid, None)
            continue
        brk.pop(gid, None)
        if g.get("sit"):
            last_sit[gid] = {"t": t0, "v": g["sit"]}
        elif gid in last_sit and t0 - last_sit[gid]["t"] < KEEP_SIT:
            g["sit"] = last_sit[gid]["v"]
    st["brk"] = {k: v for k, v in brk.items() if k in out}
    st["sit"] = {k: v for k, v in last_sit.items() if k in out}
    st["done"] = sorted(done)[-400:]
    nb = boxes(games, out, t0, st)
    if nb:
        msg.append(f"{nb} box score{'s' if nb > 1 else ''}")

    doc = {"updated": now.strftime("%Y-%m-%dT%H:%M:%SZ"), "gap": round(gap), "calls": st["calls"], "cap": cap, "games": out}
    tmp = OUT + ".tmp"
    with open(tmp, "w") as fh:
        json.dump(doc, fh, separators=(",", ":"))
    os.replace(tmp, OUT)
    json.dump(st, open(STATE, "w"))
    print(", ".join(msg))


if __name__ == "__main__":
    main()
