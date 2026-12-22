#!/usr/bin/env python3
"""The Super Bowl prop sheet (#props): its questions, and how each one came out. Also the score by quarter for
Super Bowl squares (#squares).

During the game live_scores.py calls save() with ESPN's public game summary (the one it already reads for the drive
chart), which writes web/data/superbowl-live.json (not tracked in git) for the accounts server:
  {"season", "gid", "upd", "st": "in_progress"|"final", "a", "h", "score": [away, home],
   "q": [[away, home] at the end of the 1st quarter, halftime, the 3rd quarter, and the game, as each one ends],
   "res": {question id: [right answers]}, only once an answer can't change}

Three answers no feed has (MVP, coin toss, and Gatorade color) are typed into web/data/superbowl-hand.json after the
game. Anything there wins over the feed, so it can also fix a wrong or missing result, "q" included:
  {"2026": {"res": {"mvp": ["aqb"], "coin": ["heads"], "gatorade": ["orange"]}}}

The page (web/props.js) and the server (accounts/fumbull_accounts.py) read the questions from
web/data/superbowl-props.json. It carries how often each answer has been right in every Super Bowl since the 1999
season, graded by the same rules from nflverse's play by play. Run this once a season, or after changing a question:
    python3 scripts/superbowl.py bank
Never change what a saved id means: picks are stored by id. Standard library only.
"""
import datetime as dt
import glob
import json
import os
import re
import sys
import tempfile

from espn_common import ABBR

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "web", "data")
BANK, OUT = os.path.join(DATA, "superbowl-props.json"), os.path.join(DATA, "superbowl-live.json")

YN = [("yes", "Yes"), ("no", "No")]
SIDES = [("AFC", "{AFC}"), ("NFC", "{NFC}")]
# (id, section, question, [(answer id, text)]); {AFC} and {NFC} become the two teams
PROPS = [
    ("win", "The result", "Who wins the Super Bowl?", SIDES),
    ("margin", "The result", "How many points do they win by?", [("m3", "1 to 3"), ("m7", "4 to 7"), ("m14", "8 to 14"), ("m15", "15 or more")]),
    ("total", "The result", "How many points are scored in all?", [("t39", "39 or fewer"), ("t49", "40 to 49"), ("t59", "50 to 59"), ("t60", "60 or more")]),
    ("half", "The result", "Who leads at halftime?", [*SIDES, ("tie", "Tied")]),
    ("hiq", "The result", "Which quarter has the most points?", [("1", "1st"), ("2", "2nd"), ("3", "3rd"), ("4", "4th")]),
    ("mvp", "The result", "Who is the MVP?", [("aqb", "{AFC} quarterback"), ("nqb", "{NFC} quarterback"), ("aoth", "Another {AFC} player"), ("noth", "Another {NFC} player")]),
    ("coin", "First things first", "How does the coin toss land?", [("heads", "Heads"), ("tails", "Tails")]),
    ("first", "First things first", "Who scores first?", SIDES),
    ("firsthow", "First things first", "What is the first score of the game?", [("td", "Touchdown"), ("fg", "Field goal"), ("sf", "Safety")]),
    ("firsttd", "First things first", "How is the first touchdown scored?", [("pass", "Pass"), ("run", "Run"), ("dst", "Return, recovery, or block")]),
    ("firstwin", "First things first", "Does the team that scores first win?", YN),
    ("tds", "Scoring", "How many touchdowns are scored?", [("d3", "3 or fewer"), ("d5", "4 or 5"), ("d7", "6 or 7"), ("d8", "8 or more")]),
    ("longtd", "Scoring", "How long is the longest touchdown?", [("l19", "19 yards or less"), ("l39", "20 to 39 yards"), ("l59", "40 to 59 yards"), ("l60", "60 yards or more")]),
    ("longfg", "Scoring", "How long is the longest field goal made?", [("f39", "39 yards or less"), ("f49", "40 to 49 yards"), ("f50", "50 yards or more"), ("f0", "No field goals")]),
    ("dst", "Scoring", "Is there a touchdown on a return, recovery, or block?", YN),
    ("two", "Scoring", "Does either team make a 2-point conversion?", YN),
    ("lead4", "Scoring", "Does the lead change hands in the 4th quarter or overtime?", YN),
    ("pass300", "Players and plays", "Does anyone pass for 300 yards?", YN),
    ("rush100", "Players and plays", "Does anyone run for 100 yards?", YN),
    ("rec100", "Players and plays", "Does anyone reach 100 receiving yards?", YN),
    ("give", "Players and plays", "How many turnovers are there?", [("g1", "0 or 1"), ("g2", "2"), ("g3", "3"), ("g4", "4 or more")]),
    ("sacks", "Players and plays", "How many sacks are there?", [("s3", "3 or fewer"), ("s5", "4 or 5"), ("s7", "6 or 7"), ("s8", "8 or more")]),
    ("gatorade", "Players and plays", "What color is the Gatorade bath?", [("orange", "Orange"), ("yellow", "Yellow or green"), ("blue", "Blue"), ("purple", "Purple"), ("clear", "Clear or water"), ("other", "Another color, or none")]),
]


