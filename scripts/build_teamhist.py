#!/usr/bin/env python3
"""Every season since 1999 for each NFL team, for the main team page (web/teamhist.js, #t-<team>).

  python3 scripts/build_teamhist.py

Reads web/data/meta.json (the current season), raw/games.csv (nfldata results; downloaded if missing),
web/data/history/box/*.json (every player's line in every game of the finished seasons, from
build_history.py), and, for this season, raw/stats_player_week.csv and raw/stats_team_week.csv
(fetch_data.sh). Runs in the daily refresh.

Team efficiency for finished seasons never changes, so it's kept in data/team_seasons.json. A finished season
that isn't there yet is downloaded once from nflverse's stats_team_week_<season>.csv.

Writes web/data/teamhist/<TEAM>.json, one per current team (Oakland counts as Las Vegas, and so on):
  first, last   seasons covered; last is the current one, and done says whether its Super Bowl has been played
  s     one object per season, oldest first: y, id (that season's abbreviation), w l t pf pa, pw pl (playoff wins and
        losses), po ("SB" won it, "SBL" lost it, CON DIV WC = the round it lost in, IN = still playing, "" = none), hc (head coaches), qb (most-used starter),
        oe de (EPA per play, offense and allowed), or dr (ranks), yo ya (yards a game), pr (pass rate), to (turnover margin)
  split {name: [w, l, t]} regular season: home, away, one (one-score games), big (17+ points), div, ot, fav, dog
  wk    each week of the regular season, all seasons together: [week, w, l, t, points scored a game, points allowed,
        offense EPA per play, EPA per play allowed, pass rate], each the average of that week's games
  qb    starting QBs: [id, name, w, l, t, first, last], regular season, most starts first
  hc    head coaches: [name, w, l, t, playoff w, playoff l, first, last], most games first
  lead  {stat: [[id, name, position, total, games, first, last]]} regular-season totals with this team, top 5
  year  {stat: [[id, name, position, total, season]]} best single seasons with this team, top 5
  game  {stat: [[id, name, position, total, game id, opponent, "r" or "p"]]} best single games, playoffs included, top 5
  best, worst   biggest wins and losses, playoffs included: [game id, home?, opponent, points, allowed, "r" or "p"], top 5
"""
import csv
import glob
import json
import os
import urllib.request
from collections import Counter, defaultdict

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
RAW = os.path.join(ROOT, "raw")
DATA = os.path.join(ROOT, "web", "data")
BOX = os.path.join(DATA, "history", "box")
OUT = os.path.join(DATA, "teamhist")
KEPT = os.path.join(ROOT, "data", "team_seasons.json")
GAMES_URL = "https://raw.githubusercontent.com/nflverse/nfldata/master/data/games.csv"
TEAM_URL = "https://github.com/nflverse/nflverse-data/releases/download/stats_team/stats_team_week_{}.csv"
FIRST = 1999
FR = {"SD": "LAC", "OAK": "LV", "STL": "LA"}  # old abbreviations are filed under today's team


def fr(t):
    return FR.get(t, t)


# The leaderboards: key -> the box score columns that add up to it
STATS = {
    "passing_yards": ["passing_yards"], "passing_tds": ["passing_tds"], "rushing_yards": ["rushing_yards"], "rushing_tds": ["rushing_tds"],
    "receptions": ["receptions"], "receiving_yards": ["receiving_yards"], "receiving_tds": ["receiving_tds"],
    "td": ["rushing_tds", "receiving_tds"], "tackles": ["def_tackles_solo", "def_tackle_assists"], "def_sacks": ["def_sacks"],
    "def_interceptions": ["def_interceptions"], "fg_made": ["fg_made"], "ppr": ["fantasy_points_ppr"],
}


def num(x):
    try:
        return float(x)
    except (TypeError, ValueError):
        return 0.0


def tidy(x, d=1):
    x = round(x, d)
    return int(x) if x == int(x) else x


def load(path):
    with open(path) as f:
        return json.load(f)


def dump(path, d):
    with open(path, "w") as f:
        json.dump(d, f, separators=(",", ":"), ensure_ascii=False)


def rows(path):
    with open(path, newline="") as f:
        return list(csv.DictReader(f))


