"""The fun extras in full fantasy leagues: team looks, rivalry week, and the season wrap-up.

Loaded by full_leagues.py, which runs the season (FL here, and A is the accounts server). web/leaguefun.js draws all of it.

Looks: a background, a bull, and the bull's coat color for each team, saved in fl_looks, plus horn and gear colors (null for the bull's own). A team that hasn't picked gets one from its place in the draft
order, which the browser works out. The names in COLORS and BULLS have to match leaguefun.js.
Rivalry week: a regular season week set by the "rivalry" rule (0 for none). Until it opens, managers pick a rival (fl_rivals). When it
opens, face_off() pairs that week's games again: first as many pairs who picked each other as it can, then as many one-way picks,
then whoever was already due to meet. The pairs stay in fl_rweek, and every winner that week gets a trophy (fl_cups.riv).
Wrap-up: wrap() sums up each team's closed weeks, playoffs included. It's worked out from the stored lineups, never saved.
Looks and rivals carry over when the league starts its next season.
"""
import json
import secrets

A = FL = None  # fumbull_accounts and full_leagues, set by use()
COLORS = ("teal", "navy", "blue", "sky", "green", "lime", "gold", "orange", "rust", "red", "pink", "purple", "brown", "black", "silver", "cream")
BULLS = ("stomper", "ringer", "shaggy", "wide", "blitz", "cool", "king", "rookie", "bot", "steam", "sheriff", "punk")
WEEKS = range(2, 15)  # the weeks that are regular season in every league


def use(server, leagues):
    global A, FL
    A, FL = server, leagues
    A.ROUTES.update({("POST", "full/look"): look, ("POST", "full/rival"): rival, ("GET", "full/wrap"): wrap_up})


def tables(c):
    c.executescript("""
      CREATE TABLE IF NOT EXISTS fl_looks (team_id INTEGER PRIMARY KEY REFERENCES bb_teams(id) ON DELETE CASCADE, main TEXT NOT NULL,
                                           trim TEXT NOT NULL, bull TEXT NOT NULL, horn TEXT, gear TEXT);
      CREATE TABLE IF NOT EXISTS fl_rivals (team_id INTEGER PRIMARY KEY REFERENCES bb_teams(id) ON DELETE CASCADE,
                                            league_id INTEGER NOT NULL REFERENCES bb_leagues(id) ON DELETE CASCADE,
                                            rival INTEGER NOT NULL REFERENCES bb_teams(id) ON DELETE CASCADE);
      CREATE INDEX IF NOT EXISTS fl_rivals_league ON fl_rivals (league_id);
      CREATE TABLE IF NOT EXISTS fl_rweek (league_id INTEGER PRIMARY KEY REFERENCES bb_leagues(id) ON DELETE CASCADE, wk INTEGER NOT NULL, pairs TEXT NOT NULL);
    """)
    if "riv" not in {r[1] for r in c.execute("PRAGMA table_info(fl_cups)")}:
        c.execute("ALTER TABLE fl_cups ADD COLUMN riv INTEGER NOT NULL DEFAULT 0")


def wipe(c, lid):
    """The season is starting over. Looks stay."""
    for t in ("fl_rivals", "fl_rweek"):
        c.execute(f"DELETE FROM {t} WHERE league_id=?", (lid,))


def left(c, tid):
    """A manager left, so the next one starts fresh."""
    for t in ("fl_looks", "fl_rivals"):
        c.execute(f"DELETE FROM {t} WHERE team_id=?", (tid,))


def carry(c, lid):
    """Bring everyone's look and rival along from this league's last season."""
    was = c.execute("SELECT x.league_id FROM fl_family f JOIN fl_family x ON x.family = f.family WHERE f.league_id=? AND x.league_id<? ORDER BY x.league_id DESC LIMIT 1", (lid, lid)).fetchone()
    if not was:
        return
    c.execute("""INSERT OR IGNORE INTO fl_looks (team_id, main, trim, bull, horn, gear) SELECT n.id, k.main, k.trim, k.bull, k.horn, k.gear FROM bb_teams n
                 JOIN bb_teams o ON o.user_id = n.user_id AND o.league_id=? JOIN fl_looks k ON k.team_id = o.id WHERE n.league_id=?""", (was[0], lid))
    c.execute("""INSERT OR IGNORE INTO fl_rivals (team_id, league_id, rival) SELECT n.id, n.league_id, m.id FROM bb_teams n
                 JOIN bb_teams o ON o.user_id = n.user_id AND o.league_id=? JOIN fl_rivals r ON r.team_id = o.id
                 JOIN bb_teams p ON p.id = r.rival JOIN bb_teams m ON m.user_id = p.user_id AND m.league_id = n.league_id WHERE n.league_id=?""", (was[0], lid))


