"""Draft grades, and what the playoff odds are worked out from, for full fantasy leagues.

Loaded by full_leagues.py, which runs the season (FL here, and A is the accounts server). web/leaguerank.js draws the pages, and does the
odds and the power rankings itself: both come from the closed games every league page already has, plus the team strengths saved here.

Draft grades: worked out once, when the draft ends, and kept in fl_grades, so a grade never changes as players do.
  - Every pick is compared with the league's own rankings. The nth pick should get about the nth best player, and being 10 places off
    matters more early than late (worth()). Kickers and defenses only count when they go too early.
  - A team's score is half its picks and half the best lineup it can start, each next to the rest of the league. Teams that carried players
    over are graded on their picks alone.
  - The roast is a fact about the team (roasts()), and the page has the words.
Strengths: fl_odds has what each team's best lineup is projected to score in a normal week, saved as each week opens (mark()). Someone on injured
reserve counts for nothing, and byes are left out, because this is about the rest of the season.
"""
import json
from collections import Counter

import league_chat

A = FL = None  # fumbull_accounts and full_leagues, set by use()
MARKS = ((1.25, "A+"), (0.85, "A"), (0.55, "A-"), (0.3, "B+"), (0, "B"), (-0.25, "B-"), (-0.5, "C+"), (-0.75, "C"), (-1, "C-"), (-1.3, "D+"), (-1.7, "D"), (-2.1, "D-"))


def use(server, leagues):
    global A, FL
    A, FL = server, leagues
    A.ROUTES.update({("GET", "full/rank"): rank})


def tables(c):
    c.executescript("""
      CREATE TABLE IF NOT EXISTS fl_grades (league_id INTEGER PRIMARY KEY REFERENCES bb_leagues(id) ON DELETE CASCADE, d TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS fl_odds (league_id INTEGER NOT NULL REFERENCES bb_leagues(id) ON DELETE CASCADE, wk INTEGER NOT NULL,
                                          proj TEXT NOT NULL, PRIMARY KEY (league_id, wk));
    """)


# ---------- team strength ----------
def strengths(G):
    """What each team's best lineup should score in a normal week from here on, by place in the draft order."""
    out = []
    for t in G.T:
        R = G.roster(t["id"])
        worth = {p: 0 if G.S["live"] and FL.hurt(p) == "IR" else G.level(p) for p, _ in R}
        out.append(A.bb_lineup(R, worth, G.cfg["slots"])[0])
    return out


def mark(G):
    """Save them for the week that just opened."""
    if not G.S["done"]:
        G.c.execute("INSERT OR REPLACE INTO fl_odds (league_id, wk, proj) VALUES (?,?,?)", (G.lid, G.S["wk"], json.dumps(strengths(G))))


def wipe(c, lid, draft=False):
    """The season is starting over. draft: so is the draft, so its grades go too."""
    c.execute("DELETE FROM fl_odds WHERE league_id=?", (lid,))
    if draft:
        c.execute("DELETE FROM fl_grades WHERE league_id=?", (lid,))


# ---------- draft grades ----------
def worth(n):
    """What the nth best player in a draft is worth, from 0. It falls fast at first, then slowly."""
    return 100 / (n + 12)


def ranking(G, P, kept):
    """Where each pick's player ranked, as a pick number from 0, among everyone who could be drafted. Kickers and defenses have no useful
    order, so one that's picked late enough ranks right where it went, and an earlier one ranks where they should start to go."""
    slots, order = G.cfg["slots"], [p for p, pos, _ in A.bb_ranks(G.L) if p not in kept and pos not in ("K", "DEF")]
    place, late, out, gone = {p: n for n, p in enumerate(order)}, max(0, len(P) - len(G.T) * (slots["K"] + slots["DEF"] + 2)), [], 0
    for k, p in enumerate(P):
        if p[4] in ("K", "DEF"):
            out.append(max(k, late))
            gone += 1
        else:
            out.append(place.get(p[2], len(order)) + gone)  # every kicker already gone pushes the others back a pick
    return out


def spread(xs, floor):
    """Each number next to the average, in standard deviations. floor: the least one can be, so nearly even drafts get nearly even grades."""
    mean = sum(xs) / len(xs)
    sd = max(floor, (sum((x - mean) ** 2 for x in xs) / len(xs)) ** 0.5)
    return [(x - mean) / sd for x in xs]


