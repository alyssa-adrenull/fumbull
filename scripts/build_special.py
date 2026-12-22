#!/usr/bin/env python3
"""Special teams for every team, one file a season: web/data/special/<year>.json, and index.json with each team's total and rank in every season.
Used by web/special.js (#special, #special-<team>, and a card on team pages).

  python3 scripts/build_special.py             this season (raw/pbp.csv.gz), and any finished season without a file
  python3 scripts/build_special.py --all       every season since 1999 (about 3 minutes, plus 450 MB of downloads)
  python3 scripts/build_special.py 2011 2024   just these

Reads raw/players.csv for full names.
From nflverse play by play, regular season only. Value is in points above an average team that season, in six parts:
  fg   field goals: 3 x (made - expected), where expected comes from a curve of make rate by distance fitted to every kick that season
  xp   extra points: made - that season's make rate
  pu   punts, ko kickoffs, pr punt returns, kr kickoff returns: expected points added, less the season's average for that kind of play
  bl   field goals and extra points they blocked: the points each kick was expected to be worth, less the average per game
Row formats are in TEAM, KICKER, PUNTER, RETURNER, and PLAY below. Field goals are split at 30, 40, 50, and 60 yards.
"""
import csv
import json
import math
import os
import sys
import urllib.request
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pbp import f, plays_in  # noqa: E402

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
RAW, OUT = os.path.join(ROOT, "raw"), os.path.join(ROOT, "web", "data", "special")
URL = "https://github.com/nflverse/nflverse-data/releases/download/pbp/play_by_play_{}.csv.gz"
FIRST = 1999
FR = {"OAK": "LV", "SD": "LAC", "STL": "LA", "SL": "LA", "ARZ": "ARI", "BLT": "BAL", "CLV": "CLE", "HST": "HOU", "JAC": "JAX"}
KINDS = ("punt", "kickoff", "field_goal", "extra_point")
PARTS = ["fg", "xp", "pu", "ko", "pr", "kr", "bl"]
FG = [k + str(i) for i in range(5) for k in ("m", "a")]  # made and tried under 30, 30s, 40s, 50s, 60+
RET = ["prn", "pry", "prl", "prt", "krn", "kry", "krl", "krt"]  # punt then kickoff returns: number, yards, longest, touchdowns
TEAM = (["g", *("v_" + p for p in PARTS), *FG, "fgx", "fgl", "xpm", "xpa",  # fgx expected makes, fgl longest
         "pn", "py", "pnet", "p20", "ptb", "prr", "pry_a", "prt_a",  # punts, yards, net yards, inside 20, touchbacks; returns, yards, TDs allowed
         "kn", "ktb", "krn_a", "kry_a", "krt_a", "ost", "osn", "dst", "dsn",  # kickoffs, touchbacks, returns allowed; where opponents (os) and they (ds) started after a kickoff: yard line sum, count
         *RET, "pfc",  # and punts they fair caught
         "bfg", "bxp", "bpu", "xfg", "xxp", "xpu",  # kicks they blocked (b) and had blocked (x)
         "td", "tda", "ona", "onr"])  # touchdowns by the kicking and return units, and allowed; onside kicks tried and recovered
# page: 1 if the player has a career page
KICKER = ["id", "name", "page", "team", "v", *FG, "fgx", "fgl", "xpm", "xpa"]
PUNTER = ["id", "name", "page", "team", "v", "pn", "py", "pnet", "p20", "ptb", "xpu", "ply"]  # ply longest
RETURNER = ["id", "name", "page", "team", "v", *RET]
PLAY = ["kind", "td", "week", "game", "team", "opp", "id", "name", "page", "yards"]  # kind: PR, KR, BP, BF, BX (blocked punt, field goal, extra point), FG (a field goal run back), OT


def fr(t):
    return FR.get(t, t)


