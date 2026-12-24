"""League chat for full fantasy leagues: messages between everyone with a team in the league, and the Bull's weekly recap.

Loaded by full_leagues.py; web/leaguechat.js draws it. A is fumbull_accounts.

Only people with a team in the league can read or write, from the lobby on. The Bull's posts have no user_id: "kind" says what they
are and "d" holds the facts, and the page writes the words (a recap is the same one league home shows). bull() posts one.
Report hides a message from whoever reported it and keeps a copy in lc_reports for "fumbull_accounts.py reports". Block hides
someone's messages in every league and stops alerts about them. The author and the commissioner can delete a message.
Anyone can react to a message (REACTS), the Bull's too. A poll is a message with kind "poll": the question is its body and the options
and closing time are in "d". Each team has one vote, which can change until the poll closes; the counts only go to teams that have
voted, or everyone once it's closed, and nobody is told who voted for what. The commissioner can pin a few messages to the top.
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
REACTS = ("👍", "👎", "😂", "🔥", "😬", "💀", "🐂")  # leaguechat.js lists the same ones
PINS, OPTIONS, QUESTION, OPTION, DAYS = 3, 6, 200, 60, (1, 3, 7)  # pins per league; a poll's most options, longest question and option, and days open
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
      CREATE TABLE IF NOT EXISTS lc_reacts (msg_id INTEGER NOT NULL REFERENCES lc_msgs(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                                            emoji TEXT NOT NULL, PRIMARY KEY (msg_id, user_id, emoji));
      CREATE INDEX IF NOT EXISTS lc_reacts_user ON lc_reacts (user_id);
      CREATE TABLE IF NOT EXISTS lc_votes (msg_id INTEGER NOT NULL REFERENCES lc_msgs(id) ON DELETE CASCADE, team_id INTEGER NOT NULL REFERENCES bb_teams(id) ON DELETE CASCADE,
                                           pick INTEGER NOT NULL, PRIMARY KEY (msg_id, team_id));
      CREATE INDEX IF NOT EXISTS lc_votes_team ON lc_votes (team_id);
      CREATE TABLE IF NOT EXISTS lc_pins (msg_id INTEGER PRIMARY KEY REFERENCES lc_msgs(id) ON DELETE CASCADE,
                                          league_id INTEGER NOT NULL REFERENCES bb_leagues(id) ON DELETE CASCADE, at INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS lc_pins_league ON lc_pins (league_id);
    """)


def use(server):
    global A
    A = server
    A.ROUTES.update({("GET", "full/chat"): chat, ("POST", "full/chat-say"): say, ("POST", "full/chat-delete"): delete,
                     ("POST", "full/chat-report"): report, ("POST", "full/chat-block"): block,
                     ("POST", "full/chat-react"): react, ("POST", "full/chat-poll"): poll, ("POST", "full/chat-vote"): vote,
                     ("POST", "full/chat-close"): close, ("POST", "full/chat-pin"): pin})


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
    c.execute("""DELETE FROM lc_msgs WHERE league_id=? AND id <= (SELECT id FROM lc_msgs WHERE league_id=? ORDER BY id DESC LIMIT 1 OFFSET ?)
                 AND id NOT IN (SELECT msg_id FROM lc_pins)""", (lid, lid, KEPT))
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
def team_of(c, L, uid):
    """The id of the team this person runs or co-manages in the league, or None."""
    r = c.execute("SELECT team_id FROM bb_seats WHERE league_id=? AND user_id=?", (L["id"], uid)).fetchone()
    return r[0] if r else None


def enter(h, c, code, write=False):
    """(user, league), for someone with a team in it. write locks the database."""
    u = h.need_named(c)
    if write:
        c.commit()
        c.execute("BEGIN IMMEDIATE")
    L = A.bb_league(c, code)
    if L["kind"] != "full":
        raise A.Bad(404, "No full league has that link. Check it with whoever sent it.")
    if not team_of(c, L, u["id"]):
        raise A.Bad(403, "The chat is only for people with a team in this league.")
    return u, L


def size(q):
    """How many messages the page shows, from what it sent."""
    return min(MOST, max(PAGE, A.whole(q.get("n"))))


