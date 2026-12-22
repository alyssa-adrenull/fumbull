#!/usr/bin/env python3
"""Football bingo (#bingo): the bank of squares, and which ones have happened in a game.

Two kinds of squares:
  - SQUARES and TEAM_SQUARES mark themselves. Each has a rule that runs over a game's play by play (ESPN's public game
    summary, the one live_scores.py already reads for the drive chart). TEAM_SQUARES come in two copies, one per team.
  - TAP_SQUARES are things to spot on the broadcast, which no feed knows about. People tap those themselves.

live_scores.py calls save() for each live game, which writes web/data/bingo/<game id>.json (not tracked in git):
  {"v": 1, "upd": "...Z", "st": "in_progress"|"final", "hit": {square id: [seconds played, quarter, clock, play text]}}
Everything is worked out again from the first play each time, so a mark goes away if a play is overturned.

The page (web/bingo.js) and the leaderboard (accounts/fumbull_accounts.py) read the squares from
web/data/bingo-bank.json, written by this script. Each self-marking square carries the share of real games it happened
in, which sorts it into easy, medium, and hard so that every card is about as good as any other:
    python3 scripts/bingo.py bank DIR    (DIR: saved ESPN game summaries, *.json, to measure the odds on)
    python3 scripts/bingo.py text        (after rewording a square: keeps the odds already in the bank)
Never reuse an old id for a different square: saved cards refer to squares by id.

"Family" keeps near twins (a 30-yard catch and a 40-yard catch) off the same card.
Standard library only.
"""
import datetime as dt
import glob
import json
import os
import re
import sys
import tempfile
from collections import Counter
from types import SimpleNamespace

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "web", "data")
BANK = os.path.join(DATA, "bingo-bank.json")
OUT = os.path.join(DATA, "bingo")
KEEP_DAYS = 45  # game files stay this long, so a leaderboard card can still be scored a few weeks later

# Play text uses the NFL gamebook's team codes, which differ from ESPN's for six teams.
ID = {"LAR": "LA", "WSH": "WAS"}  # ESPN's codes that differ from the ones in Fumbull's game ids
BOOK = {"BAL": "BLT", "ARI": "ARZ", "CLE": "CLV", "HOU": "HST", "LAR": "LA", "WSH": "WAS"}
NM = r"[A-Z][A-Za-z'.-]*\.\s?(?:St\.\s?)?[A-Z][\w'-]+"  # "J.Allen", "Dr.Jones", "A.St. Brown"
PASS = re.compile(rf"({NM}) pass (incomplete )?(?:(short|deep) (left|right|middle) )?(?:(?:to|intended for) ({NM}))?")
RUN = re.compile(rf"({NM}) (left end|left tackle|left guard|up the middle|right guard|right tackle|right end|scrambles)")
GAIN = re.compile(r"for (-?\d+) yards?|for (no gain)")
FOUL_AT = re.compile(r"PENALTY on ([A-Z]{2,3})(?:-[^,]+)?, [^,]+, \d+ yards?, enforced at (?:([A-Z]{2,3}) )?(\d+)")
KICK = re.compile(rf"({NM}) (\d+) yard field goal is (GOOD|No Good|BLOCKED)([^.]*)", re.I)
PEN = re.compile(r"PENALTY on ([A-Z]{2,3})(?:-[^,]+)?, ([^,]+),(?: (\d+) yards?)?")
OTHER = 1  # sides are 0 (away) and 1 (home), so the other one is OTHER - side


def _secs(clock):
    try:
        m, s = str(clock or "0:00").split(":")
        return int(m) * 60 + int(s)
    except ValueError:
        return 0


def read_play(raw, side_of, book, before, flip=False):
    """One play as the rules below see it."""
    text = " ".join((raw.get("text") or "").split())
    kind = (raw.get("type") or {}).get("text") or ""
    # an overturned call: only what's written after the ruling counts
    final = re.split(r"play was REVERSED\.?", text)[-1].strip() or text
    main, _, two = final.partition("TWO-POINT CONVERSION ATTEMPT")
    p = SimpleNamespace(text=text, kind=kind, q=(raw.get("period") or {}).get("number") or 0)
    p.clock = (raw.get("clock") or {}).get("displayValue") or ""
    p.left = _secs(p.clock)
    p.el = (p.q - 1) * 900 + 900 - p.left if p.q <= 4 else 3600 + (p.q - 5) * 900 + 900 - p.left
    s, e = raw.get("start") or {}, raw.get("end") or {}
    p.off = side_of.get(str((s.get("team") or {}).get("id") or ""))
    p.after = side_of.get(str((e.get("team") or {}).get("id") or ""))
    p.down, p.dist, p.ytg, p.end_down, p.end_ytg = s.get("down") or 0, s.get("distance") or 0, s.get("yardsToEndzone"), e.get("down") or 0, e.get("yardsToEndzone")
    p.pts = [raw.get("awayScore") or 0, raw.get("homeScore") or 0][::-1 if flip else 1]
    p.add = [p.pts[0] - before[0], p.pts[1] - before[1]]
    p.noplay = "No Play" in final
    p.reversed = "REVERSED" in text
    p.challenge = "challenged" in text
    p.review = "Replay Official reviewed" in text
    p.pens = [(book.get(t), what, int(y or 0)) for t, what, y in PEN.findall(final)]
    ok = not p.noplay
    p.td = next((i for i in (0, 1) if ok and "TOUCHDOWN" in main and p.add[i] >= 6), None)  # side that scored one
    body = re.split(r"FUMBLES|MUFFS|Lateral|PENALTY|Penalty on|INTERCEPTED", main)[0]
    g = GAIN.search(body)
    gain = 0 if not g or g[2] else int(g[1])
    kickish = kind in ("Kickoff", "Punt") or " kicks " in main or " punts " in main or "field goal" in main
    ps = PASS.search(main) if ok and not kickish else None
    p.passer = ps[1] if ps else None
    p.target = ps[5] if ps else None
    p.deep = bool(ps and ps[3] == "deep")
    p.picked = bool(ps and "INTERCEPTED" in main)
    p.inc = bool(ps and ps[2])
    p.catch = bool(ps and not p.inc and not p.picked and p.target)
    p.sack = ok and " sacked " in main
    rn = RUN.search(main) if ok and not ps and not kickish and not p.sack else None
    p.runner = rn[1] if rn else None
    p.scramble = bool(rn and rn[2] == "scrambles")
    p.yds = gain if p.catch or rn or p.sack else 0
    foul = FOUL_AT.search(main) if (p.catch or rn) and p.yds > 0 and p.td is None and p.ytg is not None else None
    if foul and p.off is not None and book.get(foul[1]) == p.off:  # a hold downfield: the gain only counts up to the foul
        at = int(foul[3])
        p.yds = max(0, min(p.yds, p.ytg - (100 - at if foul[2] and book.get(foul[2]) == p.off else at)))
    p.spike, p.kneel = ok and "spiked the ball" in main, ok and " kneels " in main
    p.snap = ok and bool(ps or rn or p.sack or p.spike or p.kneel or "FUMBLES (Aborted)" in main)
    p.fumble = ok and "FUMBLES" in main
    lost = re.search(r"RECOVERED by ([A-Z]{2,3})", main) if ok and ("FUMBLES" in main or "MUFFS" in main) else None
    p.muff = ok and "MUFFS" in main
    p.kickoff = ok and " kicks " in main
    p.punt = ok and (" punts " in main or " punt is BLOCKED" in main)
    got = book.get(lost[1]) if lost else None
    p.lost = got is not None and p.off is not None and not kickish and got == OTHER - p.off
    p.ret_lost = got is not None and got == p.off and " punt is BLOCKED" not in main and kickish  # the return team lost it
    p.turnover = p.picked or p.lost or p.ret_lost
    p.blocked = ok and "BLOCKED" in main
    p.touchback = ok and "Touchback" in main
    ret = re.findall(r"for (\d+) yards?", re.split(r"FUMBLES|MUFFS|PENALTY|Penalty on", main)[0]) if p.kickoff or p.punt else []
    p.ret = int(ret[0]) if ret else 0
    m = re.search(r" punts (\d+) yards", main) if p.punt else None
    p.punt_yds = int(m[1]) if m else 0
    p.punt_in = None
    if p.punt:
        m = re.search(r" punts \d+ yards? to ([A-Z]{2,3}) (\d+)", main)
        if m and book.get(m[1]) == OTHER - p.off if p.off is not None else False:
            p.punt_in = int(m[2])
    k = KICK.search(main) if ok else None
    p.fg = int(k[2]) if k else 0
    p.fg_good = bool(k and k[3].upper() == "GOOD")
    p.fg_note = k[4] if k else ""
    xp = re.search(r"extra point is ([^,.]+)", main) if ok else None
    p.xp = None if not xp else xp[1].strip().upper() == "GOOD"
    p.two = bool(two) and ok
    p.two_ok = p.two and "ATTEMPT SUCCEEDS" in two
    p.safety = ok and "SAFETY" in main
    p.timeout = kind == "Timeout"
    first = p.after == p.off and p.end_down == 1
    p.conv = p.snap and p.down in (3, 4) and (first or p.td is not None and p.td == p.off) and not p.lost and not p.picked
    p.stop4 = p.snap and p.down == 4 and not p.conv
    p.first = p.off is not None and not p.lost and not p.picked and p.down > 0 and not p.punt and (
        first and (p.yds >= p.dist > 0 or any(o == OTHER - p.off for o, _, _ in p.pens)) or p.td is not None and p.td == p.off)
    p.tackler = re.findall(NM, (re.search(r"\(([^()]*)\)", main.split("sacked", 1)[-1]) or [None, ""])[1]) if p.sack else []
    p.half = p.end = False
    return p


