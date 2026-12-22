"""Mini games (#games, #play-<game>) -> web/data/minigames/players.json and web/data/minigames/daily.json.

  python3 scripts/build_minigames.py   (daily, after build_history.py and build_data.py)

players.json: every player in the history files (1999 to the last finished season), plus this season's team
for anyone in players.json. {"first", "last", "P": {id: [name, pos, stints, ach]}}
  stints = [[team, from, to], ...] in order, team ids as they were that season (OAK, SD, STL ...);
           a stint is a run of seasons in a row with the same team.
  ach    = achievement codes for the grid: p4k (4,000-yard passing season), r1k (1,000 rushing yards),
           c1k (1,000 receiving yards), td10 (10+ rushing and receiving TDs), s10 (10+ sacks), i5 (5+
           interceptions), sb (on a Super Bowl winner), r1 (first-round pick).

days/<n>.json: one file per puzzle number (#1 is 17 Dec 2026, like daily trivia), always reaching 400 days
past today. Files already written are kept as they are, so a puzzle never changes once it exists (a file from
before a game was added only gets that game's puzzle added; the web
page and the accounts server both read them). Each day:
  hl    Higher or lower: 40 rounds [stat, [id, year, team, value], [id, year, team, value]]
  gp    Guess the player: [id, year, team, pos, [[label, value], ...]] one season's stat line
  cp    Career path: [id, college, draft]
  rs    Name the roster: [team, year, team name, roster size]
  fs    Final score: [gid, week, round, date, away, home, away score, home score, away name, home name, ot]
  grid  {"r": [3 criteria], "c": [3 criteria]}; a criterion is "t:<franchise>" or "a:<achievement>"
  rt    Routes: {"n": side, "cp": [cell, ...]} numbered squares in order (cell = row * side + col); a route
        through every square exists (made by walking one first), but any route that works counts
  sc    Scramble: {"w": 6, "h": 8, "team": franchise, "theme": name, "letters": 48 letters row by row,
        "words": [[word, [cells in spelling order], full name], ...]}; the words fill the board exactly
  cg    Laundry: five team badges to name, [["nfl", team id] or ["cfb", college team id as text], ...], each with two
        more lists: the teams in that league that look the same with only the background color showing, and
        with the slant and stripes too. Naming one of those is a free guess
  np    Nameplate: [id, [[number, team, from, to], ...], college], every number the player wore since 1999, in order
Jersey numbers come from web/data/numbers/ (scripts/build_numbers.py, which runs first).
"""
import csv
import datetime as dt
import glob
import json
import math
import os
import random
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "web", "data")
HIST = os.path.join(DATA, "history")
OUT = os.path.join(DATA, "minigames")
START = dt.date(2026, 12, 17)
AHEAD = 400
HL_ROUNDS = 40
FR = {"STL": "LA", "SD": "LAC", "OAK": "LV"}  # old team ids -> today's franchise (same as app.js)


def load(p):
    with open(p) as f:
        return json.load(f)


def dump(p, v):
    os.makedirs(os.path.dirname(p), exist_ok=True)
    tmp = p + ".tmp"
    with open(tmp, "w") as f:
        json.dump(v, f, separators=(",", ":"))
    os.replace(tmp, p)


STATK = ("passing_yards", "rushing_yards", "receiving_yards", "rushing_tds", "receiving_tds", "def_sacks", "def_interceptions")


