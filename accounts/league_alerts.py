"""Alerts for full fantasy leagues: trades, waiver results, lineups with a hole in them, close matchups, league chat, draft day (league_plan.py), and watchlists (league_lists.py).

Loaded by full_leagues.py. A is fumbull_accounts, whose push_to() sends them. Each kind has a switch on #notifications (web/push.js).

tell() puts an alert in la_queue in the same transaction as whatever caused it, so a change that's rolled back never alerts anyone.
watch(), a thread beside the clocks, sends what's due. Anything the clock does on its own (waivers and closing weeks are at 5 AM
Eastern) waits until 8 AM. Whoever pressed the button that caused something isn't told about it.

Every minute, scan() looks at the leagues playing a live week:
  lineup    a starter who's on a bye, out, or on IR, or an empty spot, up to two hours before the kickoff that would make it too late to
            fix. Told once per problem (la_told.d). Teams on auto lineup are left alone.
  matchup   half the starters are done, someone is still to play, and the projected finish is within CLOSE. Once per matchup.
"""
import datetime as dt
import json
import time
from concurrent.futures import ThreadPoolExecutor

A = FL = None  # fumbull_accounts and full_leagues, set by use()
KINDS = ("chat", "trade", "waiver", "lineup", "matchup", "draftday", "watch")
MORNING, BEFORE, CLOSE = 8, 2 * 3600, 10  # the hour alerts from overnight go out, how early the lineup warning comes, and a close matchup in points
GAME = 11400  # about how long an NFL game takes, in seconds


def tables(c):
    c.executescript("""
      CREATE TABLE IF NOT EXISTS la_queue (id INTEGER PRIMARY KEY, league_id INTEGER NOT NULL REFERENCES bb_leagues(id) ON DELETE CASCADE,
                                           user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, kind TEXT NOT NULL, msg TEXT NOT NULL,
                                           send INTEGER NOT NULL, until INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS la_queue_send ON la_queue (send);
      CREATE TABLE IF NOT EXISTS la_told (league_id INTEGER NOT NULL REFERENCES bb_leagues(id) ON DELETE CASCADE, wk INTEGER NOT NULL,
                                          team_id INTEGER NOT NULL, kind TEXT NOT NULL, d TEXT NOT NULL DEFAULT '', PRIMARY KEY (league_id, wk, team_id, kind));
    """)


def use(server, leagues):
    global A, FL
    A, FL = server, leagues


def awake(t):
    """t, or 8 AM Eastern if that's still ahead today."""
    d = dt.datetime.fromtimestamp(t, FL.ET)
    return int(d.replace(hour=MORNING, minute=0, second=0, microsecond=0).timestamp()) if d.hour < MORNING else int(t)


def tell(c, L, uid, kind, title, body, tab, tag, ttl, hold=False):
    """Queue an alert about league L that opens one of its pages. ttl: seconds it's worth delivering. hold: not before morning."""
    t = A.now()
    send = awake(t) if hold else t
    msg = {"title": title, "body": body, "url": f"{A.SITE}/#league-{L['code']}{'-' + tab if tab else ''}", "tag": tag, "renotify": True}
    c.execute("INSERT INTO la_queue (league_id, user_id, kind, msg, send, until) VALUES (?,?,?,?,?,?)", (L["id"], uid, kind, json.dumps(msg, ensure_ascii=False), send, send + ttl))


def team(G, tid, *a, **kw):
    """tell() for everyone who runs a team, except the one doing this."""
    for uid in G.T[G.ix[tid]]["uids"]:
        if uid != G.by:
            tell(G.c, G.L, uid, *a, hold=G.by is None, **kw)


def reset(c, lid):
    for t in ("queue", "told"):
        c.execute(f"DELETE FROM la_{t} WHERE league_id=?", (lid,))


def words(xs):
    xs = list(xs)
    return xs[0] if len(xs) == 1 else f"{xs[0]} and {xs[1]}" if len(xs) == 2 else f"{', '.join(xs[:-1])}, and {xs[-1]}" if xs else "nothing"


