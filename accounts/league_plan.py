"""Co-managers and the draft day planner in full fantasy leagues.

Loaded by full_leagues.py, which runs the season (FL here, and A is the accounts server). web/leagueplan.js draws both.

Co-managers: a team can have one besides its manager, who can do anything for it except invite or remove someone. bb_teams.user_id is
the manager, bb_mates has the co-managers, and bb_seats is a view of both. bb_teams() gives each team "uids", everyone who runs it,
and bb_my() finds someone's team. The manager makes an invite link (bb_invites, good for INVITE), and whoever opens it first and says yes is
in. If the manager leaves, the co-manager takes over (bb_drop). Co-managers come along to the next season of a keeper or dynasty league.

Draft day: before a draft, the commissioner suggests up to TIMES times (fl_times), and each team says whether it can make them (fl_votes:
one vote a team, so co-managers share it). The commissioner picks one (fl_draftday), or sets a time without a vote. remind() tells everyone
a day before, an hour before, and at the time itself. fl_draftday.told is the smallest one sent so far, in seconds before the draft.
The commissioner still starts the draft by hand.
"""
import datetime as dt
import secrets

import league_alerts

A = FL = None  # fumbull_accounts and full_leagues, set by use()
INVITE, TIMES, AHEAD = 7 * 86400, 8, 400 * 86400  # how long an invite lasts, times to vote on, and how far off a draft can be, in seconds
REMIND = (86400, 3600, 0)  # seconds before the draft
LATE = 1800  # a reminder this late isn't worth sending


def use(server, leagues):
    global A, FL
    A, FL = server, leagues
    A.ROUTES.update({("GET", "bestball/mate"): invited, ("POST", "bestball/mate"): mate, ("POST", "bestball/plan"): plan})


def tables(c):
    c.executescript("""
      CREATE TABLE IF NOT EXISTS bb_invites (team_id INTEGER PRIMARY KEY REFERENCES bb_teams(id) ON DELETE CASCADE, key TEXT NOT NULL, at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS fl_times (id INTEGER PRIMARY KEY AUTOINCREMENT, league_id INTEGER NOT NULL REFERENCES bb_leagues(id) ON DELETE CASCADE,
                                           at INTEGER NOT NULL, UNIQUE (league_id, at));
      CREATE TABLE IF NOT EXISTS fl_votes (time_id INTEGER NOT NULL REFERENCES fl_times(id) ON DELETE CASCADE,
                                           team_id INTEGER NOT NULL REFERENCES bb_teams(id) ON DELETE CASCADE, yes INTEGER NOT NULL, PRIMARY KEY (time_id, team_id));
      CREATE TABLE IF NOT EXISTS fl_draftday (league_id INTEGER PRIMARY KEY REFERENCES bb_leagues(id) ON DELETE CASCADE, at INTEGER NOT NULL, told INTEGER NOT NULL);
    """)


def lobby(c, L, me, uid):
    """What the league's page needs before and during the draft: {"invite": your invite's key, "plan": {"set", "times": [[id, when, teams that can, teams that can't]]}}."""
    if L["kind"] != "full":
        return {}
    out = {"invite": invite(c, me) if me and me["uid"] == uid else None}
    if L["st"] == "open":
        ix, votes = {t["id"]: i for i, t in enumerate(A.bb_teams(c, L["id"]))}, {}
        for i, tid, yes in c.execute("SELECT v.time_id, v.team_id, v.yes FROM fl_votes v JOIN fl_times t ON t.id = v.time_id WHERE t.league_id=?", (L["id"],)):
            votes.setdefault((i, yes), []).append(ix[tid])
        at = c.execute("SELECT at FROM fl_draftday WHERE league_id=?", (L["id"],)).fetchone()
        out["plan"] = {"set": at and at[0], "times": [[i, t, sorted(votes.get((i, 1), [])), sorted(votes.get((i, 0), []))]
                                                      for i, t in c.execute("SELECT id, at FROM fl_times WHERE league_id=? ORDER BY at", (L["id"],))]}
    return out


# ---------- co-managers ----------
def invite(c, t):
    r = c.execute("SELECT key FROM bb_invites WHERE team_id=? AND at>?", (t["id"], A.now() - INVITE)).fetchone()
    return r and r[0]


