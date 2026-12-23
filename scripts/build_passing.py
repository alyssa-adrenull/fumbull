#!/usr/bin/env python3
"""Every quarterback's throws by distance, for the passing page (#passing, web/passing.js) and the card on quarterback pages, and what every
defense allows in the same zones, for the matchup field (#matchup, web/matchup.js).

  python3 scripts/build_passing.py         this season (raw/pbp.csv.gz and raw/ftn.csv), and any finished season without a file
  python3 scripts/build_passing.py --all   every season since 2006, when air yards begin, and the model (about two minutes, plus 380 MB of downloads)

Regular season throws from nflverse play by play: no sacks, scrambles, spikes, two-point tries, or plays wiped out by a penalty.
Since 2022, FTN's charting (shared through nflverse, CC BY-SA 4.0) says if each pass was catchable, dropped, or thrown away.

Writes to web/data/passing/:
  <year>.json    every passer with 20 or more throws that season (ROW, with one BAND list for each distance). all.json is every season together
  q/<id>.json    each of a passer's throws, 14 characters apiece (pack), so the page can filter them by opponent and spot on the field
  def/<year>.json  what each defense allowed that season (ZONE) in the 18 zones: every distance from short to long, left, middle, and right in each
  def/league.json  the same for the whole league, every season
  league.json    s: the league's totals by distance and by down for each season. m: the model behind the field, only made by --all:
    Everything is for one distance and side (left, middle, or right), with nearby yard lines blended in (NODES, blend).
    c      log-odds of a completion        cs, us   what down and distance do to it, and to how often he throws there
    i      interception rate               ch, uh   the same for the hash mark, from FTN's charting (short side, middle, wide side)
    u      share of throws                 o        how passes that aren't caught or picked off split (OUT), since 2022
    gain   chance a completion gains at least 1 to 20 yards. td: chance it scores. y: yards on a completion
  The page then moves a passer off the league average by how his own nearest throws compare with it (PULL).
"""
import csv
import json
import os
import sys
import urllib.request
from collections import defaultdict
from math import exp, log

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_special import RAW, ROOT, fr, names, pages, past_path  # noqa: E402
from pbp import f, plays_in  # noqa: E402

OUTDIR = os.path.join(ROOT, "web", "data", "passing")
FTN = "https://github.com/nflverse/nflverse-data/releases/download/ftn_charting/ftn_charting_{}.csv"
AIR, CHARTED, MODEL = 2006, 2022, 2016  # first seasons with air yards, with FTN's charting, and in the model
LEAST = 20  # throws needed to be listed for a season
TOPS = [-1, 10, 20, 30, 40]  # the longest throw in each distance: behind the line, 0 to 10, 11 to 20, 21 to 30, 31 to 40, and 41 or more
NB = len(TOPS) + 1
SIDES = {"left": 0, "middle": 1, "right": 2}
NODES = [1, 2, 3, 4, 5, 7, 10, 13, 16, 20, 25, 30, 40, 50, 60, 70, 80, 90, 99]  # yards from the end zone the model is worked out at
OUT = "DBMA"  # incomplete: on target, broken up, missed, thrown away (and X: not charted). C is complete, I is intercepted
# How the page mixes a passer's own throws with the league. c: his completion chance comes from his 200 nearest throws (see near() in passing.js),
# with 50 throws' worth of league average, so his results count about 78%. u and i: throws' worth of league average in where he throws, and in his
# interceptions. Tested on every throw from week 10 on, 2016 to 2025, using only earlier throws (70,783 throws). Log loss: 0.6003 this way, 0.6006 for the
# league average, 0.5998 with 200 throws' worth of league average, 0.6277 for his raw completion rate on his 50 nearest throws that season.
PULL = {"c": [200, 50], "u": 30, "i": 25}
BAND = ["n", "c", "ch", "ot", "s", "y", "td", "i"]  # throws, completions, charted and not thrown away, on target, successes (EPA above zero), yards, TDs, INTs
ZONE = ["n", "c", "s", "y", "td", "i"]  # the same without FTN's charting, for the defenses
ROW = ["id", "name", "page", "team", "n", "air", "cair", "b"]  # air, cair: average length of all throws, and of completions
DIG = "0123456789abcdefghijklmnopqrstuvwxyz"