def two_sides():
    return [Counter(), Counter()]


def new_state():
    """Running totals through the play being looked at."""
    s = SimpleNamespace(pts=[0, 0], by=two_sides(), n=Counter(), tds=[], lead=None, leads=0, ties=0, down_most=[0, 0], first=None,
                        scores=[], qpts=Counter(), catchers=two_sides(), runs=[], streak=[0, 0], last_scored=None, row=0)
    for k in ("py", "ry", "cy", "rec", "car", "ptd", "std", "sk", "cmp"):  # player totals by (side, name)
        setattr(s, k, Counter())
    return s


def add_play(s, p):
    o = p.off
    s.pts = p.pts
    if o is not None:
        d = OTHER - o
        if p.catch:
            s.py[o, p.passer] += p.yds
            s.cy[o, p.target] += p.yds
            s.rec[o, p.target] += 1
            s.cmp[o, p.passer] += 1
            s.catchers[o][p.target] += 1
        if p.runner:
            s.ry[o, p.runner] += p.yds
            s.car[o, p.runner] += 1
        if p.td == o and (p.catch or p.runner):
            s.std[o, p.target if p.catch else p.runner] += 1
            if p.catch:
                s.ptd[o, p.passer] += 1
        if p.sack:
            s.by[d]["sacks"] += 1
            for t in p.tackler:
                s.sk[d, t] += 1 / len(p.tackler)
        if p.snap:
            s.by[o]["plays"] += 1
            s.by[o]["yds"] += p.yds
            s.by[o]["rush"] += p.yds if p.runner else 0
        s.by[o]["fd"] += p.first
        s.by[o]["give"] += p.picked or p.lost
        s.by[d]["give"] += p.ret_lost
        s.by[o]["punts"] += p.punt
        s.by[o]["fg"] += p.fg_good
        s.by[o]["conv3"] += p.conv and p.down == 3
        s.streak[o] = s.streak[o] + 1 if p.catch else 0 if p.inc or p.picked else s.streak[o]
    for side, _, yds in p.pens:
        if side is not None:
            s.by[side]["pens"] += 1
            s.by[side]["peny"] += yds
    for k in ("turnover", "sack", "punt", "picked", "timeout", "touchback", "lost", "challenge", "review", "fg_good"):
        s.n[k] += bool(getattr(p, k))
    s.n["pens"] += len(p.pens)
    if p.timeout:
        s.n["to_row"] += 1
    elif p.snap or p.fg or p.punt or p.kickoff:
        s.n["to_row"] = 0
    if p.td is not None:
        s.tds.append((p.td, p.el, p.q))
        s.by[p.td]["td"] += 1
    for i in (0, 1):
        if p.add[i] > 0:
            s.scores.append((i, p.el, p.q, p.add[i]))
            s.qpts[p.q, i] += p.add[i]
            s.first = i if s.first is None else s.first
            s.row = s.row + 1 if s.last_scored == i else 1
            s.last_scored = i
    diff = p.pts[1] - p.pts[0]
    s.down_most = [max(s.down_most[0], diff), max(s.down_most[1], -diff)]
    now = None if diff == 0 else int(diff > 0)
    if any(p.add) and now is None:
        s.ties += 1
    if now is not None and now != s.lead:
        s.leads += s.lead is not None
        s.lead = now


# ---------- the rules' small helpers ----------
def pen(*names):
    return lambda p, s: any(any(n in what for n in names) for _, what, _ in p.pens)


def most(c, side=None):
    return max((v for (o, _), v in c.items() if side is None or o == side), default=0)


def shows(n):  # the scoreboard has a team on exactly n points
    return lambda p, s: n in p.pts and any(p.add)


def off_td(p):
    return p.td is not None and p.td == p.off and (p.catch or p.runner)


def dst_td(p):
    return p.td is not None and not off_td(p)


def quick(s, secs):  # two touchdowns within secs of each other
    return len(s.tds) > 1 and s.tds[-1][1] - s.tds[-2][1] <= secs


def last2(p):
    return p.q in (2, 4) and p.left <= 120


