#!/usr/bin/env python3
"""Runs by gap, targets by zone, and kicks, for the pages that put a player on the field: #runlanes, #targetmap, and #kick
(web/runlanes.js, web/targetmap.js, web/kick.js) and their cards on player pages. Quarterbacks have their own script, build_passing.py.

  python3 scripts/build_onfield.py         this season (raw/pbp.csv.gz and raw/ftn.csv), and any finished season without files
  python3 scripts/build_onfield.py --all   every season since 1999, and the kicking model (needs numpy; about a minute, plus 450 MB of downloads)

Regular season plays from nflverse play by play, leaving out kneels, spikes, scrambles, two-point tries, and plays wiped out by a penalty.
In every folder, <year>.json has that season's players and league totals, all.json has every season together, and p/<id>.json has each
of a player's plays, packed into a few characters apiece so the page can filter them.

web/data/runlanes/   since 1999. A gap (LANES) is where the run went, from the offense's side. Row: RUNNER. Counts: RUN. Play: pack_run
web/data/targetmap/  since 2009 (before that, incomplete passes don't name a receiver). A zone is a distance and a side, as on the passing page.
                     Row: RECEIVER. Counts: TARGET. Play: pack_target. On target and drops are FTN's charting since 2022 (CC BY-SA 4.0)
web/data/kicks/      since 1999. league.json has everything but the single kicks: m the model, s each season's totals and shift, r the kickers (KICKER)

The kicking model is a logistic curve: distance (and its square and cube), wind, cold, rain or snow, indoors, and Denver's altitude, with every
season allowed its own shift. A kicker then moves off it by how his own kicks compare with what an average kicker would have made (lean).
"""
import csv
import os
import re
import sys
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor
from math import exp

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_passing as bp  # noqa: E402
from build_passing import DIG, SIDES, avg, ftn_path, two  # noqa: E402
from build_special import RAW, ROOT, fr, names, pages, past_path  # noqa: E402
from pbp import f, plays_in  # noqa: E402

DATA = os.path.join(ROOT, "web", "data")
FIRST, NAMED = 1999, 2009  # first season of play by play, and the first that names the receiver on incomplete passes
MIN = {"runlanes": 10, "targetmap": 10, "kicks": 5}  # plays needed to be listed for a season
CAREER = {"runlanes": 200, "targetmap": 200}  # and to be in all.json's list
FILES = ("runlanes", "targetmap", "kicks")

LANES = {("left", "end"): 0, ("left", "tackle"): 1, ("left", "guard"): 2, ("middle", ""): 3, ("right", "guard"): 4, ("right", "tackle"): 5, ("right", "end"): 6}
RUN = ["n", "y", "s", "lo", "g4", "g10", "g20", "td", "fd"]  # runs, yards, successes (EPA above zero), no gain or a loss, 4+, 10+, and 20+ yards, TDs, first downs
RUNNER = ["id", "name", "page", "pos", "team", "n", "lg", "l"]  # lg: longest run. l: RUN for each gap
TARGET = ["n", "c", "y", "s", "td", "i", "fd", "ch", "ot", "dr"]  # targets, catches, yards, successes, TDs, interceptions, first downs; charted, catchable, dropped
RECEIVER = ["id", "name", "page", "pos", "team", "n", "air", "z"]  # air: average target length. z: TARGET for each zone (distance x 3 + side)
KICKER = ["id", "name", "page", "team", "m", "a", "xm", "xa", "lg", "x", "e", "k", "own"]
# KICKER: field goals and extra points made and tried, longest make, field goals an average kicker would have made; e and k: how far he moves
# the model, at 40 yards and for each 10 yards farther, in log-odds; own: how much of that is him rather than the league

