"""Draft cheat sheets, for every league, and player watchlists, for full fantasy leagues.

Loaded by full_leagues.py (FL here, and A is the accounts server). web/leaguelists.js draws both.

Cheat sheet: a team's own player order for its draft, in bb_sheets. It belongs to the team, so co-managers share it, and nobody else sees it.
"ids" is only the top of the list, down to the last player the team has moved. Everyone after that follows in the league's rankings (order()),
so players nobody has touched still move with each day's projections. "skip" is who autopick should leave alone. bb_choose() in the
accounts server goes by the queue first, then the sheet. web/bestball.js works out the same order in placeOf(), so change both together.

Watchlist: the players someone has starred in a league, in fl_watch. It belongs to the person, not the team. They hear when one is dropped
(dropped(), called by Season.take_out) or gets a worse injury status (hurt(), called every minute by league_alerts.watch). fl_watch.st is
the last status seen.
"""
import datetime as dt
import json

import league_alerts

A = FL = None  # fumbull_accounts and full_leagues, set by use()
DEPTH, STARS = 400, 50  # how far down a sheet can go, and players on a watchlist
WORSE = ("", "Questionable", "Doubtful", "Out", "IR")  # injury statuses, from fine to worst


def use(server, leagues):
    global A, FL
    A, FL = server, leagues
    A.ROUTES.update({("GET", "bestball/sheet"): others, ("POST", "bestball/sheet"): edit, ("POST", "full/watch"): star})


def tables(c):
    c.executescript("""
      CREATE TABLE IF NOT EXISTS bb_sheets (team_id INTEGER PRIMARY KEY REFERENCES bb_teams(id) ON DELETE CASCADE, ids TEXT NOT NULL, skip TEXT NOT NULL, at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS fl_watch (league_id INTEGER NOT NULL REFERENCES bb_leagues(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                                           pid TEXT NOT NULL, st TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (league_id, user_id, pid));
    """)


def left(c, lid, uid, tid=None):
    """Someone left a league. tid: their team, if nobody runs it now."""
    c.execute("DELETE FROM fl_watch WHERE league_id=? AND user_id=?", (lid, uid))
    if tid:
        c.execute("DELETE FROM bb_sheets WHERE team_id=?", (tid,))


# ---------- cheat sheets ----------
def sheet(c, tid):
    """(the players a team has put in order, who it doesn't want)"""
    r = c.execute("SELECT ids, skip FROM bb_sheets WHERE team_id=?", (tid,)).fetchone()
    return (json.loads(r[0]), json.loads(r[1])) if r else ([], [])


def order(ranks, ids):
    """The league's rankings, [(player id, ...)], with the sheet's players moved to the top. Anyone who can't be drafted in this league is left out."""
    by = {r[0]: r for r in ranks}
    top = [p for p in ids if p in by]
    first = set(top)
    return [by[p] for p in top] + [r for r in ranks if r[0] not in first]


def seen(c, t):
    """A team's own sheet, for the draft room."""
    ids, skip = sheet(c, t["id"]) if t else ([], [])
    return {"ids": ids, "skip": skip}


def others(h, c, q, b):
    """Your sheets in other leagues, newest first, to copy from."""
    u = h.need_user(c)
    rows = c.execute("""SELECT l.code, l.name, l.season FROM bb_sheets x JOIN bb_seats s ON s.team_id = x.team_id JOIN bb_leagues l ON l.id = s.league_id
                        WHERE s.user_id=? AND l.code<>? ORDER BY x.at DESC LIMIT 20""", (u["id"], str(q.get("code", "")).upper())).fetchall()
    return {"others": [{"code": a, "name": n, "season": s} for a, n, s in rows]}


def edit(h, c, q, b):
    """Change your sheet: "move" a player "to" a place (from 0), "skip" one or take that back ("on"), copy the one "from" another
    league of yours, or "clear" it. Each is one small step, so two co-managers can't undo each other's work."""
    u, L, T = A.bb_begin(h, c, b)
    t = A.bb_mine(T, u["id"])
    if L["st"] == "done":
        raise A.Bad(409, "This draft is over.")
    ids, skip = sheet(c, t["id"])
    ranks = A.bb_ranks(L)
    known = lambda p: isinstance(p, str) and any(p == r[0] for r in ranks)
    if b.get("move") is not None:
        pid, to, full, here = b["move"], b.get("to"), [r[0] for r in order(ranks, ids)], {r[0] for r in ranks}
        if not known(pid) or type(to) is not int or not 0 <= to < len(full):
            raise A.Bad(400, "That player isn't in this draft.")
        if to >= DEPTH:
            raise A.Bad(400, f"A cheat sheet can go down to number {DEPTH}.")
        full.remove(pid)
        full.insert(to, pid)
        ids = full[:min(DEPTH, max(len({*ids, pid} & here), to + 1))]  # past the last player they've moved, it's the rankings
    elif b.get("skip") is not None:
        if not known(b["skip"]):
            raise A.Bad(400, "That player isn't in this draft.")
        skip = [p for p in skip if p != b["skip"]] + ([b["skip"]] if b.get("on") is True else [])
        if len(skip) > DEPTH:
            raise A.Bad(400, f"You can skip up to {DEPTH} players.")
    elif b.get("from") is not None:
        F = A.bb_league(c, b["from"])
        ids, skip = sheet(c, A.bb_mine(A.bb_teams(c, F["id"]), u["id"])["id"])
        here = {r[0] for r in ranks}
        ids, skip = [p for p in ids if p in here], [p for p in skip if p in here]
        if not ids and not skip:
            raise A.Bad(409, f"There's no cheat sheet to copy from {F['name']}.")
    elif b.get("clear") is True:
        ids, skip = [], []
    else:
        raise A.Bad(400, "Unknown action.")
    if ids or skip:
        c.execute("INSERT INTO bb_sheets (team_id, ids, skip, at) VALUES (?,?,?,?) ON CONFLICT(team_id) DO UPDATE SET ids=excluded.ids, skip=excluded.skip, at=excluded.at",
                  (t["id"], json.dumps(ids), json.dumps(skip), A.now()))
    else:
        c.execute("DELETE FROM bb_sheets WHERE team_id=?", (t["id"],))
    c.commit()  # only this team sees it, so nobody else needs a new version
    return {"ids": ids, "skip": skip}