def total(s):
    return sum(s.pts)


def gap(p):
    return abs(p.pts[0] - p.pts[1])


# (id, text, family, rule(play, state so far, this play included))
SQUARES = [
    # scoring
    ("td1q", "Touchdown in the 1st quarter", "tdq", lambda p, s: p.td is not None and p.q == 1),
    ("td3q", "Touchdown in the 3rd quarter", "tdq", lambda p, s: p.td is not None and p.q == 3),
    ("td4q", "Touchdown in the 4th quarter", "tdq", lambda p, s: p.td is not None and p.q == 4),
    ("td5min", "Touchdown in the first 5 minutes", "early", lambda p, s: p.td is not None and p.el <= 300),
    ("score5min", "Points in the first 5 minutes", "early", lambda p, s: any(p.add) and p.el <= 300),
    ("rush1", "1-yard touchdown run", "rtd", lambda p, s: off_td(p) and p.runner and p.yds == 1),
    ("rushtd10", "Touchdown run of 10 or more yards", "rtd", lambda p, s: off_td(p) and p.runner and p.yds >= 10),
    ("rushtd30", "Touchdown run of 30 or more yards", "rtd", lambda p, s: off_td(p) and p.runner and p.yds >= 30),
    ("passtd5", "Touchdown pass of 5 yards or less", "ptd", lambda p, s: off_td(p) and p.catch and p.yds <= 5),
    ("passtd20", "Touchdown pass of 20 or more yards", "ptd", lambda p, s: off_td(p) and p.catch and p.yds >= 20),
    ("passtd40", "Touchdown pass of 40 or more yards", "ptd", lambda p, s: off_td(p) and p.catch and p.yds >= 40),
    ("scramtd", "Quarterback scrambles for a touchdown", "rtd", lambda p, s: off_td(p) and p.scramble),
    ("td4th", "Touchdown on 4th down", "td4", lambda p, s: off_td(p) and p.down == 4),
    ("td3rd", "Touchdown on 3rd down", "td4", lambda p, s: off_td(p) and p.down == 3),
    ("td1st", "Touchdown on 1st down", "td4", lambda p, s: off_td(p) and p.down == 1),
    ("dtd", "Defensive or special teams touchdown", "dst", lambda p, s: dst_td(p)),
    ("pick6", "Pick-six", "dst", lambda p, s: dst_td(p) and p.picked),
    ("tds2q", "Two touchdowns in the same quarter", "tdrush", lambda p, s: p.td is not None and sum(t[2] == p.q for t in s.tds) >= 2),
    ("tds3q", "Three touchdowns in the same quarter", "tdrush", lambda p, s: p.td is not None and sum(t[2] == p.q for t in s.tds) >= 3),
    ("tdquick", "Two touchdowns within 3 minutes", "tdrush", lambda p, s: p.td is not None and quick(s, 180)),
    ("td2min", "Touchdown in a half's last 2 minutes", "late", lambda p, s: p.td is not None and last2(p)),
    ("score2min", "Points in the 2 minutes before halftime", "late", lambda p, s: any(p.add) and p.q == 2 and p.left <= 120),
    ("score30s", "Points in a half's last 30 seconds", "late", lambda p, s: any(p.add) and p.q in (2, 4) and p.left <= 30),
    ("man2td", "A player scores two touchdowns", "man", lambda p, s: most(s.std) >= 2),
    ("man3td", "A player scores three touchdowns", "man", lambda p, s: most(s.std) >= 3),
    ("two", "2-point try", "two", lambda p, s: p.two),
    ("twook", "Good 2-point try", "two", lambda p, s: p.two_ok),
    ("twono", "Failed 2-point try", "two", lambda p, s: p.two and not p.two_ok),
    ("xpmiss", "Missed or blocked extra point", "xp", lambda p, s: p.xp is False),
    ("safety", "Safety", "safety", lambda p, s: p.safety),
    # kicking
    ("fg", "Field goal in the 1st quarter", "fgq", lambda p, s: p.fg_good and p.q == 1),
    ("fg4q", "Field goal in the 4th quarter", "fgq", lambda p, s: p.fg_good and p.q == 4),
    ("fgshort", "Field goal from under 30 yards", "fgl", lambda p, s: p.fg_good and p.fg < 30),
    ("fg40s", "Field goal from 40 to 49 yards", "fgl", lambda p, s: p.fg_good and 40 <= p.fg <= 49),
    ("fg50", "Field goal from 50 or more yards", "fgl", lambda p, s: p.fg_good and p.fg >= 50),
    ("fg55", "Field goal from 55 or more yards", "fgl", lambda p, s: p.fg_good and p.fg >= 55),
    ("fgmiss", "Missed or blocked field goal", "fgm", lambda p, s: p.fg and not p.fg_good),
    ("fgwide", "Field goal goes wide", "fgm", lambda p, s: p.fg and not p.fg_good and "Wide" in p.fg_note),
    ("fgpost", "Kick hits the upright or crossbar", "fgm", lambda p, s: re.search(r"Hit (Left|Right) Upright|Hit Crossbar", p.text, re.I)),
    ("fg4", "Four field goals made", "fgn", lambda p, s: s.n["fg_good"] >= 4),
    ("fg3", "Three field goals made", "fgn", lambda p, s: s.n["fg_good"] >= 3),
    ("block", "Blocked kick or punt", "block", lambda p, s: p.blocked or p.xp is False and "BLOCKED" in p.text.upper()),
    ("onside", "Onside kick", "onside", lambda p, s: p.kickoff and "onside" in p.text),
    ("kotb", "Kickoff touchback", "ko", lambda p, s: p.kickoff and p.touchback),
    ("ko35", "Kickoff returned 35 or more yards", "ko", lambda p, s: p.kickoff and p.ret >= 35),
    ("ko45", "Kickoff returned 45 or more yards", "ko", lambda p, s: p.kickoff and p.ret >= 45),
    ("kooob", "Kickoff out of bounds or too short", "kobad", pen("Kickoff Out of Bounds", "Kickoff Short")),
    ("punt55", "Punt of 55 or more yards", "puntl", lambda p, s: p.punt_yds >= 55),
    ("punt60", "Punt of 60 or more yards", "puntl", lambda p, s: p.punt_yds >= 60),
    ("puntin10", "Punt downed or caught inside the 10", "puntin", lambda p, s: p.punt and p.punt_in is not None and p.punt_in <= 10 and not p.touchback and not p.ret),
    ("punttb", "Punt into the end zone for a touchback", "puntin", lambda p, s: p.punt and p.touchback),
    ("puntret15", "Punt returned 15 or more yards", "puntr", lambda p, s: p.punt and p.ret >= 15),
    ("puntoob", "Punt goes out of bounds", "puntr", lambda p, s: p.punt and ", out of bounds" in p.text),
    ("faircatch", "Three fair catches", "puntr", lambda p, s: s.n["fc"] >= 3),
    ("punts8", "Eight punts in the game", "puntn", lambda p, s: s.n["punt"] >= 8),
    ("punts5h", "Five punts in the 1st half", "puntn", lambda p, s: s.n["punt"] >= 5 and p.q <= 2),
    ("muff", "Muffed punt or kick", "muff", lambda p, s: p.muff),
    # passing and catching
    ("catch25", "Catch of 25 or more yards", "long", lambda p, s: p.catch and p.yds >= 25),
    ("catch40", "Catch of 40 or more yards", "long", lambda p, s: p.catch and p.yds >= 40),
    ("catch50", "Catch of 50 or more yards", "long", lambda p, s: p.catch and p.yds >= 50),
    ("catchneg", "Catch that loses yards", "neg", lambda p, s: p.catch and p.yds < 0),
    ("catch0", "Catch for no gain", "neg", lambda p, s: p.catch and p.yds == 0),
    ("deep3", "Three deep completions", "deep", lambda p, s: s.n["deep"] >= 3),
    ("deepmiss", "Deep pass falls incomplete on 3rd down", "deep", lambda p, s: p.inc and p.deep and p.down == 3),
    ("py200", "Passer reaches 200 yards", "py", lambda p, s: most(s.py) >= 200),
    ("py250", "Passer reaches 250 yards", "py", lambda p, s: most(s.py) >= 250),
    ("py300", "Passer reaches 300 yards", "py", lambda p, s: most(s.py) >= 300),
    ("ptd2", "Passer throws two touchdowns", "ptdn", lambda p, s: most(s.ptd) >= 2),
    ("ptd3", "Passer throws three touchdowns", "ptdn", lambda p, s: most(s.ptd) >= 3),
    ("cmp8", "Eight completions in a row", "cmp", lambda p, s: max(s.streak) >= 8),
    ("cmp6", "Six completions in a row", "cmp", lambda p, s: max(s.streak) >= 6),
    ("rec6", "A player with six catches", "rec", lambda p, s: most(s.rec) >= 6),
    ("rec8", "A player with eight catches", "rec", lambda p, s: most(s.rec) >= 8),
    ("cy100", "100-yard receiver", "cy", lambda p, s: most(s.cy) >= 100),
    ("cy75", "75-yard receiver", "cy", lambda p, s: most(s.cy) >= 75),
    ("catchers8", "Eight players on one team catch a pass", "catchers", lambda p, s: max(map(len, s.catchers)) >= 8),
    ("spike", "Quarterback spikes the ball", "spike", lambda p, s: p.spike),
    ("ground", "Intentional grounding", "ground", pen("Intentional Grounding")),
    # running
    ("run15", "Run of 15 or more yards", "run", lambda p, s: p.runner and p.yds >= 15),
    ("run20", "Run of 20 or more yards", "run", lambda p, s: p.runner and p.yds >= 20),
    ("run30", "Run of 30 or more yards", "run", lambda p, s: p.runner and p.yds >= 30),
    ("runneg3", "Run that loses 3 or more yards", "runneg", lambda p, s: p.runner and p.yds <= -3),
    ("run0gl", "Run stuffed on 3rd or 4th and 1", "runneg", lambda p, s: p.runner and p.yds <= 0 and p.down >= 3 and p.dist == 1),
    ("scram10", "10-yard quarterback scramble", "scram", lambda p, s: p.scramble and p.yds >= 10),
    ("scram15", "15-yard quarterback scramble", "scram", lambda p, s: p.scramble and p.yds >= 15),
    ("ry50", "A player reaches 50 rushing yards", "ry", lambda p, s: most(s.ry) >= 50),
    ("ry75", "A player reaches 75 rushing yards", "ry", lambda p, s: most(s.ry) >= 75),
    ("ry100", "100-yard rusher", "ry", lambda p, s: most(s.ry) >= 100),
    ("car20", "A player with 20 carries", "car", lambda p, s: most(s.car) >= 20),
    ("car15", "A player with 15 carries", "car", lambda p, s: most(s.car) >= 15),
    ("direct", "Direct snap to a non-quarterback", "trick", lambda p, s: "Direct snap" in p.text and not p.noplay),
    ("lateral", "Lateral on a live play", "trick", lambda p, s: "Lateral to" in p.text and not p.noplay),
    ("elig", "Lineman reports as eligible", "elig", lambda p, s: "reported in as eligible" in p.text),
    ("kneel", "Kneel down", "kneel", lambda p, s: p.kneel),
    # downs and drives
    ("go4", "4th down try in the 1st half", "go", lambda p, s: p.snap and p.down == 4 and p.q <= 2),
    ("conv4", "4th down conversion", "go", lambda p, s: p.conv and p.down == 4),
    ("stop4", "Turnover on downs", "go", lambda p, s: p.stop4),
    ("conv3l", "Conversion on 3rd and 10 or longer", "third", lambda p, s: p.conv and p.down == 3 and p.dist >= 10),
    ("third15", "3rd and 15 or longer", "third", lambda p, s: p.snap and p.down == 3 and p.dist >= 15),
    ("first20", "1st and 20", "first20", lambda p, s: p.down == 1 and p.dist == 20 and p.snap),
    ("goal1", "Play snapped from the 1-yard line", "goal", lambda p, s: p.snap and p.ytg == 1),
    ("goalstop", "Going for it on 4th and goal", "goal", lambda p, s: p.down == 4 and p.ytg is not None and 0 < p.ytg <= 10 and p.dist >= p.ytg and p.snap),
    ("backed", "Snap from inside a team's own 5", "backed", lambda p, s: p.snap and p.ytg is not None and p.ytg >= 95),
    ("drive10", "Touchdown drive of 10 or more plays", "drive", lambda p, s: p.drive and p.drive["td"] and p.drive["plays"] >= 10),
    ("drive80", "Touchdown drive of 80 or more yards", "drive", lambda p, s: p.drive and p.drive["td"] and p.drive["yds"] >= 80),
    ("drive12", "Drive of 12 or more plays", "drive", lambda p, s: p.drive and p.drive["plays"] >= 12),
    ("drive8m", "Drive that takes 8 or more minutes", "drive", lambda p, s: p.drive and p.drive["secs"] >= 480),
    ("fast", "Touchdown drive of 3 plays or fewer", "fast", lambda p, s: p.drive and p.drive["td"] and p.drive["plays"] <= 3),
    ("threeout", "Three and out", "threeout", lambda p, s: p.drive and p.drive["punt"] and p.drive["plays"] <= 3),
    ("threeout4", "Four three and outs", "threeout", lambda p, s: s.n["threeout"] >= 4),
    ("opentd", "Touchdown on either team's first drive", "open", lambda p, s: p.drive and p.drive["td"] and p.drive["nth"] == 1),
    ("openpunt", "Both teams punt on their first drive", "open", lambda p, s: s.n["openpunt"] >= 2),
    # defense and turnovers
    ("int", "Interception", "int", lambda p, s: p.picked),
    ("int2", "Two interceptions", "int", lambda p, s: s.n["picked"] >= 2),
    ("intq1", "Interception in the 1st half", "int", lambda p, s: p.picked and p.q <= 2),
    ("fum", "Fumble", "fum", lambda p, s: p.fumble),
    ("fumlost", "Lost fumble", "fum", lambda p, s: p.lost or p.ret_lost),
    ("fumown", "Team recovers its own fumble", "fum", lambda p, s: p.kind == "Fumble Recovery (Own)" and p.fumble),
    ("strip", "Strip sack", "fum", lambda p, s: p.sack and p.fumble),
    ("to3", "Three turnovers", "ton", lambda p, s: s.n["turnover"] >= 3),
    ("to4", "Four turnovers", "ton", lambda p, s: s.n["turnover"] >= 4),
    ("torz", "Turnover in the red zone", "torz", lambda p, s: p.turnover and p.ytg is not None and p.ytg <= 20 and p.snap),
    ("sackq1", "Sack in the 1st quarter", "sack", lambda p, s: p.sack and p.q == 1),
    ("sack10", "Sack for a loss of 10 or more yards", "sack", lambda p, s: p.sack and p.yds <= -10),
    ("sack3", "Sack on 3rd down", "sack", lambda p, s: p.sack and p.down == 3),
    ("sacks5", "Five sacks in the game", "sackn", lambda p, s: s.n["sack"] >= 5),
    ("sacks7", "Seven sacks in the game", "sackn", lambda p, s: s.n["sack"] >= 7),
    ("man2sk", "A player gets two sacks", "sackman", lambda p, s: most(s.sk) >= 2),
    # penalties
    ("false", "False start", "pfs", pen("False Start")),
    ("false3", "Three false starts", "pfs", lambda p, s: s.n["fs"] >= 3),
    ("hold", "Offensive holding", "phold", pen("Offensive Holding")),
    ("dhold", "Defensive holding", "pdb", pen("Defensive Holding")),
    ("dpi", "Defensive pass interference", "pdb", pen("Defensive Pass Interference")),
    ("dpi25", "Pass interference of 25 or more yards", "pdb", lambda p, s: any("Defensive Pass Interference" in w and y >= 25 for _, w, y in p.pens)),
    ("contact", "Illegal contact", "pdb", pen("Illegal Contact")),
    ("opi", "Offensive pass interference", "popi", pen("Offensive Pass Interference")),
    ("rough", "Unnecessary roughness", "prough", pen("Unnecessary Roughness")),
    ("rtp", "Roughing the passer", "prough", pen("Roughing the Passer")),
    ("mask", "Face mask", "prough", pen("Face Mask")),
    ("unsport", "Taunting or unsportsmanlike conduct", "ptaunt", pen("Taunting", "Unsportsmanlike")),
    ("delay", "Delay of game", "pdelay", pen("Delay of Game")),
    ("offside", "Defense jumps offside", "poff", pen("Defensive Offside", "Encroachment", "Neutral Zone")),
    ("shift", "Illegal formation, shift, or motion", "pform", pen("Illegal Formation", "Illegal Shift", "Illegal Motion")),
    ("men12", "Too many men on the field", "p12", pen("Too Many Men")),
    ("blockback", "Illegal block or chop block", "pblock", pen("Illegal Block", "Chop Block", "Illegal Double", "Illegal Blindside", "Illegal Crackback")),
    ("hands", "Illegal use of hands", "phands", pen("Illegal Use of Hands")),
    ("offset", "Offsetting penalties", "poffset", lambda p, s: "offsetting" in p.text),
    ("declined", "Declined penalty", "pdec", lambda p, s: "declined" in p.text),
    ("tdback", "Touchdown wiped out by a penalty", "pback", lambda p, s: p.noplay and "TOUCHDOWN" in p.text),
    ("big20back", "20-yard play wiped out by a penalty", "pback", lambda p, s: p.noplay and any(int(y) >= 20 for y in re.findall(r"for (\d+) yards", p.text.split("PENALTY")[0]))),
    ("pens2", "Penalties on back-to-back plays", "pstreak", lambda p, s: s.n["penrow"] >= 2),
    ("pens12", "12 penalties in the game", "pnum", lambda p, s: s.n["pens"] >= 12),
    ("pens15", "15 penalties in the game", "pnum", lambda p, s: s.n["pens"] >= 15),
    # replay, clock, and timeouts
    ("chal", "Coach's challenge", "replay", lambda p, s: p.challenge),
    ("chalwon", "Coach wins a challenge", "replay", lambda p, s: p.challenge and p.reversed),
    ("chalost", "Coach loses a challenge", "replay", lambda p, s: p.challenge and "Upheld" in p.text),
    ("overturn", "Call overturned on replay", "replay2", lambda p, s: p.reversed),
    ("review", "Booth review", "replay2", lambda p, s: p.review),
    ("tobacks", "Two timeouts in a row", "timeout", lambda p, s: s.n["to_row"] >= 2),
    ("toearly", "Timeout in the 1st quarter", "timeout", lambda p, s: p.timeout and p.q == 1),
    ("to3early", "Timeout right after halftime", "timeout", lambda p, s: p.timeout and p.q == 3 and p.left >= 600),
    ("ot", "Overtime", "ot", lambda p, s: p.q >= 5),
    # the scoreboard
    ("tie", "Tied after both teams have scored", "tie", lambda p, s: s.ties >= 1 and any(p.add)),
    ("lead1", "Lead change", "lead", lambda p, s: s.leads >= 1),
    ("lead3", "Three lead changes", "lead", lambda p, s: s.leads >= 3),
    ("lead4q", "Lead change in the 4th quarter", "lead", lambda p, s: p.q == 4 and s.n["leadq4"] >= 1),
    ("come10", "10-point deficit erased", "come", lambda p, s: any(s.down_most[i] >= 10 and p.pts[i] >= p.pts[1 - i] for i in (0, 1))),
    ("up14", "A team leads by 14", "blow", lambda p, s: gap(p) >= 14),
    ("up21", "A team leads by 21", "blow", lambda p, s: gap(p) >= 21),
    ("one", "One-point game", "one", lambda p, s: gap(p) == 1),
    ("three", "Three-point game in the 4th quarter", "one", lambda p, s: gap(p) == 3 and p.q == 4),
    ("shows7", "A team has exactly 7 points", "shows", shows(7)),
    ("shows10", "A team has exactly 10 points", "shows", shows(10)),
    ("shows13", "A team has exactly 13 points", "shows", shows(13)),
    ("shows17", "A team has exactly 17 points", "shows", shows(17)),
    ("shows20", "A team has exactly 20 points", "shows", shows(20)),
    ("shows24", "A team has exactly 24 points", "shows", shows(24)),
    ("weird", "Odd score: 5, 8, 11, 15, 18, or 22", "shows", lambda p, s: any(p.add) and any(x in (5, 8, 11, 15, 18, 22) for x in p.pts)),
    ("both10", "Both teams reach 10 points", "both", lambda p, s: min(p.pts) >= 10),
    ("both20", "Both teams reach 20 points", "both", lambda p, s: min(p.pts) >= 20),
    ("sum40", "40 total points", "sum", lambda p, s: total(s) >= 40),
    ("sum50", "50 total points", "sum", lambda p, s: total(s) >= 50),
    ("row3", "One team scores three times in a row", "row", lambda p, s: s.row >= 3),
    ("q14", "A team scores 14 in one quarter", "qpts", lambda p, s: max(s.qpts.values(), default=0) >= 14),
    ("q0", "Scoreless quarter", "q0", lambda p, s: s.n["q0"] >= 1),
    ("htie", "Tied at halftime", "half", lambda p, s: p.half and gap(p) == 0),
    ("h3", "Within 3 points at halftime", "half", lambda p, s: p.half and gap(p) <= 3),
    ("h10", "Lead of 10 or more at halftime", "half", lambda p, s: p.half and gap(p) >= 10),
    ("h30", "30 total points by halftime", "half", lambda p, s: p.q <= 2 and total(s) >= 30),
    ("w3", "Decided by 3 points or fewer", "final", lambda p, s: p.end and gap(p) <= 3),
    ("w8", "Decided by 8 points or fewer", "final", lambda p, s: p.end and gap(p) <= 8),
    ("w17", "Decided by 17 or more", "final", lambda p, s: p.end and gap(p) >= 17),
    ("winner10", "Winner scores in the last 2 minutes", "final", lambda p, s: p.end and gap(p) and any(i == int(p.pts[1] > p.pts[0]) and (q == 4 and el >= 3480 or q > 4) for i, el, q, _ in s.scores)),
]

