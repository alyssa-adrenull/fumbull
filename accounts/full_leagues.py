"""Full fantasy leagues: weekly lineups, matchups, waivers, trades, playoffs, and commissioner tools.

Loaded by fumbull_accounts.py, which has the accounts, the draft room, and the scoring these leagues share with best ball
(a full league is a bb_leagues row with kind='full'; web/leagues.js draws it). A is that module.

In testing: only accounts on the testers list can start one (fumbull_accounts.py tester NAME), and anyone with a league's link can join it.

How a season runs
  When the draft ends, Season.begin() copies the picks to fl_roster, draws the schedule, and opens the first week. fl_state.wk is
  the week lineups are being set for. Each week is one of two kinds, fixed when it opens:
  - live: the NFL week hasn't finished. Players lock at their own kickoff. fl_clock closes the week at 5 AM Eastern on
    Wednesday once every official stat is in (a day later at most), runs waivers, and opens the next one. Waivers also run at 5 AM every day.
  - replay: the NFL week is already over. Only practice leagues have these: they play the season before theirs, and the
    commissioner moves them along with "play" (score this week) and "waivers" (run the claims). Nothing locks. A practice league
    that catches up with the NFL carries on live.
  Closing a week stores every lineup and score, so later stat corrections don't change a result, a seed, or a waiver order.
  The commissioner can still correct a score by hand (fl_adj).
Roster moves: a free player joins right away. A player who was just dropped, or whose game has kicked off, is on waivers, and
teams put in claims: the team first in line gets them (order), or the highest bid if the league turned bidding on (faab). With waivers off, it's first come, first served.
Trades: offered, accepted, then held for the league's review time, when the commissioner can block them. They go through once nobody in them is locked.
Playoffs end in week 17. Seeds go by record, then points, and are paired again each round, best against worst. A tied playoff game goes to the better seed.
Awards: every closed week has a best and worst starting lineup, a few more like them, and a rating for each team (Season.week_awards).
They're worked out from the stored lineups, never saved. In leagues that count, fl_cups keeps each manager's finish and week wins for
the trophy case, and stays if the league is deleted later.
Loser's bracket (the "losers" rule): the worst teams that missed the playoffs play on, as fl_games of kind 'low'. Whoever wins is done and safe, whoever
loses plays again, and the loser of week 17's game finishes last (last()). It changes nothing else: not seeds, trophies, or the next draft order.
Co-managers and the draft day planner are in league_plan.py.
Team looks, rivalry week, and the season wrap-up are in league_fun.py. Rivalry week changes who plays whom in one regular season week.
History: a league is one season. "renew" starts the next one with the same settings, and fl_family ties them together, so the history
page can show every season's champion, the records, and how managers have done against each other. It's read from the leagues
themselves, so a deleted season leaves the history, and so does the name of someone who left. Practice and real seasons never mix.
Keeper and dynasty leagues: players, teams, and traded draft picks carry over to the next season. All of that is in league_keep.py.
Everything the commissioner does for another team is in the league's activity list (fl_log). The log of only that, and fixes to weeks
that are over, are in league_boss.py.
League chat is in league_chat.py (the Bull posts a recap each time a week closes), and alerts are in league_alerts.py.
Draft grades and the team strengths behind the playoff odds are in league_rank.py.
Cheat sheets for the draft and player watchlists are in league_lists.py.
"""
import datetime as dt
import hashlib
import json
import secrets
import sys
import time
from zoneinfo import ZoneInfo

import league_alerts
import league_boss
import league_chat
import league_fun
import league_keep as keep
import league_lists
import league_rank
import league_plan

A = None  # fumbull_accounts, set by use()
ET = ZoneInfo("America/New_York")
LAST = 17
SLOTS = {"QB": 1, "RB": 2, "WR": 2, "TE": 1, "FLEX": 1, "SFLEX": 0, "K": 1, "DEF": 1}
RULES = {"waivers": "order", "budget": 100, "review": 24, "deadline": 11, "po": 6, "ir": 1, "type": "redraft", "keep": 3, "cost": "same", "rookie": 4, "rivalry": 12, "losers": 1}
WAIVERS, REVIEW, PO, ROUNDS = ("faab", "order", "none"), (0, 24, 48), (2, 4, 6, 8), {2: 1, 4: 2, 6: 3, 8: 3}
HURT = ("IR", "Out")  # who can go on injured reserve
SIDES = ("give", "get", "adrop", "bdrop")  # the lists in a trade: what each team sends, and who each drops to make room
CLAIMS, OFFERS, SIDE = 20, 15, 8  # open claims and trade offers per team, and players and picks on each side of a trade
FITS = {"FLEX": ("RB", "WR", "TE"), "SFLEX": ("QB", "RB", "WR", "TE")}
SETTLE, FORCE = 28 * 3600, 30 * 3600  # from the last kickoff to the close (then the next 5 AM), and how long it waits for official stats
_books = {}  # everyone's points by season and scoring, kept until the stats change


def tables(c):
    c.executescript("""
      CREATE TABLE IF NOT EXISTS fl_testers (user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE);
      CREATE TABLE IF NOT EXISTS fl_state (league_id INTEGER PRIMARY KEY REFERENCES bb_leagues(id) ON DELETE CASCADE, wk INTEGER NOT NULL,
                                           start INTEGER NOT NULL, live INTEGER NOT NULL DEFAULT 0, hold INTEGER NOT NULL DEFAULT 0,
                                           done INTEGER NOT NULL DEFAULT 0, champ INTEGER, run INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS fl_teams (team_id INTEGER PRIMARY KEY REFERENCES bb_teams(id) ON DELETE CASCADE,
                                           league_id INTEGER NOT NULL REFERENCES bb_leagues(id) ON DELETE CASCADE, budget INTEGER NOT NULL,
                                           prio INTEGER NOT NULL, seed INTEGER);
      CREATE INDEX IF NOT EXISTS fl_teams_league ON fl_teams (league_id);
      CREATE TABLE IF NOT EXISTS fl_roster (league_id INTEGER NOT NULL REFERENCES bb_leagues(id) ON DELETE CASCADE, pid TEXT NOT NULL,
                                            team_id INTEGER NOT NULL REFERENCES bb_teams(id) ON DELETE CASCADE, name TEXT NOT NULL,
                                            pos TEXT NOT NULL, how TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (league_id, pid));
      CREATE TABLE IF NOT EXISTS fl_lineups (league_id INTEGER NOT NULL REFERENCES bb_leagues(id) ON DELETE CASCADE, wk INTEGER NOT NULL,
                                             team_id INTEGER NOT NULL REFERENCES bb_teams(id) ON DELETE CASCADE, spots TEXT NOT NULL,
                                             final TEXT, pts REAL, PRIMARY KEY (league_id, wk, team_id));
      CREATE TABLE IF NOT EXISTS fl_games (league_id INTEGER NOT NULL REFERENCES bb_leagues(id) ON DELETE CASCADE, wk INTEGER NOT NULL,
                                           n INTEGER NOT NULL, a INTEGER NOT NULL, b INTEGER, kind TEXT NOT NULL, ap REAL, bp REAL,
                                           done INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (league_id, wk, n));
      CREATE TABLE IF NOT EXISTS fl_adj (league_id INTEGER NOT NULL REFERENCES bb_leagues(id) ON DELETE CASCADE, wk INTEGER NOT NULL,
                                         team_id INTEGER NOT NULL, pts REAL NOT NULL, PRIMARY KEY (league_id, wk, team_id));
      CREATE TABLE IF NOT EXISTS fl_wire (league_id INTEGER NOT NULL REFERENCES bb_leagues(id) ON DELETE CASCADE, pid TEXT NOT NULL,
                                          until INTEGER NOT NULL, PRIMARY KEY (league_id, pid));
      CREATE TABLE IF NOT EXISTS fl_claims (id INTEGER PRIMARY KEY, league_id INTEGER NOT NULL REFERENCES bb_leagues(id) ON DELETE CASCADE,
                                            team_id INTEGER NOT NULL REFERENCES bb_teams(id) ON DELETE CASCADE, pid TEXT NOT NULL, dropped TEXT,
                                            bid INTEGER NOT NULL DEFAULT 0, ord INTEGER NOT NULL, at INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS fl_claims_league ON fl_claims (league_id);
      CREATE TABLE IF NOT EXISTS fl_trades (id INTEGER PRIMARY KEY, league_id INTEGER NOT NULL REFERENCES bb_leagues(id) ON DELETE CASCADE,
                                            a INTEGER NOT NULL REFERENCES bb_teams(id) ON DELETE CASCADE, b INTEGER NOT NULL REFERENCES bb_teams(id) ON DELETE CASCADE,
                                            give TEXT NOT NULL, get TEXT NOT NULL, adrop TEXT NOT NULL DEFAULT '[]', bdrop TEXT NOT NULL DEFAULT '[]',
                                            st TEXT NOT NULL DEFAULT 'offered', at INTEGER NOT NULL, due INTEGER);
      CREATE INDEX IF NOT EXISTS fl_trades_league ON fl_trades (league_id, st);
      CREATE TABLE IF NOT EXISTS fl_log (id INTEGER PRIMARY KEY, league_id INTEGER NOT NULL REFERENCES bb_leagues(id) ON DELETE CASCADE,
                                         wk INTEGER NOT NULL, at INTEGER NOT NULL, kind TEXT NOT NULL, team_id INTEGER, own INTEGER NOT NULL DEFAULT 0, d TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS fl_cups (league_id INTEGER NOT NULL, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, code TEXT NOT NULL,
                                          season INTEGER NOT NULL, place INTEGER, weeks INTEGER NOT NULL, done INTEGER NOT NULL, PRIMARY KEY (code, user_id));
      CREATE TABLE IF NOT EXISTS fl_family (league_id INTEGER PRIMARY KEY REFERENCES bb_leagues(id) ON DELETE CASCADE, family TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS fl_family_name ON fl_family (family);
      CREATE INDEX IF NOT EXISTS fl_cups_user ON fl_cups (user_id);
      CREATE INDEX IF NOT EXISTS fl_log_league ON fl_log (league_id, id);
    """)
    keep.tables(c)
    league_chat.tables(c)
    league_alerts.tables(c)
    league_fun.tables(c)
    league_rank.tables(c)
    league_plan.tables(c)
    league_lists.tables(c)


# ---------- settings ----------
def usual(size):
    """The playoff field for a league this big, unless the commissioner picks another."""
    return 2 if size < 6 else 4 if size < 10 else 6


def rules(L):
    x = json.loads(L["rules"]) if L["rules"] else {}
    return {**RULES, "po": usual(L["size"]), **x}


