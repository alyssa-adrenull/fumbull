"""League chat for full fantasy leagues: messages between everyone with a team in the league, and the Bull's weekly recap.

Loaded by full_leagues.py; web/leaguechat.js draws it. A is fumbull_accounts.

Only people with a team in the league can read or write, from the lobby on. The Bull's posts have no user_id: "kind" says what they
are and "d" holds the facts, and the page writes the words (a recap is the same one league home shows). bull() posts one.
Report hides a message from whoever reported it and keeps a copy in lc_reports for "fumbull_accounts.py reports". Block hides
someone's messages in every league and stops alerts about them. The author and the commissioner can delete a message.
Alerts: one per league until you look at the chat again (lc_seen.told), and none while you have it open.
"""
import hashlib
import json
import re
import time

import league_alerts

A = None  # fumbull_accounts, set by use()
LONGEST, LINES, KEPT, PAGE, MOST = 500, 12, 2000, 50, 500  # characters, lines, messages kept per league, and how many the page asks for
JUNK = re.compile("[\x00-\x09\x0b-\x1f\x7f-\x9f\u200b\u200e\u200f\u2028-\u202e\u2060-\u2069\ufeff]")  # controls and text direction tricks; joined emoji keep working
LOOKING = 20  # seconds since the page last asked, while it was in view
_eyes = {}  # {(league id, user id): last time they had the chat in view}


def tables(c):
    c.executescript("""
      CREATE TABLE IF NOT EXISTS lc_msgs (id INTEGER PRIMARY KEY AUTOINCREMENT, league_id INTEGER NOT NULL REFERENCES bb_leagues(id) ON DELETE CASCADE,
                                          user_id INTEGER REFERENCES users(id) ON DELETE CASCADE, kind TEXT NOT NULL DEFAULT '',
                                          body TEXT NOT NULL DEFAULT '', d TEXT, at INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS lc_msgs_league ON lc_msgs (league_id, id);
      CREATE INDEX IF NOT EXISTS lc_msgs_user ON lc_msgs (user_id);
      CREATE TABLE IF NOT EXISTS lc_seen (league_id INTEGER NOT NULL REFERENCES bb_leagues(id) ON DELETE CASCADE,
                                          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, last INTEGER NOT NULL DEFAULT 0,
                                          told INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (league_id, user_id));
      CREATE TABLE IF NOT EXISTS lc_blocks (user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                                            who INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, PRIMARY KEY (user_id, who));
      CREATE TABLE IF NOT EXISTS lc_reports (user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, msg_id INTEGER NOT NULL,
                                             author INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, body TEXT NOT NULL, at INTEGER NOT NULL,
                                             PRIMARY KEY (user_id, msg_id));
      CREATE INDEX IF NOT EXISTS lc_reports_msg ON lc_reports (msg_id);
    """)


def use(server):
    global A
    A = server
    A.ROUTES.update({("GET", "full/chat"): chat, ("POST", "full/chat-say"): say, ("POST", "full/chat-delete"): delete,
                     ("POST", "full/chat-report"): report, ("POST", "full/chat-block"): block})


# What this person can see: nothing from people they blocked, and nothing they reported
MINE = "m.league_id=:lid AND (m.user_id IS NULL OR m.user_id NOT IN (SELECT who FROM lc_blocks WHERE user_id=:uid)) AND m.id NOT IN (SELECT msg_id FROM lc_reports WHERE user_id=:uid)"


def unread(c, lid, uid):
    """How many messages from others are waiting, up to 99."""
    return c.execute(f"""SELECT COUNT(*) FROM (SELECT 1 FROM lc_msgs m WHERE {MINE} AND m.user_id IS NOT :uid
                         AND m.id > COALESCE((SELECT last FROM lc_seen WHERE league_id=:lid AND user_id=:uid), 0) LIMIT 99)""", {"lid": lid, "uid": uid}).fetchone()[0]


def seen(c, lid, uid, last):
    c.execute("INSERT INTO lc_seen (league_id, user_id, last) VALUES (?,?,?) ON CONFLICT(league_id, user_id) DO UPDATE SET last=MAX(last, excluded.last)", (lid, uid, last))


def post(c, lid, uid, kind="", body="", d=None):
    mid = c.execute("INSERT INTO lc_msgs (league_id, user_id, kind, body, d, at) VALUES (?,?,?,?,?,?)", (lid, uid, kind, body, json.dumps(d) if d else None, A.now())).lastrowid
    c.execute("DELETE FROM lc_msgs WHERE league_id=? AND id <= (SELECT id FROM lc_msgs WHERE league_id=? ORDER BY id DESC LIMIT 1 OFFSET ?)", (lid, lid, KEPT))
    return mid