# One copy per team: {T} is the team's nickname, t its side. (id, text, family, rule(play, state, side))
TEAM_SQUARES = [
    ("first", "{T} score first", "tfirst", lambda p, s, t: s.first == t),
    ("tdrun", "{T} rushing touchdown", "ttd", lambda p, s, t: off_td(p) and p.td == t and p.runner),
    ("tdpass", "{T} passing touchdown", "ttd", lambda p, s, t: off_td(p) and p.td == t and p.catch),
    ("fgood", "{T} field goal", "tfg", lambda p, s, t: p.fg_good and p.off == t),
    ("fg2", "Two {T} field goals", "tfg", lambda p, s, t: s.by[t]["fg"] >= 2),
    ("pts20", "{T} reach 20 points", "tpts", lambda p, s, t: p.pts[t] >= 20),
    ("pts27", "{T} reach 27 points", "tpts", lambda p, s, t: p.pts[t] >= 27),
    ("pts1q", "{T} score in the 1st quarter", "tq", lambda p, s, t: p.add[t] > 0 and p.q == 1),
    ("pts3q", "{T} score in the 3rd quarter", "tq", lambda p, s, t: p.add[t] > 0 and p.q == 3),
    ("run12", "{T} run of 12 or more yards", "trun", lambda p, s, t: p.runner and p.off == t and p.yds >= 12),
    ("catch20", "{T} catch of 20 or more yards", "tcatch", lambda p, s, t: p.catch and p.off == t and p.yds >= 20),
    ("sack", "{T} sack", "tsack", lambda p, s, t: p.sack and p.off == OTHER - t),
    ("sacks3", "Three {T} sacks", "tsack", lambda p, s, t: s.by[t]["sacks"] >= 3),
    ("take", "{T} takeaway", "ttake", lambda p, s, t: s.by[OTHER - t]["give"] >= 1),
    ("takes2", "Two {T} takeaways", "ttake", lambda p, s, t: s.by[OTHER - t]["give"] >= 2),
    ("conv3", "{T} convert five 3rd downs", "tthird", lambda p, s, t: s.by[t]["conv3"] >= 5),
    ("go4", "{T} go for it on 4th down", "tgo", lambda p, s, t: p.snap and p.down == 4 and p.off == t),
    ("fd20", "20 {T} first downs", "tfd", lambda p, s, t: s.by[t]["fd"] >= 20),
    ("yds300", "{T} reach 300 yards", "tyds", lambda p, s, t: s.by[t]["yds"] >= 300),
    ("rush100", "{T} reach 100 rushing yards", "trush", lambda p, s, t: s.by[t]["rush"] >= 100),
    ("pens5", "Five {T} penalties", "tpen", lambda p, s, t: s.by[t]["pens"] >= 5),
    ("pens1q", "{T} penalty in the 1st quarter", "tpen", lambda p, s, t: p.q == 1 and any(o == t for o, _, _ in p.pens)),
    ("punts4", "Four {T} punts", "tpunt", lambda p, s, t: s.by[t]["punts"] >= 4),
    ("opens", "{T} score on their first drive", "topen", lambda p, s, t: p.drive and p.drive["side"] == t and p.drive["nth"] == 1 and p.drive["score"]),
    ("three", "{T} three and out", "topen", lambda p, s, t: p.drive and p.drive["side"] == t and p.drive["punt"] and p.drive["plays"] <= 3),
    ("half", "{T} lead at halftime", "thalf", lambda p, s, t: p.half and p.pts[t] > p.pts[1 - t]),
    ("to", "{T} timeout in the 3rd quarter", "tto", lambda p, s, t: p.timeout and p.q == 3 and p.to_side == t),
    ("wins", "{T} win", "twin", lambda p, s, t: p.end and p.pts[t] > p.pts[1 - t]),
    ("rz", "{T} snap from inside the 10", "trz", lambda p, s, t: p.snap and p.off == t and p.ytg is not None and p.ytg <= 10),
]