def _int(v):
    try:
        return int(float(v))
    except (TypeError, ValueError):
        return 0


def bucket(n, *steps):
    """The first answer whose top number n fits under; the last step has no top."""
    return next(i for top, i in steps if top is None or n <= top)


def read(summary, home=None):
    """What a game summary says so far. home: the home team in Fumbull's game id, in case ESPN lists it the other way."""
    comp = summary["header"]["competitions"][0]
    side = {c["homeAway"]: c for c in comp["competitors"]}
    code = lambda c: ABBR.get(c["team"]["abbreviation"], c["team"]["abbreviation"])
    order = [side["away"], side["home"]]
    flip = home is not None and code(order[0]) == home
    if flip:
        order.reverse()
    ids = [str(c["team"]["id"]) for c in order]
    kind = comp["status"]["type"]
    over, period = kind.get("state") == "post", _int(comp["status"].get("period"))
    if over:
        ended = 4
    else:  # a quarter has ended once the next one starts, or while the feed says it's the break after it
        ended = min(3, period - (not re.search(r"END_PERIOD|HALFTIME", kind.get("name") or "")))
    lines = [[_int(x.get("displayValue", x.get("value"))) for x in c.get("linescores") or []] for c in order]
    q = [[sum(x[:n]) for x in lines] for n in range(1, ended + 1) if n < 4]
    score = [_int(c.get("score")) for c in order]
    if over:
        q.append(score)
    plays = []
    for p in summary.get("scoringPlays") or []:
        pts = [_int(p.get("awayScore")), _int(p.get("homeScore"))][::-1 if flip else 1]
        text, how = " ".join((p.get("text") or "").split()), ((p.get("type") or {}).get("text") or "")
        yds = re.search(r"(\d+) (?:Yd|Yard|yd)", text)
        t = "td" if "Touchdown" in how else "fg" if "Field Goal" in how else "sf" if "Safety" in how else ""
        if t == "td":
            t = "pass" if "Passing" in how else "run" if "Rushing" in how else "dst"
        two = bool(re.search(r"two.?point", f"{text} {how}", re.I)) and not re.search(r"fail|no good|incomplete", text, re.I)
        plays.append({"side": ids.index(str((p.get("team") or {}).get("id"))) if str((p.get("team") or {}).get("id")) in ids else None,
                      "t": t, "yds": int(yds[1]) if yds else 0, "two": two, "pts": pts, "q": _int((p.get("period") or {}).get("number"))})
    stat, best = {"turnovers": 0, "sacksYardsLost": 0}, {"passing": 0, "rushing": 0, "receiving": 0}
    box, found = summary.get("boxscore") or {}, set()
    for t in box.get("teams") or []:
        for s in t.get("statistics") or []:
            if s.get("name") in stat:
                stat[s["name"]] += _int(str(s.get("displayValue")).split("-")[0])
                found.add(s["name"])
    for t in box.get("players") or []:
        for s in t.get("statistics") or []:
            if s.get("name") in best:
                i = s["keys"].index(s["name"] + "Yards")
                best[s["name"]] = max([best[s["name"]], *(_int(a["stats"][i]) for a in s.get("athletes") or [] if len(a.get("stats") or []) > i)])
                found.add(s["name"])
    return {"teams": [code(c) for c in order], "over": over, "score": score, "q": q, "lines": lines, "plays": plays, "stat": stat, "best": best, "found": found}


