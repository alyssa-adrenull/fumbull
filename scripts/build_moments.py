#!/usr/bin/env python3
"""Drama scores for every game (#greatest) and clutch ratings for every player (#clutch), from nflverse play by play.

  python3 scripts/build_moments.py          this season, from raw/pbp.csv.gz, and any finished season not built yet (daily refresh)
  python3 scripts/build_moments.py --all    every season since 1999 (yearly history build, about 2 minutes)

Both also need raw/games.csv and raw/players.csv.

Writes web/data/greatest/past.json (finished seasons) and now.json (this season):
  {"max": {part: cap}, "g": [[game id, away score, home score, kind, overtime, playoff bonus, [late, lead, comeback, finish],
                 lead changes, tying or go-ahead scores in the 4th quarter and overtime, biggest deficit the winner erased,
                 winner's lowest win chance %, late swing, biggest finish swing %, [quarter, clock, win chance moved %, play] or 0]]}
  kind: "" regular season, or WC/DIV/CON/SB. The drama score is the four parts added up (0 to 100) plus the playoff bonus.
  The play is the biggest swing of the 4th quarter or overtime, kept for games scoring PLAY_MIN or more.

Writes web/data/clutch/<season>.json, and career.json with every season added up:
  {"a": {group: rows}, "p": {group: rows}}   a: every game, p: playoffs only. group: QB, RB, WR, TE, K, DEF
  row  [player id, name, team, games, wins, losses, ties, plays, win probability added, EPA, successful plays,
        plays at other times, EPA at other times, *the group's stats (COLS)]
  career.json adds "base": {group: [average WPA per play, plays of average added, spread between players]} for the rating
  (web/moments.js) and "cols", and leaves out players with very few clutch plays (MIN_CAREER).
A clutch play is one snapped in the 4th quarter or overtime with the score within 8 points.
"""
import csv
import gzip
import json
import os
import sys
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pbp_hist  # noqa: E402

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
RAW = os.path.join(ROOT, "raw")
WEB = os.path.join(ROOT, "web", "data")
FIRST = 1999
FR = {"SD": "LAC", "OAK": "LV", "STL": "LA"}

# drama: part -> points it's worth at most
MAX = {"late": 40, "lead": 20, "back": 25, "end": 15}
LATE_CAP = 3.0      # summed win probability movement in the 4th quarter and overtime worth full marks
LEAD_CAP = 8        # lead changes, plus tying or go-ahead scores in the 4th quarter and overtime
DEFICIT_CAP = 24    # points the winner came back from
END_CAP = 0.6       # biggest single swing in the last two minutes or overtime
STAKES = {"SB": 15, "CON": 10, "DIV": 8, "WC": 6}
PLAY_MIN = 55

CLOSE = 8
GROUPS = ("QB", "RB", "WR", "TE", "K", "DEF")
COLS = {
    "QB": ("cmp", "att", "pyd", "ptd", "int", "ryd", "rtd", "gw"),
    "RB": ("car", "ryd", "rtd", "rec", "reyd", "retd"),
    "WR": ("tgt", "rec", "reyd", "retd"),
    "TE": ("tgt", "rec", "reyd", "retd"),
    "K": ("fgm", "fga", "xpm", "xpa", "gw"),
    "DEF": ("sk", "dint", "ff", "pd"),
}
MIN_CAREER = {"QB": 30, "RB": 20, "WR": 15, "TE": 15, "K": 10, "DEF": 10}  # fewer clutch plays than this and a career is left out of career.json
NEED = """game_id season_type order_sequence play_id qtr desc play_type posteam home_team away_team score_differential
 total_home_score total_away_score home_wp wpa epa success game_seconds_remaining quarter_seconds_remaining time fixed_drive fixed_drive_result
 qb_dropback passer_player_id rusher_player_id receiver_player_id qb_scramble complete_pass sack interception fumble_lost yards_gained
 passing_yards rushing_yards receiving_yards pass_touchdown rush_touchdown two_point_attempt field_goal_result extra_point_result kicker_player_id
 sack_player_id half_sack_1_player_id half_sack_2_player_id interception_player_id forced_fumble_player_1_player_id forced_fumble_player_1_team
 pass_defense_1_player_id pass_defense_2_player_id passer_id defteam""".split()