# ---------- rivalry week ----------
def drawn(c, lid):
    """(week, [[team, team, how many of them picked the other]]) once the matchups are set, or None."""
    r = c.execute("SELECT wk, pairs FROM fl_rweek WHERE league_id=?", (lid,)).fetchone()
    return r and (r[0], json.loads(r[1]))


def coming(G):
    """The rivalry week people can still pick for, or 0."""
    wk = G.R["rivalry"]
    return wk if G.S["wk"] < wk < G.pstart and not G.S["done"] and not drawn(G.c, G.lid) else 0


def picks(c, lid):
    return dict(c.execute("SELECT team_id, rival FROM fl_rivals WHERE league_id=?", (lid,)))


def match(ids, worth):
    """Pairs everyone up for the most total worth. ids has an even length, 14 at most, so trying every set of teams is quick."""
    best = {0: (0, None, None)}  # {bits of the teams already paired: (worth, the bits before, the pair that was added)}
    for bits in range(1 << len(ids)):
        if bits not in best:
            continue
        i = next((k for k in range(len(ids)) if not bits >> k & 1), None)
        if i is None:
            break
        for j in range(i + 1, len(ids)):
            if not bits >> j & 1:
                to, n = bits | 1 << i | 1 << j, best[bits][0] + worth(ids[i], ids[j])
                if to not in best or n > best[to][0]:
                    best[to] = (n, bits, (ids[i], ids[j]))
    out, bits = [], (1 << len(ids)) - 1
    while bits:
        _, bits, pair = best[bits]
        out.append(pair)
    return out


def face_off(G, wk):
    """Called when a week opens. If it's rivalry week, its games are paired again from the picks."""
    if wk != G.R["rivalry"] or not G.S["start"] < wk < G.pstart or drawn(G.c, G.lid):
        return
    games, P = G.games(wk), picks(G.c, G.lid)
    due = {frozenset((g["a"], g["b"])) for g in games}
    both = lambda a, b: (P.get(a) == b) + (P.get(b) == a)
    ids = [t["id"] for t in G.T]
    secrets.SystemRandom().shuffle(ids)  # so a tie between two picks is luck, not draft order
    pairs = match(ids, lambda a, b: (0, 100, 10000)[both(a, b)] + (frozenset((a, b)) in due))
    for g, (a, b) in zip(games, pairs):
        G.c.execute("UPDATE fl_games SET a=?, b=? WHERE league_id=? AND wk=? AND n=?", (a, b, G.lid, wk, g["n"]))
    G.c.execute("INSERT INTO fl_rweek (league_id, wk, pairs) VALUES (?,?,?)", (G.lid, wk, json.dumps([[a, b, both(a, b)] for a, b in pairs])))
    G.log("faceoff")


def winners(G):
    """The teams that won a rivalry week trophy."""
    d = drawn(G.c, G.lid)
    return {g["a"] if g["ap"] > g["bp"] else g["b"] for g in G.games(d[0]) if g["done"] and g["ap"] != g["bp"]} if d else set()


def check_week(G, wk):
    """Whether the commissioner can move rivalry week here in the middle of a season, or Bad."""
    if wk == G.R["rivalry"]:
        return
    if drawn(G.c, G.lid):
        raise A.Bad(409, "This season's rivalry week is already set.")
    if wk and not G.S["wk"] < wk < G.pstart:
        raise A.Bad(409, f"Pick a week after this one and before the playoffs start in week {G.pstart}.")


def view(G):
    """What the league's pages need: {"looks": [...], "rivals": [...], "rivalry": {...}}, teams by their place in the draft order."""
    L = {r[0]: r[1:] for r in G.c.execute("SELECT k.team_id, k.main, k.trim, k.bull, k.horn, k.gear FROM fl_looks k JOIN bb_teams t ON t.id = k.team_id WHERE t.league_id=?", (G.lid,))}
    P, d = picks(G.c, G.lid), drawn(G.c, G.lid)
    return {"looks": [L.get(t["id"]) for t in G.T], "rivals": [G.ix.get(P.get(t["id"])) for t in G.T],
            "rivalry": {"wk": d[0] if d else coming(G), "pairs": [[G.ix[a], G.ix[b], n] for a, b, n in d[1]] if d else None}}


def look(h, c, q, b):
    """Your team's colors and bull. This works after the season too, for the wrap-up card."""
    u, L, T = A.bb_begin(h, c, b)
    t = next((t for t in T if t["uid"] == u["id"]), None)
    if not t:
        raise A.Bad(403, "You don't have a team in this league.")
    main, trim, bull, horn, gear = (b.get(k) for k in ("main", "trim", "bull", "horn", "gear"))
    if main not in COLORS or trim not in COLORS or bull not in BULLS or not all(x is None or x in COLORS for x in (horn, gear)):
        raise A.Bad(400, "That look doesn't work. Reload the page and try again.")
    if main == trim:
        raise A.Bad(400, "Pick two different colors.")
    c.execute("INSERT OR REPLACE INTO fl_looks (team_id, main, trim, bull, horn, gear) VALUES (?,?,?,?,?,?)", (t["id"], main, trim, bull, horn, gear))
    return FL.done(c, FL.Season(c, L), u)