def grade(G):
    """{"rank": [each pick's place in the rankings, from 0], "teams": [{g: letter, pts: best lineup, steal and reach: a pick's number, roast}]}"""
    kept = {r[0] for r in G.c.execute("SELECT pid FROM fl_base WHERE league_id=?", (G.lid,))}
    P = G.c.execute("SELECT n, team_id, pid, name, pos, nfl, auto FROM bb_picks WHERE league_id=? ORDER BY n", (G.lid,)).fetchall()
    ranks, size = ranking(G, P, kept), len(G.T)
    by = {t["id"]: [] for t in G.T}
    for k, p in enumerate(P):  # k, not n: the picks keepers used up aren't in the list
        by[p[1]].append((k, worth(ranks[k]) - worth(k)))
    pts, on = lineups(G)
    val = [sum(g for _, g in by[t["id"]]) / (sum(worth(k) for k, _ in by[t["id"]]) or 1) for t in G.T]
    a, b = spread(val, 0.05), [0] * size if G.L["carry"] else spread(pts, 0.03 * sum(pts) / size)
    score = [x if G.L["carry"] else (x + y) / 2 for x, y in zip(a, b)]
    out, far = [], max(3, size // 2)  # a steal or a reach is at least half a round off
    for i, t in enumerate(G.T):
        steal = max((x for x in by[t["id"]] if x[0] - ranks[x[0]] >= far), key=lambda x: x[1], default=None)
        reach = min((x for x in by[t["id"]] if ranks[x[0]] - x[0] >= far), key=lambda x: x[1], default=None)
        out.append({"g": next((m for lo, m in MARKS if score[i] >= lo), "F") if by[t["id"]] else None, "s": round(score[i], 3), "pts": pts[i],
                    "steal": steal and steal[0], "reach": reach and reach[0]})
    told = Counter()
    for i in sorted(range(size), key=lambda i: score[i]):  # the worst drafts get first choice of roast, and nobody repeats one if they can help it
        facts = roasts(G, G.T[i], [P[k] + (k, ranks[k]) for k, _ in by[G.T[i]["id"]]], on[i], out[i])
        out[i]["roast"] = min(facts, key=lambda f: told[f[0]]) if facts else None  # none: the page has one for the grade itself
        if facts:
            told[out[i]["roast"][0]] += 1
    return {"rank": ranks, "teams": out}


def lineups(G):
    """Each team's best lineup right after the draft: ([projected points a week], [[player ids]])."""
    pts, on = [], []
    for t in G.T:
        R = G.roster(t["id"])
        n, used = A.bb_lineup(R, {p: G.level(p) for p, _ in R}, G.cfg["slots"])
        pts.append(n)
        on.append(list(used))
    return pts, on


def roasts(G, t, picks, on, x):
    """[[kind, facts...]] about one team's draft, the best material first. picks: its rows of bb_picks, each with its number and rank."""
    out, size, slots = [], len(G.T), G.cfg["slots"]
    R = G.roster(t["id"])
    have = Counter(pos for _, pos in R)
    if picks and t["uid"] and sum(p[6] for p in picks) * 2 >= len(picks):
        out.append(["auto", sum(p[6] for p in picks), len(picks)])
    early = next((p for p in picks if p[4] in ("K", "DEF") and p[8] - p[7] >= size), None)
    if early:
        out.append(["kicker" if early[4] == "K" else "defense", early[3], early[7] // size + 1])
    if have["QB"] >= slots["QB"] + slots["SFLEX"] + 2:
        out.append(["qbs", have["QB"], slots["QB"] + slots["SFLEX"]])
    weeks = {}
    for g in G.D["games"].values():
        weeks.setdefault(g["wk"], set()).update((g["a"], g["h"]))
    off = Counter(w for p in on for w, ts in weeks.items() if w <= FL.LAST and len(ts) > 16 and G.info(p)[2] and G.info(p)[2] not in ts)
    if off and off.most_common(1)[0][1] >= 4:
        wk, n = off.most_common(1)[0]
        out.append(["bye", n, wk])
    pals = Counter(G.info(p)[2] for p, _ in R if G.info(p)[2])
    if pals and pals.most_common(1)[0][1] >= 4:
        nfl, n = pals.most_common(1)[0]
        out.append(["pals", n, nfl])
    if x["reach"] is not None:
        p = next(p for p in picks if p[7] == x["reach"])
        out.append(["reach", p[3], p[8] - p[7]] if p[8] < len(picks) * size * 1.5 else ["who", p[3], p[7] // size + 1])
    if not G.L["carry"]:
        rb = next((k for k, p in enumerate(picks) if p[4] == "RB"), None)
        if slots["RB"] and rb is not None and rb >= 4:
            out.append(["norb", rb + 1])
        ages = {r[0]: r[4] for r in A.bb_pool()["rows"] if r[4] and r[2] != "K"}
        old = max((p for p in on if p in ages), key=ages.get, default=None)
        if old and ages[old] >= 34:
            out.append(["old", G.info(old)[0], ages[old]])
    return out


def saved(G):
    r = G.c.execute("SELECT d FROM fl_grades WHERE league_id=?", (G.lid,)).fetchone()
    return json.loads(r[0]) if r else None


def drafted(G):
    """The draft just ended: grade it, save the first week's strengths, and have the Bull tell the league. If any of it fails, the season still has to start."""
    G.c.execute("SAVEPOINT grades")
    try:
        mark(G)
        new = not saved(G)
        if new:
            G.c.execute("INSERT INTO fl_grades (league_id, d) VALUES (?,?)", (G.lid, json.dumps(grade(G))))
        league_chat.bull(G.c, G.L, "grades", quiet=not new)
    except Exception as e:  # noqa: BLE001
        G.c.execute("ROLLBACK TO grades")
        A.log(f"draft grades for league {G.L['code']}: {type(e).__name__}: {e}")
    G.c.execute("RELEASE grades")


# ---------- requests ----------
def rank(h, c, q, b):
    """{"grades": see grade(), "late": whether they're from today's rankings because the draft was before Fumbull gave grades,
    "proj": {week: [each team's strength]}}. This week's strengths are worked out now if nothing was saved when it opened."""
    L = A.bb_league(c, q.get("code", ""))
    G = FL.Season(c, L) if L["kind"] == "full" else None
    if not G or not G.S or G.off:
        raise A.Bad(409, "The season starts after the draft.")
    proj = {wk: json.loads(p) for wk, p in c.execute("SELECT wk, proj FROM fl_odds WHERE league_id=? ORDER BY wk", (G.lid,))}
    if not G.S["done"] and G.S["wk"] not in proj:
        proj[G.S["wk"]] = strengths(G)
    d = saved(G)
    return {"grades": d or grade(G), "late": not d, "proj": proj}