def f(v):
    try:
        x = float(v)
        return 0.0 if x != x else x
    except (TypeError, ValueError):
        return 0.0


def read_csv(name):
    with open(os.path.join(RAW, name), newline="") as fh:
        return list(csv.DictReader(fh))


def group_of(pos):
    if pos in ("QB", "RB", "WR", "TE", "K"):
        return pos
    if pos in ("FB", "HB"):
        return "RB"
    if pos in ("P", "PK"):
        return "K"
    return "DEF" if pos in ("DE", "DT", "NT", "DL", "LB", "ILB", "OLB", "MLB", "CB", "S", "FS", "SS", "DB", "SAF", "EDGE") else None


def season_plays(season, current):
    """{game id: [play, ...]} in the order they were run, each play a dict of the NEED columns."""
    games = defaultdict(list)
    with gzip.open(pbp_hist.path(season, current), "rt", newline="") as fh:
        rd = csv.reader(fh)
        head = next(rd)
        ix = [(k, head.index(k)) for k in NEED]
        for r in rd:
            p = {k: r[i] for k, i in ix}
            games[p["game_id"]].append(p)
    for rows in games.values():
        rows.sort(key=lambda p: (f(p["order_sequence"]), f(p["play_id"])))
    return games


def clock(t):
    """'09:42' and older files' ':05' as 9:42 and 0:05."""
    m, _, s = t.partition(":")
    return f"{int(m or 0)}:{s}"


def scores(rows):
    """Score after each play. Scores only go up, so a running maximum skips rows that carry a stale score."""
    h = a = 0
    for p in rows:
        h, a = max(h, int(f(p["total_home_score"]))), max(a, int(f(p["total_away_score"])))
        yield h, a


def drama(rows, g):
    """One game's row for greatest/*.json."""
    hs, as_ = int(float(g["home_score"])), int(float(g["away_score"]))
    end = 1.0 if hs > as_ else 0.0 if hs < as_ else 0.5
    # lead changes, late scores that tied it or changed who led, and the deepest hole
    lead = was = changes = late_scores = 0
    hole = {1: 0, -1: 0}  # biggest deficit of the home (1) and away (-1) team
    for p, (h, a) in zip(rows, scores(rows)):
        s = (h > a) - (h < a)
        if s and lead and s != lead:
            changes += 1
        if s != was and f(p["qtr"]) >= 4:
            late_scores += 1
        if s:
            lead = s
        was = s
        hole[1], hole[-1] = max(hole[1], a - h), max(hole[-1], h - a)
    # win probability before every play, then the result
    wp = [(p, f(p["home_wp"])) for p in rows if p["home_wp"] not in ("", "NA") and p["play_type"] not in ("", "NA")]
    if not wp:
        return None
    late = finish = 0.0
    top = None
    for i, (p, w) in enumerate(wp):
        nxt = wp[i + 1][1] if i + 1 < len(wp) else end
        d, q = abs(nxt - w), f(p["qtr"])
        if q < 4:
            continue
        late += d
        if (q > 4 or f(p["game_seconds_remaining"]) <= 120) and d > finish:
            finish = d
        if p["desc"] and p["play_type"] != "no_play" and (top is None or d > top[2]):
            top = [int(q), p["time"], d, p["desc"]]
    if end == 0.5:  # a tie: whichever team climbed out of more
        back, low = max(hole.values()), min(min(w for _, w in wp), 1 - max(w for _, w in wp))
    else:
        back, low = hole[1 if end else -1], min(w if end else 1 - w for _, w in wp)
    parts = [MAX["late"] * min(1, late / LATE_CAP), MAX["lead"] * min(1, (changes + late_scores) / LEAD_CAP),
             MAX["back"] * (min(1, back / DEFICIT_CAP) + max(0, 0.5 - low) / 0.5) / 2, MAX["end"] * min(1, finish / END_CAP)]
    kind = "" if g["game_type"] == "REG" else g["game_type"]
    keep = sum(parts) + STAKES.get(kind, 0) >= PLAY_MIN and top
    play = [top[0], clock(top[1]), round(top[2] * 100), top[3][:260]] if keep else 0
    return [g["game_id"], as_, hs, kind, 1 if g["overtime"] == "1" else 0, STAKES.get(kind, 0), [round(x, 1) for x in parts],
            changes, late_scores, back, round(low * 100, 1), round(late, 2), round(finish * 100), play]


