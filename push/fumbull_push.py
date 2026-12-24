#!/usr/bin/env python3
"""Phone push alerts for fumbull.com (Web Push, free, no third-party service).

Three commands, all run on the droplet (deploy/setup-push.sh sets them up):

  keys PATH   make a VAPID key pair; the private key goes to PATH (kept on the server only)
  serve       a small API on 127.0.0.1:8797 (or the port in FUMBULL_PUSH_PORT) that Caddy exposes at https://fumbull.com/push/
                GET  /push/key          the public VAPID key the browser subscribes with, and the alerts this server knows
                POST /push/subscribe    {"sub": PushSubscription, "players": [ids], "fmt": "ppr"|"half"|"std",
                                         "digest": true|false, "team": "BUF"|"",
                                         "kinds": [alerts switched on, see KINDS], "app": true in the apps while they leave ESPN out (SOURCES in web/appmode.js),
                                         "cfteam": college team id or 0,
                                         "done": ["p2026-17" picks made for the week, "d8" a daily game finished]}
                POST /push/unsubscribe  {"endpoint": "..."}
                POST /push/test         {"endpoint": "..."} sends one test alert
              And one that Caddy doesn't expose, for the accounts server on the same machine:
                POST /send              {"kind": "turn", "endpoints": [...], "msg": {...}, "ttl": seconds} with the X-Fumbull-Key
                                        header (inner_key). Sends to the devices that have that alert switched on, and answers
                                        {"sent": n, "gone": [endpoints that aren't subscribed any more]}
  notify      looks at web/data (players.json, live.json) and sends alerts for followed players:
                injury status changes, big games (final, from nflverse) and big games in progress
                (live box scores, BALLDONTLIE ALL-STAR plan). Run every minute by a systemd timer.
                Game alerts (game_alerts below) come from the schedule and live.json: kickoff reminders, scores,
                and finals for My team (NFL and college), and close finishes, scorigami, pick'em, and daily
                game reminders for everyone who switched them on. Roster news comes from news.json (roster_news).
                Also sends the weekly digest (opt-in) once a week is complete in meta.json, between
                8 AM and 9 PM Eastern: top scorers among followed players and My team's result.

Settings (environment): FUMBULL_PUSH_KEY (private key path), FUMBULL_PUSH_DB (SQLite path),
FUMBULL_DATA (web/data folder). Subscriptions are only the browser's push endpoint and keys plus the
followed player ids, scoring, My teams, which alerts are on, and whether this week's
picks and today's daily game are done; no names, emails, or account ids. Which account a device belongs to is
only in the accounts database (push_devices), for alerts about someone's own leagues.
"""
import base64
import hashlib
import hmac
import json
import os
import re
import sqlite3
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.environ.get("FUMBULL_DATA", os.path.join(ROOT, "web", "data"))
KEY = os.environ.get("FUMBULL_PUSH_KEY", "/etc/fumbull/push-vapid.pem")
DB = os.environ.get("FUMBULL_PUSH_DB", "/var/lib/fumbull-push/push.db")
SITE = "https://fumbull.com"
PORT = int(os.environ.get("FUMBULL_PUSH_PORT", "8797"))
# Only real browser push services, so the server never sends requests anywhere else.
PUSH_HOSTS = re.compile(r"^(fcm\.googleapis\.com|android\.googleapis\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com"
                        r"|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)$")
PID = re.compile(r"^[0-9A-Za-z-]{3,20}$")
MAX_PLAYERS, MAX_SUBS, MAX_BODY, MAX_SEND = 200, 100000, 8192, 32768
# The alerts on the notifications page (web/push.js). The weekly digest has its own column. Subscriptions from before
# the page existed have no list, and get DEFAULT_KINDS.
KINDS = ("inj", "big", "news", "ko", "score", "final", "cko", "cfinal", "close", "scorigami", "pickem", "daily", "turn",
         "chat", "trade", "waiver", "lineup", "matchup", "draftday", "watch")  # these and "turn" come from the accounts server, through /send
DEFAULT_KINDS = "inj big"
FMTS = {"ppr": 1.0, "half": 0.5, "std": 0.0}
FMT_NAME = {"ppr": "PPR", "half": "half PPR", "std": "standard"}


def log(*a):
    print(*a, file=sys.stderr, flush=True)


