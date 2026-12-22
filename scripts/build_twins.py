#!/usr/bin/env python3
"""Season twins: a fingerprint of how every team since 1999 played, so the site can find the seasons most alike
-> web/data/twins.json. Used by web/twins.js (#twins, and a card on team pages).

  python3 scripts/build_twins.py     a few seconds, no downloads

Reads what the other builds already made: web/data/teamseasons/<year>.json and history/season-<year>.json for finished
seasons, teams.json and needs.json for this one, and raw/games.csv for head coaches. Regular season only.

  f      [[id, group (off, def, sty), label, 1 if higher is better, -1 if lower is, 0 if neither]]
  t      [[season, team (today's code), code that season, w, l, t, points for, against, playoff result ("" if missed, null
           if the season isn't over), head coach (most games), quarterback (most throws), next season's w, l, t (null until it's over),
           next season's playoff result, [each feature as hundredths of a standard deviation from that season's average,
           null where nflverse has no data]]]
  names  {"<season>-<team>": what the team was called, if not today's name}
  now    this season, if its teams are in the list (from MIN_GAMES games on); wk is the last week in it
Each feature is compared with the same season's other teams, so 1999 and today can be compared fairly.
"""
import csv
import json
import os
import statistics
from collections import Counter

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
DATA = os.path.join(ROOT, "web", "data")
FR = {"OAK": "LV", "SD": "LAC", "STL": "LA"}
MIN_GAMES = 4  # before this a season is too short to say how a team plays

# id, label, value from a side's totals (o) and the games played (g)
SIDE = [
    ("pass", "Passing EPA per dropback", lambda o, g: o["passing_epa"] / (o["attempts"] + o["sacks_suffered"])),
    ("rush", "Rushing EPA per carry", lambda o, g: o["rushing_epa"] / o["carries"]),
    ("succ", "Success rate", lambda o, g: o["pbp_succ"] / o["pbp_plays"]),
    ("expl", "Explosive plays", lambda o, g: o["pbp_expl"] / o["pbp_plays"]),
    ("third", "Third downs converted", lambda o, g: o["pbp_3rd_conv"] / o["pbp_3rd"]),
    ("sack", "Sack rate", lambda o, g: o["sacks_suffered"] / (o["attempts"] + o["sacks_suffered"])),
    ("give", "Turnover rate", lambda o, g: (o["passing_interceptions"] + o["fumbles_lost_total"]) / o["pbp_plays"]),
]
STYLE = [
    ("early", "Passes on early downs", lambda o, g: o["pbp_early_pass"] / o["pbp_early"]),
    ("proe", "Pass rate over expected", lambda o, g: o["pbp_db"] / o["pbp_plays"] - o["pbp_xpass"] / o["pbp_xpass_n"]),
    ("air", "Air yards per throw", lambda o, g: o["passing_air_yards"] / o["attempts"]),
    ("pace", "Plays per game", lambda o, g: o["pbp_plays"] / g),
    ("go", "Fourth downs gone for per game", lambda o, g: o["pbp_4th"] / g),
]
BAD = {"sack", "give"}  # fewer is better for an offense
FEATS = ([("o_" + k, "off", lab, -1 if k in BAD else 1) for k, lab, _ in SIDE]
         + [("d_" + k, "def", lab, 1 if k in BAD else -1) for k, lab, _ in SIDE]  # what their opponents did
         + [("s_" + k, "sty", lab, 0) for k, lab, _ in STYLE])


def load(*path):
    with open(os.path.join(DATA, *path), encoding="utf-8") as f:
        return json.load(f)


def features(own, opp, g):
    """Each feature's value, in FEATS order; None when the season's data doesn't have it."""
    out = []
    for side, fs in ((own, SIDE), (opp, SIDE), (own, STYLE)):
        for _, _, fn in fs:
            try:
                out.append(fn(side, g))
            except (KeyError, ZeroDivisionError):
                out.append(None)
    return out


