"""Keeper and dynasty leagues: what carries over from one season of a full league to the next, and trading draft picks.

Loaded by full_leagues.py. A is fumbull_accounts and F is full_leagues. G is always a full_leagues.Season.

A league's "type" rule says what carries over:
  - redraft: nothing. Everyone joins the next season again and drafts from scratch.
  - keeper: each team keeps up to "keep" players, then everyone drafts the rest. "cost" is what a keeper costs: the round they were
    drafted in (same), one round earlier than that every year (up), or just the team's last picks (none).
  - dynasty: every team keeps everyone, and there's a draft of "rookie" rounds each year for the rookies and anyone else without a team.
Both kinds can trade picks in later drafts: next year's in a keeper league, and the next three in a dynasty league (AHEAD).

From one season to the next
  carry() makes the next season's league with every team already in it, managers and players included. The draft order runs from the
  worst finish to the champion. That league is st='open' like any league before its draft, with carry=1 and an fl_state row at week 0,
  so teams can trade, make cuts, and pick keepers in the offseason (Season.off).
  When the commissioner starts the draft, line_up() settles who is on each team (fl_base) and writes out every pick in order, with
  traded picks and the ones keepers cost already worked out (bb_leagues.seq). From there it's the usual draft room.
  After the draft a dynasty team can have too many players. It has until the season's first kickoff to cut some, or the
  lowest-ranked ones on its bench are cut for it (extra() and trim()). Teams without a manager are cut right away.

Picks are "pick-<drafts from now>-<round>-<team it first belonged to>", and go in a trade's lists next to player ids. 0 is the draft an
offseason league is waiting for, and 1 is next season's. fl_picks only has the ones that were ever traded: own is who has it now, and was is who had
it when this season's draft began, for a practice league that starts over.
"""
import json
import re

A = F = None
TYPES, COSTS, AHEAD = ("redraft", "keeper", "dynasty"), ("same", "up", "none"), {"redraft": 0, "keeper": 1, "dynasty": 3}
PICK = re.compile(r"^pick-(\d)-(\d{1,2})-(\d{1,9})$")


def tables(c):
    c.executescript("""
      CREATE TABLE IF NOT EXISTS fl_picks (league_id INTEGER NOT NULL REFERENCES bb_leagues(id) ON DELETE CASCADE, yr INTEGER NOT NULL, rd INTEGER NOT NULL,
                                           org INTEGER NOT NULL REFERENCES bb_teams(id) ON DELETE CASCADE, own INTEGER NOT NULL REFERENCES bb_teams(id) ON DELETE CASCADE,
                                           was INTEGER NOT NULL, PRIMARY KEY (league_id, yr, rd, org));
      CREATE TABLE IF NOT EXISTS fl_base (league_id INTEGER NOT NULL REFERENCES bb_leagues(id) ON DELETE CASCADE, pid TEXT NOT NULL,
                                          team_id INTEGER NOT NULL REFERENCES bb_teams(id) ON DELETE CASCADE, name TEXT NOT NULL, pos TEXT NOT NULL,
                                          at INTEGER NOT NULL, rd INTEGER, prd INTEGER, pcol INTEGER, PRIMARY KEY (league_id, pid));
      CREATE TABLE IF NOT EXISTS fl_keep (team_id INTEGER PRIMARY KEY REFERENCES bb_teams(id) ON DELETE CASCADE,
                                          league_id INTEGER NOT NULL REFERENCES bb_leagues(id) ON DELETE CASCADE, pids TEXT NOT NULL);
    """)
    if "rd" not in {r[1] for r in c.execute("PRAGMA table_info(fl_roster)")}:  # the round someone was drafted in last season
        c.execute("ALTER TABLE fl_roster ADD COLUMN rd INTEGER")
        c.commit()


def check(x):
    """Whether these rules hold together."""
    ok = lambda k, lo, hi: type(x[k]) is int and lo <= x[k] <= hi
    return x["type"] in TYPES and x["cost"] in COSTS and ok("keep", 1, 8) and ok("rookie", 1, 6)


# ---------- draft picks ----------
def is_pick(p):
    return bool(PICK.match(p))