# ---------- storage ----------
def db(migrate=False):
    os.makedirs(os.path.dirname(DB), exist_ok=True)
    c = sqlite3.connect(DB, timeout=10)
    c.execute("PRAGMA journal_mode=WAL")
    c.executescript("""
      CREATE TABLE IF NOT EXISTS subs (endpoint TEXT PRIMARY KEY, p256dh TEXT, auth TEXT, players TEXT, fmt TEXT,
                                       created INTEGER, updated INTEGER);
      CREATE TABLE IF NOT EXISTS state (k TEXT PRIMARY KEY, v TEXT);
    """)
    # Weekly digest and notification switch columns. Only the API server adds them (at start), because an older API process still
    # running would otherwise break on the wider table; the digest waits until they exist.
    for col in ("digest INTEGER DEFAULT 0", "team TEXT DEFAULT ''", "kinds TEXT", "cfteam INTEGER DEFAULT 0", "done TEXT DEFAULT ''") if migrate else ():
        try:
            c.execute("ALTER TABLE subs ADD COLUMN " + col)
        except sqlite3.OperationalError:
            pass
    return c


# ---------- keys and sending ----------
def b64u(b):
    return base64.urlsafe_b64encode(b).rstrip(b"=").decode()


def make_keys(path):
    from cryptography.hazmat.primitives import serialization
    from cryptography.hazmat.primitives.asymmetric import ec
    if os.path.exists(path):
        print(f"{path} already exists, keeping it.")
        return
    k = ec.generate_private_key(ec.SECP256R1())
    old = os.umask(0o077)
    try:
        with open(path, "wb") as f:
            f.write(k.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()))
    finally:
        os.umask(old)
    print(f"Made a new key pair in {path}.")


def public_key():
    from cryptography.hazmat.primitives import serialization
    with open(KEY, "rb") as f:
        k = serialization.load_pem_private_key(f.read(), None)
    return b64u(k.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint))


def inner_key():
    """What the accounts server has to send with /send. Both servers work it out from the private key file, which only root
    and the fumbull user can read, so there's nothing else to set up. The same as push_key() in accounts/fumbull_accounts.py."""
    with open(KEY, "rb") as f:
        return hashlib.sha256(b"fumbull-send:" + f.read()).hexdigest()


def send(c, row, msg, ttl=6 * 3600, urgent=False):
    """Send one alert. ttl: how long the push service keeps trying, in seconds. urgent wakes a sleeping phone.
    Returns False (and forgets the subscription) when the browser has unsubscribed."""
    from pywebpush import webpush, WebPushException
    endpoint, p256dh, auth = row[0], row[1], row[2]
    try:
        webpush({"endpoint": endpoint, "keys": {"p256dh": p256dh, "auth": auth}}, json.dumps(msg),
                vapid_private_key=KEY, vapid_claims={"sub": SITE}, ttl=ttl, timeout=10,
                headers={"Urgency": "high"} if urgent else None)
        return True
    except WebPushException as e:
        code = getattr(e.response, "status_code", None)
        if code in (404, 410):
            c.execute("DELETE FROM subs WHERE endpoint=?", (endpoint,))
            c.commit()
            return False
        log("push failed", code, str(e)[:200])
    except Exception as e:  # network trouble: try again next time something happens
        log("push error", str(e)[:200])
    return True


# ---------- API ----------
HITS, HITS_LOCK = {}, threading.Lock()


def limited(ip, per_min=30):
    now = time.time()
    with HITS_LOCK:
        h = [t for t in HITS.get(ip, []) if now - t < 60]
        h.append(now)
        HITS[ip] = h
        if len(HITS) > 5000:
            HITS.clear()
        return len(h) > per_min