def reactions(c, ids, uid):
    """{message id: [[emoji, how many, whether you're one of them, up to 12 names]]}, without people you blocked."""
    got = {}
    for i, e, who, me in c.execute(f"""SELECT r.msg_id, r.emoji, u.name, r.user_id = ? FROM lc_reacts r JOIN users u ON u.id = r.user_id
                                       WHERE r.msg_id IN ({','.join('?' * len(ids))}) AND r.user_id NOT IN (SELECT who FROM lc_blocks WHERE user_id=?)
                                       ORDER BY r.rowid""", (uid, *ids, uid)):
        got.setdefault(i, {}).setdefault(e, []).append((who, me))
    return {i: [[e, len(x[e]), any(me for _, me in x[e]), [who for who, _ in x[e][:12]]] for e in REACTS if e in x] for i, x in got.items()}


def polls(c, rows, tid):
    """{message id: what the page shows for that poll}, for rows of (id, question, facts)."""
    votes = {}
    for i, t, k in c.execute(f"SELECT msg_id, team_id, pick FROM lc_votes WHERE msg_id IN ({','.join('?' * len(rows))})", [r[0] for r in rows]):
        votes.setdefault(i, {})[t] = k
    out = {}
    for i, ask, d in rows:
        v = votes.get(i, {})
        done = d["end"] <= A.now()
        out[i] = {"q": ask, "opts": d["opts"], "end": d["end"], "done": done, "votes": len(v), "mine": v.get(tid),
                  "n": [sum(k == x for x in v.values()) for k in range(len(d["opts"]))] if done or tid in v else None}
    return out


def view(c, L, u, n=PAGE):
    """The newest n messages, newest first: [id, who, team, mine, when, kind, text or facts, reactions]. Pinned ones come separately too."""
    pick = f"""SELECT m.id, u.name, t.name, m.user_id IS :uid, m.at, m.kind, m.body, m.d FROM lc_msgs m LEFT JOIN users u ON u.id = m.user_id
                         LEFT JOIN bb_seats s ON s.league_id = m.league_id AND s.user_id = m.user_id LEFT JOIN bb_teams t ON t.id = s.team_id
                WHERE {MINE}"""
    at = {"lid": L["id"], "uid": u["id"], "n": n + 1}
    rows = c.execute(pick + " ORDER BY m.id DESC LIMIT :n", at).fetchall()
    pins = c.execute(pick + " AND m.id IN (SELECT msg_id FROM lc_pins WHERE league_id=:lid) ORDER BY (SELECT p.at FROM lc_pins p WHERE p.msg_id = m.id) DESC, m.id DESC", at).fetchall()
    both = {r[0]: r for r in rows[:n] + pins}
    rx = reactions(c, list(both), u["id"])
    asked = polls(c, [(r[0], r[6], json.loads(r[7])) for r in both.values() if r[5] == "poll"], team_of(c, L, u["id"]))
    draw = lambda i, who, team, me, at, kind, body, d: [i, who, team, bool(me), at, kind, asked[i] if kind == "poll" else json.loads(d) if d else body, rx.get(i, [])]
    out = {"msgs": [draw(*r) for r in rows[:n]], "more": len(rows) > n and n < MOST, "pins": [draw(*r) for r in pins],
           "boss": L["owner"] == u["id"], "blocked": [r[0] for r in c.execute("SELECT u.name FROM lc_blocks b JOIN users u ON u.id = b.who WHERE b.user_id=? ORDER BY u.name", (u["id"],))]}
    return {"key": hashlib.sha256(json.dumps(out).encode()).hexdigest()[:12], **out}