NODES = [25, 30, 35, 40, 45, 50, 55, 60, 65]  # distances that the kinds of misses are worked out at
MISS = "LRSUB"  # wide left, wide right, short, off the upright or crossbar, blocked. N is a miss the play by play doesn't explain, G is good
# How a kicker's own kicks count (lean). fade: each season away counts 0.7 times as much. mid: pulled toward average as if about 90 average kicks
# came first. far: the same for how he does as kicks get longer. Tested on every regular season field goal from 2008 on using only his
# earlier seasons (19,101 kicks): log loss 0.3722 this way and 0.3725 for an average kicker, so past seasons say only a little about the next kick.
LEAN = {"fade": 0.7, "mid": 10, "far": 50}
# A kick's moment (mo): 1 is late and close (the last 2 minutes of the 4th quarter or overtime, tied or behind by 3 or less), 2 is that and iced: the
# defense called a timeout right before it. Neither effect is clear of luck, so each is pulled toward none as if CALM average kicks' worth of doubt came first.
CALM = 50


def dig(v, off=0):
    return DIG[max(0, min(35, int(v) + off))]


# ---------- reading a season ----------
def group(dn, tg, yl):
    """The league's totals are kept by down (1st, 2nd, late), yards to go (1 to 2, 3 to 6, 7+), and field area (own half, to the 20, to the 5, inside)."""
    return (min(dn, 3) - 1) * 12 + (0 if tg <= 2 else 1 if tg <= 6 else 2) * 4 + (0 if yl > 50 else 1 if yl > 20 else 2 if yl > 5 else 3)


def area(yl):
    return 0 if yl > 50 else 1 if yl > 20 else 2


def weather(r):
    """(indoors, wind, temperature, rain or snow). The columns are often empty since 2022, so the text report fills in; None when neither has it."""
    if r["roof"] in ("dome", "closed"):
        return 1, 0, 70, 0
    text = r["weather"] if r["weather"] != "NA" else ""
    t, w = re.search(r"Temp:\s*(-?\d+)", text), re.search(r"Wind:\s*[^,]*?(\d+)\s*(?:-\s*\d+\s*)?mph", text, re.I)
    val = lambda col, m: int(f(r[col])) if r[col] not in ("", "NA") else int(m[1]) if m else None  # noqa: E731
    sky = text.lower().split("temp")[0]
    wet = re.search(r"rain|snow|shower|flurr|drizzl|sleet", sky) and not re.search(r"chance|no rain|possible|%", sky)
    return 0, val("wind", w), val("temp", t), int(bool(wet))


def why(r):
    if "blocked" in (r["field_goal_result"], r["extra_point_result"]):
        return "B"
    text = r["desc"].lower()
    return next((c for c, words in (("U", ("upright", "crossbar")), ("L", ("wide left",)), ("R", ("wide right",)), ("S", ("short",))) if any(w in text for w in words)), "N")