class API(BaseHTTPRequestHandler):
    server_version = "fumbull-push"

    def log_message(self, *a):
        pass

    def reply(self, code, obj):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def ip(self):
        return (self.headers.get("X-Forwarded-For") or self.client_address[0]).split(",")[0].strip()

    def do_GET(self):
        if self.path == "/push/key":
            return self.reply(200, {"key": self.server.pub, "kinds": KINDS})
        self.reply(404, {"error": "not found"})

    def do_POST(self):
        inner = self.path == "/send"
        if inner and not hmac.compare_digest((self.headers.get("X-Fumbull-Key") or "").encode(), self.server.inner.encode()):
            return self.reply(404, {"error": "not found"})
        if not inner and limited(self.ip()):
            return self.reply(429, {"error": "slow down"})
        n = int(self.headers.get("Content-Length") or 0)
        if n <= 0 or n > (MAX_SEND if inner else MAX_BODY):
            return self.reply(400, {"error": "bad body"})
        try:
            data = json.loads(self.rfile.read(n))
            assert isinstance(data, dict)
        except Exception:
            return self.reply(400, {"error": "bad json"})
        c = db()
        try:
            if inner:
                return self.send_to(c, data)
            if self.path == "/push/subscribe":
                return self.subscribe(c, data)
            if self.path == "/push/unsubscribe":
                c.execute("DELETE FROM subs WHERE endpoint=?", (str(data.get("endpoint", "")),))
                c.commit()
                return self.reply(200, {"ok": True})
            if self.path == "/push/test":
                if limited("test:" + self.ip(), 3):
                    return self.reply(429, {"error": "slow down"})
                row = c.execute("SELECT endpoint,p256dh,auth FROM subs WHERE endpoint=?", (str(data.get("endpoint", "")),)).fetchone()
                if not row:
                    return self.reply(404, {"error": "not subscribed"})
                ok = send(c, row, {"title": "Fumbull test alert 🐂", "body": "Phone alerts work on this device.", "url": SITE + "/#notifications", "tag": "test"})
                return self.reply(200 if ok else 410, {"ok": ok})
            self.reply(404, {"error": "not found"})
        finally:
            c.close()

    def send_to(self, c, data):
        sent, gone = 0, []
        for ep in data["endpoints"]:
            row = c.execute("SELECT endpoint,p256dh,auth,kinds FROM subs WHERE endpoint=?", (ep,)).fetchone()
            if row and data["kind"] not in kinds_of(row[3]):
                continue
            if row and send(c, row, data["msg"], max(0, int(data["ttl"])), urgent=True):
                sent += 1
            else:
                gone.append(ep)
        self.reply(200, {"sent": sent, "gone": gone})

    def subscribe(self, c, data):
        sub = data.get("sub") or {}
        endpoint = str(sub.get("endpoint", ""))
        keys = sub.get("keys") or {}
        u = urlparse(endpoint)
        if u.scheme != "https" or not PUSH_HOSTS.match(u.hostname or "") or len(endpoint) > 1000:
            return self.reply(400, {"error": "unknown push service"})
        p256dh, auth = str(keys.get("p256dh", "")), str(keys.get("auth", ""))
        if not re.fullmatch(r"[A-Za-z0-9_-]{80,100}={0,2}", p256dh) or not re.fullmatch(r"[A-Za-z0-9_-]{16,30}={0,2}", auth):
            return self.reply(400, {"error": "bad keys"})
        players = [p for p in data.get("players", []) if isinstance(p, str) and PID.match(p)][:MAX_PLAYERS]
        fmt = data.get("fmt") if data.get("fmt") in FMTS else "ppr"
        digest = 1 if data.get("digest") is True else 0
        team = data.get("team") if isinstance(data.get("team"), str) and re.fullmatch(r"[A-Z]{2,3}", data.get("team")) else ""
        kinds = None  # a page from before the notifications page doesn't send any: keep what's saved
        if isinstance(data.get("kinds"), list):
            kinds = " ".join([k for k in KINDS if k in data["kinds"]] + (["app"] if data.get("app") is True else []))
        cfteam = data.get("cfteam") if type(data.get("cfteam")) is int and 0 < data["cfteam"] < 10**7 else 0
        done = data.get("done") if isinstance(data.get("done"), list) else []
        done = " ".join(d for d in done[:4] if isinstance(d, str) and re.fullmatch(r"p\d{4}-\d{1,2}|d\d{1,5}", d))
        now = int(time.time())
        new = not c.execute("SELECT 1 FROM subs WHERE endpoint=?", (endpoint,)).fetchone()
        if new and c.execute("SELECT COUNT(*) FROM subs").fetchone()[0] >= MAX_SUBS:
            return self.reply(503, {"error": "full"})
        c.execute("""INSERT INTO subs (endpoint,p256dh,auth,players,fmt,created,updated,digest,team,kinds,cfteam,done) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
                     ON CONFLICT(endpoint) DO UPDATE SET p256dh=excluded.p256dh, auth=excluded.auth, players=excluded.players,
                     fmt=excluded.fmt, updated=excluded.updated, digest=excluded.digest, team=excluded.team,
                     kinds=COALESCE(excluded.kinds, kinds), cfteam=excluded.cfteam, done=excluded.done""",
                  (endpoint, p256dh, auth, json.dumps(players), fmt, now, now, digest, team, kinds, cfteam, done))
        c.commit()
        if new:
            send(c, (endpoint, p256dh, auth), {"title": "Phone alerts are on 🐂", "body": "Pick which alerts you get on the notifications page.", "url": SITE + "/#notifications", "tag": "welcome"})
        self.reply(200, {"ok": True, "players": len(players)})