def chat(h, c, q, b):
    """The chat, or just its key when nothing has changed. "look" means it's on a screen somebody can see, which marks it as read."""
    u, L = enter(h, c, q.get("code", ""))
    out = view(c, L, u, size(q))
    if q.get("look") == "1":
        if len(_eyes) > 20000:
            _eyes.clear()
        _eyes[L["id"], u["id"]] = time.time()
        # The message behind the last alert may have been deleted. Looking still counts, or the next alert would never come
        told = c.execute("SELECT told FROM lc_seen WHERE league_id=? AND user_id=? AND told > last", (L["id"], u["id"])).fetchone()
        if told or unread(c, L["id"], u["id"]):
            newest = c.execute("SELECT MAX(id) FROM lc_msgs WHERE league_id=?", (L["id"],)).fetchone()[0]
            seen(c, L["id"], u["id"], max(newest or 0, told[0] if told else 0))
            c.commit()
    return {"key": out["key"]} if q.get("key") == out["key"] else out


def tidy(s):
    """A typed message without stray spaces, control characters, or piles of blank lines."""
    s = JUNK.sub("", s.replace("\r\n", "\n").replace("\t", " "))
    return re.sub(r"\n{3,}", "\n\n", "\n".join(re.sub(r" {2,}", " ", x).strip() for x in s.split("\n"))).strip()


def tell(c, L, u, mid, text):
    """Your message is up: it's read as far as you're concerned, and the rest of the league hears about it."""
    seen(c, L["id"], u["id"], mid)
    line = re.sub(r"\s+", " ", text)
    spread(c, L, mid, u["id"], f"{u['name']} in {L['name']}", line if len(line) <= 140 else line[:139].rstrip() + "…")


def say(h, c, q, b):
    u, L = enter(h, c, b.get("code", ""), write=True)
    A.slow_down(f"chat:{u['id']}", 15)
    text = tidy(b["text"]) if isinstance(b.get("text"), str) else ""
    if not text:
        raise A.Bad(400, "Write something first.")
    if len(text) > LONGEST or text.count("\n") >= LINES:
        raise A.Bad(400, f"Keep it to {LONGEST} characters and {LINES} lines.")
    tell(c, L, u, post(c, L["id"], u["id"], body=text), text)
    c.commit()
    return view(c, L, u, size(b))


def poll(h, c, q, b):
    """Ask the league something: a question "q", a few options "opts", and how many "days" it stays open."""
    u, L = enter(h, c, b.get("code", ""), write=True)
    A.slow_down(f"chat:{u['id']}", 15)
    line = lambda s: re.sub(r"\s+", " ", tidy(s)).strip() if isinstance(s, str) else ""
    ask, opts = line(b.get("q")), [x for x in map(line, b["opts"][:20]) if x] if isinstance(b.get("opts"), list) else []
    if not ask:
        raise A.Bad(400, "Write a question first.")
    if len(ask) > QUESTION or any(len(x) > OPTION for x in opts):
        raise A.Bad(400, f"Keep the question to {QUESTION} characters and each option to {OPTION}.")
    if not 2 <= len(opts) <= OPTIONS or len({x.casefold() for x in opts}) < len(opts):
        raise A.Bad(400, f"Give 2 to {OPTIONS} options, each one different.")
    if type(b.get("days")) is not int or b["days"] not in DAYS:
        raise A.Bad(400, "Pick how long the poll stays open.")
    tell(c, L, u, post(c, L["id"], u["id"], "poll", ask, {"opts": opts, "end": A.now() + b["days"] * 86400}), "Poll: " + ask)
    c.commit()
    return view(c, L, u, size(b))


def find(c, L, b):
    r = c.execute("SELECT id, user_id, body FROM lc_msgs WHERE id=? AND league_id=?", (b.get("id") if type(b.get("id")) is int else 0, L["id"])).fetchone()
    if not r:
        raise A.Bad(409, "That message is gone.")
    return r


def open_poll(c, L, b):
    """(message id, who asked, facts) for a poll that's still taking votes."""
    mid, author, _ = find(c, L, b)
    kind, d = c.execute("SELECT kind, d FROM lc_msgs WHERE id=?", (mid,)).fetchone()
    if kind != "poll":
        raise A.Bad(400, "That isn't a poll.")
    d = json.loads(d)
    if d["end"] <= A.now():
        raise A.Bad(409, "That poll is closed.")
    return mid, author, d


