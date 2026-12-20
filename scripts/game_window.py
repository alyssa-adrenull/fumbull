#!/usr/bin/env python3
"""Exit 0 if an NFL game is in progress or just finished (kickoff - 15 min to kickoff + 5 h),
else exit 1. Usage: game_window.py games.csv   (nflverse nfldata schedule; times are US Eastern)."""
import csv, sys, datetime
from zoneinfo import ZoneInfo

now = datetime.datetime.now(datetime.timezone.utc)
et = ZoneInfo("America/New_York")
with open(sys.argv[1], newline="") as f:
    for g in csv.DictReader(f):
        if not g["gameday"] or not g["gametime"]:
            continue
        try:
            ko = datetime.datetime.fromisoformat(f"{g['gameday']}T{g['gametime']}").replace(tzinfo=et)
        except ValueError:
            continue
        if ko - datetime.timedelta(minutes=15) <= now <= ko + datetime.timedelta(hours=5):
            print(f"live window: {g['game_id']}", file=sys.stderr)  # stderr: the workflow reads stdout as yes/no
            sys.exit(0)
sys.exit(1)
