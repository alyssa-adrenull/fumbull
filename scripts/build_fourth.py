"""Fourth down decision grades -> web/data/fourth/.

Every fourth down is graded on the decision, not how it turned out: the expected points (EP) of going for it,
punting, and kicking a field goal from that spot are compared, and the call the coach made is checked against
the best one. Expected points use nflverse's EP model (next score, from the offense's side), with:

  go     = P(convert) x EP after a conversion + (1 - P(convert)) x -EP of the opponent's 1st down at the spot
           P(convert) by yards to go; the gain on a conversion is drawn from real conversions' extra yards
  punt   = average EP after punts from that yard line (ep + epa of the punt play), smoothed (35+ yards out only)
  kick   = P(make) by kick distance x 3 + (1 - P(make)) x -EP of the opponent's 1st down at the kick spot
           (or their 20), kicks of 64+ yards not counted as an option

Plays aren't graded in overtime, in the last five minutes of the 4th quarter, or when one side's win chance is
under 5% (late-game clock and score change the best call in ways expected points don't capture).

  fourth/model.json       the fitted pieces above (refit by --all)
  fourth/<season>.json    coaches, teams, games, and every graded play of the season
  fourth/index.json       seasons available and each coach's totals across them

  python3 scripts/build_fourth.py          daily: grade the current season with the saved model
  python3 scripts/build_fourth.py --all    refit the model on the last 7 finished seasons and grade 1999 on

Grades before 2016 use the same model, fit on recent seasons, so they are rougher: coaches went for it far less
often then, and kicking and conversion rates were different.
"""
import json, os, sys
from collections import defaultdict
from pbp_hist import ROOT, rows, num, current_season

OUT = os.path.join(ROOT, "web", "data", "fourth")
FIRST = 1999  # nflverse play by play (with EP, win chance, and coaches) starts here
EARLY = 2016  # seasons before this get a "rougher grades" note on the site (model fit on recent seasons)
FR = {"STL": "LA", "SD": "LAC", "OAK": "LV"}  # games.csv uses the old ids, play by play uses today's
TD = 6.95  # touchdown plus the try, on nflverse's next-score scale
TOSS = 0.15  # EP gap under which two options count as a toss-up
MAXK = 63    # longest kick distance counted as an option


def smooth(arr, w):
    """Weighted moving average over a dict {x: (sum, n)} for x in 1..99."""
    out = {}
    for x in range(1, 100):
        s = n = 0
        for d in range(-w, w + 1):
            v = arr.get(x + d)
            if v:
                k = 1 / (1 + abs(d))
                s += v[0] * k
                n += v[1] * k
        out[x] = s / n if n else None
    return out


def fill(curve):
    """Fill gaps from the nearest known value."""
    xs = [x for x in range(1, 100) if curve.get(x) is not None]
    return {x: curve[x] if curve.get(x) is not None else curve[min(xs, key=lambda k: abs(k - x))] for x in range(1, 100)}


def fit(seasons, cur):
    ep1, conv, gain, punt, fg = defaultdict(lambda: [0, 0]), defaultdict(lambda: [0, 0]), [], defaultdict(lambda: [0, 0]), defaultdict(lambda: [0, 0])
    for s in seasons:
        print("fit", s, flush=True)
        for x in rows(s, cur):
            if x["season_type"] != "REG":
                continue
            y, ytg, ep, epa = num(x["yardline_100"]), num(x["ydstogo"]), num(x["ep"]), num(x["epa"])
            if y is None or ep is None:
                continue
            y = int(y)
            if x["down"] == "1" and ytg == min(10, y):
                ep1[y][0] += ep
                ep1[y][1] += 1
            if x["down"] != "4" or x["penalty"] == "1":
                continue
            pt = x["play_type"]
            if pt in ("run", "pass") and x["qb_kneel"] != "1" and x["qb_spike"] != "1":
                k = min(int(ytg), 16)
                conv[k][0] += x["fourth_down_converted"] == "1"
                conv[k][1] += 1
                if x["fourth_down_converted"] == "1":
                    gain.append(max(0, int(num(x["yards_gained"], 0)) - int(ytg)))
            elif pt == "punt" and epa is not None:
                punt[y][0] += ep + epa
                punt[y][1] += 1
            elif pt == "field_goal":
                d = y + 17
                fg[d][0] += x["field_goal_result"] == "made"
                fg[d][1] += 1
    EP1 = fill(smooth({k: tuple(v) for k, v in ep1.items()}, 2))
    P = smooth({k: tuple(v) for k, v in punt.items() if k >= 30}, 3)
    pc = {k: round(v[0] / v[1], 4) for k, v in sorted(conv.items()) if v[1] >= 15}
    # field goals: by-yard rates smoothed, kept falling with distance
    fgs = smooth({k: tuple(v) for k, v in fg.items()}, 2)
    pm, last = {}, 1.0
    for d in range(18, MAXK + 1):
        v = fgs.get(d) if d < 100 else None
        v = min(last, v if v is not None else last * 0.9)
        pm[d] = round(v, 4)
        last = v
    gain.sort()
    q = [gain[int(i / 20 * (len(gain) - 1))] for i in range(21)]  # 21 quantiles of extra yards on conversions
    return {"ep1": [round(EP1[x], 3) for x in range(1, 100)],
            "punt": [round(P[x], 3) if P.get(x) is not None and x >= 35 else None for x in range(1, 100)],
            "conv": pc, "fg": pm, "gain": q, "seasons": seasons}