def react(h, c, q, b):
    """Add a reaction to a message, or take it back with "off"."""
    u, L = enter(h, c, b.get("code", ""), write=True)
    A.slow_down(f"react:{u['id']}", 60)
    mid = find(c, L, b)[0]
    if b.get("k") not in REACTS:
        raise A.Bad(400, "Pick one of the reactions.")
    if b.get("off"):
        c.execute("DELETE FROM lc_reacts WHERE msg_id=? AND user_id=? AND emoji=?", (mid, u["id"], b["k"]))
    else:
        c.execute("INSERT INTO lc_reacts (msg_id, user_id, emoji) VALUES (?,?,?) ON CONFLICT DO NOTHING", (mid, u["id"], b["k"]))
    c.commit()
    return view(c, L, u, size(b))


def vote(h, c, q, b):
    """Your team's vote, or a change of mind."""
    u, L = enter(h, c, b.get("code", ""), write=True)
    A.slow_down(f"react:{u['id']}", 60)
    mid, _, d = open_poll(c, L, b)
    if type(b.get("k")) is not int or not 0 <= b["k"] < len(d["opts"]):
        raise A.Bad(400, "Pick one of the options.")
    c.execute("INSERT INTO lc_votes (msg_id, team_id, pick) VALUES (?,?,?) ON CONFLICT(msg_id, team_id) DO UPDATE SET pick=excluded.pick", (mid, team_of(c, L, u["id"]), b["k"]))
    c.commit()
    return view(c, L, u, size(b))


def close(h, c, q, b):
    """End a poll early: whoever asked, or the commissioner."""
    u, L = enter(h, c, b.get("code", ""), write=True)
    mid, author, d = open_poll(c, L, b)
    if u["id"] not in (author, L["owner"]):
        raise A.Bad(403, "Only the commissioner can close someone else's poll.")
    c.execute("UPDATE lc_msgs SET d=? WHERE id=?", (json.dumps({**d, "end": A.now()}), mid))
    c.commit()
    return view(c, L, u, size(b))


def pin(h, c, q, b):
    """The commissioner keeps a message at the top of the chat, or takes it down with "off"."""
    u, L = enter(h, c, b.get("code", ""), write=True)
    mid = find(c, L, b)[0]
    if u["id"] != L["owner"]:
        raise A.Bad(403, "Only the commissioner can pin a message.")
    if b.get("off"):
        c.execute("DELETE FROM lc_pins WHERE msg_id=?", (mid,))
    elif c.execute("SELECT COUNT(*) FROM lc_pins WHERE league_id=? AND msg_id<>?", (L["id"], mid)).fetchone()[0] >= PINS:
        raise A.Bad(400, f"You can pin {PINS} messages. Unpin one first.")
    else:
        c.execute("INSERT INTO lc_pins (msg_id, league_id, at) VALUES (?,?,?) ON CONFLICT DO NOTHING", (mid, L["id"], A.now()))
    c.commit()
    return view(c, L, u, size(b))


def delete(h, c, q, b):
    """Take back your own message, or as commissioner remove anyone's. The Bull's too."""
    u, L = enter(h, c, b.get("code", ""), write=True)
    mid, author, _ = find(c, L, b)
    if u["id"] not in (author, L["owner"]):
        raise A.Bad(403, "Only the commissioner can delete someone else's message.")
    c.execute("DELETE FROM lc_msgs WHERE id=?", (mid,))
    c.commit()
    return view(c, L, u, size(b))


def report(h, c, q, b):
    u, L = enter(h, c, b.get("code", ""), write=True)
    mid, author, body = find(c, L, b)
    if author in (None, u["id"]):
        raise A.Bad(400, "You can report messages from other people.")
    kind, d = c.execute("SELECT kind, d FROM lc_msgs WHERE id=?", (mid,)).fetchone()
    if kind == "poll":
        body = f"Poll: {body} ({' / '.join(json.loads(d)['opts'])})"
    c.execute("INSERT INTO lc_reports (user_id, msg_id, author, body, at) VALUES (?,?,?,?,?) ON CONFLICT DO NOTHING", (u["id"], mid, author, body, A.now()))
    c.commit()
    return view(c, L, u, size(b))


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
    return view(c, L, u, size(b))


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
