"""The plays that moved fantasy scores, for Watch the tape in Fumbull's fantasy leagues (web/leagues.js).

One file per week, from nflverse play by play in the daily refresh:
  web/data/bigplays/<season>-<week>.json   {game id: [[quarter, clock, what happened, {player id: {stat: value}}]]}

Stats have the names in accounts/fumbull_accounts.py's BB_PTS, because every league picks its own points. Defenses are
"DEF-<team>", as in bestball_points.py. A play is kept if it was worth at least KEEP points, up or down, to anyone by the usual
scoring. Points for points allowed belong to a whole game, so they aren't here. Files stay in git, so finished leagues still open.
Weeks 1 to 17 only: fantasy leagues end there.
Usage: python3 scripts/build_bigplays.py [season]   (after build_data.py)
Standard library only.
"""
import json
import os
import re
import sys
from collections import defaultdict

from pbp import f, plays_in

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA, RAW = os.path.join(ROOT, "web", "data"), os.path.join(ROOT, "raw")
OUT, KEEP, LAST = os.path.join(DATA, "bigplays"), 3, 17
USUAL = {"pyd": 0.04, "ptd": 4, "int": -2, "ryd": 0.1, "rtd": 6, "rec": 1, "reyd": 0.1, "retd": 6, "sttd": 6, "two": 2, "fl": -2, "fg": 3, "fg40": 4,
         "fg50": 5, "fgmiss": -1, "xp": 1, "xpmiss": -1, "dsk": 1, "dint": 2, "fr": 2, "sfty": 2, "blk": 2, "dtd": 6}


def short(name):
    """J.Allen -> J. Allen"""
    return re.sub(r"\.(?=\S)", ". ", name or "", count=1)


def credit(r):
    """{player id: {stat: value}} for one play."""
    out = defaultdict(lambda: defaultdict(float))
    if r["play_type"] == "no_play" or not r["posteam"]:
        return {}
    yes, off, de = (lambda k: r[k] == "1"), r["posteam"], "DEF-" + r["defteam"]

    def add(who, stat, n=1):
        if who and n:
            out[who][stat] += n
    passer, runner, catcher = r["passer_player_id"], r["rusher_player_id"], r["receiver_player_id"]
    if yes("two_point_attempt"):
        if r["two_point_conv_result"] == "success":
            for who in ((passer, catcher) if passer else (runner,)):
                add(who, "two")
        return out
    score = r["td_player_id"] if yes("touchdown") else ""
    kick = r["play_type"] in ("kickoff", "punt", "field_goal", "extra_point")
    if yes("complete_pass"):
        add(passer, "pyd", f(r["passing_yards"]))
        add(catcher, "rec")
        add(catcher, "reyd", f(r["receiving_yards"]))
        add(r["lateral_receiver_player_id"], "reyd", f(r["lateral_receiving_yards"]))
        if yes("pass_touchdown"):
            add(passer, "ptd")
            add(score, "retd")
    if runner and not kick:
        add(runner, "ryd", f(r["rushing_yards"]))
        add(r["lateral_rusher_player_id"], "ryd", f(r["lateral_rushing_yards"]))
        if yes("rush_touchdown"):
            add(score, "rtd")
    if yes("interception"):
        add(passer, "int")
        add(de, "dint")
    if yes("sack"):
        add(de, "dsk")
    if yes("safety"):
        add(de, "sfty")
    if yes("fumble_lost") and r["fumbled_1_team"] and r["fumble_recovery_1_team"] != r["fumbled_1_team"]:
        add(r["fumbled_1_player_id"], "fl")
        add("DEF-" + r["fumble_recovery_1_team"], "fr")
    if yes("field_goal_attempt"):
        if r["field_goal_result"] == "made":
            far = f(r["kick_distance"])
            add(r["kicker_player_id"], "fg50" if far >= 50 else "fg40" if far >= 40 else "fg")
        elif r["field_goal_result"] == "missed":  # a blocked kick isn't a miss in nflverse's stats
            add(r["kicker_player_id"], "fgmiss")
    if yes("extra_point_attempt"):
        add(r["kicker_player_id"], {"good": "xp", "failed": "xpmiss"}.get(r["extra_point_result"], "xp"), r["extra_point_result"] != "blocked")
    if r["field_goal_result"] == "blocked" or yes("punt_blocked"):
        add(de, "blk")
    if score and (kick or r["td_team"] != off):
        add("DEF-" + r["td_team"], "dtd")
        if kick and score in (r["punt_returner_player_id"], r["kickoff_returner_player_id"]):
            add(score, "sttd")
    return out