def band(air):
    return sum(air > t for t in TOPS)


def two(v):
    v = max(0, min(1295, int(v)))
    return DIG[v // 36] + DIG[v % 36]


def pack(p, game):
    """game, down, yards to go (2), yards from the end zone (2), air yards + 40 (2), side, result, yards + 40 (2), 1 success + 2 TD + 4 charted, hash."""
    return (DIG[game] + str(p["dn"]) + two(p["tg"]) + two(p["yl"]) + two(p["air"] + 40) + str(p["sd"]) + p["r"] + two(p["yds"] + 40)
            + str(p["s"] + 2 * p["td"] + 4 * p["ch"]) + p["h"])


def ftn_rows(path):
    out = {}
    if path and os.path.exists(path):
        with open(path, newline="", encoding="utf-8") as fh:
            for r in csv.DictReader(fh):
                out[(r["nflverse_game_id"], int(f(r["nflverse_play_id"])))] = r
    return out


def ftn_path(y):
    if y < CHARTED:
        return None
    path = os.path.join(RAW, "ftn", f"ftn_{y}.csv")
    if not os.path.exists(path):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        urllib.request.urlretrieve(FTN.format(y), path + ".part")
        os.replace(path + ".part", path)
    return path


def read(path, charts):
    """The throws that count, each a dict."""
    chart, out = ftn_rows(charts), []
    for r in plays_in(path):
        if (r["season_type"] != "REG" or r["play_type"] != "pass" or r["pass_attempt"] != "1" or r["sack"] == "1" or r["qb_scramble"] == "1" or r["qb_spike"] == "1"
                or r["two_point_attempt"] == "1" or r["epa"] in ("", "NA") or not f(r["down"]) or r["air_yards"] in ("", "NA")
                or r["pass_location"] not in SIDES or not r["passer_player_id"]):
            continue
        c = chart.get((r["game_id"], int(f(r["play_id"]))))
        yes = lambda k: c is not None and c[k] == "TRUE"  # noqa: E731
        if r["complete_pass"] == "1":
            res = "C"
        elif r["interception"] == "1":
            res = "I"
        elif not c:
            res = "X"
        else:
            res = ("A" if yes("is_throw_away") else "D" if yes("is_catchable_ball") or yes("is_drop")
                   else "B" if r["pass_defense_1_player_id"] not in ("", "NA") else "M")
        air = int(f(r["air_yards"]))
        out.append({"id": r["passer_player_id"], "nm": r["passer_player_name"], "wk": int(r["week"]), "o": fr(r["posteam"]), "d": fr(r["defteam"]),
                    "dn": int(f(r["down"])), "tg": int(f(r["ydstogo"])), "yl": int(f(r["yardline_100"])), "air": air, "b": band(air), "sd": SIDES[r["pass_location"]],
                    "r": res, "yds": int(f(r["yards_gained"])) if res == "C" else 0, "s": int(f(r["epa"]) > 0), "td": int(r["pass_touchdown"] == "1"),
                    "ch": int(c is not None), "h": c["starting_hash"] if c and c["starting_hash"] in ("L", "M", "R") else "-"})
    return out


def totals(ps):
    """BAND for a list of throws."""
    charted = [p for p in ps if p["ch"] and p["r"] != "A"]
    return [len(ps), sum(p["r"] == "C" for p in ps), len(charted), sum(p["r"] in "CD" for p in charted), sum(p["s"] for p in ps),
            sum(p["yds"] for p in ps), sum(p["td"] for p in ps), sum(p["r"] == "I" for p in ps)]


def by_band(ps):
    g = [[] for _ in range(NB)]
    for p in ps:
        g[p["b"]].append(p)
    return [totals(x) for x in g]


def by_zone(ps):
    """ZONE for each distance and side."""
    out = [[0] * len(ZONE) for _ in range(NB * 3)]
    for p in ps:
        z = out[p["b"] * 3 + p["sd"]]
        for i, v in enumerate((1, p["r"] == "C", p["s"], p["yds"], p["td"], p["r"] == "I")):
            z[i] += v
    return out


def defenses(y, ps, zones):
    """Writes def/<year>.json and puts the season in zones, the league's totals."""
    by = defaultdict(list)
    for p in ps:
        by[p["d"]].append(p)
    zones[str(y)] = by_zone(ps)
    save(f"def/{y}.json", {"season": y, "wk": max(p["wk"] for p in ps), "zone": ZONE, "t": {t: by_zone(v) for t, v in sorted(by.items())}})


def avg(v):
    return round(sum(v) / len(v), 2) if v else None


# ---------- the model ----------
def logit(p):
    p = min(0.995, max(0.005, p))
    return log(p / (1 - p))


def expit(x):
    return 1 / (1 + exp(-x))


def sit(dn, tg):
    """1st, 2nd, or 3rd and 4th down, with 1 to 3, 4 to 7, or 8 or more yards to go."""
    return min(dn, 3) * 3 - 3 + (0 if tg <= 3 else 1 if tg <= 7 else 2)


def rel(h, sd):
    """Where a throw goes from the hash: 0 short side, 1 middle, 2 wide side. From the middle of the field: 3 outside, 4 middle."""
    return (4 if sd == 1 else 3) if h == "M" else 1 if sd == 1 else 0 if (h == "L") == (sd == 0) else 2


def blend(at, node):
    """Weight of a throw from yard line `at` in the numbers for `node`: a bell curve, narrow near the end zone and wide in the open field."""
    w = max(0.8, min(9, node * 0.22))
    return exp(-((at - node) / w) ** 2 / 2)


def spot(row, yl):
    """A value between two NODES."""
    for i in range(1, len(NODES)):
        if yl <= NODES[i]:
            a, b = NODES[i - 1], NODES[i]
            t = max(0, (yl - a) / (b - a))
            return row[i - 1] * (1 - t) + row[i] * t
    return row[-1]


def shift(ps, base, lam):
    """How far these throws' log-odds are from base(p), in one Newton step, pulled toward 0 as if lam even throws came first."""
    g = h = 0.0
    for p in ps:
        q = expit(base(p))
        g += (p["r"] == "C") - q
        h += q * (1 - q)
    return g / (h + lam / 4)


def model(ps):
    zones = [(b, s) for b in range(NB) for s in range(3)]
    at = {z: defaultdict(lambda: [0, 0, 0]) for z in zones}  # by yard line: throws, completions, interceptions
    comp = [defaultdict(list) for _ in range(NB)]
    for p in ps:
        a = at[(p["b"], p["sd"])][p["yl"]]
        a[0] += 1
        a[1] += p["r"] == "C"
        a[2] += p["r"] == "I"
        if p["r"] == "C":
            comp[p["b"]][p["yl"]].append((p["yds"], p["td"]))
    every = defaultdict(int)
    for z in zones:
        for y, a in at[z].items():
            every[y] += a[0]
    M = {"nodes": NODES, "tops": TOPS, "pull": PULL, "c": [], "i": [], "u": [], "gain": [], "td": [], "y": []}
    for b, s in zones:
        a = at[(b, s)]
        n, c, i = (sum(v[k] for v in a.values()) for k in range(3))
        rows = {"c": [], "i": [], "u": []}
        for nd in NODES:
            w = {y: blend(y, nd) for y in range(1, 100)}
            tn, tc, ti = (sum(v[k] * w[y] for y, v in a.items()) for k in range(3))
            rows["c"].append(round(logit((tc + 25 * c / n) / (tn + 25)), 3))
            rows["i"].append(round((ti + 150 * i / n) / (tn + 150), 4))
            rows["u"].append(round(tn / sum(v * w[y] for y, v in every.items()), 5))
        for k, v in rows.items():
            M[k].append(v)
    for b in range(NB):
        flat = [x for v in comp[b].values() for x in v]
        gain, td, yds = [], [], []
        for nd in NODES:
            w = {y: blend(y, nd) for y in range(1, 100)}
            tot = sum(w[y] * len(v) for y, v in comp[b].items()) + 1e-9
            gain.append([round(sum(w[y] * sum(g >= k for g, _ in v) for y, v in comp[b].items()) / tot, 3) if tot > 5 else None for k in range(1, 21)])
            td.append(round((sum(w[y] * sum(t for _, t in v) for y, v in comp[b].items()) + 0.5 * sum(t for _, t in flat) / len(flat)) / (tot + 0.5), 4))
            yds.append(round((sum(w[y] * sum(g for g, _ in v) for y, v in comp[b].items()) + 0.5 * min(nd, sum(g for g, _ in flat) / len(flat))) / (tot + 0.5), 1))
        M["gain"].append(gain)
        M["td"].append(td)
        M["y"].append(yds)

    # down and distance, then the hash mark, each measured on top of what came before
    z = lambda p: p["b"] * 3 + p["sd"]  # noqa: E731
    lc = lambda p: spot(M["c"][z(p)], p["yl"])  # noqa: E731
    group = defaultdict(list)
    for p in ps:
        group[(p["b"], sit(p["dn"], p["tg"]))].append(p)
    M["cs"] = [[round(shift(group[(b, k)], lc, 200), 3) for k in range(9)] for b in range(NB)]
    exp_u, got_u = defaultdict(float), defaultdict(int)
    share = {}
    for p in ps:
        k = sit(p["dn"], p["tg"])
        if p["yl"] not in share:
            share[p["yl"]] = [spot(M["u"][q], p["yl"]) for q in range(NB * 3)]
        for q, v in enumerate(share[p["yl"]]):
            exp_u[(q, k)] += v
        got_u[(z(p), k)] += 1
    M["us"] = [[round((got_u[(q, k)] + 50) / (exp_u[(q, k)] + 50), 3) for k in range(9)] for q in range(NB * 3)]
    hashed = [p for p in ps if p["h"] != "-"]
    part, whole = defaultdict(list), defaultdict(list)  # the hash moves a throw off the average for its distance, outside or over the middle
    for p in hashed:
        part[(min(p["b"], 3), rel(p["h"], p["sd"]))].append(p)
        whole[(min(p["b"], 3), p["sd"] == 1)].append(p)
    lc2 = lambda p: lc(p) + M["cs"][p["b"]][sit(p["dn"], p["tg"])]  # noqa: E731
    off = {k: shift(v, lc2, 0) for k, v in whole.items()}
    lc3 = lambda p: lc2(p) + off[(min(p["b"], 3), p["sd"] == 1)]  # noqa: E731
    M["ch"] = [[round(shift(part[(min(b, 3), k)], lc3, 400), 3) for k in range(5)] for b in range(NB)]
    eh, gh = defaultdict(float), defaultdict(int)
    for p in hashed:
        for s in range(3):
            eh[rel(p["h"], s)] += sum(share[p["yl"]][b * 3 + s] for b in range(NB))
        gh[rel(p["h"], p["sd"])] += 1
    side = {k: sum(gh[j] for j in k) / sum(eh[j] for j in k) for k in ((0, 2, 3), (1, 4))}
    M["uh"] = [round(gh[k] / eh[k] / side[(1, 4) if k in (1, 4) else (0, 2, 3)], 3) for k in range(5)]
    M["o"] = []
    for b in range(NB):
        c = [sum(p["b"] == b and p["ch"] and p["r"] == x for p in ps) for x in OUT]
        M["o"].append([round(v / sum(c), 3) for v in c])
    M["rate"] = [round(sum(p["r"] == "C" for p in ps if p["b"] == b) / sum(p["b"] == b for p in ps), 4) for b in range(NB)]
    return M


# ---------- files ----------
def save(name, d):
    path = os.path.join(OUTDIR, name)
    text = json.dumps(d, separators=(",", ":"), ensure_ascii=False)
    with open(path, "w", encoding="utf-8") as fh:
        fh.write(text)
    return len(text) // 1024


def load(name):
    try:
        with open(os.path.join(OUTDIR, name), encoding="utf-8") as fh:
            return json.load(fh)
    except FileNotFoundError:
        return None


def season(y, ps, full, known, league, files):
    """Writes <year>.json, puts the season in league, and adds each passer's throws to files."""
    by = defaultdict(list)
    for p in ps:
        by[p["id"]].append(p)
    rows = []
    for pid, mine in by.items():
        if len(mine) < LEAST:
            continue
        name, last = full.get(pid) or mine[-1]["nm"], mine[-1]
        rows.append([pid, name, int(pid in known), last["o"], len(mine), avg([p["air"] for p in mine]), avg([p["air"] for p in mine if p["r"] == "C"]), by_band(mine)])
        games = sorted({(p["wk"], p["o"], p["d"]) for p in mine})
        q = files.get(pid) or load(f"q/{pid}.json") or {"id": pid, "s": {}}
        q["name"], q["page"] = name, int(pid in known)
        q["s"][str(y)] = {"g": [list(g) for g in games], "p": "".join(pack(p, games.index((p["wk"], p["o"], p["d"]))) for p in mine)}
        q["s"] = dict(sorted(q["s"].items()))
        files[pid] = q
    rows.sort(key=lambda r: -r[4])
    league["s"][str(y)] = {"wk": max(p["wk"] for p in ps), "air": avg([p["air"] for p in ps]), "cair": avg([p["air"] for p in ps if p["r"] == "C"]), "b": by_band(ps),
                           "d": [[avg([p["air"] for p in ps if p["dn"] == d]), *totals([p for p in ps if p["dn"] == d])] for d in range(1, 5)]}
    kb = save(f"{y}.json", {"season": y, "row": ROW, "band": BAND, "q": rows})
    print(f"passing {y}: {len(ps)} throws, {len(rows)} passers, {kb} KB", flush=True)


def together(years):
    """all.json: every season's rows added up."""
    A = {}
    for y in sorted(years):
        for pid, name, page, team, n, air, cair, b in load(f"{y}.json")["q"]:
            a = A.setdefault(pid, {"b": [[0] * len(BAND) for _ in range(NB)], "air": 0, "cair": 0})
            a.update(name=name, page=page, team=team)
            a["air"] += air * n
            a["cair"] += (cair or 0) * sum(x[1] for x in b)
            a["b"] = [[u + v for u, v in zip(p, q)] for p, q in zip(a["b"], b)]
    rows = []
    for pid, a in A.items():
        n, c = sum(x[0] for x in a["b"]), sum(x[1] for x in a["b"])
        rows.append([pid, a["name"], a["page"], a["team"], n, round(a["air"] / n, 2), round(a["cair"] / c, 2) if c else None, a["b"]])
    save("all.json", {"season": 0, "row": ROW, "band": BAND, "q": sorted(rows, key=lambda r: -r[4])})


def main():
    with open(os.path.join(ROOT, "web", "data", "history", "seasons.json")) as fh:
        done = [s["season"] for s in json.load(fh)["seasons"] if s["season"] >= AIR]
    for d in ("q", "def"):
        os.makedirs(os.path.join(OUTDIR, d), exist_ok=True)
    league, everything = load("league.json") or {"s": {}, "m": None}, "--all" in sys.argv or not load("league.json")
    zones = (load("def/league.json") or {"s": {}})["s"]
    want = done if everything else [y for y in done if str(y) not in zones or not all(os.path.exists(os.path.join(OUTDIR, d, f"{y}.json")) for d in ("", "def"))]
    full, known, files, pool = names(), pages(), {}, []
    for y in want:
        ps = read(past_path(y), ftn_path(y))
        season(y, ps, full, known, league, files)
        defenses(y, ps, zones)
        if y >= MODEL:
            pool += ps
    if everything:
        league["m"] = model(pool)
    now = os.path.join(RAW, "pbp.csv.gz")
    if os.path.exists(now):
        y = int(next(plays_in(now))["game_id"][:4])
        ps = read(now, os.path.join(RAW, "ftn.csv")) if y not in done else []
        if ps:
            season(y, ps, full, known, league, files)
            defenses(y, ps, zones)
    save("def/league.json", {"zone": ZONE, "s": dict(sorted(zones.items()))})
    league["m"]["pull"] = PULL
    league["band"], league["s"] = BAND, dict(sorted(league["s"].items()))
    for pid, q in files.items():
        save(f"q/{pid}.json", q)
    print(f"passing: {len(files)} passers' throws, league {save('league.json', league)} KB")
    together(int(y) for y in league["s"])


if __name__ == "__main__":
    main()