def curve(kicks):
    """(a, b) for make chance = 1 / (1 + e^-(a + b x)), x = (yards - 40) / 10, by Newton's method. kicks: [(yards, made)]."""
    a = b = 0.0
    for _ in range(25):
        ga = gb = haa = hab = hbb = 0.0
        for d, y in kicks:
            x = (d - 40) / 10
            p = 1 / (1 + math.exp(-(a + b * x)))
            w = p * (1 - p)
            ga += y - p
            gb += (y - p) * x
            haa += w
            hab += w * x
            hbb += w * x * x
        det = haa * hbb - hab * hab
        da, db = (hbb * ga - hab * gb) / det, (haa * gb - hab * ga) / det
        a, b = a + da, b + db
        if abs(da) + abs(db) < 1e-9:
            break
    return a, b


def start_line(s, team):
    """'SD 30' -> yards from that team's own goal line."""
    side, _, yd = s.strip().rpartition(" ")
    if not yd.isdigit():
        return None
    return int(yd) if fr(side) == team or yd == "50" else 100 - int(yd)


def names():
    """{player id: full name}; play by play only has initials."""
    with open(os.path.join(RAW, "players.csv"), newline="", encoding="utf-8") as fh:
        return {r["gsis_id"]: r["display_name"] for r in csv.DictReader(fh) if r["gsis_id"]}


def pages():
    """Ids of players with a career page (#c-<id>)."""
    with open(os.path.join(ROOT, "web", "data", "history", "index.json"), encoding="utf-8") as fh:
        return {p[0] for p in json.load(fh)["players"]}


