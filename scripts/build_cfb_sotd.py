"""College stat of the day -> web/data/cfb/sotd.json: standout numbers from the current FBS season, in the same shape
as build_sotd.py's: {big, unit, t (headline), s (context), h (link), name, team (id), score}, each scored for how
unusual it is. The college home page shows one a day (web/sotd.js).

Runaway FBS leads, odd efficiency, kickers and long plays, player seasons nobody else has, team streaks, close games,
comebacks, blowouts, and the biggest jumps from last season. Reads the files build_cfb.py and build_cfb_history.py
write, so it makes no API calls. Runs in cfb-data.yml after build_cfb.py.
"""
import json
import os
from collections import defaultdict

from build_cfb_onthisday import comeback, tidy

CFB = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "web", "data", "cfb")
OUT = os.path.join(CFB, "sotd.json")
KEEP, PER_NAME = 24, 2  # facts kept, and at most this many about one player or team

facts = []


def load(name):
    with open(os.path.join(CFB, name)) as f:
        return json.load(f)


def fmt(v):
    return f"{v:,.0f}" if float(v).is_integer() else f"{v:,.1f}"


def add(big, unit, t, s, h, name, team, score):
    facts.append({"big": str(big), "unit": unit, "t": t, "s": s, "h": h, "name": name, "team": team, "score": round(score, 2)})


def most(rows, key, what):
    """The row with the biggest key, and "The <what>", or "Tied for the <what>" when another row matches it."""
    top = max(rows, key=key)
    return top, f"The {what}" if sum(key(r) == key(top) for r in rows) == 1 else f"Tied for the {what}"