def read(y, path, charts):
    """(year, runs, targets, kicks), each a list of dicts."""
    chart, runs, targets, kicks = bp.ftn_rows(charts), [], [], []
    stops = set()  # who has called a timeout since the last play
    for r in plays_in(path):
        kind = r["play_type"]
        if r["timeout"] == "1" and kind in ("", "NA", "no_play"):
            stops.add(fr(r["timeout_team"]))
            continue
        called, stops = stops, set()
        if r["season_type"] != "REG" or kind not in ("run", "pass", "field_goal", "extra_point"):
            continue
        p = {"wk": int(r["week"]), "o": fr(r["posteam"]), "d": fr(r["defteam"])}
        if kind in ("field_goal", "extra_point"):
            xp = kind == "extra_point"
            res = r["extra_point_result"] if xp else r["field_goal_result"]
            if not r["kicker_player_id"] or r["kick_distance"] in ("", "NA") or res not in ("made", "good", "missed", "failed", "blocked") or (xp and y < 2015):
                continue  # extra points moved back to about 33 yards in 2015; before that they say nothing about a kicker
            ind, wind, temp, wet = weather(r)
            clock, lead = f(r["game_seconds_remaining"]), r["score_differential"]
            late = not xp and (int(f(r["qtr"])) > 4 or (r["qtr"] == "4" and clock <= 120)) and lead not in ("", "NA") and -3 <= f(lead) <= 0
            p.update(id=r["kicker_player_id"], nm=r["kicker_player_name"], y=y, d=int(f(r["kick_distance"])), opp=p["d"], xp=int(xp), r="G" if res in ("made", "good") else why(r),
                     ind=ind, wind=wind, temp=temp, wet=wet, den=int(r["stadium_id"].startswith("DEN")), mo=(2 if p["d"] in called else 1) if late else 0)
            kicks.append(p)
            continue
        if r["two_point_attempt"] == "1" or not f(r["down"]) or r["epa"] in ("", "NA"):
            continue
        p.update(dn=int(f(r["down"])), tg=int(f(r["ydstogo"])), yl=int(f(r["yardline_100"])), s=int(f(r["epa"]) > 0), fd=int(r["first_down"] == "1"))
        if kind == "run":
            gap = LANES.get((r["run_location"], "" if r["run_location"] == "middle" else r["run_gap"]))
            if gap is None or not r["rusher_player_id"] or r["qb_scramble"] == "1" or r["qb_kneel"] == "1":
                continue
            p.update(id=r["rusher_player_id"], nm=r["rusher_player_name"], ln=gap, yds=int(f(r["rushing_yards"] or r["yards_gained"])), td=int(r["rush_touchdown"] == "1"))
            runs.append(p)
        elif (y >= NAMED and r["pass_attempt"] == "1" and r["sack"] != "1" and r["qb_spike"] != "1" and r["qb_scramble"] != "1" and r["receiver_player_id"]
              and r["air_yards"] not in ("", "NA") and r["pass_location"] in SIDES):
            c = chart.get((r["game_id"], int(f(r["play_id"]))))
            yes = lambda k: c is not None and c[k] == "TRUE"  # noqa: B023,E731
            caught, air = r["complete_pass"] == "1", int(f(r["air_yards"]))
            p.update(id=r["receiver_player_id"], nm=r["receiver_player_name"], qb=r["passer_player_id"], qn=r["passer_player_name"], air=air, z=bp.band(air) * 3 + SIDES[r["pass_location"]],
                     r="C" if caught else "I" if r["interception"] == "1" else "D" if yes("is_drop") else "O" if yes("is_catchable_ball") else "X",
                     yds=int(f(r["yards_gained"])) if caught else 0, td=int(caught and r["pass_touchdown"] == "1"), ch=int(c is not None))
            targets.append(p)
    return y, runs, targets, kicks


# ---------- counts and packed plays ----------
def count_runs(ps):
    return [len(ps), sum(p["yds"] for p in ps), sum(p["s"] for p in ps), sum(p["yds"] <= 0 for p in ps), *(sum(p["yds"] >= k for p in ps) for k in (4, 10, 20)),
            sum(p["td"] for p in ps), sum(p["fd"] for p in ps)]


def count_targets(ps):
    return [len(ps), sum(p["r"] == "C" for p in ps), sum(p["yds"] for p in ps), sum(p["s"] for p in ps), sum(p["td"] for p in ps), sum(p["r"] == "I" for p in ps), sum(p["fd"] for p in ps),
            sum(p["ch"] for p in ps), sum(p["ch"] and p["r"] in "CDO" for p in ps), sum(p["r"] == "D" for p in ps)]


def pack_run(p, game):
    """game, down, yards to go, yards from the end zone (2), gap, yards + 40 (2), 1 success + 2 TD + 4 first down. 9 characters."""
    return DIG[game] + str(p["dn"]) + dig(p["tg"]) + two(p["yl"]) + str(p["ln"]) + two(p["yds"] + 40) + DIG[p["s"] + 2 * p["td"] + 4 * p["fd"]]


def pack_target(p, game, qb):
    """game, down, yards to go, yards from the end zone (2), air yards + 40 (2), side, result, yards + 40 (2), 1 success + 2 TD + 4 first down + 8 charted, passer (2). 14 characters."""
    return (DIG[game] + str(p["dn"]) + dig(p["tg"]) + two(p["yl"]) + two(p["air"] + 40) + str(p["z"] % 3) + p["r"] + two(p["yds"] + 40)
            + DIG[p["s"] + 2 * p["td"] + 4 * p["fd"] + 8 * p["ch"]] + two(qb))


