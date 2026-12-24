"""Send feedback: a short note from someone signed in, from the button at the top of the league pages (web/feedback.js).

Loaded by fumbull_accounts.py (A here). A note is kept in fb_notes until it's marked done or its writer deletes their account:
what they wrote, the page they were on, and what they were using. Read them with "fumbull_accounts.py feedback", and clear one with
"feedback-done ID". If FEEDBACK_TO is set (setup-accounts.sh asks), each one is emailed there too. The writer's address is only
shown, and only set as the email's reply address, when they ticked the box that asks for an answer.
"""
import html
import json
import re
import threading

A = None  # fumbull_accounts, set by use()
KINDS = {"bug": "Problem", "idea": "Idea", "other": "Note"}
LONGEST, LINES, DAILY, MAILS = 1000, 40, 20, 50  # characters and lines in a note, notes a person can send in a day, and emails in a day
PAGE = re.compile(r"#[A-Za-z0-9_-]{0,60}")
JUNK = re.compile("[\x00-\x08\x0b-\x1f\x7f-\x9f\u200b\u200e\u200f\u2028-\u202e\u2060-\u2069\ufeff]")


def tables(c):
    c.executescript("""
      CREATE TABLE IF NOT EXISTS fb_notes (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                                           kind TEXT NOT NULL, body TEXT NOT NULL, page TEXT NOT NULL, info TEXT NOT NULL, reply INTEGER NOT NULL,
                                           at INTEGER NOT NULL, done INTEGER NOT NULL DEFAULT 0);
      CREATE INDEX IF NOT EXISTS fb_notes_user ON fb_notes (user_id, at);
    """)


def use(server):
    global A
    A = server
    A.ROUTES[("POST", "feedback")] = send


def line(s, n):
    """One line of text from the browser, at most n characters."""
    return re.sub(r"\s+", " ", JUNK.sub("", s)).strip()[:n] if isinstance(s, str) else ""


def send(h, c, q, b):
    u = h.need_user(c)
    A.slow_down(f"feedback:{u['id']}", 5)
    text = JUNK.sub("", b["text"].replace("\r\n", "\n")).strip() if isinstance(b.get("text"), str) else ""
    if not text:
        raise A.Bad(400, "Write something first.")
    if len(text) > LONGEST or text.count("\n") >= LINES:
        raise A.Bad(400, f"Keep it to {LONGEST:,} characters and {LINES} lines.")
    if not isinstance(b.get("kind"), str) or b["kind"] not in KINDS:
        raise A.Bad(400, "Pick what kind of feedback it is.")
    t = A.now()
    c.commit()
    c.execute("BEGIN IMMEDIATE")
    if c.execute("SELECT COUNT(*) FROM fb_notes WHERE user_id=? AND at>?", (u["id"], t - 86400)).fetchone()[0] >= DAILY:
        raise A.Bad(429, "That's a lot of feedback for one day, thank you! Send the rest tomorrow.")
    page = b.get("page") if isinstance(b.get("page"), str) and PAGE.fullmatch(b["page"]) else ""
    page = re.sub(r"(-co)[A-Za-z0-9]{12}$", r"\1", page)  # never a co-manager invite's key
    info = {"app": line(b.get("app"), 40), "screen": line(b.get("screen"), 20), "error": line(b.get("error"), 200), "browser": line(h.headers.get("User-Agent"), 250)}
    nid = c.execute("INSERT INTO fb_notes (user_id, kind, body, page, info, reply, at) VALUES (?,?,?,?,?,?,?)",
                    (u["id"], b["kind"], text, page, json.dumps(info, ensure_ascii=False), int(b.get("reply") is True), t)).lastrowid
    today = c.execute("SELECT COUNT(*) FROM fb_notes WHERE at>?", (t - 86400,)).fetchone()[0]
    c.commit()
    if A.FEEDBACK_TO and today <= MAILS:
        threading.Thread(target=mail, args=(notes(c, nid)[0],), daemon=True).start()  # nobody waits for the email
    return {"ok": True}


def notes(c, nid=None):
    """The notes that aren't done yet, oldest first, or just one. "email" is only there when they asked for an answer."""
    keys = ("id", "kind", "body", "page", "info", "at", "name", "email")
    return [{**x, "info": json.loads(x["info"])} for x in (dict(zip(keys, r)) for r in c.execute(
        f"""SELECT n.id, n.kind, n.body, n.page, n.info, n.at, COALESCE(u.name, 'someone with no name yet'), CASE WHEN n.reply THEN u.email END
            FROM fb_notes n JOIN users u ON u.id = n.user_id WHERE {'n.id=?' if nid else 'n.done=0'} ORDER BY n.id""", (nid,) if nid else ()))]


def words(x):
    """A note as plain text, for the email and the command line."""
    i = x["info"]
    return "\n".join([f"{KINDS[x['kind']]} from {x['name']}, #{x['id']}", "", x["body"], "", *(f"{k}: {v}" for k, v in (
        ("Page", A.SITE + "/" + x["page"] if x["page"] else ""), ("Using", i["app"]), ("Screen", i["screen"]), ("Browser", i["browser"]),
        ("Last error", i["error"]), ("Wants an answer at", x["email"])) if v)])


def mail(x):
    text = words(x)
    body = f'<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#17242a;white-space:pre-wrap">{html.escape(text)}</div>'
    A.send_mail(A.FEEDBACK_TO, f"Fumbull feedback: {KINDS[x['kind']].lower()} from {x['name']}", text, body, x["email"])


def finish(c, nid):
    """Mark a note as dealt with."""
    n = c.execute("UPDATE fb_notes SET done=1 WHERE id=? AND done=0", (nid,)).rowcount
    c.commit()
    return n > 0