def player_facts(players, cats, school):
    def val(p, cat, st):
        row = p[4].get(cat)
        return (row[cats[cat].index(st)] or 0) if row else 0

    def about(p, big, unit, t, s, score):
        add(big, unit, t, s, f"college-p-{p[0]}", p[1], p[3], score)

    # 1. runaway leads: the FBS leader against the runner-up
    for cat, st, lab in (("rushing", "YDS", "rushing yards"), ("receiving", "YDS", "receiving yards"), ("passing", "YDS", "passing yards"),
                         ("passing", "TD", "touchdown passes"), ("rushing", "TD", "rushing touchdowns"), ("receiving", "TD", "receiving touchdowns"),
                         ("receiving", "REC", "catches"), ("defensive", "TOT", "tackles"), ("defensive", "SACKS", "sacks"),
                         ("defensive", "TFL", "tackles for loss"), ("interceptions", "INT", "interceptions"), ("kicking", "FGM", "field goals")):
        a, b = sorted(players, key=lambda p: -val(p, cat, st))[:2]
        va, vb = val(a, cat, st), val(b, cat, st)
        if vb and (va - vb) / vb >= 0.06:
            about(a, fmt(va), lab, f"{a[1]} leads FBS with {fmt(va)} {lab}",
                  f"{fmt(va - vb)} more than anyone else ({b[1]} of {school[b[3]]} is next with {fmt(vb)}).", 0.8 + (va - vb) / vb * 6)

    # 2. efficiency with a volume floor
    def rate(cat, top, bottom, floor, unit, show, head, vol):
        rows = sorted(((val(p, cat, top) / val(p, cat, bottom), p) for p in players if val(p, cat, bottom) >= floor), key=lambda r: -r[0])
        if len(rows) < 10:
            return
        v, p = rows[0]
        avg = sum(r[0] for r in rows) / len(rows)
        about(p, show(v), unit, head(p[1], show(v)), f"Best of the {len(rows)} FBS players with {floor}+ {vol} ({fmt(val(p, cat, bottom))} {vol}); their average is {show(avg)}.", 0.6 + (v / avg - 1) * 2)
    one, pct = (lambda v: f"{v:.1f}"), (lambda v: f"{v * 100:.0f}%")
    rate("rushing", "YDS", "CAR", 100, "yards per carry", one, lambda n, v: f"{n} averages {v} yards a carry", "carries")
    rate("receiving", "YDS", "REC", 40, "yards per catch", one, lambda n, v: f"{n} averages {v} yards a catch", "catches")
    rate("receiving", "TD", "REC", 30, "of catches go for a touchdown", pct, lambda n, v: f"{v} of {n}'s catches are touchdowns", "catches")
    rate("passing", "YDS", "ATT", 200, "yards per pass", one, lambda n, v: f"{n} averages {v} yards per pass thrown", "passes")
    rate("passing", "COMPLETIONS", "ATT", 200, "of passes completed", pct, lambda n, v: f"{n} has completed {v} of all passes thrown", "passes")

    # 3. careful passers: the most touchdown passes per interception
    safe = sorted((p for p in players if val(p, "passing", "TD") >= 15), key=lambda p: -val(p, "passing", "TD") / max(0.5, val(p, "passing", "INT")))
    if safe:
        p = safe[0]
        td, i = val(p, "passing", "TD"), val(p, "passing", "INT")
        about(p, f"{td}-{i}", "touchdowns to interceptions", f"{p[1]} has {td} touchdown passes and {'no' if not i else i} interception{'' if i == 1 else 's'}",
              f"The best ratio of the {len(safe)} FBS passers with 15+ touchdowns.", 0.9 + td / max(0.5, i) / 12)

    # 4. kickers and the longest plays of the season (no ties)
    for p in players:
        m, n = val(p, "kicking", "FGM"), val(p, "kicking", "FGA")
        if n >= 12 and m == n:
            about(p, f"{m}/{n}", "field goals", f"{p[1]} hasn't missed a field goal all season", f"{m} for {n} for {school[p[3]]}.", 0.9 + n / 20)
    for cat, unit, what in (("rushing", "yard run", "The longest run in FBS this season"), ("receiving", "yard catch", "The longest catch in FBS this season"),
                            ("kicking", "yard field goal", "The longest field goal in FBS this season"), ("punting", "yard punt", "The longest punt in FBS this season")):
        a, b = sorted(players, key=lambda p: -val(p, cat, "LONG"))[:2]
        if val(a, cat, "LONG") > val(b, cat, "LONG"):
            n = val(a, cat, "LONG")
            about(a, n, unit, f"{a[1]} has {'an' if str(n)[0] == '8' else 'a'} {n}-{unit}", f"{what}, for {school[a[3]]}.", 1.3)

    # 5. seasons nobody else is having: passing and rushing marks together, scoring every way, return touchdowns
    dual = [p for p in players if val(p, "passing", "YDS") >= 2000 and val(p, "rushing", "YDS") >= 1000]
    if 1 <= len(dual) <= 3:
        for p in dual:
            y, r = val(p, "passing", "YDS"), val(p, "rushing", "YDS")
            about(p, fmt(y + r), "yards passing and rushing", f"{p[1]} has thrown for {fmt(y)} yards and run for {fmt(r)}",
                  "The only FBS player with 2,000 passing and 1,000 rushing yards this season." if len(dual) == 1 else f"One of {len(dual)} FBS players with 2,000 passing and 1,000 rushing yards this season.", 2.4 - len(dual) * 0.3)
    hat = [p for p in players if all(val(p, c, "TD") for c in ("passing", "rushing", "receiving"))]
    if hat:
        p = max(hat, key=lambda p: min(val(p, c, "TD") for c in ("passing", "rushing", "receiving")) * 100 + sum(val(p, c, "TD") for c in ("rushing", "receiving")))
        t, r, c = (val(p, x, "TD") for x in ("passing", "rushing", "receiving"))
        about(p, f"{t}, {r}, {c}", "touchdowns passing, rushing, and receiving", f"{p[1]} has thrown, run for, and caught a touchdown",
              f"{'The only FBS player' if len(hat) == 1 else f'One of {len(hat)} FBS players'} to do all three this season.", max(1.0, 2.2 - len(hat) * 0.04))
    ret = lambda p: val(p, "kickReturns", "TD") + val(p, "puntReturns", "TD")
    a, b = sorted(players, key=lambda p: -ret(p))[:2]
    if ret(a) >= 2 and ret(a) > ret(b):
        about(a, ret(a), "kicks and punts returned for touchdowns", f"{a[1]} has {ret(a)} return touchdowns", f"The most in FBS this season, for {school[a[3]]}.", 1.2 + ret(a) / 5)


