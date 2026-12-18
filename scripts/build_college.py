"""College stat lines for today's NFL players -> web/data/college.json.

Source: CollegeFootballData.com API (https://collegefootballdata.com), which needs a free API key.
Set CFBD_API_KEY in the environment (the GitHub Action reads it from the repository secret of the
same name). Without a key this script prints a notice and exits without changing anything.

One request per college season (GET /stats/player/season?year=Y&seasonType=both), so a full run
from 2012 is about 15 requests, well inside the free tier (1,000 a month). Rows are matched to
NFL players by name and school, falling back to a unique name in the seasons before the draft.
Only players with a stat this NFL season are kept, as part of their player pages; the raw
responses are not published.

Usage: CFBD_API_KEY=... python3 scripts/build_college.py [first_year]
"""
import datetime
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
from collections import defaultdict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "web", "data")
API = "https://api.collegefootballdata.com"
CATS = {  # category -> stat types kept, in display order
    "passing": ["COMPLETIONS", "ATT", "YDS", "TD", "INT"],
    "rushing": ["CAR", "YDS", "TD"],
    "receiving": ["REC", "YDS", "TD"],
    "defensive": ["TOT", "SOLO", "TFL", "SACKS", "PD", "TD"],
    "interceptions": ["INT", "YDS", "TD"],
    "kicking": ["FGM", "FGA", "XPM", "XPA", "LONG"],
    "punting": ["NO", "YDS", "LONG"],
}
SCHOOL = {  # nflverse college name -> CFBD team name, where they differ
    "Miami (FL)": "Miami", "Miami": "Miami", "Mississippi": "Ole Miss", "Louisiana State": "LSU", "Southern California": "USC",
    "Central Florida": "UCF", "Brigham Young": "BYU", "Texas Christian": "TCU", "Southern Methodist": "SMU",
    "Alabama-Birmingham": "UAB", "Nevada-Las Vegas": "UNLV", "Texas-San Antonio": "UTSA", "Texas-El Paso": "UTEP",
    "North Carolina State": "NC State", "Massachusetts": "UMass", "Connecticut": "UConn", "Miami (OH)": "Miami (OH)",
    "Florida International": "Florida International", "Louisiana-Lafayette": "Louisiana", "Louisiana-Monroe": "UL Monroe",
    "Hawaii": "Hawai'i", "San Jose State": "San José State", "Southern Mississippi": "Southern Miss", "Middle Tennessee State": "Middle Tennessee",
}


def norm(name):
    n = name.lower().replace("’", "'")
    n = re.sub(r"\b(jr|sr|ii|iii|iv|v)\b\.?", "", n)
    return re.sub(r"[^a-z]", "", n)


def school(s):
    s = (s or "").strip()
    return norm(SCHOOL.get(s, s).replace("State", "St").replace("St.", "St"))


def fetch(year, key):
    url = f"{API}/stats/player/season?year={year}&seasonType=both"
    req = urllib.request.Request(url, headers={"Authorization": f"Bearer {key}", "Accept": "application/json", "User-Agent": "fumbull-build"})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code == 401:
                sys.exit("CollegeFootballData said 401: the API key is missing, wrong, or expired.")
            if e.code == 429 or e.code >= 500:
                time.sleep(10 * (attempt + 1))
                continue
            raise
    raise RuntimeError(f"gave up on {year}")


def main():
    key = os.environ.get("CFBD_API_KEY", "").strip()
    if not key:
        print("CFBD_API_KEY is not set: skipping college stats (web/data/college.json unchanged).")
        return
    now = datetime.date.today()
    last = now.year - 1 if now.month < 8 else now.year  # the newest college season with games
    first = int(sys.argv[1]) if len(sys.argv) > 1 else 2012

    players = [p for p in json.load(open(os.path.join(DATA, "stats.json"))) if p.get("id")]
    bio = json.load(open(os.path.join(DATA, "bio.json"))) if os.path.exists(os.path.join(DATA, "bio.json")) else {}

    # season -> player id -> {"name", "team", "pos", cats}
    rows = defaultdict(lambda: defaultdict(lambda: {"cats": defaultdict(dict)}))
    for year in range(first, last + 1):
        data = fetch(year, key)
        print(f"{year}: {len(data)} rows")
        for r in data:
            cat, st = r.get("category"), r.get("statType")
            if cat not in CATS or st not in CATS[cat]:
                continue
            e = rows[year][r["playerId"]]
            e.update(name=r["player"], team=r["team"], pos=r.get("position"))
            try:
                v = float(r["stat"])
                e["cats"][cat][st] = int(v) if v.is_integer() else v
            except (TypeError, ValueError):
                pass
        time.sleep(1)

    # index CFBD players by normalised name
    by_name = defaultdict(set)
    info = {}
    for year, ps in rows.items():
        for pid, e in ps.items():
            by_name[norm(e["name"])].add(pid)
            info.setdefault(pid, set()).add(school(e["team"]))

    out = {}
    for p in players:
        cands = by_name.get(norm(p["name"]), set())
        if not cands:
            continue
        schools = {school(c) for c in (p.get("college") or "").split(";") if c.strip()}
        b = bio.get(p["id"], {})
        nfl_year = (b.get("dr") or [b.get("cyr")])[0]
        match = [c for c in cands if info[c] & schools] if schools else []
        if len(match) != 1:
            match = list(cands) if len(cands) == 1 else []
        if not match:
            continue
        pid = match[0]
        seasons = []
        for year in sorted(rows):
            if nfl_year and year >= nfl_year:
                continue
            e = rows[year].get(pid)
            if e and e["cats"]:
                seasons.append([year, e["team"], {c: {k: v for k, v in s.items()} for c, s in e["cats"].items()}])
        if seasons:
            out[p["id"]] = seasons

    doc = {"source": "CollegeFootballData.com", "built": now.isoformat(), "first": first, "last": last, "cats": CATS, "players": out}
    with open(os.path.join(DATA, "college.json"), "w") as fh:
        json.dump(doc, fh, separators=(",", ":"), sort_keys=True)
    print(f"college.json: {len(out)} of {len(players)} players matched")


if __name__ == "__main__":
    main()