# Things to spot on the broadcast. Nobody real is named and no team is singled out, so they fit any game.
TAP_SQUARES = [
    # the crowd
    ("facepaint", "Fan in full face paint"), ("shirtless", "Shirtless fan"), ("shirtcold", "Fan in shorts in the cold"), ("babyears", "Baby wearing big ear muffs"),
    ("signtv", "Homemade sign with the network's name"), ("signfunny", "A sign that makes you laugh"), ("fansleep", "Fan asleep in the stands"), ("fanphone", "Fan staring at their phone"),
    ("fancry", "Fan close to tears"), ("fanprays", "Fan with hands on their head"), ("couplekiss", "Couple caught on camera"), ("kidjersey", "Kid in an oversized jersey"),
    ("oldjersey", "Jersey of a retired player"), ("rivaljersey", "Two rival fans sitting together"), ("costume", "Fan in a full costume"), ("hardhat", "Fan in a hard hat or helmet"),
    ("foamfinger", "Foam finger"), ("towels", "The whole crowd waving towels"), ("wave", "The wave"), ("boo", "The home crowd boos"),
    ("chant", "Crowd chant you can make out"), ("leaving", "Fans leaving early"), ("ballfan", "Player hands or throws a ball to a fan"), ("lambeau", "Player jumps into the stands"),
    ("snackfan", "Fan eating something huge"), ("santa", "Santa hat or holiday sweater"), ("emptyseats", "Shot of empty seats"), ("familybox", "Player's family in the stands"),
    ("celeb", "Celebrity in the crowd"), ("owner", "Owner in a suite"), ("mascot", "Mascot on camera"), ("cheer", "Cheerleaders on camera"),
    # coaches and the sideline
    ("headset", "Coach slams or throws a headset"), ("coachyell", "Coach yells at an official"), ("playcard", "Coach hides behind the play sheet"), ("coachsmile", "Coach actually smiles"),
    ("hoodie", "Coach in a hoodie"), ("coachrun", "Coach runs down the sideline"), ("coachhug", "Coach hugs a player"), ("tablet", "Player studies a tablet on the bench"),
    ("tabletslam", "Someone slams a tablet"), ("bikesl", "Player on the sideline exercise bike"), ("heater", "Player warming up at a heater or fan"), ("capelong", "Player in a long sideline coat"),
    ("kickernet", "Kicker warming up into the net"), ("backupqb", "Shot of the backup quarterback"), ("huddle", "Coach draws a play on a whiteboard"), ("ice", "Player drinks from a squirt bottle"),
    ("scuffle", "Pushing and shoving after the whistle"), ("helmetoff", "A helmet pops off"), ("shoeoff", "A player loses a shoe"), ("eyeblack", "Wild eye black design"),
    # players and officials
    ("celebgroup", "Group touchdown celebration"), ("dance", "Touchdown dance"), ("spikeball", "Huge ball spike after a touchdown"), ("firstsignal", "Player signals first down"),
    ("kneelpray", "Player points to the sky"), ("jerseyswap", "Jersey swap after the game"), ("handslap", "Opponents help each other up"), ("trashtalk", "Trash talk caught on camera"),
    ("flagtoss", "Slow motion shot of a flag landing"), ("refmic", "Referee's microphone cuts out"), ("refhuddle", "Officials huddle to talk it over"), ("refhit", "Official gets knocked over"),
    ("chains", "Chains come out for a measurement"), ("refwrong", "Referee names the wrong team or number"), ("divecatch", "Diving catch"), ("onehand", "One-handed catch"),
    ("drop", "Wide open drop"), ("tiptoe", "Toe-tap catch on the sideline"), ("hurdle", "Player hurdles a defender"), ("stiffarm", "Nasty stiff arm"),
    ("truck", "Ball carrier runs somebody over"), ("batted", "Pass batted at the line"), ("bobble", "Bobbled snap"), ("overthrow", "Pass thrown into the bench"),
    ("fakespike", "The camera falls for a play fake"), ("bigman", "Lineman touches the ball"), ("punterhit", "Kicker or punter makes a tackle"), ("tippedcatch", "Tipped pass gets caught"),
    # the booth
    ("bstat", "Announcer uses a very specific stat"), ("bcollege", "Announcer mentions a player's college"), ("bhow", "Booth says \"How about that\""), ("bphys", "Booth says \"physical\""),
    ("bplaymaker", "Booth says \"playmaker\""), ("bmoment", "Booth says \"momentum\""), ("bcomplement", "\"Complementary football\""), ("bgottahave", "Booth says \"got to have it\""),
    ("bwindow", "Booth says \"tight window\""), ("bweather", "Announcer talks about the weather"), ("bfood", "Announcer talks about food"), ("bplaying", "Announcer brings up their playing days"),
    ("bname", "Announcer gets a name wrong"), ("bdisagree", "Announcers disagree on a call"), ("brules", "Rules expert gets called in"), ("bplayoffs", "Playoff picture graphic"),
    ("btele", "Announcer draws on the screen"), ("bsideline", "Sideline reporter injury update"), ("bcoachquote", "Reporter quotes a coach from halftime"), ("blaugh", "The booth cracks up laughing"),
    ("bnextgen", "Speed or tracking stat on screen"), ("bfantasy", "Fantasy football gets a mention"), ("brecord", "Record or milestone graphic"), ("bbrother", "Announcer mentions a player's family"),
    # the broadcast
    ("skyline", "City skyline shot"), ("aerial", "Stadium from the air"), ("landmark", "Local food or landmark shot"), ("skycam", "Overhead shot behind the quarterback"),
    ("micd", "Mic'd up clip"), ("oldclip", "Throwback highlight from a past season"), ("babyphoto", "Childhood or college photo of a player"), ("missedplay", "Broadcast misses the snap"),
    ("graphicwrong", "Mistake in a graphic"), ("lensflare", "Water or snow on the camera lens"), ("breath", "You can see a player's breath"), ("anthem", "Clip of the anthem or a flyover"),
    ("adtruck", "Truck commercial"), ("adinsure", "Insurance commercial"), ("adpizza", "Pizza or wings commercial"), ("adbeer", "Beer commercial"),
    ("admeds", "Medicine commercial with side effects"), ("adplayer", "Commercial with a current player in it"), ("adphone", "Phone company commercial"), ("admovie", "Movie trailer"),
    ("adshow", "Promo for the network's own show"), ("adtwice", "The same commercial twice in a row"), ("adkickoff", "Commercial, kickoff, commercial"), ("addog", "Commercial with a dog in it"),
    # your watch party
    ("pnap", "Someone at your place falls asleep"), ("pspill", "Someone spills a drink or snack"), ("pyell", "Someone yells at the TV"), ("prule", "Someone asks what a rule means"),
    ("pstand", "Everyone in the room stands up"), ("pcoach", "Someone says they could coach better"), ("pref", "Someone blames the refs"), ("psnack", "The good snacks run out"),
    ("ptext", "A friend texts you about the game"), ("pjinx", "Someone jinxes it"), ("psuper", "Someone switches seats for luck"), ("ppet", "A pet interrupts the game"),
]