def check_rules(b, size, was=None):
    """A full league's own settings from a form, as JSON. Anything left out keeps the league's own (was) or the usual."""
    r = b.get("rules") or {}
    if not isinstance(r, dict) or not set(r) <= set(RULES):
        raise A.Bad(400, "Those league settings don't work. Reload the page and try again.")
    r = {**(json.loads(was["rules"]) if was and was["rules"] else {}), **r}
    if type(r.get("po")) is int and r["po"] > size:
        r["po"] = usual(size)
    x = {**RULES, "po": usual(size), **r}
    ok = lambda k, lo, hi: type(x[k]) is int and lo <= x[k] <= hi
    if x["waivers"] not in WAIVERS or x["review"] not in REVIEW or x["po"] not in PO or not (ok("budget", 1, 1000) and ok("deadline", 0, 16) and ok("ir", 0, 3) and (x["rivalry"] == 0 or ok("rivalry", 2, 14))) or not ok("losers", 0, 1) or not keep.check(x):
        raise A.Bad(400, "Those league settings don't work. Reload the page and try again.")
    return json.dumps(x)


# ---------- time ----------
def five(t):
    """The latest 5 AM Eastern at or before t. Waivers run then, and weeks close then."""
    d = dt.datetime.fromtimestamp(t, ET)
    x = d.replace(hour=5, minute=0, second=0, microsecond=0)
    return int((x if x.timestamp() <= t else (d - dt.timedelta(days=1)).replace(hour=5, minute=0, second=0, microsecond=0)).timestamp())


def next_five(t):
    """The first 5 AM Eastern at or after t."""
    x = five(t)
    return x if x == t else five(x + 26 * 3600)