def team_season(week_rows):
    """{team: efficiency for one regular season} from nflverse's team stats by week. "wk" has each game's: {week: [oe, de, pr]}."""
    reg = [r for r in week_rows if r["season_type"] == "REG"]
    own, opp, weeks = defaultdict(Counter), defaultdict(Counter), defaultdict(dict)
    for r in reg:
        v = {"plays": num(r["attempts"]) + num(r["sacks_suffered"]) + num(r["carries"]), "epa": num(r["passing_epa"]) + num(r["rushing_epa"]),
             "pass": num(r["attempts"]) + num(r["sacks_suffered"]), "yds": num(r["passing_yards"]) + num(r["rushing_yards"]),
             "to": num(r["passing_interceptions"]) + num(r["fumbles_lost_total"]), "g": 1}
        own[fr(r["team"])].update(v)
        opp[fr(r["opponent_team"])].update(v)
        for t, side in ((fr(r["team"]), 0), (fr(r["opponent_team"]), 1)):
            weeks[t].setdefault(str(int(r["week"])), [None] * 3)[side] = round(v["epa"] / (v["plays"] or 1), 3)
        weeks[fr(r["team"])][str(int(r["week"]))][2] = round(v["pass"] / (v["plays"] or 1), 3)
    out = {}
    for t, o in own.items():
        d = opp[t]
        out[t] = {"oe": round(o["epa"] / (o["plays"] or 1), 3), "de": round(d["epa"] / (d["plays"] or 1), 3), "yo": round(o["yds"] / o["g"], 1),
                  "ya": round(d["yds"] / (d["g"] or 1), 1), "pr": round(o["pass"] / (o["plays"] or 1), 3), "to": int(d["to"] - o["to"]),
                  "wk": weeks[t]}
    for key, rank, rev in (("oe", "or", True), ("de", "dr", False)):
        for i, t in enumerate(sorted(out, key=lambda t: out[t][key], reverse=rev)):
            out[t][rank] = i + 1
    return out


def efficiency(cur):
    """{season: {team: efficiency}}: kept seasons, any finished one that's missing, and this season's."""
    kept = load(KEPT) if os.path.exists(KEPT) else {}
    missing = [y for y in range(FIRST, cur) if not all("wk" in t for t in kept.get(str(y), {"": {}}).values())]
    for y in missing:
        with urllib.request.urlopen(TEAM_URL.format(y), timeout=120) as r:
            kept[str(y)] = team_season(csv.DictReader(r.read().decode().splitlines()))
    if missing:
        dump(KEPT, dict(sorted(kept.items())))
    now = os.path.join(RAW, "stats_team_week.csv")
    live = team_season(r for r in rows(now) if r["season"] == str(cur)) if os.path.exists(now) else {}
    for t in load(os.path.join(DATA, "teams.json")):         # ties rank the same way as on the season page
        if t["id"] in live and (t["offEpa"], t["defEpa"]) == (live[t["id"]]["oe"], live[t["id"]]["de"]):
            live[t["id"]].update({"or": t["offEpaRank"], "dr": t["defEpaRank"]})
    return {**{int(y): v for y, v in kept.items() if int(y) < cur}, cur: live}


def player_games(cur, kind):
    """Every player line since 1999: (season, game id, team, player id, name, position, {stat: total})."""
    for path in sorted(glob.glob(os.path.join(BOX, "*.json"))):
        d = load(path)
        if d["season"] >= cur:
            continue
        idx = {c: i for i, c in enumerate(d["cols"])}
        want = {k: [idx[c] for c in cols] for k, cols in STATS.items()}
        for gid, lines in d["g"].items():
            for pid, name, pos, team, sparse in lines:
                v = dict(zip(sparse[::2], sparse[1::2]))
                yield d["season"], gid, fr(team), pid, name, pos, {k: sum(v.get(i, 0) for i in ii) for k, ii in want.items()}
    now = os.path.join(RAW, "stats_player_week.csv")
    if not os.path.exists(now):
        return
    for r in rows(now):
        if r["season"] == str(cur) and r["player_id"] and r["player_display_name"] and r.get("game_id") in kind:
            yield cur, r["game_id"], fr(r["team"]), r["player_id"], r["player_display_name"], r["position"], {k: sum(num(r.get(c)) for c in cols) for k, cols in STATS.items()}