def marks(summary, home=None):
    """(hit, over): every self-marking square that has happened, {id: [seconds played, quarter, clock, play text]}.
    home: the home team's code in Fumbull's game id, in case ESPN lists a neutral-site game the other way round."""
    comp = ((summary.get("header") or {}).get("competitions") or [{}])[0]
    side_of, book = {}, {}
    teams = comp.get("competitors") or []
    flip = home is not None and any(c.get("homeAway") == "away" and ID.get((c.get("team") or {}).get("abbreviation"), (c.get("team") or {}).get("abbreviation")) == home for c in teams)
    for c in teams:
        i = int((c.get("homeAway") == "home") != flip)
        ab = (c.get("team") or {}).get("abbreviation") or ""
        side_of[str(c.get("id") or (c.get("team") or {}).get("id"))] = i
        book[ab] = book[BOOK.get(ab, ab)] = i
    over = (((comp.get("status") or {}).get("type") or {}).get("state")) == "post"
    dd = summary.get("drives") or {}
    drives = list(dd.get("previous") or [])
    cur = dd.get("current")
    if cur and not any(d.get("id") == cur.get("id") for d in drives):
        drives.append(cur)
    s, hit, seen, nth = new_state(), {}, set(), [0, 0]
    last_q, last_text = 1, [""]

    def check(p):
        # drives can end on a clock stoppage: show the last real play instead
        shown = last_text[0] if p.kind in ("Official Timeout", "Two-minute warning") and last_text[0] else p.text
        last_text[0] = shown
        for sid, _, _, rule in SQUARES:
            if sid not in hit and rule(p, s):
                hit[sid] = [p.el, p.q, p.clock, shown[:200]]
        for sid, _, _, rule in TEAM_SQUARES:
            for t in (0, 1):
                k = f"{sid}.{'ah'[t]}"
                if k not in hit and rule(p, s, t):
                    hit[k] = [p.el, p.q, p.clock, shown[:200]]

    def marker(q, text, **flags):  # the end of a half or of the game, as a play with nothing in it
        p = read_play({"period": {"number": q}, "clock": {"displayValue": "0:00"}, "awayScore": s.pts[0], "homeScore": s.pts[1], "text": text}, side_of, book, s.pts)
        p.drive, p.to_side = None, None
        for k, v in flags.items():
            setattr(p, k, v)
        check(p)

    def quarter_over(q):
        if q <= 4 and not (s.qpts[q, 0] or s.qpts[q, 1]):
            s.n["q0"] += 1
        marker(q, f"End of quarter {q}", half=q == 2)

    for d in drives:
        side = side_of.get(str((d.get("team") or {}).get("id") or ""))
        plays = d.get("plays") or []
        done = bool(d.get("result") or d.get("displayResult"))
        res = (d.get("displayResult") or "").lower()
        if side is not None and d.get("offensivePlays"):
            nth[side] += 1
        for i, raw in enumerate(plays):
            if raw.get("id") in seen:
                continue
            seen.add(raw.get("id"))
            p = read_play(raw, side_of, book, s.pts, flip)
            while last_q < p.q:
                quarter_over(last_q)
                last_q += 1
            p.to_side = None
            if p.timeout:
                m = re.search(r"by ([A-Z]{2,3})\b", p.text)
                p.to_side = book.get(m[1]) if m else None
            p.drive = None
            if done and i == len(plays) - 1 and side is not None and d.get("offensivePlays"):
                m = _secs((d.get("timeElapsed") or {}).get("displayValue"))
                # a drive touchdown, and not the other team's: ESPN calls those "Interception Touchdown" and so on
                p.drive = {"side": side, "nth": nth[side], "plays": d["offensivePlays"], "yds": d.get("yards") or 0, "secs": m,
                           "td": res == "touchdown", "score": res in ("touchdown", "field goal"), "punt": res == "punt"}
                s.n["threeout"] += p.drive["punt"] and d["offensivePlays"] <= 3
                s.n["openpunt"] += p.drive["punt"] and nth[side] == 1
            s.n["fc"] += "fair catch by" in p.text and not p.noplay
            s.n["fs"] += any("False Start" in w for _, w, _ in p.pens)
            s.n["deep"] += p.catch and p.deep
            if p.snap or p.pens or p.kickoff or p.punt or p.fg:
                s.n["penrow"] = s.n["penrow"] + 1 if p.pens else 0
            was = s.leads
            add_play(s, p)
            s.n["leadq4"] += s.leads > was and p.q == 4
            check(p)
    if over and seen:
        q = max(last_q, 4)
        while last_q < q:
            quarter_over(last_q)
            last_q += 1
        if last_q == 4:
            quarter_over(4)
        marker(q, "Final", end=True)
    return hit, over