def players(ps):
    return [p for p in ps if not is_pick(p)]


def rounds(G):
    """How many rounds of picks each draft has to trade."""
    return G.R["rookie"] if G.R["type"] == "dynasty" else G.L["rounds"]


def picks(G):
    """{pick id: the team that has it} for every pick that can be traded now."""
    n = AHEAD[G.R["type"]]
    if not n:
        return {}
    moved = {(yr, rd, org): own for yr, rd, org, own in G.c.execute("SELECT yr, rd, org, own FROM fl_picks WHERE league_id=?", (G.lid,))}
    return {f"pick-{yr}-{rd}-{t['id']}": moved.get((yr, rd, t["id"]), t["id"])
            for yr in (range(n) if G.off else range(1, n + 1)) for rd in range(1, rounds(G) + 1) for t in G.T}


def pick_name(G, p):
    """A pick in words, with the team it first belonged to if someone else has it."""
    yr, rd, org = map(int, PICK.match(p).groups())
    when = f"{G.L['season'] + yr}" if not G.L["practice"] else ("This draft's", "Next season's")[yr] if yr < 2 else f"In {yr} seasons,"  # practice repeats one season
    r = G.c.execute("SELECT own FROM fl_picks WHERE league_id=? AND yr=? AND rd=? AND org=?", (G.lid, yr, rd, org)).fetchone()
    return f"{when} round {rd} pick" + (f" (from {G.T[G.ix[org]]['name']})" if r and r[0] != org and org in G.ix else "")


def phrase(G, p):
    """pick_name() for the middle of a sentence."""
    s = re.sub(r"^In (\d+) seasons, (round \d+ pick)", r"the \2 in \1 seasons", pick_name(G, p))
    return f"the {s}" if s[0].isdigit() else s[0].lower() + s[1:]


def move_pick(G, p, to):
    yr, rd, org = map(int, PICK.match(p).groups())
    G.c.execute("INSERT INTO fl_picks (league_id, yr, rd, org, own, was) VALUES (?,?,?,?,?,?) ON CONFLICT(league_id, yr, rd, org) DO UPDATE SET own=excluded.own",
                (G.lid, yr, rd, org, to, org))


# ---------- what players and picks are worth ----------
def value(pid, pos, slots):
    """Dynasty Dealer's dynasty value, 0 to 10,000. Their list is for superflex leagues, so a quarterback counts for less where only one starts."""
    v = A.bb_pool()["dyn"].get(pid, 0)
    return v if pos != "QB" or slots["SFLEX"] or slots["QB"] > 1 else v * 0.6


def worth(G, ps):
    """What one side of a trade adds up to, for a practice bot. Stars count for more than their value alone, as in the site's trade calculator."""
    size, rank = G.L["size"], G.rank()
    if G.R["type"] != "dynasty":
        def one(p):
            if not is_pick(p):
                return 100 / (rank.get(p, 900) + 12)
            yr, rd, _ = map(int, PICK.match(p).groups())
            return 0.8 ** yr * 100 / ((rd - 0.5) * size + 12)
        return sum(map(one, ps))
    V = {(int(m[1]), int(m[2])): v for k, _, v in (A.data("values.json") or {}).get("picks", []) for m in [re.match(r"pick_(\d+)_(\d)_mid$", k)] if m}
    years = sorted({y for y, _ in V}) or [0]

    def one(p):
        if not is_pick(p):
            return value(p, G.info(p)[1], G.cfg["slots"])
        yr, rd, _ = map(int, PICK.match(p).groups())
        at = min(yr - (not G.off), len(years) - 1)
        return V.get((years[at], rd), 900 / rd)
    return sum((one(p) / 100) ** 1.5 for p in ps)


# ---------- on to the next season ----------
def finish(G):
    """The teams from the worst finish to the champion: the ones that missed the playoffs by record, then the rest by how far they got."""
    rank = {G.T[r["i"]]["id"]: k for k, r in enumerate(G.table())}
    seed, place, out = dict(G.c.execute("SELECT team_id, seed FROM fl_teams WHERE league_id=?", (G.lid,))), G.places(), {}
    for g in G.games():
        if g["kind"] == "po" and g["done"]:
            out[g["b"] if G.winner(g, seed) == g["a"] else g["a"]] = g["wk"]
    if G.S["champ"]:
        out[G.S["champ"]] = 99
    return sorted(G.T, key=lambda t: (out.get(t["id"], 0), place.get(t["id"]) == 3, -rank[t["id"]]))


