"""The bench of shame, and the parts of the records book that need every lineup, for full fantasy leagues.

Loaded by full_leagues.py, which runs the season (FL here, and A is the accounts server). web/leaguerecords.js draws both pages, and works
the rest of the records out from the closed games in full/history.

Nothing here is saved: it all comes from the stored lineups and games, so a score the commissioner corrects later shows up by itself.
Only teams with a game that week count, the same as in the weekly awards.
"""
import heapq
import json

A = FL = None  # fumbull_accounts and full_leagues, set by use()
TOP = 5  # how many of each record the book shows


def use(server, leagues):
    global A, FL
    A, FL = server, leagues
    A.ROUTES.update({("GET", "full/bench"): bench})


def played(G):
    """(week, team id, its points, the other team's points, its stored lineup) for both sides of every closed matchup."""
    rows = {(wk, tid): f for wk, tid, f in G.c.execute("SELECT wk, team_id, final FROM fl_lineups WHERE league_id=? AND final IS NOT NULL", (G.lid,))}
    for g in G.games():
        if g["done"] and g["b"]:
            for me, p, q in ((g["a"], g["ap"], g["bp"]), (g["b"], g["bp"], g["ap"])):
                yield g["wk"], me, p, q, json.loads(rows[g["wk"], me])


def worst_sit(R):
    """The one bench player who would have added the most: [their name, points, the starter's name, points, difference], or None."""
    out = None
    for r in R:
        for y in R if r[4] and r[4] != "IR" else ():
            n = round((y[5] or 0) - (r[5] or 0), 2)
            if not y[4] and y[2] in FL.FITS.get(r[4], (r[4],)) and n > (out[4] if out else 0):
                out = [y[1], y[5], r[1], r[5] or 0, n]
    return out


def weeks(G):
    """{week: [[team place, points left on the bench, its starters' points, the most its roster could have scored, worst_sit(), whether
    the best lineup would have won a game it lost]]}, most points left first."""
    out = {}
    for wk, tid, p, q, R in played(G):
        _, used, most = G.could(R)
        left = round(most - used, 2)
        out.setdefault(wk, []).append([G.ix[tid], left, used, most, worst_sit(R), p < q < p + left])
    for rows in out.values():
        rows.sort(key=lambda r: (-r[1], r[0]))
    return out


def tops(G):
    """One season's best for the records book: {"stars": starters' games, "sat": games left on the bench, "left": points left behind}."""
    stars, sat, left = [], [], []
    for wk, tid, _, _, R in played(G):
        i, (_, used, most) = G.ix[tid], G.could(R)
        for r in R:
            if r[5] is not None and r[4] != "IR":
                (stars if r[4] else sat).append([r[5], i, wk, r[1], r[6]])
        if most > used:
            left.append([round(most - used, 2), i, wk])
    return {k: heapq.nlargest(TOP, xs, key=lambda x: x[0]) for k, xs in (("stars", stars), ("sat", sat), ("left", left))}


def bench(h, c, q, b):
    """Every closed week's bench of shame."""
    L = A.bb_league(c, q.get("code", ""))
    G = FL.Season(c, L) if L["kind"] == "full" else None
    if not G or not G.S:
        raise A.Bad(409, "The season starts after the draft.")
    return {"weeks": weeks(G)}