def save(gid, summary, st):
    """Write web/data/bingo/<gid>.json from a game summary. Returns whether the feed says the game is over: the
    squares about the final score wait for that. Writes nothing before the first play."""
    if not (summary.get("drives") or {}):
        return False
    hit, over = marks(summary, gid.split("_")[-1])
    os.makedirs(OUT, exist_ok=True)
    with tempfile.NamedTemporaryFile("w", dir=OUT, delete=False, suffix=".tmp") as f:
        json.dump({"v": 1, "upd": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"), "st": "final" if over else st, "hit": hit}, f, separators=(",", ":"))
    os.chmod(f.name, 0o644)
    os.replace(f.name, os.path.join(OUT, f"{gid}.json"))
    return over


def prune():
    """Drop game files older than KEEP_DAYS."""
    old = dt.datetime.now().timestamp() - KEEP_DAYS * 86400
    for f in glob.glob(os.path.join(OUT, "*")):
        try:
            if os.path.getmtime(f) < old:
                os.remove(f)
        except OSError:
            pass


def tier(odds):
    return 0 if odds >= 0.66 else 1 if odds >= 0.36 else 2


def write_bank(odds, games):
    """odds: {id: share of games}; a team square's odds are the average of its two copies."""
    auto = [{"id": i, "t": t, "f": f, "o": round(odds.get(i, 0), 3), "k": tier(odds.get(i, 0))} for i, t, f, _ in SQUARES]
    auto += [{"id": i, "t": t, "f": f, "o": round(odds.get(i + ".", 0), 3), "k": tier(odds.get(i + ".", 0)), "team": 1} for i, t, f, _ in TEAM_SQUARES]
    ids = [x["id"] + ("." if x.get("team") else "") for x in auto] + ["~" + i for i, _ in TAP_SQUARES]
    if len(ids) != len(set(ids)):
        raise SystemExit("A square id is used twice")
    with open(BANK, "w") as f:
        json.dump({"games": games, "auto": auto, "tap": [{"id": i, "t": t} for i, t in TAP_SQUARES]}, f, ensure_ascii=False, separators=(",", ":"))
        f.write("\n")
    return auto


def main():
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "bank" and len(sys.argv) > 2:
        n, seen = 0, Counter()
        for path in sorted(glob.glob(os.path.join(sys.argv[2], "*.json"))):
            with open(path) as f:
                hit, over = marks(json.load(f))
            if not over:
                continue
            n += 1
            for k in hit:
                seen[k] += 1
                if k[-2:] in (".a", ".h"):
                    seen[k[:-1]] += 0.5
        if not n:
            raise SystemExit("No finished games in that folder")
        auto = write_bank({k: v / n for k, v in seen.items()}, n)
    elif cmd == "text":
        with open(BANK) as f:
            old = json.load(f)
        auto = write_bank({x["id"] + ("." if x.get("team") else ""): x["o"] for x in old["auto"]}, old["games"])
    else:
        raise SystemExit(__doc__)
    print(f"{len(SQUARES)} squares, {len(TEAM_SQUARES)} per team, {len(TAP_SQUARES)} to tap; easy, medium, hard:", [sum(x["k"] == k for x in auto) for k in (0, 1, 2)])


if __name__ == "__main__":
    main()