def says(r):
    """The play in a few plain words."""
    yes, yds = (lambda k: r[k] == "1"), int(f(r["yards_gained"]))
    qb, run, wr, kick = (short(r[k + "_player_name"]) for k in ("passer", "rusher", "receiver", "kicker"))
    back = yes("touchdown") and r["td_team"] != r["posteam"]
    end = f", returned by {r['td_team']} for a touchdown" if back else ""
    if r["play_type"] in ("kickoff", "punt"):
        who = short(r["kickoff_returner_player_name"] or r["punt_returner_player_name"])
        far = int(f(r["return_yards"]))
        if yes("punt_blocked"):
            return f"{r['defteam']} blocked a punt" + (" and scored" if yes("touchdown") else "")
        if yes("touchdown") and r["td_player_id"] in (r["kickoff_returner_player_id"], r["punt_returner_player_id"]) and who:
            return f"{who}'s {f'{far}-yard ' if far > 0 else ''}{'kickoff' if r['play_type'] == 'kickoff' else 'punt'} return touchdown"
        return f"{short(r['fumbled_1_player_name'])} lost a fumble on a return" + (f", and {r['td_team']} scored" if yes("touchdown") else "") if yes("fumble_lost") else f"{r['td_team'] or r['defteam']} special teams play"
    if yes("field_goal_attempt"):
        far = int(f(r["kick_distance"]))
        return f"{kick}'s {far}-yard field goal" if r["field_goal_result"] == "made" else f"{kick}'s {far}-yard field goal was blocked{end}" if r["field_goal_result"] == "blocked" else f"{kick} missed from {far} yards{end}"
    if yes("extra_point_attempt"):
        return f"{kick}'s extra point" + (" was blocked" if r["extra_point_result"] == "blocked" else "")
    if yes("interception"):
        return f"{qb} intercepted by {short(r['interception_player_name'])}{end}"
    lost = f", then {short(r['fumbled_1_player_name'])} lost the ball{end}" if yes("fumble_lost") else end
    if yes("safety"):
        return f"{r['defteam']} safety"
    if yes("sack"):
        return f"{qb} sacked{lost}"
    if yes("complete_pass"):
        return f"{qb} to {wr} for {'an' if re.match(r'(8|11$|18$)', str(yds)) else 'a'} {yds}-yard touchdown" if yes("pass_touchdown") else f"{qb} to {wr} for {yds} yards{lost}"
    if run:
        return f"{run}'s {yds}-yard touchdown run" if yes("rush_touchdown") else f"{run} ran for {yds} yard{'' if yds == 1 else 's'}{lost}"
    return f"{short(r['fumbled_1_player_name']) or r['posteam']} lost a fumble{end}"


def build(plays):
    """{week: {game id: [plays, in order]}}"""
    rows, out = defaultdict(list), defaultdict(dict)
    for r in plays:
        if r["season_type"] == "REG" and int(r["week"]) <= LAST:
            rows[int(r["week"]), r["game_id"]].append(r)
    for (wk, gid), xs in rows.items():
        keep = []
        for r in sorted(xs, key=lambda r: (f(r.get("order_sequence")), f(r["play_id"]))):
            got = {who: {k: round(v, 1) if v % 1 else int(v) for k, v in s.items()} for who, s in credit(r).items()}
            if any(abs(sum(USUAL[k] * v for k, v in s.items())) >= KEEP for s in got.values()):
                keep.append([int(f(r["qtr"])), r["time"], says(r), got])
        out[wk][gid] = keep
    return out


def main():
    with open(os.path.join(DATA, "meta.json"), encoding="utf-8") as fh:
        season = int(sys.argv[1] if len(sys.argv) > 1 else json.load(fh)["season"])
    os.makedirs(OUT, exist_ok=True)
    weeks = build(plays_in(os.path.join(RAW, "pbp.csv.gz")))
    for wk, games in weeks.items():
        with open(os.path.join(OUT, f"{season}-{wk:02d}.json"), "w", encoding="utf-8") as fh:
            json.dump(games, fh, separators=(",", ":"), ensure_ascii=False)
    print(f"big plays: {sum(len(p) for g in weeks.values() for p in g.values())} in {len(weeks)} weeks of {season}")


if __name__ == "__main__":
    main()
