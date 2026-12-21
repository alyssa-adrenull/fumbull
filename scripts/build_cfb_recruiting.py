"""College recruiting classes and signing day for Fumbull College -> web/data/cfb/recruiting/.

Source: CollegeFootballData.com (key in CFBD_API_KEY; without it this prints a notice and exits). Its recruiting
rankings are the 247Sports Composite. Two requests per class, high school recruits only (incoming freshmen):
  /recruiting/players?year=Y&classification=HighSchool   every ranked recruit, with stars, rating, and commitment
  /recruiting/teams?year=Y                               team class rankings and points
Each run rebuilds the class now signing and the one before it (this year's freshmen), so 4 calls a run. Older
classes are built once (when their file is missing) and then kept.

The incoming class is next year's from March on (the class of 2027 signs in December 2026 and February 2027),
and this year's in January and February.

Commitment tracking: CollegeFootballData has no commit dates, so each run compares with the last file. A recruit
who wasn't committed last time gets today's date (field 13); a recruit whose school changed gets the date and the
old school (field 14), which is how the page shows "Latest commitments" and flips.

Files: index.json {"years": [...], "built": ..., "cur": incoming class},
       <year>.json {"year", "built", "players": [row, ...], "teams": [row, ...]}
  player row: [rank, name, pos, stars, rating, high school, city, state, FBS team id or 0, committed school or "",
               height in, weight lb, CFBD athlete id or "", commit date or null, previous school or null]
  team row:   [rank, FBS team id or 0, school, points]

Usage: CFBD_API_KEY=... python3 scripts/build_cfb_recruiting.py [--signing-only] [class year ...]
  --signing-only: do nothing unless today (Eastern time) is a signing day (the GitHub Action's extra game-day-style runs).
"""
import datetime
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_cfb import call, g, num  # noqa: E402  same API helper, retries, and error messages

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "web", "data", "cfb", "recruiting")
TEAMS = os.path.join(ROOT, "web", "data", "cfb", "teams.json")
KEEP_YEARS = 6  # classes listed on the page (older files are deleted)


def first_wed(year, month):
    d = datetime.date(year, month, 1)
    return d + datetime.timedelta(days=(2 - d.weekday()) % 7)


def signing_days(cls):
    """(early start, early end, national signing day) for a class year, by the NCAA rule in use since 2025:
    the early period is the first Wednesday of December to that Friday, the year before the class enrolls, and
    National Signing Day is the first Wednesday of February. The browser works these out the same way (cfbrecruit.js)."""
    es = first_wed(cls - 1, 12)
    return es, es + datetime.timedelta(days=2), first_wed(cls, 2)


def incoming(today):
    return today.year if today.month <= 2 else today.year + 1


def is_signing_day(today):
    cls = incoming(today)
    es, ee, nsd = signing_days(cls)
    return es <= today <= ee or today == nsd


def rating(v):
    try:
        return round(float(v), 4)
    except (TypeError, ValueError):
        return None


def load(path, default):
    try:
        with open(path) as fh:
            return json.load(fh)
    except (OSError, ValueError):
        return default


def build(year, key, calls, team_ids, today):
    raw = call(f"/recruiting/players?year={year}&classification=HighSchool", key, calls) or []
    old = {str(r[12] or r[1] + "|" + r[5]): r for r in load(os.path.join(OUT, f"{year}.json"), {}).get("players", [])}
    first = not old
    players = []
    for r in raw:
        name = g(r, "name", default="").strip()
        if not name:
            continue
        school = (g(r, "committedTo", "committed_to", default="") or "").strip()
        aid = str(g(r, "athleteId", "athlete_id", default="") or "")
        hs = (g(r, "school", default="") or "").strip()
        row = [g(r, "ranking"), name, g(r, "position", default="") or "", g(r, "stars", default=0) or 0, rating(g(r, "rating")),
               hs, (g(r, "city", default="") or "").strip(), g(r, "stateProvince", "state_province", default="") or "",
               team_ids.get(school, 0), school, num(g(r, "height")), num(g(r, "weight")), aid, None, None]
        prev = old.get(aid or name + "|" + hs)
        if prev:
            row[13], row[14] = prev[13], prev[14]
            if school and school != prev[9]:
                row[13] = today.isoformat()
                row[14] = prev[9] or None  # a flip keeps the school they left
            elif not school:
                row[13] = row[14] = None  # decommitted
        elif school and not first:
            row[13] = today.isoformat()  # new to the list and already committed
        players.append(row)
    players.sort(key=lambda r: (r[0] is None, r[0] or 0, -(r[4] or 0), r[1]))
    teams = []
    for r in call(f"/recruiting/teams?year={year}", key, calls) or []:
        school = g(r, "team", default="")
        teams.append([g(r, "rank"), team_ids.get(school, 0), school, num(g(r, "points"))])
    teams.sort(key=lambda r: (r[0] is None, r[0] or 0))
    return {"year": year, "built": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d %H:%M UTC"), "players": players, "teams": teams}


def main():
    args = sys.argv[1:]
    signing_only = "--signing-only" in args
    years = [int(a) for a in args if a.isdigit()]
    key = os.environ.get("CFBD_API_KEY", "").strip()
    if not key:
        print("CFBD_API_KEY is not set: skipping college recruiting.")
        return
    et = datetime.timezone(datetime.timedelta(hours=-5))
    today = datetime.datetime.now(et).date()
    if signing_only and not is_signing_day(today):
        print(f"{today} is not a signing day: nothing to do.")
        return
    cur = incoming(today)
    os.makedirs(OUT, exist_ok=True)
    team_ids = {t["school"]: t["id"] for t in load(TEAMS, [])}
    want = years or [cur, cur - 1] + [y for y in range(cur - KEEP_YEARS + 1, cur - 1) if not os.path.exists(os.path.join(OUT, f"{y}.json"))]
    calls = []
    for y in want:
        data = build(y, key, calls, team_ids, today)
        if not data["players"] and not data["teams"]:
            print(f"class of {y}: nothing from CollegeFootballData yet, kept the old file")
            continue
        with open(os.path.join(OUT, f"{y}.json"), "w") as fh:
            json.dump(data, fh, separators=(",", ":"))
        committed = sum(1 for r in data["players"] if r[9])
        print(f"class of {y}: {len(data['players'])} recruits ({committed} committed), {len(data['teams'])} team classes")
    keep = [y for y in range(cur - KEEP_YEARS + 1, cur + 1) if os.path.exists(os.path.join(OUT, f"{y}.json"))]
    for f in os.listdir(OUT):
        if f[:4].isdigit() and int(f[:4]) not in keep:
            os.remove(os.path.join(OUT, f))
    es, ee, nsd = signing_days(cur)
    idx = {"years": sorted(keep, reverse=True), "cur": cur, "built": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
           "early": [es.isoformat(), ee.isoformat()], "nsd": nsd.isoformat(), "calls": len(calls), "source": "CollegeFootballData.com (247Sports Composite)"}
    with open(os.path.join(OUT, "index.json"), "w") as fh:
        json.dump(idx, fh, separators=(",", ":"))
    print(f"recruiting: classes {idx['years']}, {len(calls)} calls")


if __name__ == "__main__":
    main()