def build(y, path):
    games, rows = defaultdict(set), []
    for r in plays_in(path):
        if r["season_type"] != "REG" or not r["posteam"]:
            continue
        for t in (r["home_team"], r["away_team"]):
            games[fr(t)].add(r["game_id"])
        if r["play_type"] in KINDS:
            rows.append(r)
    if not rows:
        return None
    fgs = [(f(r["kick_distance"]), r["field_goal_result"] == "made") for r in rows if r["play_type"] == "field_goal"]
    a, b = curve(fgs)
    exp = lambda d: 1 / (1 + math.exp(-(a + b * (d - 40) / 10)))  # noqa: E731
    xps = [r["extra_point_result"] == "good" for r in rows if r["play_type"] == "extra_point"]
    xp_rate = sum(xps) / len(xps)
    epa = {k: [f(r["epa"]) for r in rows if r["play_type"] == k and r["epa"] not in ("", "NA")] for k in ("punt", "kickoff")}
    avg = {k: sum(v) / len(v) for k, v in epa.items()}

    known = pages()
    T = {t: defaultdict(float, g=len(g)) for t, g in games.items()}
    K, P, R, plays = {}, {}, {}, []

    def who(d, pid, name, team):
        p = d.setdefault(pid, defaultdict(float))
        p.update(id=pid, name=name, team=team)  # last team that season
        return p

    for r in rows:
        kind, pos, opp = r["play_type"], fr(r["posteam"]), fr(r["defteam"])
        us, them = T[pos], T[opp]
        dist, td = f(r["kick_distance"]), fr(r["td_team"]) if r["touchdown"] == "1" else ""
        note = None  # a big play: kind, team
        if kind == "field_goal":
            i = min(4, max(0, int(dist // 10) - 2))
            made, x, blk = r["field_goal_result"] == "made", exp(dist), r["field_goal_result"] == "blocked"
            v = 3 * (made - x)
            for o in (us, who(K, r["kicker_player_id"], r["kicker_player_name"], pos)):
                o[f"a{i}"] += 1
                o[f"m{i}"] += made
                o["fgx"] += x
                o["fgl"] = max(o["fgl"], dist if made else 0)
            us["v_fg"] += v
            K[r["kicker_player_id"]]["v"] += v
            if blk:
                us["xfg"] += 1
                them["bfg"] += 1
                them["v_bl"] += 3 * x
                note = "BF", opp
            elif td == opp:
                note = "FG", opp
        elif kind == "extra_point":
            made, blk = r["extra_point_result"] == "good", r["extra_point_result"] == "blocked"
            v = made - xp_rate
            for o in (us, who(K, r["kicker_player_id"], r["kicker_player_name"], pos)) if r["kicker_player_id"] else (us,):
                o["xpa"] += 1
                o["xpm"] += made
            us["v_xp"] += v
            if r["kicker_player_id"]:
                K[r["kicker_player_id"]]["v"] += v
            if blk:
                us["xxp"] += 1
                them["bxp"] += 1
                them["v_bl"] += xp_rate
                note = "BX", opp
        else:
            # the kicking team is on offense for a punt and on defense for a kickoff
            punt = kind == "punt"
            kt, rt = (pos, opp) if punt else (opp, pos)
            kick, ret = T[kt], T[rt]
            v = (f(r["epa"]) - avg[kind]) if r["epa"] not in ("", "NA") else 0
            v = v if punt else -v  # as the kicking team sees it
            kick["v_pu" if punt else "v_ko"] += v
            ret["v_pr" if punt else "v_kr"] -= v
            blk, tb = r["punt_blocked"] == "1", r["touchback"] == "1"
            back = r["punt_returner_player_id" if punt else "kickoff_returner_player_id"]
            fair = r["punt_fair_catch" if punt else "kickoff_fair_catch"] == "1"
            yds = f(r["return_yards"])
            pre = "pr" if punt else "kr"
            returned = bool(back) and not (fair or tb or blk) and r["punt_downed"] != "1" and r["punt_out_of_bounds"] != "1"
            if returned:
                scored = td == rt and r["return_touchdown"] == "1"
                for o in (ret, who(R, back, r[("punt" if punt else "kickoff") + "_returner_player_name"], rt)):
                    o[pre + "n"] += 1
                    o[pre + "y"] += yds
                    o[pre + "l"] = max(o[pre + "l"], yds)
                    o[pre + "t"] += scored
                R[back]["v"] -= v
                for k, x in zip(("prr", "pry_a", "prt_a") if punt else ("krn_a", "kry_a", "krt_a"), (1, yds, scored)):
                    kick[k] += x
                if scored:
                    note = pre.upper(), rt
            if punt:
                net = 0 if blk else dist - yds - (20 if tb else 0)
                for o in (kick, who(P, r["punter_player_id"], r["punter_player_name"], kt)):
                    o["pn"] += 1
                    o["py"] += dist
                    o["pnet"] += net
                    o["p20"] += r["punt_inside_twenty"] == "1"
                    o["ptb"] += tb
                    o["xpu"] += blk
                P[r["punter_player_id"]]["v"] += v
                P[r["punter_player_id"]]["ply"] = max(P[r["punter_player_id"]]["ply"], dist)
                ret["pfc"] += fair
                ret["bpu"] += blk
                if blk:
                    note = "BP", opp
            else:
                onside = "onside" in r["desc"].lower() or r["own_kickoff_recovery"] == "1"
                kick["kn"] += 1
                kick["ktb"] += tb
                if onside:
                    kick["ona"] += 1
                    kick["onr"] += r["own_kickoff_recovery"] == "1"
                at = start_line(r["drive_start_yard_line"], rt) if r["drive_start_yard_line"] else None
                if at is not None and not onside and not td:
                    kick["ost"] += at
                    kick["osn"] += 1
                    ret["dst"] += at
                    ret["dsn"] += 1
        if td and (td != pos or kind in ("punt", "kickoff")):
            T[td]["td"] += 1
            T[opp if td == pos else pos]["tda"] += 1
            note = note or ("OT", td)
        if note:
            k, t = note
            scored = td == t
            blocked = k in ("BP", "BF", "BX")
            pid, name = (r["blocked_player_id"], r["blocked_player_name"]) if blocked else (r["td_player_id"], r["td_player_name"])
            plays.append([k, int(scored), int(r["week"]), r["game_id"], t, opp if t == pos else pos, pid, name, int(pid in known), int(yds if k in ("PR", "KR") else dist if k != "OT" else 0)])

    per = sum(o["v_bl"] for o in T.values()) / sum(o["g"] for o in T.values())
    for o in T.values():
        o["v_bl"] -= per * o["g"]
    full = names()
    for o in (*K.values(), *P.values(), *R.values()):
        o["name"], o["page"] = full.get(o["id"]) or o["name"], o["id"] in known

    def pack(o, keys):
        return [round(v, 1) if k.startswith("v") or k == "fgx" else int(v) if isinstance(v, (int, float)) else v for k, v in ((k, o[k]) for k in keys)]

    for x in plays:
        x[7] = full.get(x[6]) or x[7]
    out = {"season": y, "wk": max(int(r["week"]) for r in rows), "xp": round(xp_rate, 3), "fg": [round(a, 3), round(b, 3)],
           "team": TEAM, "kicker": KICKER, "punter": PUNTER, "returner": RETURNER, "play": PLAY,
           "t": {t: pack(o, TEAM) for t, o in sorted(T.items())},
           "k": [pack(o, KICKER) for o in sorted(K.values(), key=lambda o: -o["v"]) if o["id"]],
           "p": [pack(o, PUNTER) for o in sorted(P.values(), key=lambda o: -o["v"]) if o["id"]],
           "r": [pack(o, RETURNER) for o in sorted(R.values(), key=lambda o: -o["v"]) if o["id"]],
           "big": plays}
    os.makedirs(OUT, exist_ok=True)
    dst = os.path.join(OUT, f"{y}.json")
    with open(dst, "w", encoding="utf-8") as fh:
        json.dump(out, fh, separators=(",", ":"), ensure_ascii=False)
    return f"special {y}: {len(T)} teams, {len(plays)} big plays, {os.path.getsize(dst) // 1024} KB"


def past_path(y):
    """A finished season's play by play, downloaded once. Also used by build_analytics.py."""
    path = os.path.join(RAW, "past", f"play_by_play_{y}.csv.gz")
    if not os.path.exists(path):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        urllib.request.urlretrieve(URL.format(y), path + ".part")
        os.replace(path + ".part", path)
    return path


def past(y):
    return build(y, past_path(y))


def main():
    with open(os.path.join(ROOT, "web", "data", "history", "seasons.json")) as fh:
        done = [s["season"] for s in json.load(fh)["seasons"] if s["season"] >= FIRST]
    args = sys.argv[1:]
    want = done if "--all" in args else [int(x) for x in args] if args else [y for y in done if not os.path.exists(os.path.join(OUT, f"{y}.json"))]
    with ProcessPoolExecutor(min(3, os.cpu_count() or 1)) as pool:
        for line in pool.map(past, want):
            print(line, flush=True)
    now = os.path.join(RAW, "pbp.csv.gz")
    if os.path.exists(now):
        y = int(next(plays_in(now))["game_id"][:4])
        if y not in done:
            print(build(y, now) or f"special {y}: no kicks yet")
    years, by = sorted((int(x[:-5]) for x in os.listdir(OUT) if x[:-5].isdigit()), reverse=True), defaultdict(list)
    for y in years:
        with open(os.path.join(OUT, f"{y}.json"), encoding="utf-8") as fh:
            t = json.load(fh)["t"]
        tot = {k: round(sum(v[1:1 + len(PARTS)]), 1) for k, v in t.items()}
        for k, v in tot.items():
            by[k].append([y, v, 1 + sum(o > v for o in tot.values())])
    with open(os.path.join(OUT, "index.json"), "w") as fh:
        json.dump({"seasons": years, "t": dict(sorted(by.items()))}, fh, separators=(",", ":"))


if __name__ == "__main__":
    main()
