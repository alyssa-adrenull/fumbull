"""Referee crew stats -> web/data/refs.json.

The referee leads a seven-person crew that works together all season, so each crew is filed under its referee.
For every game since 2015: the referee (nflverse officials), the accepted penalties on each side and their type
(nflverse play by play; declined penalties left out), and the score against the betting line (nfldata games).

  refs.json  {seasons, types, lg: {season: totals}, refs: {name: {crew: [[position, name]], s: {season: totals}, g: [recent games]}}}
  totals     g games, fl flags, yd penalty yards, hfl/afl flags on the home/away team, hw home wins, pts points,
             ov games over the total, ovn games with a total, ot overtime games, ty {type: flags}

  python3 scripts/build_refs.py          daily: redo the current season, keep the past from refs.json
  python3 scripts/build_refs.py --all    redo every season from 2015 (downloads past play-by-play once)
"""
import csv, json, os, sys
from collections import Counter, defaultdict
from pbp_hist import ROOT, RAW, rows, num, current_season

OUT = os.path.join(ROOT, "web", "data", "refs.json")
FIRST = 2015
OFF = "https://github.com/nflverse/nflverse-data/releases/download/officials/officials.csv"
# the penalty types shown on crew pages, in this order; the rest count toward flags but aren't broken out
TYPES = ["Offensive Holding", "False Start", "Defensive Pass Interference", "Defensive Holding", "Unnecessary Roughness",
         "Roughing the Passer", "Defensive Offside", "Neutral Zone Infraction", "Illegal Formation", "Delay of Game",
         "Face Mask", "Offensive Pass Interference", "Illegal Contact", "Illegal Use of Hands", "Unsportsmanlike Conduct",
         "Taunting", "Intentional Grounding", "Ineligible Downfield Pass", "Encroachment", "Illegal Block Above the Waist"]
POS = ["Referee", "Umpire", "Down Judge", "Line Judge", "Field Judge", "Side Judge", "Back Judge", "Replay Official"]


def officials():
    p = os.path.join(RAW, "officials.csv")
    import urllib.request
    try:  # refreshed every run: new games' crews appear a day or two after each game
        with urllib.request.urlopen(OFF, timeout=120) as r, open(p + ".part", "wb") as f:
            f.write(r.read())
        os.replace(p + ".part", p)
    except Exception as e:  # keep the last copy if the download fails
        print("officials download failed:", e)
    ref, crew = {}, defaultdict(dict)
    with open(p, newline="") as f:
        for x in csv.DictReader(f):
            pos = "Down Judge" if x["position"] == "Head Linesman" else x["position"]
            if pos == "Referee":
                ref[x["game_id"]] = x["official_name"].strip()
            crew[x["game_id"]][pos] = x["official_name"].strip()
    return ref, crew


def games():
    out = {}
    with open(os.path.join(RAW, "games.csv"), newline="") as f:
        for g in csv.DictReader(f):
            if g["home_score"] == "":
                continue
            out[g["game_id"]] = g
    return out


def season_stats(season, cur, ref, crew, G):
    flags = defaultdict(lambda: {"h": 0, "a": 0, "yd": 0, "ty": Counter()})
    for x in rows(season, cur):
        if x["penalty"] != "1" or not x["penalty_team"]:
            continue
        d = x["desc"].lower()
        if "declined" in d:
            continue
        gid = x["game_id"]
        if gid not in ref:
            continue
        r = flags[gid]
        r["h" if x["penalty_team"] == x["home_team"] else "a"] += 1
        r["yd"] += int(num(x["penalty_yards"], 0))
        r["ty"][x["penalty_type"] or "Other"] += 1
    recent = defaultdict(list)
    new = lambda: {"g": 0, "fl": 0, "yd": 0, "hfl": 0, "afl": 0, "hw": 0, "pts": 0, "ov": 0, "ovn": 0, "ot": 0, "ty": Counter()}
    lg = new()
    per = defaultdict(new)
    for gid, r in flags.items():
        g = G.get(gid)
        if not g:
            continue
        name = ref[gid]
        hs, as_ = int(num(g["home_score"], 0)), int(num(g["away_score"], 0))
        tl = num(g["total_line"])
        for t in (per[name], lg):
            t["g"] += 1
            t["fl"] += r["h"] + r["a"]
            t["yd"] += r["yd"]
            t["hfl"] += r["h"]
            t["afl"] += r["a"]
            t["hw"] += 1 if hs > as_ else 0.5 if hs == as_ else 0
            t["pts"] += hs + as_
            if tl is not None and hs + as_ != tl:
                t["ovn"] += 1
                t["ov"] += hs + as_ > tl
            t["ot"] += g["overtime"] == "1"
            t["ty"].update(r["ty"])
        recent[name].append([gid, int(g["week"]), g["away_team"], g["home_team"], as_, hs, r["a"], r["h"], r["yd"]])
    fin = lambda t: {**t, "ty": {k: t["ty"][k] for k in TYPES if t["ty"][k]}}
    return {k: fin(v) for k, v in per.items()}, fin(lg), recent


def main():
    cur = current_season()
    ref, crew = officials()
    G = games()
    old = {}
    if os.path.exists(OUT) and "--all" not in sys.argv:
        with open(OUT) as f:
            old = json.load(f)
    seasons = range(FIRST, cur + 1) if not old else [cur]
    lg = {int(k): v for k, v in old.get("lg", {}).items()}
    refs = old.get("refs", {})
    for r in refs.values():
        r["s"] = {int(k): v for k, v in r["s"].items()}
    for s in seasons:
        print("refs", s, flush=True)
        per, L, recent = season_stats(s, cur, ref, crew, G)
        lg[s] = L
        for r in refs.values():
            r["s"].pop(s, None)
        for name, t in per.items():
            refs.setdefault(name, {"s": {}})["s"][s] = t
            if s == cur:
                refs[name]["g"] = sorted(recent[name])
    # each referee's crew from their latest game, and the list of games for the current season only
    last = {}
    for gid, name in ref.items():
        if gid in G and (name not in last or gid > last[name]):
            last[name] = gid
    for name, r in refs.items():
        if name in last:
            c = crew[last[name]]
            r["crew"] = [[p, c[p]] for p in POS if p in c and p != "Referee"]
            r["last"] = int(last[name][:4])
        if cur not in r["s"]:
            r.pop("g", None)
    out = {"seasons": sorted(lg), "cur": cur, "types": TYPES, "lg": lg, "refs": dict(sorted(refs.items()))}
    with open(OUT, "w") as f:
        json.dump(out, f, separators=(",", ":"))
    print("refs:", len(refs), "referees,", sum(1 for r in refs.values() if cur in r["s"]), "this season")


if __name__ == "__main__":
    main()
