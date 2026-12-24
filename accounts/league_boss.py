"""Commissioner fixes and the commissioner log in full fantasy leagues.

Loaded by full_leagues.py, which has the rest of the commissioner's tools in boss() (FL here, and A is the accounts server).
web/leagueboss.js draws these.

Everything the commissioner does for the league goes in fl_log with "boss" set, with what it was before, and "why" if they gave a
reason. The log page shows only those, to anyone who can see the league, and nobody can edit or delete one. It names teams, never the
commissioner, because the league can change hands.
fix() changes who started in a week that's already closed. Like a score correction, that's only for the regular season, before the
playoffs start, so nobody loses their place in the bracket.
"""
import json

import league_alerts
import league_chat

A = FL = None  # fumbull_accounts and full_leagues, set by use()
WHY, MOST = 140, 500  # characters in a reason, and entries the page gets


def use(server, leagues):
    global A, FL
    A, FL = server, leagues
    A.ROUTES[("GET", "full/log")] = log


def log(h, c, q, b):
    """Everything the commissioner has changed, newest first, in the same shape as the league's activity."""
    G = FL.Season(c, A.bb_league(c, q.get("code", "")))
    if G.L["kind"] != "full" or not G.S:
        raise A.Bad(409, "The season starts after the draft.")
    return {"log": [[i, w, at, k, G.ix.get(tid), json.loads(d)] for i, w, at, k, tid, d in c.execute(
        "SELECT id, wk, at, kind, team_id, d FROM fl_log WHERE league_id=? AND own=0 AND json_extract(d, '$.boss') = 1 ORDER BY id DESC LIMIT ?", (G.lid, MOST))]}


def why(b):
    """The commissioner's reason as {"why": ...}, or nothing if they didn't give one."""
    s = A.tidy(league_chat.JUNK.sub("", b["why"])) if isinstance(b.get("why"), str) else ""
    if len(s) > WHY:
        raise A.Bad(400, f"Keep the reason to {WHY} characters.")
    return {"why": s} if s else {}


def moved(names, was, now):
    """Who started and who sat, for the log, from two lineups of {player id: spot}."""
    on = lambda x: {p for p, s in x.items() if s and s != "IR"}
    return {"on": sorted(names(p) for p in on(now) - on(was)), "sat": sorted(names(p) for p in on(was) - on(now))}


def past(G, wk):
    """Whether a closed week can still be changed, or Bad."""
    if type(wk) is not int or not G.S["start"] <= wk < G.S["wk"]:
        raise A.Bad(400, "Pick a week that's over. This week's lineup is on the team's page, under Manage as commissioner.")
    if G.S["wk"] >= G.pstart:
        raise A.Bad(409, "Once the playoffs start, past weeks are final, so nobody loses their place in the bracket.")


def fix(G, t, b):
    """Change who started for team t in closed week "wk", and score it again. "spots" is {player id: spot} for the starters."""
    wk, new = b.get("wk"), b.get("spots")
    if not t:
        raise A.Bad(400, "Pick a team.")
    past(G, wk)
    reason = why(b)
    final, old = G.c.execute("SELECT final, pts FROM fl_lineups WHERE league_id=? AND wk=? AND team_id=?", (G.lid, wk, t["id"])).fetchone()
    rows = json.loads(final)  # [player id, name, position, NFL team, spot, points, stat line]
    by, was, room = {r[0]: r for r in rows}, {r[0]: r[4] for r in rows}, dict(G.cfg["slots"])
    if not isinstance(new, dict) or not all(p in by and isinstance(s, str) for p, s in new.items()):
        raise A.Bad(400, "Only players who were on that team that week can start.")
    for p, s in new.items():
        if s not in room or by[p][2] not in FL.FITS.get(s, (s,)):
            raise A.Bad(400, f"{by[p][1]} can't play there.")
        room[s] -= 1
        if room[s] < 0:
            raise A.Bad(400, "That's more players than the lineup has spots for.")
    now = {p: new.get(p) or ("IR" if s == "IR" else None) for p, s in was.items()}
    if now == was:
        raise A.Bad(409, "That's already the lineup for that week.")
    for r in rows:
        r[4] = now[r[0]]
    pts = round(sum(r[5] or 0 for r in rows if r[4] and r[4] != "IR") + G.adj(wk).get(t["id"], 0), 2)
    G.c.execute("UPDATE fl_lineups SET final=?, pts=?, spots=? WHERE league_id=? AND wk=? AND team_id=?",
                (json.dumps(rows, ensure_ascii=False), pts, json.dumps({p: s for p, s in now.items() if s}), G.lid, wk, t["id"]))
    rescore(G, wk, t["id"], pts)
    G.log("fixed", t["id"], at=wk, was=old, pts=pts, **moved(lambda p: by[p][1], was, now), **reason, boss=True)
    tell(G, t, wk, old, pts)


def rescore(G, wk, tid, pts):
    """A closed week's game with a team's new score, and the trophies that depend on it."""
    for side, col in (("a", "ap"), ("b", "bp")):
        G.c.execute(f"UPDATE fl_games SET {col}=? WHERE league_id=? AND wk=? AND {side}=? AND done=1", (pts, G.lid, wk, tid))
    G.save_cups()


def tell(G, t, wk, old, pts):
    """Let whoever runs the team know their score changed."""
    if old != pts:
        league_alerts.team(G, t["id"], "lineup", f"Your week {wk} score changed", f"The commissioner corrected it from {old:.2f} to {pts:.2f} in {G.L['name']}.", "log", f"fix-{G.L['code']}-{wk}", 86400)
