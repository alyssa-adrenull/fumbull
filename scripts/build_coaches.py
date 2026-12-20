"""Head coach pages: every head coach's record since 1999, season by season and in the situations fans argue about.

  python3 scripts/build_coaches.py      raw/games.csv (nfldata schedules and results, with each team's head coach)
                                         -> web/data/coaches.json

Coaches go by the name nfldata lists for each game, so an interim coach gets his own games and a coach who
moves teams keeps one record. Only games since 1999 are in nfldata, so long careers that started earlier
are counted from 1999 (the page says so).

Output: {"built", "cur": season, "from": 1999,
         "c": {name: {"s": [[season, team, w, l, t, pf, pa, ats w, ats l, ats push, po w, po l, finish], ...],
                       "sp": {split: [w, l, t]}, "vs": [[opponent coach, w, l, t], ...] (top 12 by games),
                       "cur": team or null}}}
  finish: "" (no playoffs), "WC", "DIV", "CON", "SB" (lost in that round) or "Won SB".
  splits: one (one-score games), fav, dog (by the closing spread), home, road, div, dec (December and January),
          ot (overtime), after (the game after a loss), rest (after a bye or 10+ days off).
"""
import csv
import datetime as dt
import json
import os
import sys
from collections import defaultdict

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
WEB = os.path.join(ROOT, "web", "data")
FR = {"OAK": "LV", "SD": "LAC", "STL": "LA"}


def num(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def main():
    path = os.path.join(ROOT, "raw", "games.csv")
    if not os.path.exists(path):
        print("build_coaches: raw/games.csv missing, skipped")
        return 0
    games = [g for g in csv.DictReader(open(path)) if g["home_score"] not in ("", "NA") and g["home_coach"]]
    games.sort(key=lambda g: (g["gameday"], g["game_id"]))
    cur = max(int(g["season"]) for g in csv.DictReader(open(path)))
    teams = {t["id"]: t for t in json.load(open(os.path.join(WEB, "teams.json")))}

    seasons = defaultdict(lambda: [0] * 11)     # (coach, season, team) -> w l t pf pa atsw atsl atsp pow pol last round
    deep = {}                                    # (coach, season, team) -> deepest round reached / won
    sp = defaultdict(lambda: defaultdict(lambda: [0, 0, 0]))
    vs = defaultdict(lambda: defaultdict(lambda: [0, 0, 0]))
    last = {}                                    # (coach, team) -> (date, result) of the previous game
    latest = {}                                  # team -> (date, coach)
    for g in games:
        season, kind = int(g["season"]), g["game_type"]
        d = dt.date.fromisoformat(g["gameday"])
        hs, as_ = int(float(g["home_score"])), int(float(g["away_score"]))
        spread = num(g["spread_line"])  # home team favoured by this many
        div = g["div_game"] == "1"
        for side in ("home", "away"):
            other = "away" if side == "home" else "home"
            c, oc = g[f"{side}_coach"], g[f"{other}_coach"]
            team = FR.get(g[f"{side}_team"], g[f"{side}_team"])
            me, them = (hs, as_) if side == "home" else (as_, hs)
            res = 0 if me > them else 1 if me < them else 2
            if season == cur or kind == "REG":
                latest[team] = max(latest.get(team, (d, c)), (d, c))
            row = seasons[(c, season, team)]
            if kind == "REG":
                row[res] += 1
                row[3] += me
                row[4] += them
                if spread is not None:
                    line = spread if side == "home" else -spread  # my side's expected margin
                    cover = (me - them) - line
                    row[5 if cover > 0 else 6 if cover < 0 else 7] += 1
            else:
                row[8 if res == 0 else 9] += 1
                if kind == "SB" and res == 0:
                    deep[(c, season, team)] = "Won SB"
                elif res == 1:
                    deep[(c, season, team)] = kind  # the round they went out in
            s = sp[c]
            s["all" if kind == "REG" else "po"][res] += 1
            if abs(me - them) <= 8:
                s["one"][res] += 1
            if spread is not None and spread != 0:
                fav = spread > 0 if side == "home" else spread < 0
                s["fav" if fav else "dog"][res] += 1
            if g["location"] != "Neutral":
                s[side if side == "home" else "road"][res] += 1
            if div:
                s["div"][res] += 1
            if d.month in (12, 1) and kind == "REG":
                s["dec"][res] += 1
            if g["overtime"] == "1":
                s["ot"][res] += 1
            prev = last.get((c, team))
            if prev:
                if prev[1] == 1:
                    s["after"][res] += 1
                if 10 <= (d - prev[0]).days < 60:  # a bye or a long week, not the offseason
                    s["rest"][res] += 1
            last[(c, team)] = (d, res)
            if oc and oc != c:
                vs[c][oc][res] += 1

    out = {}
    for (c, season, team), r in sorted(seasons.items(), key=lambda x: (x[0][1], x[0][0])):
        o = out.setdefault(c, {"s": [], "sp": {}, "vs": [], "cur": None})
        o["s"].append([season, team, *r[:10], deep.get((c, season, team), "")])
    for team, (_d, c) in latest.items():
        if team in teams and c in out and any(s[0] == cur for s in out[c]["s"]):
            out[c]["cur"] = team
    for c, o in out.items():
        o["sp"] = {k: v for k, v in sp[c].items()}
        o["vs"] = sorted(([oc, *r] for oc, r in vs[c].items()), key=lambda x: -(x[1] + x[2] + x[3]))[:12]
    res = {"built": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d %H:%M UTC"), "cur": cur, "from": 1999, "c": out}
    with open(os.path.join(WEB, "coaches.json"), "w") as f:
        json.dump(res, f, separators=(",", ":"))
    print(f"coaches.json: {len(out)} coaches, {sum(1 for o in out.values() if o['cur'])} current")
    return 0


if __name__ == "__main__":
    sys.exit(main())