class Model:
    def __init__(self, m):
        self.m = m
        self.ep1 = m["ep1"]
        self.conv = {int(k): v for k, v in m["conv"].items()}
        self.fg = {int(k): v for k, v in m["fg"].items()}

    def E(self, y):  # EP of a 1st down y yards from the end zone
        return self.ep1[min(99, max(1, int(round(y)))) - 1]

    def opts(self, y, ytg):
        ks = sorted(self.conv)
        pc = self.conv.get(min(int(ytg), ks[-1])) or self.conv[min(ks, key=lambda k: abs(k - ytg))]
        succ = sum(TD if y - ytg - g <= 0 else self.E(y - ytg - g) for g in self.m["gain"]) / len(self.m["gain"])
        fail = -self.E(100 - y)
        out = {"go": pc * succ + (1 - pc) * fail}
        p = self.m["punt"][min(99, int(y)) - 1]
        if p is not None and y >= 35:
            out["punt"] = p
        d = int(y) + 17
        if d <= MAXK:
            pm = self.fg.get(d, 1.0 if d < 18 else 0)
            out["fg"] = pm * 3 + (1 - pm) * -self.E(min(80, 93 - y))
        return out, pc


def clock(x):
    s = int(num(x["game_seconds_remaining"], 0))
    q = int(num(x["qtr"], 1))
    left = s - (4 - q) * 900 if q <= 4 else s
    return f"{left // 60}:{left % 60:02d}"


def grade(season, M, cur, games):
    plays, coach = [], {}
    for x in rows(season, cur):
        if x["down"] != "4" or x["season_type"] not in ("REG", "POST"):
            continue
        pt = x["play_type"]
        if pt not in ("run", "pass", "punt", "field_goal") or x["qb_kneel"] == "1" or x["qb_spike"] == "1" or x["two_point_attempt"] == "1":
            continue
        y, ytg, wp, q = num(x["yardline_100"]), num(x["ydstogo"]), num(x["wp"]), int(num(x["qtr"], 1))
        if y is None or ytg is None or wp is None:
            continue
        secs = num(x["game_seconds_remaining"], 0)
        if q >= 5 or (q == 4 and secs <= 300) or wp < 0.05 or wp > 0.95:
            continue
        o, pc = M.opts(y, ytg)
        ch = "go" if pt in ("run", "pass") else pt
        if ch not in o:
            continue
        best = max(o, key=o.get)
        lost = o[best] - o[ch]
        second = sorted(o.values())[-2] if len(o) > 1 else -99
        verdict = "r" if lost < TOSS else "w"
        if verdict == "r" and o[best] - second < TOSS:
            verdict = "t"  # toss-up
        team = x["posteam"]
        home = team == x["home_team"]
        c = x["home_coach"] if home else x["away_coach"]
        gid = x["game_id"]
        res = ""
        if ch == "go":
            res = "c" if x["fourth_down_converted"] == "1" else "f"
        elif ch == "fg":
            res = "c" if x["field_goal_result"] == "made" else "f"
        sd = int(num(x["score_differential"], 0))
        plays.append([gid, team, q, clock(x), int(ytg), int(y), ch, best, verdict, round(max(0, lost), 2),
                      round(o["go"], 2), round(o["punt"], 2) if "punt" in o else None, round(o["fg"], 2) if "fg" in o else None,
                      round(pc, 2), res, sd])
        coach.setdefault(gid, {})[team] = c
    # summaries
    C, T, G = {}, {}, {}
    for p in plays:
        gid, team, ch, best, v, lost = p[0], p[1], p[6], p[7], p[8], p[9]
        c = coach[gid][team]
        for d, k in ((C, c), (T, team)):
            r = d.setdefault(k, {"n": 0, "r": 0, "w": 0, "t": 0, "lost": 0.0, "go": 0, "goShould": 0, "goDid": 0, "kickShould": 0, "games": set(), "teams": set()})
            r["n"] += 1
            r[v] += 1
            r["lost"] += lost
            r["go"] += ch == "go"
            r["goShould"] += best == "go"
            r["goDid"] += best == "go" and ch == "go"
            r["kickShould"] += best != "go" and ch == "go"
            r["games"].add(gid)
            r["teams"].add(team)
        g = G.setdefault(gid, {})
        s = g.setdefault(team, [c, 0, 0, 0.0])
        s[1] += 1
        s[2] += v == "w"
        s[3] += lost
    for gid, g in G.items():
        for s in g.values():
            s[3] = round(s[3], 2)
        m = games.get(gid)
        if m:
            g["_"] = [m["week"], m["away"], m["home"], m["as"], m["hs"]]

    def fin(r):
        r["games"] = len(r["games"])
        r["teams"] = sorted(r["teams"])
        r["lost"] = round(r["lost"], 2)
        return r
    return {"season": season, "coaches": {k: fin(v) for k, v in C.items()}, "teams": {k: fin(v) for k, v in T.items()}, "games": G,
            "cols": ["gid", "team", "qtr", "clock", "ytg", "yl", "call", "best", "verdict", "lost", "go", "punt", "fg", "pconv", "res", "margin"],
            "plays": plays}


