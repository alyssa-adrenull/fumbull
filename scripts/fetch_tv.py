"""National TV channel for every regular-season game, from ESPN's public scoreboard -> web/data/tv.json.

  {"2026_15_CHI_BUF": "NBC", ...}   keyed by nflverse game id (season_week_away_home)

Used by the schedule and matchup pages (scripts/build_schedule.py, build_matchups.py). The feed is unofficial
and undocumented, so this never fails the build: a week that doesn't answer keeps what the file already had.
Usage: python3 scripts/fetch_tv.py [season]
"""
import json
import sys
import urllib.request
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "web" / "data" / "tv.json"
# site.api.espn.com answers 403 to some cloud hosts; site.web.api.espn.com serves the same JSON
ESPN = ["https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard",
        "https://site.web.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard"]
ABBR = {"LAR": "LA", "WSH": "WAS", "JAC": "JAX", "LVR": "LV", "OAK": "LV", "SD": "LAC", "STL": "LA"}


def week(season, wk):
    for base in ESPN:
        try:
            req = urllib.request.Request(f"{base}?dates={season}&seasontype=2&week={wk}", headers={"User-Agent": "fumbull-schedule/1"})
            with urllib.request.urlopen(req, timeout=15) as r:
                return json.load(r)
        except Exception as ex:
            print(f"ESPN week {wk}: {ex}", file=sys.stderr)
    return None


def main():
    season = int(sys.argv[1]) if len(sys.argv) > 1 else 2026
    try:
        tv = json.loads(OUT.read_text())
    except Exception:
        tv = {}
    n = 0
    for wk in range(1, 19):
        body = week(season, wk)
        for ev in (body or {}).get("events") or []:
            try:
                comp = (ev.get("competitions") or [{}])[0]
                side = {c.get("homeAway"): ABBR.get(c["team"]["abbreviation"], c["team"]["abbreviation"]) for c in comp.get("competitors") or []}
                names = [x for b in comp.get("broadcasts") or [] if b.get("market") in ("national", None) for x in b.get("names") or []]
                if "home" in side and "away" in side and names:
                    tv[f"{season}_{wk:02d}_{side['away']}_{side['home']}"] = ", ".join(dict.fromkeys(names))[:40]
                    n += 1
            except Exception as ex:
                print(f"ESPN week {wk}: skipped an event ({ex})", file=sys.stderr)
    OUT.write_text(json.dumps(dict(sorted(tv.items())), separators=(",", ":")) + "\n")
    print(f"TV channels: {n} games read, {len(tv)} in {OUT.name}", file=sys.stderr)


if __name__ == "__main__":
    main()