def pack_kick(p, game):
    """game, distance (2), wind (- unknown), temperature + 40 (2, -- unknown), 1 indoors + 2 rain or snow + 4 Denver + 8 extra point + 16 late and close,
    result (a small letter when he was iced). 8 characters."""
    return (DIG[game] + two(p["d"]) + ("-" if p["wind"] is None else dig(p["wind"])) + ("--" if p["temp"] is None else two(p["temp"] + 40))
            + DIG[p["ind"] + 2 * p["wet"] + 4 * p["den"] + 8 * p["xp"] + 16 * (p["mo"] > 0)] + (p["r"].lower() if p["mo"] == 2 else p["r"]))


def unpack_kicks(q):
    """Every kick in a kicker's file, as read() gives them (what the model needs)."""
    out = []
    for y, s in q["s"].items():
        for i in range(0, len(s["p"]), 8):
            c = s["p"][i:i + 8]
            fl = int(c[6], 36)
            out.append({"y": int(y), "d": int(c[1:3], 36), "wind": None if c[3] == "-" else int(c[3], 36), "temp": None if c[4] == "-" else int(c[4:6], 36) - 40,
                        "ind": fl & 1, "wet": fl >> 1 & 1, "den": fl >> 2 & 1, "xp": fl >> 3 & 1, "r": c[7].upper(), "mo": 2 if c[7].islower() else fl >> 4})
    return out


# ---------- files ----------
def save(kind, name, d):
    bp.OUTDIR = os.path.join(DATA, kind)
    return bp.save(name, d)


def load(kind, name):
    bp.OUTDIR = os.path.join(DATA, kind)
    return bp.load(name)


def split(ps, key="id"):
    by = defaultdict(list)
    for p in ps:
        by[p[key]].append(p)
    return by


def games(ps, opp="d"):
    return sorted({(p["wk"], p["o"], p[opp]) for p in ps})


def player(kind, files, pid, name, known, **more):
    q = files[kind].get(pid) or load(kind, f"p/{pid}.json") or {"id": pid, "s": {}}
    q.update(name=name, page=int(pid in known), **more)
    files[kind][pid] = q
    return q


def put(q, y, gs, text):
    q["s"][str(y)] = {"g": [list(g) for g in gs], "p": text}
    q["s"] = dict(sorted(q["s"].items()))


def by_part(ps, key, n, count):
    g = split(ps, key)
    return [count(g[k]) if k in g else [0] * len(count([])) for k in range(n)]


def write_runs(y, ps, who, files):
    rows = []
    for pid, mine in split(ps).items():
        if len(mine) < MIN["runlanes"]:
            continue
        name, pos = who.name(pid, mine), who.pos.get(pid, "")
        rows.append([pid, name, int(pid in who.known), pos, mine[-1]["o"], len(mine), max(p["yds"] for p in mine), by_part(mine, "ln", 7, count_runs)])
        gs = games(mine)
        put(player("runlanes", files, pid, name, who.known, pos=pos), y, gs, "".join(pack_run(p, gs.index((p["wk"], p["o"], p["d"]))) for p in mine))
    cells = split([{**p, "c": p["ln"] * 36 + group(p["dn"], p["tg"], p["yl"])} for p in ps], "c")
    kb = save("runlanes", f"{y}.json", {"season": y, "wk": max(p["wk"] for p in ps), "row": RUNNER, "run": RUN, "lg": {c: count_runs(v) for c, v in sorted(cells.items())}, "r": sorted(rows, key=lambda r: -r[5])})
    print(f"runs {y}: {len(ps)} runs, {len(rows)} runners, {kb} KB", flush=True)


POS = {"WR": "WR", "TE": "TE", "RB": "RB", "FB": "RB", "HB": "RB"}