def serve():
    srv = ThreadingHTTPServer(("127.0.0.1", PORT), API)
    srv.pub, srv.inner = public_key(), inner_key()
    db(migrate=True).close()
    log(f"fumbull-push listening on 127.0.0.1:{PORT}")
    srv.serve_forever()


# ---------- alerts ----------
def load(name):
    try:
        with open(os.path.join(DATA, name)) as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


def has_col(c, col):
    return col in [r[1] for r in c.execute("PRAGMA table_info(subs)")]


def kinds_of(v):
    return (DEFAULT_KINDS if v is None else v).split()


def inj_label(p, next_week):
    """Like injState() in web/app.js, but only what's worth a phone buzz: a game status
    (Out, Doubtful, Questionable, IR...) or missing practice in the current game week."""
    i = p.get("inj")
    if not i:
        return "", ""
    if i.get("status"):
        return i["status"], i.get("injury") or ""
    prac = i.get("practice") or ""
    if re.search("did not", prac, re.I) and i.get("week", 0) >= next_week:
        return "DNP", i.get("injury") or ""
    return "", ""


def wk_pts(w, fmt):
    return w.get({"ppr": "ppr", "half": "half", "std": "std"}[fmt]) or 0


def live_pts(s, fmt):
    v = lambda k: s.get(k) or 0
    return (v("pyd") * 0.04 + v("ptd") * 4 - v("int") * 2 + (v("ryd") + v("reyd")) * 0.1
            + (v("rtd") + v("retd") + v("krtd") + v("prtd")) * 6 + v("rec") * FMTS[fmt] - v("fl") * 2)


def events(c, meta, players, live):
    """Yields (player id, key, message builder) for anything new. Remembers what it has seen in the state table.
    On the very first run it only records the current state, so nobody gets a pile of old news."""
    st = dict(c.execute("SELECT k, v FROM state").fetchall())
    first = not st
    nxt = meta.get("nextWeek", 0) if meta else 0
    out, put = [], {}
    season = str((meta or {}).get("season") or "")
    if season and st.get("season") != season:
        if "season" in st:  # weeks count from 1 again, so what went out last season can't hold back this season's alerts
            c.execute("UPDATE state SET v='0' WHERE k LIKE 'wk:%'")
            c.execute("DELETE FROM state WHERE k LIKE 'live:%'")
            st = {k: "0" if k.startswith("wk:") else v for k, v in st.items() if not k.startswith("live:")}
        put["season"] = season
    for p in players:
        pid, name = p["id"], p["name"]
        url = f"{SITE}/#p-{pid}"
        label, note = inj_label(p, nxt)
        k = "inj:" + pid
        if k not in st:
            put[k] = label
        elif st[k] != label:
            put[k] = label
            if label:
                what = "Did not practice" if label == "DNP" else label
                body = f"{note + '. ' if note else ''}{'Was ' + st[k] + '.' if st[k] and st[k] != 'DNP' else ''}".strip()
                out.append((pid, k + ":" + label, lambda fmt, name=name, what=what, body=body, url=url, pid=pid:
                            {"title": f"{name}: {what}", "body": body or "New on the injury report.", "url": url, "tag": "inj-" + pid}))
            elif st[k] != "DNP":  # a practice-only note dropping off isn't news
                out.append((pid, k + ":clear", lambda fmt, name=name, url=url, pid=pid:
                            {"title": f"{name} is off the injury report", "body": "No game status now.", "url": url, "tag": "inj-" + pid}))
        wks = p.get("wk") or []
        last = max((w["wk"] for w in wks), default=0)
        k = "wk:" + pid
        if k not in st:
            put[k] = str(last)
            continue
        seen = int(st[k] or 0)
        for w in wks:
            if w["wk"] <= seen:
                continue
            def big(fmt, w=w, name=name, url=url, wks=wks, pid=pid):
                ppg = sum(wk_pts(x, fmt) for x in wks) / max(1, len(wks))
                x = wk_pts(w, fmt)
                if x < max(10, ppg * 1.5):
                    return None
                return {"title": f"Big game for {name} 🔥", "body": f"{x:.1f} {FMT_NAME[fmt]} points vs {w.get('opp', '')} in week {w['wk']}, against a {ppg:.1f} average.", "url": url, "tag": f"big-{pid}-{w['wk']}"}
            # skip if a live alert already went out for this week
            if f"live:{pid}:{w['wk']}" not in st:
                out.append((pid, f"big:{pid}:{w['wk']}", big))
        if last > seen:
            put[k] = str(last)
    by_id = {p["id"]: p for p in players}
    for gid, g in ((live or {}).get("games") or {}).items():
        if g.get("st") != "in_progress":
            continue
        wk = (live or {}).get("week", 0)
        for r in g.get("box") or []:
            pid = r.get("id")
            if not pid or pid not in by_id:
                continue
            k = f"live:{pid}:{wk}"
            if k in st or k in put:
                continue
            p = by_id[pid]

            def hot(fmt, r=r, p=p, g=g, gid=gid, pid=pid):
                x = live_pts(r.get("s") or {}, fmt)
                wks = p.get("wk") or []
                ppg = sum(wk_pts(w, fmt) for w in wks) / max(1, len(wks))
                if x < max(20, ppg * 1.5):
                    return None
                return {"title": f"{p['name']} is having a big game 🔥", "body": f"{x:.1f} {FMT_NAME[fmt]} points so far. {g.get('status') or ''}".strip(), "url": f"{SITE}/#g-{gid.replace('_', '-')}", "tag": f"live-{pid}"}
            out.append((pid, k, hot))
    return first, out, put