# ---------- one league's season ----------
class Season:
    """A drafted full league. Every method that changes something expects the database to be locked (bb_begin does that)."""

    def __init__(self, c, L):
        self.c, self.L, self.lid, self.t = c, L, L["id"], A.now()
        self.T, self.R, self.cfg = A.bb_teams(c, self.lid), rules(L), A.bb_cfg(L)
        self.ix = {t["id"]: i for i, t in enumerate(self.T)}
        self.season = L["season"] - L["practice"]
        self.D = A.bb_points(self.season)
        self.pstart = LAST + 1 - ROUNDS[self.R["po"]]
        self.by = None  # the user id behind a change, or None when it's the clock
        self.load()

    def load(self):
        keys = ("wk", "start", "live", "hold", "done", "champ", "run")
        r = self.c.execute(f"SELECT {', '.join(keys)} FROM fl_state WHERE league_id=?", (self.lid,)).fetchone()
        self.S = dict(zip(keys, r)) if r else None

    @property
    def off(self):
        """The offseason of a keeper or dynasty league: last season's teams, waiting for this season's draft."""
        return self.S["wk"] == 0

    def put(self, **kw):
        self.c.execute(f"UPDATE fl_state SET {', '.join(k + '=?' for k in kw)} WHERE league_id=?", (*kw.values(), self.lid))
        self.S.update(kw)

    def log(self, kind, team=None, own=False, **d):
        """own: only the team it's about sees it."""
        self.c.execute("INSERT INTO fl_log (league_id, wk, at, kind, team_id, own, d) VALUES (?,?,?,?,?,?,?)",
                       (self.lid, self.S["wk"], self.t, kind, team, int(own), json.dumps(d, ensure_ascii=False)))

    # --- NFL games and players ---
    def nfl(self, wk):
        return {gid: g for gid, g in self.D["games"].items() if g["wk"] == wk}

    def last_ko(self, wk):
        return max((g["ko"] for g in self.nfl(wk).values() if g["ko"]), default=0)

    def ended(self, g):
        """Final, or called off: no result days after its kickoff (or after the week's last one, if it never got a time)."""
        return A.bb_ended(g, self.t) if g["ko"] else g["st"] == "final" or self.t > self.last_ko(g["wk"]) + A.BB_OFF

    def over(self, wk):
        G = self.nfl(wk)
        return bool(G) and all(self.ended(g) for g in G.values())

    def can_close(self, wk):
        """Whether a live week is ready: the 5 AM after its last game has passed, with every official stat in. After FORCE
        the live stats will do, but never with a game that has none, so an outage can't score a week as zeros."""
        due = next_five(self.last_ko(wk) + SETTLE)
        if self.t < due or not self.over(wk):
            return False
        played = {gid for gid, g in self.nfl(wk).items() if g["st"] == "final"}
        if all(self.D["games"][gid]["sure"] for gid in played):
            return True
        return self.t >= due + FORCE and played <= {v[2] for v in self.D["p"].get(wk, {}).values()}

    def game_of(self, pid, wk):
        """(game, NFL team) this week for a player, by the team they're on now."""
        nfl = self.info(pid)[2]
        if (self.season, wk) != getattr(self, "_gw", None):
            self._gw, self._gm = (self.season, wk), {t: g for g in self.nfl(wk).values() for t in (g["a"], g["h"])}
        return self._gm.get(nfl), nfl

    def info(self, pid):
        """(name, position, NFL team), from the player list, or from a roster once they've left it. A draft pick has a name too."""
        if keep.is_pick(pid):
            return keep.pick_name(self, pid), "PICK", ""
        hit = A.bb_pool()["by"].get(pid)
        if not hit:
            r = self.c.execute("SELECT name, pos FROM fl_roster WHERE league_id=? AND pid=?", (self.lid, pid)).fetchone()
            hit = (*r, "") if r else (pid, "", "")
        return hit

    def locked(self, pid):
        """Whether a player's game has kicked off in the week lineups are being set for."""
        if not self.S["live"] or self.S["done"]:
            return False
        if pid in self.D["p"].get(self.S["wk"], {}):
            return True
        g, _ = self.game_of(pid, self.S["wk"])
        return bool(g) and (g["st"] != "scheduled" or bool(g["ko"]) and g["ko"] <= self.t)

    def book(self):
        """{week: {player id: points}} for everyone, by this league's scoring."""
        key = (self.D["id"], json.dumps(self.cfg["pts"], sort_keys=True))
        if key not in _books:
            if len(_books) > 40:
                _books.clear()
            by = A.bb_pool()["by"]
            _books[key] = {w: A.bb_worth([(pid, by[pid][1] if pid in by else "") for pid in p], p, self.cfg["pts"]) for w, p in self.D["p"].items()}
        return _books[key]

    def worth(self, roster, wk):
        return A.bb_worth(roster, self.D["p"].get(wk, {}), self.cfg["pts"])

    def so_far(self, pid):
        """This player's points in each week before the one being set."""
        return [w[pid] for k, w in self.book().items() if k < self.S["wk"] and pid in w]

    def proj(self, pid, wk):
        """Projected points for a week: Fumbull's projection per game, moved toward what they've averaged. 0 with no game, or if they're out."""
        g, _ = self.game_of(pid, wk)
        if wk and self.D["games"] and not g or self.S["live"] and hurt(pid) in HURT:
            return 0
        return self.level(pid)

    def level(self, pid):
        """The same projection for a normal week, whoever they play and whether or not they're hurt."""
        if not hasattr(self, "_base"):
            self._base = {p: x / 17 for p, _, x in A.bb_ranks(self.L)}
        base, pts = self._base.get(pid, 0), self.so_far(pid)
        n = 4 if base > 0 else 0
        return round((base * n + sum(pts)) / (n + len(pts)), 1) if n + len(pts) else 0

    # --- rosters and lineups ---
    def roster(self, tid):
        return self.c.execute("SELECT pid, pos FROM fl_roster WHERE league_id=? AND team_id=? ORDER BY at, rowid", (self.lid, tid)).fetchall()

    def owners(self):
        """{player or pick id: the team that has it}"""
        return {**dict(self.c.execute("SELECT pid, team_id FROM fl_roster WHERE league_id=?", (self.lid,))), **keep.picks(self)}

    def rank(self):
        """{player id: place in the league's rankings, from 0}"""
        return {p: n for n, (p, *_) in enumerate(A.bb_ranks(self.L))}

    def active(self, tid):
        """How many players count against a team's roster size: everyone who isn't on injured reserve."""
        spots = self.spots(tid)
        return sum(spots.get(p) != "IR" for p, _ in self.roster(tid))

    def excess(self, tid, add, drop):
        """How many more players a team would have to drop to make a move. A dynasty team that's too big after its draft can't get any bigger."""
        if self.off:
            return 0
        spots, now = self.spots(tid), self.active(tid)
        return max(0, now + len(keep.players(add)) - sum(spots.get(p) != "IR" for p in keep.players(drop)) - max(now, self.L["rounds"]))

    def spots(self, tid, wk=None):
        r = self.c.execute("SELECT spots FROM fl_lineups WHERE league_id=? AND wk=? AND team_id=?", (self.lid, wk or self.S["wk"], tid)).fetchone()
        return json.loads(r[0]) if r else {}

    def set_spots(self, tid, spots):
        self.c.execute("INSERT INTO fl_lineups (league_id, wk, team_id, spots) VALUES (?,?,?,?) ON CONFLICT(league_id, wk, team_id) DO UPDATE SET spots=excluded.spots",
                       (self.lid, self.S["wk"], tid, json.dumps(spots)))

    def best(self, tid):
        """The best lineup by projection, around the players who are locked or on injured reserve."""
        R, was, room = self.roster(tid), self.spots(tid), dict(self.cfg["slots"])
        keep = {p: s for p, s in was.items() if s == "IR" or self.locked(p)}
        for s in keep.values():
            if s != "IR":
                room[s] -= 1
        free = [(p, pos) for p, pos in R if p not in keep and not self.locked(p)]
        return {**keep, **A.bb_lineup(free, {p: self.proj(p, self.S["wk"]) for p, _ in free}, room)[1]}

    def autos(self):
        """Lineups for bots, for teams without a manager, and for anyone who asked for it."""
        if not self.S["done"] and not self.off:
            for t in self.T:
                if t["auto"] or not t["uid"]:
                    self.set_spots(t["id"], self.best(t["id"]))

    def check_spots(self, tid, new, force=False):
        """A lineup sent by the page, or Bad. Locked players stay where they are unless the commissioner is fixing it."""
        R, was = dict(self.roster(tid)), self.spots(tid)
        if not isinstance(new, dict) or len(new) > 40 or not all(p in R and isinstance(s, str) for p, s in new.items()):
            raise A.Bad(409, "That roster just changed. Look again and try once more.")
        room = {**self.cfg["slots"], "IR": self.R["ir"]}
        for p, s in new.items():
            if s not in room or s != "IR" and R[p] not in FITS.get(s, (s,)):
                raise A.Bad(400, f"{self.info(p)[0]} can't play there.")
            room[s] -= 1
            if room[s] < 0:
                raise A.Bad(400, "That's more players than the lineup has spots for.")
            if s == "IR" and was.get(p) != "IR" and hurt(p) not in HURT:
                raise A.Bad(400, f"{self.info(p)[0]} isn't listed as out, so they can't go on injured reserve.")
        if not force:
            for p in R:
                if new.get(p) != was.get(p) and self.locked(p):
                    raise A.Bad(409, f"{self.info(p)[0]}'s game has started, so they can't move this week.")
        if len(R) - sum(s == "IR" for s in new.values()) > max(self.L["rounds"], self.active(tid)):
            raise A.Bad(400, "Your roster is full. Drop someone before you take a player off injured reserve.")
        return new

    def fit(self, tid, add, drop, force=False):
        """Checks that a team can add and drop these players, or raises Bad."""
        R, spots, add, drop = dict(self.roster(tid)), self.spots(tid), keep.players(add), keep.players(drop)
        for p in drop:
            if p not in R:
                raise A.Bad(409, f"{self.info(p)[0]} isn't on that team any more.")
            if self.locked(p) and not force:
                raise A.Bad(409, f"{self.info(p)[0]}'s game has started, so they can't be dropped until the week is over.")
        well = [p for p, s in spots.items() if s == "IR" and p not in drop and hurt(p) not in HURT]
        if well and add and not force:
            raise A.Bad(409, f"{self.info(well[0])[0]} is healthy again. Take them off injured reserve or drop them first.")
        if self.excess(tid, add, drop):
            raise A.Bad(409, "That roster would be too big. Pick someone to drop.")

    def take_out(self, tid, pid, wire=True):
        self.c.execute("DELETE FROM fl_roster WHERE league_id=? AND pid=?", (self.lid, pid))
        spots = self.spots(tid)
        if spots.pop(pid, None):
            self.set_spots(tid, spots)
        if wire and self.R["waivers"] != "none" and not self.off:  # a replay has no clock, so there they wait for the next waiver run
            self.c.execute("INSERT INTO fl_wire (league_id, pid, until) VALUES (?,?,?) ON CONFLICT(league_id, pid) DO UPDATE SET until=excluded.until",
                           (self.lid, pid, next_five(self.t + 86400) if self.S["live"] else 1 << 40))
        if wire:
            league_lists.dropped(self, tid, pid)

    def put_in(self, tid, pid, how, who=None, rd=None):
        name, pos, _ = who or self.info(pid)
        self.c.execute("INSERT INTO fl_roster (league_id, pid, team_id, name, pos, how, at, rd) VALUES (?,?,?,?,?,?,?,?)", (self.lid, pid, tid, name, pos, how, self.t, rd))
        self.c.execute("DELETE FROM fl_wire WHERE league_id=? AND pid=?", (self.lid, pid))

    def tidy_trades(self, but=0):
        """Offers and accepted trades with someone who has since moved are off."""
        own = self.owners()
        for x in self.trades("offered", "accepted"):
            if x["id"] != but and any(own.get(p) != tid for tid, ps in ((x["a"], x["give"] + x["adrop"]), (x["b"], x["get"] + x["bdrop"])) for p in ps):
                self.c.execute("UPDATE fl_trades SET st='failed' WHERE id=?", (x["id"],))

    def can_add(self, pid):
        by = A.bb_pool()["by"]
        if pid not in by or not A.bb_can(self.cfg["slots"], by[pid][1]):
            raise A.Bad(400, "That player can't be added in this league.")

    def add(self, tid, pid, drop, how, force=False):
        self.can_add(pid)
        if pid in self.owners():
            raise A.Bad(409, f"{self.info(pid)[0]} is already on a team.")
        self.fit(tid, [pid], [drop] if drop else [], force)
        if drop:
            self.take_out(tid, drop)
        self.put_in(tid, pid, how)
        self.tidy_trades()

    def wire(self):
        return dict(self.c.execute("SELECT pid, until FROM fl_wire WHERE league_id=?", (self.lid,)))

    def standing(self, pid, wire):
        """How an unowned player can be added: free (now), wire (by a claim), or locked (not until the week is over)."""
        if self.S["hold"] or wire.get(pid, 0) > self.t:
            return "wire"
        if self.locked(pid):
            return "locked" if self.R["waivers"] == "none" else "wire"
        return "free"

    # --- waivers ---
    def claims(self, tid=None):
        keys = ("id", "team", "pid", "drop", "bid", "ord", "at")
        return [dict(zip(keys, r)) for r in self.c.execute(f"SELECT id, team_id, pid, dropped, bid, ord, at FROM fl_claims WHERE league_id=? {'AND team_id=?' if tid else ''} ORDER BY ord, id",
                                                           (self.lid, tid) if tid else (self.lid,))]

    def run_waivers(self):
        """Hand out every player whose claims are due. A claim waits while either of its players is locked."""
        everyone, wire = bool(self.S["hold"]) or not self.S["live"], self.wire()
        left = [x for x in self.claims() if (everyone or wire.get(x["pid"], 0) <= self.t) and not self.locked(x["pid"]) and not (x["drop"] and self.locked(x["drop"]))]
        faab = self.R["waivers"] == "faab"
        gone = lambda x: self.c.execute("DELETE FROM fl_claims WHERE id=?", (x["id"],))
        res = {x["team"]: ([], []) for x in self.claims()}  # who each team got and missed, for its alert
        while left:
            purse = {t: (b, p) for t, b, p in self.c.execute("SELECT team_id, budget, prio FROM fl_teams WHERE league_id=?", (self.lid,))}
            x = min(left, key=lambda x: (-x["bid"] if faab else 0, purse[x["team"]][1], x["ord"], x["id"]))
            left.remove(x)
            gone(x)
            name, out = self.info(x["pid"])[0], x["drop"] and self.info(x["drop"])[0]
            try:
                if faab and x["bid"] > purse[x["team"]][0]:
                    raise A.Bad(409, f"The bid was ${x['bid']}, and only ${purse[x['team']][0]} was left.")
                self.add(x["team"], x["pid"], x["drop"], "waivers")
            except A.Bad as e:
                self.log("miss", x["team"], own=True, pid=x["pid"], name=name, why=e.msg)
                res[x["team"]][1].append(name)
                continue
            self.c.execute("UPDATE fl_teams SET prio = prio - 1 WHERE league_id=? AND prio > ?", (self.lid, purse[x["team"]][1]))
            self.c.execute("UPDATE fl_teams SET prio=?, budget = budget - ? WHERE team_id=?", (len(self.T) - 1, x["bid"] if faab else 0, x["team"]))
            lost = {}  # {team: its best bid} for everyone else who wanted them. A team can have two claims for one player, dropping someone different in each
            for y in [y for y in left if y["pid"] == x["pid"]]:
                left.remove(y)
                gone(y)
                if y["team"] != x["team"]:
                    lost[y["team"]] = max(y["bid"], lost.get(y["team"], 0))
            for tid in lost:
                self.log("miss", tid, own=True, pid=x["pid"], name=name, why=f"They went to {self.T[self.ix[x['team']]]['name']}.")
                res[tid][1].append(name)
            res[x["team"]][0].append(name)
            self.log("claim", x["team"], pid=x["pid"], name=name, out=out, bid=x["bid"] if faab else None, lost=[[self.ix[tid], bid] for tid, bid in lost.items()])
        self.c.execute("DELETE FROM fl_wire WHERE league_id=? AND (? OR until<=?)", (self.lid, int(everyone), self.t))
        own = self.owners()  # claims for someone who was picked up another way
        for x in self.claims():
            if x["pid"] in own:
                gone(x)
                if own[x["pid"]] != x["team"]:
                    self.log("miss", x["team"], own=True, pid=x["pid"], name=self.info(x["pid"])[0], why="They're already on a team.")
                    res[x["team"]][1].append(self.info(x["pid"])[0])
        league_alerts.waivers(self, res)
        self.put(hold=0, run=self.t)

    # --- trades ---
    def trades(self, *st):
        keys = ("id", "a", "b", "give", "get", "adrop", "bdrop", "st", "at", "due")
        rows = self.c.execute(f"SELECT {', '.join(keys)} FROM fl_trades WHERE league_id=? AND st IN ({', '.join('?' * len(st))}) ORDER BY id", (self.lid, *st))
        return [{**dict(zip(keys, r)), **{k: json.loads(r[keys.index(k)]) for k in SIDES}} for r in rows]

    def busy(self, x):
        """Whether anyone in a trade is locked, so it has to wait."""
        return any(self.locked(p) for k in SIDES for p in x[k])

    def trade_go(self, x, quiet=False):
        """Carry out an accepted trade. False while someone in it is locked. quiet: accept() does the alerts."""
        if self.busy(x):
            return False
        try:
            own = self.owners()
            if any(own.get(p) != x["a"] for p in x["give"]) or any(own.get(p) != x["b"] for p in x["get"]):
                raise A.Bad(409, "Someone in it had already moved.")
            self.fit(x["a"], x["get"], x["give"] + x["adrop"])
            self.fit(x["b"], x["give"], x["get"] + x["bdrop"])
        except A.Bad as e:
            self.c.execute("UPDATE fl_trades SET st='failed' WHERE id=?", (x["id"],))
            self.log("off", x["a"], to=self.ix[x["b"]], why=e.msg)
            league_alerts.trade(self, x, "off", e.msg)
            return True
        who = {p: self.info(p) for k in SIDES for p in x[k]}
        rds = dict(self.c.execute("SELECT pid, rd FROM fl_roster WHERE league_id=?", (self.lid,)))
        for tid, ps, cut in ((x["a"], x["give"], x["adrop"]), (x["b"], x["get"], x["bdrop"])):
            for p in keep.players(ps):
                self.take_out(tid, p, wire=False)
            for p in cut:
                self.take_out(tid, p)
        for tid, ps in ((x["b"], x["give"]), (x["a"], x["get"])):
            for p in ps:
                if keep.is_pick(p):
                    keep.move_pick(self, p, tid)
                else:
                    self.put_in(tid, p, "trade", who[p], rds.get(p))
        self.c.execute("UPDATE fl_trades SET st='done' WHERE id=?", (x["id"],))
        nm = lambda ps: [who[p][0] for p in ps]
        self.log("trade", x["a"], to=self.ix[x["b"]], give=nm(x["give"]), get=nm(x["get"]), cut=nm(x["adrop"] + x["bdrop"]))
        if not quiet:
            league_alerts.trade(self, x, "done")
        self.tidy_trades()
        self.autos()
        return True

    def run_trades(self, everyone=False):
        for x in self.trades("accepted"):
            if everyone or x["due"] <= self.t:
                now = self.trades("accepted")  # an earlier one may have called this one off
                if any(y["id"] == x["id"] for y in now):
                    self.trade_go(x)

    def bot_likes(self, give, get):
        """Whether a practice bot takes a trade: when what it gets is worth about what it gives up, by the league's rankings."""
        return keep.worth(self, give) >= 0.95 * keep.worth(self, get)

    # --- the schedule ---
    def begin(self):
        """After the last pick: rosters, waiver order, schedule, and the first week."""
        end = self.c.execute("SELECT MAX(at) FROM bb_picks WHERE league_id=?", (self.lid,)).fetchone()[0] or self.t
        first = {}
        for g in self.D["games"].values():
            if g["ko"]:
                first[g["wk"]] = min(first.get(g["wk"], g["ko"]), g["ko"])
        start = 1 if self.L["practice"] or not first else next((w for w in sorted(first) if first[w] > end), LAST + 1)
        self.c.execute("INSERT INTO fl_state (league_id, wk, start, run) VALUES (?,?,?,?)", (self.lid, start, start, self.t))
        self.load()
        self.c.execute("""INSERT INTO fl_roster (league_id, pid, team_id, name, pos, how, at) SELECT league_id, pid, team_id, name, pos, 'kept', at
                          FROM fl_base WHERE league_id=? ORDER BY at, rowid""", (self.lid,))
        for r in self.c.execute("SELECT pid, team_id, name, pos, at FROM bb_picks WHERE league_id=? ORDER BY n", (self.lid,)).fetchall():
            self.c.execute("INSERT INTO fl_roster (league_id, pid, team_id, name, pos, how, at) VALUES (?,?,?,?,?,'draft',?)", (self.lid, *r))
        worst_first = self.L["carry"] and self.R["type"] == "dynasty"
        for t in self.T:  # last in the draft order is first in line, except where last season's worst team picks first in every round
            self.c.execute("INSERT INTO fl_teams (team_id, league_id, budget, prio) VALUES (?,?,?,?)", (t["id"], self.lid, self.R["budget"], t["slot"] if worst_first else len(self.T) - 1 - t["slot"]))
            t["auto"] = int(not t["uid"])
        self.c.execute("UPDATE bb_teams SET auto = (user_id IS NULL), missed=0 WHERE league_id=?", (self.lid,))
        if start >= self.pstart:  # drafted too late in the year for a season
            self.put(done=1)
            return
        ids = [t["id"] for t in self.T]
        secrets.SystemRandom().shuffle(ids)
        n = len(ids)
        for k, wk in enumerate(range(start, self.pstart)):  # everyone meets everyone before anyone meets twice
            r = ids[:1] + [ids[1:][(i + k) % (n - 1)] for i in range(n - 1)]
            for i in range(n // 2):
                a, b = r[i], r[n - 1 - i]
                self.c.execute("INSERT INTO fl_games (league_id, wk, n, a, b, kind) VALUES (?,?,?,?,?,'reg')", (self.lid, wk, i, *((a, b) if (k + i) % 2 else (b, a))))
        self.open(start)
        for t in self.T:
            self.set_spots(t["id"], self.best(t["id"]))
        if self.L["carry"]:
            keep.trim(self)

    def open(self, wk):
        """Start setting lineups for a week. Last week's lineup carries over."""
        self.put(wk=wk, live=int(not self.over(wk)))
        for t in self.T:
            on = dict(self.roster(t["id"]))
            self.set_spots(t["id"], {p: s for p, s in self.spots(t["id"], wk - 1).items() if p in on})
        league_fun.face_off(self, wk)
        self.autos()

    def adj(self, wk):
        return dict(self.c.execute("SELECT team_id, pts FROM fl_adj WHERE league_id=? AND wk=?", (self.lid, wk)))

    def close(self):
        """Score the week for good, and open the next one (or finish the season)."""
        wk, extra, pts = self.S["wk"], self.adj(self.S["wk"]), {}
        lines = self.D["p"].get(wk, {})
        for t in self.T:
            R, spots = self.roster(t["id"]), self.spots(t["id"])
            worth = self.worth(R, wk)
            pts[t["id"]] = round(sum(worth.get(p, 0) for p, s in spots.items() if s != "IR") + extra.get(t["id"], 0), 2)
            final = [[p, self.info(p)[0], pos, self.info(p)[2], spots.get(p), worth.get(p), lines[p][1] if p in lines else ""] for p, pos in R]
            self.c.execute("UPDATE fl_lineups SET final=?, pts=? WHERE league_id=? AND wk=? AND team_id=?", (json.dumps(final, ensure_ascii=False), pts[t["id"]], self.lid, wk, t["id"]))
        for n, a, b in self.c.execute("SELECT n, a, b FROM fl_games WHERE league_id=? AND wk=?", (self.lid, wk)).fetchall():
            self.c.execute("UPDATE fl_games SET ap=?, bp=?, done=1 WHERE league_id=? AND wk=? AND n=?", (pts[a], pts.get(b), self.lid, wk, n))
        league_chat.bull(self.c, self.L, "recap", self.by, wk=wk)
        if wk + 1 == self.pstart:
            for k, r in enumerate(self.table(), 1):
                self.c.execute("UPDATE fl_teams SET seed=? WHERE team_id=?", (k, self.T[r["i"]]["id"]))
        if wk == LAST:
            self.c.execute("DELETE FROM fl_claims WHERE league_id=?", (self.lid,))
            self.c.execute("UPDATE fl_trades SET st='failed' WHERE league_id=? AND st IN ('offered', 'accepted')", (self.lid,))
            champ, last = self.alive(LAST + 1)[0], self.last()
            if last:
                self.log("last", last)
            self.put(done=1, champ=champ, hold=0)
            self.log("champ", champ)
            self.save_cups()
            return
        if wk + 1 >= self.pstart:
            self.pair(wk + 1)
            self.pair_low(wk + 1)
        was_live = self.S["live"]
        self.open(wk + 1)
        self.save_cups()
        if was_live:
            self.run_trades()
            self.run_waivers()
            self.autos()
        elif self.R["waivers"] != "none":
            self.put(hold=1)
        league_rank.mark(self)

    def games(self, wk=None):
        keys = ("wk", "n", "a", "b", "kind", "ap", "bp", "done")
        return [dict(zip(keys, r)) for r in self.c.execute(f"SELECT {', '.join(keys)} FROM fl_games WHERE league_id=? {'AND wk=?' if wk else ''} ORDER BY wk, n", (self.lid, wk) if wk else (self.lid,))]

    def alive(self, wk):
        """The playoff teams still in it when a week starts, best seed first."""
        seed = self.seeds()
        out = {self.loser(g, seed) for g in self.games() if g["kind"] == "po" and g["wk"] < wk}
        return [t for t in sorted(seed, key=seed.get) if seed[t] <= self.R["po"] and t not in out]

    def seeds(self):
        return dict(self.c.execute("SELECT team_id, seed FROM fl_teams WHERE league_id=?", (self.lid,)))

    @staticmethod
    def winner(g, seed):
        """Who won a playoff game. The better seed wins a tie."""
        return g["a"] if (g["ap"], -seed[g["a"]]) > (g["bp"], -seed[g["b"]]) else g["b"]

    def loser(self, g, seed):
        return g["b"] if self.winner(g, seed) == g["a"] else g["a"]

    def pair(self, wk):
        """A playoff round. Top seeds rest when the field isn't a power of two, and the losing semifinalists play for third."""
        left = self.alive(wk)
        byes = {6: 2}.get(len(left), 0)
        rows = [(t, None, "bye") for t in left[:byes]] + [(left[byes + i], left[-1 - i], "po") for i in range((len(left) - byes) // 2)]
        if wk == LAST and self.R["po"] > 2:
            semis = [g for g in self.games(wk - 1) if g["kind"] == "po"]
            rows.append((*[t for g in semis for t in (g["a"], g["b"]) if t not in left], "third"))
        for n, r in enumerate(rows):
            self.c.execute("INSERT INTO fl_games (league_id, wk, n, a, b, kind) VALUES (?,?,?,?,?,?)", (self.lid, wk, n, *r))

    def low(self):
        """(how many teams the loser's bracket starts with, its first week). It only has room for the worst few of a big league."""
        n = min(len(self.T) - self.R["po"], 2 ** ROUNDS[self.R["po"]]) if self.R["losers"] else 0
        return (n, LAST + 1 - ROUNDS[n]) if n > 1 else (0, 0)

    def pair_low(self, wk):
        """A round of the loser's bracket: everyone in it who hasn't won yet, best against worst. With six teams, the better two rest first."""
        n, first = self.low()
        games = [g for g in self.games() if g["kind"] == "low"]
        if not n or wk < first or wk > first and not games:  # not yet, or it was turned on too late
            return
        seed = self.seeds()
        safe = {self.winner(g, seed) for g in games}
        left = [t for t in sorted(seed, key=seed.get)[-n:] if t not in safe]
        left = left[2 if len(left) == 6 else 0:]
        for i in range(len(left) // 2):  # numbered after the playoff games
            self.c.execute("INSERT INTO fl_games (league_id, wk, n, a, b, kind) VALUES (?,?,?,?,?,'low')", (self.lid, wk, 100 + i, left[i], left[-1 - i]))

    def last(self):
        """The team that lost the last game of the loser's bracket, once it's over."""
        g = next((g for g in self.games(LAST) if g["kind"] == "low" and g["done"]), None)
        if not g:
            return None
        return self.loser(g, self.seeds())

    # --- awards ---
    def week_awards(self, only=None):
        """{week: {"awards": [[kind, team places, number, extra]], "rate": [[team place, rating, points, best possible, share of it]]}} for
        every closed week, or just one. Only teams with a game that week are in it, so nobody already out of the playoffs is. A tie is shared.
        A rating is out of 100: half is the team's points next to the week's top score, half how much of its best possible lineup it started."""
        out, by = {}, {}
        for g in self.games(only):
            if g["done"] and g["b"]:
                by.setdefault(g["wk"], []).append(g)
        rows = {}
        for wk, tid, final, pts in self.c.execute("SELECT wk, team_id, final, pts FROM fl_lineups WHERE league_id=? AND final IS NOT NULL", (self.lid,)):
            rows[wk, tid] = json.loads(final), pts
        for wk, games in by.items():
            X = {}
            for tid in (t for g in games for t in (g["a"], g["b"])):
                R, pts = rows[wk, tid]
                worth = {r[0]: r[5] for r in R if r[5] is not None}
                used = round(sum(worth.get(r[0], 0) for r in R if r[4] and r[4] != "IR"), 2)
                # whoever was on injured reserve couldn't start
                most = max(used, A.bb_lineup([(r[0], r[2]) for r in R if r[4] != "IR"], worth, self.cfg["slots"])[0])
                X[tid] = {"pts": pts, "most": most, "left": round(most - used, 2), "share": max(0, used) / most if most > 0 else 1, "R": R}
            top = max(x["pts"] for x in X.values())
            pick = lambda k, best, of=None: [t for t in (of or X) if X[t][k] == best(X[u][k] for u in (of or X))]
            won = [(g["a"], g["b"], round(g["ap"] - g["bp"], 2)) if g["ap"] > g["bp"] else (g["b"], g["a"], round(g["bp"] - g["ap"], 2)) for g in games if g["ap"] != g["bp"]]
            lost = [y for _, y, _ in won]
            stars = [(r[5], t, r[1]) for t, x in X.items() for r in x["R"] if r[4] and r[4] != "IR" and r[5] is not None]
            said = []
            say = lambda kind, ts, n, extra=None: said.append([kind, [self.ix[t] for t in ts], n, extra])
            say("best", pick("pts", max), top)
            say("worst", pick("pts", min), min(x["pts"] for x in X.values()))
            if stars:
                n = max(stars)[0]
                for name in dict.fromkeys(s[2] for s in stars if s[0] == n):
                    say("star", [s[1] for s in stars if s[0] == n and s[2] == name], n, name)
            say("sharp", pick("share", max), round(100 * max(x["share"] for x in X.values())))
            if max(x["left"] for x in X.values()) > 0:
                say("bench", pick("left", max), max(x["left"] for x in X.values()))
            if len(won) > 1:
                for kind, f in (("close", min), ("rout", max)):
                    n = f(m for *_, m in won)
                    for a, b, _ in (w for w in won if w[2] == n):
                        say(kind, [a], n, self.ix[b])
                say("tough", pick("pts", max, lost), max(X[t]["pts"] for t in lost))
            rate = [[self.ix[t], round(50 * (max(0, x["pts"]) / top if top > 0 else 0) + 50 * x["share"]), x["pts"], x["most"], round(100 * x["share"])] for t, x in X.items()]
            out[wk] = {"awards": said, "rate": sorted(rate, key=lambda r: (-r[1], -r[2]))}
        return out

    def places(self):
        """{team id: 1, 2, or 3} once the season is over."""
        if not self.S["champ"]:
            return {}
        seed = self.seeds()
        out = {}
        for g in self.games(LAST):
            if g["kind"] == "po":
                out[self.winner(g, seed)], out[self.loser(g, seed)] = 1, 2
            elif g["kind"] == "third":
                out[self.winner(g, seed)] = 3
        return out

    def save_cups(self):
        """Each manager's finish and week wins so far, for the trophy case. Practice doesn't count."""
        if self.L["practice"]:
            return
        self.load()
        best, place, code, riv = {}, self.places(), self.L["code"], league_fun.winners(self)
        for w in self.week_awards().values():
            for i in w["awards"][0][1]:
                best[i] = best.get(i, 0) + 1
        self.c.execute("DELETE FROM fl_cups WHERE code=?", (code,))
        self.c.executemany("INSERT INTO fl_cups (league_id, user_id, code, season, place, weeks, done, riv) VALUES (?,?,?,?,?,?,?,?)",
                           [(self.lid, uid, code, self.season, place.get(t["id"]), best.get(i, 0), self.S["done"], int(t["id"] in riv)) for i, t in enumerate(self.T) for uid in t["uids"]])

    def table(self):
        """Regular season standings: record, then points."""
        rows = {t["id"]: {"i": i, "name": t["name"], "w": 0, "l": 0, "t": 0, "pf": 0, "pa": 0, "run": ""} for i, t in enumerate(self.T)}
        for g in self.games():
            if g["kind"] == "reg" and g["done"]:
                for me, them, p, q in ((g["a"], g["b"], g["ap"], g["bp"]), (g["b"], g["a"], g["bp"], g["ap"])):
                    r, k = rows[me], "w" if p > q else "l" if p < q else "t"
                    r[k] += 1
                    r["pf"], r["pa"] = round(r["pf"] + p, 2), round(r["pa"] + q, 2)
                    r["run"] += k
        for r in rows.values():
            s = r["run"]
            r["run"] = f"{s[-1].upper()}{len(s) - len(s.rstrip(s[-1]))}" if s else ""
        return A.ranked(rows.values(), lambda r: (-(r["w"] + r["t"] / 2), -r["pf"]))

    # --- moving along ---
    def play(self, to):
        """The commissioner's button in a replay: run any claims that are waiting, then score week after week through "to"."""
        while not self.S["done"] and not self.S["live"] and self.S["wk"] <= to:
            self.settle()
            self.close()

    def settle(self):
        """A replay's waiver run, with accepted trades first."""
        if self.L["carry"]:
            keep.trim(self, everyone=True)
        self.run_trades(everyone=True)
        self.run_waivers()
        self.autos()

    def due(self):
        """Whether the clock has something to do."""
        if self.S["done"]:
            return False
        if any(x["due"] <= self.t and not self.busy(x) for x in self.trades("accepted")) or keep.trim_due(self):
            return True
        return bool(self.S["live"]) and (five(self.t) > self.S["run"] or self.can_close(self.S["wk"]))

    def tick(self):
        if keep.trim_due(self):
            keep.trim(self, everyone=True)
            self.autos()
        self.run_trades()
        if self.S["live"] and self.can_close(self.S["wk"]):
            self.close()
        elif self.S["live"] and five(self.t) > self.S["run"]:
            self.run_waivers()
            self.autos()


def hurt(pid):
    """A player's status: IR, Out, Doubtful, Questionable, or nothing."""
    src = A.data("bestball.json") or {}
    return src.get("inj", {}).get(pid, "")


# ---------- hooks for the accounts server ----------
def use(server):
    global A
    A = keep.A = server
    keep.F = sys.modules[__name__]
    league_fun.use(server, sys.modules[__name__])
    league_rank.use(server, sys.modules[__name__])
    A.ROUTES.update({("GET", "full/mine"): mine, ("GET", "full/home"): home, ("GET", "full/players"): players, ("GET", "full/awards"): awards,
                     ("GET", "full/history"): history,
                     ("POST", "full/lineup"): lineup, ("POST", "full/add"): add, ("POST", "full/drop"): drop, ("POST", "full/unclaim"): unclaim,
                     ("POST", "full/claims"): order, ("POST", "full/trade"): trade, ("POST", "full/answer"): answer, ("POST", "full/take"): take,
                     ("POST", "full/auto"): auto, ("POST", "full/keep"): keep.keep, ("POST", "full/boss"): boss})
    league_plan.use(server, sys.modules[__name__])
    league_lists.use(server, sys.modules[__name__])
    league_boss.use(server, sys.modules[__name__])
    league_chat.use(server)
    league_alerts.use(server, sys.modules[__name__])


def drafted(c, L):
    """The draft just ended."""
    G = Season(c, L)
    G.begin()
    league_fun.carry(c, L["id"])
    league_rank.drafted(G)


def undraft(c, lid):
    """The commissioner is undoing the last pick of a finished draft, which only works before anything has happened."""
    if c.execute("SELECT 1 FROM fl_log WHERE league_id=? AND wk>0 AND kind NOT IN ('cut', 'rival', 'mate', 'heir', 'restart')", (lid,)).fetchone() or c.execute("SELECT 1 FROM fl_games WHERE league_id=? AND done=1", (lid,)).fetchone():
        raise A.Bad(409, "The season has started, so the draft is final.")
    wipe(c, lid)
    league_rank.wipe(c, lid, draft=True)


def wipe(c, lid):
    for t in ("state", "teams", "roster", "lineups", "games", "adj", "wire", "claims", "trades"):
        c.execute(f"DELETE FROM fl_{t} WHERE league_id=?", (lid,))
    c.execute("DELETE FROM fl_log WHERE league_id=? AND wk>0", (lid,))  # what happened in the offseason stands
    c.execute("UPDATE fl_picks SET own=was WHERE league_id=?", (lid,))
    league_chat.reset(c, lid)
    league_alerts.reset(c, lid)
    league_fun.wipe(c, lid)
    league_rank.wipe(c, lid)


def left(c, lid, tid):
    """A manager left a drafted league: their open claims and trades go, and their lineup sets itself."""
    c.execute("DELETE FROM fl_claims WHERE team_id=?", (tid,))
    c.execute("UPDATE fl_trades SET st='failed' WHERE league_id=? AND st IN ('offered', 'accepted') AND (a=? OR b=?)", (lid, tid, tid))
    league_fun.left(c, tid)


def clock():
    """Closes weeks, runs waivers, and completes trades. A thread beside bb_clock."""
    c = A.db()
    while True:
        try:
            tick(c)
        except Exception as e:  # noqa: BLE001 (the clock has to keep running)
            A.log(f"full leagues clock: {type(e).__name__}: {e}")
        time.sleep(20)


def tick(c):
    for (code,) in c.execute("SELECT l.code FROM bb_leagues l JOIN fl_state s ON s.league_id = l.id WHERE s.done=0 AND (s.live=1 OR EXISTS (SELECT 1 FROM fl_trades t WHERE t.league_id = l.id AND t.st='accepted'))").fetchall():
        try:
            if Season(c, A.bb_league(c, code)).due():
                c.execute("BEGIN IMMEDIATE")
                G = Season(c, A.bb_league(c, code))
                if G.due():
                    G.tick()
                    A.bb_bump(c, G.lid)
                c.commit()
        except Exception as e:  # noqa: BLE001 (one league's trouble must not stop the others)
            c.rollback()
            A.log(f"full league {code}: {type(e).__name__}: {e}")


def cups(c, uid):
    """{season: line} for the trophy case: leagues played, first, second, and third places, weeks with the best lineup, and rivalry week wins."""
    out = {}
    for season, place, weeks, over, riv in c.execute("SELECT season, place, weeks, done, riv FROM fl_cups WHERE user_id=?", (uid,)):
        r = out.setdefault(season, {"n": 0, "places": [0, 0, 0], "weeks": 0, "riv": 0, "over": True})
        r["n"] += 1
        r["weeks"] += weeks
        r["riv"] += riv
        r["over"] = r["over"] and bool(over)
        if place:
            r["places"][place - 1] += 1
    return out


# ---------- one league, year after year ----------
def seasons(c, L):
    """[(league id, code)] for every season of this league, oldest first. Practice seasons only go with practice ones."""
    return c.execute("""SELECT l.id, l.code FROM fl_family f JOIN fl_family x ON x.family = f.family JOIN bb_leagues l ON l.id = x.league_id
                        WHERE f.league_id=? AND l.practice=? ORDER BY l.id""", (L["id"], L["practice"])).fetchall() or [(L["id"], L["code"])]


def after(c, L, u):
    """The season that follows this one, if the commissioner has started it, and whether you're in it."""
    r = c.execute("""SELECT l.id, l.code, l.season, l.st FROM fl_family f JOIN fl_family x ON x.family = f.family JOIN bb_leagues l ON l.id = x.league_id
                     WHERE f.league_id=? AND l.id>? ORDER BY l.id LIMIT 1""", (L["id"], L["id"])).fetchone()
    return r and {"code": r[1], "season": r[2], "st": r[3], "in": bool(u) and c.execute("SELECT 1 FROM bb_seats WHERE league_id=? AND user_id=?", (r[0], u["id"])).fetchone() is not None}


def can_renew(L):
    """A real league waits for next season's players. Practice can go again right away."""
    return bool(L["practice"]) or A.bb_pool()["season"] > L["season"]


def renew(c, G, u):
    """Start the next season: a new league with the same name and settings. Everyone else joins with its link, unless teams carry over."""
    L = G.L
    if not G.S["done"]:
        raise A.Bad(409, "Finish this season first.")
    if not tester(c, u["id"]):
        raise A.Bad(403, "Full leagues are still being tested, so only a few accounts can start one.")
    if after(c, L, u):
        raise A.Bad(409, "The next season is already set up.")
    if not can_renew(L):
        raise A.Bad(409, "Next season's players aren't in yet. Check back after the Super Bowl.")
    if G.R["type"] != "redraft":
        lid = keep.carry(c, G, u)
    else:
        team = next((t["name"] for t in G.T if t["uid"] == u["id"]), u["name"])
        lid, _ = A.bb_start(c, u, A.bb_pool()["season"], L["name"], team, L["size"], L["rounds"], L["scoring"], L["clock"], L["cfg"], "full", L["rules"])
    c.execute("INSERT OR IGNORE INTO fl_family (league_id, family) VALUES (?,?)", (L["id"], L["code"]))
    c.execute("INSERT INTO fl_family (league_id, family) SELECT ?, family FROM fl_family WHERE league_id=?", (lid, L["id"]))
    league_fun.carry(c, lid)
    return done(c, G, u)


def tester(c, uid):
    return c.execute("SELECT 1 FROM fl_testers WHERE user_id=?", (uid,)).fetchone() is not None


# ---------- requests ----------
def history(h, c, q, b):
    """Every season of this league, for the history page. Only closed weeks count. "who" is a number for each manager that stays the
    same from season to season, and null for a team nobody runs."""
    L, u = A.bb_league(c, q.get("code", "")), h.user(c)
    if L["kind"] != "full" or L["st"] != "done" and not L["carry"]:
        raise A.Bad(409, "The season starts after the draft.")
    who, out, mine = {}, [], None
    for _, code in seasons(c, L):
        X = A.bb_league(c, code)
        G = Season(c, X) if X["st"] == "done" else None
        if not G or not G.S:
            continue
        star = None
        for wk, tid, final in c.execute("SELECT wk, team_id, final FROM fl_lineups WHERE league_id=? AND final IS NOT NULL", (G.lid,)):
            for r in json.loads(final):
                if r[4] and r[4] != "IR" and r[5] is not None and (not star or r[5] > star[0]):
                    star = [r[5], G.ix[tid], wk, r[1], r[6]]
        place, last = {G.ix[t]: n for t, n in G.places().items()}, G.last()
        mine = (A.bb_my(G.T, u and u["id"]) or {"uid": mine})["uid"]  # a co-manager sees the team's history as theirs
        out.append({"code": code, "season": G.season, "over": bool(G.S["done"]), "pstart": G.pstart, "star": star, "last": G.ix.get(last),
                    "teams": [{"name": t["name"], "user": t["user"], "who": who.setdefault(t["uid"], len(who)) if t["uid"] else None, "place": place.get(i)} for i, t in enumerate(G.T)],
                    "games": [[g["wk"], G.ix[g["a"]], G.ix[g["b"]], g["kind"], g["ap"], g["bp"]] for g in G.games() if g["done"] and g["b"]]})
    return {"seasons": out, "me": who.get(mine), "practice": bool(L["practice"])}


def begin(h, c, b, boss=False, off=False):
    """(user, season, the team this is for, whether the commissioner is acting for someone else), with the database locked. off: this also works in the offseason."""
    u, L, T = A.bb_begin(h, c, b, owner=boss)
    G = Season(c, L) if L["kind"] == "full" else None
    if not G or not G.S:
        raise A.Bad(409, "This league hasn't drafted yet.")
    if G.off and not off:
        raise A.Bad(409, "That has to wait until after the draft.")
    G.by = u["id"]
    me = A.bb_my(G.T, u["id"])
    team, force = me, False
    if b.get("team") is not None and (not me or b["team"] != me["id"]):
        if L["owner"] != u["id"]:
            raise A.Bad(403, "Only the commissioner can do that for another team.")
        team, force = next((t for t in G.T if t["id"] == b["team"]), None), True
    if not boss and not team:
        raise A.Bad(403, "You don't have a team in this league.")
    if G.S["done"] and not boss:
        raise A.Bad(409, "The season is over.")
    return u, G, team, force


def done(c, G, u):
    A.bb_bump(c, G.lid)
    c.commit()
    return view(c, A.bb_league(c, G.L["code"]), u)


def versus(g, nfl):
    """An NFL team's opponent in game g, if there is one: "vs. BUF" at home, "at BUF" away."""
    return g and (f"vs. {g['a']}" if g["h"] == nfl else f"at {g['h']}")


def played(c, L):
    """A full league's season, or Bad if it doesn't have one yet."""
    G = Season(c, L) if L["kind"] == "full" else None
    if not G or not G.S:
        raise A.Bad(409, "The season starts after the draft.")
    return G


def one(b, k):
    v = b.get(k)
    if v is not None and (not isinstance(v, str) or not A.PID.match(v)):
        raise A.Bad(400, "Unknown player.")
    return v


def many(b, k):
    v = b.get(k) or []
    if not isinstance(v, list) or len(v) > SIDE or len(set(map(str, v))) != len(v) or not all(isinstance(p, str) and A.PID.match(p) for p in v):
        raise A.Bad(400, f"A trade can have up to {SIDE} players or picks on each side.")
    return v


def mine(h, c, q, b):
    """Every full league you're in, and whether you can start one."""
    u, P = h.need_user(c), A.bb_pool()
    out = []
    for code, tname, slot in c.execute("""SELECT l.code, t.name, t.slot FROM bb_seats s JOIN bb_teams t ON t.id = s.team_id JOIN bb_leagues l ON l.id = t.league_id
                                    WHERE s.user_id=? AND l.kind='full' ORDER BY l.created DESC""", (u["id"],)).fetchall():
        L = A.bb_league(c, code)
        x = {**{k: L[k] for k in ("code", "name", "season", "practice", "st", "size")}, "owner": L["owner"] == u["id"], "team": tname,
             "in": c.execute("SELECT COUNT(*) FROM bb_teams WHERE league_id=?", (L["id"],)).fetchone()[0],
             "turn": L["st"] == "draft" and A.bb_slot(L, L["n"]) == slot, "chat": league_chat.unread(c, L["id"], u["id"])}
        day = c.execute("SELECT at FROM fl_draftday WHERE league_id=?", (L["id"],)).fetchone()
        x["day"] = day and day[0]
        x["off"] = L["st"] == "open" and bool(L["carry"])
        if L["st"] == "done":
            G = Season(c, L)
            if G.S:
                r = next(r for r in G.table() if u["id"] in G.T[r["i"]]["uids"])
                x.update(wk=G.S["wk"], done=bool(G.S["done"]), champ=G.S["champ"] == G.T[r["i"]]["id"], rank=r["rank"], w=r["w"], l=r["l"], t=r["t"])
        out.append(x)
    return {"season": P["season"], "practice": A.bb_practice(P["season"]), "can": tester(c, u["id"]), "leagues": out, "rules": RULES}


def home(h, c, q, b):
    """Everything the league's pages show, except the player list. "wk" picks the week whose lineups come with it."""
    L = A.bb_league(c, q.get("code", ""))
    wk = A.whole(q.get("wk"))
    return view(c, L, h.user(c), wk, q.get("key"))


def view(c, L, u, wk=0, was=None):
    if L["kind"] != "full":
        raise A.Bad(404, "No full league has that link. Check it with whoever sent it.")
    if L["st"] != "done" and not (L["carry"] and L["st"] == "open"):
        raise A.Bad(409, "The season starts after the draft.")
    G = Season(c, L)
    S, t = G.S, G.t
    if not S:
        raise A.Bad(409, "The season starts after the draft.")
    now_wk = S["wk"]
    wk = wk if S["start"] <= wk <= LAST else now_wk
    uid, me = u and u["id"], A.bb_my(G.T, u and u["id"])
    boss = uid == L["owner"]
    on = [g for g in G.nfl(now_wk).values() if g["st"] != "scheduled" or g["ko"] and g["ko"] <= t] if S["live"] and not S["done"] else []
    chat, stars = league_chat.unread(c, G.lid, uid) if me else 0, league_lists.stars(c, G.lid, uid) if me else []
    key = hashlib.sha256(repr((G.D["id"], L["v"], wk, uid, chat, stars, len(on), len([g for g in on if g["st"] == "live"]))).encode()).hexdigest()[:12]
    if was == key:
        return {"key": key}
    purse = {a: (b_, p, s) for a, b_, p, s in c.execute("SELECT team_id, budget, prio, seed FROM fl_teams WHERE league_id=?", (G.lid,))}
    teams = [{"id": x["id"], "name": x["name"], "user": x["user"], "co": x["co"], "bot": x["uid"] is None, "auto": bool(x["auto"]), "budget": purse[x["id"]][0], "prio": purse[x["id"]][1] + 1, "seed": purse[x["id"]][2]} for x in G.T]
    ix, extra = G.ix, G.adj(wk)
    lines, score = [], {}
    stats, live = G.D["p"].get(wk, {}), wk == now_wk and not S["done"]
    for x in G.T:
        r = c.execute("SELECT spots, final, pts FROM fl_lineups WHERE league_id=? AND wk=? AND team_id=?", (G.lid, wk, x["id"])).fetchone()
        if r and r[1]:
            score[x["id"]] = r[2]
            lines.append([[p, nm, pos, nfl, spot, pts, line, "" if pts is not None else "out", None, None, None] for p, nm, pos, nfl, spot, pts, line in json.loads(r[1])])
        elif live:
            R, spots, rows = G.roster(x["id"]), json.loads(r[0]) if r else {}, []
            worth = G.worth(R, wk) if S["live"] else {}
            for p, pos in R:
                nm, _, nfl = G.info(p)
                g, _ = G.game_of(p, wk)
                st = "off" if not g and G.D["games"] else "next" if not S["live"] or not g else "live" if g["st"] == "live" else "later" if not G.locked(p) else "played" if p in worth else "live" if g["st"] == "scheduled" else "out"
                rows.append([p, nm, pos, nfl, spots.get(p), worth.get(p), stats[p][1] if p in worth else "", st, G.proj(p, wk), versus(g, nfl), g["ko"] if g and S["live"] else None])
            score[x["id"]] = round(sum(worth.get(p, 0) for p, s in spots.items() if s != "IR") + extra.get(x["id"], 0), 2)
            lines.append(rows)
        else:
            lines.append([])
    games = [[g["wk"], ix[g["a"]], ix.get(g["b"]), g["kind"], g["ap"], g["bp"], g["done"]] for g in G.games()]
    own = lambda x: me and me["id"] in (x["a"], x["b"])
    names = lambda ps: [[p, *G.info(p)[:2]] for p in ps]
    then = after(c, L, u)
    trades = [{**x, "a": ix[x["a"]], "b": ix[x["b"]], **{k: names(x[k]) for k in SIDES}} for x in G.trades("offered", "accepted") if x["st"] == "accepted" or own(x) or boss and G.T[ix[x["b"]]]["uid"] is None]
    logs = [[i, w, at, k, ix.get(tid), json.loads(d)] for i, w, at, k, tid, d in c.execute(
        "SELECT id, wk, at, kind, team_id, d FROM fl_log WHERE league_id=? AND (own=0 OR team_id=?) ORDER BY id DESC LIMIT 60", (G.lid, me["id"] if me else 0))]
    claims = [{"id": x["id"], "pid": x["pid"], "name": G.info(x["pid"])[0], "pos": G.info(x["pid"])[1], "drop": x["drop"] and G.info(x["drop"])[0], "bid": x["bid"]} for x in G.claims(me["id"])] if me else []
    return {"key": key, "v": L["v"], "season": G.season, "wk": now_wk, "at": wk, "start": S["start"], "pstart": G.pstart, "live": bool(S["live"]), "hold": bool(S["hold"]), "over": bool(S["done"]),
            "on": sum(g["st"] == "live" for g in on), "champ": ix.get(S["champ"]), "last": ix.get(G.last()), "low": G.low(), "rules": G.R, "mine": ix[me["id"]] if me else None, "chat": chat, "watch": stars, "owner": boss, "teams": teams,
            "table": G.table(), "games": games, "lines": lines, "score": [score.get(x["id"]) for x in G.T], "adj": [extra.get(x["id"], 0) for x in G.T],
            "trades": trades, "claims": claims, "log": logs, "size": L["rounds"], "shut": bool(G.R["deadline"]) and now_wk > G.R["deadline"],
            "can": max([w for w in range(S["start"], LAST + 1) if G.over(w)], default=0),  # the last NFL week a replay can score
            "next": then, "again": bool(boss and S["done"] and not then and tester(c, uid) and can_renew(L)), "past": len(seasons(c, L)) > 1,
            "run": next_five(t + 1) if S["live"] else None, "inj": {p: hurt(p) for r in lines for p, *_ in r if hurt(p)} if live else {},
            "off": G.off, **keep.seen(G, me), **league_fun.view(G)}


def awards(h, c, q, b):
    """Every closed week's awards and ratings."""
    L = A.bb_league(c, q.get("code", ""))
    G = played(c, L)
    return {"weeks": G.week_awards()}


def players(h, c, q, b):
    """Everyone this league could roster: [id, team or null, how to add them, points so far, games, last week, projected, opponent, status, free again at]."""
    L = A.bb_league(c, q.get("code", ""))
    G = played(c, L)
    own, wire, wk, book, out = G.owners(), G.wire(), G.S["wk"], G.book(), []
    for pid, (_, pos, nfl) in A.bb_pool()["by"].items():
        if not A.bb_can(G.cfg["slots"], pos):
            continue
        pts, g = G.so_far(pid), G.game_of(pid, wk)[0]
        st = "" if pid in own else G.standing(pid, wire)
        out.append([pid, G.ix.get(own.get(pid)), st, round(sum(pts), 2), len(pts), book.get(wk - 1, {}).get(pid), G.proj(pid, wk),
                    versus(g, nfl), hurt(pid), wire[pid] if st == "wire" and G.t < wire.get(pid, 0) < 1 << 40 else None])
    out.sort(key=lambda r: (-r[6], -r[3]))
    return {"wk": wk, "v": L["v"], "players": out}


def lineup(h, c, q, b):
    """Set your lineup: {player id: spot} for starters and injured reserve, or "best" to have it filled in by projection."""
    u, G, t, force = begin(h, c, b)
    if b.get("wk") != G.S["wk"]:
        raise A.Bad(409, "That week has closed. Look again.")
    new = G.best(t["id"]) if b.get("best") is True else G.check_spots(t["id"], b.get("spots"), force)
    if force and new != G.spots(t["id"]):
        G.log("lineup", t["id"], **league_boss.moved(lambda p: G.info(p)[0], G.spots(t["id"]), new), boss=True)
    G.set_spots(t["id"], new)
    return done(c, G, u)


def add(h, c, q, b):
    """Add a free player right away, or put in a claim for one on waivers ("bid" in dollars). "drop" makes room."""
    u, G, t, force = begin(h, c, b)
    pid, out = one(b, "pid"), one(b, "drop")
    if not pid:
        raise A.Bad(400, "Pick a player.")
    G.can_add(pid)
    if pid in G.owners():
        raise A.Bad(409, f"{G.info(pid)[0]} is already on a team.")
    how = "free" if force else G.standing(pid, G.wire())
    if how == "locked":
        raise A.Bad(409, f"{G.info(pid)[0]}'s game has started, so they can't be added until the week is over.")
    if how == "free":
        G.add(t["id"], pid, out, "add", force)
        G.log("add", t["id"], pid=pid, name=G.info(pid)[0], out=out and G.info(out)[0], **({"boss": True} if force else {}))
        G.autos() if t["auto"] else None
        return done(c, G, u)
    bid, M = b.get("bid", 0), G.claims(t["id"])
    purse = c.execute("SELECT budget FROM fl_teams WHERE team_id=?", (t["id"],)).fetchone()[0]
    if G.R["waivers"] != "faab":
        bid = 0
    elif type(bid) is not int or not 0 <= bid <= purse:
        raise A.Bad(400, f"Bid a whole number from $0 to ${purse}.")
    if out and out not in dict(G.roster(t["id"])):
        raise A.Bad(409, "That player isn't on your team any more.")
    M = [x for x in M if (x["pid"], x["drop"]) != (pid, out)]
    if len(M) >= CLAIMS:
        raise A.Bad(409, f"You can have {CLAIMS} claims at a time.")
    if not out and G.active(t["id"]) >= G.L["rounds"]:
        raise A.Bad(409, "Your roster is full. Pick someone to drop.")
    c.execute("DELETE FROM fl_claims WHERE team_id=? AND pid=? AND dropped IS ?", (t["id"], pid, out))
    c.execute("INSERT INTO fl_claims (league_id, team_id, pid, dropped, bid, ord, at) VALUES (?,?,?,?,?,?,?)", (G.lid, t["id"], pid, out, bid, max([x["ord"] for x in M], default=0) + 1, G.t))
    return done(c, G, u)


def drop(h, c, q, b):
    u, G, t, force = begin(h, c, b, off=True)
    pid = one(b, "pid")
    if not pid:
        raise A.Bad(400, "Pick a player.")
    name = G.info(pid)[0]
    G.fit(t["id"], [], [pid], force)
    G.take_out(t["id"], pid)
    G.tidy_trades()
    G.log("drop", t["id"], pid=pid, name=name, **({"boss": True} if force else {}))
    if t["auto"]:
        G.autos()
    return done(c, G, u)


def unclaim(h, c, q, b):
    u, G, t, _ = begin(h, c, {**b, "team": None})
    c.execute("DELETE FROM fl_claims WHERE id=? AND team_id=?", (b.get("id") if isinstance(b.get("id"), int) else 0, t["id"]))
    return done(c, G, u)


def order(h, c, q, b):
    """Which of your claims should go first."""
    u, G, t, _ = begin(h, c, {**b, "team": None})
    ids = b.get("ids")
    if not isinstance(ids, list) or not all(type(i) is int for i in ids) or sorted(ids) != sorted(x["id"] for x in G.claims(t["id"])):
        raise A.Bad(409, "Your claims just changed. Look again and try once more.")
    for i, x in enumerate(ids):
        c.execute("UPDATE fl_claims SET ord=? WHERE id=?", (i, x))
    return done(c, G, u)


def in_time(G):
    if G.R["deadline"] and G.S["wk"] > G.R["deadline"]:
        raise A.Bad(409, f"The trade deadline was week {G.R['deadline']}.")


def trade(h, c, q, b):
    """Offer a trade: "give" from your team for "get" from team "to", players and draft picks alike. "drop" makes room on your side."""
    u, G, t, _ = begin(h, c, {**b, "team": None}, off=True)
    in_time(G)
    to = next((x for x in G.T if x["id"] == b.get("to") and x is not t), None)
    give, get, cut = many(b, "give"), many(b, "get"), many(b, "drop")
    if not to or not give or not get:
        raise A.Bad(400, "Pick a team, and at least one player or pick from each side.")
    if set(cut) & set(give):
        raise A.Bad(400, "You can't drop someone you're trading away.")
    own = G.owners()
    if any(own.get(p) != t["id"] for p in give + cut) or any(own.get(p) != to["id"] for p in get):
        raise A.Bad(409, "Someone in that trade has moved. Look again and try once more.")
    if len([x for x in G.trades("offered") if x["a"] == t["id"]]) >= OFFERS:
        raise A.Bad(409, f"You can have {OFFERS} open offers at a time.")
    if any(map(keep.is_pick, cut)):
        raise A.Bad(400, "Draft picks can't be dropped.")
    over = G.excess(t["id"], get, give + cut)
    if over:
        raise A.Bad(409, f"You'd have too many players. Pick {over} more to drop.")
    if not to["uid"] and G.L["practice"] and not G.bot_likes(give, get):
        raise A.Bad(409, f"{to['name']} said no. Offer more.")
    tid = c.execute("INSERT INTO fl_trades (league_id, a, b, give, get, adrop, at) VALUES (?,?,?,?,?,?,?)", (G.lid, t["id"], to["id"], json.dumps(give), json.dumps(get), json.dumps(cut), G.t)).lastrowid
    if to["uid"] or not G.L["practice"]:
        league_alerts.trade(G, {"id": tid, "a": t["id"], "b": to["id"], "give": give, "get": get}, "offered")
    else:
        accept(G, next(x for x in G.trades("offered") if x["id"] == tid), None)
    return done(c, G, u)


def accept(G, x, cut):
    """The other side says yes. A practice bot (cut is None) drops its lowest-ranked players to make room."""
    in_time(G)
    R, spots = [p for p, _ in G.roster(x["b"])], G.spots(x["b"])
    if cut is None:
        rank = G.rank() if G.R["type"] == "dynasty" else {}
        cut = sorted((p for p in R if p not in x["get"] and spots.get(p) != "IR"), key=lambda p: (-rank.get(p, 9999), G.proj(p, G.S["wk"])))[:G.excess(x["b"], x["give"], x["get"])]
    if set(cut) & set(x["get"]) or not set(cut) <= set(R):
        raise A.Bad(400, "Pick players on your team who aren't in the trade to drop.")
    over = G.excess(x["b"], x["give"], x["get"] + cut)
    if over:
        raise A.Bad(409, f"You'd have too many players. Pick {over} more to drop.")
    due = G.t + G.R["review"] * 3600
    G.c.execute("UPDATE fl_trades SET st='accepted', bdrop=?, due=? WHERE id=?", (json.dumps(cut), due, x["id"]))
    x = next(y for y in G.trades("accepted") if y["id"] == x["id"])
    nm = lambda ps: [G.info(p)[0] for p in ps]
    if G.R["review"]:
        G.log("agreed", x["a"], to=G.ix[x["b"]], give=nm(x["give"]), get=nm(x["get"]), due=due)
        league_alerts.trade(G, x, "review")
    elif not G.trade_go(x, quiet=True):
        league_alerts.trade(G, x, "wait")
    elif G.c.execute("SELECT st FROM fl_trades WHERE id=?", (x["id"],)).fetchone()[0] == "done":
        league_alerts.trade(G, x, "accepted")


def answer(h, c, q, b):
    """Accept or decline an offer, take yours back, or as commissioner push through ("approve") or block ("veto") an accepted one."""
    u, G, t, _ = begin(h, c, {**b, "team": None}, boss=b.get("do") not in ("accept", "decline", "cancel"), off=True)
    do, owner = b.get("do"), G.L["owner"] == u["id"]
    x = next((x for x in G.trades("offered", "accepted") if x["id"] == b.get("id")), None)
    if not x or G.S["done"]:
        raise A.Bad(409, "That offer is gone.")
    theirs = t["id"] == x["b"] or owner and G.T[G.ix[x["b"]]]["uid"] is None  # the commissioner answers for a team nobody runs
    st = lambda s: c.execute("UPDATE fl_trades SET st=? WHERE id=?", (s, x["id"]))
    if do in ("accept", "decline") and x["st"] == "offered" and theirs and t["id"] != x["b"]:
        G.log("answer", x["b"], to=G.ix[x["a"]], yes=do == "accept", boss=True)
    if do == "accept" and x["st"] == "offered" and theirs:
        accept(G, x, many(b, "drop"))
    elif do == "decline" and x["st"] == "offered" and theirs:
        st("declined")
        G.log("no", x["a"], own=True, to=G.ix[x["b"]])
        league_alerts.trade(G, x, "declined")
    elif do == "cancel" and x["st"] == "offered" and t["id"] == x["a"]:
        st("canceled")
    elif do == "approve" and x["st"] == "accepted":
        if not G.trade_go(x):
            raise A.Bad(409, "Someone in this trade has already played this week, so it goes through when the week is over.")
        if c.execute("SELECT st FROM fl_trades WHERE id=?", (x["id"],)).fetchone()[0] == "done":
            G.log("approve", x["a"], to=G.ix[x["b"]], boss=True)
    elif do == "veto" and x["st"] == "accepted":
        st("vetoed")
        G.log("veto", x["a"], to=G.ix[x["b"]], boss=True)
        league_alerts.trade(G, x, "vetoed")
    else:
        raise A.Bad(409, "That offer has moved on. Look again.")
    return done(c, G, u)


def auto(h, c, q, b):
    """Have your best lineup set for you every week, or stop."""
    u, G, t, _ = begin(h, c, {**b, "team": None})
    on = b.get("on") is True
    c.execute("UPDATE bb_teams SET auto=? WHERE id=?", (int(on), t["id"]))
    t["auto"] = int(on)
    G.autos()
    return done(c, G, u)


def take(h, c, q, b):
    """Take over a team nobody runs (a bot in a practice league, or one whose manager left)."""
    u, L, T = A.bb_begin(h, c, b)
    t = next((t for t in T if t["id"] == b.get("id")), None)
    if L["kind"] != "full" or L["st"] != "done" and not (L["carry"] and L["st"] == "open"):
        raise A.Bad(409, "This league hasn't drafted yet.")
    if A.bb_my(T, u["id"]):
        raise A.Bad(409, "You already have a team in this league.")
    if not t or t["uid"]:
        raise A.Bad(409, "Someone already runs that team.")
    A.bb_room(c, u["id"], L["season"])
    name = A.bb_clean(b.get("name") or u["name"], "Team")
    c.execute("UPDATE bb_teams SET user_id=?, name=?, auto=0, missed=0 WHERE id=?", (u["id"], name, t["id"]))
    G = Season(c, L)
    G.log("join", t["id"], was=t["name"])
    return done(c, G, u)


def boss(h, c, q, b):
    """The commissioner's tools."""
    u, G, t, _ = begin(h, c, b, boss=True, off=True)
    do, S = b.get("do"), G.S
    if G.off and do not in ("rules", "kind", "remove"):
        raise A.Bad(409, "That has to wait until after the draft.")
    if do == "restart" and G.L["practice"]:
        wipe(c, G.lid)
        drafted(c, G.L)
        G = Season(c, G.L)
        G.log("restart", boss=True)
        return done(c, G, u)
    if do == "renew":
        return renew(c, G, u)
    if do == "kind":  # redraft, keeper, or dynasty. This one can change after the season too, before the next one starts
        keep.change(c, G, b.get("rules") if isinstance(b.get("rules"), dict) else {})
        return done(c, G, u)
    if S["done"]:
        raise A.Bad(409, "The season is over.")
    if do in ("play", "waivers"):
        if S["live"]:
            raise A.Bad(409, "This week is being played for real, so it moves along by itself.")
        if b.get("wk") != S["wk"]:
            raise A.Bad(409, "The league has already moved on. Look again.")
        if do == "waivers":
            G.settle()
            return done(c, G, u)
        to = b.get("to", S["wk"])
        if type(to) is not int or not S["wk"] <= to <= LAST:
            raise A.Bad(400, "Pick a week that's still to come.")
        G.play(to)
    elif do == "score":  # points added to or taken off a team's week
        wk, pts = b.get("wk"), b.get("pts")
        if not t or type(wk) is not int or type(pts) not in (int, float) or not -200 <= pts <= 200:
            raise A.Bad(400, "Pick a team, a week, and from -200 to 200 points.")
        if not S["start"] <= wk <= S["wk"] or wk < S["wk"] and S["wk"] >= G.pstart:
            raise A.Bad(409, "Once the playoffs start, only the current week's scores can change, so nobody loses their place in the bracket.")
        pts, was, reason = round(pts, 2), G.adj(wk).get(t["id"], 0), league_boss.why(b)
        if pts == was:
            raise A.Bad(409, "That's already the correction for that week.")
        c.execute("INSERT INTO fl_adj (league_id, wk, team_id, pts) VALUES (?,?,?,?) ON CONFLICT(league_id, wk, team_id) DO UPDATE SET pts=excluded.pts", (G.lid, wk, t["id"], pts))
        if wk < S["wk"]:
            old = c.execute("SELECT pts FROM fl_lineups WHERE league_id=? AND wk=? AND team_id=?", (G.lid, wk, t["id"])).fetchone()[0]
            now = round(old + pts - was, 2)
            c.execute("UPDATE fl_lineups SET pts=? WHERE league_id=? AND wk=? AND team_id=?", (now, G.lid, wk, t["id"]))
            league_boss.rescore(G, wk, t["id"], now)
            league_boss.tell(G, t, wk, old, now)
        G.log("score", t["id"], at=wk, was=was, pts=pts, **reason, boss=True)
    elif do == "lineup":  # who started in a week that's over
        league_boss.fix(G, t, b)
    elif do == "budget":
        n = b.get("n")
        if not t or type(n) is not int or not 0 <= n <= 1000:
            raise A.Bad(400, "A budget is $0 to $1,000.")
        was = c.execute("SELECT budget FROM fl_teams WHERE team_id=?", (t["id"],)).fetchone()[0]
        c.execute("UPDATE fl_teams SET budget=? WHERE team_id=?", (n, t["id"]))
        G.log("budget", t["id"], was=was, n=n, boss=True)
    elif do == "rules":  # the ones that are safe to change during a season
        r = b.get("rules") if isinstance(b.get("rules"), dict) else {}
        new = json.loads(check_rules({"rules": {**G.R, **{k: r[k] for k in ("waivers", "review", "deadline", "rivalry", "losers") if k in r}}}, G.L["size"]))
        if new["losers"] != G.R["losers"] and S["wk"] >= G.pstart:
            raise A.Bad(409, "The loser's bracket is set once the playoffs start.")
        league_fun.check_week(G, new["rivalry"])
        if new != G.R:
            if new["waivers"] == "none":  # claims that can go through do, and everyone else is free to add
                G.run_waivers()
                for x in G.claims():
                    G.log("miss", x["team"], own=True, pid=x["pid"], name=G.info(x["pid"])[0], why="The commissioner turned waivers off.")
                for k in ("claims", "wire"):
                    c.execute(f"DELETE FROM fl_{k} WHERE league_id=?", (G.lid,))
            c.execute("UPDATE bb_leagues SET rules=? WHERE id=?", (json.dumps(new), G.lid))
            G.log("rules", None, review=new["review"], deadline=new["deadline"], waivers=new["waivers"] if new["waivers"] != G.R["waivers"] else None, rivalry=new["rivalry"] if new["rivalry"] != G.R["rivalry"] else None,
                  losers=new["losers"] if new["losers"] != G.R["losers"] else None,
                  old={k: v for k, v in G.R.items() if new[k] != v}, boss=True)
    elif do == "remove":
        if not t or not t["uid"] or t["uid"] == u["id"]:
            raise A.Bad(400, "Pick another manager.")
        G.log("removed", t["id"], was=t["user"], boss=True)
        A.bb_drop(c, G.lid, t["uid"])
        Season(c, G.L).autos()
    else:
        raise A.Bad(400, "Unknown action.")
    return done(c, G, u)