def write_targets(y, ps, who, files):
    rows = []
    for pid, mine in split(ps).items():
        if len(mine) < MIN["targetmap"]:
            continue
        name, pos = who.name(pid, mine), POS.get(who.pos.get(pid, ""), "")
        rows.append([pid, name, int(pid in who.known), pos, mine[-1]["o"], len(mine), avg([p["air"] for p in mine]), by_part(mine, "z", 18, count_targets)])
        q, gs = player("targetmap", files, pid, name, who.known, pos=pos), games(mine)
        ids = q.setdefault("q", [])  # his passers: [id, name]
        for p in mine:
            if not any(x[0] == p["qb"] for x in ids):
                ids.append([p["qb"], who.full.get(p["qb"]) or p["qn"]])
        at = {x[0]: i for i, x in enumerate(ids)}
        put(q, y, gs, "".join(pack_target(p, gs.index((p["wk"], p["o"], p["d"])), at[p["qb"]]) for p in mine))
    cells = split([{**p, "c": f"{POS.get(who.pos.get(p['id'], ''), '')}{p['z'] * 3 + area(p['yl'])}"} for p in ps], "c")
    kb = save("targetmap", f"{y}.json", {"season": y, "wk": max(p["wk"] for p in ps), "row": RECEIVER, "target": TARGET, "lg": {c: count_targets(v) for c, v in sorted(cells.items())}, "r": sorted(rows, key=lambda r: -r[5])})
    print(f"targets {y}: {len(ps)} targets, {len(rows)} receivers, {kb} KB", flush=True)


def together(kind, count, size):
    """all.json: every season's players and league totals added up."""
    A, lg = {}, {}
    plus = lambda a, b: [u + v for u, v in zip(a, b)]  # noqa: E731
    years = sorted(int(n[:4]) for n in os.listdir(os.path.join(DATA, kind)) if re.fullmatch(r"\d{4}\.json", n))
    for y in years:
        d = load(kind, f"{y}.json")
        for c, v in d["lg"].items():
            lg[c] = plus(lg.get(c, [0] * len(v)), v)
        for pid, name, page, pos, team, n, x, parts in d["r"]:
            a = A.setdefault(pid, {"n": 0, "x": None, "p": [[0] * count for _ in range(size)]})
            a.update(name=name, page=page, pos=pos, team=team)
            a["x"] = max(a["x"] or -99, x) if kind == "runlanes" else (a["x"] or 0) + x * n  # longest run, or total air yards
            a["n"] += n
            a["p"] = [plus(p, q) for p, q in zip(a["p"], parts)]
    rows = [[pid, a["name"], a["page"], a["pos"], a["team"], a["n"], a["x"] if kind == "runlanes" else round(a["x"] / a["n"], 2), a["p"]] for pid, a in A.items() if a["n"] >= CAREER[kind]]
    keys = {"row": RUNNER, "run": RUN} if kind == "runlanes" else {"row": RECEIVER, "target": TARGET}
    save(kind, "all.json", {"season": 0, "years": years, **keys, "lg": lg, "r": sorted(rows, key=lambda r: -r[5])})


# ---------- the kicking model ----------
def parts(p):
    """The model's inputs for one kick, in the order of its numbers (m.c). kick.js has the same list."""
    x, wind, temp = (p["d"] - 40) / 10, 8 if p["wind"] is None else min(35, p["wind"]), 60 if p["temp"] is None else p["temp"]
    return [1, x, x * x, x ** 3, p["ind"], wind / 10, max(0, 60 - temp) / 10, p["wet"], p["den"], p["xp"]]


def expit(v):
    return 1 / (1 + exp(-v))