# ---------- trades and waivers, called as they happen ----------
def trade(G, x, what, why=""):
    """what: offered, accepted, review (accepted, but held for review), wait (accepted, but someone in it is playing), declined,
    vetoed, done, or off."""
    nm = lambda t: G.T[G.ix[t]]["name"]
    who = lambda ps: words(FL.keep.phrase(G, p) if FL.keep.is_pick(p) else G.info(p)[0] for p in ps)
    say = lambda t, title, body: team(G, t, "trade", title, f"{body} {G.L['name']}.", "trades" if what in ("offered", "review", "wait") else "", f"trade-{G.L['code']}-{x['id']}", 86400)
    a, b = x["a"], x["b"]
    if what == "offered":
        if G.T[G.ix[b]]["uid"]:
            say(b, f"Trade offer from {nm(a)}", f"You'd get {who(x['give'])} for {who(x['get'])}.")
        elif G.L["owner"] != G.by:  # the commissioner answers for a team nobody runs
            tell(G.c, G.L, G.L["owner"], "trade", f"Trade offer for {nm(b)}", f"They have no manager, so it's yours to answer. {G.L['name']}.", "trades", f"trade-{G.L['code']}-{x['id']}", 86400)
    elif what in ("accepted", "review", "wait"):
        say(a, f"{nm(b)} accepted your trade", f"You {'get' if what == 'accepted' else 'will get'} {who(x['get'])} for {who(x['give'])}{ {'accepted': '', 'review': ', once the review is over', 'wait': ', once nobody in it is playing'}[what]}.")
    elif what == "declined":
        say(a, f"{nm(b)} declined your trade", f"You had asked for {who(x['get'])}.")
    else:
        for me, them, got in ((a, b, x["get"]), (b, a, x["give"])):
            say(me, {"vetoed": "Your trade was blocked", "done": "Your trade went through", "off": "Your trade fell through"}[what],
                {"vetoed": f"The commissioner blocked your trade with {nm(them)}.", "done": f"You got {who(got)} from {nm(them)}.", "off": f"It was with {nm(them)}. {why}"}[what])


def waivers(G, res):
    """After a waiver run. res: {team id: (names they got, names they missed)}."""
    for tid, (got, missed) in res.items():
        missed = [n for n in dict.fromkeys(missed) if n not in got]
        body = " ".join(([f"You got {words(got)}."] if got else []) + ([f"You missed out on {words(missed)}."] if missed else []))
        if body:
            team(G, tid, "waiver", f"Waiver results: {G.L['name']}", body, "" if not got else "team", f"waiver-{G.L['code']}", 86400)


# ---------- during a live week ----------
def told(c, G, tid, kind):
    r = c.execute("SELECT d FROM la_told WHERE league_id=? AND wk=? AND team_id=? AND kind=?", (G.lid, G.S["wk"], tid, kind)).fetchone()
    return r and r[0]


def tick_off(c, G, tid, kind, d=""):
    c.execute("INSERT INTO la_told VALUES (?,?,?,?,?) ON CONFLICT(league_id, wk, team_id, kind) DO UPDATE SET d=excluded.d", (G.lid, G.S["wk"], tid, kind, d))


def trouble(G, tid):
    """({what's wrong: how to say it}, the last moment to fix it) for a lineup. Only things nobody would do on purpose."""
    wk, spots, bad, kos = G.S["wk"], G.spots(tid), {}, []
    on, room = {p: s for p, s in spots.items() if s != "IR"}, dict(G.cfg["slots"])
    ko = lambda p: (G.game_of(p, wk)[0] or {}).get("ko") or 0
    for p, s in on.items():
        room[s] -= 1
        if G.locked(p):
            continue
        st = FL.hurt(p)
        if not G.game_of(p, wk)[0]:
            bad[p] = f"{G.info(p)[0]} is on a bye"
        elif st in FL.HURT:
            bad[p] = f"{G.info(p)[0]} is {'on injured reserve' if st == 'IR' else 'out'}"
            kos.append(ko(p))
    for s, n in room.items():
        if n > 0:
            name = {"DEF": "D/ST", "FLEX": "flex", "SFLEX": "superflex", "K": "kicker"}.get(s, s)
            bad["empty-" + s] = f"your {name} spot is empty" if n == 1 else f"{n} of your {name} spots are empty"
    if not bad:
        return {}, 0
    kos += [ko(p) for p, s in G.best(tid).items() if s != "IR" and p not in on and G.proj(p, wk) > 0]  # who would come off the bench
    kos = [k for k in kos if k > G.t]
    if not kos:  # nobody on the roster can help, so go by when most games start
        count = {}
        for g in G.nfl(wk).values():
            if g["ko"] and g["ko"] > G.t:
                count[g["ko"]] = count.get(g["ko"], 0) + 1
        kos = [min(count, key=lambda k: (-count[k], k))] if count else []
    return bad, min(kos, default=0)


def lineups(c, G):
    playing = {t for g in G.games(G.S["wk"]) if g["b"] for t in (g["a"], g["b"])}
    for t in G.T:
        if not t["uid"] or t["auto"] or t["id"] not in playing:
            continue
        bad, by = trouble(G, t["id"])
        was = set((told(c, G, t["id"], "lineup") or "").split())
        if not bad or not by - BEFORE <= G.t < by or set(bad) <= was:
            continue
        tick_off(c, G, t["id"], "lineup", " ".join(sorted(was | set(bad))))
        what = words(bad.values())
        when = dt.datetime.fromtimestamp(by, FL.ET).strftime("%I:%M %p").lstrip("0")
        for uid in t["uids"]:
            tell(c, G.L, uid, "lineup", "Your lineup is Unstartabull", f"{what[0].upper()}{what[1:]}. Fix it by {when} ET in {G.L['name']}.", "team", "lineup-" + G.L["code"], by - G.t)


