"""The NFL playoff field and results for the bracket challenge -> web/data/bracket.json.

  {"season": 2026, "built": "...Z", "set": true, "seeds": {"AFC": [7 team ids, 1 seed first], "NFC": [...]},
   "lock": "2027-01-16T21:30:00Z",
   "tba": false, "games": [{"gid": "2026_19_LA_CAR", "rd": "WC"|"DIV"|"CON"|"SB", "a", "h", "day": "2027-01-16" (US Eastern),
   "ko", "as", "hs", "st": "scheduled"|"live"|"final", "win"}]}

Seeds come from ESPN's public standings and games from its public scoreboard (both unofficial). "set" turns true,
and brackets open, only once every team has played 17 games AND the six wild card games on the scoreboard are
exactly 2 v 7, 3 v 6, and 4 v 5 from those seeds, higher seed at home, so a half-updated feed can't open brackets on the wrong
teams. "lock" is the first wild card kickoff (1 PM ET that day while the time is still to be announced).

Two copies, and readers use the one built last:
  web/data/bracket.json       the daily refresh runs this file (tracked in git)
  web/data/bracket-live.json  Fumbull's server, through live_scores.py -> tick(): every 10 minutes in January and
                              February, every minute around playoff games (not tracked in git)
Any error keeps the last good file. Standard library only. Usage: build_bracket.py [season]
"""
import datetime as dt
import json
import os
import sys
import urllib.parse
import urllib.request
from zoneinfo import ZoneInfo

from live_scores import ABBR  # ESPN team ids -> nflverse ids

DATA = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "web", "data")
OUT, LIVE, TRIED = (os.path.join(DATA, n) for n in ("bracket.json", "bracket-live.json", ".live.bracket"))
# one of these answers 403 to some hosts; both serve the same JSON
HOSTS = ["https://site.web.api.espn.com", "https://site.api.espn.com"]
ROUNDS = (("WC", 1), ("DIV", 2), ("CON", 3), ("SB", 4), ("SB", 5))  # ESPN's postseason weeks: 4 is usually the Pro Bowl, skipped below
WEEK = {"WC": 19, "DIV": 20, "CON": 21, "SB": 22}  # nflverse's week numbers, used in its game ids
PAIRS = ((1, 6), (2, 5), (3, 4))
UTC = dt.timezone.utc


def fetch(path, **q):
    err = None
    for host in HOSTS:
        try:
            req = urllib.request.Request(f"{host}/{path}?{urllib.parse.urlencode(q)}", headers={"User-Agent": "fumbull-bracket/1"})
            with urllib.request.urlopen(req, timeout=10) as r:
                return json.load(r)
        except Exception as e:
            err = e
    raise RuntimeError(f"ESPN {path}: {err}")


def when(s):
    return dt.datetime.fromisoformat(s.replace("Z", "+00:00"))


def stamp(t):
    return t.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def standings(season):
    """({conf: [7 ids by seed]}, every team has played 17 games)"""
    body = fetch("apis/v2/sports/football/nfl/standings", season=season, seasontype=2)
    seeds, done, n = {}, True, 0
    for conf in body["children"]:
        rows = []
        for e in conf["standings"]["entries"]:
            st = {s["name"]: s.get("value") for s in e["stats"]}
            ab = e["team"]["abbreviation"]
            rows.append((st["playoffSeed"], ABBR.get(ab, ab)))
            done &= (st.get("wins") or 0) + (st.get("losses") or 0) + (st.get("ties") or 0) == 17
            n += 1
        seeds[conf["abbreviation"]] = [t for _, t in sorted(rows)[:7]]
    return seeds, done and n == 32


def scoreboard(season):
    """(games with both teams known, first wild card kickoff or None, whether its time is still to be announced)"""
    games, kos, days = [], [], []
    for rd, wk in ROUNDS:
        body = fetch("apis/site/v2/sports/football/nfl/scoreboard", dates=season, seasontype=3, week=wk)
        for ev in body.get("events") or []:
            if (ev.get("season") or {}).get("year") != season:
                raise RuntimeError("ESPN answered with another season")
            comp = ev["competitions"][0]
            ko, timed = when(ev["date"]), comp.get("timeValid") is not False
            if rd == "WC":
                (kos if timed else days).append(ko)
            side = {c["homeAway"]: c for c in comp["competitors"]}
            a, h = (ABBR.get(x, x) for x in (side[k]["team"].get("abbreviation") or "TBD" for k in ("away", "home")))
            if "TBD" in (a, h) or rd == "SB" and {a, h} & {"AFC", "NFC"}:
                continue
            state = ((comp.get("status") or ev.get("status") or {}).get("type") or {}).get("state")
            st = {"in": "live", "post": "final"}.get(state, "scheduled")
            if st == "final" and not any(c.get("winner") for c in side.values()):
                st = "scheduled"  # postponed or called off: ESPN says "post" with no winner
            g = {"rd": rd, "a": a, "h": h, "day": ko.astimezone(ZoneInfo("America/New_York")).date().isoformat(),
                 "ko": stamp(ko) if timed else None, "as": None, "hs": None, "st": st, "win": None}
            if st != "scheduled":
                g["as"], g["hs"] = int(side["away"]["score"]), int(side["home"]["score"])
            if st == "final":
                g["win"] = h if side["home"].get("winner") else a
            games.append(g)
    lock = min(kos + [d + dt.timedelta(hours=13) for d in days], default=None)  # an untimed game is listed at midnight ET
    return games, lock, lock not in kos