def fit(ps):
    """The curve and every season's shift, by ridge-weighted Newton steps: {c, s: {year: shift}}."""
    import numpy as np
    years = sorted({p["y"] for p in ps})
    at, made = {y: i for i, y in enumerate(years)}, np.array([p["r"] == "G" for p in ps], float)
    base = np.array([parts(p) for p in ps], float)
    X = np.zeros((len(ps), base.shape[1] + len(years)))
    X[:, :base.shape[1]] = base
    X[np.arange(len(ps)), base.shape[1] + np.array([at[p["y"]] for p in ps])] = 1
    R, b = np.r_[np.full(base.shape[1], 1e-6), np.full(len(years), 10.0)], np.zeros(X.shape[1])
    for _ in range(15):
        q = 1 / (1 + np.exp(-X @ b))
        b += np.linalg.solve((X * (q * (1 - q))[:, None]).T @ X + np.diag(R), X.T @ (made - q) - R * b)
    n = base.shape[1]
    return [round(float(v), 4) for v in b[:n]], {y: round(float(b[n + i]), 3) for y, i in at.items()}


def shift(ps, c):
    """One season's shift with the curve held still, for the season being played."""
    v, base = 0.0, [(sum(a * b for a, b in zip(c, parts(p))), p["r"] == "G") for p in ps]
    for _ in range(6):
        q = [expit(e + v) for e, _ in base]
        v += (sum(g - x for (_, g), x in zip(base, q)) - 10 * v) / (sum(x * (1 - x) for x in q) + 10)
    return round(v, 3)


def lean(ps, M, S, y):
    """[e, k, own] for a kicker in season y, or over his career when y is None. See LEAN."""
    rows = [((p["d"] - 40) / 10, sum(a * b for a, b in zip(M["c"], parts(p))) + S[str(p["y"])]["v"], p["r"] == "G", 1 if y is None else LEAN["fade"] ** abs(p["y"] - y)) for p in ps]
    e = k = 0.0
    for _ in range(6):
        g0, g1, h00, h01, h11 = -LEAN["mid"] * e, -LEAN["far"] * k, LEAN["mid"], 0.0, LEAN["far"]
        for x, eta, good, w in rows:
            q = expit(eta + e + k * x)
            v = w * q * (1 - q)
            g0 += w * (good - q)
            g1 += w * (good - q) * x
            h00 += v
            h01 += v * x
            h11 += v * x * x
        det = h00 * h11 - h01 * h01
        e, k = e + (h11 * g0 - h01 * g1) / det, k + (h00 * g1 - h01 * g0) / det
    return [round(e, 3), round(k, 3), round(1 - LEAN["mid"] / h00, 2)]


def moments(ps, M, S):
    """For no pressure, late and close, and iced: [effect in log-odds, kicks, made, what the curve expected]."""
    out = [[0, 0, 0, 0]]
    for mo in (1, 2):
        v = [(expit(sum(a * b for a, b in zip(M["c"], parts(p))) + S[str(p["y"])]["v"]), p["r"] == "G") for p in ps if p["mo"] == mo]
        made, want = sum(g for _, g in v), sum(q for q, _ in v)
        out.append([round((made - want) / (sum(q * (1 - q) for q, _ in v) + CALM), 3), len(v), made, round(want, 1)])
    return out


def misses(ps):
    """How misses split up (MISS) at each distance in NODES, giving nearby kicks the most weight."""
    out = []
    for nd in NODES:
        w = {c: 0.5 for c in MISS}
        for p in ps:
            if p["r"] in MISS and not p["xp"]:
                w[p["r"]] += exp(-((p["d"] - nd) / 4) ** 2 / 2)
        out.append([round(v / sum(w.values()), 3) for v in w.values()])
    return out