def spread(c, L, mid, author, title, body, by=None, hold=False):
    """Tell the league about a new message: everyone but its author (and by, who set it off), at most once until they look again."""
    t = time.time()
    for (uid,) in c.execute("""SELECT t.user_id FROM bb_seats t LEFT JOIN lc_seen s ON s.league_id = t.league_id AND s.user_id = t.user_id
                               WHERE t.league_id=? AND t.user_id IS NOT ? AND t.user_id IS NOT ? AND COALESCE(s.told, 0) <= COALESCE(s.last, 0)
                               AND NOT EXISTS (SELECT 1 FROM lc_blocks b WHERE b.user_id = t.user_id AND b.who IS ?)""", (L["id"], author, by, author)).fetchall():
        if t - _eyes.get((L["id"], uid), 0) < LOOKING:
            continue
        c.execute("INSERT INTO lc_seen (league_id, user_id, told) VALUES (?,?,?) ON CONFLICT(league_id, user_id) DO UPDATE SET told=excluded.told", (L["id"], uid, mid))
        league_alerts.tell(c, L, uid, "chat", title, body, "chat", "chat-" + L["code"], 12 * 3600, hold)


def bull(c, L, kind, by=None, quiet=False, **d):
    """The Bull says something: leaguechat.js has the words for each kind. by: who set it off, if anyone, who isn't alerted. quiet: nobody is."""
    mid = post(c, L["id"], None, kind, d=d)
    if kind == "recap":
        spread(c, L, mid, None, f"The Bull's week {d['wk']} recap", f"It's in the {L['name']} chat.", by, hold=by is None)
    elif kind == "grades" and not quiet:
        spread(c, L, mid, None, "The Bull graded your draft", f"See how every team did in {L['name']}.", by, hold=by is None)


def reset(c, lid):
    """The season is starting over, so the Bull's recaps of it go. What people wrote stays."""
    c.execute("DELETE FROM lc_msgs WHERE league_id=? AND user_id IS NULL", (lid,))


# ---------- requests ----------
def enter(h, c, code, write=False):
    """(user, league), for someone with a team in it. write locks the database."""
    u = h.need_named(c)
    if write:
        c.commit()
        c.execute("BEGIN IMMEDIATE")
    L = A.bb_league(c, code)
    if L["kind"] != "full":
        raise A.Bad(404, "No full league has that link. Check it with whoever sent it.")
    if not c.execute("SELECT 1 FROM bb_seats WHERE league_id=? AND user_id=?", (L["id"], u["id"])).fetchone():
        raise A.Bad(403, "The chat is only for people with a team in this league.")
    return u, L


def view(c, L, u, n=PAGE):
    """The newest n messages, newest first: [id, who, team, mine, when, kind, text or facts]."""
    rows = c.execute(f"""SELECT m.id, u.name, t.name, m.user_id IS :uid, m.at, m.kind, m.body, m.d FROM lc_msgs m LEFT JOIN users u ON u.id = m.user_id
                         LEFT JOIN bb_seats s ON s.league_id = m.league_id AND s.user_id = m.user_id LEFT JOIN bb_teams t ON t.id = s.team_id
                         WHERE {MINE} ORDER BY m.id DESC LIMIT :n""", {"lid": L["id"], "uid": u["id"], "n": n + 1}).fetchall()
    out = {"msgs": [[i, who, team, bool(me), at, kind, json.loads(d) if d else body] for i, who, team, me, at, kind, body, d in rows[:n]], "more": len(rows) > n and n < MOST,
           "boss": L["owner"] == u["id"], "blocked": [r[0] for r in c.execute("SELECT u.name FROM lc_blocks b JOIN users u ON u.id = b.who WHERE b.user_id=? ORDER BY u.name", (u["id"],))]}
    return {"key": hashlib.sha256(json.dumps(out).encode()).hexdigest()[:12], **out}


def chat(h, c, q, b):
    """The chat, or just its key when nothing has changed. "look" means it's on a screen somebody can see, which marks it as read."""
    u, L = enter(h, c, q.get("code", ""))
    n = min(MOST, max(PAGE, int(q["n"]))) if q.get("n", "").isdigit() else PAGE
    out = view(c, L, u, n)
    if q.get("look") == "1":
        if len(_eyes) > 20000:
            _eyes.clear()
        _eyes[L["id"], u["id"]] = time.time()
        if unread(c, L["id"], u["id"]):
            seen(c, L["id"], u["id"], c.execute("SELECT MAX(id) FROM lc_msgs WHERE league_id=?", (L["id"],)).fetchone()[0])
            c.commit()
    return {"key": out["key"]} if q.get("key") == out["key"] else out


