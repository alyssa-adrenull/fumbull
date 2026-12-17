#!/usr/bin/env python3
"""Phone push alerts for fumbull.com (Web Push, free, no third-party service).

Three commands, all run on the droplet (deploy/setup-push.sh sets them up):

  keys PATH   make a VAPID key pair; the private key goes to PATH (kept on the server only)
  serve       a small API on 127.0.0.1:8797 (or the port in FUMBULL_PUSH_PORT) that Caddy exposes at https://fumbull.com/push/
                GET  /push/key          the public VAPID key the browser subscribes with
                POST /push/subscribe    {"sub": PushSubscription, "players": [ids], "fmt": "ppr"|"half"|"std"}
                POST /push/unsubscribe  {"endpoint": "..."}
                POST /push/test         {"endpoint": "..."} sends one test alert
  notify      looks at web/data (players.json, live.json) and sends alerts for followed players:
                injury status changes, big games (final, from nflverse) and big games in progress
                (live box scores, BALLDONTLIE ALL-STAR plan). Run every minute by a systemd timer.

Settings (environment): FUMBULL_PUSH_KEY (private key path), FUMBULL_PUSH_DB (SQLite path),
FUMBULL_DATA (web/data folder). Subscriptions are only the browser's push endpoint and keys plus the
followed player ids and scoring; no names or emails.
"""
import base64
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
MAX_PLAYERS, MAX_SUBS, MAX_BODY = 200, 100000, 8192
FMTS = {"ppr": 1.0, "half": 0.5, "std": 0.0}
FMT_NAME = {"ppr": "PPR", "half": "half PPR", "std": "standard"}


def log(*a):
    print(*a, file=sys.stderr, flush=True)


# ---------- storage ----------
def db():
    os.makedirs(os.path.dirname(DB), exist_ok=True)
    c = sqlite3.connect(DB, timeout=10)
    c.execute("PRAGMA journal_mode=WAL")
    c.executescript("""
      CREATE TABLE IF NOT EXISTS subs (endpoint TEXT PRIMARY KEY, p256dh TEXT, auth TEXT, players TEXT, fmt TEXT,
                                       created INTEGER, updated INTEGER);
      CREATE TABLE IF NOT EXISTS state (k TEXT PRIMARY KEY, v TEXT);
    """)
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


def send(c, row, msg):
    """Send one alert. Returns False (and forgets the subscription) when the browser has unsubscribed."""
    from pywebpush import webpush, WebPushException
    endpoint, p256dh, auth = row[0], row[1], row[2]
    try:
        webpush({"endpoint": endpoint, "keys": {"p256dh": p256dh, "auth": auth}}, json.dumps(msg),
                vapid_private_key=KEY, vapid_claims={"sub": SITE}, ttl=6 * 3600, timeout=10)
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
            return self.reply(200, {"key": self.server.pub})
        self.reply(404, {"error": "not found"})

    def do_POST(self):
        if limited(self.ip()):
            return self.reply(429, {"error": "slow down"})
        n = int(self.headers.get("Content-Length") or 0)
        if n <= 0 or n > MAX_BODY:
            return self.reply(400, {"error": "bad body"})
        try:
            data = json.loads(self.rfile.read(n))
            assert isinstance(data, dict)
        except Exception:
            return self.reply(400, {"error": "bad json"})
        c = db()
        try:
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
                ok = send(c, row, {"title": "Fumbull test alert 🐂", "body": "Phone alerts work. You'll hear about injuries and big games for the players you follow.", "url": SITE + "/#home", "tag": "test"})
                return self.reply(200 if ok else 410, {"ok": ok})
            self.reply(404, {"error": "not found"})
        finally:
            c.close()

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
        now = int(time.time())
        new = not c.execute("SELECT 1 FROM subs WHERE endpoint=?", (endpoint,)).fetchone()
        if new and c.execute("SELECT COUNT(*) FROM subs").fetchone()[0] >= MAX_SUBS:
            return self.reply(503, {"error": "full"})
        c.execute("""INSERT INTO subs VALUES (?,?,?,?,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET
                     p256dh=excluded.p256dh, auth=excluded.auth, players=excluded.players, fmt=excluded.fmt, updated=excluded.updated""",
                  (endpoint, p256dh, auth, json.dumps(players), fmt, now, now))
        c.commit()
        if new:
            send(c, (endpoint, p256dh, auth), {"title": "Phone alerts are on 🐂", "body": f"Fumbull will tell you about injuries and big games for your {len(players)} followed player{'s' if len(players) != 1 else ''}.", "url": SITE + "/#home", "tag": "welcome"})
        self.reply(200, {"ok": True, "players": len(players)})


def serve():
    srv = ThreadingHTTPServer(("127.0.0.1", PORT), API)
    srv.pub = public_key()
    db().close()
    log(f"fumbull-push listening on 127.0.0.1:{PORT}")
    srv.serve_forever()


# ---------- alerts ----------
def load(name):
    try:
        with open(os.path.join(DATA, name)) as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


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


def notify():
    meta, players, live = load("meta.json"), load("players.json"), load("live.json")
    if not players:
        log("no players.json yet")
        return
    c = db()
    first, evs, put = events(c, meta, players, live)
    subs = c.execute("SELECT endpoint,p256dh,auth,players,fmt FROM subs").fetchall()
    followers = {}
    for s in subs:
        for pid in json.loads(s[3] or "[]"):
            followers.setdefault(pid, []).append(s)
    sent = 0
    for pid, key, build in ([] if first else evs):
        fired = False
        for s in followers.get(pid, []):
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