def winner_play(rows, g):
    """Index of the play that put the winner ahead for good, when it came in the 4th quarter or overtime."""
    hs, as_ = float(g["home_score"]), float(g["away_score"])
    if hs == as_:
        return None
    won, was, at = 1 if hs > as_ else -1, 0, None
    for i, (h, a) in enumerate(scores(rows)):
        s = (h > a) - (h < a)
        if s == won and was != won:
            at = i
        was = s
    return at if at is not None and f(rows[at]["qtr"]) >= 4 else None


def clutch(rows, g, who, out):
    """Adds one game's plays to out[kind][player] = {stat: total}."""
    kinds = ("a",) if g["game_type"] == "REG" else ("a", "p")
    hs, as_ = float(g["home_score"]), float(g["away_score"])
    played = {}   # players with a clutch play -> their team

    def add(pid, team, on, wpa=0.0, epa=0.0, succ=0.0, n=1, **st):
        if not pid or pid == "NA" or pid not in who:
            return
        for k in kinds:
            s = out[k][pid]
            s["last"] = (g["gameday"], team)
            if not on:
                s["n0"] += n
                s["epa0"] += epa
                continue
            s["n"] += n
            s["wpa"] += wpa
            s["epa"] += epa
            s["succ"] += succ
            for c, v in st.items():
                s[c] += v
        if on:
            played[pid] = team

    for p in rows:
        pt = p["play_type"]
        if pt not in ("pass", "run", "field_goal", "extra_point"):
            continue
        on = f(p["qtr"]) >= 4 and p["score_differential"] not in ("", "NA") and abs(f(p["score_differential"])) <= CLOSE
        team, de = p["posteam"], p["defteam"]
        wpa, epa, succ, yds = f(p["wpa"]), f(p["epa"]), f(p["success"]), f(p["yards_gained"])
        two = p["two_point_attempt"] == "1"
        if pt in ("field_goal", "extra_point"):
            fg = pt == "field_goal"
            good = (p["field_goal_result"] == "made") if fg else (p["extra_point_result"] == "good")
            st = {"fga": 1, "fgm": int(good)} if fg else {"xpa": 1, "xpm": int(good)}
            add(p["kicker_player_id"], team, on, wpa, epa, int(good), **st)
            continue
        if p["qb_dropback"] == "1":
            scr = p["qb_scramble"] == "1"
            thrown = not scr and p["sack"] != "1" and not two
            qb = p["passer_player_id"] if p["passer_player_id"] not in ("", "NA") else p["rusher_player_id"] if scr else p["passer_id"]
            add(qb, team, on, wpa, epa, succ, att=int(thrown), cmp=int(thrown and p["complete_pass"] == "1"), pyd=0 if two else f(p["passing_yards"]),
                ptd=0 if two else f(p["pass_touchdown"]), int=0 if two else f(p["interception"]),
                ryd=yds if scr and not two else 0, rtd=f(p["rush_touchdown"]) if scr and not two else 0)
            if not scr:
                add(p["receiver_player_id"], team, on, wpa, epa, succ, tgt=int(not two), rec=int(p["complete_pass"] == "1" and not two),
                    reyd=0 if two else f(p["receiving_yards"]), retd=0 if two else f(p["pass_touchdown"]))
        else:
            add(p["rusher_player_id"], team, on, wpa, epa, succ, car=int(not two), ryd=0 if two else f(p["rushing_yards"]), rtd=0 if two else f(p["rush_touchdown"]))
        if on:  # defenders share the credit for a play they made
            made = defaultdict(lambda: defaultdict(float))
            if p["sack"] == "1":
                for c, v in (("sack_player_id", 1), ("half_sack_1_player_id", 0.5), ("half_sack_2_player_id", 0.5)):
                    made[p[c]]["sk"] += v
            if p["interception"] == "1":
                made[p["interception_player_id"]]["dint"] += 1
            if p["forced_fumble_player_1_team"] == de:
                made[p["forced_fumble_player_1_player_id"]]["ff"] += 1
            for c in ("pass_defense_1_player_id", "pass_defense_2_player_id"):
                made[p[c]]["pd"] += 1
            made = {k: v for k, v in made.items() if who.get(k, ("", ""))[1] == "DEF"}
            for pid, st in made.items():
                add(pid, de, on, -wpa / len(made), -epa / len(made), 1, **st)

    at = winner_play(rows, g)
    if at is not None:
        p = rows[at]
        off = p["home_team"] if hs > as_ else p["away_team"]
        if p["posteam"] == off and p["fixed_drive_result"] in ("Touchdown", "Field goal"):
            # the passer with the most throws on the drive, or the last one before it when the drive was all runs
            n, last = defaultdict(int), None
            for r in rows[:at + 1]:
                if r["posteam"] == off and r["qb_dropback"] == "1" and r["passer_player_id"] not in ("", "NA") and who.get(r["passer_player_id"], ("", ""))[1] == "QB":
                    last = r["passer_player_id"]
                    n[last] += r["fixed_drive"] == p["fixed_drive"]
            qb = max(n, key=n.get) if n and max(n.values()) else last
            kick = p["kicker_player_id"] if p["play_type"] == "field_goal" else None
            for pid in (qb, kick):
                for k in kinds if pid in who else ():
                    out[k][pid]["gw"] += 1
                    out[k][pid]["last"] = (g["gameday"], off)
                    played[pid] = off
    for pid, team in played.items():
        r = "t" if hs == as_ else "w" if (hs > as_) == (team == rows[0]["home_team"]) else "l"
        for k in kinds:
            out[k][pid][r] += 1


