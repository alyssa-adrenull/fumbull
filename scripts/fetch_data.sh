#!/usr/bin/env bash
# Downloads the raw nflverse files the app is built from into ./raw
# Usage: scripts/fetch_data.sh [season]   (default 2026)
set -euo pipefail
SEASON="${1:-2026}"
RAW="$(dirname "$0")/../raw"
mkdir -p "$RAW"
BASE="https://github.com/nflverse/nflverse-data/releases/download"
# a busy server, a timeout, or a refused connection gets a few more tries; a 404 fails right away
get() { echo "-> $2"; curl -fsSL --retry 5 --retry-connrefused -o "$RAW/$2" "$1"; }
get "$BASE/stats_player/stats_player_week_${SEASON}.csv" "stats_player_week.csv"
get "$BASE/stats_team/stats_team_week_${SEASON}.csv"     "stats_team_week.csv"
get "$BASE/injuries/injuries_${SEASON}.csv"              "injuries.csv"
get "$BASE/snap_counts/snap_counts_${SEASON}.csv"        "snap_counts.csv"
get "$BASE/players/players.csv"                          "players.csv"
get "$BASE/rosters/roster_${SEASON}.csv"                "roster.csv"
get "$BASE/weekly_rosters/roster_weekly_${SEASON}.csv"  "roster_weekly.csv"
get "$BASE/rosters/roster_$((SEASON + 1)).csv"          "roster_next.csv" || echo "   (no rosters for next season yet; best ball drafts use this season's)"
get "$BASE/pbp/play_by_play_${SEASON}.csv.gz"            "pbp.csv.gz"
get "$BASE/draft_picks/draft_picks.csv"                  "draft_picks.csv"
get "$BASE/depth_charts/depth_charts_${SEASON}.csv"     "depth_charts.csv" || echo "   (no depth charts yet; the news feed skips them)"
get "$BASE/combine/combine.csv"                          "combine.csv"
get "$BASE/ftn_charting/ftn_charting_${SEASON}.csv"     "ftn.csv" || echo "   (no FTN charting yet; the passing page skips on-target rates)"
get "https://raw.githubusercontent.com/nflverse/nfldata/master/data/games.csv" "games.csv"
echo "Done. Now run: python3 scripts/build_data.py $SEASON"