def current_season(season):
    """{gsis id: {name, pos, teams in the order played, st: regular-season totals, r1}} from ./raw."""
    raw = os.path.join(ROOT, "raw")
    cur, plays = {}, []

    def rows(name):
        try:
            with open(os.path.join(raw, name), newline="") as f:
                yield from csv.DictReader(f)
        except OSError:
            return

    ref, info = {}, {}
    for r in rows("players.csv"):
        if r.get("gsis_id"):
            info[r["gsis_id"]] = r
            if r.get("pfr_id"):
                ref[r["pfr_id"]] = r["gsis_id"]
    for r in rows("snap_counts.csv"):
        pid = ref.get(r.get("pfr_player_id"))
        snaps = sum(float(r.get(k) or 0) for k in ("offense_snaps", "defense_snaps", "st_snaps"))
        if pid and r.get("season") == str(season) and r.get("game_type") == "REG" and snaps > 0:
            plays.append((int(r["week"]), pid, r["team"], None))
    for r in rows("stats_player_week.csv"):
        if r.get("player_id") and r.get("season_type") == "REG" and r.get("team"):
            plays.append((int(r["week"]), r["player_id"], r["team"], r))
    for _wk, pid, team, r in sorted(plays, key=lambda x: x[0]):
        i = info.get(pid, {})
        c = cur.setdefault(pid, {"name": i.get("display_name"), "pos": i.get("position"), "teams": [], "st": {},
                                 "r1": i.get("draft_year") == str(season) and i.get("draft_round") == "1"})
        if team not in c["teams"]:
            c["teams"].append(team)
        if r:
            c["stat"] = True
            for k in STATK:
                try:
                    c["st"][k] = c["st"].get(k, 0) + float(r.get(k) or 0)
                except ValueError:
                    pass
    return cur