def do_season(args):
    season, current, games, who = args
    out = {"a": defaultdict(lambda: defaultdict(float)), "p": defaultdict(lambda: defaultdict(float))}
    rows = []
    for gid, plays in season_plays(season, current).items():
        g = games.get(gid)
        if not g:  # not final yet
            continue
        d = drama(plays, g)
        if d:
            rows.append(d)
        clutch(plays, g, who, out)
    res = {}
    for k, ps in out.items():
        res[k] = {pid: {c: v for c, v in s.items()} for pid, s in ps.items() if s["n"]}
    print(f"moments {season}: {len(rows)} games, {len(res['a'])} players with a clutch play", flush=True)
    return season, sorted(rows, key=lambda r: r[0]), res


def tidy(x, d=0):
    x = round(x, d)
    return int(x) if x == int(x) else x


def pack(ps, who, least=None):
    by = {g: [] for g in GROUPS}
    for pid, s in ps.items():
        name, grp = who[pid]
        get = lambda c: s.get(c, 0)  # noqa: B023
        if least and get("n") < least[grp]:
            continue
        by[grp].append([pid, name, s["last"][1], *(int(get("w") + get("l") + get("t")), int(get("w")), int(get("l")), int(get("t"))),
                        tidy(get("n")), tidy(get("wpa"), 3), tidy(get("epa"), 1), tidy(get("succ")), tidy(get("n0")), tidy(get("epa0"), 1),
                        *(tidy(get(c), 1) for c in COLS[grp])])
    for v in by.values():
        v.sort(key=lambda r: (-r[8], r[0]))
    return by