def write_kicks(done, who, files, everything):
    lg = load("kicks", "league.json") or {}
    for y, ps in done.items():
        for pid, mine in split(ps).items():
            gs = games(mine, "opp")
            put(player("kicks", files, pid, who.name(pid, mine), who.known), y, gs, "".join(pack_kick(p, gs.index((p["wk"], p["o"], p["opp"]))) for p in mine))
    if everything:
        ps = [p for v in done.values() for p in v]
        c, s = fit(ps)
        lg = {"m": {"c": c, "nodes": NODES, "miss": MISS, "split": misses([p for p in ps if p["y"] >= 2010]), "far": 0}, "s": {str(y): {"v": v} for y, v in s.items()}, "r": {}}
        lg["m"]["mo"] = moments(ps, lg["m"], lg["s"])
    M, S = lg["m"], lg["s"]
    for y, ps in done.items():
        fg = [p for p in ps if not p["xp"]]
        S[str(y)] = {"v": S[str(y)]["v"] if everything else shift(ps, M["c"]), "wk": max(p["wk"] for p in ps), "m": sum(p["r"] == "G" for p in fg), "a": len(fg)}
        M["far"] = max([M["far"], *(p["d"] for p in fg if p["r"] == "G")])  # the longest anyone has made

    def row(q, ps, team, y):
        fg, xp = [p for p in ps if not p["xp"]], [p for p in ps if p["xp"]]
        good = lambda v: [p for p in v if p["r"] == "G"]  # noqa: E731
        want = sum(expit(sum(a * b for a, b in zip(M["c"], parts(p))) + S[str(p["y"])]["v"]) for p in fg)
        return [q["id"], q["name"], q["page"], team, len(good(fg)), len(fg), len(good(xp)), len(xp), max((p["d"] for p in good(fg)), default=0), round(want, 1), *lean(unpack_kicks(q), M, S, y)]

    for y, ps in done.items():
        rows = [row(files["kicks"][pid], mine, mine[-1]["o"], y) for pid, mine in split(ps).items() if len(mine) >= MIN["kicks"]]
        lg["r"][str(y)] = sorted(rows, key=lambda r: -r[5])
    life = {r[0]: r for r in lg["r"].get("all", [])}
    for pid, q in files["kicks"].items():
        ps = unpack_kicks(q)
        if len(ps) >= 20:
            last = q["s"][max(q["s"])]["g"][-1]
            life[pid] = row(q, ps, last[1], None)
    lg["r"]["all"] = sorted(life.values(), key=lambda r: -r[5])
    lg["row"], lg["s"] = KICKER, dict(sorted(S.items()))
    print(f"kicks: {sum(map(len, done.values()))} kicks, {len(files['kicks'])} kickers, league {save('kicks', 'league.json', lg)} KB")


class Who:
    """Full names, positions, and who has a career page."""
    def __init__(self):
        self.full, self.known = names(), pages()
        with open(os.path.join(RAW, "players.csv"), newline="", encoding="utf-8") as fh:
            self.pos = {r["gsis_id"]: r["position"] for r in csv.DictReader(fh) if r["gsis_id"]}

    def name(self, pid, mine):
        return self.full.get(pid) or mine[-1]["nm"]


def main():
    import json
    with open(os.path.join(DATA, "history", "seasons.json")) as fh:
        done = [s["season"] for s in json.load(fh)["seasons"] if s["season"] >= FIRST]
    for k in FILES:
        os.makedirs(os.path.join(DATA, k, "p"), exist_ok=True)
    everything = "--all" in sys.argv or not load("kicks", "league.json")
    want = done if everything else [y for y in done if not os.path.exists(os.path.join(DATA, "runlanes", f"{y}.json"))]
    jobs, now = [(y, past_path(y), ftn_path(y)) for y in want], os.path.join(RAW, "pbp.csv.gz")
    if os.path.exists(now):
        y = int(next(plays_in(now))["game_id"][:4])
        if y not in done:
            jobs.append((y, now, os.path.join(RAW, "ftn.csv")))
    if not jobs:
        return
    who, files, kicks = Who(), {k: {} for k in FILES}, {}
    with ProcessPoolExecutor() as pool:
        for y, runs, targets, ks in pool.map(read, *zip(*jobs)):
            if runs:
                write_runs(y, runs, who, files)
            if targets:
                write_targets(y, targets, who, files)
            if ks:
                kicks[y] = ks
    write_kicks(kicks, who, files, everything)
    for k in FILES:
        for pid, q in files[k].items():
            save(k, f"p/{pid}.json", q)
    together("runlanes", len(RUN), 7)
    together("targetmap", len(TARGET), 18)


if __name__ == "__main__":
    main()