def main():
    cur = load(os.path.join(DATA, "meta.json"))["season"]
    path = os.path.join(RAW, "games.csv")
    if not os.path.exists(path):
        os.makedirs(RAW, exist_ok=True)
        urllib.request.urlretrieve(GAMES_URL, path)
    games = [g for g in rows(path) if FIRST <= int(g["season"]) <= cur and g["result"] != ""]
    games.sort(key=lambda g: (int(g["season"]), g["gameday"], g["gametime"]))
    kind = {g["game_id"]: "r" if g["game_type"] == "REG" else "p" for g in games}
    done = any(g["game_type"] == "SB" and int(g["season"]) == cur for g in games)
    eff = efficiency(cur)

    seasons = defaultdict(dict)                             # team -> season -> row
    split = defaultdict(lambda: defaultdict(lambda: [0, 0, 0]))
    qbs, coaches = defaultdict(dict), defaultdict(dict)
    blow = defaultdict(list)
    by_week = defaultdict(dict)                             # team -> week -> [w, l, t, points, points allowed]
    used = defaultdict(lambda: (Counter(), Counter()))      # (team, season) -> games by coach, starts by QB
    for g in games:
        y, k, sp = int(g["season"]), kind[g["game_id"]], num(g["spread_line"])
        for side, other, sign in (("home", "away", 1), ("away", "home", -1)):
            t, opp = fr(g[side + "_team"]), g[other + "_team"]
            a, b = int(num(g[side + "_score"])), int(num(g[other + "_score"]))
            i = 0 if a > b else 1 if a < b else 2
            s = seasons[t].setdefault(y, {"y": y, "id": g[side + "_team"], "w": 0, "l": 0, "t": 0, "pf": 0, "pa": 0, "pw": 0, "pl": 0, "po": ""})
            coach, qid, qname = g[side + "_coach"], g[side + "_qb_id"], g[side + "_qb_name"]
            blow[t].append([g["game_id"], int(side == "home"), opp, a, b, k])
            if coach:
                c = coaches[t].setdefault(coach, [coach, 0, 0, 0, 0, 0, y, y])
                c[7] = y
                c[1 + i if k == "r" else 4 + i] += 1        # playoff games can't tie
            if k == "p":
                s["pw" if i == 0 else "pl"] += 1
                s["po"] = {"SB": "SB"}.get(g["game_type"], "IN") if i == 0 else {"SB": "SBL"}.get(g["game_type"], g["game_type"])
                continue
            s["wlt"[i]] += 1
            wk = by_week[t].setdefault(int(g["week"]), [0] * 5)
            wk[i] += 1
            wk[3] += a
            wk[4] += b
            s["pf"] += a
            s["pa"] += b
            if coach:
                used[t, y][0][coach] += 1
            if qid and qname:
                q = qbs[t].setdefault(qid, [qid, qname, 0, 0, 0, y, y])
                q[2 + i] += 1
                q[6] = y
                used[t, y][1][qid] += 1
            tags = [side] if g["location"] != "Neutral" else []
            tags += ["one"] if abs(a - b) <= 8 else ["big"] if abs(a - b) >= 17 else []
            tags += ["div"] if g["div_game"] == "1" else []
            tags += ["ot"] if g["overtime"] == "1" else []
            tags += ["fav" if sp * sign > 0 else "dog"] if sp else []
            for tag in tags:
                split[t][tag][i] += 1

    names, ids = {}, defaultdict(Counter)
    career, year, best_game = defaultdict(Counter), defaultdict(Counter), defaultdict(list)
    played = defaultdict(lambda: [0, 9999, 0])              # (team, player) -> games, first and last season
    opp_of = {g["game_id"]: (g["home_team"], g["away_team"]) for g in games}
    for y, gid, t, pid, name, pos, v in player_games(cur, kind):
        if gid not in kind:
            continue
        names[pid] = name
        ids[pid][pos] += 1
        reg = kind[gid] == "r"
        if reg:
            p = played[t, pid]
            p[0] += 1
            p[1], p[2] = min(p[1], y), max(p[2], y)
        for key, x in v.items():
            if x <= 0:
                continue
            if reg:
                career[t, key][pid] += x
                year[t, key][pid, y] += x
            h, a = opp_of[gid]
            best_game[t, key].append((x, gid, pid, a if fr(h) == t else h))
    pos_of = {pid: c.most_common(1)[0][0] for pid, c in ids.items()}

    os.makedirs(OUT, exist_ok=True)
    for t, by in sorted(seasons.items()):
        out = []
        for y in sorted(by):
            hc, qb = used[t, y]
            top = qb.most_common(1)[0][0] if qb else None
            out.append({**by[y], "hc": [c for c, _ in hc.most_common()], "qb": [top, qbs[t][top][1]] if top else None, **{k: v for k, v in eff.get(y, {}).get(t, {}).items() if k != "wk"}})
        weeks = defaultdict(list)
        for y in by:
            for n, v in eff.get(y, {}).get(t, {}).get("wk", {}).items():
                if None not in v:
                    weeks[int(n)].append(v)
        games_best = {}
        for key in STATS:
            top = sorted(best_game[t, key], key=lambda r: (-r[0], r[1]))[:5]
            games_best[key] = [[pid, names[pid], pos_of[pid], tidy(x), gid, opp, kind[gid]] for x, gid, pid, opp in top]
        margin = sorted(blow[t], key=lambda r: (r[4] - r[3], -r[3]))
        dump(os.path.join(OUT, f"{t}.json"), {
            "team": t, "first": FIRST, "last": cur, "done": done, "s": out, "split": split[t],
            "wk": [[n, *r[:3], *(round(x / sum(r[:3]), 1) for x in r[3:]), *(round(sum(x) / len(weeks[n]), 3) for x in zip(*weeks[n]))] for n, r in sorted(by_week[t].items()) if weeks[n]],
            "qb": sorted(qbs[t].values(), key=lambda q: (-sum(q[2:5]), -q[6])),
            "hc": sorted(coaches[t].values(), key=lambda c: (-sum(c[1:6]), -c[7])),
            "lead": {key: [[pid, names[pid], pos_of[pid], tidy(x), *played[t, pid]] for pid, x in career[t, key].most_common(5)] for key in STATS},
            "year": {key: [[pid, names[pid], pos_of[pid], tidy(x), y] for (pid, y), x in year[t, key].most_common(5)] for key in STATS},
            "game": games_best,
            "best": [r for r in margin[:5] if r[3] > r[4]], "worst": [r for r in margin[::-1][:5] if r[3] < r[4]]})
    print(f"teamhist: {len(seasons)} teams, {FIRST} to {cur}, {len(games)} games, {len(names)} players")


if __name__ == "__main__":
    main()