def base(career, seasons):
    """Per group: average WPA a play, how many average plays to add to a player's own (so a few plays can't make a rating),
    and the real spread between players. Empirical Bayes: the spread seen between careers minus what luck alone would give."""
    out = {}
    for grp in GROUPS[:-1]:
        rows = [r for r in career[grp] if r[7] >= 2 * MIN_CAREER[grp]]
        n = sum(r[7] for r in rows)
        mean = sum(r[8] for r in rows) / n
        # a season's average moves around the career's by (luck per play) / plays
        ss = [(k, w / k, c[8] / c[7]) for c in rows for _, k, w in seasons[c[0]] if k >= 5]
        luck = sum(k * (m - c) ** 2 for k, m, c in ss) / max(1, len(ss) - len(rows))
        seen = sum(r[7] * (r[8] / r[7] - mean) ** 2 for r in rows)
        spread2 = max((seen - luck * (len(rows) - 1)) / (n - sum(r[7] ** 2 for r in rows) / n), 1e-7)
        out[grp] = [round(mean, 5), round(luck / spread2), round(spread2 ** 0.5, 5)]
    return out


def dump(path, obj):
    path = os.path.join(WEB, path)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w") as fh:
        json.dump(obj, fh, separators=(",", ":"), ensure_ascii=False)
    return os.path.getsize(path) / 1024


def unpack(season):
    """A season file back as {kind: {player id: {stat: total}}}, to add up careers without rereading old seasons."""
    with open(os.path.join(WEB, "clutch", f"{season}.json")) as fh:
        d = json.load(fh)
    keys = ("w", "l", "t", "n", "wpa", "epa", "succ", "n0", "epa0")
    return {k: {r[0]: {"last": (season, r[2]), **dict(zip(keys, r[4:13])), **dict(zip(COLS[grp], r[13:]))} for grp in GROUPS for r in d[k][grp]} for k in ("a", "p")}


def main():
    games = {g["game_id"]: g for g in read_csv("games.csv") if g["home_score"] not in ("", "NA") and int(g["season"]) >= FIRST}
    who = {}
    for p in read_csv("players.csv"):
        grp = group_of(p["position"])
        if p["gsis_id"] and grp:
            who[p["gsis_id"]] = (p["display_name"], grp)
    current = pbp_hist.current_season()
    path = os.path.join(WEB, "greatest", "past.json")
    old = json.load(open(path))["g"] if os.path.exists(path) and "--all" not in sys.argv else []
    have = {int(r[0][:4]) for r in old}
    want = [s for s in range(FIRST, current + 1) if s == current or s not in have]  # a season that just finished moves to past.json
    with ProcessPoolExecutor(min(4, os.cpu_count() or 1)) as pool:
        done = list(pool.map(do_season, [(s, current, {k: g for k, g in games.items() if k.startswith(f"{s}_")}, who) for s in want]))
    past = [r for s, rows, _ in done if s < current for r in rows]
    if past:
        past = sorted(old + past, key=lambda r: r[0])
        print(f"greatest/past.json: {len(past)} games, {dump('greatest/past.json', {'max': MAX, 'g': past}):.0f} KB")
    print(f"greatest/now.json: {dump('greatest/now.json', {'max': MAX, 'g': [r for s, rows, _ in done if s == current for r in rows]}):.0f} KB")
    for s, _, res in done:
        dump(f"clutch/{s}.json", {k: pack(res[k], who) for k in ("a", "p")})
    # careers: every season file added up
    tot, seasons = {"a": {}, "p": {}}, defaultdict(list)
    for s in range(FIRST, current + 1):
        for k, ps in unpack(s).items():
            for pid, st in ps.items():
                if pid not in who:
                    continue
                t = tot[k].setdefault(pid, defaultdict(float))
                for c, v in st.items():
                    t[c] = v if c == "last" else t[c] + v
                if k == "a":
                    seasons[pid].append([s, st["n"], st["wpa"]])
    career = {"a": pack(tot["a"], who, MIN_CAREER), "p": pack(tot["p"], who)}
    out = {"first": FIRST, "last": current, "cols": COLS, "base": base(career["a"], seasons), **career}
    print(f"clutch/career.json: {sum(map(len, career['a'].values()))} players, {dump('clutch/career.json', out):.0f} KB, base {out['base']}")


if __name__ == "__main__":
    main()