def digest_msg(week, ids, fmt, team, by_id, teams):
    """The short weekly digest for one subscription, or None when there's nothing to say."""
    rows = []
    for pid in ids:
        p = by_id.get(pid)
        w = next((x for x in (p or {}).get("wk") or [] if x["wk"] == week), None)
        if w:
            rows.append((wk_pts(w, fmt), p["name"]))
    rows.sort(reverse=True)
    parts = []
    t = teams.get(team) if team else None
    g = next((x for x in (t or {}).get("games") or [] if x["wk"] == week and x.get("res")), None)
    if g:
        word = {"W": "beat", "L": "lost to", "T": "tied"}[g["res"]]
        parts.append(f"{t['name'].split(' ')[-1]} {word} {g['opp']} {g['pf']}-{g['pa']} ({t['w']}-{t['l']}{'-' + str(t['t']) if t.get('t') else ''}).")
    if rows:
        top = ", ".join(f"{n.split(' ')[-1]} {x:.1f}" for x, n in rows[:4])
        parts.append(f"Top scorers: {top}." + (f" {len(rows)} of your players played." if len(rows) > 4 else ""))
    if not parts:
        return None
    return {"title": f"Your week {week} digest 🐂", "body": " ".join(parts), "url": f"{SITE}/#digest-{week}", "tag": f"digest-{week}"}


def digest(c, meta, players):
    """Once per finished week (meta.lastWeek going up), push the digest to subscriptions that asked for it.
    Waits for daytime in the US Eastern time zone so nobody is woken up."""
    from datetime import datetime
    from zoneinfo import ZoneInfo
    week = (meta or {}).get("lastWeek") or 0
    if not has_col(c, "digest"):
        return 0  # the API server hasn't been restarted with this version yet
    row = c.execute("SELECT v FROM state WHERE k='digest:week'").fetchone()
    if row is None or not week:
        c.execute("INSERT INTO state VALUES ('digest:week', ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v", (str(week),))
        c.commit()
        return 0
    if week <= int(row[0] or 0) or not 8 <= datetime.now(ZoneInfo("America/New_York")).hour < 21:
        return 0
    c.execute("UPDATE state SET v=? WHERE k='digest:week'", (str(week),))  # mark first: a crash mid-way never sends twice
    c.commit()
    by_id = {p["id"]: p for p in players}
    teams = {t["id"]: t for t in (load("teams.json") or [])}
    sent = 0
    for s in c.execute("SELECT endpoint,p256dh,auth,players,fmt,team FROM subs WHERE digest=1").fetchall():
        msg = digest_msg(week, json.loads(s[3] or "[]"), s[4] or "ppr", s[5] or "", by_id, teams)
        if msg:
            send(c, s, msg)
            sent += 1
    log(f"weekly digest for week {week}: sent {sent}")
    return sent


# ---------- game alerts ----------
CLOSE_LEFT, CLOSE_BY = 300, 8  # a close finish: one score apart with five minutes to go
KO_BEFORE, PICKEM_BEFORE = 15 * 60, 3 * 3600


def when(s):
    """'2026-12-27T21:25Z' or with seconds, as a Unix time. None when there's no time yet."""
    from datetime import datetime
    try:
        return datetime.fromisoformat(s.replace("Z", "+00:00")).timestamp()
    except (AttributeError, ValueError):
        return None