def find(c, L, T, key):
    """The team an invite is for, or Bad."""
    r = c.execute("SELECT i.team_id FROM bb_invites i JOIN bb_teams t ON t.id = i.team_id WHERE i.key=? AND i.at>? AND t.league_id=?",
                  (str(key).upper(), A.now() - INVITE, L["id"])).fetchone()
    t = r and next((t for t in T if t["id"] == r[0]), None)
    if not t or not t["uid"] or t["co_uid"]:
        raise A.Bad(404, "That invite has been used or has run out. Ask for a new one.")
    return t


def invited(h, c, q, b):
    """Whose team an invite link is for, for the page that asks whether you want to."""
    L = A.bb_league(c, q.get("code", ""))
    t = find(c, L, A.bb_teams(c, L["id"]), q.get("key", ""))
    return {"team": t["name"], "user": t["user"]}


def mate(h, c, q, b):
    """Co-managers: "do" is invite (makes a new link), cancel (takes the link back), accept (with its "key"), or remove."""
    u, L, T = A.bb_begin(h, c, b)
    if L["kind"] != "full":
        raise A.Bad(400, "Co-managers are for full season leagues.")
    do, me = b.get("do"), A.bb_my(T, u["id"])
    if do == "accept":
        t = find(c, L, T, b.get("key", ""))
        if me:
            raise A.Bad(409, "You already have a team in this league." if u["id"] != t["uid"] else "This is your own invite. Send it to a friend.")
        A.bb_room(c, u["id"], L["season"])
        c.execute("INSERT INTO bb_mates (team_id, league_id, user_id, at) VALUES (?,?,?,?)", (t["id"], L["id"], u["id"], A.now()))
        c.execute("DELETE FROM bb_invites WHERE team_id=?", (t["id"],))
        news(c, L, t, "mate", who=u["name"])
        league_alerts.tell(c, L, t["uid"], "draftday", f"{u['name']} joined your team", f"You run {t['name']} together now, in {L['name']}.", "", "mate-" + L["code"], 86400)
        return A.bb_done(c, L, u)
    if not me or me["uid"] != u["id"]:
        raise A.Bad(403, "Only the team's manager can do that.")
    if do == "invite":
        if me["co_uid"]:
            raise A.Bad(409, "Your team already has a co-manager.")
        c.execute("INSERT OR REPLACE INTO bb_invites (team_id, key, at) VALUES (?,?,?)", (me["id"], "".join(secrets.choice(A.CODE_ABC) for _ in range(12)), A.now()))
    elif do == "cancel":
        c.execute("DELETE FROM bb_invites WHERE team_id=?", (me["id"],))
    elif do == "remove":
        if not me["co_uid"]:
            raise A.Bad(409, "Your team doesn't have a co-manager.")
        A.bb_drop(c, L["id"], me["co_uid"])
    else:
        raise A.Bad(400, "Unknown action.")
    return A.bb_done(c, L, u)


def news(c, L, t, kind, **d):
    """A line in the league's activity, once it has one."""
    G = FL.Season(c, L)
    if G.S:
        G.log(kind, t["id"], **d)


def carry(c, was, now, new):
    """Co-managers come along to the next season. new: {last season's team id: this season's}."""
    for tid, uid in c.execute("SELECT team_id, user_id FROM bb_mates WHERE league_id=?", (was,)).fetchall():
        c.execute("INSERT INTO bb_mates (team_id, league_id, user_id, at) VALUES (?,?,?,?)", (new[tid], now, uid, A.now()))


# ---------- draft day ----------
def when(t):
    return dt.datetime.fromtimestamp(t, FL.ET).strftime("%a, %b %-d, %-I:%M %p ET")


def tell(c, L, by, title, body, ttl=86400, boss=None):
    """An alert for everyone with a team, except by. boss: what the commissioner hears instead of body."""
    for (uid,) in c.execute("SELECT user_id FROM bb_seats WHERE league_id=?", (L["id"],)).fetchall():
        if uid != by:
            league_alerts.tell(c, L, uid, "draftday", title, boss if boss and uid == L["owner"] else body, "", "draftday-" + L["code"], ttl)