# ---------- watchlists ----------
def stars(c, lid, uid):
    """The players someone is watching in a league, newest first."""
    return [p for p, in c.execute("SELECT pid FROM fl_watch WHERE league_id=? AND user_id=? ORDER BY at DESC, rowid DESC", (lid, uid or 0))]


def star(h, c, q, b):
    """Watch a player ("pid"), or stop with "on" false."""
    u, G, _, _ = FL.begin(h, c, {**b, "team": None})
    pid, now = FL.one(b, "pid"), stars(c, G.lid, u["id"])
    if b.get("on") is False:
        c.execute("DELETE FROM fl_watch WHERE league_id=? AND user_id=? AND pid=?", (G.lid, u["id"], pid))
    elif pid not in now:
        G.can_add(pid)
        if len(now) >= STARS:
            raise A.Bad(409, f"A watchlist holds up to {STARS} players. Take one off first.")
        c.execute("INSERT INTO fl_watch (league_id, user_id, pid, st, at) VALUES (?,?,?,?,?)", (G.lid, u["id"], pid, FL.hurt(pid), G.t))
    c.commit()  # it's theirs alone, so the league doesn't get a new version
    return FL.view(c, A.bb_league(c, G.L["code"]), u)


def dropped(G, tid, pid):
    """A team let a player go. Call it after they're on waivers. In an offseason everyone goes back into the draft, so there's nothing to tell."""
    if G.off:
        return
    name, until = G.info(pid)[0], G.wire().get(pid, 0)
    if G.standing(pid, G.wire()) == "free":
        how = "Free to add now"
    elif G.S["live"] and until > G.t:
        how = "On waivers until " + dt.datetime.fromtimestamp(until, FL.ET).strftime("%a %-I:%M %p ET")
    else:
        how = "On waivers"
    for uid, in G.c.execute("SELECT user_id FROM fl_watch WHERE league_id=? AND pid=?", (G.lid, pid)).fetchall():
        if uid != G.by and uid not in G.T[G.ix[tid]]["uids"]:
            league_alerts.tell(G.c, G.L, uid, "watch", f"{name} was dropped", f"{how} in {G.L['name']}. {G.T[G.ix[tid]]['name']} let them go.", "watch",
                               f"watch-{G.L['code']}-{pid}", 86400, hold=G.by is None)


def hurt(c):
    """Tell people about watched players whose injury status got worse, once each however many leagues they're watched in. A replay plays old
    weeks, so there today's injuries are only written down."""
    if not (A.data("bestball.json") or {}).get("inj"):  # no labels at all means the file didn't load, not that everyone is healthy
        return
    news = {}
    for lid, code, live, uid, pid, st in c.execute("""SELECT w.league_id, l.code, s.live, w.user_id, w.pid, w.st FROM fl_watch w JOIN bb_leagues l ON l.id = w.league_id
                                                      JOIN fl_state s ON s.league_id = l.id WHERE s.done=0 ORDER BY l.created DESC""").fetchall():
        now = FL.hurt(pid)
        if now == st:
            continue
        c.execute("UPDATE fl_watch SET st=? WHERE league_id=? AND user_id=? AND pid=?", (now, lid, uid, pid))
        if live and now in WORSE and WORSE.index(now) > (WORSE.index(st) if st in WORSE else 0):
            news.setdefault((uid, pid, now), []).append(code)
    for (uid, pid, now), codes in news.items():
        L, name = A.bb_league(c, codes[0]), A.bb_pool()["by"].get(pid, (pid,))[0]
        more = f" and {len(codes) - 1} other {'league' if len(codes) == 2 else 'leagues'}" if len(codes) > 1 else ""
        league_alerts.tell(c, L, uid, "watch", f"{name} is {'on injured reserve' if now == 'IR' else now.lower()}", f"On your watchlist in {L['name']}{more}.",
                           "watch", f"inj-{pid}", 86400, hold=True)  # the tag push/fumbull_push.py uses, so someone who also follows them sees one alert, not two
    c.commit()