def team_facts(games, teams, last):
    """last: last season's records by team id, {id: (wins, losses)}."""
    school = {t["id"]: t["school"] for t in teams}
    res = defaultdict(list)  # team id -> [(points, opponent's points, game)], oldest first

    def about(t, big, unit, head, s, score):
        add(big, unit, head, s, f"college-t-{t}", school[t], t, score)

    for g in games:
        if g["done"]:
            for me, a, b in ((g["h"], g["hp"], g["ap"]), (g["a"], g["ap"], g["hp"])):
                if me in school:
                    res[me].append((a, b, g))
    # 6. active streaks, unbeaten and winless teams (ties are over since 1996)
    for won in (True, False):
        best = []
        for t, rs in res.items():
            n = 0
            for a, b, _ in reversed(rs):
                if (a > b) != won:
                    break
                n += 1
            best.append((n, t, len(rs)))
        top = max(n for n, _, _ in best)
        for n, t, played in best:
            if n == top and n >= 5 and sum(x[0] == top for x in best) == 1:
                word = "winning" if won else "losing"
                all_ = f"{school[t]} {'is unbeaten' if won else 'has lost every game'}" if n == played else f"{school[t]} has {'won' if won else 'lost'} {n} in a row"
                about(t, n, "straight wins" if won else "straight losses", all_, f"The longest active {word} streak in FBS this season.", 0.8 + (n - 4) / 5)
    # 7. one-score games
    for sign in (1, -1):
        rows = []
        for t, rs in res.items():
            w = sum(0 < a - b <= 8 for a, b, _ in rs)
            l = sum(0 < b - a <= 8 for a, b, _ in rs)
            if w + l >= 5 and (w - l) * sign >= 4:
                rows.append(((w - l) * sign, w + l, t, w, l, len(rs)))
        if rows:
            d, n, t, w, l, played = max(rows)
            about(t, f"{w}-{l}", "in one-score games", f"{school[t]} is {w}-{l} in games decided by 8 points or fewer", f"Of its {played} games this season, {n} were one-score games.", 0.7 + d / 6)
    # 8. scoring
    per = lambda i: sorted(((sum(r[i] for r in rs) / len(rs), t) for t, rs in res.items()), reverse=i == 0)
    pf, pa = per(0), per(1)
    avg = sum(v for v, _ in pf) / len(pf)
    for rows, unit, what in ((pf, "points per game", "scores {} points a game, the most in FBS"), (pa, "points allowed per game", "allows {} points a game, the fewest in FBS")):
        (v, t), (v2, t2) = rows[:2]
        about(t, f"{v:.1f}", unit, f"{school[t]} {what.format(f'{v:.1f}')}", f"The FBS average is {avg:.1f}; {school[t2]} is next at {v2:.1f}.", 0.8 + abs(v - v2) / 3)
    outs = sorted(((sum(b == 0 for _, b, _ in rs), t) for t, rs in res.items()), reverse=True)
    if outs[0][0] >= 2 and outs[0][0] > outs[1][0]:
        n, t = outs[0]
        about(t, n, "shutouts", f"{school[t]} has shut out {n} teams", "The most in FBS this season.", 0.8 + n / 3)
    # 9. single games between FBS teams: the biggest comeback, blowout, and shootout
    fbs = [g for g in games if g["done"] and g["h"] in school and g["a"] in school and g["hp"] != g["ap"]]

    def line(g):
        """(winner, loser, their points, the winner's biggest deficit at the end of a quarter)."""
        h = g["hp"] > g["ap"]
        w, l = (g["h"], g["a"]) if h else (g["a"], g["h"])
        ls = (g.get("hl") or [], g.get("al") or [])
        return w, l, max(g["hp"], g["ap"]), min(g["hp"], g["ap"]), comeback(*(ls if h else ls[::-1]))

    def game(g, big, unit, head, s, score):
        add(big, unit, head, s, f"college-g-{g['id']}", "Game page", line(g)[0], score)
    when = lambda g: tidy(g["notes"] or "") or ("a bowl game" if g["st"] == "postseason" else f"week {g['wk']}")
    if fbs:
        g, the = most(fbs, lambda g: line(g)[4], "biggest comeback")
        w, l, a, b, back = line(g)
        if back >= 17:
            game(g, back, "points down, and still won", f"{school[w]} came back from {back} down to beat {school[l]} {a}-{b}", f"{the} in an FBS game this season by the score after each quarter, in {when(g)}.", 1 + (back - 14) / 7)
        g, the = most(fbs, lambda g: line(g)[2] - line(g)[3], "most lopsided game")
        w, l, a, b, _ = line(g)
        game(g, a - b, "point win", f"{school[w]} beat {school[l]} {a}-{b}", f"{the} between FBS teams this season, in {when(g)}.", 0.8 + (a - b) / 60)
        g, the = most(fbs, lambda g: g["hp"] + g["ap"], "highest-scoring game")
        w, l, a, b, _ = line(g)
        game(g, a + b, "points in one game", f"{school[w]} and {school[l]} scored {a + b} points in one game", f"{school[w]} won {a}-{b} in {when(g)}. {the} between FBS teams this season.", 0.8 + (a + b - 70) / 40)
        g, the = most(fbs, lambda g: len(g.get("hl") or []), "longest game")
        w, l, a, b, _ = line(g)
        ot = len(g.get("hl") or []) - 4
        if ot >= 3:
            game(g, ot, "overtimes", f"{school[w]} needed {ot} overtimes to beat {school[l]} {a}-{b}", f"{the} between FBS teams this season, in {when(g)}.", 0.8 + ot / 4)
    # 10. the biggest jump and drop in wins from last season
    rows = [(sum(a > b for a, b, _ in rs) - last[t][0], t, sum(a > b for a, b, _ in rs), sum(a < b for a, b, _ in rs)) for t, rs in res.items() if t in last and len(rs) >= 10]
    if rows:
        for sign, what in ((1, "biggest jump"), (-1, "biggest drop")):
            (d, t, w, l), the = most(rows, lambda r: r[0] * sign, what)
            if d * sign >= 4:
                lw, ll = last[t]
                about(t, f"{d:+d}".replace("-", "\u2212"), "wins from last season", f"{school[t]} went from {lw}-{ll} to {w}-{l}", f"{the} in wins in FBS this season.", 0.8 + abs(d) / 5)


def main():
    meta, teams, games, pl = load("meta.json"), load("teams.json"), load("games.json"), load("players.json")
    if meta["week"] < 3:
        print("cfb stat of the day: too early in the season, keeping the old file")
        return
    past = os.path.join(CFB, "history", f"{meta['season'] - 1}.json")
    last = {t[0]: (t[5], t[6]) for t in json.load(open(past))["teams"]} if os.path.exists(past) else {}
    player_facts(pl["players"], pl["cats"], {t["id"]: t["school"] for t in teams})
    team_facts(games, teams, last)
    facts.sort(key=lambda f: -f["score"])
    keep, per = [], defaultdict(int)
    for f in facts:
        if per[f["h"]] < PER_NAME and len(keep) < KEEP:
            per[f["h"]] += 1
            keep.append(f)
    with open(OUT, "w") as f:
        json.dump({"season": meta["season"], "week": meta["week"], "built": meta["built"], "facts": keep}, f, separators=(",", ":"))
    print(f"cfb stat of the day: {len(facts)} facts, {len(keep)} kept")


if __name__ == "__main__":
    main()