def plan(h, c, q, b):
    """Draft day: "do" is vote (time "id", "yes" true, false, or null to take it back), or for the commissioner add ("at"), drop ("id"),
    set ("at", or the time "id" that was voted on), or clear."""
    do = b.get("do")
    u, L, T = A.bb_begin(h, c, b, owner=do != "vote")
    lid, t = L["id"], A.now()
    if L["kind"] != "full":
        raise A.Bad(400, "The draft planner is for full season leagues.")
    if L["st"] != "open":
        raise A.Bad(409, "The draft has already started.")
    times = dict(c.execute("SELECT id, at FROM fl_times WHERE league_id=?", (lid,)).fetchall())
    at = b.get("at")
    if do in ("vote", "drop") or do == "set" and at is None:
        if type(b.get("id")) is not int or b["id"] not in times:
            raise A.Bad(409, "That time is gone. Look again.")
        at = times[b["id"]]
    if do in ("add", "set"):
        if type(at) is not int or not t < at < t + AHEAD:
            raise A.Bad(400, "Pick a time that's still to come, within about a year.")
        at -= at % 60
    if do == "vote":
        me, yes = A.bb_mine(T, u["id"]), b.get("yes")
        if yes not in (True, False, None):
            raise A.Bad(400, "Unknown vote.")
        c.execute("DELETE FROM fl_votes WHERE time_id=? AND team_id=?", (b["id"], me["id"]))
        if yes is not None:
            c.execute("INSERT INTO fl_votes (time_id, team_id, yes) VALUES (?,?,?)", (b["id"], me["id"], int(yes)))
    elif do == "add":
        if at in times.values():
            raise A.Bad(409, "That time is already on the list.")
        if len(times) >= TIMES:
            raise A.Bad(409, f"You can put up to {TIMES} times to a vote. Take one off first.")
        tid = c.execute("INSERT INTO fl_times (league_id, at) VALUES (?,?)", (lid, at)).lastrowid
        me = A.bb_my(T, u["id"])
        if me:  # whoever suggests a time can make it
            c.execute("INSERT INTO fl_votes (time_id, team_id, yes) VALUES (?,?,1)", (tid, me["id"]))
        if not times:
            tell(c, L, u["id"], "When can you draft?", f"{u['name']} is picking a time for the {L['name']} draft. Say which ones work for you.")
    elif do == "drop":
        c.execute("DELETE FROM fl_times WHERE id=?", (b["id"],))
    elif do == "set":
        # reminders for moments that have already passed don't go out
        c.execute("INSERT OR REPLACE INTO fl_draftday (league_id, at, told) VALUES (?,?,?)", (lid, at, min([r for r in REMIND if at - r <= t], default=REMIND[0] + 1)))
        tell(c, L, u["id"], "Draft day is set", f"{L['name']} drafts {when(at)}. You'll get a reminder.")
    elif do == "clear":
        if c.execute("DELETE FROM fl_draftday WHERE league_id=?", (lid,)).rowcount:
            tell(c, L, u["id"], "Draft day is off for now", f"{L['name']} needs a new time to draft.")
    else:
        raise A.Bad(400, "Unknown action.")
    return A.bb_done(c, L, u)


def remind(c):
    """Send the reminders that are due. Called every minute."""
    t = A.now()
    for code, at, told in c.execute("SELECT l.code, d.at, d.told FROM fl_draftday d JOIN bb_leagues l ON l.id = d.league_id WHERE l.st='open' AND d.at - ? <= ? AND d.told > 0",
                                    (REMIND[0], t)).fetchall():
        due = [r for r in REMIND if at - r <= t and r < told]
        if not due:
            continue
        try:
            remind_one(c, A.bb_league(c, code), at, min(due), t)
            c.commit()
        except Exception as e:  # noqa: BLE001 (one league's trouble must not stop the others)
            c.rollback()
            A.log(f"draft reminders {code}: {type(e).__name__}: {e}")


def remind_one(c, L, at, r, t):
    """The reminder for r seconds before a draft, unless it's too late for it to be any use."""
    c.execute("UPDATE fl_draftday SET told=? WHERE league_id=?", (r, L["id"]))
    if t <= at - r + LATE:
        if r:
            tell(c, L, None, "Draft day is tomorrow" if r == 86400 else "You draft in an hour", f"{L['name']} drafts {when(at)}. Line up your queue before then.", ttl=min(at - t, 6 * 3600))
        else:
            tell(c, L, None, "It's draft time", f"{L['name']} is about to draft. Come on in.", ttl=3600, boss=f"Everyone is waiting on you. Start the {L['name']} draft when they're in.")