def drafted_rounds(c, L):
    """{player id: the round they cost} in a league's own draft, keepers included."""
    out = {pid: L["seq"][n][0] + 1 if L["seq"] else n // L["size"] + 1 for n, pid in c.execute("SELECT n, pid FROM bb_picks WHERE league_id=?", (L["id"],))}
    out.update(c.execute("SELECT pid, rd FROM fl_base WHERE league_id=? AND rd IS NOT NULL", (L["id"],)))
    return out


def carry(c, G, u):
    """The next season of a keeper or dynasty league, with every team and its players in it. Returns the new league's id."""
    L, R, new = G.L, G.R, {}
    lid, _ = A.bb_new(c, u, A.bb_pool()["season"], L["practice"], L["name"], L["size"], L["rounds"], L["scoring"], L["clock"], L["cfg"], "full", L["rules"], 1)
    c.execute("INSERT INTO fl_state (league_id, wk, start, run) VALUES (?,0,1,?)", (lid, G.t))
    for slot, t in enumerate(finish(G)):
        new[t["id"]] = c.execute("INSERT INTO bb_teams (league_id, user_id, name, slot, auto) VALUES (?,?,?,?,?)", (lid, t["uid"], t["name"], slot, int(not t["uid"]))).lastrowid
        c.execute("INSERT INTO fl_teams (team_id, league_id, budget, prio) VALUES (?,?,?,?)", (new[t["id"]], lid, R["budget"], slot))
    F.league_plan.carry(c, G.lid, lid, new)
    rds = drafted_rounds(c, L)
    for pid, tid, name, pos, at in c.execute("SELECT pid, team_id, name, pos, at FROM fl_roster WHERE league_id=? ORDER BY at, rowid", (G.lid,)).fetchall():
        c.execute("INSERT INTO fl_roster (league_id, pid, team_id, name, pos, how, at, rd) VALUES (?,?,?,?,?,'kept',?,?)", (lid, pid, new[tid], name, pos, at, rds.get(pid)))
    for yr, rd, org, own in c.execute("SELECT yr, rd, org, own FROM fl_picks WHERE league_id=? AND yr>0 AND own<>org", (G.lid,)).fetchall():
        c.execute("INSERT INTO fl_picks (league_id, yr, rd, org, own, was) VALUES (?,?,?,?,?,?)", (lid, yr - 1, rd, new[org], new[own], new[own]))
    return lid


# ---------- keepers ----------
def cost(G, rd):
    """The round a keeper costs this year. Someone who wasn't drafted costs the last round, and so does everyone when keepers are free."""
    last = G.L["rounds"]
    return last if rd is None or G.R["cost"] == "none" else max(1, min(last, rd - (G.R["cost"] == "up")))


def squad(G, tid):
    """{player id: the round they'd cost to keep}, for one team."""
    return {p: cost(G, rd) for p, rd in G.c.execute("SELECT pid, rd FROM fl_roster WHERE league_id=? AND team_id=? ORDER BY at, rowid", (G.lid, tid))}


def chosen(G):
    """{team id: the keepers its manager picked}, for the teams that have."""
    own = G.owners()
    return {t: [p for p in json.loads(ps) if own.get(p) == t][:G.R["keep"]] for t, ps in G.c.execute("SELECT team_id, pids FROM fl_keep WHERE league_id=?", (G.lid,))}


def best_keepers(G, tid):
    """For a team that didn't pick any: whoever is ranked furthest ahead of the pick they cost."""
    rank, size, free = G.rank(), G.L["size"], G.R["cost"] == "none"
    gain = {p: (0 if free else (rd - 0.5) * size) - rank.get(p, 999) for p, rd in squad(G, tid).items()}
    return sorted((p for p in gain if free or gain[p] > 0), key=lambda p: -gain[p])[:G.R["keep"]]


def spend(want, have):
    """{player id: the pick (round, first owner) they use up}. want: {player id: round}, have: the team's picks. With no pick left in that
    round, it's the next one before it, then the next one after. Nothing at all if the team traded every pick away."""
    left, out = sorted(have), {}
    for p, rd in sorted(want.items(), key=lambda x: x[1]):
        x = next((x for x in reversed(left) if x[0] <= rd), left[0] if left else None)
        out[p] = x
        if x:
            left.remove(x)
    return out


def line_up(c, L):
    """The commissioner is starting a carried-over league's draft: settle every team's players, and write out the picks."""
    G = F.Season(c, L)
    if not G.S or not G.off:
        raise A.Bad(409, "The draft has moved on. Look again and try once more.")
    G.run_trades(everyone=True)
    dynasty, size = G.R["type"] == "dynasty", L["size"]
    have = {(rd, org): own for p, own in picks(G).items() for yr, rd, org in [map(int, PICK.match(p).groups())] if not yr}
    used, picked = {}, chosen(G)
    c.execute("DELETE FROM fl_base WHERE league_id=?", (L["id"],))
    for t in G.T:
        cost_of, mine = squad(G, t["id"]), [x for x, own in have.items() if own == t["id"]]
        kept = list(cost_of) if dynasty else picked.get(t["id"], best_keepers(G, t["id"]))
        spent = {} if dynasty else spend({p: cost_of[p] for p in kept}, mine)
        for p in kept:
            x = spent.get(p)
            used.update({x: p} if x else {})
            c.execute("""INSERT INTO fl_base (league_id, pid, team_id, name, pos, at, rd, prd, pcol) SELECT league_id, pid, team_id, name, pos, at, ?, ?, ?
                         FROM fl_roster WHERE league_id=? AND pid=?""", (None if dynasty else cost_of[p], x and x[0] - 1, x and G.ix[x[1]], L["id"], p))
    seq = []
    for rd in range(1, rounds(G) + 1):
        for col in range(size) if dynasty or rd % 2 else reversed(range(size)):
            x = rd, G.T[col]["id"]
            if x not in used:
                seq.append([rd - 1, col, G.ix[have[x]]])
    if not seq:
        raise A.Bad(409, "Every pick went to a keeper, so there's nothing to draft. Lower the number of keepers.")
    c.execute("DELETE FROM fl_picks WHERE league_id=? AND yr=0", (L["id"],))
    c.execute("UPDATE fl_picks SET was=own WHERE league_id=?", (L["id"],))
    F.wipe(c, L["id"])
    c.execute("DELETE FROM fl_keep WHERE league_id=?", (L["id"],))
    c.execute("UPDATE bb_leagues SET seq=? WHERE id=?", (json.dumps(seq), L["id"]))


def base(c, L):
    """[(team id, player id, position)] for everyone on a team before the draft began."""
    return c.execute("SELECT team_id, pid, pos FROM fl_base WHERE league_id=?", (L["id"],)).fetchall() if L["carry"] else []


def draft_info(c, L, ix):
    """What the draft room needs on top of the usual: seq, and "kept", [[team, id, name, position, NFL team, round, column], ...]. The last two are
    the pick a keeper used up, from 0, or null."""
    if L["kind"] != "full":
        return {}
    by = A.bb_pool()["by"]
    kept = c.execute("SELECT team_id, pid, name, pos, prd, pcol FROM fl_base WHERE league_id=? ORDER BY at, rowid", (L["id"],)).fetchall() if L["carry"] else []
    return {"carry": bool(L["carry"]), "seq": L["seq"], "kept": [[ix[t], p, name, pos, by[p][2] if p in by else "", rd, col] for t, p, name, pos, rd, col in kept]}


# ---------- after the draft: down to size ----------
def extra(G, everyone):
    """[(team id, player id)] to cut so each team fits its roster: the lowest-ranked players it isn't starting."""
    out, rank = [], None
    for t in G.T if everyone else [t for t in G.T if not t["uid"]]:
        n = G.active(t["id"]) - G.L["rounds"]
        if n > 0:
            rank = rank or G.rank()
            best, spots = G.best(t["id"]), G.spots(t["id"])
            R = [p for p, _ in G.roster(t["id"]) if spots.get(p) != "IR" and p not in best and not G.locked(p)]
            out += [(t["id"], p) for p in sorted(R, key=lambda p: (p in spots, -rank.get(p, 9999)))[:n]]
    return out


def trim(G, everyone=False):
    for tid, p in extra(G, everyone):
        name = G.info(p)[0]
        G.take_out(tid, p)
        G.log("cut", tid, pid=p, name=name)
    G.tidy_trades()


def trim_due(G):
    """Whether a real season's first game has kicked off with a team still over its limit."""
    if not G.L["carry"] or not G.S["live"] or G.S["done"] or G.S["wk"] != G.S["start"]:
        return False
    first = min((g["ko"] for g in G.nfl(G.S["wk"]).values() if g["ko"]), default=0)
    return 0 < first <= G.t and bool(extra(G, True))


# ---------- requests ----------
def seen(G, me):
    """The parts of a league's page that are only for keeper and dynasty leagues."""
    if G.R["type"] == "redraft":
        return {}
    out = {"picks": [[p, *map(int, PICK.match(p).groups()[:2]), G.ix[int(p.rsplit("-", 1)[1])], G.ix[own], pick_name(G, p)] for p, own in picks(G).items()]}
    if G.off and G.R["type"] == "keeper":  # who someone keeps is only theirs to see until the draft
        done = chosen(G)
        out.update(kept=[len(done[t["id"]]) if t["id"] in done else None for t in G.T], keeps=done.get(me["id"]) if me else None,
                   cost={p: rd for t in G.T for p, rd in squad(G, t["id"]).items()})
    return out


def keep(h, c, q, b):
    """Pick your keepers: "pids", which can be none."""
    u, G, t, force = F.begin(h, c, b, off=True)
    ps = b.get("pids")
    if not G.off or G.R["type"] != "keeper":
        raise A.Bad(409, "Keepers are picked before the draft, in a keeper league.")
    if not isinstance(ps, list) or not all(isinstance(p, str) for p in ps) or len(set(ps)) != len(ps) or not set(ps) <= {p for p, _ in G.roster(t["id"])}:
        raise A.Bad(409, "Your roster just changed. Look again and try once more.")
    if len(ps) > G.R["keep"]:
        raise A.Bad(400, f"You can keep up to {G.R['keep']}.")
    c.execute("INSERT INTO fl_keep (team_id, league_id, pids) VALUES (?,?,?) ON CONFLICT(team_id) DO UPDATE SET pids=excluded.pids", (t["id"], G.lid, json.dumps(ps)))
    if force:
        G.log("keeps", t["id"], boss=True)
    return F.done(c, G, u)


def allow(c, L, R):
    """Whether a league's rules can become R. Traded picks have to still mean something afterward."""
    moved = c.execute("SELECT MAX(rd) FROM fl_picks WHERE league_id=? AND own<>org", (L["id"],)).fetchone()[0] or 0
    if R["type"] != F.rules(L)["type"] and (moved or L["carry"] and L["st"] == "open"):
        raise A.Bad(409, "The kind of league can't change in the offseason, or once draft picks have been traded.")
    if R["type"] == "dynasty" and moved > R["rookie"]:
        raise A.Bad(409, f"A round {moved} pick has been traded, so the yearly draft needs at least {moved} rounds.")


def change(c, G, new):
    """The commissioner changes what carries over."""
    R = json.loads(F.check_rules({"rules": {**G.R, **{k: new[k] for k in ("type", "keep", "cost", "rookie") if k in new}}}, G.L["size"]))
    if F.after(c, G.L, None):
        raise A.Bad(409, "The next season has already started, so change it there.")
    allow(c, G.L, R)
    if R != G.R:
        c.execute("UPDATE bb_leagues SET rules=? WHERE id=?", (json.dumps(R), G.lid))
        G.R = R
        G.tidy_trades()
        G.log("kind", None, **{k: R[k] for k in ("type", "keep", "cost", "rookie")}, boss=True)