def lab(h):
    """A hex color in CIELAB, where the distance between two colors is roughly how different they look."""
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    r, g, b = (v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)
    xyz = ((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505, 0.2126 * r + 0.7152 * g + 0.0722 * b, (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089)
    x, y, z = (v ** (1 / 3) if v > 0.008856 else 7.787 * v + 16 / 116 for v in xyz)
    return 116 * y - 16, 500 * (x - y), 200 * (y - z)


SAME = 7  # closer than this, two badge colors are too alike to tell apart from memory


def alike(a, b):
    return math.dist(lab(a), lab(b)) < SAME


def badge_colors():
    """{"nfl": {team: (main, second)}, "cfb": {...}} as the site draws them: the .tmb rules in app.css, and cfb/teams.json."""
    with open(os.path.join(ROOT, "web", "app.css")) as f:
        nfl = {t: (c, d) for t, c, d in re.findall(r"\.tmb-([A-Z]+)\{--c:(#[0-9a-fA-F]{6});--d:(#[0-9a-fA-F]{6})", f.read())}
    cfb = {str(t["id"]): (t["color"], t["alt"]) for t in load(os.path.join(DATA, "cfb", "teams.json")) if t.get("color") and t.get("alt")}
    return {"nfl": nfl, "cfb": cfb}


def jerseys():
    """({id: [[number, team, from, to], ...]}, {id: score}) from build_numbers.py; a player's score adds up all their numbers."""
    worn, score = {}, {}
    for path in glob.glob(os.path.join(DATA, "numbers", "p", "*.json")):
        worn.update(load(path))
    for n in range(100):
        for r in load(os.path.join(DATA, "numbers", f"{n}.json"))["p"]:
            score[r[0]] = score.get(r[0], 0) + r[4]
    return worn, score


def main():
    index = load(os.path.join(HIST, "index.json"))
    first, last = index["first"], index["last"]
    ppr = {r[0]: r[6] or 0 for r in index["players"]}

    # Super Bowl winners and team names by season
    sb, names = {}, {}
    for y in range(first, last + 1):
        s = load(os.path.join(HIST, f"season-{y}.json"))
        for t in s["teams"]:
            names[(t["id"], y)] = t["name"]
            if t.get("po") == "Won Super Bowl":
                sb[y] = t["id"]

    P, seasons, info = {}, {}, {}
    for path in sorted(glob.glob(os.path.join(HIST, "careers", "*.json"))):
        sh = load(path)
        ix = {c: i + 2 for i, c in enumerate(sh["cols"])}
        for pid, c in sh["players"].items():
            rows = sorted((r for r in c["s"] if r[1] and (r[ix["games"]] or 0) > 0), key=lambda r: r[0])
            if not rows:
                continue
            stints = []
            for r in rows:
                if stints and stints[-1][0] == r[1] and stints[-1][2] == r[0] - 1:
                    stints[-1][2] = r[0]
                else:
                    stints.append([r[1], r[0], r[0]])
            ach = set()
            for r in rows:
                def g(k, r=r, ix=ix):
                    return r[ix[k]] or 0
                if g("passing_yards") >= 4000: ach.add("p4k")
                if g("rushing_yards") >= 1000: ach.add("r1k")
                if g("receiving_yards") >= 1000: ach.add("c1k")
                if g("rushing_tds") + g("receiving_tds") >= 10: ach.add("td10")
                if g("def_sacks") >= 10: ach.add("s10")
                if g("def_interceptions") >= 5: ach.add("i5")
                if sb.get(r[0]) == r[1]: ach.add("sb")
            if (c.get("draft") or "").split(", ")[0].endswith("round 1"):
                ach.add("r1")
            P[pid] = [c["name"], c.get("pos") or "", stints, sorted(ach)]
            seasons[pid] = [(r[0], r[1], {k: r[i] or 0 for k, i in ix.items()}) for r in rows]
            info[pid] = (c.get("college") or "", c.get("draft") or "", sum(r[ix["games"]] or 0 for r in rows))

    # this season: everyone who has played a snap or put up a stat (nflverse snap counts and weekly stats in
    # ./raw, downloaded by the daily refresh), plus players.json as a fallback. A player hurt in week 1 still
    # counts for his new team, rookies join the list, and this season's big years count for the grid.
    try:
        season = load(os.path.join(DATA, "meta.json"))["season"]
    except (OSError, KeyError, ValueError):
        season = None
    if season and season > last:
        cur = current_season(season)
        try:
            for p in load(os.path.join(DATA, "players.json")):
                if p.get("team") and p.get("wk"):
                    c = cur.setdefault(p["id"], {"name": p.get("name"), "pos": p.get("pos"), "teams": [], "st": {}, "stat": True})
                    if p["team"] not in c["teams"]:
                        c["teams"].append(p["team"])
        except (OSError, ValueError):
            pass
        for pid, c in cur.items():
            if not c["teams"]:
                continue
            if pid not in P:  # new names need a stat line, like the history files (snaps alone don't add linemen)
                if not c.get("name") or not c.get("stat"):
                    continue
                P[pid] = [c["name"], c.get("pos") or "", [], ["r1"] if c.get("r1") else []]
            st, ach = P[pid][2], set(P[pid][3])
            for t in c["teams"]:
                if st and st[-1][0] == t and st[-1][2] >= season - 1:
                    st[-1][2] = season
                elif not (st and st[-1][0] == t and st[-1][2] == season):
                    st.append([t, season, season])
            g = c["st"].get
            if g("passing_yards", 0) >= 4000: ach.add("p4k")
            if g("rushing_yards", 0) >= 1000: ach.add("r1k")
            if g("receiving_yards", 0) >= 1000: ach.add("c1k")
            if g("rushing_tds", 0) + g("receiving_tds", 0) >= 10: ach.add("td10")
            if g("def_sacks", 0) >= 10: ach.add("s10")
            if g("def_interceptions", 0) >= 5: ach.add("i5")
            P[pid][3] = sorted(ach)
    dump(os.path.join(OUT, "players.json"), {"first": first, "last": last, "P": P})

    # ---------- daily puzzles ----------
    have = 0
    while os.path.exists(os.path.join(OUT, "days", f"{have + 1}.json")):
        have += 1
    need = (dt.date.today() - START).days + 1 + AHEAD
    need = max(need, have)

    # pools (also built when no days are added, for the Scramble hints file)
    games_of = {pid: info.get(pid, ("", "", 0))[2] for pid in P}  # 2026 newcomers have no history yet
    skill = [pid for pid in P if P[pid][1] in ("QB", "RB", "WR", "TE")]
    famous = sorted(skill, key=lambda p: -ppr.get(p, 0))
    STAT = {"pyd": "passing_yards", "ptd": "passing_tds", "ryd": "rushing_yards", "rtd": "rushing_tds", "yd": "receiving_yards",
            "rec": "receptions", "sk": "def_sacks", "int": "def_interceptions"}
    hl_pool = {k: [] for k in STAT}
    for pid, rows in seasons.items():
        pos = P[pid][1]
        for y, team, v in rows:
            if pos == "QB" and v["passing_yards"] >= 2500:
                hl_pool["pyd"].append((pid, y, team, v["passing_yards"]))
                hl_pool["ptd"].append((pid, y, team, v["passing_tds"]))
            if pos == "RB" and v["rushing_yards"] >= 700:
                hl_pool["ryd"].append((pid, y, team, v["rushing_yards"]))
                hl_pool["rtd"].append((pid, y, team, v["rushing_tds"]))
            if pos in ("WR", "TE") and v["receiving_yards"] >= 700:
                hl_pool["yd"].append((pid, y, team, v["receiving_yards"]))
                hl_pool["rec"].append((pid, y, team, v["receptions"]))
            if v["def_sacks"] >= 7:
                hl_pool["sk"].append((pid, y, team, v["def_sacks"]))
            if v["def_interceptions"] >= 4:
                hl_pool["int"].append((pid, y, team, v["def_interceptions"]))
    for k in hl_pool:
        hl_pool[k].sort()

    gp_pool = []  # best two seasons of the 400 best-known skill players
    for pid in famous[:400]:
        best = sorted(seasons[pid], key=lambda r: -(r[2]["fantasy_points_ppr"]))[:2]
        gp_pool += [(pid, b) for b in best]
    cp_pool = [pid for pid in famous[:700] if len({FR.get(s[0], s[0]) for s in P[pid][2]}) >= 3][:300]
    rs_pool = sorted({(s[0], y) for st in P.values() for s in st[2] for y in range(s[1], s[2] + 1) if y <= last})
    fs_pool = []
    for y in range(first, last + 1):
        for w in load(os.path.join(HIST, f"weeks-{y}.json"))["weeks"]:
            if w["kind"] == "REG":
                continue
            for g in w["games"]:
                if g.get("gid") and g.get("hs") is not None:
                    fs_pool.append([g["gid"], w["wk"], w["kind"], g.get("day", ""), g["a"], g["h"], g["as"], g["hs"],
                                    names.get((g["a"], y), g["a"]), names.get((g["h"], y), g["h"]), bool(g.get("ot"))])
    roster = {}
    for pid, st in P.items():
        for s in st[2]:
            for y in range(s[1], s[2] + 1):
                roster.setdefault((s[0], y), []).append(pid)
    known = [pid for pid in P if games_of[pid] >= 32]
    teams_of = {pid: {FR.get(s[0], s[0]) for s in P[pid][2] if s[1] <= last} for pid in known}
    ach_of = {pid: set(P[pid][3]) for pid in known}
    franchises = sorted({t for ts in teams_of.values() for t in ts})

    def fits(pid, crit):
        k, v = crit.split(":")
        return v in teams_of[pid] if k == "t" else v in ach_of[pid]

    def answers(a, b):
        return sum(1 for pid in known if fits(pid, a) and fits(pid, b))

    def make_grid(rnd):
        for _ in range(500):
            rows = rnd.sample(franchises, 3)
            rest = [t for t in franchises if t not in rows]
            n_ach = rnd.choice([0, 1, 1, 2])
            cols = [f"t:{t}" for t in rnd.sample(rest, 3 - n_ach)] + [f"a:{a}" for a in rnd.sample(["p4k", "r1k", "c1k", "td10", "s10", "i5", "sb", "r1"], n_ach)]
            rnd.shuffle(cols)
            rows = [f"t:{t}" for t in rows]
            if all(answers(r, c) >= 4 for r in rows for c in cols):
                return {"r": rows, "c": cols}
        raise SystemExit("couldn't make a grid")

    def line(pid, y, team, v):
        pos = P[pid][1]
        base = [["Season", y], ["Games", v["games"]]]
        if pos == "QB":
            st = [["Completions", v["completions"]], ["Attempts", v["attempts"]], ["Passing yards", v["passing_yards"]], ["Passing TD", v["passing_tds"]],
                  ["Interceptions", v["passing_interceptions"]], ["Rushing yards", v["rushing_yards"]], ["Rushing TD", v["rushing_tds"]]]
        elif pos == "RB":
            st = [["Carries", v["carries"]], ["Rushing yards", v["rushing_yards"]], ["Rushing TD", v["rushing_tds"]], ["Receptions", v["receptions"]],
                  ["Receiving yards", v["receiving_yards"]], ["Receiving TD", v["receiving_tds"]]]
        else:
            st = [["Targets", v["targets"]], ["Receptions", v["receptions"]], ["Receiving yards", v["receiving_yards"]], ["Receiving TD", v["receiving_tds"]],
                  ["Rushing yards", v["rushing_yards"]]]
        return [[k, round(x, 1) if isinstance(x, float) else x] for k, x in base + st + [["PPR points", round(v["fantasy_points_ppr"], 1)], ["Team", team]]]

    def ham_path(w, h, rnd, moves=4000):
        """A random path through every square of a w x h board (up, down, left, right), by backbite moves."""
        path = [r * w + (c if r % 2 == 0 else w - 1 - c) for r in range(h) for c in range(w)]
        for _ in range(moves):
            if rnd.random() < 0.5:
                path.reverse()
            end = path[-1]
            r, c = divmod(end, w)
            nb = [(r + dr) * w + c + dc for dr, dc in ((1, 0), (-1, 0), (0, 1), (0, -1)) if 0 <= r + dr < h and 0 <= c + dc < w]
            x = rnd.choice(nb)
            i = path.index(x)
            if i == len(path) - 2:
                continue
            path[i + 1:] = reversed(path[i + 1:])
        return path

    def routes(rnd, side=6, k=9):
        path = ham_path(side, side, rnd)
        mids = sorted(rnd.sample(range(2, len(path) - 2), k - 2))
        # keep the numbers apart so each leg is a real route
        while any(b - a < 2 for a, b in zip([0] + mids, mids + [len(path) - 1], strict=True)):
            mids = sorted(rnd.sample(range(2, len(path) - 2), k - 2))
        return {"n": side, "cp": [path[i] for i in [0] + mids + [len(path) - 1]]}

    franchise_name = {FR.get(t, t): names.get((t, y)) for (t, y) in sorted(names) if names.get((t, y))}
    for t, y in sorted(names):  # newest name wins
        if FR.get(t, t) == t:
            franchise_name[t] = names[(t, y)]
    letters_only = lambda x: "".join(ch for ch in x.upper() if "A" <= ch <= "Z")  # noqa: E731
    JUNK = {"JR", "SR", "II", "III", "IV", "V"}

    def scramble(team, rnd, w=6, h=8):
        full = franchise_name[team]
        nick = "NINERS" if team == "SF" else letters_only(full.split()[-1])
        cands, seen = [], {nick}
        for pid in sorted(P, key=lambda p: -ppr.get(p, 0)):
            if not any(FR.get(st[0], st[0]) == team for st in P[pid][2]) or not ppr.get(pid):
                continue
            parts = [x for x in P[pid][0].replace(".", "").split() if letters_only(x) not in JUNK]
            sur = letters_only(parts[-1]) if parts else ""
            if 4 <= len(sur) <= 9 and sur not in seen:
                seen.add(sur)
                cands.append((sur, pid))
            if len(cands) >= 24:
                break
        need_len = w * h - len(nick)
        for _ in range(5000):
            pick, tot = [], 0
            for c in rnd.sample(cands, len(cands)):
                if tot + len(c[0]) <= need_len:
                    pick.append(c)
                    tot += len(c[0])
                if tot == need_len:
                    break
            if tot == need_len and len(pick) <= 8:
                break
        else:
            return None
        words = [(nick, full)] + [(sur, P[pid][0]) for sur, pid in pick]
        rnd.shuffle(words)
        path, i, board, out = ham_path(w, h, rnd), 0, [""] * (w * h), []
        for word, label in words:
            cells = path[i:i + len(word)]
            i += len(word)
            if rnd.random() < 0.5:
                cells = cells[::-1]
            for cell, ch in zip(cells, word, strict=True):
                board[cell] = ch
            out.append([word, cells, label])
        return {"w": w, "h": h, "team": team, "theme": full, "letters": "".join(board), "words": out}

    def deck(pool, seed):
        """Endless shuffled passes over a pool: the same order every build."""
        rnd, i, order = random.Random(seed), 0, []
        while True:
            if i >= len(order):
                order, i = pool[:], 0
                rnd.shuffle(order)
            yield order[i]
            i += 1

    gpd, cpd, rsd, fsd, scd = deck(gp_pool, 11), deck(cp_pool, 12), deck(rs_pool, 13), deck(fs_pool, 14), deck(sorted(set(franchise_name) & set(franchises)), 15)
    # skip what earlier builds already handed out, so appended days carry on the same decks
    for _ in range(have):
        next(gpd), next(cpd), next(rsd), next(fsd), next(scd)
    def scr(team, rnd):
        for _ in range(20):
            out = scramble(team, rnd)
            if out:
                return out
            team = next(scd)
        raise SystemExit("couldn't make a scramble")

    # Scramble hints: for each franchise, the players a puzzle can use (by full name) with their position, years there,
    # and what they did there. A separate file, so puzzles already written get hints too.
    def stat_line(pid, team):
        t = {}
        for _y, tm, v in seasons.get(pid, []):
            if FR.get(tm, tm) == team:
                for k, x in v.items():
                    t[k] = t.get(k, 0) + (x or 0)
        def f(x):
            return f"{x:,.1f}".rstrip("0").rstrip(".") if x % 1 else f"{int(x):,}"
        parts = []  # regular seasons through the last finished season
        if t.get("passing_yards", 0) >= 500:
            parts.append((t["passing_yards"], f"{f(t['passing_yards'])} passing yards and {f(t.get('passing_tds', 0))} TD passes"))
        if t.get("rushing_yards", 0) >= 500:
            parts.append((t["rushing_yards"] * 1.2, f"{f(t['rushing_yards'])} rushing yards and {f(t.get('rushing_tds', 0))} rushing TDs"))
        if t.get("receiving_yards", 0) >= 500:
            parts.append((t["receiving_yards"] * 1.2, f"{f(t.get('receptions', 0))} catches for {f(t['receiving_yards'])} yards and {f(t.get('receiving_tds', 0))} TDs"))
        if t.get("def_sacks", 0) >= 5:
            parts.append((t["def_sacks"] * 120, f"{f(t['def_sacks'])} sacks"))
        if t.get("def_interceptions", 0) >= 3:
            parts.append((t["def_interceptions"] * 150, f"{f(t['def_interceptions'])} interceptions"))
        if t.get("fg_made", 0) >= 10:
            parts.append((t["fg_made"] * 40, f"{f(t['fg_made'])} field goals"))
        if not parts and t.get("games"):
            parts.append((0, f"{f(t['games'])} games"))
        return ", ".join(x[1] for x in sorted(parts, key=lambda x: -x[0])[:2])

    worn, fame = jerseys()

    def numbers_for(pid, team):
        return ", ".join(f"#{n}" for n in dict.fromkeys(s[0] for s in worn.get(pid, []) if FR.get(s[1], s[1]) == team))

    hints = {}
    for team in sorted(franchise_name):
        h, n_ = {}, 0
        for pid in sorted(P, key=lambda p: -ppr.get(p, 0)):
            runs = [(st[1], st[2]) for st in P[pid][2] if FR.get(st[0], st[0]) == team]
            if not runs or not ppr.get(pid):
                continue
            yrs = ", ".join(str(a) if a == b else f"{a}-{b}" for a, b in runs)
            h[P[pid][0]] = [P[pid][1], yrs, stat_line(pid, team), numbers_for(pid, team)]
            n_ += 1
            if n_ >= 60:
                break
        hints[team] = h
    dump(os.path.join(OUT, "schints.json"), hints)

    for n in range(have + 1, need + 1):
        rnd = random.Random(1000003 * n + 7)
        hl = []
        for i in range(HL_ROUNDS):
            k = rnd.choice(list(STAT))
            for _ in range(50):
                a, b = rnd.sample(hl_pool[k], 2)
                if a[0] != b[0] and a[3] != b[3]:
                    # later rounds pick closer pairs
                    if i < 10 or abs(a[3] - b[3]) <= max(a[3], b[3]) * (0.35 if i < 25 else 0.2):
                        break
            while a[0] == b[0] or a[3] == b[3]:  # never a tie or the same player twice, even when no close pair turned up
                a, b = rnd.sample(hl_pool[k], 2)
            hl.append([k, list(a), list(b)])
        pid, (y, team, v) = next(gpd)
        gp = [pid, y, team, P[pid][1], line(pid, y, team, v)]
        cid = next(cpd)
        cp = [cid, info[cid][0], info[cid][1]]
        t, y = next(rsd)
        rs = [t, y, names.get((t, y), t), len(roster[(t, y)])]
        dump(os.path.join(OUT, "days", f"{n}.json"), {"n": n, "hl": hl, "gp": gp, "cp": cp, "rs": rs, "fs": next(fsd), "grid": make_grid(rnd),
                                                              "rt": routes(rnd), "sc": scr(next(scd), rnd)})

    # Laundry: three NFL and two college badges a day, no team twice in a day. Added to files from before the game existed.
    power = {"SEC", "Big Ten", "Big 12", "ACC"}
    colleges = sorted(str(t["id"]) for t in load(os.path.join(DATA, "cfb", "teams.json")) if t["conf"] in power or t["school"] == "Notre Dame")
    nfl_d, cfb_d = deck(sorted(set(franchise_name) & set(franchises)), 16), deck(colleges, 17)
    colors = badge_colors()
    for n in range(1, need + 1):
        teams = []
        for lg, dk in (("nfl", nfl_d), ("cfb", cfb_d), ("nfl", nfl_d), ("cfb", cfb_d), ("nfl", nfl_d)):
            t = next(x for x in dk if [lg, x] not in teams)
            teams.append([lg, t])
        out = []
        for lg, t in teams:
            c = colors[lg].get(t)
            one = sorted(x for x, v in colors[lg].items() if x != t and alike(v[0], c[0])) if c else []
            out.append([lg, t, one, [x for x in one if alike(colors[lg][x][1], c[1])]])
        path = os.path.join(OUT, "days", f"{n}.json")
        day = load(path)
        if "cg" not in day:
            dump(path, {**day, "cg": out})

    # Nameplate: one of the 450 best players (by the number pages' score) with three or more seasons, nobody again within
    # 300 days, and never that day's Lineup matchup or Journeyman answer. Added to files from before the game existed.
    line_pos = {"C", "G", "T", "OT", "OG", "OL", "LS", "K", "P"}
    np_pool = [p for p in sorted(fame, key=lambda p: (-fame[p], p)) if p in info and p in worn and P[p][1] not in line_pos and len(seasons[p]) >= 3][:450]
    used = []
    for n in range(1, need + 1):
        path = os.path.join(OUT, "days", f"{n}.json")
        day = load(path)
        if "np" not in day:
            skip = {*used[-300:], day["gp"][0], day["cp"][0]}
            pid = random.Random(7919 * n + 18).choice([p for p in np_pool if p not in skip])
            day["np"] = [pid, worn[pid], info[pid][0]]
            dump(path, day)
        used.append(day["np"][0])
    print(f"minigames: {len(P)} players, {need - have} new days, {need} in all")


if __name__ == "__main__":
    main()
