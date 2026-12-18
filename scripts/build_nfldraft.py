"""NFL Draft picks as they happen -> web/data/nfldraft.json, from CollegeFootballData.com's /draft/picks.

Run by .github/workflows/nfl-draft.yml every 10 minutes during the draft (and by hand). One call per run.
Needs CFBD_API_KEY. Writes {"year", "updated", "picks": [[overall, round, pick in round, NFL team, name, position,
college, CFBD college player id]]}. The NFL team is the nflverse abbreviation.
"""
import datetime
import json
import os
import sys
import urllib.request

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
OUT = os.path.join(ROOT, "web", "data", "nfldraft.json")
API = "https://api.collegefootballdata.com"
# CFBD uses full team names for NFL teams
NFL = {"Arizona": "ARI", "Atlanta": "ATL", "Baltimore": "BAL", "Buffalo": "BUF", "Carolina": "CAR", "Chicago": "CHI", "Cincinnati": "CIN",
       "Cleveland": "CLE", "Dallas": "DAL", "Denver": "DEN", "Detroit": "DET", "Green Bay": "GB", "Houston": "HOU", "Indianapolis": "IND",
       "Jacksonville": "JAX", "Kansas City": "KC", "Las Vegas": "LV", "Los Angeles Chargers": "LAC", "Los Angeles Rams": "LA",
       "Miami": "MIA", "Minnesota": "MIN", "New England": "NE", "New Orleans": "NO", "New York Giants": "NYG", "New York Jets": "NYJ",
       "Philadelphia": "PHI", "Pittsburgh": "PIT", "San Francisco": "SF", "Seattle": "SEA", "Tampa Bay": "TB", "Tennessee": "TEN", "Washington": "WAS"}


def team(name):
    name = name or ""
    for k in sorted(NFL, key=len, reverse=True):
        if name.startswith(k):
            return NFL[k]
    return name[:3].upper()


def main():
    key = os.environ.get("CFBD_API_KEY")
    if not key:
        sys.exit("CFBD_API_KEY is not set")
    year = int(sys.argv[1]) if len(sys.argv) > 1 else datetime.date.today().year
    req = urllib.request.Request(f"{API}/draft/picks?year={year}", headers={"Authorization": f"Bearer {key}", "Accept": "application/json", "User-Agent": "fumbull-build"})
    with urllib.request.urlopen(req, timeout=60) as r:
        rows = json.load(r)
    picks = sorted(([p.get("overall"), p.get("round"), p.get("pick"), team(p.get("nflTeam")), p.get("name"), p.get("position"),
                     p.get("collegeTeam"), p.get("collegeAthleteId")] for p in rows if p.get("overall")), key=lambda x: x[0])
    out = {"year": year, "updated": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%MZ"), "picks": picks}
    with open(OUT, "w") as f:
        json.dump(out, f, separators=(",", ":"))
    print(f"nfldraft.json: {year}, {len(picks)} picks")


if __name__ == "__main__":
    main()