def rival(h, c, q, b):
    """Pick a rival (team "to"), or take the pick back (null)."""
    u, G, t, _ = FL.begin(h, c, {**b, "team": None})
    if not coming(G):
        raise A.Bad(409, "Rivalry week's matchups are already set." if drawn(c, G.lid) else "There's no rivalry week coming up.")
    to = b.get("to")
    if to is not None and not any(x["id"] == to and x is not t for x in G.T):
        raise A.Bad(400, "Pick another team in the league.")
    if picks(c, G.lid).get(t["id"]) != to:
        c.execute("DELETE FROM fl_rivals WHERE team_id=?", (t["id"],))
        c.execute("DELETE FROM fl_log WHERE league_id=? AND team_id=? AND kind='rival'", (G.lid, t["id"]))  # only the newest pick is news
        if to is not None:
            c.execute("INSERT INTO fl_rivals (team_id, league_id, rival) VALUES (?,?,?)", (t["id"], G.lid, to))
            G.log("rival", t["id"], to=G.ix[to])
    return FL.done(c, G, u)


# ---------- the season wrap-up ----------
def wrap(G):
    """For each team, by place in the draft order: how it finished, its best week, worst benching, biggest rival, and top player."""
    c, won, table, d = G.c, winners(G), {r["i"]: r for r in G.table()}, drawn(G.c, G.lid)
    games = [g for g in G.games() if g["done"] and g["b"]]
    rows = {(wk, tid): json.loads(f) for wk, tid, f in c.execute("SELECT wk, team_id, final FROM fl_lineups WHERE league_id=? AND final IS NOT NULL", (G.lid,))}
    place, awards, out = G.places(), G.week_awards(), []
    for i, t in enumerate(G.T):
        mine = []  # [week, points, other team, their points]
        for g in games:
            if t["id"] in (g["a"], g["b"]):
                mine.append((g["wk"], g["ap"], g["b"], g["bp"]) if g["a"] == t["id"] else (g["wk"], g["bp"], g["a"], g["ap"]))
        r = table[i]
        x = {**{k: r[k] for k in ("w", "l", "t", "pf", "rank")}, "place": place.get(t["id"]), "best": None, "bench": None, "rival": None, "star": None, "smart": None,
             "trophy": t["id"] in won, "awards": {}}
        if mine:
            wk, p, o, q = max(mine, key=lambda m: m[1])
            x["best"] = [wk, p, G.ix[o], q]
            swap, stars = None, {}
            for wk, p, o, q in mine:
                R = rows[wk, t["id"]]
                on, off = [r for r in R if r[4] and r[4] != "IR"], [r for r in R if not r[4]]
                for r in on:
                    s = stars.setdefault(r[0], [r[1], 0, 0])
                    s[1], s[2] = round(s[1] + (r[5] or 0), 2), s[2] + 1
                    for y in off:
                        n = round((y[5] or 0) - (r[5] or 0), 2)
                        if y[2] in FL.FITS.get(r[4], (r[4],)) and n > (swap[5] if swap else 0):
                            swap = [wk, y[1], y[5], r[1], r[5] or 0, n, p < q < p + n]  # the last one: it cost them the game
            x["bench"], x["star"] = swap, max(stars.values(), key=lambda s: s[1], default=None)
            foes = {}
            for _, p, o, q in mine:
                f = foes.setdefault(o, [0, 0, 0, 0])
                f[0 if p > q else 1 if p < q else 2] += 1
                f[3] += p - q
            pick = next((b if a == t["id"] else a for a, b, n in d[1] if n and t["id"] in (a, b)), None) if d else None
            foe = pick if pick in foes else max(foes, key=lambda o: (sum(foes[o][:3]), -abs(foes[o][0] - foes[o][1]), -abs(foes[o][3])))
            x["rival"] = [G.ix[foe], *foes[foe][:3], foe == pick]
        share = [r[4] for w in awards.values() for r in w["rate"] if r[0] == i]
        x["smart"] = round(sum(share) / len(share)) if share else None
        for w in awards.values():
            for kind, ts, *_ in w["awards"]:
                if i in ts:
                    x["awards"][kind] = x["awards"].get(kind, 0) + 1
        out.append(x)
    return out


def wrap_up(h, c, q, b):
    L = A.bb_league(c, q.get("code", ""))
    G = FL.Season(c, L) if L["kind"] == "full" else None
    if not G or not G.S:
        raise A.Bad(409, "The season starts after the draft.")
    return {"teams": wrap(G)}