def games_meta():
    out = {}
    import csv
    with open(os.path.join(ROOT, "raw", "games.csv"), newline="") as f:
        for g in csv.DictReader(f):
            out[g["game_id"]] = {"week": int(g["week"]), "away": FR.get(g["away_team"], g["away_team"]), "home": FR.get(g["home_team"], g["home_team"]),
                                 "as": int(num(g["away_score"], -1)), "hs": int(num(g["home_score"], -1))}
    return out


def main():
    os.makedirs(OUT, exist_ok=True)
    cur = current_season()
    mp = os.path.join(OUT, "model.json")
    full = "--all" in sys.argv
    if full or not os.path.exists(mp):
        last = cur - 1
        m = fit(list(range(last - 6, last + 1)), cur)
        with open(mp, "w") as f:
            json.dump(m, f, separators=(",", ":"))
    with open(mp) as f:
        M = Model(json.load(f))
    games = games_meta()
    seasons = range(FIRST, cur + 1) if full else [cur]
    for s in seasons:
        print("grade", s, flush=True)
        d = grade(s, M, cur, games)
        with open(os.path.join(OUT, f"{s}.json"), "w") as f:
            json.dump(d, f, separators=(",", ":"))
    # index: every season file on disk, and each coach's totals across them
    idx = {"seasons": [], "early": EARLY, "coaches": {}}
    for fn in sorted(os.listdir(OUT)):
        if not fn[:4].isdigit():
            continue
        with open(os.path.join(OUT, fn)) as f:
            d = json.load(f)
        idx["seasons"].append(d["season"])
        # letter grades: coaches with 4+ games ranked by expected points given away per game, in fifths (fourth.js does the same)
        ranked = sorted((c for c, r in d["coaches"].items() if r["games"] >= 4), key=lambda c: d["coaches"][c]["lost"] / d["coaches"][c]["games"])
        letter = {c: "ABCDF"[min(4, i * 5 // len(ranked))] for i, c in enumerate(ranked)}
        for c, r in d["coaches"].items():
            t = idx["coaches"].setdefault(c, {"n": 0, "w": 0, "lost": 0.0, "games": 0, "goShould": 0, "goDid": 0, "seasons": {}})
            for k in ("n", "w", "games", "goShould", "goDid"):
                t[k] += r[k]
            t["lost"] = round(t["lost"] + r["lost"], 2)
            t["seasons"][d["season"]] = [r["teams"], r["n"], r["r"] + r["t"], r["goShould"], r["goDid"], r["lost"], r["games"], letter.get(c, "")]
    with open(os.path.join(OUT, "index.json"), "w") as f:
        json.dump(idx, f, separators=(",", ":"))
    print("fourth: seasons", idx["seasons"], "coaches", len(idx["coaches"]))


if __name__ == "__main__":
    main()