def grade(g, conf):
    """{question id: [right answers]} for everything already settled. conf: {team: "AFC" or "NFC"}."""
    over, plays, side = g["over"], g["plays"], [conf[t] for t in g["teams"]]
    res, (a, h) = {}, g["score"]
    ahead = lambda p: None if p[0] == p[1] else side[p[1] > p[0]]
    yn = lambda k, yes, known=True: res.update({k: ["yes"]}) if yes else res.update({k: ["no"]}) if over and known else None
    tds = [p for p in plays if p["t"] in ("pass", "run", "dst")]
    if plays and plays[0]["t"] and plays[0]["side"] is not None:
        res["first"], res["firsthow"] = [side[plays[0]["side"]]], [plays[0]["t"] if plays[0]["t"] in ("fg", "sf") else "td"]
    if tds:
        res["firsttd"] = [tds[0]["t"]]
    if len(g["q"]) >= 2:
        res["half"] = [ahead(g["q"][1]) or "tie"]
    yn("dst", any(p["t"] == "dst" for p in tds))
    yn("two", any(p["two"] for p in plays))
    lead, change = None, False
    for p in plays:
        now = ahead(p["pts"])
        if now and lead and now != lead and p["q"] >= 4:
            change = True
        lead = now or lead
    yn("lead4", change)
    for k, name, n in (("pass300", "passing", 300), ("rush100", "rushing", 100), ("rec100", "receiving", 100)):
        if over:  # yards can be taken back, so these wait for the final
            yn(k, g["best"][name] >= n, name in g["found"])
    if over:
        res["win"] = [ahead((a, h))]
        res["margin"] = [bucket(abs(a - h), (3, "m3"), (7, "m7"), (14, "m14"), (None, "m15"))]
        res["total"] = [bucket(a + h, (39, "t39"), (49, "t49"), (59, "t59"), (None, "t60"))]
        by = [sum(x[i] for x in g["lines"]) for i in range(4)] if all(len(x) >= 4 for x in g["lines"]) else []
        if by:
            res["hiq"] = [str(i + 1) for i, n in enumerate(by) if n == max(by)]  # a tie: either quarter is right
        if "first" in res:
            res["firstwin"] = ["yes" if res["first"] == res["win"] else "no"]
        res["tds"] = [bucket(len(tds), (3, "d3"), (5, "d5"), (7, "d7"), (None, "d8"))]
        res.setdefault("firsttd", [])  # no touchdown at all: nobody is right
        res["longtd"] = [bucket(max(p["yds"] for p in tds), (19, "l19"), (39, "l39"), (59, "l59"), (None, "l60"))] if tds else []
        fg = max((p["yds"] for p in plays if p["t"] == "fg"), default=None)
        res["longfg"] = ["f0" if fg is None else bucket(fg, (39, "f39"), (49, "f49"), (None, "f50"))]
        if "turnovers" in g["found"]:
            res["give"] = [bucket(g["stat"]["turnovers"], (1, "g1"), (2, "g2"), (3, "g3"), (None, "g4"))]
        if "sacksYardsLost" in g["found"]:
            res["sacks"] = [bucket(g["stat"]["sacksYardsLost"], (3, "s3"), (5, "s5"), (7, "s7"), (None, "s8"))]
    return res


def confs():
    with open(os.path.join(DATA, "teams.json")) as f:
        return {t["id"]: t["conf"] for t in json.load(f)}


def write(path, obj):
    with tempfile.NamedTemporaryFile("w", dir=os.path.dirname(path), delete=False, suffix=".tmp") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
        f.write("\n")
    os.chmod(f.name, 0o644)
    os.replace(f.name, path)


def save(gid, summary):
    """Write superbowl-live.json. Returns whether the feed itself says the game is over."""
    season, _, a, h = gid.split("_")
    g = read(summary, h)
    write(OUT, {"season": int(season), "gid": gid, "upd": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                "st": "final" if g["over"] else "in_progress", "a": a, "h": h, "score": g["score"], "q": g["q"], "res": grade(g, confs())})
    return g["over"]


