"""Player birthdays: who was born on each calendar date, for the home page's "Birthdays today" card.

Reads raw/players.csv (nflverse, birth dates), web/data/stats.json (this season's players, from build_data.py)
and web/data/history/ (career pages since 1999, from build_history.py). Writes web/data/birthdays/<MM>.json,
one file a month: {"MM-DD": [[id, name, pos, team, born "YYYY-MM-DD", current 1 | 0, first season, last season], ...]}, best known first,
at most 12 current and 8 former players a date. Current players link to /#p-<id>, former ones to /#c-<id>.
Players with no stats since 1999 are left out, since Fumbull has no page for them. Run daily after build_data.py.

Also writes web/data/zodiac-teams.json for the team page's zodiac pie charts: {"TEAM": [[id, name, pos, unit, born], ...]},
every player with a stat or a snap for that team this season (stats.json), unit "o" offense, "d" defense or "s" special teams.
"""
import csv
import glob
import json
import os
from collections import defaultdict

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
RAW = os.path.join(ROOT, "raw")
DATA = os.path.join(ROOT, "web", "data")
OUT = os.path.join(DATA, "birthdays")
CUR_MAX, OLD_MAX = 12, 8


UNIT = {"QB": "o", "RB": "o", "WR": "o", "TE": "o", "OL": "o", "DL": "d", "LB": "d", "DB": "d", "K": "s", "P": "s", "LS": "s"}


def team_signs():
    with open(os.path.join(DATA, "stats.json")) as f:
        cur = json.load(f)
    teams = defaultdict(list)
    for p in cur:
        u = UNIT.get(p.get("grp"))
        if u and p.get("team") and len(p.get("born") or "") >= 10:
            teams[p["team"]].append([p["id"], p["name"], p["pos"], u, p["born"][:10]])
    for v in teams.values():
        v.sort(key=lambda r: (r[3], r[1]))
    with open(os.path.join(DATA, "zodiac-teams.json"), "w") as f:
        json.dump(dict(sorted(teams.items())), f, separators=(",", ":"))
    print(f"zodiac-teams: {sum(len(v) for v in teams.values())} players on {len(teams)} teams")


def main():
    team_signs()
    with open(os.path.join(RAW, "players.csv"), newline="") as f:
        born = {r["gsis_id"]: r["birth_date"][:10] for r in csv.DictReader(f) if r["gsis_id"] and len(r["birth_date"]) >= 10}
    with open(os.path.join(DATA, "stats.json")) as f:
        cur = {p["id"]: p for p in json.load(f)}
    with open(os.path.join(DATA, "meta.json")) as f:
        season = int(json.load(f)["season"])

    # how well known a player is: games since 1999, plus fantasy points and big defensive plays
    score, info = defaultdict(float), {}
    hist = os.path.join(DATA, "history")
    if os.path.exists(os.path.join(hist, "index.json")):
        with open(os.path.join(hist, "index.json")) as f:
            for pid, name, pos, first, last, team, ppr in json.load(f)["players"]:
                info[pid] = (name, pos, team, first, last)
                score[pid] += 0.25 * (ppr or 0)
        for path in glob.glob(os.path.join(hist, "careers", "*.json")):
            with open(path) as f:
                shard = json.load(f)
            ix = {c: i + 2 for i, c in enumerate(shard["cols"])}
            for pid, c in shard["players"].items():
                for s in c["s"] + c["p"]:
                    score[pid] += s[ix["games"]] + 3 * s[ix["def_sacks"]] + 5 * s[ix["def_interceptions"]] \
                        + 0.15 * (s[ix["def_tackles_solo"]] + s[ix["def_tackle_assists"]])
    for pid, p in cur.items():
        score[pid] += len(p["wk"])

    days = defaultdict(lambda: ([], []))
    for pid, b in born.items():
        if pid in cur:
            p = cur[pid]
            first = info[pid][3] if pid in info else season
            days[b[5:]][0].append((score[pid], [pid, p["name"], p["pos"], p["team"], b, 1, first, season]))
        elif pid in info:
            name, pos, team, first, last = info[pid]
            days[b[5:]][1].append((score[pid], [pid, name, pos, team, b, 0, first, last]))

    months = defaultdict(dict)
    for md, (now, old) in sorted(days.items()):
        now.sort(key=lambda x: -x[0])
        old.sort(key=lambda x: -x[0])
        months[md[:2]][md] = [r for _, r in now[:CUR_MAX]] + [r for _, r in old[:OLD_MAX]]
    os.makedirs(OUT, exist_ok=True)
    for m, v in months.items():
        with open(os.path.join(OUT, f"{m}.json"), "w") as f:
            json.dump(v, f, separators=(",", ":"))
    print(f"birthdays: {sum(len(v) for v in months.values())} dates, {len(cur)} current players")


if __name__ == "__main__":
    main()