def scale(rows):
    """{team: values} -> {team: hundredths of a standard deviation from the season's average}."""
    cols = list(zip(*rows.values()))
    ms = [(statistics.mean(c), statistics.pstdev(c)) if None not in c else None for c in cols]
    return {t: [round((v - m[0]) / m[1] * 100) if m and m[1] else None for v, m in zip(vs, ms)] for t, vs in rows.items()}


def coaches():
    """{(season, team): the head coach for most of its regular season games}."""
    n = {}
    with open(os.path.join(ROOT, "raw", "games.csv"), newline="", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            if r["game_type"] == "REG" and r["result"] not in ("", "NA"):
                for side in ("home", "away"):
                    t = r[side + "_team"]
                    n.setdefault((int(r["season"]), FR.get(t, t)), Counter())[r[side + "_coach"]] += 1
    return {k: c.most_common(1)[0][0] for k, c in n.items()}


def main():
    coach = coaches()
    done = [s["season"] for s in load("history", "seasons.json")["seasons"]]
    today, names = {t["id"]: t["name"] for t in load("teams.json")}, {}
    end, out = {}, []  # end: (season, team) -> its record and playoff result
    for y in sorted(done):
        for t in load("history", f"season-{y}.json")["teams"]:
            end[y, t["fr"]] = (t["w"], t["l"], t["t"], t["po"] or "", t["pf"], t["pa"], t["id"])
            if t["name"] != today[t["fr"]]:
                names[f"{y}-{t['fr']}"] = t["name"]

    def add(y, rows, qb, info):
        for t, z in sorted(scale(rows).items()):
            w, l, ti, po, pf, pa, code = info(t)
            nx = end.get((y + 1, t))
            out.append([y, t, code, w, l, ti, pf, pa, po, coach.get((y, t), ""), qb.get(t, ""), *(nx[:3] if nx else (None, None, None)), nx[3] if nx else None, z])

    for y in sorted(done):
        path = os.path.join(DATA, "teamseasons", f"{y}.json")
        if not os.path.exists(path):
            print(f"twins: teamseasons/{y}.json isn't built yet, skipped")
            continue
        s = load("teamseasons", f"{y}.json")
        rows = {t: features(dict(zip(s["keys"], x["own"])), dict(zip(s["keys"], x["opp"])), x["gp"]) for t, x in s["t"].items()}
        add(y, rows, {t: n["lead"]["QB"][1] for t, n in s["needs"]["teams"].items() if "QB" in n["lead"]}, lambda t: end[y, t])  # noqa: B023

    meta, now = load("meta.json"), None
    y, teams = meta["season"], load("teams.json")
    if y not in done and min(t["gp"] for t in teams) >= MIN_GAMES:
        now = {"season": y, "wk": meta["lastWeek"]}
        # totals that are zero are left out of teams.json
        zero = {k: 0 for k in ("passing_interceptions", "fumbles_lost_total", "sacks_suffered", "pbp_4th", "pbp_expl", "pbp_3rd_conv")}
        rows = {t["id"]: features({**zero, **t["tot"]}, {**zero, **t["opp"]}, t["gp"]) for t in teams}
        lead = {t: n.get("lead", {}).get("QB") for t, n in load("needs.json")["teams"].items()}
        by = {t["id"]: t for t in teams}
        add(y, rows, {t: q[1] for t, q in lead.items() if q}, lambda t: (by[t]["w"], by[t]["l"], by[t]["t"], None, by[t]["pf"], by[t]["pa"], t))

    dst = os.path.join(DATA, "twins.json")
    with open(dst, "w", encoding="utf-8") as f:
        json.dump({"f": FEATS, "t": out, "names": names, "now": now}, f, separators=(",", ":"), ensure_ascii=False)
    print(f"twins: {len(out)} team seasons, {os.path.getsize(dst) // 1024} KB")


if __name__ == "__main__":
    main()