def kickoffs(teams, bracket):
    """[(game id, week, away, home, kickoff, from ESPN)]: the regular season from teams.json, the playoffs from bracket.json."""
    out = []
    for t in teams:
        for g in t.get("games") or []:
            if g.get("home") and when(g.get("ko")):
                out.append((g["gid"], g["wk"], g["opp"], t["id"], when(g["ko"]), False))
    for g in (bracket or {}).get("games") or []:
        if when(g.get("ko")):
            out.append((g["gid"], None, g["a"], g["h"], when(g["ko"]), True))
    return out


def game_events(st, live, teams, bracket, seen_scores, now, cfb=(), cfb_live=None):
    """What's new since the last run, as ([(kind, teams or None for everyone, from ESPN, message, ttl, the "done" mark
    that makes it unneeded)], state to save). College teams are "c" plus their id, such as "c333".

    State keys: g:<game> is the last score sent ("away-home", or "F" once final), w:<game> a touchdown waiting a run for
    its extra point, c:<game> a close finish sent, k:<game> a kickoff reminder sent, pk:<week> a pick'em reminder sent, dg:<puzzle> a daily game reminder sent.
    College: cg:<game> is "1" once seen before its end and "F" once final, k:c<game> a kickoff reminder sent.
    A game first seen when it's already on or over is only noted, so nobody gets old news."""
    from datetime import date, datetime
    from zoneinfo import ZoneInfo
    et = lambda t: datetime.fromtimestamp(t, ZoneInfo("America/New_York"))
    names = {t["id"]: t["name"].split(" ")[-1] for t in teams}
    nm = lambda t: names.get(t, t)
    out, put = [], {}
    games = (live or {}).get("games") or {}
    link = lambda gid: f"{SITE}/#g-{gid.replace('_', '-')}"

    weeks = {}
    for gid, wk, a, h, ko, espn in kickoffs(teams, bracket):
        if wk:
            weeks[(gid[:4], wk)] = min(ko, weeks.get((gid[:4], wk), ko))
        if not 0 < ko - now <= KO_BEFORE or f"k:{gid}" in st:
            continue
        if re.search("postpon|cancel|delay|suspend", str((games.get(gid) or {}).get("status") or ""), re.I):
            continue
        put[f"k:{gid}"] = "1"
        m = max(1, round((ko - now) / 60))
        out.append(("ko", (a, h), espn, {"title": f"{nm(a)} at {nm(h)} starts soon", "body": f"Kickoff is in about {m} minute{'s' if m != 1 else ''}.",
                                         "url": link(gid), "tag": f"game-{gid}"}, int(ko - now)))
    for (season, wk), ko in weeks.items():
        k = f"pk:{season}-{wk}"
        if 0 < ko - now <= PICKEM_BEFORE and et(now).hour >= 8 and k not in st:
            put[k] = "1"
            out.append(("pickem", None, False, {"title": f"Make your week {wk} picks", "body": f"The first game kicks off at {et(ko).strftime('%I:%M %p').lstrip('0')} ET. Each pick locks when its game starts.",
                                                "url": f"{SITE}/#pickem", "tag": "pickem"}, int(ko - now), f"p{season}-{wk}"))
    n = (et(now).date() - date(2026, 12, 17)).days + 1  # the daily games' puzzle number (START in web/minigames.js)
    if 18 <= et(now).hour < 21 and f"dg:{n}" not in st:
        put[f"dg:{n}"] = "1"
        out.append(("daily", None, False, {"title": "Today's games are waiting", "body": "Play daily trivia or a mini game before midnight to keep your streak going.", "url": f"{SITE}/#minigames", "tag": "daily"}, 3 * 3600, f"d{n}"))

    cl = (cfb_live or {}).get("games") or {}
    fresh = now - (when((cfb_live or {}).get("updated")) or 0) <= 600
    for g in cfb:
        i, ko = g["id"], when(g.get("date"))
        if g.get("done") or g.get("tbd") or not ko or not -8 * 3600 < ko - now <= KO_BEFORE:
            continue
        who, url = (f"c{g['a']}", f"c{g['h']}"), f"{SITE}/#college-g-{i}"
        if ko > now and f"k:c{i}" not in st:
            put[f"k:c{i}"] = "1"
            m = max(1, round((ko - now) / 60))
            out.append(("cko", who, False, {"title": f"{g['an']} {'vs.' if g.get('neutral') else 'at'} {g['hn']} starts soon", "body": f"Kickoff is in about {m} minute{'s' if m != 1 else ''}.", "url": url, "tag": f"cfb-{i}"}, int(ko - now)))
        L, k = cl.get(str(i)) or {}, f"cg:{i}"
        if st.get(k) == "F" or not fresh:
            continue
        if L.get("st") != "completed":
            if k not in st:
                put[k] = "1"
        elif L.get("hp") is not None and L.get("ap") is not None:
            put[k] = "F"
            if k in st:
                win = g["an"] if L["ap"] > L["hp"] else g["hn"]
                out.append(("cfinal", who, True, {"title": f"Final: {g['an']} {L['ap']}, {g['hn']} {L['hp']}", "body": f"{win} wins. Tap for the box score.", "url": url, "tag": f"cfb-{i}"}, 6 * 3600))

    if now - (when((live or {}).get("updated")) or 0) > 600:
        return out, put  # live.json has stopped updating: nothing in it is news
    for gid, g in games.items():
        a, h = gid.split("_")[2:4]
        x, y, k, state = g.get("as"), g.get("hs"), f"g:{gid}", g.get("st")
        old, espn = st.get(k), g.get("src") == "espn"
        if old == "F":
            continue
        if state == "scheduled":
            if old is None:
                put[k] = "0-0"
            continue
        if x is None or y is None or state not in ("in_progress", "final"):
            continue
        cur, score = f"{x}-{y}", f"{nm(a)} {x}, {nm(h)} {y}"
        if state == "final":
            put[k] = "F"
            if old is None:
                continue
            win = f"The {nm(a if x > y else h)} win." if x != y else "It ends in a tie."
            out.append(("final", (a, h), espn, {"title": f"Final: {score}", "body": f"{win} Tap for the box score.", "url": link(gid), "tag": f"game-{gid}"}, 6 * 3600))
            pair = (max(x, y), min(x, y))
            if seen_scores() and pair not in seen_scores():
                out.append(("scorigami", None, espn, {"title": "Scorigami! 🎉", "body": f"{score}. No game had ever ended {pair[0]}-{pair[1]} before.", "url": f"{SITE}/#scorigami", "tag": f"scorigami-{gid}"}, 6 * 3600))
            continue
        if old is None:
            put[k] = cur
        elif cur != old:
            da, dh = (n - int(o) for n, o in zip((x, y), old.split("-")))
            if min(da, dh) < 0 or sorted((da, dh)) == [0, 1]:
                put[k] = cur  # a score taken back, or a late extra point: not news
            elif sorted((da, dh)) == [0, 6] and st.get(f"w:{gid}") != cur:
                put[f"w:{gid}"] = cur  # give the extra point a minute, so a touchdown is one alert
            else:
                put[k] = cur
                pts, who = max(da, dh), nm(a if da > dh else h)
                what = "Both teams scored" if min(da, dh) else {3: f"{who} field goal", 6: f"{who} touchdown", 7: f"{who} touchdown", 8: f"{who} touchdown"}.get(pts, f"{who} score")
                out.append(("score", (a, h), espn, {"title": what, "body": f"{score}. {g.get('status') or ''}".strip(), "url": link(gid), "tag": f"game-{gid}"}, 1800))
        q, left = g.get("q") or 0, g.get("left")
        if f"c:{gid}" not in st and abs(x - y) <= CLOSE_BY and (q >= 5 or q == 4 and left is not None and left <= CLOSE_LEFT):
            put[f"c:{gid}"] = "1"
            out.append(("close", None, espn, {"title": f"Close finish: {nm(a)} at {nm(h)}", "body": f"{score}{', in overtime' if q >= 5 else f', {left // 60}:{left % 60:02d} left'}.", "url": link(gid), "tag": f"close-{gid}"}, 900))
    return out, put