def tidy(s):
    """A typed message without stray spaces, control characters, or piles of blank lines."""
    s = JUNK.sub("", s.replace("\r\n", "\n").replace("\t", " "))
    return re.sub(r"\n{3,}", "\n\n", "\n".join(re.sub(r" {2,}", " ", x).strip() for x in s.split("\n"))).strip()


def say(h, c, q, b):
    u, L = enter(h, c, b.get("code", ""), write=True)
    A.slow_down(f"chat:{u['id']}", 15)
    text = tidy(b["text"]) if isinstance(b.get("text"), str) else ""
    if not text:
        raise A.Bad(400, "Write something first.")
    if len(text) > LONGEST or text.count("\n") >= LINES:
        raise A.Bad(400, f"Keep it to {LONGEST} characters and {LINES} lines.")
    mid = post(c, L["id"], u["id"], body=text)
    seen(c, L["id"], u["id"], mid)
    line = re.sub(r"\s+", " ", text)
    spread(c, L, mid, u["id"], f"{u['name']} in {L['name']}", line if len(line) <= 140 else line[:139].rstrip() + "…")
    c.commit()
    return view(c, L, u)


def find(c, L, b):
    r = c.execute("SELECT id, user_id, body FROM lc_msgs WHERE id=? AND league_id=?", (b.get("id") if type(b.get("id")) is int else 0, L["id"])).fetchone()
    if not r:
        raise A.Bad(409, "That message is gone.")
    return r


def delete(h, c, q, b):
    """Take back your own message, or as commissioner remove anyone's. The Bull's too."""
    u, L = enter(h, c, b.get("code", ""), write=True)
    mid, author, _ = find(c, L, b)
    if u["id"] not in (author, L["owner"]):
        raise A.Bad(403, "Only the commissioner can delete someone else's message.")
    c.execute("DELETE FROM lc_msgs WHERE id=?", (mid,))
    c.commit()
    return view(c, L, u)


def report(h, c, q, b):
    u, L = enter(h, c, b.get("code", ""), write=True)
    mid, author, body = find(c, L, b)
    if author in (None, u["id"]):
        raise A.Bad(400, "You can report messages from other people.")
    c.execute("INSERT INTO lc_reports (user_id, msg_id, author, body, at) VALUES (?,?,?,?,?) ON CONFLICT DO NOTHING", (u["id"], mid, author, body, A.now()))
    c.commit()
    return view(c, L, u)


def block(h, c, q, b):
    """Stop seeing whoever wrote message "id", in every league, or start again with "off" and their name."""
    u, L = enter(h, c, b.get("code", ""), write=True)
    if b.get("off"):
        c.execute("DELETE FROM lc_blocks WHERE user_id=? AND who=(SELECT id FROM users WHERE name=?)", (u["id"], str(b["off"])))
    else:
        _, author, _ = find(c, L, b)
        if author in (None, u["id"]):
            raise A.Bad(400, "You can block other people.")
        c.execute("INSERT INTO lc_blocks (user_id, who) VALUES (?,?) ON CONFLICT DO NOTHING", (u["id"], author))
    c.commit()
    return view(c, L, u)


# ---------- for fumbull_accounts.py on the command line ----------
def reported(c):
    """[(message id, who wrote it, what it said, how many reported it, whether it's still up)], most reported first."""
    return c.execute("""SELECT r.msg_id, COALESCE(u.name, '-'), r.body, COUNT(*), EXISTS (SELECT 1 FROM lc_msgs m WHERE m.id = r.msg_id) FROM lc_reports r
                        JOIN users u ON u.id = r.author GROUP BY r.msg_id ORDER BY COUNT(*) DESC, r.msg_id""").fetchall()


def settle(c, mid, remove):
    """A reported message has been looked at: remove it, or leave it up. Either way its reports are done, so one that
    stays up shows again for the people who reported it."""
    n = c.execute("DELETE FROM lc_reports WHERE msg_id=?", (mid,)).rowcount
    n += c.execute("DELETE FROM lc_msgs WHERE id=? AND user_id IS NOT NULL", (mid,)).rowcount if remove else 0
    c.commit()
    return n > 0