def side(G, tid):
    """(points so far, projected finish, starters done, starters still going or to come) for a team's week."""
    wk, spots = G.S["wk"], G.spots(tid)
    on = [(p, pos) for p, pos in G.roster(tid) if spots.get(p) not in (None, "IR")]
    worth, extra = G.worth(on, wk), G.adj(wk).get(tid, 0)
    now, more, done, left = sum(worth.values()) + extra, 0, 0, 0
    for p, _ in on:
        g = G.game_of(p, wk)[0]
        if not g or g["st"] == "scheduled" and FL.hurt(p) in FL.HURT:
            continue
        if g["st"] == "final" or G.ended(g):
            done += 1
        else:
            left += 1
            share = 1 if g["st"] == "scheduled" else min(1, max(.02, 1 - (G.t - g["ko"]) / GAME)) if g["ko"] else .5
            more += G.proj(p, wk) * share
    return round(now, 2), now + more, done, left


def matchups(c, G):
    for g in G.games(G.S["wk"]):
        if not g["b"] or told(c, G, g["a"], "matchup") is not None or not any(G.T[G.ix[t]]["uid"] for t in (g["a"], g["b"])):
            continue
        X = {t: side(G, t) for t in (g["a"], g["b"])}
        done, left, gap = (sum(x[2] for x in X.values()), sum(x[3] for x in X.values()), abs(X[g["a"]][1] - X[g["b"]][1]))
        if not left or done < left or gap > CLOSE:
            continue
        tick_off(c, G, g["a"], "matchup")
        for me, them in ((g["a"], g["b"]), (g["b"], g["a"])):
            edge = X[me][1] - X[them][1]
            for uid in G.T[G.ix[me]]["uids"]:
                nm = lambda t: f"{G.T[G.ix[t]]['name']} {X[t][0]:.2f}"
                call = "It's too close to call" if gap < 1 else f"You're projected to {'win' if edge > 0 else 'lose'} by {gap:.1f}"
                tell(c, G.L, uid, "matchup", "Your matchup is close", f"{nm(me)}, {nm(them)}. {call}, with {left} {'starter' if left == 1 else 'starters'} left between you. {G.L['name']}.",
                     "sunday", "matchup-" + G.L["code"], 2 * 3600)


def scan(c):
    """Lineup warnings and close matchups, for leagues whose week has a game coming up soon or already played."""
    near = {}
    for code, season, wk in c.execute("""SELECT l.code, l.season - l.practice, s.wk FROM bb_leagues l JOIN fl_state s ON s.league_id = l.id
                                         WHERE s.live=1 AND s.done=0""").fetchall():
        if (season, wk) not in near:
            t, G = A.now(), [g for g in A.bb_points(season)["games"].values() if g["wk"] == wk]
            soon = any(g["ko"] and g["ko"] - BEFORE <= t < g["ko"] for g in G)
            near[season, wk] = soon, any(g["st"] != "scheduled" for g in G) and any(g["st"] != "final" for g in G)
        soon, on = near[season, wk]
        if not soon and not on:
            continue
        try:
            c.execute("BEGIN IMMEDIATE")
            G = FL.Season(c, A.bb_league(c, code))
            if G.S and G.S["live"] and not G.S["done"] and G.S["wk"] == wk:
                if soon:
                    lineups(c, G)
                if on:
                    matchups(c, G)
            c.commit()
        except Exception as e:  # noqa: BLE001 (one league's trouble must not stop the others)
            c.rollback()
            A.log(f"league alerts {code}: {type(e).__name__}: {e}")


# ---------- sending ----------
def due(c):
    """[(user id, kind, message, seconds left)] to send now. They leave the queue first: a crash never sends twice."""
    t, out = A.now(), []
    for i, lid, uid, kind, msg, until in c.execute("SELECT id, league_id, user_id, kind, msg, until FROM la_queue WHERE send<=? ORDER BY id", (t,)).fetchall():
        c.execute("DELETE FROM la_queue WHERE id=?", (i,))
        here = c.execute("SELECT 1 FROM bb_seats WHERE league_id=? AND user_id=?", (lid, uid)).fetchone()
        if here and until > t and (kind != "chat" or FL.league_chat.unread(c, lid, uid)):  # they may have read it, or left, since
            out.append((uid, kind, json.loads(msg), until - t))
    c.commit()
    return out


def watch():
    c, last = A.db(), 0
    with ThreadPoolExecutor(4) as pool:
        while True:
            try:
                for x in due(c):
                    pool.submit(A.push_to, *x)
                if time.time() - last >= 60:
                    last = time.time()
                    FL.league_plan.remind(c)
                    scan(c)
                    FL.league_lists.hurt(c)
            except Exception as e:  # noqa: BLE001 (alerts have to keep going)
                c.rollback()
                A.log(f"league alerts: {type(e).__name__}: {e}")
            time.sleep(2)