def game_alerts(c, live):
    if not has_col(c, "done"):
        return 0  # the API server hasn't been restarted with this version yet
    teams = load("teams.json") or []
    cache = []

    def seen_scores():  # every final score there's been; only read when a game ends
        if not cache:
            cache.append({(r[0], r[1]) for r in (load("scorigami/scores.json") or {}).get("s") or []})
        return cache[0]
    st = dict(c.execute("SELECT k, v FROM state").fetchall())
    evs, put = game_events(st, live, teams, load("bracket.json"), seen_scores, time.time(), load("cfb/games.json") or [], load("cfb/live.json"))
    for k, v in put.items():  # saved before sending: a crash midway never sends twice
        c.execute("INSERT INTO state VALUES (?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v", (k, v))
    c.commit()
    if not evs:
        return 0
    sent = 0
    subs = [(s, kinds_of(s[4]), {s[3], f"c{s[5]}"}, (s[6] or "").split())
            for s in c.execute("SELECT endpoint,p256dh,auth,team,kinds,cfteam,done FROM subs").fetchall()]
    for kind, who, espn, msg, ttl, *mark in evs:
        for s, kinds, mine, done in subs:
            if kind in kinds and (who is None or mine & set(who)) and not (espn and "app" in kinds) and not set(mark) & set(done):
                send(c, s, msg, ttl, urgent=True)
                sent += 1
    return sent