def read_past(g, box):
    """The same as read(), from a finished game in web/data/pastgames and its rows in web/data/history/box."""
    teams, plays, was = [g["away"], g["home"]], [], [0, 0]
    lines = [[0] * 5, [0] * 5]
    for p in g["plays"]:
        q, off, kind, text, pts = p[0], p[2], p[6], p[10], [p[12], p[11]]
        add = [x - y for x, y in zip(pts, was)]
        if not any(add):
            continue
        side, n = (0, add[0]) if add[0] else (1, add[1])
        yds = re.findall(r"for (\d+) yards?, TOUCHDOWN", text)
        fg = re.search(r"(\d+) yard field goal is GOOD", text)
        t = "" if n < 2 else "sf" if "SAFETY" in text else "fg" if n == 3 else "" if n == 2 else kind if kind in ("pass", "run") and teams[side] == off else "dst"
        plays.append({"side": side, "t": t, "yds": int(yds[-1]) if yds else int(fg[1]) if fg else 0, "two": n == 2 and t == "", "pts": pts, "q": q})
        lines[side][min(q, 5) - 1] += n
        was = pts
    lost, short = 0, {"BLT": "BAL", "ARZ": "ARI", "CLV": "CLE", "HST": "HOU", "RAM": "STL"}
    for p in g["plays"]:  # fumbles and muffed kicks the other team ended up with
        got = re.findall(r"RECOVERED by ([A-Z]{2,3})", p[10].split("REVERSED")[-1])
        if got and p[6] != "no_play" and p[2] in teams and "onside" not in p[10]:
            lost += short.get(got[-1], got[-1]) != (teams[1 - teams.index(p[2])] if p[6] == "punt" or "INTERCEPTED" in p[10] else p[2])
    tot = lambda k: sum(r.get(k, 0) for r in box)
    q = [[sum(x[:n]) for x in lines] for n in (1, 2, 3)] + [[g["as"], g["hs"]]]
    return {"teams": teams, "over": True, "score": q[3], "q": q, "lines": lines, "plays": plays, "found": {"turnovers", "sacksYardsLost", "passing", "rushing", "receiving"},
            "stat": {"turnovers": tot("passing_interceptions") + lost, "sacksYardsLost": tot("sacks_suffered")},
            "best": {k: max(r.get(c, 0) for r in box) for k, c in (("passing", "passing_yards"), ("rushing", "rushing_yards"), ("receiving", "receiving_yards"))}}


def past_games():
    """(season, reading) for the Super Bowl of every finished season since 1999."""
    for path in sorted(glob.glob(os.path.join(DATA, "pastgames", "*-2[12].json"))):
        year, wk = map(int, os.path.basename(path)[:-5].split("-"))
        if wk != (22 if year >= 2021 else 21):
            continue
        with open(path) as f, open(os.path.join(DATA, "history", "box", f"{year}-{wk}.json")) as b:
            (gid, g), box = next(iter(json.load(f).items())), json.load(b)
        rows = [{box["cols"][i]: v for i, v in zip(r[4][::2], r[4][1::2])} for r in box["g"][gid]]
        yield year, read_past(g, rows)


def bank():
    conf, seen = confs(), {}
    with open(os.path.join(DATA, "legacy", "superbowls.json")) as f:
        mvp = {s["season"]: s["mvp"] for s in json.load(f)["sb"] if s.get("mvp")}
    years = []
    for year, g in past_games():
        g["teams"] = [ABBR.get(t, t) for t in g["teams"]]
        res = grade(g, conf)
        if year in mvp:
            res["mvp"] = sorted({conf[ABBR.get(m[2], m[2])][0].lower() + ("qb" if m[1] == "QB" else "oth") for m in mvp[year]})
        years.append(year)
        for k, v in res.items():
            seen.setdefault(k, []).extend(v)
    write(BANK, {"games": len(years), "from": min(years), "to": max(years), "props": [
        {"id": i, "sec": sec, "q": q, "a": [{"id": o, "t": t, **({"n": seen[i].count(o)} if i in seen else {})} for o, t in opts]}
        for i, sec, q, opts in PROPS]})
    print(f"{len(PROPS)} questions, {len(years)} past Super Bowls ({min(years)} to {max(years)} seasons)")


if __name__ == "__main__":
    if sys.argv[1:] != ["bank"]:
        raise SystemExit(__doc__)
    bank()