def matches(seeds, games):
    want = {(s[lo], s[hi]) for s in seeds.values() for hi, lo in PAIRS}
    return len(seeds) == 2 and {(g["a"], g["h"]) for g in games if g["rd"] == "WC"} == want


def read(path):
    try:
        with open(path) as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


def po_rows(season):
    """nflverse's own list of this season's playoff games (web/data/po.json, from build_h2h.py)."""
    return [r for r in read(os.path.join(DATA, "po.json")) or [] if r[1].startswith(f"{season}_")]


def name(season, games):
    """Adds each game's nflverse id, and nflverse's home and away (they can differ from ESPN's in the Super Bowl)."""
    known = {frozenset(r[4:6]): r for r in po_rows(season)}
    for g in games:
        r = known.get(frozenset((g["a"], g["h"])))
        if r and r[5] != g["h"]:
            g.update(a=g["h"], h=g["a"])
            g.update({"as": g["hs"], "hs": g["as"]})
        g["gid"] = r[1] if r else f"{season}_{WEEK[g['rd']]}_{g['a']}_{g['h']}"
    return games


def playoff_games(season):
    """Every playoff game known so far, for live_scores.py: [{"gid", "wk", "day", "a", "h", "st", "as", "hs"}]."""
    out = {g["gid"]: {**g, "wk": WEEK[g["rd"]]} for g in name(season, (latest(season) or {}).get("games", []))}
    for rd, gid, day, _, a, h, as_, hs, *_ in po_rows(season):
        g = out.setdefault(gid, {"gid": gid, "wk": WEEK[rd], "a": a, "h": h, "st": "scheduled", "as": None, "hs": None})
        g["day"] = day or g.get("day")
        if hs is not None:  # nflverse has the final
            g.update({"st": "final", "as": as_, "hs": hs, "done": True})
    return list(out.values())


def latest(season):
    """The newest good copy for this season, or None."""
    return max((b for b in map(read, (OUT, LIVE)) if b and b.get("season") == season), key=lambda b: b["built"], default=None)


def build(season):
    games, lock, tba = scoreboard(season)
    old = latest(season)
    if old and old.get("set"):  # seeds never change once the field is set
        seeds, ok = old["seeds"], True
    else:
        seeds, done = standings(season)
        ok = done and matches(seeds, games)
    return {"season": season, "built": stamp(dt.datetime.now(UTC)), "set": ok, "seeds": seeds if ok else None,
            "lock": stamp(lock) if lock else (old or {}).get("lock"), "tba": tba, "games": name(season, games) if ok else []}


def save(b, path):
    tmp = os.path.join(DATA, f".live.{os.path.basename(path)}.tmp")
    with open(tmp, "w") as f:
        json.dump(b, f, separators=(",", ":"))
    os.chmod(tmp, 0o644)
    os.replace(tmp, path)


def tick(season, t=None):
    """Called by live_scores.py every 15 seconds. Refreshes bracket-live.json when it's due; never raises."""
    t = t or dt.datetime.now(UTC)
    if not dt.datetime(season + 1, 1, 2, tzinfo=UTC) <= t <= dt.datetime(season + 1, 2, 20, tzinfo=UTC):
        return False
    b = latest(season) or {}
    on = any(g["st"] != "final" and g["ko"] and when(g["ko"]) <= t for g in b.get("games", []))
    try:
        if t.timestamp() - os.path.getmtime(TRIED) < (55 if on else 600):
            return False
    except OSError:
        pass
    try:
        with open(TRIED, "w"):
            pass
        save(build(season), LIVE)
        return True
    except Exception as e:
        print(f"bracket: {e}", file=sys.stderr)
        return False


if __name__ == "__main__":
    yr = int(sys.argv[1]) if len(sys.argv) > 1 else read(os.path.join(DATA, "meta.json"))["season"]
    try:
        new = build(yr)
    except Exception as ex:  # an odd feed never fails the daily build
        sys.exit(print(f"bracket: kept the last file ({ex})"))
    prev = read(OUT)
    if not prev or {**prev, "built": ""} != {**new, "built": ""}:  # no commit when nothing changed
        save(new, OUT)
    print(f"bracket: {'field set' if new['set'] else 'field not set yet'}, locks {new['lock']}, {len(new['games'])} games")