def roster_news(c, players):
    """Depth chart and roster moves for followed players, from the daily news.json. One alert per device, however many
    players it covers. news:seen holds the last few days' entries, so a rebuild on the same day sends only what's new."""
    from datetime import date, datetime, timedelta
    from zoneinfo import ZoneInfo
    if not has_col(c, "done") or not 8 <= datetime.now(ZoneInfo("America/New_York")).hour < 22:
        return 0
    ev = (load("news.json") or {}).get("ev") or []
    if not ev:
        return 0
    since = (date.fromisoformat(max(e[0] for e in ev)) - timedelta(days=3)).isoformat()
    recent = {"|".join(e[:4]): e for e in ev if e[2] in ("depth", "move") and e[0] >= since}
    row = c.execute("SELECT v FROM state WHERE k='news:seen'").fetchone()
    seen = json.loads(row[0]) if row else {}
    if row and set(recent) == set(seen["keys"]):
        return 0
    c.execute("INSERT INTO state VALUES ('news:seen',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v", (json.dumps({"since": since, "keys": sorted(recent)}),))
    c.commit()
    if not row:
        return 0
    # an entry older than the last list's window was left out of it for its age, so it isn't new
    new, names = {}, {p["id"]: p["name"] for p in players}
    for k, e in recent.items():
        if k not in seen["keys"] and e[0] >= seen["since"] and e[1] in names:
            new.setdefault(e[1], []).append(e[3])
    sent = 0
    for s in c.execute("SELECT endpoint,p256dh,auth,players,kinds FROM subs").fetchall() if new else ():
        mine = [p for p in json.loads(s[3] or "[]") if p in new]
        if not mine or "news" not in kinds_of(s[4]):
            continue
        if len(mine) == 1:
            msg = {"title": names[mine[0]], "body": ". ".join(new[mine[0]]) + ".", "url": f"{SITE}/#p-{mine[0]}"}
        else:
            msg = {"title": f"News on {len(mine)} of your players", "body": " ".join(f"{names[p]}: {new[p][0]}." for p in mine[:4]) + (f" And {len(mine) - 4} more." if len(mine) > 4 else ""), "url": f"{SITE}/#news"}
        send(c, s, {**msg, "tag": "news"})
        sent += 1
    return sent


def notify():
    meta, players, live = load("meta.json"), load("players.json"), load("live.json")
    if not players:
        log("no players.json yet")
        return
    c = db()
    first, evs, put = events(c, meta, players, live)
    kinds = "kinds" if has_col(c, "kinds") else "NULL"
    subs = c.execute(f"SELECT endpoint,p256dh,auth,players,fmt,{kinds} FROM subs").fetchall()
    followers = {}
    for s in subs:
        for pid in json.loads(s[3] or "[]"):
            followers.setdefault(pid, []).append(s)
    sent = 0
    for pid, key, build in ([] if first else evs):
        fired = False
        kind = "inj" if key.startswith("inj:") else "big"
        for s in followers.get(pid, []):
            if kind not in kinds_of(s[5]):
                continue
            msg = build(s[4] or "ppr")
            if msg:
                fired = True
                send(c, s, msg)
                sent += 1
        # a live alert is remembered only once it fired, so it can fire later in the game
        if key.startswith("live:"):
            if fired:
                put[key] = "1"
        elif key.startswith("big:"):
            pass  # covered by wk:<pid>
    for k, v in put.items():
        c.execute("INSERT INTO state VALUES (?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v", (k, v))
    c.commit()
    for what, job in (("game alerts", lambda: game_alerts(c, live)), ("roster news", lambda: roster_news(c, players))):
        try:
            sent += job()
        except Exception as e:  # never let one kind of alert stop the others
            log(what, "error", str(e)[:200])
    try:
        digest(c, meta, players)
    except Exception as e:  # never let the digest stop the alerts
        log("digest error", str(e)[:200])
    c.close()
    if sent or first:
        log(f"{'seeded state' if first else ''} sent {sent} alerts to {len(subs)} subscriptions")


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "keys":
        make_keys(sys.argv[2] if len(sys.argv) > 2 else KEY)
    elif cmd == "pubkey":
        print(public_key())
    elif cmd == "serve":
        serve()
    elif cmd == "notify":
        notify()
    else:
        print(__doc__)
        sys.exit(2)
