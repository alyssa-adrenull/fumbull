#!/usr/bin/env python3
"""Optional Fumbull accounts: email sign-in links, pick'em with leagues, and daily trivia leaderboards.

Nothing else on the site needs an account. Python standard library only (no pip installs).
Run on the droplet by deploy/setup-accounts.sh as a small API on 127.0.0.1 that Caddy serves at
https://fumbull.com/api/.

  serve                 the API (port in FUMBULL_ACCOUNTS_PORT, default 8809)
  test-mail ADDRESS     send one test email with the configured SMTP settings
  rename ID NAME        change a player's display name (moderation)
  delete ID             delete an account and everything it saved (moderation)
  users                 list accounts (id, display name, joined); emails are never printed
  reports               list reported league names, team names, and chat messages
  remove-message ID, keep-message ID   take down a reported chat message, or leave it up; its reports are cleared
  feedback              list what people sent with the Send feedback button that isn't done yet
  feedback-done ID      mark one as dealt with
  tester NAME, untester NAME   let an account start full leagues while they're being tested, or stop
  rename-league CODE NAME, rename-team ID NAME   change one (moderation); its reports are cleared

Sign-in: POST /api/auth/start {email} emails a one-time link (https://fumbull.com/#signin?t=...). The token is
in the URL fragment, so it never reaches a server log, and it only works through a POST from the page, so mail
scanners that open links can't use it up. It lasts 15 minutes and works once. Only its SHA-256 is stored.
The session is a random id in an HttpOnly, Secure, SameSite=Lax cookie limited to /api/ (also stored hashed).
Every POST must come from https://fumbull.com or https://fantasy.fumbull.com (Origin check) as JSON.

Pick'em: one pick (the winner) per regular season game. Games come from web/data/teams.json and lock at
kickoff (teams.json "ko") or as soon as data/live.json says the game has started, whichever is first. Graded
from final scores in teams.json, or live.json finals until nflverse catches up. A tie scores nothing.

Survivor pool (web/survivor.js): one team to win each week, never the same team twice, one entry per person per season.
A loss, a tie, or a week without a pick ends the run. It opens with the 2027 schedule (SV_FIRST) and uses the same
schedule, locks, and results as pick'em. Nobody else's pick leaves the server before its game locks.

Predict the standings (web/standings.js): how many games every team will win, one sheet per person per season, from
ST_FIRST on. It's open right away and locks at the season's first kickoff, and nobody else's sheet leaves the server
before that. Scored in games off: the gap between each guess and the team's wins, added up, fewest first.

Bracket challenge: one NFL playoff bracket per season. The field and results come from web/data/bracket.json or
bracket-live.json (scripts/build_bracket.py). The server works out each round's matchups from the picks the way the
NFL reseeds, refuses picks that don't fit, and locks everything at the first wild card kickoff. Nobody else's picks
leave the server before that. Points are for the team, not the matchup: 1, 2, 4, and 8 by round.

Playoff fantasy (web/pofantasy.js): a nine-player lineup for each playoff round, and nobody can use a player twice. Games come
from the bracket's field. Each player locks at their own game's kickoff, and nobody else sees the pick before that. Points come
from web/data/pofantasy.json and pofantasy-live.json (scripts/playoff_fantasy.py).

Bingo (web/bingo.js): one leaderboard card per person per game, dealt here from web/data/bingo-bank.json so nobody can
choose their squares. It can be swapped until kickoff. live_scores.py marks squares in web/data/bingo/<game id>.json,
and the server scores every card from that file: first to a bingo by the game clock, then most squares.

Super Bowl squares (web/squares.js): a 10 by 10 grid anyone with an account can start and share by link. Whoever has
the link can see it; claiming squares takes an account, and the person who started it can also put in names for friends
without one. The digits are drawn here, at random, when the owner asks or once the game kicks off, and never change.
Prop sheet (web/props.js): one set of picks per person per season. The questions come from
web/data/superbowl-props.json, and lock at kickoff. Both are scored from web/data/superbowl-live.json (written by
live_scores.py, see scripts/superbowl.py), with web/data/superbowl-hand.json on top.

Best ball (web/bestball.js): fantasy leagues where you draft once and your best lineup counts every week. This part is the
leagues and the draft room. Players come from web/data/bestball.json (scripts/build_bestball.py). The server keeps the draft
clock: a thread (bb_clock) picks for whoever runs out of time, from their queue first and then the rankings, and for the bots
that fill empty seats in practice leagues. Leagues made before August 1 are practice ones. The browser asks for changes every
second or two with the last version it saw. After the draft, bb_score works out every week's best lineups and the standings
from web/data/bestball-points/<season>.json and bestball-live.json (scripts/bestball_points.py). Nothing about scores is stored,
so stat corrections count by themselves. Practice leagues get a replay of the season before instead. Anyone with a league's link can see it; queues are only sent to their owner.

Full leagues (web/leagues.js): the same leagues and draft room with kind='full', then a season of weekly lineups, matchups,
waivers, trades, and playoffs. All of that is in full_leagues.py, with their chat in league_chat.py and their alerts in league_alerts.py.

Feedback: the Send feedback button on the league pages (web/feedback.js) keeps short notes from signed-in people. See feedback.py.

Alerts about someone's own leagues: a signed-in browser with notifications on tells us its push address (me/device, kept in
push_devices with the session, so signing out or deleting the account unlinks it). push_to() hands a message to the alert
server (push/fumbull_push.py) on this machine, which knows the device's keys and switches and sends it. bb_alerts uses it when
it's someone's turn in a draft and they don't have the draft room open.

Profiles: off until the person makes theirs public. They pick what shows: trivia streak, pick'em record, NFL and
college My team, a short bio, and their Sleeper fantasy team (only the league and user ids are stored; the visitor's
browser reads the roster and record from Sleeper's public API). The trophy case on a profile has every season's results
and trophies. Results that need a season's schedule or playoff field are copied to the trophies table while that season's
files are still here (tc_save), so they stay after the site moves on to the next season.

Trivia: the browser sends the finished daily puzzle's guesses. The server works out the puzzle's answer the
same way web/trivia.js does (from data/history/index.json) and checks the guesses, so only real finishes count.
The first result for each puzzle is kept.

Mini games (web/minigames.js): Coin toss, Lineup matchup, Roster rollout, Journeyman, Box score, Gridiron,
Routes, Scramble, Laundry, and Nameplate. Each day's puzzles are in web/data/minigames/days/<n>.json (scripts/build_minigames.py), and the
server scores what the browser sends against that file and minigames/players.json, so only real results count.
Roster rollout has a two-minute clock: the browser calls games/start when the clock starts, and a result
more than two minutes (plus a little for slow networks) after that doesn't count. Routes and Scramble are timed from the same games/start call. The first result for each
game and puzzle is kept.

Settings (environment, from /etc/fumbull/accounts.env): FUMBULL_ACCOUNTS_DB, FUMBULL_DATA, MAIL_FROM,
MAIL_DAILY_CAP (default 90), FEEDBACK_TO (who gets feedback by email; nobody if it's empty), and either POSTMARK_TOKEN (Postmark server API token; mail goes over HTTPS) or
SMTP_HOST, SMTP_PORT (465 = TLS, 587 = STARTTLS), SMTP_USER, SMTP_PASS for any other provider.
FUMBULL_PUSH_KEY and FUMBULL_PUSH_ENV are the alert server's files, only read here (setup-push.sh makes them).
Every SQL query uses ? placeholders.
"""
import datetime as dt
import hashlib
import itertools
import json
import os
import re
import secrets
import smtplib
import sqlite3
import ssl
import sys
import threading
import time
import urllib.error
import urllib.request
from email.message import EmailMessage
from email.utils import formataddr, make_msgid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

import feedback
import full_leagues

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.environ.get("FUMBULL_DATA", os.path.join(ROOT, "web", "data"))
DB = os.environ.get("FUMBULL_ACCOUNTS_DB", "/var/lib/fumbull-accounts/accounts.db")
PORT = int(os.environ.get("FUMBULL_ACCOUNTS_PORT", "8809"))
SITE = os.environ.get("FUMBULL_SITE", "https://fumbull.com")
FANTASY = os.environ.get("FUMBULL_FANTASY", "https://fantasy.fumbull.com")  # Fumbull Fantasy: same server, own sign-in
DEV = os.environ.get("FUMBULL_ACCOUNTS_DEV") == "1"  # local testing only: prints sign-in links instead of mailing
MAIL_CAP = int(os.environ.get("MAIL_DAILY_CAP", "90"))
FEEDBACK_TO = os.environ.get("FEEDBACK_TO", "")
PUSH_KEY = os.environ.get("FUMBULL_PUSH_KEY", "/etc/fumbull/push-vapid.pem")
PUSH_ENV = os.environ.get("FUMBULL_PUSH_ENV", "/etc/fumbull/push.env")

TOKEN_TTL, SESSION_TTL = 15 * 60, 180 * 86400
COOKIE = "fsid"
MAX_BODY = 4096
EMAIL = re.compile(r"^[A-Za-z0-9._%+'-]{1,64}@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$")
NAME = re.compile(r"^[A-Za-z0-9][A-Za-z0-9 _.'-]{1,18}[A-Za-z0-9]$")
GID = re.compile(r"^\d{4}_\d{2}_[A-Z]{2,3}_[A-Z]{2,3}$")
PID = re.compile(r"^[0-9A-Za-z-]{3,20}$")
CODE_ABC = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # no 0/O or 1/I
MAX_OWNED, MAX_JOINED, MAX_MEMBERS, MAX_DEVICES = 10, 25, 500, 10
# A few names nobody should be able to take. Not a full filter: rename/delete handle the rest.
RESERVED = re.compile(r"(fumbull|admin|moderator|support|official|nfl\b)", re.I)

# Daily trivia, mirrored from web/trivia.js: puzzle #1 is 17 Dec 2026, 6 guesses, pool of 300.
TRIVIA_START, TRIVIA_MAX, TRIVIA_POOL, TRIVIA_SEED = dt.date(2026, 12, 17), 6, 300, 20261217


def log(*a):
    print(*a, file=sys.stderr, flush=True)


def now():
    return int(time.time())


def sha(s):
    return hashlib.sha256(s.encode()).hexdigest()


# ---------- storage ----------
def db():
    os.makedirs(os.path.dirname(DB) or ".", exist_ok=True)
    c = sqlite3.connect(DB, timeout=10)
    c.execute("PRAGMA journal_mode=WAL")
    c.execute("PRAGMA foreign_keys=ON")
    c.executescript("""
      CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT UNIQUE COLLATE NOCASE,
                                        created INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS tokens (hash TEXT PRIMARY KEY, email TEXT NOT NULL, expires INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                                           expires INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS push_devices (endpoint TEXT PRIMARY KEY, session TEXT NOT NULL REFERENCES sessions(hash) ON DELETE CASCADE,
                                               at INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS push_devices_session ON push_devices (session);
      CREATE TABLE IF NOT EXISTS mail_log (at INTEGER NOT NULL, ip TEXT NOT NULL, email TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS picks (user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, gid TEXT NOT NULL,
                                        team TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (user_id, gid));
      CREATE TABLE IF NOT EXISTS brackets (user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, season INTEGER NOT NULL,
                                           picks TEXT NOT NULL, tb INTEGER, at INTEGER NOT NULL, PRIMARY KEY (user_id, season));
      CREATE TABLE IF NOT EXISTS pofantasy (user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, season INTEGER NOT NULL,
                                            rd TEXT NOT NULL, lineup TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (user_id, season, rd));
      CREATE TABLE IF NOT EXISTS bingo (user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, gid TEXT NOT NULL,
                                        card TEXT NOT NULL, squares INTEGER NOT NULL DEFAULT 0, lines INTEGER NOT NULL DEFAULT 0,
                                        first INTEGER, done INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, PRIMARY KEY (user_id, gid));
      CREATE INDEX IF NOT EXISTS bingo_gid ON bingo (gid);
      CREATE TABLE IF NOT EXISTS survivor (user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, season INTEGER NOT NULL,
                                           wk INTEGER NOT NULL, team TEXT NOT NULL, at INTEGER NOT NULL,
                                           PRIMARY KEY (user_id, season, wk), UNIQUE (user_id, season, team));
      CREATE TABLE IF NOT EXISTS standings (user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, season INTEGER NOT NULL,
                                            wins TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (user_id, season));
      CREATE TABLE IF NOT EXISTS sq_grids (id INTEGER PRIMARY KEY, code TEXT UNIQUE NOT NULL, season INTEGER NOT NULL, name TEXT NOT NULL,
                                           owner INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, max INTEGER NOT NULL,
                                           afc TEXT, nfc TEXT, created INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS sq_squares (grid_id INTEGER NOT NULL REFERENCES sq_grids(id) ON DELETE CASCADE, i INTEGER NOT NULL,
                                             user_id INTEGER REFERENCES users(id) ON DELETE CASCADE, guest TEXT, PRIMARY KEY (grid_id, i));
      CREATE INDEX IF NOT EXISTS sq_squares_user ON sq_squares (user_id);
      CREATE TABLE IF NOT EXISTS props (user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, season INTEGER NOT NULL,
                                        picks TEXT NOT NULL, tb INTEGER, at INTEGER NOT NULL, PRIMARY KEY (user_id, season));
      CREATE TABLE IF NOT EXISTS leagues (id INTEGER PRIMARY KEY, name TEXT NOT NULL, code TEXT UNIQUE NOT NULL,
                                          owner INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, created INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS members (league_id INTEGER NOT NULL REFERENCES leagues(id) ON DELETE CASCADE,
                                          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                                          joined INTEGER NOT NULL, PRIMARY KEY (league_id, user_id));
      CREATE TABLE IF NOT EXISTS trivia (user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, n INTEGER NOT NULL,
                                         guesses INTEGER NOT NULL, won INTEGER NOT NULL, at INTEGER NOT NULL,
                                         PRIMARY KEY (user_id, n));
      CREATE TABLE IF NOT EXISTS games (user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, game TEXT NOT NULL,
                                        n INTEGER NOT NULL, score INTEGER NOT NULL, won INTEGER NOT NULL, label TEXT NOT NULL,
                                        at INTEGER NOT NULL, PRIMARY KEY (user_id, game, n));
      CREATE TABLE IF NOT EXISTS game_starts (user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, game TEXT NOT NULL,
                                              n INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (user_id, game, n));
      CREATE INDEX IF NOT EXISTS games_gn ON games (game, n);
      CREATE TABLE IF NOT EXISTS profiles (user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, cfg TEXT NOT NULL,
                                           updated INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS trophies (user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, season INTEGER NOT NULL,
                                           game TEXT NOT NULL, d TEXT NOT NULL, PRIMARY KEY (user_id, season, game));
      CREATE TABLE IF NOT EXISTS bb_leagues (id INTEGER PRIMARY KEY, code TEXT UNIQUE NOT NULL, season INTEGER NOT NULL, practice INTEGER NOT NULL,
                                             name TEXT NOT NULL, owner INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                                             size INTEGER NOT NULL, rounds INTEGER NOT NULL, scoring TEXT NOT NULL, clock INTEGER NOT NULL,
                                             st TEXT NOT NULL DEFAULT 'open', n INTEGER NOT NULL DEFAULT 0, due INTEGER, v INTEGER NOT NULL DEFAULT 1,
                                             created INTEGER NOT NULL, cfg TEXT, told INTEGER, kind TEXT NOT NULL DEFAULT '', rules TEXT);
      CREATE INDEX IF NOT EXISTS bb_due ON bb_leagues (st, due);
      CREATE TABLE IF NOT EXISTS bb_teams (id INTEGER PRIMARY KEY, league_id INTEGER NOT NULL REFERENCES bb_leagues(id) ON DELETE CASCADE,
                                           user_id INTEGER REFERENCES users(id) ON DELETE SET NULL, name TEXT NOT NULL, slot INTEGER NOT NULL,
                                           auto INTEGER NOT NULL DEFAULT 0, missed INTEGER NOT NULL DEFAULT 0, queue TEXT NOT NULL DEFAULT '[]',
                                           UNIQUE (league_id, user_id));
      CREATE INDEX IF NOT EXISTS bb_teams_user ON bb_teams (user_id);
      CREATE TABLE IF NOT EXISTS bb_mates (team_id INTEGER PRIMARY KEY REFERENCES bb_teams(id) ON DELETE CASCADE,
                                           league_id INTEGER NOT NULL REFERENCES bb_leagues(id) ON DELETE CASCADE,
                                           user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, at INTEGER NOT NULL, UNIQUE (league_id, user_id));
      CREATE INDEX IF NOT EXISTS bb_mates_user ON bb_mates (user_id);
      CREATE VIEW IF NOT EXISTS bb_seats AS SELECT league_id, id AS team_id, user_id, 1 AS lead FROM bb_teams WHERE user_id IS NOT NULL
                                            UNION ALL SELECT league_id, team_id, user_id, 0 FROM bb_mates;
      CREATE TABLE IF NOT EXISTS bb_picks (league_id INTEGER NOT NULL REFERENCES bb_leagues(id) ON DELETE CASCADE, n INTEGER NOT NULL,
                                           team_id INTEGER NOT NULL REFERENCES bb_teams(id) ON DELETE CASCADE, pid TEXT NOT NULL,
                                           name TEXT NOT NULL, pos TEXT NOT NULL, nfl TEXT NOT NULL, auto INTEGER NOT NULL, at INTEGER NOT NULL,
                                           PRIMARY KEY (league_id, n), UNIQUE (league_id, pid));
      CREATE TABLE IF NOT EXISTS bb_reports (user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                                             league_id INTEGER NOT NULL REFERENCES bb_leagues(id) ON DELETE CASCADE,
                                             team_id INTEGER NOT NULL DEFAULT 0, name TEXT NOT NULL, at INTEGER NOT NULL,
                                             PRIMARY KEY (user_id, league_id, team_id));
      CREATE INDEX IF NOT EXISTS picks_gid ON picks (gid);
      CREATE INDEX IF NOT EXISTS members_user ON members (user_id);
      CREATE INDEX IF NOT EXISTS trivia_n ON trivia (n);
    """)
    has = {r[1] for r in c.execute("PRAGMA table_info(bb_leagues)")}
    for col, kind in (("cfg", "TEXT"), ("told", "INTEGER"), ("kind", "TEXT NOT NULL DEFAULT ''"), ("rules", "TEXT"),
                      ("carry", "INTEGER NOT NULL DEFAULT 0"), ("seq", "TEXT")):  # leagues from before these
        if col not in has:
            c.execute(f"ALTER TABLE bb_leagues ADD COLUMN {col} {kind}")
            c.commit()
    full_leagues.tables(c)
    feedback.tables(c)
    return c


def cleanup(c):
    t = now()
    c.execute("DELETE FROM tokens WHERE expires < ?", (t,))
    c.execute("DELETE FROM sessions WHERE expires < ?", (t,))
    c.execute("DELETE FROM mail_log WHERE at < ?", (t - 2 * 86400,))
    c.commit()


# ---------- data files (cached by modification time) ----------
_cache, _cache_lock = {}, threading.Lock()


def data(name):
    path = os.path.join(DATA, name)
    try:
        m = os.path.getmtime(path)
    except OSError:
        return None
    with _cache_lock:
        hit = _cache.get(name)
        if hit and hit[0] == m:
            return hit[1]
    try:
        with open(path) as f:
            v = json.load(f)
    except (OSError, ValueError):
        return hit[1] if hit else None
    with _cache_lock:
        _cache[name] = (m, v)
    return v


def iso(s):
    try:
        return int(dt.datetime.fromisoformat(s.replace("Z", "+00:00")).timestamp())
    except (AttributeError, ValueError):
        return None


def whole(s):
    """A whole number from an address's settings, or 0 for anything else."""
    s = str(s or "")
    return int(s) if s.isascii() and s.isdigit() and len(s) < 10 else 0


def schedule():
    """{gid: {wk, home, away, ko (unix), hs, as, st}} for every regular season game, with live.json on top."""
    teams = data("teams.json") or []
    live = (data("live.json") or {}).get("games", {})
    out = {}
    for t in teams:
        for g in t.get("games", []):
            gid = g.get("gid")
            if not gid or gid in out or not GID.match(gid):
                continue
            home = g.get("home")
            row = {"wk": g.get("wk"), "home": t["id"] if home else g.get("opp"), "away": g.get("opp") if home else t["id"],
                   "ko": iso(g.get("ko") or ""), "hs": None, "as": None, "st": "scheduled"}
            if g.get("res") is not None and g.get("pf") is not None:
                row["hs"], row["as"] = (g["pf"], g["pa"]) if home else (g["pa"], g["pf"])
                row["st"] = "final"
            out[gid] = row
    for gid, L in live.items():
        r = out.get(gid)
        if not r or r["st"] == "final" or not isinstance(L, dict):
            continue
        st = L.get("st")
        if st in ("in_progress", "final", "halftime") or (st and st != "scheduled"):
            r["st"] = "final" if st == "final" else "live"
            if st == "final" and L.get("hs") is not None and L.get("as") is not None:
                r["hs"], r["as"] = L["hs"], L["as"]
    return out


def locked(g, t=None):
    t = now() if t is None else t
    return g["st"] != "scheduled" or g["ko"] is None or t >= g["ko"]


def winner(g):
    if g["st"] != "final" or g["hs"] is None:
        return None
    return g["home"] if g["hs"] > g["as"] else g["away"] if g["as"] > g["hs"] else "TIE"


# ---------- trivia answers (same as web/trivia.js) ----------
def _rng(seed):
    s = [seed & 0xFFFFFFFF]

    def imul(a, b):
        return (a * b) & 0xFFFFFFFF

    def nxt():
        s[0] = (s[0] + 0x6D2B79F5) & 0xFFFFFFFF
        x = s[0]
        t = imul(x ^ (x >> 15), 1 | x)
        t = ((t + imul(t ^ (t >> 7), 61 | t)) & 0xFFFFFFFF) ^ t
        return ((t ^ (t >> 14)) & 0xFFFFFFFF) / 4294967296
    return nxt


_pool = {"m": None, "pool": None, "ids": None}


def trivia_pool():
    idx = data("history/index.json")
    if not idx:
        return None, None
    if _pool["m"] is not idx:
        players = idx.get("players", [])
        ps = [r for r in players if r[2] in ("QB", "RB", "WR", "TE") and (r[4] or 0) >= 2005]
        ps = sorted(ps, key=lambda r: -(r[6] or 0))[:TRIVIA_POOL]
        r = _rng(TRIVIA_SEED)
        for i in range(len(ps) - 1, 0, -1):
            j = int(r() * (i + 1))
            ps[i], ps[j] = ps[j], ps[i]
        _pool.update(m=idx, pool=[p[0] for p in ps], ids={p[0] for p in players})
    return _pool["pool"], _pool["ids"]


def trivia_today():
    return (dt.datetime.now(dt.timezone.utc).date() - TRIVIA_START).days + 1


def trivia_answer(n):
    pool, _ = trivia_pool()
    return pool[(n - 1) % len(pool)] if pool else None


# ---------- email ----------
def send_mail(to, subject, text, html, reply=None):
    if DEV:
        log(f"[dev] mail to {to}: {subject}\n{text}")
        return True
    sender = formataddr(("Fumbull", os.environ.get("MAIL_FROM", "signin@fumbull.com")))
    token = os.environ.get("POSTMARK_TOKEN")
    if token:  # Postmark's HTTPS API: works where a host blocks outgoing SMTP ports (DigitalOcean does on many droplets)
        req = urllib.request.Request("https://api.postmarkapp.com/email", method="POST", data=json.dumps({
            "From": sender, "To": to, "Subject": subject, "TextBody": text, "HtmlBody": html,
            **({"ReplyTo": reply} if reply else {}), "MessageStream": os.environ.get("POSTMARK_STREAM", "outbound"), "TrackOpens": False, "TrackLinks": "None"}).encode(),
            headers={"Accept": "application/json", "Content-Type": "application/json", "X-Postmark-Server-Token": token})
        try:
            with urllib.request.urlopen(req, timeout=20) as r:
                return r.status == 200
        except urllib.error.HTTPError as e:
            log("postmark failed", e.code, e.read()[:300].decode(errors="replace"))
        except Exception as e:
            log("postmark error", type(e).__name__, str(e)[:200])
        return False
    host = os.environ.get("SMTP_HOST")
    if not host:
        log("Neither POSTMARK_TOKEN nor SMTP_HOST is set; can't send sign-in emails")
        return False
    port = int(os.environ.get("SMTP_PORT", "587"))
    m = EmailMessage()
    m["Subject"], m["To"] = subject, to
    m["From"] = sender
    if reply:
        m["Reply-To"] = reply
    m["Message-ID"] = make_msgid(domain="fumbull.com")
    m.set_content(text)
    m.add_alternative(html, subtype="html")
    ctx = ssl.create_default_context()
    try:
        if port == 465:
            s = smtplib.SMTP_SSL(host, port, context=ctx, timeout=20)
        else:
            s = smtplib.SMTP(host, port, timeout=20)
            s.starttls(context=ctx)
        with s:
            if os.environ.get("SMTP_USER"):
                s.login(os.environ["SMTP_USER"], os.environ.get("SMTP_PASS", ""))
            s.send_message(m)
        return True
    except Exception as e:
        log("mail failed", type(e).__name__, str(e)[:200])
        return False


def signin_mail(link, name="Fumbull"):
    text = (f"Here's your link to sign in to {name}:\n\n{link}\n\nIt works once, for the next 15 minutes, in the browser "
            "where you asked for it or any other.\n\nIf you didn't ask to sign in, you can ignore this email. Nobody can "
            "sign in without this link.\n\nFumbull, never fumble the stats\nhttps://fumbull.com")
    html = (f'<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#17242a;max-width:480px">'
            f'<p style="font-size:20px;font-weight:bold;margin:0 0 12px">Sign in to {name} 🐂</p>'
            f'<p>Tap the button to sign in. It works once, for the next 15 minutes.</p>'
            f'<p><a href="{link}" style="display:inline-block;background:#C9533A;color:#fff;text-decoration:none;'
            f'padding:12px 22px;border-radius:8px;font-weight:bold">Sign in to {name}</a></p>'
            f'<p style="font-size:13px;color:#56656b">Or paste this link into your browser:<br>{link}</p>'
            f'<p style="font-size:13px;color:#56656b">If you didn\'t ask to sign in, ignore this email. Nobody can sign in '
            f'without this link.</p></div>')
    return text, html


# ---------- rate limits ----------
HITS, HITS_LOCK = {}, threading.Lock()


def limited(key, per_min):
    t = time.time()
    with HITS_LOCK:
        h = [x for x in HITS.get(key, []) if t - x < 60]
        h.append(t)
        HITS[key] = h
        if len(HITS) > 20000:
            HITS.clear()
        return len(h) > per_min


class Bad(Exception):
    def __init__(self, code, msg):
        super().__init__(msg)
        self.code, self.msg = code, msg


# --- small helpers the handlers share ---
def slow_down(key, per_min):
    if limited(key, per_min):
        raise Bad(429, "Slow down a little.")


def tidy(s):
    """A typed name or line of text with outer spaces gone and inner ones single."""
    return re.sub(r"\s+", " ", str(s)).strip()


def ranked(rows, key):
    """Rows in board order (key, then name) with a "rank", shared when the key ties."""
    rows = sorted(rows, key=lambda r: (key(r), r["name"].lower()))
    for i, r in enumerate(rows):
        r["rank"] = i + 1 if i == 0 or key(r) != key(rows[i - 1]) else rows[i - 1]["rank"]
    return rows


def league_names(c, lid):
    """(user id, name) for everyone in a league, so members who haven't played yet still show on its boards."""
    return c.execute("SELECT u.id, u.name FROM members m JOIN users u ON u.id = m.user_id WHERE m.league_id=? AND u.name IS NOT NULL", (lid,)).fetchall()


# ---------- API ----------
class API(BaseHTTPRequestHandler):
    server_version = "fumbull-accounts"

    def log_message(self, *a):
        pass

    def ip(self):
        return (self.headers.get("X-Forwarded-For") or self.client_address[0]).split(",")[0].strip()

    def reply(self, code, obj, cookie=None):
        body = json.dumps(obj, separators=(",", ":")).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        if cookie is not None:
            self.send_header("Set-Cookie", cookie)
        self.end_headers()
        self.wfile.write(body)

    def session_cookie(self):
        raw = self.headers.get("Cookie") or ""
        for part in raw.split(";"):
            k, _, v = part.strip().partition("=")
            if k == COOKIE and re.fullmatch(r"[A-Za-z0-9_-]{30,60}", v):
                return v
        return None

    def user(self, c):
        sid = self.session_cookie()
        if not sid:
            return None
        row = c.execute("SELECT u.id, u.name FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.hash=? AND s.expires>?",
                        (sha(sid), now())).fetchone()
        return {"id": row[0], "name": row[1]} if row else None

    def need_user(self, c):
        u = self.user(c)
        if not u:
            raise Bad(401, "Sign in first.")
        return u

    def need_named(self, c):
        u = self.need_user(c)
        if not u["name"]:
            raise Bad(400, "Pick a display name first.")
        return u

    def route(self, method):
        u = urlparse(self.path)
        path, q = u.path, {k: v[0] for k, v in parse_qs(u.query).items()}
        if not path.startswith("/api/"):
            raise Bad(404, "not found")
        return path[5:], q

    def do_GET(self):
        self.handle_req("GET")

    def do_POST(self):
        self.handle_req("POST")

    def handle_req(self, method):
        c = None
        try:
            # a draft room asks for changes every second or two, and an open chat every few seconds, and a whole house can be drafting on one connection
            if limited("draft:" + self.ip(), 900) if urlparse(self.path).path in ("/api/bestball/draft", "/api/full/chat") else limited(self.ip(), 120):
                raise Bad(429, "Too many requests. Wait a minute and try again.")
            path, q = self.route(method)
            body = {}
            if method == "POST":
                # Cross-site requests can't post here: the cookie is SameSite=Lax and the Origin has to be the site.
                origin = self.headers.get("Origin")
                if origin and origin not in (SITE, FANTASY) and not (DEV and origin.startswith("http://localhost")):
                    raise Bad(403, "bad origin")
                if not (self.headers.get("Content-Type") or "").startswith("application/json"):
                    raise Bad(415, "send JSON")
                n = int(self.headers.get("Content-Length") or 0)
                if n < 0 or n > MAX_BODY:
                    raise Bad(400, "bad body")
                try:
                    body = json.loads(self.rfile.read(n) or b"{}")
                except ValueError:
                    raise Bad(400, "bad json") from None
                if not isinstance(body, dict):
                    raise Bad(400, "bad json")
            c = db()
            fn = ROUTES.get((method, path))
            if not fn:
                raise Bad(404, "not found")
            out = fn(self, c, q, body)
            if isinstance(out, tuple):
                self.reply(200, out[0], out[1])
            else:
                self.reply(200, out)
        except Bad as e:
            self.reply(e.code, {"error": e.msg})
        except Exception as e:  # never leak details
            log("error", self.path, type(e).__name__, str(e)[:300])
            self.reply(500, {"error": "Something went wrong on our side. Try again in a minute."})
        finally:
            if c is not None:
                c.close()


def cookie(value, age):
    return f"{COOKIE}={value}; Path=/api/; Max-Age={age}; HttpOnly; SameSite=Lax" + ("" if DEV else "; Secure")


# --- auth ---
def auth_start(h, c, q, b):
    email = str(b.get("email", "")).strip()
    if len(email) > 254 or not EMAIL.match(email):
        raise Bad(400, "That doesn't look like an email address.")
    email = email.lower()
    ip = h.ip()
    if limited("mail:" + ip, 3):
        raise Bad(429, "Too many sign-in emails. Wait a minute and try again.")
    t = now()
    if c.execute("SELECT COUNT(*) FROM mail_log WHERE ip=? AND at>?", (sha(ip), t - 3600)).fetchone()[0] >= 8:
        raise Bad(429, "Too many sign-in emails from here. Try again in an hour.")
    if c.execute("SELECT COUNT(*) FROM mail_log WHERE email=? AND at>?", (sha(email), t - 3600)).fetchone()[0] >= 4:
        raise Bad(429, "We've sent several links to that address already. Check your inbox and spam folder, or try again in an hour.")
    if c.execute("SELECT COUNT(*) FROM mail_log WHERE at>?", (t - 86400,)).fetchone()[0] >= MAIL_CAP:
        raise Bad(503, "Sign-in emails are at today's limit. Try again tomorrow.")
    cleanup(c)
    token = secrets.token_urlsafe(32)
    c.execute("INSERT INTO tokens (hash, email, expires) VALUES (?,?,?)", (sha(token), email, t + TOKEN_TTL))
    c.execute("INSERT INTO mail_log (at, ip, email) VALUES (?,?,?)", (t, sha(ip), sha(email)))
    c.commit()
    # the link goes back to the site that asked, so it opens the right app
    fan = h.headers.get("Origin") == FANTASY
    name = "Fumbull Fantasy" if fan else "Fumbull"
    text, html = signin_mail(f"{FANTASY if fan else SITE}/#signin?t={token}", name)
    if not send_mail(email, f"Your {name} sign-in link", text, html):
        raise Bad(503, "We couldn't send the email just now. Try again in a few minutes.")
    return {"ok": True}


def auth_verify(h, c, q, b):
    token = str(b.get("t", ""))
    if limited("verify:" + h.ip(), 10):
        raise Bad(429, "Too many tries. Wait a minute.")
    if not re.fullmatch(r"[A-Za-z0-9_-]{30,60}", token):
        raise Bad(400, "That sign-in link isn't complete. Copy the whole link from the email.")
    row = c.execute("SELECT email FROM tokens WHERE hash=? AND expires>?", (sha(token), now())).fetchone()
    if not row:
        raise Bad(410, "That sign-in link has expired or was already used. Ask for a new one.")
    c.execute("DELETE FROM tokens WHERE hash=?", (sha(token),))
    email = row[0]
    u = c.execute("SELECT id FROM users WHERE email=?", (email,)).fetchone()
    if not u:
        c.execute("INSERT INTO users (email, name, created) VALUES (?,?,?)", (email, None, now()))
        u = c.execute("SELECT id FROM users WHERE email=?", (email,)).fetchone()
    sid = secrets.token_urlsafe(32)
    c.execute("INSERT INTO sessions (hash, user_id, expires) VALUES (?,?,?)", (sha(sid), u[0], now() + SESSION_TTL))
    c.commit()
    return me_payload(c, u[0]), cookie(sid, SESSION_TTL)


def auth_signout(h, c, q, b):
    sid = h.session_cookie()
    if sid:
        c.execute("DELETE FROM sessions WHERE hash=?", (sha(sid),))
        c.commit()
    return {"ok": True}, cookie("", 0)


def me_payload(c, uid):
    row = c.execute("SELECT id, name, email, created FROM users WHERE id=?", (uid,)).fetchone()
    if not row:
        return {"user": None}
    leagues = c.execute("""SELECT l.id, l.name, l.code, l.owner = ?, (SELECT COUNT(*) FROM members m2 WHERE m2.league_id = l.id)
                           FROM leagues l JOIN members m ON m.league_id = l.id WHERE m.user_id = ? ORDER BY l.name""", (uid, uid)).fetchall()
    e = row[2]
    at = e.index("@")
    masked = e[0] + "•" * max(1, min(6, at - 1)) + e[at:]  # shown to the account owner only
    return {"user": {"id": row[0], "name": row[1], "email": masked, "since": row[3]}, "profile": profile_cfg(c, uid),
            "leagues": [{"id": r[0], "name": r[1], "code": r[2], "owner": bool(r[3]), "size": r[4]} for r in leagues]}


def me(h, c, q, b):
    u = h.user(c)
    tc_save(c, 900)  # every page load comes through here, so each season's last results get saved
    return me_payload(c, u["id"]) if u else {"user": None}


def set_name(h, c, q, b):
    u = h.need_user(c)
    name = tidy(b.get("name", ""))
    if not NAME.match(name):
        raise Bad(400, "Use 3 to 20 letters, numbers, spaces, dots, dashes, or underscores, starting and ending with a letter or number.")
    if RESERVED.search(name):
        raise Bad(400, "That name is reserved. Pick another.")
    if c.execute("SELECT 1 FROM users WHERE name=? AND id<>?", (name, u["id"])).fetchone():
        raise Bad(409, "Someone already has that name. Pick another.")
    c.execute("UPDATE users SET name=? WHERE id=?", (name, u["id"]))
    c.commit()
    return me_payload(c, u["id"])


# --- alerts for one account's devices ---
def link_device(h, c, q, b):
    """Tie this browser's push address to the account signed in on it, or untie it with "off" set."""
    u, ep = h.need_user(c), str(b.get("endpoint", ""))
    if not ep.startswith("https://") or len(ep) > 1000:
        raise Bad(400, "That isn't a push address.")
    if b.get("off") is True:
        c.execute("DELETE FROM push_devices WHERE endpoint=?", (ep,))
    else:
        c.execute("INSERT INTO push_devices VALUES (?,?,?) ON CONFLICT(endpoint) DO UPDATE SET session=excluded.session, at=excluded.at",
                  (ep, sha(h.session_cookie()), now()))
        c.execute("""DELETE FROM push_devices WHERE endpoint IN (SELECT d.endpoint FROM push_devices d JOIN sessions s ON s.hash = d.session
                     WHERE s.user_id=? ORDER BY d.at DESC, d.rowid DESC LIMIT -1 OFFSET ?)""", (u["id"], MAX_DEVICES))
    c.commit()
    return {"ok": True}


def push_key():
    """Proves to the alert server that a message comes from here. The same as inner_key() in push/fumbull_push.py."""
    with open(PUSH_KEY, "rb") as f:
        return hashlib.sha256(b"fumbull-send:" + f.read()).hexdigest()


def push_to(uid, kind, msg, ttl):
    """Send an alert to every device where this account is signed in and that kind of alert (KINDS in push/fumbull_push.py) is
    on. ttl: how long it's worth delivering, in seconds. It can take a while, so call it in its own thread."""
    c = db()
    try:
        eps = [r[0] for r in c.execute("SELECT d.endpoint FROM push_devices d JOIN sessions s ON s.hash = d.session WHERE s.user_id=? AND s.expires>?", (uid, now()))]
        if not eps:
            return
        body = json.dumps({"kind": kind, "endpoints": eps, "msg": msg, "ttl": ttl}).encode()
        for wait in (0, 5, 20):  # the alert server may be restarting
            time.sleep(wait)
            try:
                with open(PUSH_ENV) as f:
                    port = int(re.search(r"^FUMBULL_PUSH_PORT=(\d+)", f.read(), re.M).group(1))
                req = urllib.request.Request(f"http://127.0.0.1:{port}/send", data=body, headers={"Content-Type": "application/json", "X-Fumbull-Key": push_key()})
                with urllib.request.urlopen(req, timeout=120) as r:
                    out = json.load(r)
                break
            except urllib.error.URLError as e:
                if not isinstance(getattr(e, "reason", None), ConnectionRefusedError) or wait == 20:
                    raise
        for ep in out["gone"]:
            c.execute("DELETE FROM push_devices WHERE endpoint=?", (ep,))
        c.commit()
    except Exception as e:  # noqa: BLE001 (an alert that can't go out never stops anything else)
        log(f"alert {kind}: {type(e).__name__}: {e}")
    finally:
        c.close()


def delete_user(c, uid):
    # leagues this person owns pass to the longest-standing member, or go if nobody else is in them
    for (lid,) in c.execute("SELECT id FROM leagues WHERE owner=?", (uid,)).fetchall():
        nxt = c.execute("SELECT user_id FROM members WHERE league_id=? AND user_id<>? ORDER BY joined LIMIT 1", (lid, uid)).fetchone()
        if nxt:
            c.execute("UPDATE leagues SET owner=? WHERE id=?", (nxt[0], lid))
        else:
            c.execute("DELETE FROM leagues WHERE id=?", (lid,))
    for (gid,) in c.execute("SELECT id FROM sq_grids WHERE owner=?", (uid,)).fetchall():  # the same for squares grids
        nxt = c.execute("SELECT user_id FROM sq_squares WHERE grid_id=? AND user_id<>? ORDER BY rowid LIMIT 1", (gid, uid)).fetchone()
        if nxt:
            c.execute("UPDATE sq_grids SET owner=? WHERE id=?", (nxt[0], gid))
    for (lid,) in c.execute("SELECT league_id FROM bb_seats WHERE user_id=?", (uid,)).fetchall():
        bb_drop(c, lid, uid)
    c.execute("DELETE FROM users WHERE id=?", (uid,))  # picks, trivia, sessions, memberships cascade
    c.commit()


def delete_me(h, c, q, b):
    u = h.need_user(c)
    if b.get("confirm") is not True:
        raise Bad(400, "confirm missing")
    delete_user(c, u["id"])
    return {"ok": True}, cookie("", 0)


# --- leagues ---
def member_of(c, uid, lid):
    return c.execute("SELECT 1 FROM members WHERE league_id=? AND user_id=?", (lid, uid)).fetchone() is not None


def league_create(h, c, q, b):
    u = h.need_named(c)
    name = tidy(b.get("name", ""))
    if not 3 <= len(name) <= 40 or not re.fullmatch(r"[\w .,'&!?#()-]+", name):
        raise Bad(400, "League names are 3 to 40 letters, numbers, spaces, and simple punctuation.")
    if c.execute("SELECT COUNT(*) FROM leagues WHERE owner=?", (u["id"],)).fetchone()[0] >= MAX_OWNED:
        raise Bad(400, f"You can run up to {MAX_OWNED} leagues.")
    if c.execute("SELECT COUNT(*) FROM members WHERE user_id=?", (u["id"],)).fetchone()[0] >= MAX_JOINED:
        raise Bad(400, f"You can be in up to {MAX_JOINED} leagues.")
    for _ in range(20):
        code = "".join(secrets.choice(CODE_ABC) for _ in range(8))
        if not c.execute("SELECT 1 FROM leagues WHERE code=?", (code,)).fetchone():
            break
    t = now()
    cur = c.execute("INSERT INTO leagues (name, code, owner, created) VALUES (?,?,?,?)", (name, code, u["id"], t))
    c.execute("INSERT INTO members (league_id, user_id, joined) VALUES (?,?,?)", (cur.lastrowid, u["id"], t))
    c.commit()
    return me_payload(c, u["id"])


def league_join(h, c, q, b):
    u = h.need_named(c)
    if limited("join:" + h.ip(), 10):
        raise Bad(429, "Too many tries. Wait a minute.")
    code = re.sub(r"[^A-Z0-9]", "", str(b.get("code", "")).upper())
    row = c.execute("SELECT id FROM leagues WHERE code=?", (code,)).fetchone()
    if not row:
        raise Bad(404, "No league has that code. Check it with whoever sent it.")
    if member_of(c, u["id"], row[0]):
        return me_payload(c, u["id"])
    if c.execute("SELECT COUNT(*) FROM members WHERE user_id=?", (u["id"],)).fetchone()[0] >= MAX_JOINED:
        raise Bad(400, f"You can be in up to {MAX_JOINED} leagues.")
    if c.execute("SELECT COUNT(*) FROM members WHERE league_id=?", (row[0],)).fetchone()[0] >= MAX_MEMBERS:
        raise Bad(400, "That league is full.")
    c.execute("INSERT INTO members (league_id, user_id, joined) VALUES (?,?,?)", (row[0], u["id"], now()))
    c.commit()
    return me_payload(c, u["id"])


def league_leave(h, c, q, b):
    u = h.need_user(c)
    lid = b.get("id")
    if not isinstance(lid, int) or not member_of(c, u["id"], lid):
        raise Bad(404, "You're not in that league.")
    c.execute("DELETE FROM members WHERE league_id=? AND user_id=?", (lid, u["id"]))
    if c.execute("SELECT owner FROM leagues WHERE id=?", (lid,)).fetchone()[0] == u["id"]:
        nxt = c.execute("SELECT user_id FROM members WHERE league_id=? ORDER BY joined LIMIT 1", (lid,)).fetchone()
        if nxt:
            c.execute("UPDATE leagues SET owner=? WHERE id=?", (nxt[0], lid))
        else:
            c.execute("DELETE FROM leagues WHERE id=?", (lid,))
    c.commit()
    return me_payload(c, u["id"])


def league_new_code(h, c, q, b):
    u = h.need_user(c)
    lid = b.get("id")
    row = c.execute("SELECT owner FROM leagues WHERE id=?", (lid if isinstance(lid, int) else -1,)).fetchone()
    if not row or row[0] != u["id"]:
        raise Bad(403, "Only the league's owner can change its code.")
    code = "".join(secrets.choice(CODE_ABC) for _ in range(8))
    c.execute("UPDATE leagues SET code=? WHERE id=?", (code, lid))
    c.commit()
    return me_payload(c, u["id"])


def league_scope(h, c, q):
    """(user, league id or None). A league board is only for its members."""
    u = h.user(c)
    lid = q.get("league")
    if not lid:
        return u, None
    if not u or not member_of(c, u["id"], whole(lid)):
        raise Bad(403, "That league's board is for its members.")
    return u, int(lid)


# --- pick'em ---
def pickem_week(h, c, q, b):
    u = h.user(c)
    S = schedule()
    weeks = sorted({g["wk"] for g in S.values() if g["wk"]})
    t = now()
    try:
        wk = int(q.get("wk", 0))
    except ValueError:
        wk = 0
    if wk not in weeks:  # default: the first week with a game still to play, else the last
        open_wks = [g["wk"] for g in S.values() if not locked(g, t)]
        wk = min(open_wks) if open_wks else (weeks[-1] if weeks else 0)
    games = sorted(((gid, g) for gid, g in S.items() if g["wk"] == wk), key=lambda x: (x[1]["ko"] or 0, x[0]))
    gids = [gid for gid, _ in games]
    mine = {}
    if u and gids:
        mine = dict(c.execute(f"SELECT gid, team FROM picks WHERE user_id=? AND gid IN ({','.join('?' * len(gids))})", (u["id"], *gids)).fetchall())
    split = {}
    lk = [gid for gid, g in games if locked(g, t)]
    if lk:  # how everyone picked, only once a game is locked
        for gid, team, n in c.execute(f"SELECT gid, team, COUNT(*) FROM picks WHERE gid IN ({','.join('?' * len(lk))}) GROUP BY gid, team", lk):
            split.setdefault(gid, {})[team] = n
    out = []
    for gid, g in games:
        w = winner(g)
        out.append({"gid": gid, "home": g["home"], "away": g["away"], "ko": g["ko"], "locked": locked(g, t), "st": g["st"],
                    "hs": g["hs"], "as": g["as"], "win": w, "mine": mine.get(gid), "split": split.get(gid, {})})
    return {"wk": wk, "weeks": weeks, "games": out, "now": t}


def pickem_pick(h, c, q, b):
    u = h.need_named(c)
    slow_down("pick:" + str(u["id"]), 60)
    gid, team = str(b.get("gid", "")), str(b.get("team", ""))
    g = schedule().get(gid) if GID.match(gid) else None
    if not g:
        raise Bad(404, "Unknown game.")
    if locked(g):
        raise Bad(409, "That game has kicked off, so its pick is locked.")
    if team == "":
        c.execute("DELETE FROM picks WHERE user_id=? AND gid=?", (u["id"], gid))
    elif team in (g["home"], g["away"]):
        c.execute("INSERT INTO picks (user_id, gid, team, at) VALUES (?,?,?,?) ON CONFLICT(user_id, gid) DO UPDATE SET team=excluded.team, at=excluded.at",
                  (u["id"], gid, team, now()))
    else:
        raise Bad(400, "Pick one of the two teams.")
    c.commit()
    return {"ok": True, "gid": gid, "mine": team or None}


def pickem_records(c, S, wk=0, lid=None, me_id=None):
    """Every player's graded record, best first, with shared ranks for tied records."""
    sql = "SELECT p.user_id, u.name, p.gid, p.team FROM picks p JOIN users u ON u.id = p.user_id WHERE u.name IS NOT NULL"
    args = []
    if lid:
        sql += " AND p.user_id IN (SELECT user_id FROM members WHERE league_id=?)"
        args.append(lid)
    rows = {}
    new = lambda uid, name: {"uid": uid, "name": name, "w": 0, "l": 0, "t": 0, "wkw": 0, "wkl": 0, "me": uid == me_id}
    for uid, name, gid, team in c.execute(sql, args):
        g = S.get(gid)
        if not g:
            continue
        r = rows.setdefault(uid, new(uid, name))
        w = winner(g)
        if w is None:
            continue
        k = "t" if w == "TIE" else "w" if w == team else "l"
        r[k] += 1
        if g["wk"] == wk and k != "t":
            r["wk" + k] += 1
    if lid:  # league members who haven't picked yet still show
        for uid, name in league_names(c, lid):
            rows.setdefault(uid, new(uid, name))
    out = ranked(rows.values(), lambda r: (-r["w"], r["l"]))
    return out


def public_ids(c):
    return {uid for uid, cfg in c.execute("SELECT user_id, cfg FROM profiles") if json.loads(cfg).get("public")}


def pickem_board(h, c, q, b):
    u, lid = league_scope(h, c, q)
    try:
        wk = int(q.get("wk", 0))
    except ValueError:
        wk = 0
    recs = pickem_records(c, schedule(), wk, lid, u and u["id"])
    pub = public_ids(c)
    out = [{"name": r["name"], "w": r["w"], "l": r["l"], "t": r["t"], "wkw": r["wkw"], "wkl": r["wkl"], "me": r["me"], "rank": r["rank"],
            "pub": r["uid"] in pub} for r in recs]
    mine = next((r for r in out if r["me"]), None)
    week = sorted([r for r in out if r["wkw"] or r["wkl"]], key=lambda r: (-r["wkw"], r["wkl"], r["name"].lower()))[:25]
    return {"players": len(out), "season": out[:100], "you": mine, "week": week, "wk": wk}


# --- survivor pool ---
SV_FIRST = 2027  # the first season with a pool


def all_games():
    """schedule() plus next season's games. next-schedule.json has those before the rest of the site moves to that season;
    teams.json and live.json win once they have the same game."""
    S = {}
    for gid, wk, home, away, ko, hs, as_ in (data("next-schedule.json") or {}).get("games", []):
        S[gid] = {"wk": wk, "home": home, "away": away, "ko": iso(ko or ""), "hs": hs, "as": as_, "st": "scheduled" if hs is None or as_ is None else "final"}
    for gid, g in schedule().items():
        if g["st"] != "scheduled" or S.get(gid, g)["st"] == "scheduled":
            S[gid] = g
    return S


def sv_field(t=None):
    """(season, weeks): weeks is {wk: {team: game}}, or empty while there's no season to play."""
    t, S = now() if t is None else t, all_games()
    season = max((int(gid[:4]) for gid in S), default=0)
    weeks = {}
    if season >= SV_FIRST:
        for gid, g in S.items():
            if g["wk"] and int(gid[:4]) == season:
                g = {**g, "gid": gid, "locked": locked(g, t), "win": winner(g)}
                weeks.setdefault(g["wk"], {}).update({g["home"]: g, g["away"]: g})
    return season, dict(sorted(weeks.items()))


def sv_begun(g, t):
    """Kicked off for sure. A game with no kickoff time yet counts as locked, but must not end anyone's run."""
    return g["st"] != "scheduled" or (g["ko"] is not None and t >= g["ko"])


def sv_run(weeks, picks, t):
    """One player's run from {wk: team}. It starts at their first pick, and the first loss, tie, or week with no pick
    ends it. "res" per week: win, loss, tie, missed, void (the game was called off, so the week is safe but earns
    nothing), or None while it's undecided."""
    r = {"start": min(picks) if picks else None, "n": 0, "out": None, "why": None, "res": {}}
    for wk, games in weeks.items():
        if r["start"] is None or wk < r["start"]:
            continue
        team, res = picks.get(wk), None
        if team is None:
            if all(sv_begun(g, t) for g in games.values()):
                res = "missed"
        elif team not in games:
            res = "void"
        elif games[team]["win"]:
            res = "win" if games[team]["win"] == team else "tie" if games[team]["win"] == "TIE" else "loss"
        r["res"][wk] = res
        if res == "win":
            r["n"] += 1
        elif res in ("loss", "tie", "missed"):
            r["out"], r["why"] = wk, res
            break
    return r


def sv_now(weeks):
    """The week to show first: the earliest with a game still open for picks, else the last."""
    return next((wk for wk, gs in weeks.items() if any(not g["locked"] for g in gs.values())), max(weeks, default=0))


def survivor_week(h, c, q, b):
    u, t = h.user(c), now()
    season, weeks = sv_field(t)
    if not weeks:
        return {"open": False, "season": SV_FIRST}
    wk = int(q["wk"]) if re.fullmatch(r"\d{1,2}", q.get("wk", "")) else 0
    cur = sv_now(weeks)
    if wk not in weeks:
        wk = cur
    you = None
    if u:
        picks = dict(c.execute("SELECT wk, team FROM survivor WHERE user_id=? AND season=?", (u["id"], season)))
        r = sv_run(weeks, picks, t)
        rows = []
        for w in sorted(set(picks) | {w for w, x in r["res"].items() if x}):
            g = weeks.get(w, {}).get(picks.get(w))
            rows.append({"wk": w, "team": picks.get(w), "res": r["res"].get(w), "locked": g["locked"] if g else w in r["res"],
                         "opp": (g["away"] if g["home"] == picks[w] else g["home"]) if g else None, "home": bool(g) and g["home"] == picks[w]})
        you = {"n": r["n"], "start": r["start"], "out": r["out"], "why": r["why"], "picks": rows}
    split = dict(c.execute("SELECT team, COUNT(*) FROM survivor WHERE season=? AND wk=? GROUP BY team", (season, wk)))
    games = sorted({g["gid"]: g for g in weeks[wk].values()}.values(), key=lambda g: (g["ko"] or 0, g["gid"]))
    return {"open": True, "season": season, "weeks": list(weeks), "wk": wk, "cur": cur, "you": you, "now": t, "games": [
        {**{k: g[k] for k in ("gid", "home", "away", "ko", "locked", "st", "hs", "as", "win")},
         "split": {x: split.get(x, 0) for x in (g["home"], g["away"])} if g["locked"] else {}} for g in games]}


def survivor_pick(h, c, q, b):
    u = h.need_named(c)
    slow_down("survivor:" + str(u["id"]), 60)
    wk, team, t = b.get("wk"), str(b.get("team", "")), now()
    c.execute("BEGIN IMMEDIATE")  # two taps at once can't both read the old picks
    season, weeks = sv_field(t)
    if not weeks:
        raise Bad(409, "The survivor pool isn't open yet.")
    if type(wk) is not int or wk not in weeks:
        raise Bad(404, "Unknown week.")
    picks = dict(c.execute("SELECT wk, team FROM survivor WHERE user_id=? AND season=?", (u["id"], season)))
    run, games = sv_run(weeks, picks, t), weeks[wk]
    fixed = lambda w: picks[w] not in weeks.get(w, {}) or weeks[w][picks[w]]["locked"]
    if run["out"]:
        raise Bad(409, f"Your run ended in week {run['out']}.")
    if wk in picks and fixed(wk):
        raise Bad(409, "Your pick for that week is locked.")
    if team:
        if team not in games:
            raise Bad(400, "That team doesn't play that week.")
        if games[team]["locked"]:
            raise Bad(409, "That game has kicked off, so pick another.")
        used = next((w for w, x in picks.items() if x == team and w != wk), None)
        if used is not None:
            if fixed(used):
                raise Bad(409, f"You already used that team in week {used}.")
            c.execute("DELETE FROM survivor WHERE user_id=? AND season=? AND wk=?", (u["id"], season, used))  # planned ahead: it moves here
        c.execute("""INSERT INTO survivor (user_id, season, wk, team, at) VALUES (?,?,?,?,?)
                     ON CONFLICT(user_id, season, wk) DO UPDATE SET team=excluded.team, at=excluded.at""", (u["id"], season, wk, team, t))
    else:
        c.execute("DELETE FROM survivor WHERE user_id=? AND season=? AND wk=?", (u["id"], season, wk))
    c.commit()
    return {"ok": True}


def survivor_board(h, c, q, b):
    """Most weeks survived first, and players still in ahead of players who are out. Picks show once their game locks."""
    u, lid = league_scope(h, c, q)
    t, me_id = now(), u and u["id"]
    season, weeks = sv_field(t)
    if not weeks:
        return {"players": 0, "alive": 0, "rows": [], "you": None, "wk": 0, "over": False}
    where, args = "u.name IS NOT NULL", [season]
    if lid:
        where += " AND s.user_id IN (SELECT user_id FROM members WHERE league_id=?)"
        args.append(lid)
    names, picks = {}, {}
    for uid, name, wk, team in c.execute(f"SELECT s.user_id, u.name, s.wk, s.team FROM survivor s JOIN users u ON u.id = s.user_id WHERE s.season=? AND {where}", args):
        names[uid] = name
        picks.setdefault(uid, {})[wk] = team
    if lid:  # league members who haven't picked yet still show
        names.update(league_names(c, lid))
    cur, pub, rows = sv_now(weeks), public_ids(c), []
    for uid, name in names.items():
        p = picks.get(uid, {})
        r = sv_run(weeks, p, t)
        seen = [{"wk": w, "team": p.get(w), "res": x} for w, x in r["res"].items() if w not in p or p[w] not in weeks[w] or weeks[w][p[w]]["locked"]]
        rows.append({"name": name, "me": uid == me_id, "pub": uid in pub, "n": r["n"], "start": r["start"], "out": r["out"], "why": r["why"],
                     "in": cur in p, "picks": [x for x in seen if x["team"] or x["res"]]})
    key = lambda r: (r["start"] is None, -r["n"], r["out"] is not None)
    rows = ranked(rows, key)
    return {"players": sum(r["start"] is not None for r in rows), "alive": sum(r["start"] is not None and r["out"] is None for r in rows),
            "rows": rows[:100], "you": next((r for r in rows if r["me"]), None), "wk": cur,
            "over": all(g["st"] == "final" for gs in weeks.values() for g in gs.values())}


# --- predict the standings ---
ST_FIRST = 2027  # the first season with predictions
ST_GAMES = 17


def st_tally(games):
    """{team: [wins, losses, ties]} from finished games."""
    out = {}
    for g in games:
        w = winner(g)
        if w:
            for x in (g["home"], g["away"]):
                out.setdefault(x, [0, 0, 0])[2 if w == "TIE" else 0 if w == x else 1] += 1
    return out


def st_records(season, S):
    """{team: [wins, losses, ties]} for any season: this one's games, or the history files once the site has moved on."""
    games = [g for gid, g in S.items() if int(gid[:4]) == season]
    if games:
        return st_tally(games)
    return {t["id"]: [t["w"], t["l"], t["t"]] for t in (data(f"history/season-{season}.json") or {}).get("teams", [])}


def st_field(want=None):
    """One season's state. "n" is games per team, "lock" the first kickoff (None until the schedule is out), "rec" every
    team's record so far, and "last" the season before's. The next season opens once one is over."""
    S, t = all_games(), now()
    cur = max([ST_FIRST] + [int(gid[:4]) for gid in S])
    games = lambda y: [g for gid, g in S.items() if int(gid[:4]) == y]
    over = lambda y: bool(games(y)) and all(g["st"] == "final" for g in games(y))
    seasons = list(range(ST_FIRST, cur + (2 if over(cur) else 1)))
    season = want if want in seasons else cur
    G, played = games(season), {}
    for g in G:
        for x in (g["home"], g["away"]):
            played[x] = played.get(x, 0) + 1
    lock = min((g["ko"] for g in G if g["ko"] is not None), default=None)
    past = season < cur and not G  # the site has moved on to a later season
    return {"season": season, "seasons": seasons, "n": max(played.values(), default=ST_GAMES), "lock": lock,
            "locked": past or any(g["st"] != "scheduled" for g in G) or (lock is not None and t >= lock),
            "over": past or over(season), "rec": st_records(season, S), "last": st_records(season - 1, S)}


def st_teams():
    return {t["id"] for t in data("teams.json") or []}


def st_score(F, wins):
    """(games off, exact records). A tie is half a win, and a team nobody guessed counts as half its games. Until the season
    is over each team is judged on its pace: its share of wins so far over a full season."""
    off = exact = 0
    for team, (w, l, d) in F["rec"].items():
        real = w + d / 2 if F["over"] else (w + d / 2) / (w + l + d) * F["n"]
        gap = abs(wins.get(team, F["n"] / 2) - real)
        off += gap
        exact += F["over"] and gap == 0
    return round(off, 1), exact


def st_ranks(c, F, lid=None):
    """Every sheet for a locked season, best first: [{uid, name, off, exact, done, rank}]. Fewest games off wins, then most
    exact records."""
    sql, args = "SELECT s.user_id, u.name, s.wins FROM standings s JOIN users u ON u.id = s.user_id WHERE s.season=? AND u.name IS NOT NULL", [F["season"]]
    if lid:
        sql += " AND s.user_id IN (SELECT user_id FROM members WHERE league_id=?)"
        args.append(lid)
    rows = []
    for uid, name, raw in c.execute(sql, args):
        p = json.loads(raw)
        off, exact = st_score(F, p)
        rows.append({"uid": uid, "name": name, "off": off, "exact": exact, "done": len(p)})
    return ranked(rows, lambda r: (r["off"], -r["exact"]))


def st_want(q):
    return int(q["season"]) if re.fullmatch(r"\d{4}", q.get("season", "")) else None


def standings_get(h, c, q, b):
    u, F = h.user(c), st_field(st_want(q))
    mine, avg, n = None, {}, 0
    if u:
        r = c.execute("SELECT wins FROM standings WHERE user_id=? AND season=?", (u["id"], F["season"])).fetchone()
        mine = json.loads(r[0]) if r else None
    if F["locked"]:  # what everyone guessed on average, only once sheets are locked
        got = {}
        for (raw,) in c.execute("SELECT wins FROM standings WHERE season=?", (F["season"],)):
            n += 1
            for team, w in json.loads(raw).items():
                got.setdefault(team, []).append(w)
        avg = {team: round(sum(v) / len(v), 1) for team, v in got.items()}
    return {"field": F, "mine": mine, "avg": avg, "sheets": n, "now": now()}


def standings_save(h, c, q, b):
    u = h.need_named(c)
    slow_down("standings:" + str(u["id"]), 90)
    season, p = b.get("season"), b.get("wins")
    F = st_field(season)
    if type(season) is not int or F["season"] != season:
        raise Bad(409, "That season isn't open for predictions.")
    if F["locked"]:
        raise Bad(409, "The season has started, so predictions are locked.")
    teams = st_teams()
    if not isinstance(p, dict) or not all(k in teams and type(v) is int and 0 <= v <= F["n"] for k, v in p.items()):
        raise Bad(400, "Those records don't fit the season. Reload the page and try again.")
    if p:
        c.execute("""INSERT INTO standings (user_id, season, wins, at) VALUES (?,?,?,?)
                     ON CONFLICT(user_id, season) DO UPDATE SET wins=excluded.wins, at=excluded.at""",
                  (u["id"], season, json.dumps(p, separators=(",", ":")), now()))
    else:
        c.execute("DELETE FROM standings WHERE user_id=? AND season=?", (u["id"], season))
    c.commit()
    return {"ok": True}


def standings_board(h, c, q, b):
    """Before the lock: who has a sheet in, and how full it is. After: games off, and exact records once the season is over."""
    u, lid = league_scope(h, c, q)
    F, me_id, pub = st_field(st_want(q)), u and u["id"], public_ids(c)
    rows = st_ranks(c, F, lid)
    if not F["locked"]:
        rows = ranked([{k: r[k] for k in ("uid", "name", "done")} for r in rows], lambda r: -r["done"])
    count = len(rows)
    if lid:  # league members without a sheet still show, last
        have = {r["uid"] for r in rows}
        rows += [{"uid": uid, "name": n, "done": 0, "rank": None} for uid, n in league_names(c, lid) if uid not in have]
    for r in rows:
        uid = r.pop("uid")
        r.update(me=uid == me_id, pub=uid in pub)
    return {"season": F["season"], "players": count, "locked": F["locked"], "over": F["over"], "rows": rows[:100],
            "you": next((r for r in rows if r["me"]), None)}


def standings_view(h, c, q, b):
    """Someone's sheet by display name, only after sheets lock."""
    F, name = st_field(st_want(q)), tidy(q.get("name", ""))
    if not F["locked"]:
        raise Bad(403, "Other people's predictions open once the season starts.")
    r = c.execute("SELECT u.name, s.wins FROM standings s JOIN users u ON u.id = s.user_id WHERE s.season=? AND u.name=?", (F["season"], name)).fetchone()
    if not r:
        raise Bad(404, "No predictions with that name.")
    return {"name": r[0], "wins": json.loads(r[1])}


# --- playoff bracket challenge ---
BR_PTS = {"WC": 1, "DIV": 2, "CON": 4, "SB": 8}


def br_field():
    """The newest copy of this season's field, or an empty one that isn't set."""
    season = (data("meta.json") or {}).get("season")
    got = [b for b in (data("bracket.json"), data("bracket-live.json")) if b and b.get("season") == season]
    return max(got, key=lambda b: b["built"]) if got else {"season": season, "set": False, "seeds": None, "lock": None, "games": []}


def br_locked(B, t=None):
    ko = iso(B["lock"] or "")
    return (ko is not None and (now() if t is None else t) >= ko) or any(g["st"] != "scheduled" for g in B["games"])


def br_matchups(seeds, picks):
    """{round: [(team, team), ...]} for the picks so far, reseeding after the wild card round: the 1 seed gets the
    lowest seed left. A round's games appear once the picks before them settle who's in it (same as web/challenge.js)."""
    out, champs = {"WC": [], "DIV": [], "CON": [], "SB": []}, []
    for c in ("AFC", "NFC"):
        s = seeds[c]
        out["WC"] += [(s[1], s[6]), (s[2], s[5]), (s[3], s[4])]
        left = [t for t in s[1:] if t in picks["WC"]]  # in seed order
        if len(left) != 3:
            continue
        div = [(s[0], left[2]), (left[0], left[1])]
        out["DIV"] += div
        won = [t for t in s if t in picks["DIV"] and any(t in m for m in div)]
        if len(won) != 2:
            continue
        out["CON"].append(tuple(won))
        champs += [t for t in won if t in picks["CON"]]
    if len(champs) == 2:
        out["SB"].append(tuple(champs))
    return out


def br_check(seeds, p):
    """The picks as {round: [teams]}, or Bad if they aren't a possible bracket (unfinished is fine)."""
    if not isinstance(p, dict) or not all(isinstance(p.get(r, []), list) and all(isinstance(t, str) for t in p.get(r, [])) for r in BR_PTS):
        raise Bad(400, "bad picks")
    p = {r: p.get(r, []) for r in BR_PTS}
    M = br_matchups(seeds, p)
    for r, ts in p.items():
        if len(ts) != len(set(ts)) or any(sum(t in m for t in ts) > 1 for m in M[r]) or any(not any(t in m for m in M[r]) for t in ts):
            raise Bad(400, "Those picks don't fit together. Reload the page and try again.")
    return p


def br_wins(B):
    return {r: {g["win"] for g in B["games"] if g["rd"] == r and g["win"]} for r in BR_PTS}


def br_score(p, W):
    return sum(BR_PTS[r] * len(W[r] & set(p[r])) for r in BR_PTS)


def br_outcomes(seeds, W):
    """Every way each conference can still finish, as [(wild card winners, divisional winners, champion), ...]."""
    out = []
    for c in ("AFC", "NFC"):
        s, res = seeds[c], []
        ways = lambda games, won: itertools.product(*[[t for t in g if t in won] or list(g) for g in games])
        for wc in ways([(s[1], s[6]), (s[2], s[5]), (s[3], s[4])], W["WC"]):
            left = sorted(wc, key=s.index)
            for dv in ways([(s[0], left[2]), (left[0], left[1])], W["DIV"]):
                for (champ,) in ways([dv], W["CON"]):
                    res.append((set(wc), set(dv), champ))
        out.append(res)
    return out


def br_best(p, outs, W):
    """The most points these picks can still finish with."""
    sb = p["SB"][0] if p["SB"] else None
    if W["SB"]:
        return br_score(p, W)
    total, bonus = 0, 0
    for res in outs:
        top = with_sb = 0
        for wc, dv, champ in res:
            v = len(wc & set(p["WC"])) + 2 * len(dv & set(p["DIV"])) + 4 * (champ in p["CON"])
            top = max(top, v)
            if champ == sb:
                with_sb = max(with_sb, v + 8)
        total += top
        bonus = max(bonus, with_sb - top)
    return total + bonus


def br_final_total(B):
    g = next((g for g in B["games"] if g["rd"] == "SB" and g["win"]), None)
    return g["as"] + g["hs"] if g else None


def bracket_get(h, c, q, b):
    u, B = h.user(c), br_field()
    lock, mine, champs, n = B["set"] and br_locked(B), None, {}, 0
    if u:
        r = c.execute("SELECT picks, tb, at FROM brackets WHERE user_id=? AND season=?", (u["id"], B["season"])).fetchone()
        mine = {"picks": json.loads(r[0]), "tb": r[1], "at": r[2]} if r else None
    if lock:  # how everyone picked, only once brackets are locked
        for (raw,) in c.execute("SELECT picks FROM brackets WHERE season=?", (B["season"],)):
            n += 1
            for t in json.loads(raw)["SB"]:
                champs[t] = champs.get(t, 0) + 1
    return {"field": B, "locked": lock, "mine": mine, "champs": champs, "brackets": n, "now": now()}


def bracket_save(h, c, q, b):
    u = h.need_named(c)
    slow_down("bracket:" + str(u["id"]), 60)
    B = br_field()
    if not B["set"]:
        raise Bad(409, "Brackets open once all 14 playoff teams are set.")
    if br_locked(B):
        raise Bad(409, "The playoffs have started, so brackets are locked.")
    p, tb = br_check(B["seeds"], b.get("picks")), b.get("tb")
    if tb is not None and (type(tb) is not int or not 0 <= tb <= 200):
        raise Bad(400, "The tiebreaker is total points in the Super Bowl, 0 to 200.")
    if any(p.values()) or tb is not None:
        c.execute("""INSERT INTO brackets (user_id, season, picks, tb, at) VALUES (?,?,?,?,?)
                     ON CONFLICT(user_id, season) DO UPDATE SET picks=excluded.picks, tb=excluded.tb, at=excluded.at""",
                  (u["id"], B["season"], json.dumps(p, separators=(",", ":")), tb, now()))
    else:
        c.execute("DELETE FROM brackets WHERE user_id=? AND season=?", (u["id"], B["season"]))
    c.commit()
    return {"ok": True}


def bracket_board(h, c, q, b):
    """Before the lock: who has a bracket in, and how finished it is. After: points, best possible finish, and champion pick."""
    u, lid = league_scope(h, c, q)
    B, me_id = br_field(), u and u["id"]
    lock, total = B["set"] and br_locked(B), br_final_total(B)
    sql, args = "SELECT b.user_id, u.name, b.picks, b.tb FROM brackets b JOIN users u ON u.id = b.user_id WHERE b.season=? AND u.name IS NOT NULL", [B["season"]]
    if lid:
        sql += " AND b.user_id IN (SELECT user_id FROM members WHERE league_id=?)"
        args.append(lid)
    W, pub, rows = br_wins(B), public_ids(c), []
    outs = br_outcomes(B["seeds"], W) if lock else None
    for uid, name, raw, tb in c.execute(sql, args).fetchall():
        p = json.loads(raw)
        r = {"name": name, "me": uid == me_id, "pub": uid in pub, "done": sum(len(v) for v in p.values())}
        if lock:
            r.update(pts=br_score(p, W), best=br_best(p, outs, W), champ=p["SB"][0] if p["SB"] else None, tb=tb,
                     right={k: len(W[k] & set(p[k])) for k in BR_PTS},
                     off=None if total is None else abs(tb - total) if tb is not None else 999)
        rows.append(r)
    if lid:  # league members without a bracket still show
        have = {r["name"] for r in rows}
        rows += [{"name": n, "me": uid == me_id, "pub": uid in pub, "done": 0, **({"pts": 0, "best": 0, "champ": None, "tb": None,
                  "right": dict.fromkeys(BR_PTS, 0), "off": None if total is None else 999} if lock else {})} for uid, n in
                 league_names(c, lid) if n not in have]
    key = (lambda r: (-r["pts"], r["off"] or 0)) if lock else (lambda r: -r["done"])
    rows = ranked(rows, key)
    return {"players": len(rows), "rows": rows[:100], "you": next((r for r in rows if r["me"]), None), "locked": lock, "total": total}


def bracket_view(h, c, q, b):
    """Someone's bracket by display name, only after brackets lock."""
    B, name = br_field(), tidy(q.get("name", ""))
    if not (B["set"] and br_locked(B)):
        raise Bad(403, "Other people's brackets open once the playoffs start.")
    r = c.execute("SELECT u.name, b.picks, b.tb FROM brackets b JOIN users u ON u.id = b.user_id WHERE b.season=? AND u.name=?", (B["season"], name)).fetchone()
    if not r:
        raise Bad(404, "No bracket with that name.")
    p = json.loads(r[1])
    return {"name": r[0], "picks": p, "tb": r[2], "pts": br_score(p, br_wins(B)), "best": br_best(p, br_outcomes(B["seeds"], br_wins(B)), br_wins(B))}


# --- Super Bowl squares and prop sheet ---
SQ_GRIDS = 10  # grids one person can run each season
SQ_GUEST = re.compile(r"^[^\W_][\w .'-]{0,19}$")


def sb_state(season=None):
    """The Super Bowl as far as it's known: {"season", "a", "h", "ko", "st", "score", "q", "res", "set", "locked"}."""
    B = br_field()
    season = season or B["season"]
    out = {"season": season, "a": None, "h": None, "ko": None, "st": "scheduled", "score": None, "q": [], "res": {}}
    g = next((g for g in B["games"] if g["rd"] == "SB"), None) if B["season"] == season else None
    if g:
        out.update(a=g["a"], h=g["h"], ko=iso(g.get("ko") or ""), st=g["st"])
        if g["st"] != "scheduled":
            out["score"] = [g["as"], g["hs"]]
    L = data("superbowl-live.json")
    if L and L.get("season") == season:
        out.update(a=L["a"], h=L["h"], score=L["score"], q=L["q"], res=dict(L["res"]))
        out["st"] = "final" if L["st"] == "final" else "live"
    hand = (data("superbowl-hand.json") or {}).get(str(season)) or {}
    out["res"].update(hand.get("res") or {})
    out["q"] = hand.get("q") or out["q"]
    out["set"] = bool(out["a"] and out["h"])
    out["locked"] = season < B["season"] or out["st"] != "scheduled" or (out["ko"] is not None and now() >= out["ko"])
    conf = {t["id"]: t["conf"] for t in data("teams.json") or []}
    if out["set"] and conf.get(out["a"]) == "NFC":  # always the AFC team first, whoever is listed at home
        flip = lambda x: x and x[::-1]
        out.update(a=out["h"], h=out["a"], score=flip(out["score"]), q=[flip(x) for x in out["q"]])
    out["afc"], out["nfc"] = out.pop("a"), out.pop("h")
    return out


def sq_grid(c, code):
    code = re.sub(r"[^A-Z0-9]", "", str(code).upper())
    r = c.execute("SELECT id, code, season, name, owner, max, afc, nfc FROM sq_grids WHERE code=?", (code,)).fetchone()
    if not r:
        raise Bad(404, "No squares grid has that link. Check it with whoever sent it.")
    return dict(zip(("id", "code", "season", "name", "owner", "max", "afc", "nfc"), r))


def sq_draw(c, g):
    """Give the grid its digits, once: whoever gets there first wins."""
    rnd, d = secrets.SystemRandom(), list("0123456789")
    pick = lambda: "".join(rnd.sample(d, 10))
    c.execute("UPDATE sq_grids SET afc=?, nfc=? WHERE id=? AND afc IS NULL", (pick(), pick(), g["id"]))
    c.commit()
    g["afc"], g["nfc"] = c.execute("SELECT afc, nfc FROM sq_grids WHERE id=?", (g["id"],)).fetchone()


def sq_payload(c, g, u):
    sb = sb_state(g["season"])
    if sb["locked"] and not g["afc"]:
        sq_draw(c, g)
    names, squares = [], [None] * 100  # squares hold an index into names
    seen = {}
    for i, uid, guest, name in c.execute("SELECT s.i, s.user_id, s.guest, u.name FROM sq_squares s LEFT JOIN users u ON u.id = s.user_id WHERE s.grid_id=? ORDER BY s.i", (g["id"],)):
        k = (uid, guest)
        if k not in seen:
            seen[k] = len(names)
            names.append({"name": guest or name or "Player", **({"guest": True} if guest else {}), **({"me": True} if u and uid == u["id"] else {})})
        squares[i] = seen[k]
    owner = c.execute("SELECT name FROM users WHERE id=?", (g["owner"],)).fetchone()
    return {"code": g["code"], "name": g["name"], "season": g["season"], "max": g["max"], "host": owner[0] if owner else None,
            "owner": bool(u and u["id"] == g["owner"]), "afc": g["afc"], "nfc": g["nfc"], "names": names, "squares": squares, "sb": sb}


def sq_change(h, c, b, owner=False):
    """(user, grid) for a change to a grid that can still change."""
    u = h.need_named(c)
    slow_down("squares:" + str(u["id"]), 90)
    g = sq_grid(c, b.get("code", ""))
    if owner and g["owner"] != u["id"]:
        raise Bad(403, "Only the person who started this grid can do that.")
    if g["afc"]:
        raise Bad(409, "The numbers are drawn, so the squares are locked.")
    if sb_state(g["season"])["locked"]:
        raise Bad(409, "The Super Bowl has started, so the squares are locked.")
    return u, g


def squares_get(h, c, q, b):
    return sq_payload(c, sq_grid(c, q.get("code", "")), h.user(c))


def squares_mine(h, c, q, b):
    """The grids this person runs or has a square in, this season."""
    u, season = h.need_user(c), br_field()["season"]
    rows = c.execute("""SELECT g.code, g.name, g.owner = ?, g.afc IS NOT NULL, (SELECT COUNT(*) FROM sq_squares s WHERE s.grid_id = g.id),
                               (SELECT COUNT(*) FROM sq_squares s WHERE s.grid_id = g.id AND s.user_id = ?) AS mine
                        FROM sq_grids g WHERE g.season = ? AND (g.owner = ? OR mine > 0) ORDER BY g.created DESC""", (u["id"], u["id"], season, u["id"])).fetchall()
    return {"grids": [{"code": r[0], "name": r[1], "owner": bool(r[2]), "drawn": bool(r[3]), "taken": r[4], "mine": r[5]} for r in rows]}


def squares_create(h, c, q, b):
    u = h.need_named(c)
    name, cap, season = tidy(b.get("name", "")), b.get("max"), br_field()["season"]
    if not 3 <= len(name) <= 40 or not re.fullmatch(r"[\w .,'&!?#()-]+", name):
        raise Bad(400, "Grid names are 3 to 40 letters, numbers, spaces, and simple punctuation.")
    if type(cap) is not int or not 1 <= cap <= 100:
        raise Bad(400, "Squares per person is a number from 1 to 100.")
    if sb_state(season)["locked"]:
        raise Bad(409, "This season's Super Bowl has started. New grids open next season.")
    if c.execute("SELECT COUNT(*) FROM sq_grids WHERE owner=? AND season=?", (u["id"], season)).fetchone()[0] >= SQ_GRIDS:
        raise Bad(400, f"You can run up to {SQ_GRIDS} grids a season.")
    code = "".join(secrets.choice(CODE_ABC) for _ in range(10))
    c.execute("INSERT INTO sq_grids (code, season, name, owner, max, created) VALUES (?,?,?,?,?,?)", (code, season, name, u["id"], cap, now()))
    c.commit()
    return {"code": code}


def squares_pick(h, c, q, b):
    """Claim a free square or let one go. The owner can claim for a guest by name, and clear anyone's square."""
    u, g = sq_change(h, c, b)
    i, guest, boss = b.get("i"), tidy(b.get("guest") or ""), g["owner"] == u["id"]
    if type(i) is not int or not 0 <= i <= 99:
        raise Bad(400, "Pick a square on the grid.")
    if b.get("on") is not True:
        r = c.execute("SELECT user_id FROM sq_squares WHERE grid_id=? AND i=?", (g["id"], i)).fetchone()
        if r and not boss and r[0] != u["id"]:
            raise Bad(403, "That square is someone else's.")
        c.execute("DELETE FROM sq_squares WHERE grid_id=? AND i=?" + ("" if boss else " AND user_id=?"), (g["id"], i) if boss else (g["id"], i, u["id"]))
        c.commit()
        return sq_payload(c, g, u)
    if guest:
        if not boss:
            raise Bad(403, "Only the person who started this grid can add names.")
        if not SQ_GUEST.match(guest):
            raise Bad(400, "Names are up to 20 letters, numbers, spaces, dots, and dashes.")
    row = (None, guest) if guest else (u["id"], None)
    if not c.execute("INSERT INTO sq_squares (grid_id, i, user_id, guest) VALUES (?,?,?,?) ON CONFLICT DO NOTHING", (g["id"], i, *row)).rowcount:
        raise Bad(409, "Someone just took that square. Pick another.")
    if c.execute("SELECT COUNT(*) FROM sq_squares WHERE grid_id=? AND user_id IS ? AND guest IS ?", (g["id"], *row)).fetchone()[0] > g["max"]:
        c.rollback()
        raise Bad(409, f"This grid allows {g['max']} square{'s' if g['max'] > 1 else ''} per person.")
    c.commit()
    return sq_payload(c, g, u)


def squares_fill(h, c, q, b):
    """Deal the empty squares at random, as evenly as possible, to everyone already on the grid."""
    u, g = sq_change(h, c, b, owner=True)
    rnd, taken = secrets.SystemRandom(), set()
    have = {}
    for i, uid, guest in c.execute("SELECT i, user_id, guest FROM sq_squares WHERE grid_id=?", (g["id"],)):
        taken.add(i)
        have[uid, guest] = have.get((uid, guest), 0) + 1
    if not have:
        raise Bad(409, "Nobody is on the grid yet.")
    free = [i for i in range(100) if i not in taken]
    rnd.shuffle(free)
    for i in free:
        low = min(have.values())
        k = rnd.choice([p for p, n in have.items() if n == low])
        have[k] += 1
        c.execute("INSERT INTO sq_squares (grid_id, i, user_id, guest) VALUES (?,?,?,?) ON CONFLICT DO NOTHING", (g["id"], i, *k))
    c.commit()
    return sq_payload(c, g, u)


def squares_draw(h, c, q, b):
    u, g = sq_change(h, c, b, owner=True)
    sq_draw(c, g)
    return sq_payload(c, g, u)


def squares_delete(h, c, q, b):
    u, g = h.need_user(c), sq_grid(c, b.get("code", ""))
    if g["owner"] != u["id"]:
        raise Bad(403, "Only the person who started this grid can delete it.")
    c.execute("DELETE FROM sq_grids WHERE id=?", (g["id"],))
    c.commit()
    return {"ok": True}


def pr_right(sb, picks):
    return sum(k in sb["res"] and v in sb["res"][k] for k, v in picks.items())


def props_get(h, c, q, b):
    u, sb, mine, split, n = h.user(c), sb_state(), None, {}, 0
    if u:
        r = c.execute("SELECT picks, tb FROM props WHERE user_id=? AND season=?", (u["id"], sb["season"])).fetchone()
        mine = {"picks": json.loads(r[0]), "tb": r[1]} if r else None
    if sb["locked"]:  # how everyone picked, only once the sheets are locked
        for (raw,) in c.execute("SELECT picks FROM props WHERE season=?", (sb["season"],)):
            n += 1
            for k, v in json.loads(raw).items():
                split.setdefault(k, {})[v] = split.get(k, {}).get(v, 0) + 1
    return {"sb": sb, "mine": mine, "split": split, "sheets": n}


def props_save(h, c, q, b):
    u, sb, p, tb = h.need_named(c), sb_state(), b.get("picks"), b.get("tb")
    slow_down("props:" + str(u["id"]), 90)
    if sb["locked"]:
        raise Bad(409, "The Super Bowl has started, so prop sheets are locked.")
    if not sb["set"]:
        raise Bad(409, "Prop sheets open once both Super Bowl teams are known.")
    ok = {x["id"]: {a["id"] for a in x["a"]} for x in (data("superbowl-props.json") or {"props": []})["props"]}
    if not isinstance(p, dict) or not all(isinstance(v, str) and v in ok.get(k, ()) for k, v in p.items()):
        raise Bad(400, "Those picks don't match the sheet. Reload the page and try again.")
    if tb is not None and (type(tb) is not int or not 0 <= tb <= 200):
        raise Bad(400, "The tiebreaker is total points in the Super Bowl, 0 to 200.")
    if p or tb is not None:
        c.execute("""INSERT INTO props (user_id, season, picks, tb, at) VALUES (?,?,?,?,?)
                     ON CONFLICT(user_id, season) DO UPDATE SET picks=excluded.picks, tb=excluded.tb, at=excluded.at""",
                  (u["id"], sb["season"], json.dumps(p, separators=(",", ":")), tb, now()))
    else:
        c.execute("DELETE FROM props WHERE user_id=? AND season=?", (u["id"], sb["season"]))
    c.commit()
    return {"ok": True}


def props_board(h, c, q, b):
    """Before kickoff: who has a sheet in. After: right answers, then the closest tiebreaker once the game is over."""
    u, lid = league_scope(h, c, q)
    sb, me_id, pub = sb_state(), u and u["id"], public_ids(c)
    total = sum(sb["score"]) if sb["st"] == "final" and sb["score"] else None
    sql, args = "SELECT p.user_id, u.name, p.picks, p.tb FROM props p JOIN users u ON u.id = p.user_id WHERE p.season=? AND u.name IS NOT NULL", [sb["season"]]
    if lid:
        sql += " AND p.user_id IN (SELECT user_id FROM members WHERE league_id=?)"
        args.append(lid)
    rows = []
    for uid, name, raw, tb in c.execute(sql, args):
        p = json.loads(raw)
        r = {"name": name, "me": uid == me_id, "pub": uid in pub, "done": len(p)}
        if sb["locked"]:
            r.update(pts=pr_right(sb, p), tb=tb, off=None if total is None else abs(tb - total) if tb is not None else 999)
        rows.append(r)
    key = (lambda r: (-r["pts"], r["off"] or 0)) if sb["locked"] else (lambda r: -r["done"])
    rows = ranked(rows, key)
    return {"players": len(rows), "rows": rows[:100], "you": next((r for r in rows if r["me"]), None), "locked": sb["locked"], "total": total}


def props_view(h, c, q, b):
    """Someone's sheet by display name, only after kickoff."""
    sb, name = sb_state(), tidy(q.get("name", ""))
    if not sb["locked"]:
        raise Bad(403, "Other people's sheets open at kickoff.")
    r = c.execute("SELECT u.name, p.picks, p.tb FROM props p JOIN users u ON u.id = p.user_id WHERE p.season=? AND u.name=?", (sb["season"], name)).fetchone()
    if not r:
        raise Bad(404, "No prop sheet with that name.")
    p = json.loads(r[1])
    return {"name": r[0], "picks": p, "tb": r[2], "pts": pr_right(sb, p)}


# --- playoff fantasy ---
PF_WEEK = {"WC": 19, "DIV": 20, "CON": 21, "SB": 22}
PF_SLOTS = {"QB": ("QB",), "RB1": ("RB",), "RB2": ("RB",), "WR1": ("WR",), "WR2": ("WR",), "TE": ("TE",), "FLEX": ("RB", "WR", "TE"),
            "K": ("K",), "DEF": ("DEF",)}  # same as web/pofantasy.js


def pf_games(B):
    """{round: {team: game}} for every playoff game with both teams known. A game with no kickoff time yet locks at 1 PM ET."""
    out, live, t = {}, (data("live.json") or {}).get("games", {}), now()
    for g in B["games"] if B["set"] else []:
        ko, st = iso(g["ko"] or f"{g['day']}T18:00:00Z"), g["st"]
        L = (live.get(g.get("gid")) or {}).get("st")
        st = "final" if "final" in (st, L) else "live" if "live" in (st, "live" if L == "in_progress" else "") else "scheduled"
        row = {"a": g["a"], "h": g["h"], "ko": g["ko"], "day": g["day"], "st": st, "locked": st != "scheduled" or t >= ko}
        out.setdefault(g["rd"], {}).update({g["a"]: row, g["h"]: row})
    return out


def pf_points(season):
    """{(round, player id): [points, stat line]}. nflverse's numbers win over the live ones, game by game."""
    games = {}
    for name in ("pofantasy-live.json", "pofantasy.json"):
        d = data(name) or {}
        if d.get("season") == season:
            games.update(d["games"])
    rds = {str(w): r for r, w in PF_WEEK.items()}
    return {(rds[k.split("_")[0]], pid): v for k, g in games.items() if k.split("_")[0] in rds for pid, v in g["p"].items()}


def pf_players():
    return {p["id"]: p for p in data("players.json") or []}


def pf_lineups(c, uid, season):
    return {rd: json.loads(raw) for rd, raw in c.execute("SELECT rd, lineup FROM pofantasy WHERE user_id=? AND season=?", (uid, season))}


def pf_locked(pid, rd, G, P):
    g = G.get(rd, {}).get((P.get(pid) or {}).get("team"))
    return not g or g["locked"]  # a player whose game can't be found stays put


def pf_get(h, c, q, b):
    u, B = h.user(c), br_field()
    G, mine = pf_games(B), pf_lineups(c, u["id"], B["season"]) if u else {}
    pts = pf_points(B["season"])
    return {"season": B["season"], "set": B["set"], "lock": B["lock"], "mine": mine,
            "rounds": {r: list({g["a"]: g for g in G[r].values()}.values()) for r in PF_WEEK if r in G},
            "pts": {r: {pid: pts[r, pid] for pid in L.values() if (r, pid) in pts} for r, L in mine.items()}}


def pf_save(h, c, q, b):
    """Replace one round's lineup: {"rd", "lineup": {slot: player id}}. Players whose games have started can't move."""
    u = h.need_named(c)
    slow_down("pofantasy:" + str(u["id"]), 60)
    B, P = br_field(), pf_players()
    G, rd, new = pf_games(B), str(b.get("rd", "")), b.get("lineup")
    if rd not in G:
        raise Bad(409, "That round isn't open yet.")
    if not isinstance(new, dict) or not all(s in PF_SLOTS and isinstance(p, str) for s, p in new.items()) or len(set(new.values())) != len(new):
        raise Bad(400, "bad lineup")
    c.execute("BEGIN IMMEDIATE")  # two tabs saving at once can't use a player twice
    rounds = pf_lineups(c, u["id"], B["season"])
    old = rounds.pop(rd, {})
    used = {pid for L in rounds.values() for pid in L.values()}
    for slot, pid in old.items():
        if new.get(slot) != pid and pf_locked(pid, rd, G, P):
            raise Bad(409, f"{(P.get(pid) or {}).get('name', 'That player')}'s game has started, so that spot is locked.")
    for slot, pid in new.items():
        if old.get(slot) == pid:
            continue
        p = P.get(pid)
        if not p or p["pos"] not in PF_SLOTS[slot]:
            raise Bad(400, "That player doesn't fit that spot.")
        if p["team"] not in G[rd]:
            raise Bad(409, f"{p['name']} doesn't play this round.")
        if G[rd][p["team"]]["locked"]:
            raise Bad(409, f"{p['name']}'s game has started.")
        if pid in used:
            raise Bad(409, f"You already used {p['name']} in another round.")
    if new:
        c.execute("""INSERT INTO pofantasy (user_id, season, rd, lineup, at) VALUES (?,?,?,?,?)
                     ON CONFLICT(user_id, season, rd) DO UPDATE SET lineup=excluded.lineup, at=excluded.at""",
                  (u["id"], B["season"], rd, json.dumps(new, separators=(",", ":")), now()))
    else:
        c.execute("DELETE FROM pofantasy WHERE user_id=? AND season=? AND rd=?", (u["id"], B["season"], rd))
    c.commit()
    return {"ok": True}


def pf_board(h, c, q, b):
    """Total points and points by round. "left" is how many of the players picked still have a game to finish."""
    u, lid = league_scope(h, c, q)
    B, P, me_id, pub = br_field(), pf_players(), u and u["id"], public_ids(c)
    G, pts, rows = pf_games(B), pf_points(B["season"]), {}
    sql, args = "SELECT f.user_id, u.name, f.rd, f.lineup FROM pofantasy f JOIN users u ON u.id = f.user_id WHERE f.season=? AND u.name IS NOT NULL", [B["season"]]
    if lid:
        sql += " AND f.user_id IN (SELECT user_id FROM members WHERE league_id=?)"
        args.append(lid)
    new = lambda uid, name: {"name": name, "me": uid == me_id, "pub": uid in pub, "pts": 0, "rds": {}, "left": 0}
    for uid, name, rd, raw in c.execute(sql, args):
        r, L = rows.setdefault(uid, new(uid, name)), json.loads(raw)
        r["rds"][rd] = round(sum(pts.get((rd, pid), [0])[0] for pid in L.values()), 1)
        r["pts"] = round(r["pts"] + r["rds"][rd], 1)
        r["left"] += sum((G.get(rd, {}).get((P.get(pid) or {}).get("team")) or {}).get("st") in ("scheduled", "live") for pid in L.values())
    if lid:  # league members without a lineup still show
        for uid, name in league_names(c, lid):
            rows.setdefault(uid, new(uid, name))
    out = ranked(rows.values(), lambda r: -r["pts"])
    return {"players": len(out), "rows": out[:100], "you": next((r for r in out if r["me"]), None),
            "started": any(g["locked"] for T in G.values() for g in T.values())}


def pf_view(h, c, q, b):
    """Someone's lineups by display name. A player shows once their game has started; until then only the spot does (null)."""
    B, P, name = br_field(), pf_players(), tidy(q.get("name", ""))
    r = c.execute("SELECT id, name FROM users WHERE name=?", (name,)).fetchone()
    L = pf_lineups(c, r[0], B["season"]) if r else {}
    if not L:
        raise Bad(404, "No lineup with that name.")
    G, pts = pf_games(B), pf_points(B["season"])
    return {"name": r[1], "lineups": {rd: {s: pid if pf_locked(pid, rd, G, P) else None for s, pid in x.items()} for rd, x in L.items()},
            "pts": {rd: {pid: pts[rd, pid] for pid in x.values() if (rd, pid) in pts} for rd, x in L.items()}}


# --- bingo ---
BG_MIX = (14, 7, 3)  # easy, medium, and hard squares on a card (web/bingo.js deals party cards with nearly the same mix)
BG_LINES = [[r * 5 + c for c in range(5)] for r in range(5)] + [[r * 5 + c for r in range(5)] for c in range(5)] + [[0, 6, 12, 18, 24], [4, 8, 12, 16, 20]]
BG_AHEAD = 8 * 86400  # cards open this long before kickoff


def bg_game(gid):
    """One game this season, playoffs included, or None."""
    g = schedule().get(gid)
    if g:
        return g
    x = next((x for x in br_field()["games"] if x.get("gid") == gid), None)
    if not x:
        return None
    st = ((data("live.json") or {}).get("games", {}).get(gid) or {}).get("st")
    st = "final" if "final" in (st, x["st"]) else "live" if st == "in_progress" else "scheduled"
    return {"home": x["h"], "away": x["a"], "ko": iso(x.get("ko") or ""), "st": st}


def bg_deal():
    """24 random squares around the free one ("" in the middle): never two from the same family."""
    bank = (data("bingo-bank.json") or {}).get("auto")
    if not bank:
        raise Bad(503, "Bingo isn't ready yet. Try again in a few minutes.")
    pool = [(x["id"] + t, x["f"] + t, x["k"]) for x in bank if x["o"] > 0 for t in ((".a", ".h") if x.get("team") else ("",))]
    rnd = secrets.SystemRandom()
    rnd.shuffle(pool)
    need, out, seen = list(BG_MIX), [], set()
    for sid, fam, k in pool:
        if need[k] and fam not in seen:
            seen.add(fam)
            need[k] -= 1
            out.append(sid)
    rnd.shuffle(out)
    return out[:12] + [""] + out[12:]


def bg_score(card, hit):
    """(squares marked, lines finished, game seconds at the first bingo or None)."""
    at = [0 if sid == "" else hit[sid][0] if sid in hit else None for sid in card]
    done = [max(at[i] for i in line) for line in BG_LINES if all(at[i] is not None for i in line)]
    return sum(a is not None for a in at) - 1, len(done), min(done) if done else None


def bg_settle(c, gid=None):
    """Score every card that can still change: one game's, or all of them."""
    sql, args = "SELECT user_id, gid, card, squares, lines, first FROM bingo WHERE done=0", []
    if gid:
        sql += " AND gid=?"
        args.append(gid)
    dirty = False
    for uid, g, card, *old in c.execute(sql, args).fetchall():
        f = data(f"bingo/{g}.json")
        if not f:
            continue
        new, final = bg_score(json.loads(card), f["hit"]), f["st"] == "final"
        if list(new) != old or final:
            c.execute("UPDATE bingo SET squares=?, lines=?, first=?, done=? WHERE user_id=? AND gid=?", (*new, int(final), uid, g))
            dirty = True
    if dirty:
        c.commit()


def bingo_card(h, c, q, b):
    u = h.need_user(c)
    r = c.execute("SELECT card FROM bingo WHERE user_id=? AND gid=?", (u["id"], q.get("gid", ""))).fetchone()
    return {"card": json.loads(r[0]) if r else None}


def bingo_deal(h, c, q, b):
    """Deal this account's leaderboard card for a game. With again=true, swap it for a new one, only before kickoff."""
    u = h.need_named(c)
    slow_down("bingo:" + str(u["id"]), 60)
    gid = str(b.get("gid", ""))
    g = bg_game(gid) if GID.match(gid) else None
    if not g:
        raise Bad(404, "Unknown game.")
    started = g["st"] != "scheduled" or (g["ko"] is not None and now() >= g["ko"])
    r = c.execute("SELECT card FROM bingo WHERE user_id=? AND gid=?", (u["id"], gid)).fetchone()
    if r and b.get("again") is not True:
        return {"card": json.loads(r[0])}
    if r and started:
        raise Bad(409, "The game has started, so leaderboard cards are locked.")
    if g["st"] == "final":
        raise Bad(409, "That game is over.")
    if g["ko"] is not None and g["ko"] - now() > BG_AHEAD:
        raise Bad(409, "Cards for that game open about a week before kickoff.")
    card = bg_deal()
    c.execute("INSERT INTO bingo (user_id, gid, card, at) VALUES (?,?,?,?) ON CONFLICT(user_id, gid) DO UPDATE SET card=excluded.card, at=excluded.at",
              (u["id"], gid, json.dumps(card, separators=(",", ":")), now()))
    c.commit()
    return {"card": card}


def bingo_board(h, c, q, b):
    """One game's board (first bingo by the game clock, then most squares), or the season's with no gid (most bingo
    games, then most squares)."""
    u, lid = league_scope(h, c, q)
    gid, me_id, pub = q.get("gid", ""), u and u["id"], public_ids(c)
    if gid and not GID.match(gid):
        raise Bad(404, "Unknown game.")
    bg_settle(c, gid or None)
    where, args = "u.name IS NOT NULL", []
    if lid:
        where += " AND b.user_id IN (SELECT user_id FROM members WHERE league_id=?)"
        args.append(lid)
    if gid:
        found = c.execute(f"SELECT b.user_id, u.name, b.squares, b.lines, b.first FROM bingo b JOIN users u ON u.id = b.user_id WHERE {where} AND b.gid=?", (*args, gid))
        rows = [{"uid": i, "name": n, "squares": sq, "lines": ln, "first": f} for i, n, sq, ln, f in found]
        key = lambda r: (r["first"] is None, r["first"] or 0, -r["squares"])
    else:
        season = str((data("meta.json") or {}).get("season"))
        found = c.execute(f"""SELECT b.user_id, u.name, COUNT(*), SUM(b.lines > 0), SUM(b.squares), SUM(b.lines) FROM bingo b JOIN users u ON u.id = b.user_id
                              WHERE {where} AND substr(b.gid, 1, 4)=? AND (b.done=1 OR b.squares > 0) GROUP BY b.user_id""", (*args, season))
        rows = [{"uid": i, "name": n, "games": k, "won": w, "squares": sq, "lines": ln} for i, n, k, w, sq, ln in found]
        key = lambda r: (-r["won"], -r["squares"])
    rows = ranked(rows, key)
    for r in rows:
        uid = r.pop("uid")
        r["me"], r["pub"] = uid == me_id, uid in pub
    return {"players": len(rows), "rows": rows[:50], "you": next((r for r in rows if r["me"]), None)}


# --- trivia ---
def streaks(won_ns, today_n):
    """(current, best) runs of consecutive puzzles won. Today's unplayed puzzle doesn't break the run."""
    s = sorted(set(won_ns))
    best = run = 0
    prev = None
    for n in s:
        run = run + 1 if prev is not None and n == prev + 1 else 1
        best = max(best, run)
        prev = n
    cur = run if s and s[-1] >= today_n - 1 else 0
    return cur, best


def trivia_result(h, c, q, b):
    u = h.need_named(c)
    n, g = b.get("n"), b.get("g")
    today = trivia_today()
    if not isinstance(n, int) or not today - 1 <= n <= today + 1:  # local midnight runs a day either side of UTC
        raise Bad(400, "Only today's puzzle counts.")
    if not isinstance(g, list) or not 1 <= len(g) <= TRIVIA_MAX or not all(isinstance(x, str) and PID.match(x) for x in g) or len(set(g)) != len(g):
        raise Bad(400, "bad guesses")
    ans = trivia_answer(n)
    _, ids = trivia_pool()
    if not ans:
        raise Bad(503, "Trivia data isn't ready yet.")
    if any(x not in ids for x in g):
        raise Bad(400, "bad guesses")
    won = g[-1] == ans
    if ans in g[:-1]:
        raise Bad(400, "bad guesses")
    c.execute("INSERT OR IGNORE INTO trivia (user_id, n, guesses, won, at) VALUES (?,?,?,?,?)", (u["id"], n, len(g), int(won), now()))
    c.commit()
    return trivia_board(h, c, {"n": str(n), **({"league": q["league"]} if q.get("league") else {})}, {})


def trivia_board(h, c, q, b):
    u, lid = league_scope(h, c, q)
    today = trivia_today()
    try:
        n = int(q.get("n", today))
    except ValueError:
        n = today
    scope, args = "", []
    if lid:
        scope, args = " AND t.user_id IN (SELECT user_id FROM members WHERE league_id=?)", [lid]
    day = c.execute(f"""SELECT u.name, t.guesses, t.won, t.at, t.user_id FROM trivia t JOIN users u ON u.id = t.user_id
                        WHERE t.n=? AND u.name IS NOT NULL{scope} ORDER BY t.won DESC, t.guesses, t.at""", [n, *args]).fetchall()
    allwins = {}
    names = {}
    for uid, name, tn in c.execute(f"""SELECT t.user_id, u.name, t.n FROM trivia t JOIN users u ON u.id = t.user_id
                                       WHERE t.won=1 AND u.name IS NOT NULL{scope}""", args):
        allwins.setdefault(uid, []).append(tn)
        names[uid] = name
    st = []
    for uid, ns in allwins.items():
        cur, best = streaks(ns, today)
        st.append({"uid": uid, "name": names[uid], "cur": cur, "best": best, "wins": len(ns), "me": bool(u and uid == u["id"])})
    st.sort(key=lambda r: (-r["cur"], -r["best"], -r["wins"], r["name"].lower()))
    mine = None
    if u:
        r = c.execute("SELECT guesses, won FROM trivia WHERE user_id=? AND n=?", (u["id"], n)).fetchone()
        ns = [x for (x,) in c.execute("SELECT n FROM trivia WHERE user_id=? AND won=1", (u["id"],))]
        cur, best = streaks(ns, today)
        played = c.execute("SELECT COUNT(*) FROM trivia WHERE user_id=?", (u["id"],)).fetchone()[0]
        mine = {"played": played, "wins": len(ns), "cur": cur, "best": best, "today": {"guesses": r[0], "won": bool(r[1])} if r else None}
    pub = public_ids(c)
    for r in st:
        r["pub"] = r.pop("uid") in pub
    return {"n": n, "today": [{"name": a, "guesses": g, "won": bool(w), "me": bool(u and uid == u["id"]), "pub": uid in pub} for a, g, w, _, uid in day[:50]],
            "solvers": sum(1 for x in day if x[2]), "played": len(day), "streaks": [r for r in st if r["cur"] or r["best"]][:25], "you": mine}


# --- mini games ---
MG_GAMES = ("cointoss", "lineup", "rollout", "journeyman", "boxscore", "gridiron", "routes", "scramble", "laundry", "nameplate")
MG_FIRST = {"laundry": 6, "nameplate": 7}  # games added later: each one's first puzzle that counts toward a full slate
ROSTER_SECS, ROSTER_GRACE = 120, 20


def mg_franchise(t):
    return {"STL": "LA", "SD": "LAC", "OAK": "LV"}.get(t, t)


def mg_fits(p, crit):
    k, _, v = crit.partition(":")
    return any(mg_franchise(s[0]) == v for s in p[2]) if k == "t" else v in p[3]


def mg_guesses(a, ans, P):
    if not isinstance(a, list) or not 1 <= len(a) <= 6 or any(not isinstance(x, str) or x not in P for x in a):
        raise Bad(400, "bad guesses")
    if len(set(a)) != len(a) or ans in a[:-1]:
        raise Bad(400, "bad guesses")
    won = a[-1] == ans  # a miss with guesses left means they gave up
    return (7 - len(a) if won else 0), int(won), f"{len(a) if won else 'X'}/6"


def mg_score(game, n, a, start):
    """(score, won, label) for a finished game, worked out from the day's puzzle. Higher scores rank higher."""
    day = data(f"minigames/days/{n}.json")
    P = (data("minigames/players.json") or {}).get("P")
    if not day or not P:
        raise Bad(503, "Game data isn't ready yet.")
    if game == "cointoss":
        R = day["hl"]
        if not isinstance(a, list) or not 1 <= len(a) <= len(R) or any(x not in ("A", "B") for x in a):
            raise Bad(400, "bad answers")
        score = 0
        for i, x in enumerate(a):
            right = "A" if R[i][1][3] > R[i][2][3] else "B"
            if x != right:
                if i != len(a) - 1:
                    raise Bad(400, "bad answers")
                break
            score += 1
        else:
            if len(a) < len(R):
                raise Bad(400, "That run isn't finished.")
        return score, 1, f"{score} in a row"
    if game == "lineup":
        return mg_guesses(a, day["gp"][0], P)
    if game == "journeyman":
        return mg_guesses(a, day["cp"][0], P)
    if game == "nameplate":
        if not day.get("np"):
            raise Bad(503, "Game data isn't ready yet.")
        return mg_guesses(a, day["np"][0], P)
    if game == "rollout":
        if start is None:
            raise Bad(400, "The clock wasn't started while you were signed in, so this one can't go on the board.")
        if now() - start > ROSTER_SECS + ROSTER_GRACE:
            raise Bad(400, "That came in after the two minutes were up.")
        if not isinstance(a, list) or len(a) > 120 or any(not isinstance(x, str) for x in a) or len(set(a)) != len(a):
            raise Bad(400, "bad answers")
        team, yr, _, size = day["rs"]
        score = sum(1 for x in a if x in P and any(s[0] == team and s[1] <= yr <= s[2] for s in P[x][2]))
        return score, 1, f"{score} of {size}"
    if game == "boxscore":
        if not isinstance(a, dict) or not all(isinstance(a.get(k), int) and 0 <= a[k] <= 99 for k in ("a", "h")):
            raise Bad(400, "bad guess")
        f = day["fs"]
        pts = mg_final_points(a["a"], a["h"], f[6], f[7])
        return pts, 1, f"{pts} points"
    if game == "gridiron":
        cells = [(r, c) for r in day["grid"]["r"] for c in day["grid"]["c"]]
        if not isinstance(a, list) or len(a) != 9 or any(not isinstance(x, str) for x in a):
            raise Bad(400, "bad answers")
        used = [x for x in a if x]
        if len(set(used)) != len(used):
            raise Bad(400, "bad answers")
        score = sum(1 for x, (r, c) in zip(a, cells, strict=True) if x in P and mg_fits(P[x], r) and mg_fits(P[x], c))
        return score, 1, f"{score}/9"
    if game == "routes":
        N, cp = day["rt"]["n"], day["rt"]["cp"]
        if not isinstance(a, list) or len(a) != N * N or any(not isinstance(x, int) or not 0 <= x < N * N for x in a) or len(set(a)) != N * N:
            raise Bad(400, "bad route")
        if any(abs(x % N - y % N) + abs(x // N - y // N) != 1 for x, y in zip(a, a[1:], strict=False)) or a[0] != cp[0] or a[-1] != cp[-1]:
            raise Bad(400, "bad route")
        at = [a.index(c) for c in cp]
        if at != sorted(at):
            raise Bad(400, "bad route")
        return mg_timed(start)
    if game == "scramble":
        words = [w[0] for w in day["sc"]["words"]]
        if not isinstance(a, list) or sorted(map(str, a)) != sorted(words):
            raise Bad(400, "Not every name is found yet.")
        return mg_timed(start)
    if game == "laundry":  # one list of guesses per badge, "" for a step skipped: 3 points on the color alone, 2,
        # then 1. A team that looks the same with what's showing (in the day file) is a free guess
        cg = day.get("cg")
        if not cg:
            raise Bad(503, "Game data isn't ready yet.")
        if not isinstance(a, list) or len(a) != len(cg):
            raise Bad(400, "bad guesses")
        score = 0
        for g, (_lg, ans, *same) in zip(a, cg, strict=True):
            if not isinstance(g, list) or not 1 <= len(g) <= 60 or any(not isinstance(x, str) or len(x) > 12 for x in g):
                raise Bad(400, "bad guesses")
            named, step = [x for x in g if x], 0
            if len(set(named)) != len(named) or ans in g[:-1]:
                raise Bad(400, "bad guesses")
            for x in g:
                if step >= 3:
                    raise Bad(400, "bad guesses")
                if x == ans:
                    score += 3 - step
                elif step >= len(same) or x not in same[step]:
                    step += 1
            if g[-1] != ans and step < 3:
                raise Bad(400, "That badge isn't finished.")
        return score, 1, f"{score}/{3 * len(cg)}"
    raise Bad(404, "Unknown game.")


def mg_timed(start):
    """Routes and Scramble: the time from pressing Start (when signed in) to the result arriving. Faster ranks higher."""
    if start is None:
        return 0, 1, "Solved"
    secs = max(0, now() - start)
    if secs > 3600:
        return 0, 1, "Over an hour"
    return 3600 - secs, 1, f"{secs // 60}:{secs % 60:02d}"


def mg_final_points(ga, gh, a, h):
    """Final score: 100 for the exact score, 2 off for every point missed on either side, halved for the wrong winner."""
    pts = max(0, 100 - 2 * (abs(ga - a) + abs(gh - h)))
    if (ga > gh) != (a > h) or (ga == gh) != (a == h):
        pts //= 2
    return pts


def mg_check(b):
    game, n = b.get("game"), b.get("n")
    if game not in MG_GAMES:
        raise Bad(404, "Unknown game.")
    today = trivia_today()
    if not isinstance(n, int) or not today - 1 <= n <= today + 1:  # local midnight runs a day either side of UTC
        raise Bad(400, "Only today's puzzle counts.")
    return game, n


def games_start(h, c, q, b):
    u = h.need_user(c)
    game, n = mg_check(b)
    c.execute("INSERT OR IGNORE INTO game_starts (user_id, game, n, at) VALUES (?,?,?,?)", (u["id"], game, n, now()))
    c.commit()
    return {"ok": True}


def games_result(h, c, q, b):
    u = h.need_named(c)
    slow_down("games:" + str(u["id"]), 30)
    game, n = mg_check(b)
    st = c.execute("SELECT at FROM game_starts WHERE user_id=? AND game=? AND n=?", (u["id"], game, n)).fetchone()
    score, won, label = mg_score(game, n, b.get("a"), st[0] if st else None)
    c.execute("INSERT OR IGNORE INTO games (user_id, game, n, score, won, label, at) VALUES (?,?,?,?,?,?,?)",
              (u["id"], game, n, score, won, label, now()))
    c.commit()
    return games_board(h, c, {"game": game, "n": str(n), **({"league": q["league"]} if q.get("league") else {})}, {})


def games_board(h, c, q, b):
    u, lid = league_scope(h, c, q)
    game = q.get("game")
    if game not in MG_GAMES:
        raise Bad(404, "Unknown game.")
    today = trivia_today()
    try:
        n = int(q.get("n", today))
    except ValueError:
        n = today
    scope, args = "", []
    if lid:
        scope, args = " AND g.user_id IN (SELECT user_id FROM members WHERE league_id=?)", [lid]
    day = c.execute(f"""SELECT u.name, g.score, g.won, g.label, g.user_id FROM games g JOIN users u ON u.id = g.user_id
                        WHERE g.game=? AND g.n=? AND u.name IS NOT NULL{scope} ORDER BY g.score DESC, g.at""", [game, n, *args]).fetchall()
    wins, names = {}, {}
    for uid, name, gn in c.execute(f"""SELECT g.user_id, u.name, g.n FROM games g JOIN users u ON u.id = g.user_id
                                       WHERE g.game=? AND g.won=1 AND u.name IS NOT NULL{scope}""", [game, *args]):
        wins.setdefault(uid, []).append(gn)
        names[uid] = name
    st = []
    for uid, ns in wins.items():
        cur, best = streaks(ns, today)
        st.append({"uid": uid, "name": names[uid], "cur": cur, "best": best, "days": len(ns), "me": bool(u and uid == u["id"])})
    st.sort(key=lambda r: (-r["cur"], -r["best"], -r["days"], r["name"].lower()))
    mine = None
    if u:
        r = c.execute("SELECT score, label FROM games WHERE user_id=? AND game=? AND n=?", (u["id"], game, n)).fetchone()
        ns = [x for (x,) in c.execute("SELECT n FROM games WHERE user_id=? AND game=? AND won=1", (u["id"], game))]
        cur, best = streaks(ns, today)
        top = c.execute("SELECT MAX(score) FROM games WHERE user_id=? AND game=?", (u["id"], game)).fetchone()[0]
        mine = {"cur": cur, "best": best, "days": len(ns), "top": top, "today": {"score": r[0], "label": r[1]} if r else None}
    rows, rank, pub = [], 0, public_ids(c)
    for i, (name, score, _won, label, uid) in enumerate(day[:50]):
        rank = i + 1 if i == 0 or score != day[i - 1][1] else rank
        rows.append({"rank": rank, "name": name, "label": label, "me": bool(u and uid == u["id"]), "pub": uid in pub})
    for r in st:
        r["pub"] = r.pop("uid") in pub
    return {"game": game, "n": n, "today": rows, "played": len(day), "streaks": [r for r in st if r["cur"] or r["best"]][:25], "you": mine}
MG_TIMED = ("routes", "scramble")


def mg_ranks(c, game, period, lid=None):
    """Every player's line on a game's leaderboard, best first, with rank. period 'week' = the last 7 puzzles, 'all' = every one.
    Timed games rank by puzzles solved on the clock, then the average time; the rest by total score, then puzzles played."""
    today = trivia_today()
    where, args = ["g.game=?", "u.name IS NOT NULL"], [game]
    if period == "week":
        where.append("g.n > ?")
        args.append(today - 7)
    if lid:
        where.append("g.user_id IN (SELECT user_id FROM members WHERE league_id=?)")
        args.append(lid)
    by = {}
    for uid, name, score, won in c.execute(f"""SELECT g.user_id, u.name, g.score, g.won FROM games g JOIN users u ON u.id = g.user_id
                                               WHERE {' AND '.join(where)}""", args):
        r = by.setdefault(uid, {"uid": uid, "name": name, "days": 0, "won": 0, "total": 0, "best": 0, "timed": []})
        r["days"] += 1
        r["won"] += 1 if won else 0
        r["total"] += score or 0
        r["best"] = max(r["best"], score or 0)
        if game in MG_TIMED and score:
            r["timed"].append(3600 - score)
    rows = list(by.values())
    for r in rows:
        t = r.pop("timed")
        r["clocked"] = len(t)
        r["avg"] = round(sum(t) / len(t)) if t else None  # seconds
        r["fast"] = min(t) if t else None
    if game in MG_TIMED:
        def key(r):
            return (-r["clocked"], r["avg"] if r["avg"] is not None else 10 ** 9)
    else:
        def key(r):
            return (-r["total"], -r["days"])
    return ranked(rows, key)


def games_top(h, c, q, b):
    """A game's leaderboard, this week or all time, for everyone or a private league."""
    u, lid = league_scope(h, c, q)
    game = q.get("game")
    if game not in MG_GAMES:
        raise Bad(404, "Unknown game.")
    period = "all" if q.get("period") == "all" else "week"
    today = trivia_today()
    rows, pub, out = mg_ranks(c, game, period, lid), public_ids(c), []
    for i, r in enumerate(rows):
        r["me"] = bool(u and r["uid"] == u["id"])
        r["pub"] = r.pop("uid") in pub
        if i < 50 or r["me"]:
            out.append(r)
    return {"game": game, "period": period, "from": max(1, today - 6) if period == "week" else 1, "to": today, "rows": out, "players": len(rows)}


# --- trophy case ---
def tc_place(rows, key):
    """Rank rows like the boards do and add "of" (players) and "beat" (whether anyone finished behind)."""
    rows = ranked(rows, key)
    last = rows[-1]["rank"] if rows else 0
    for r in rows:
        r["of"], r["beat"] = len(rows), r["rank"] < last
    return rows


def tc_pickem(c):
    """Season record and place, plus the finished weeks each player won ("weeks"), alone or tied."""
    S, wks, open_wks = schedule(), {}, set()
    for g in S.values():
        if winner(g) is None:
            open_wks.add(g["wk"])
    for uid, name, gid, team in c.execute("SELECT p.user_id, u.name, p.gid, p.team FROM picks p JOIN users u ON u.id = p.user_id WHERE u.name IS NOT NULL"):
        w = winner(S[gid]) if gid in S else None
        if w not in (None, "TIE"):
            r = wks.setdefault(S[gid]["wk"], {}).setdefault(uid, {"uid": uid, "name": name, "w": 0, "l": 0})
            r["w" if w == team else "l"] += 1
    won = {}
    for wk, rows in sorted(wks.items()):
        if wk not in open_wks:
            for r in tc_place(rows.values(), lambda r: (-r["w"], r["l"])):
                if r["rank"] == 1 and r["beat"]:
                    won.setdefault(r["uid"], []).append(wk)
    rows = tc_place(pickem_records(c, S), lambda r: (-r["w"], r["l"]))
    return max((int(gid[:4]) for gid in S), default=0), not open_wks, {
        r["uid"]: {**{k: r[k] for k in ("w", "l", "t", "rank", "of", "beat")}, "weeks": won.get(r["uid"], [])} for r in rows if r["w"] or r["l"] or r["t"]}


def tc_survivor(c):
    t = now()
    season, weeks = sv_field(t)
    picks, names = {}, {}
    for uid, name, wk, team in c.execute("SELECT s.user_id, u.name, s.wk, s.team FROM survivor s JOIN users u ON u.id = s.user_id WHERE s.season=? AND u.name IS NOT NULL", (season,)):
        picks.setdefault(uid, {})[wk], names[uid] = team, name
    rows = [{"uid": uid, "name": names[uid], **sv_run(weeks, p, t)} for uid, p in picks.items()] if weeks else []
    rows = tc_place(rows, lambda r: (-r["n"], r["out"] is not None))
    return season, all(g["st"] == "final" for gs in weeks.values() for g in gs.values()), {
        r["uid"]: {k: r[k] for k in ("n", "out", "rank", "of", "beat")} for r in rows if any(r["res"].values())}


def tc_standings(c):
    F = st_field()
    if not F["locked"] or not F["rec"]:
        return F["season"], False, {}
    rows = tc_place(st_ranks(c, F), lambda r: (r["off"], -r["exact"]))
    return F["season"], F["over"], {r["uid"]: {k: r[k] for k in ("off", "exact", "rank", "of", "beat")} for r in rows}


def tc_bracket(c):
    B = br_field()
    if not (B["set"] and br_locked(B)):
        return B["season"], False, {}
    W, total, rows = br_wins(B), br_final_total(B), []
    for uid, name, raw, tb in c.execute("SELECT b.user_id, u.name, b.picks, b.tb FROM brackets b JOIN users u ON u.id = b.user_id WHERE b.season=? AND u.name IS NOT NULL", (B["season"],)):
        p = json.loads(raw)
        champ = p["SB"][0] if p["SB"] else None
        rows.append({"uid": uid, "name": name, "pts": br_score(p, W), "champ": champ, "hit": champ in W["SB"],
                     "off": 0 if total is None else abs(tb - total) if tb is not None else 999})
    return B["season"], bool(W["SB"]), {r["uid"]: {k: r[k] for k in ("pts", "champ", "hit", "rank", "of", "beat")} for r in tc_place(rows, lambda r: (-r["pts"], r["off"]))}


def tc_pofantasy(c):
    B = br_field()
    G, pts, rows = pf_games(B), pf_points(B["season"]), {}
    if not any(g["locked"] for T in G.values() for g in T.values()):
        return B["season"], False, {}
    for uid, name, rd, raw in c.execute("SELECT f.user_id, u.name, f.rd, f.lineup FROM pofantasy f JOIN users u ON u.id = f.user_id WHERE f.season=? AND u.name IS NOT NULL", (B["season"],)):
        r = rows.setdefault(uid, {"uid": uid, "name": name, "pts": 0})
        r["pts"] = round(r["pts"] + round(sum(pts.get((rd, pid), [0])[0] for pid in json.loads(raw).values()), 1), 1)
    return B["season"], bool(br_wins(B)["SB"]), {r["uid"]: {k: r[k] for k in ("pts", "rank", "of", "beat")} for r in tc_place(rows.values(), lambda r: -r["pts"])}


def tc_props(c):
    sb, rows = sb_state(), []
    if not sb["locked"]:
        return sb["season"], False, {}
    total = sum(sb["score"]) if sb["st"] == "final" and sb["score"] else None
    for uid, name, raw, tb in c.execute("SELECT p.user_id, u.name, p.picks, p.tb FROM props p JOIN users u ON u.id = p.user_id WHERE p.season=? AND u.name IS NOT NULL", (sb["season"],)):
        p = json.loads(raw)
        rows.append({"uid": uid, "name": name, "pts": pr_right(sb, p), "done": len(p), "off": 0 if total is None else abs(tb - total) if tb is not None else 999})
    return sb["season"], sb["st"] == "final", {r["uid"]: {k: r[k] for k in ("pts", "done", "rank", "of", "beat")} for r in tc_place(rows, lambda r: (-r["pts"], r["off"]))}


def tc_squares(c):
    """Squares held and quarters won on every grid with at least two people on it. Squares for guests don't count."""
    sb, out = sb_state(), {}
    if not sb["locked"]:
        return sb["season"], False, {}
    for gid, afc, nfc in c.execute("SELECT id, afc, nfc FROM sq_grids WHERE season=? AND afc IS NOT NULL", (sb["season"],)).fetchall():
        held = {i: (uid, guest) for i, uid, guest in c.execute("SELECT i, user_id, guest FROM sq_squares WHERE grid_id=?", (gid,))}
        if len(set(held.values())) < 2:
            continue
        for uid, guest in held.values():
            if not guest:
                out.setdefault(uid, {"squares": 0, "won": 0})["squares"] += 1
        for a, n in sb["q"]:
            uid, guest = held.get(nfc.index(str(n % 10)) * 10 + afc.index(str(a % 10)), (None, None))
            if uid and not guest:
                out[uid]["won"] += 1
    return sb["season"], sb["st"] == "final", out


TC_SAVED = {"pickem": tc_pickem, "survivor": tc_survivor, "standings": tc_standings, "bracket": tc_bracket, "pofantasy": tc_pofantasy, "props": tc_props, "squares": tc_squares}
_tc = {"at": 0, "last": {}}
_tc_lock = threading.Lock()


def tc_save(c, every):
    """Bring the trophies table up to date, at most once every so many seconds. A season's rows are only replaced while its
    files still have results, so they stay for good once the site moves on. One game's trouble never stops the rest."""
    if now() - _tc["at"] < every or not _tc_lock.acquire(blocking=False):
        return
    try:
        _tc["at"] = now()
        for game, fn in TC_SAVED.items():
            try:
                season, over, rows = fn(c)
                new = {uid: json.dumps({**d, "over": over}, separators=(",", ":")) for uid, d in rows.items()}
                if not new or _tc["last"].get(game) == (season, new):
                    continue
                with c:
                    c.execute("DELETE FROM trophies WHERE season=? AND game=?", (season, game))
                    c.executemany("INSERT INTO trophies (user_id, season, game, d) VALUES (?,?,?,?)", [(uid, season, game, d) for uid, d in new.items()])
                _tc["last"][game] = (season, new)
            except Exception as e:  # noqa: BLE001 (a bad data file must not break sign-in or profiles)
                log(f"trophies: {game}: {type(e).__name__}: {e}")
    finally:
        _tc_lock.release()


def tc_bingo(c, uid):
    """{season: line} from the cards, which are kept for good. "first" counts finished games where they had the first bingo."""
    out = {}
    for season in [int(s) for (s,) in c.execute("SELECT DISTINCT substr(gid, 1, 4) FROM bingo WHERE user_id=?", (uid,))]:
        rows, games = {}, {}
        for i, name, gid, sq, ln, first, done in c.execute("""SELECT b.user_id, u.name, b.gid, b.squares, b.lines, b.first, b.done FROM bingo b JOIN users u ON u.id = b.user_id
                                                              WHERE u.name IS NOT NULL AND substr(b.gid, 1, 4)=? AND (b.done=1 OR b.squares > 0)""", (str(season),)):
            r = rows.setdefault(i, {"uid": i, "name": name, "games": 0, "won": 0, "squares": 0})
            r["games"] += 1
            r["won"] += ln > 0
            r["squares"] += sq
            if done:
                games.setdefault(gid, []).append((first is None, first or 0, i))
        me = next((r for r in tc_place(rows.values(), lambda r: (-r["won"], -r["squares"])) if r["uid"] == uid), None)
        if me:
            firsts = 0
            for cards in games.values():
                best = min(x[:2] for x in cards)
                firsts += not best[0] and (*best, uid) in cards and any(x[:2] > best for x in cards)
            out[season] = {**{k: me[k] for k in ("games", "won", "squares", "rank", "of", "beat")}, "first": firsts}
    return out


def tc_season(n):
    """The season a daily puzzle belongs to: March through February."""
    d = TRIVIA_START + dt.timedelta(days=n - 1)
    return d.year if d.month >= 3 else d.year - 1


def tc_daily(c, uid, trivia, games):
    """{season: {game: line}} for the daily puzzles. "top" counts days they finished first with someone behind them, once
    the day is closed to new results everywhere."""
    found, today, out = [], trivia_today(), {}
    if trivia:
        found += [("trivia", *r) for r in c.execute("""SELECT n, won, won=1 AND NOT EXISTS (SELECT 1 FROM trivia x WHERE x.n = t.n AND x.won=1 AND x.guesses < t.guesses)
                       AND EXISTS (SELECT 1 FROM trivia x WHERE x.n = t.n AND (x.won=0 OR x.guesses > t.guesses)) FROM trivia t WHERE user_id=?""", (uid,))]
    if games:
        found += c.execute("""SELECT game, n, won, NOT EXISTS (SELECT 1 FROM games x WHERE x.game = g.game AND x.n = g.n AND x.score > g.score)
                       AND EXISTS (SELECT 1 FROM games x WHERE x.game = g.game AND x.n = g.n AND x.score < g.score) FROM games g WHERE user_id=?""", (uid,)).fetchall()
    for game, n, won, top in found:
        r = out.setdefault(tc_season(n), {}).setdefault(game, {"days": 0, "ns": [], "top": 0})
        r["days"] += 1
        if won:
            r["ns"].append(n)
        r["top"] += bool(top) and n < today - 1
    for lines in out.values():
        for r in lines.values():
            r["best"] = streaks(r.pop("ns"), today)[1]
    return out


def trophy_case(c, uid, cfg):
    """[{"season", "games": {game: line}, "daily": {game: line}}], newest first. A line gets "cup" (1, 2, or 3) for a top
    three finish once that game is over, as long as someone finished behind them. Parts hidden on the profile stay out."""
    bg_settle(c)
    tc_save(c, 60)
    cur, by = (data("meta.json") or {}).get("season") or 0, {}
    add = lambda season: by.setdefault(season, {"season": season, "games": {}, "daily": {}})
    for season, game, d in c.execute("SELECT season, game, d FROM trophies WHERE user_id=?", (uid,)):
        if game != "pickem" or cfg["pickem"]:
            add(season)["games"][game] = json.loads(d)
    sb_over = sb_state()["st"] == "final"
    for season, line in tc_bingo(c, uid).items():
        add(season)["games"]["bingo"] = {**line, "over": sb_over}
    for season, line in full_leagues.cups(c, uid).items():
        add(season)["games"]["leagues"] = line
    for season, lines in tc_daily(c, uid, cfg["trivia"], cfg["games"]).items():
        add(season)["daily"] = lines
    for s in by.values():
        for line in s["games"].values():
            line["over"] = line["over"] or s["season"] < cur
            if line["over"] and line.pop("beat", False) and line["rank"] <= 3:
                line["cup"] = line["rank"]
            line.pop("beat", None)
    return sorted(by.values(), key=lambda s: -s["season"])


# --- best ball leagues and drafts ---
BB_SIZES, BB_ROUNDS, BB_FULL, BB_SCORING = (4, 6, 8, 10, 12, 14), range(10, 21), range(10, 31), ("ppr", "half", "std")  # full leagues can have deeper rosters
BB_CLOCKS = (30, 60, 90, 120, 3600, 4 * 3600, 8 * 3600, 24 * 3600)  # seconds per pick; an hour or more is a slow draft
BB_RUN, BB_IN, BB_QUEUE = 10, 25, 60  # leagues one person can run and be in each season, and players in a queue
BB_POS, BB_FLEX = ("QB", "RB", "WR", "TE", "K", "DEF"), ("RB", "WR", "TE")
BB_SLOTS = {"QB": 1, "RB": 2, "WR": 3, "TE": 1, "FLEX": 1, "SFLEX": 0, "K": 0, "DEF": 0}  # the usual lineup. FLEX is an RB, WR, or TE, and SFLEX adds a QB
BB_MOST = {"QB": 2, "RB": 4, "WR": 5, "TE": 3, "FLEX": 4, "SFLEX": 2, "K": 2, "DEF": 2}
BB_STARTERS = (5, 14)  # the fewest and most starters a league can have
BB_PTS = {"pyd": 0.04, "ptd": 4, "int": -2, "ryd": 0.1, "rtd": 6, "rec": 1, "recte": 0, "reyd": 0.1, "retd": 6, "sttd": 6, "two": 2, "fl": -2,
          "fg": 3, "fg40": 4, "fg50": 5, "fgmiss": -1, "xp": 1, "xpmiss": -1, "dsk": 1, "dint": 2, "fr": 2, "sfty": 2, "blk": 2, "dtd": 6}
BB_REC = {"ppr": 1, "half": 0.5, "std": 0}  # points per catch. "recte" is extra for a tight end's
BB_DEPTH = {"QB": 1.5, "RB": 1.39, "WR": 1.286, "TE": 1.21, "K": 1, "DEF": 1}  # players worth rostering for each starting spot, per team
BB_SHARE = {"QB": {"SFLEX": 0.87}, "RB": {"FLEX": 0.4}, "WR": {"FLEX": 0.5}, "TE": {"FLEX": 0.1}}  # how a flex spot splits between them
BB_BOT, BB_MISS = 2, 2  # seconds a bot takes, and misses in a row before autopick stays on for someone
BB_NAME = re.compile(r"[\w .,'&!?#()-]+")
BB_COLS = ("id", "code", "season", "practice", "name", "owner", "size", "rounds", "scoring", "clock", "st", "n", "due", "v", "cfg", "kind", "rules", "carry", "seq")
_bb_seen = {}  # {(league id, user id): last time their draft room asked for changes}
_bb_eyes = {}  # the same, but only while the page was in view: a draft in a tab behind others doesn't count
_bb_up = time.time()  # when this server started, since it can't know who had a draft open before that
_bb_pool = {"src": None}


def bb_pool():
    """{"season", "by": {player id: (name, pos, team)}, "order": {scoring: [(id, pos), ...]}} from data/bestball.json."""
    src = data("bestball.json")
    if not src:
        raise Bad(503, "The player list isn't ready yet. Try again later.")
    if _bb_pool["src"] is not src:
        ps = src["players"] + src.get("more", [])
        _bb_pool.update(p={"season": src["season"], "by": {r[0]: (r[1], r[2], r[3]) for r in ps}, "rows": ps, "cols": src.get("cols", {}), "dyn": src.get("dyn", {}),
                           "st": src.get("st", {}), "ranks": {}}, src=src)
    return _bb_pool["p"]


def bb_cfg(L):
    """{"slots": how many of each starting spot, "pts": points for each stat} for any league, always complete. The cfg column
    is empty for the usual lineup and scoring."""
    x = json.loads(L["cfg"]) if L["cfg"] else {}
    return {"slots": x.get("slots") or dict(BB_SLOTS), "pts": x.get("pts") or {**BB_PTS, "rec": BB_REC[L["scoring"]]}}


def bb_can(slots, pos):
    """Whether a position can ever start in this lineup, so whether it can be drafted."""
    return bool(slots[pos] or pos in BB_FLEX and slots["FLEX"] or pos not in ("K", "DEF") and slots["SFLEX"])


def bb_ranks(L):
    """[(player id, position, projected points)] for one league, best first: points over the last player worth a roster spot at
    the position, in a 12-team league with this lineup. Players without a projection come last. A dynasty league goes by dynasty
    value first, so a rookie with no projection yet still has a place."""
    P, cfg, dynasty = bb_pool(), bb_cfg(L), L["kind"] == "full" and full_leagues.rules(L)["type"] == "dynasty"
    key = json.dumps([cfg, dynasty], sort_keys=True)
    if key in P["ranks"]:
        return P["ranks"][key]
    slots, pts, by = cfg["slots"], {**cfg["pts"], "other": 1}, {}
    usual = next((i for i, k in enumerate(BB_SCORING) if cfg["pts"] == {**BB_PTS, "rec": BB_REC[k]}), None)
    for r in P["rows"]:
        if bb_can(slots, r[2]):
            st, proj = P["st"].get(r[0]), r[5][usual or 0]
            if usual is None and st:
                each = {**pts, "rec": pts["rec"] + pts["recte"]} if r[2] == "TE" else pts
                proj = round(sum(v * each[k] for k, v in zip(P["cols"].get(r[2]) or P["cols"]["skill"], st)), 1)
            by.setdefault(r[2], []).append((r[0], r[1], proj))
    out = []
    for pos, ps in by.items():
        ps.sort(key=lambda x: -x[2])
        deep = 12 * BB_DEPTH[pos] * (slots[pos] + sum(slots[k] * v for k, v in BB_SHARE.get(pos, {}).items()))
        base = ps[min(max(1, round(deep)), len(ps)) - 1][2]
        out += [(proj <= 0, base - proj, name, pid, pos, proj) for pid, name, proj in ps]
    if len(P["ranks"]) > 500:
        P["ranks"].clear()
    out.sort()
    if dynasty:
        worth = {x[3]: full_leagues.keep.value(x[3], x[4], slots) for x in out}
        out.sort(key=lambda x: -worth[x[3]])
    P["ranks"][key] = [(pid, pos, proj) for *_, pid, pos, proj in out]
    return P["ranks"][key]


def bb_practice(season):
    """Real leagues open on August 1, once rosters have settled. Anything made earlier is for practice."""
    return now() < dt.datetime(season, 8, 1, 4, tzinfo=dt.timezone.utc).timestamp()


def bb_league(c, code):
    code = re.sub(r"[^A-Z0-9]", "", str(code).upper())
    r = c.execute(f"SELECT {', '.join(BB_COLS)} FROM bb_leagues WHERE code=?", (code,)).fetchone()
    if not r:
        raise Bad(404, "No league has that link. Check it with whoever sent it.")
    return bb_row(r)


def bb_row(r):
    L = dict(zip(BB_COLS, r))
    L["seq"] = json.loads(L["seq"]) if L["seq"] else None
    return L


def bb_teams(c, lid):
    """Every team, in draft order. uid and user are its manager, co_uid and co its co-manager (league_plan.py), and uids is everyone who runs it."""
    T = [dict(zip(("id", "uid", "name", "slot", "auto", "missed", "queue", "user", "co_uid", "co"), r)) for r in c.execute(
        """SELECT t.id, t.user_id, t.name, t.slot, t.auto, t.missed, t.queue, u.name, m.user_id, w.name FROM bb_teams t LEFT JOIN users u ON u.id = t.user_id
           LEFT JOIN bb_mates m ON m.team_id = t.id LEFT JOIN users w ON w.id = m.user_id WHERE t.league_id=? ORDER BY t.slot""", (lid,))]
    for t in T:
        t["uids"] = [x for x in (t["uid"], t["co_uid"]) if x]
    return T


def bb_my(T, uid):
    """The team this person runs, as its manager or co-manager, or None."""
    return next((t for t in T if uid and uid in t["uids"]), None)


def bb_bump(c, lid):
    c.execute("UPDATE bb_leagues SET v = v + 1 WHERE id=?", (lid,))


def bb_slot(L, n):
    """Whose turn pick n (from 0) is, as a draft slot from 0. A snake: every other round runs backwards. A keeper or dynasty
    league's later drafts have traded picks and keepers, so theirs is written out in seq: [[round, column on the board, slot], ...]."""
    if L["seq"]:
        return L["seq"][n][2]
    rd, k = divmod(n, L["size"])
    return L["size"] - 1 - k if rd % 2 else k


def bb_total(L):
    """How many picks the draft has."""
    return len(L["seq"]) if L["seq"] else L["size"] * L["rounds"]


def bb_no(L, n):
    """Pick n as "round.pick", like 2.05."""
    if L["seq"]:
        rd, col, _ = L["seq"][n]
        return f"{rd + 1}.{(L['size'] - 1 - col if rd % 2 and full_leagues.rules(L)['type'] != 'dynasty' else col) + 1:02d}"
    return f"{n // L['size'] + 1}.{n % L['size'] + 1:02d}"


def bb_clean(s, what):
    s = tidy(s)
    if not 3 <= len(s) <= 30 or not BB_NAME.fullmatch(s):
        raise Bad(400, f"{what} names are 3 to 30 letters, numbers, spaces, and simple punctuation.")
    if RESERVED.search(s):
        raise Bad(400, "That name is reserved. Pick another.")
    return s


def bb_begin(h, c, b, owner=False):
    """(user, league, teams) for a change, with the database locked so two picks can't cross."""
    u = h.need_named(c)
    slow_down("bestball:" + str(u["id"]), 120)
    c.commit()
    c.execute("BEGIN IMMEDIATE")
    L = bb_league(c, b.get("code", ""))
    if owner and L["owner"] != u["id"]:
        raise Bad(403, "Only the commissioner can do that.")
    return u, L, bb_teams(c, L["id"])


def bb_mine(T, uid):
    t = bb_my(T, uid)
    if not t:
        raise Bad(403, "You don't have a team in this league.")
    return t


def bb_done(c, L, u):
    bb_bump(c, L["id"])
    c.commit()
    return bb_payload(c, bb_league(c, L["code"]), u)


def bb_payload(c, L, u):
    T, t = bb_teams(c, L["id"]), now()
    uid = u and u["id"]
    ix = {x["id"]: i for i, x in enumerate(T)}
    mine = bb_my(T, uid)
    host = c.execute("SELECT name FROM users WHERE id=?", (L["owner"],)).fetchone()
    return {**{k: L[k] for k in ("code", "season", "name", "size", "rounds", "scoring", "clock", "st", "n", "v")}, "cfg": bb_cfg(L), "kind": L["kind"], "rules": full_leagues.rules(L) if L["kind"] == "full" else None, "practice": bool(L["practice"]),
            **full_leagues.keep.draft_info(c, L, ix), **full_leagues.league_plan.lobby(c, L, mine, uid), "sheet": full_leagues.league_lists.seen(c, mine),
            "host": host[0] if host else None, "owner": uid == L["owner"], "left": bb_left(L, t), "mine": ix[mine["id"]] if mine else None,
            "teams": [{"id": x["id"], "name": x["name"], "user": x["user"], "co": x["co"], "auto": bool(x["auto"]), "bot": x["uid"] is None} for x in T],
            "picks": [[ix[a], *rest] for a, *rest in c.execute("SELECT team_id, pid, name, pos, nfl, auto FROM bb_picks WHERE league_id=? ORDER BY n", (L["id"],))],
            "queue": json.loads(mine["queue"]) if mine else [], "here": bb_here(L["id"], T, t)}


def bb_left(L, t):
    """Seconds left for this pick: from the deadline while drafting, or what was on the clock when it was paused."""
    return None if L["due"] is None else max(0, L["due"] - t) if L["st"] == "draft" else L["due"] if L["st"] == "paused" else None


def bb_here(lid, T, t):
    return [i for i, x in enumerate(T) if any(t - _bb_seen.get((lid, uid), 0) < 12 for uid in x["uids"])]


def bb_turn(c, L, T, n):
    """Put pick n on the clock, or finish the draft."""
    over = n >= bb_total(L)
    wait = 0 if over else BB_BOT if T[bb_slot(L, n)]["auto"] else L["clock"]
    c.execute("UPDATE bb_leagues SET n=?, st=?, due=? WHERE id=?", (n, "done" if over else "draft", None if over else now() + wait, L["id"]))


def bb_take(c, L, T, team, pid, info, auto):
    c.execute("INSERT INTO bb_picks (league_id, n, team_id, pid, name, pos, nfl, auto, at) VALUES (?,?,?,?,?,?,?,?,?)",
              (L["id"], L["n"], team["id"], pid, *info, int(auto), now()))
    bb_turn(c, L, T, L["n"] + 1)
    if L["kind"] == "full" and L["n"] + 1 >= bb_total(L):
        full_leagues.drafted(c, L)


def bb_gap(slots, have):
    """How many more picks a roster needs before it can fill this lineup."""
    need = sum(max(0, slots[p] - have[p]) for p in BB_POS)
    spare = sum(max(0, have[p] - slots[p]) for p in BB_FLEX) - slots["FLEX"]
    return need + max(0, -spare) + max(0, slots["SFLEX"] - max(0, spare) - max(0, have["QB"] - slots["QB"]))


def bb_choose(c, L, team):
    """The player autopick takes: the first in the team's queue who is still there, else the best by the team's cheat sheet
    (league_lists.py), or by the league's rankings if it hasn't made one, that the roster has room for. It always leaves enough picks to fill the lineup and, in a longer draft, a backup or two."""
    P, S, taken, have = bb_pool(), bb_cfg(L)["slots"], set(), dict.fromkeys(BB_POS, 0)
    for tid, pid, pos in c.execute("SELECT team_id, pid, pos FROM bb_picks WHERE league_id=?", (L["id"],)):
        taken.add(pid)
        if tid == team["id"]:
            have[pos] += 1
    for tid, pid, pos in full_leagues.keep.base(c, L):  # on a team since before the draft
        taken.add(pid)
        if tid == team["id"]:
            have[pos] += 1
    left, qbs = sum(bb_slot(L, i) == team["slot"] for i in range(L["n"], bb_total(L))), S["QB"] + S["SFLEX"]
    # backups for byes and injuries, and the most of each position worth holding
    more = {**S, "FLEX": 0, "SFLEX": 0, **{p: n + k for p, n, k in (("QB", qbs, 1), ("RB", S["RB"], 2), ("WR", S["WR"], 2), ("TE", S["TE"], 1)) if bb_can(S, p)}}
    cap = {"QB": qbs + 2, "RB": 2 * S["RB"] + S["FLEX"] + 2, "WR": 2 * S["WR"] + S["FLEX"] + 2, "TE": 2 * S["TE"] + 1, "K": S["K"] + 1, "DEF": S["DEF"] + 1}
    want = [x for x in (S, more) if bb_gap(x, have) <= left]
    fits = {p for p in BB_POS if bb_can(S, p) and have[p] < cap[p] and all(bb_gap(x, {**have, p: have[p] + 1}) < left for x in want)}
    for pid in json.loads(team["queue"]):
        if pid in P["by"] and pid not in taken and P["by"][pid][1] in fits:
            return pid
    ids, skip = full_leagues.league_lists.sheet(c, team["id"])
    ranks = [(pid, pos) for pid, pos, _ in full_leagues.league_lists.order(bb_ranks(L), ids) if pid not in taken]
    free = [x for x in ranks if x[1] in fits] or ranks
    free = [x for x in free if x[0] not in skip] or free
    # a kicker, a defense, and a second quarterback or tight end can wait
    kd = sum(max(0, S[p] - have[p]) for p in ("K", "DEF"))
    wait = {p for p in ("QB", "TE") if have[p] >= max(1, qbs if p == "QB" else S[p]) and sum(have.values()) < 8} | ({"K", "DEF"} if left > kd + 2 else set())
    free = [x for x in free if x[1] not in wait] or free
    if team["uid"] is None:  # bots differ a little, so practice drafts do too
        return free[min(int(secrets.SystemRandom().expovariate(0.7)), len(free) - 1)][0]
    return free[0][0]


def bb_tick(c):
    """Pick for every team whose time is up. Returns how many picks were made."""
    made = 0
    for (code,) in c.execute("SELECT code FROM bb_leagues WHERE st='draft' AND due<=?", (now(),)).fetchall():
        try:
            c.execute("BEGIN IMMEDIATE")
            L = bb_league(c, code)
            if L["st"] == "draft" and L["due"] <= now():  # nobody got in first
                T = bb_teams(c, L["id"])
                team = T[bb_slot(L, L["n"])]
                pid = bb_choose(c, L, team)
                if not team["auto"]:
                    team["missed"] += 1
                    team["auto"] = int(team["missed"] >= BB_MISS)
                    c.execute("UPDATE bb_teams SET missed=?, auto=? WHERE id=?", (team["missed"], team["auto"], team["id"]))
                bb_take(c, L, T, team, pid, bb_pool()["by"][pid], True)
                bb_bump(c, L["id"])
                made += 1
            c.commit()
        except Exception as e:  # noqa: BLE001 (one league's trouble must not stop the others' clocks)
            c.rollback()
            log(f"best ball {code}: {type(e).__name__}: {e}")
    return made


def bb_wake(c):
    """After a restart nobody loses their pick to the time the server was off: every clock has at least 30 seconds."""
    c.execute("UPDATE bb_leagues SET due=? WHERE st='draft' AND due<?", (now() + 30, now() + 30))
    c.commit()


def bb_clock():
    c = db()
    while True:
        try:
            bb_tick(c)
        except Exception as e:  # noqa: BLE001 (the clock has to keep running)
            log(f"best ball clock: {type(e).__name__}: {e}")
        time.sleep(0.5)


def bb_span(s):
    """Seconds as words, for alerts."""
    n, unit = (s, "second") if s < 100 else (round(s / 60), "minute") if s < 5400 else (round(s / 3600), "hour")
    return f"{'' if unit == 'second' else 'about '}{n} {unit}{'' if n == 1 else 's'}"


def bb_alerts(c, turns, t=None):
    """Whose turn it is with nobody looking, as [(user id, message, seconds it's worth sending for)], each pick once.
    turns, {league id: (pick, when it was first seen here)}, is kept between calls. Someone who saw the draft room after their
    turn came up isn't told, and neither is anyone on autopick. "told" on the league is the last pick dealt with."""
    t, out, live = t or time.time(), [], set()
    for lid, code, name, n, due, clock in c.execute("SELECT id, code, name, n, due, clock FROM bb_leagues WHERE st='draft' AND told IS NOT n").fetchall():
        live.add(lid)
        if turns.get(lid, (None,))[0] != n:
            turns[lid] = (n, t)
        L = bb_league(c, code)
        if L["n"] != n:
            continue
        team = bb_teams(c, lid)[bb_slot(L, n)]
        if team["uid"] is None or team["auto"]:
            continue
        seen, left = max(_bb_eyes.get((lid, uid), 0) for uid in team["uids"]), int(due - t)
        # the page asks every second or two in a fast draft, and every ten in a slow one
        if seen < turns[lid][1] and t - max(seen, _bb_up) < (15 if clock >= 3600 else 5):
            continue
        done = c.execute("UPDATE bb_leagues SET told=? WHERE id=? AND n=? AND st='draft'", (n, lid, n)).rowcount
        c.commit()  # saved before sending: a crash never sends twice
        if done and seen < turns[lid][1] and left >= 5:
            msg = {"title": "You're on the clock", "body": f"Pick {bb_no(L, n)} in {name}. You have {bb_span(left)}.", "url": f"{SITE}/#bestball-{code}", "tag": "turn-" + code, "renotify": True}
            out += [(uid, msg, left) for uid in team["uids"]]
    for lid in set(turns) - live:
        del turns[lid]
    return out


def bb_watch():
    c, turns = db(), {}
    while True:
        try:
            for uid, msg, ttl in bb_alerts(c, turns):
                threading.Thread(target=push_to, args=(uid, "turn", msg, ttl), daemon=True).start()
        except Exception as e:  # noqa: BLE001
            c.rollback()
            log(f"best ball alerts: {type(e).__name__}: {e}")
        time.sleep(1)


def bb_drop(c, lid, uid):
    """Someone leaves a league or deletes their account. Before the draft their seat opens up; after that autopick or the
    drafted roster carries on without their name. The league passes to someone else, or goes if no one is left.
    A team with a co-manager is theirs from then on, and so is the league if the manager ran it."""
    L = bb_row(c.execute(f"SELECT {', '.join(BB_COLS)} FROM bb_leagues WHERE id=?", (lid,)).fetchone())
    T = bb_teams(c, lid)
    team, rest = bb_mine(T, uid), [t for t in T if t["uid"] and t["uid"] != uid]
    full_leagues.league_lists.left(c, lid, uid, None if team["co_uid"] else team["id"])
    if team["co_uid"]:
        c.execute("DELETE FROM bb_mates WHERE team_id=?", (team["id"],))
        if uid == team["uid"]:
            c.execute("UPDATE bb_teams SET user_id=? WHERE id=?", (team["co_uid"], team["id"]))
            c.execute("UPDATE bb_leagues SET owner=? WHERE id=? AND owner=?", (team["co_uid"], lid, uid))
        bb_bump(c, lid)
        return
    c.execute("DELETE FROM bb_invites WHERE team_id=?", (team["id"],))
    if not rest:
        c.execute("DELETE FROM bb_leagues WHERE id=?", (lid,))
        return
    if L["st"] == "open" and not L["carry"]:  # a keeper or dynasty team stays, with its players, for someone to take over
        c.execute("DELETE FROM bb_teams WHERE id=?", (team["id"],))
        for i, t in enumerate(t for t in T if t is not team):
            c.execute("UPDATE bb_teams SET slot=? WHERE id=?", (i, t["id"]))
    else:
        c.execute("UPDATE bb_teams SET user_id=NULL, name=?, auto=1, queue='[]' WHERE id=?", (f"Team {team['slot'] + 1}", team["id"]))
        full_leagues.left(c, lid, team["id"])
        if L["st"] == "draft" and bb_slot(L, L["n"]) == team["slot"]:
            c.execute("UPDATE bb_leagues SET due=? WHERE id=?", (now() + BB_BOT, lid))
    if L["owner"] == uid:
        c.execute("UPDATE bb_leagues SET owner=? WHERE id=?", (rest[0]["uid"], lid))
    bb_bump(c, lid)


def bb_rules(b, was=None):
    """(size, rounds, scoring, clock, cfg) from a form. Without "slots" or "pts" it keeps the league's own (was), or the usual ones."""
    v, full = [b.get(k) for k in ("size", "rounds", "scoring", "clock")], (was["kind"] if was else b.get("kind")) == "full"
    if type(v[0]) is not int or type(v[1]) is not int or type(v[3]) is not int or v[0] not in BB_SIZES or v[1] not in (BB_FULL if full else BB_ROUNDS) or v[2] not in BB_SCORING or v[3] not in BB_CLOCKS:
        raise Bad(400, "Those league settings don't work. Reload the page and try again.")
    old = json.loads(was["cfg"]) if was and was["cfg"] else {}
    slots, pts = b.get("slots", old.get("slots")), b.get("pts", old.get("pts"))
    if slots:
        if not isinstance(slots, dict) or set(slots) != set(BB_SLOTS) or not all(type(slots[k]) is int and 0 <= slots[k] <= BB_MOST[k] for k in slots):
            raise Bad(400, "That lineup doesn't work. Reload the page and try again.")
        n = sum(slots.values())
        if not BB_STARTERS[0] <= n <= BB_STARTERS[1]:
            raise Bad(400, f"A lineup needs {BB_STARTERS[0]} to {BB_STARTERS[1]} starters. This one has {n}.")
        if n > v[1]:
            raise Bad(400, f"{n} starters need at least {n} rounds.")
        if sum(bb_can(slots, r[2]) for r in bb_pool()["rows"]) < v[0] * v[1] * 1.2:
            raise Bad(400, "There aren't enough players for that lineup. Add a flex spot, or use fewer teams or rounds.")
    if pts:
        if not isinstance(pts, dict) or set(pts) != set(BB_PTS) or not all(type(x) in (int, float) and -20 <= x <= 20 for x in pts.values()):
            raise Bad(400, "Points have to be numbers from -20 to 20.")
        if any(abs(pts[k]) > 1 for k in ("pyd", "ryd", "reyd")):
            raise Bad(400, "Points per yard can be 1 at most.")
        pts = {k: round(pts[k], 3) for k in BB_PTS}
        v[2] = min(BB_SCORING, key=lambda k: abs(BB_REC[k] - pts["rec"]))  # the nearest usual scoring
        if pts == {**BB_PTS, "rec": BB_REC[v[2]]}:
            pts = None
    cfg = {k: x for k, x in (("slots", slots if slots != BB_SLOTS else None), ("pts", pts)) if x}
    return (*v, json.dumps(cfg) if cfg else None)


def bestball_mine(h, c, q, b):
    u, P = h.need_user(c), bb_pool()
    rows = c.execute("""SELECT l.code, l.name, l.season, l.practice, l.st, l.size, l.owner = ?, (SELECT COUNT(*) FROM bb_teams x WHERE x.league_id = l.id), t.name, l.n, l.rounds, t.slot
                        FROM bb_leagues l JOIN bb_teams t ON t.league_id = l.id WHERE t.user_id = ? AND l.kind = '' ORDER BY l.created DESC""", (u["id"], u["id"])).fetchall()
    out = [dict(zip(("code", "name", "season", "practice", "st", "size", "owner", "in", "team"), r)) for r in rows]
    for x, r in zip(out, rows):
        x["turn"] = r[4] == "draft" and bb_slot({"size": r[5], "seq": None}, r[9]) == r[11]
        if r[4] == "done":
            L = bb_league(c, r[0])
            T, S = bb_teams(c, L["id"]), bb_score(c, L)
            me = next((s for s in S["rows"] if T[s["i"]]["uid"] == u["id"]), None)
            if me and S["weeks"]:
                x.update(rank=me["rank"], pts=me["pts"], over=S["over"])
    return {"season": P["season"], "practice": bb_practice(P["season"]), "leagues": out, "slots": BB_SLOTS, "most": BB_MOST, "pts": BB_PTS}


def bestball_draft(h, c, q, b):
    """The league and its draft, or just the clock when nothing has changed since version v."""
    L, u = bb_league(c, q.get("code", "")), h.user(c)
    if u:
        _bb_seen[L["id"], u["id"]] = now()
        if q.get("away") != "1":  # sent by a page nobody can see
            _bb_eyes[L["id"], u["id"]] = time.time()
        for seen in (_bb_seen, _bb_eyes):
            if len(seen) > 20000:
                seen.clear()
    if q.get("v") == str(L["v"]):
        return {"v": L["v"], "left": bb_left(L, now()), "here": bb_here(L["id"], bb_teams(c, L["id"]), now())}
    return bb_payload(c, L, u)


def bestball_ranks(h, c, q, b):
    """The players a league can draft, best first for its own lineup and scoring: [[id, projected points], ...]."""
    return {"players": [[pid, proj] for pid, _, proj in bb_ranks(bb_league(c, q.get("code", "")))]}


def bestball_create(h, c, q, b):
    u, P = h.need_named(c), bb_pool()
    slow_down("bestball:" + str(u["id"]), 120)
    name, team, (size, rounds, scoring, clock, cfg) = bb_clean(b.get("name", ""), "League"), bb_clean(b.get("team") or u["name"], "Team"), bb_rules(b)
    full = b.get("kind") == "full"
    if full and not full_leagues.tester(c, u["id"]):
        raise Bad(403, "Full leagues are still being tested, so only a few accounts can start one.")
    rules = full_leagues.check_rules(b, size) if full else None
    _, code = bb_start(c, u, P["season"], name, team, size, rounds, scoring, clock, cfg, "full" if full else "", rules)
    c.commit()
    return {"code": code}


def bb_start(c, u, season, name, team, size, rounds, scoring, clock, cfg, kind, rules):
    """A new league with its first team in it, if this person has room for one: (id, code)."""
    bb_room(c, u["id"], season)
    lid, code = bb_new(c, u, season, int(bb_practice(season)), name, size, rounds, scoring, clock, cfg, kind, rules)
    c.execute("INSERT INTO bb_teams (league_id, user_id, name, slot) VALUES (?,?,?,0)", (lid, u["id"], team))
    return lid, code


def bb_new(c, u, season, practice, name, size, rounds, scoring, clock, cfg, kind, rules, carry=0):
    """A new league with nobody in it yet: (id, code)."""
    if c.execute("SELECT COUNT(*) FROM bb_leagues WHERE owner=? AND season=?", (u["id"], season)).fetchone()[0] >= BB_RUN:
        raise Bad(400, f"You can run up to {BB_RUN} leagues a season. Delete one to start another.")
    code = "".join(secrets.choice(CODE_ABC) for _ in range(10))
    lid = c.execute("INSERT INTO bb_leagues (code, season, practice, name, owner, size, rounds, scoring, clock, cfg, created, kind, rules, carry) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                    (code, season, practice, name, u["id"], size, rounds, scoring, clock, cfg, now(), kind, rules, carry)).lastrowid
    return lid, code


def bb_room(c, uid, season):
    if c.execute("SELECT COUNT(*) FROM bb_seats t JOIN bb_leagues l ON l.id = t.league_id WHERE t.user_id=? AND l.season=?", (uid, season)).fetchone()[0] >= BB_IN:
        raise Bad(400, f"You can be in up to {BB_IN} leagues a season.")


def bestball_join(h, c, q, b):
    u, L, T = bb_begin(h, c, b)
    if bb_my(T, u["id"]):
        return bb_payload(c, L, u)
    if L["st"] != "open":
        raise Bad(409, "This league has already drafted or is drafting now.")
    if len(T) >= L["size"]:
        raise Bad(409, "This league is full.")
    bb_room(c, u["id"], L["season"])
    c.execute("INSERT INTO bb_teams (league_id, user_id, name, slot) VALUES (?,?,?,?)", (L["id"], u["id"], bb_clean(b.get("team") or u["name"], "Team"), len(T)))
    return bb_done(c, L, u)


def bestball_leave(h, c, q, b):
    """Leave, or with "team" set, the commissioner takes someone out before the draft."""
    u, L, T = bb_begin(h, c, b)
    uid = u["id"]
    if b.get("team") is not None:
        t = next((t for t in T if t["id"] == b["team"]), None)
        if L["owner"] != u["id"] or L["st"] != "open" or not t or not t["uid"]:
            raise Bad(403, "Only the commissioner can take someone out, and only before the draft.")
        uid = t["uid"]
        if L["carry"] and uid == u["id"]:
            raise Bad(400, "Pick another manager.")
    bb_mine(T, uid)
    bb_drop(c, L["id"], uid)
    c.commit()
    return {"ok": True}


def bestball_team(h, c, q, b):
    """Rename your team, or turn your autopick on or off."""
    u, L, T = bb_begin(h, c, b)
    t = bb_mine(T, u["id"])
    if b.get("name") is not None:
        c.execute("UPDATE bb_teams SET name=? WHERE id=?", (bb_clean(b["name"], "Team"), t["id"]))
    if isinstance(b.get("auto"), bool):
        c.execute("UPDATE bb_teams SET auto=?, missed=0 WHERE id=?", (int(b["auto"]), t["id"]))
        if L["st"] == "draft" and bb_slot(L, L["n"]) == t["slot"] and b["auto"] != bool(t["auto"]):
            c.execute("UPDATE bb_leagues SET due=? WHERE id=?", (now() + (BB_BOT if b["auto"] else L["clock"]), L["id"]))
    return bb_done(c, L, u)


def bestball_settings(h, c, q, b):
    u, L, T = bb_begin(h, c, b, owner=True)
    if L["st"] != "open":
        raise Bad(409, "Settings are fixed once the draft starts.")
    name, (size, rounds, scoring, clock, cfg) = bb_clean(b.get("name", ""), "League"), bb_rules(b, L)
    if L["carry"] and (size != L["size"] or rounds < L["rounds"]):
        raise Bad(400, "Teams and rosters carry over in this league, so it can't change size, and rosters can only grow.")
    if size < len(T):
        raise Bad(400, f"{len(T)} people are already in, so the league can't be smaller than that.")
    rules = full_leagues.check_rules(b, size, L) if L["kind"] == "full" else None
    if L["carry"]:
        full_leagues.keep.allow(c, L, json.loads(rules))
    c.execute("UPDATE bb_leagues SET name=?, size=?, rounds=?, scoring=?, clock=?, cfg=?, rules=? WHERE id=?", (name, size, rounds, scoring, clock, cfg, rules, L["id"]))
    return bb_done(c, L, u)


def bestball_order(h, c, q, b):
    """Set the draft order: team ids from first pick to last, or nothing for a random one."""
    u, L, T = bb_begin(h, c, b, owner=True)
    ids = b.get("ids")
    if L["st"] != "open":
        raise Bad(409, "The order is fixed once the draft starts.")
    if ids is None:
        ids = [t["id"] for t in T]
        secrets.SystemRandom().shuffle(ids)
    if not isinstance(ids, list) or not all(type(i) is int for i in ids) or sorted(ids) != sorted(t["id"] for t in T):
        raise Bad(409, "Someone just joined or left. Try again.")
    for i, tid in enumerate(ids):
        c.execute("UPDATE bb_teams SET slot=? WHERE id=?", (i, tid))
    return bb_done(c, L, u)


def bestball_run(h, c, q, b):
    """The commissioner's buttons: start, pause, resume, undo the last pick, and delete the league."""
    u, L, T = bb_begin(h, c, b, owner=True)
    do, lid = b.get("do"), L["id"]
    if do == "start" and L["st"] == "open":
        if len(T) < L["size"]:
            if not L["practice"]:
                raise Bad(409, f"The league needs {L['size'] - len(T)} more before the draft can start. You can also make it smaller.")
            for i in range(len(T), L["size"]):
                c.execute("INSERT INTO bb_teams (league_id, name, slot, auto) VALUES (?,?,?,1)", (lid, f"Bot {i - len(T) + 1}", i))
            T = bb_teams(c, lid)
        if L["carry"]:
            full_leagues.keep.line_up(c, L)
            L = bb_league(c, L["code"])
        bb_turn(c, L, T, 0)
    elif do == "pause" and L["st"] == "draft":
        c.execute("UPDATE bb_leagues SET st='paused', due=? WHERE id=?", (max(5, L["due"] - now()), lid))
    elif do == "resume" and L["st"] == "paused":
        c.execute("UPDATE bb_leagues SET st='draft', due=?, told=NULL WHERE id=?", (now() + (L["due"] or L["clock"]), lid))  # and a new alert
    elif do == "undo" and L["st"] in ("draft", "paused", "done") and L["n"]:
        if L["st"] == "done" and L["kind"] == "full":
            full_leagues.undraft(c, lid)
        elif L["st"] == "done" and not L["practice"] and bb_score(c, L)["weeks"]:
            raise Bad(409, "Scoring has started, so the draft is final.")
        # paused, so an autopick can't take the same player straight back
        c.execute("DELETE FROM bb_picks WHERE league_id=? AND n=?", (lid, L["n"] - 1))
        c.execute("UPDATE bb_leagues SET n=n-1, st='paused', due=? WHERE id=?", (L["clock"], lid))
    elif do == "delete":
        c.execute("DELETE FROM bb_leagues WHERE id=?", (lid,))
        c.commit()
        return {"ok": True}
    else:
        raise Bad(409, "The draft has moved on. Look again and try once more.")
    return bb_done(c, L, u)


def bestball_transfer(h, c, q, b):
    """The commissioner hands the league to someone else in it, at any point. They keep their own team."""
    u, L, T = bb_begin(h, c, b, owner=True)
    t = next((t for t in T if t["id"] == b.get("team")), None)
    if not t or not t["uid"] or t["uid"] == u["id"]:
        raise Bad(400, "Pick someone else in this league.")
    if c.execute("SELECT COUNT(*) FROM bb_leagues WHERE owner=? AND season=?", (t["uid"], L["season"])).fetchone()[0] >= BB_RUN:
        raise Bad(409, "They already run as many leagues as one person can.")
    c.execute("UPDATE bb_leagues SET owner=? WHERE id=?", (t["uid"], L["id"]))
    if L["kind"] == "full":
        full_leagues.league_plan.news(c, L, t, "heir", boss=True)
    return bb_done(c, L, u)


def bestball_pick(h, c, q, b):
    """Draft a player: yours on your turn, or as commissioner for whoever is on the clock ("for" set). "n" is the pick the
    browser was looking at, so a slow tap can't spend the next one."""
    u, L, T = bb_begin(h, c, b)
    if L["st"] != "draft":
        raise Bad(409, "The draft is paused." if L["st"] == "paused" else "This draft isn't running.")
    team, pid, P = T[bb_slot(L, L["n"])], str(b.get("pid", "")), bb_pool()
    if b.get("n") != L["n"]:
        raise Bad(409, "That pick was just made. Look again.")
    if u["id"] not in team["uids"] and not (b.get("for") is True and L["owner"] == u["id"]):
        raise Bad(409, "It's not your turn.")
    if pid not in P["by"]:
        raise Bad(400, "That player isn't in this draft.")
    if not bb_can(bb_cfg(L)["slots"], P["by"][pid][1]):
        raise Bad(400, "This league's lineup has no spot for that position.")
    if c.execute("SELECT 1 FROM bb_picks WHERE league_id=? AND pid=?", (L["id"], pid)).fetchone() or pid in {p for _, p, _ in full_leagues.keep.base(c, L)}:
        raise Bad(409, "That player is already taken.")
    if u["id"] in team["uids"]:
        c.execute("UPDATE bb_teams SET missed=0, auto=0 WHERE id=?", (team["id"],))
        team["auto"] = 0
    bb_take(c, L, T, team, pid, P["by"][pid], False)
    return bb_done(c, L, u)


def bestball_queue(h, c, q, b):
    u, L, T = bb_begin(h, c, b)
    t, ids, P = bb_mine(T, u["id"]), b.get("ids"), bb_pool()
    if not isinstance(ids, list) or len(ids) > BB_QUEUE or not all(isinstance(i, str) and i in P["by"] for i in ids) or len(set(ids)) != len(ids):
        raise Bad(400, f"A queue holds up to {BB_QUEUE} players from the list.")
    c.execute("UPDATE bb_teams SET queue=? WHERE id=?", (json.dumps(ids), t["id"]))
    c.commit()  # only its owner sees a queue, so nobody else needs a new version
    return {"queue": ids}


def bestball_report(h, c, q, b):
    """Report a league name, or a team name with "team" set."""
    u, L, T = bb_begin(h, c, b)
    t = next((t for t in T if t["id"] == b.get("team")), None)
    c.execute("INSERT INTO bb_reports (user_id, league_id, team_id, name, at) VALUES (?,?,?,?,?) ON CONFLICT DO NOTHING",
              (u["id"], L["id"], t["id"] if t else 0, t["name"] if t else L["name"], now()))
    c.commit()
    return {"ok": True}


# --- best ball scoring ---
BB_LAST, BB_OFF = 17, 4 * 86400  # the last week that counts, and how long after kickoff a game with no result counts as called off
_bb_pts, _bb_scores = {}, {}  # points by season, and standings by league, kept until something they came from changes


def bb_points(season):
    """{"id", "games": {game id: {wk, a, h, ko, st, sure}}, "p": {week: {player id: (stats, stat line, game id)}}} for one season. nflverse's numbers win over the live ones, game by game; sure means they're in."""
    src, live = data(f"bestball-points/{season}.json"), data("bestball-live.json")
    hit = _bb_pts.get(season)
    if hit and hit[0] is src and hit[1] is live:
        return hit[2]
    lg = live["games"] if live and live.get("season") == season else {}
    G, P = {}, {}
    for gid, (wk, a, h, ko, sure) in (src or {"games": {}})["games"].items():
        L = lg.get(gid) or {}
        G[gid] = {"wk": wk, "a": a, "h": h, "ko": ko, "st": "final" if sure else L.get("st", "scheduled"), "sure": bool(sure)}
        for pid, v in ((src["p"].get(gid) if sure else L.get("p")) or {}).items():
            P.setdefault(wk, {})[pid] = (*v, gid)
    out = {"id": secrets.token_hex(4), "games": G, "p": P}
    _bb_pts[season] = (src, live, out)
    return out


def bb_ended(g, t):
    """Final, or called off: still no result days after its kickoff."""
    return g["st"] == "final" or bool(g["ko"]) and g["st"] == "scheduled" and t > g["ko"] + BB_OFF


def bb_worth(roster, stats, pts):
    """{player id: points} for everyone on a roster with stats that week. roster: [(player id, position)], stats: bb_points()["p"][week],
    pts: the league's, from bb_cfg. A defense's points for points allowed ("pap") are the same in every league."""
    out = {}
    for pid, pos in roster:
        if pid in stats:
            s = stats[pid][0]
            out[pid] = round(sum(v * (1 if k == "pap" else pts[k]) for k, v in s.items()) + (s.get("rec", 0) * pts["recte"] if pos == "TE" else 0), 2)
    return out


def bb_lineup(roster, worth, slots):
    """(points, {player id: spot}) for the best lineup in one week. worth: bb_worth, slots: the league's, from bb_cfg. Each position's
    own spots fill first, then the flex, then the superflex. Everyone a spot takes also fits the ones filled after it, so this is
    always the most points possible. Someone who didn't play is worth 0, so they stand in for a player who lost points."""
    room, used, total = dict(slots), {}, 0
    left = sorted(roster, key=lambda r: (-worth.get(r[0], 0), r[0] not in worth))
    for fits in (lambda pos: pos, lambda pos: pos in BB_FLEX and "FLEX", lambda pos: pos not in ("K", "DEF") and "SFLEX"):
        for pid, pos in left:
            spot = fits(pos)
            if pid not in used and spot and room[spot]:
                room[spot] -= 1
                used[pid] = spot
                total += worth.get(pid, 0)
    return round(total, 2), used


def bb_score(c, L):
    """Standings for a drafted league: {"season", "from", "first", "weeks", "over", "sure", "live", "rows"}. weeks: the weeks that have
    kicked off, "full": the ones that are over. A week only counts if the draft finished before its first kickoff, so nobody can draft points they have already seen.
    Practice leagues replay the season before theirs, all of it. "over": week 17 is done; "sure": and every game's official stats are in."""
    season, t = L["season"] - L["practice"], now()
    D = bb_points(season)
    G, first = D["games"], {}
    for g in G.values():
        if g["ko"]:
            first[g["wk"]] = min(first.get(g["wk"], g["ko"]), g["ko"])
    end = c.execute("SELECT MAX(at) FROM bb_picks WHERE league_id=?", (L["id"],)).fetchone()[0] or 0
    start = 1 if L["practice"] else next((w for w in sorted(first) if first[w] > end), BB_LAST + 1 if first else 1)
    weeks = [w for w in sorted(first) if w >= start and first[w] <= t]
    full = [w for w in weeks if all(bb_ended(g, t) for g in G.values() if g["wk"] == w)]
    key = (D["id"], L["v"], tuple(weeks), tuple(full))
    hit = _bb_scores.get(L["id"])
    if hit and hit[0] == key:
        return hit[1]
    cfg, rosters = bb_cfg(L), {}
    for tid, pid, pos in c.execute("SELECT team_id, pid, pos FROM bb_picks WHERE league_id=? ORDER BY n", (L["id"],)):
        rosters.setdefault(tid, []).append((pid, pos))
    rows = []
    for i, x in enumerate(bb_teams(c, L["id"])):
        r = rosters.get(x["id"], [])
        wk = [bb_lineup(r, bb_worth(r, D["p"].get(w, {}), cfg["pts"]), cfg["slots"])[0] for w in weeks]
        rows.append({"i": i, "name": x["name"], "pts": round(sum(wk), 2), "wk": wk, "won": 0})
    for j, w in enumerate(weeks):
        top = max(r["wk"][j] for r in rows)
        for r in rows:
            r["won"] += w in full and r["wk"][j] == top
    out = {"key": hashlib.sha256(repr(key).encode()).hexdigest()[:12], "season": season, "from": start, "first": first.get(start), "weeks": weeks, "full": full, "over": BB_LAST in full,
           "sure": BB_LAST in full and all(g["sure"] for g in G.values() if g["wk"] in full and g["st"] == "final"),
           "live": any(g["st"] == "live" for g in G.values()), "rows": ranked(rows, lambda r: -r["pts"])}
    if len(_bb_scores) > 2000:
        _bb_scores.clear()
    _bb_scores[L["id"]] = (key, out)
    return out


def bestball_scores(h, c, q, b):
    """Standings, and every team's lineup for one week ("wk", the latest without it). Just the key when nothing has changed since "key".
    A lineup is [[player id, spot or null, points, stat line, state]], in draft order. State: played, live, later, off (no game this
    week), or out (their game is over without a stat, or it's a past week they weren't in).
    With "wk" all, it's every week at once instead, for the league's overview: [[player id, [points or null, for each week],
    a 1 or 0 for each week by whether they counted]]."""
    L = bb_league(c, q.get("code", ""))
    if L["st"] != "done" or L["kind"]:
        raise Bad(409, "Scores start after the draft.")
    S = bb_score(c, L)
    if not S["weeks"]:
        return {**S, "at": None, "teams": []}
    wk = whole(q.get("wk"))
    at = "all" if q.get("wk") == "all" else wk if wk in S["weeks"] else S["weeks"][-1]
    if q.get("key") == S["key"] and q.get("at") == str(at):
        return {"key": S["key"]}
    D, cfg, now_wk = bb_points(S["season"]), bb_cfg(L), at == S["weeks"][-1]
    rosters = [c.execute("SELECT pid, pos FROM bb_picks WHERE league_id=? AND team_id=? ORDER BY n", (L["id"], x["id"])).fetchall() for x in bb_teams(c, L["id"])]
    if at == "all":
        teams = []
        for r in rosters:
            worth = [bb_worth(r, D["p"].get(w, {}), cfg["pts"]) for w in S["weeks"]]
            used = [bb_lineup(r, x, cfg["slots"])[1] for x in worth]
            teams.append([[pid, [x.get(pid) for x in worth], "".join(str(int(pid in u)) for u in used)] for pid, _ in r])
        return {**S, "at": at, "teams": teams}
    pts, by = D["p"].get(at, {}), bb_pool()["by"] if now_wk else {}
    team = {t: g for g in D["games"].values() if g["wk"] == at for t in (g["a"], g["h"])}

    def state(pid):
        if pid in pts:
            return "live" if D["games"][pts[pid][2]]["st"] == "live" else "played"
        if not now_wk or pid not in by:
            return "out"
        g = team.get(by[pid][2])  # the team they're on now, which may not be the one that drafted them
        return "off" if not g else {"scheduled": "later", "live": "live"}.get(g["st"], "out")

    teams = []
    for r in rosters:
        worth = bb_worth(r, pts, cfg["pts"])
        used = bb_lineup(r, worth, cfg["slots"])[1]
        teams.append([[pid, used.get(pid), worth.get(pid, 0), pts[pid][1] if pid in pts else "", state(pid)] for pid, _ in r])
    return {**S, "at": at, "teams": teams}


# --- profiles ---
PROFILE_DEFAULT = {"public": False, "trivia": True, "pickem": True, "games": True, "trophies": True, "nfl": "", "cfb": 0, "sleeper": None, "bio": ""}


def profile_cfg(c, uid):
    row = c.execute("SELECT cfg FROM profiles WHERE user_id=?", (uid,)).fetchone()
    return {**PROFILE_DEFAULT, **(json.loads(row[0]) if row else {})}


def set_profile(h, c, q, b):
    u = h.need_named(c)
    nfl = str(b.get("nfl") or "")
    teams = {t["id"] for t in data("teams.json") or []}
    if nfl and nfl not in teams:
        raise Bad(400, "Unknown NFL team.")
    cfb = b.get("cfb") or 0
    if not isinstance(cfb, int) or not 0 <= cfb < 10 ** 7:
        raise Bad(400, "Unknown college team.")
    sl = b.get("sleeper")
    if sl is not None:
        if not isinstance(sl, dict) or not all(re.fullmatch(r"\d{1,25}", str(sl.get(k, ""))) for k in ("lid", "uid")):
            raise Bad(400, "Link your Sleeper league again, then try.")
        sl = {"lid": str(sl["lid"]), "uid": str(sl["uid"])}
    bio = tidy(b.get("bio") or "")
    if len(bio) > 160:
        raise Bad(400, "Keep the bio to 160 characters.")
    cfg = {"public": b.get("public") is True, "trivia": b.get("trivia") is not False, "pickem": b.get("pickem") is not False,
           "games": b.get("games") is not False, "trophies": b.get("trophies") is not False, "nfl": nfl, "cfb": cfb, "sleeper": sl, "bio": bio}
    c.execute("INSERT INTO profiles (user_id, cfg, updated) VALUES (?,?,?) ON CONFLICT(user_id) DO UPDATE SET cfg=excluded.cfg, updated=excluded.updated",
              (u["id"], json.dumps(cfg), now()))
    c.commit()
    return me_payload(c, u["id"])


def profile(h, c, q, b):
    """A public profile by display name. Only what its owner chose to show."""
    name = tidy(q.get("name", ""))
    row = c.execute("SELECT id, name, created FROM users WHERE name=?", (name,)).fetchone() if NAME.match(name) else None
    cfg = profile_cfg(c, row[0]) if row else None
    viewer = h.user(c)
    own = bool(viewer and row and viewer["id"] == row[0])
    if not row or not (cfg["public"] or own):
        raise Bad(404, "No public profile with that name.")
    out = {"name": row[1], "since": row[2], "bio": cfg["bio"], "nfl": cfg["nfl"], "cfb": cfg["cfb"], "sleeper": cfg["sleeper"],
           "public": cfg["public"], "own": own}
    if cfg["trivia"]:
        today = trivia_today()
        res = c.execute("SELECT n, guesses, won FROM trivia WHERE user_id=? ORDER BY n", (row[0],)).fetchall()
        cur, best = streaks([n for n, _, w in res if w], today)
        solved = [g for _, g, w in res if w]
        out["trivia"] = {"cur": cur, "best": best, "played": len(res), "wins": len(solved),
                         "avg": round(sum(solved) / len(solved), 1) if solved else None,
                         "recent": [{"n": n, "g": g, "won": bool(w)} for n, g, w in res if n > today - 7]}
    if cfg["pickem"]:
        recs = pickem_records(c, schedule(), 0, None, row[0])
        me = next((r for r in recs if r["uid"] == row[0]), None)
        out["pickem"] = {"w": me["w"], "l": me["l"], "t": me["t"], "rank": me["rank"], "players": len(recs)} if me else {"w": 0, "l": 0, "t": 0, "rank": None, "players": len(recs)}
    if cfg["games"]:  # each mini game they've played: streak, best streak, and place on this week's and the all-time board
        today, gl = trivia_today(), []
        played = {g: [(n, w) for n, w in c.execute("SELECT n, won FROM games WHERE user_id=? AND game=?", (row[0], g))] for g in MG_GAMES}
        top = dict(c.execute("SELECT game, MAX(score) FROM games WHERE user_id=? GROUP BY game", (row[0],)).fetchall())
        for g in MG_GAMES:
            if not played[g]:
                continue
            ns = [n for n, w in played[g] if w]  # same rule as the game boards: won counts (every finished day, for played-streak games)
            cur, best = streaks(ns, today)
            line = {"game": g, "cur": cur, "best": best, "days": len(played[g]), "top": top.get(g) or 0}
            for period in ("week", "all"):
                rk = mg_ranks(c, g, period)
                me = next((r for r in rk if r["uid"] == row[0]), None)
                line[period] = {"rank": me["rank"], "of": len(rk)} if me else None
            gl.append(line)
        out["games"] = gl
        # days with every game played, for the "Full slate" badge (badges themselves are worked out in the browser)
        days = {}
        for g, res in played.items():
            for n, _w in res:
                days.setdefault(n, set()).add(g)
        out["slate"] = sum(1 for n, gs in days.items() if all(g in gs or n < MG_FIRST.get(g, 1) for g in MG_GAMES))
    if cfg["trophies"]:
        out["trophies"] = trophy_case(c, row[0], cfg)
    return out


ROUTES = {
    ("POST", "me/profile"): set_profile, ("GET", "profile"): profile,
    ("POST", "auth/start"): auth_start, ("POST", "auth/verify"): auth_verify, ("POST", "auth/signout"): auth_signout,
    ("GET", "me"): me, ("POST", "me/name"): set_name, ("POST", "me/device"): link_device, ("POST", "me/delete"): delete_me,
    ("POST", "leagues/create"): league_create, ("POST", "leagues/join"): league_join,
    ("POST", "leagues/leave"): league_leave, ("POST", "leagues/code"): league_new_code,
    ("GET", "pickem/week"): pickem_week, ("POST", "pickem/pick"): pickem_pick, ("GET", "pickem/board"): pickem_board,
    ("GET", "survivor/week"): survivor_week, ("POST", "survivor/pick"): survivor_pick, ("GET", "survivor/board"): survivor_board,
    ("GET", "standings"): standings_get, ("POST", "standings/save"): standings_save, ("GET", "standings/board"): standings_board, ("GET", "standings/view"): standings_view,
    ("GET", "bracket"): bracket_get, ("POST", "bracket/save"): bracket_save, ("GET", "bracket/board"): bracket_board, ("GET", "bracket/view"): bracket_view,
    ("GET", "pofantasy"): pf_get, ("POST", "pofantasy/save"): pf_save, ("GET", "pofantasy/board"): pf_board, ("GET", "pofantasy/view"): pf_view,
    ("GET", "bingo/card"): bingo_card, ("POST", "bingo/deal"): bingo_deal, ("GET", "bingo/board"): bingo_board,
    ("GET", "squares"): squares_get, ("GET", "squares/mine"): squares_mine, ("POST", "squares/create"): squares_create, ("POST", "squares/pick"): squares_pick,
    ("POST", "squares/fill"): squares_fill, ("POST", "squares/draw"): squares_draw, ("POST", "squares/delete"): squares_delete,
    ("GET", "props"): props_get, ("POST", "props/save"): props_save, ("GET", "props/board"): props_board, ("GET", "props/view"): props_view,
    ("GET", "bestball/mine"): bestball_mine, ("GET", "bestball/draft"): bestball_draft, ("GET", "bestball/ranks"): bestball_ranks, ("GET", "bestball/scores"): bestball_scores, ("POST", "bestball/create"): bestball_create,
    ("POST", "bestball/join"): bestball_join, ("POST", "bestball/leave"): bestball_leave, ("POST", "bestball/team"): bestball_team,
    ("POST", "bestball/settings"): bestball_settings, ("POST", "bestball/order"): bestball_order, ("POST", "bestball/run"): bestball_run,
    ("POST", "bestball/transfer"): bestball_transfer, ("POST", "bestball/pick"): bestball_pick, ("POST", "bestball/queue"): bestball_queue, ("POST", "bestball/report"): bestball_report,
    ("POST", "trivia/result"): trivia_result, ("GET", "trivia/board"): trivia_board,
    ("POST", "games/start"): games_start, ("POST", "games/result"): games_result, ("GET", "games/board"): games_board, ("GET", "games/top"): games_top,
    ("GET", "health"): lambda h, c, q, b: {"ok": True, "mail": bool(os.environ.get("POSTMARK_TOKEN") or os.environ.get("SMTP_HOST")) or DEV},
}

full_leagues.use(sys.modules[__name__])
feedback.use(sys.modules[__name__])


def serve():
    c = db()
    cleanup(c)
    bb_wake(c)
    c.close()
    threading.Thread(target=bb_clock, daemon=True).start()
    threading.Thread(target=bb_watch, daemon=True).start()
    threading.Thread(target=full_leagues.clock, daemon=True).start()
    threading.Thread(target=full_leagues.league_alerts.watch, daemon=True).start()
    srv = ThreadingHTTPServer(("127.0.0.1", PORT), API)
    log(f"Fumbull accounts API on 127.0.0.1:{PORT} (db {DB}, data {DATA})")
    srv.serve_forever()


def main():
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "serve":
        return serve()
    if cmd == "test-mail" and len(sys.argv) == 3:
        ok = send_mail(sys.argv[2], "Fumbull test email", "Sign-in emails from Fumbull work.",
                       "<p>Sign-in emails from Fumbull work. 🐂</p>")
        print("Sent." if ok else "Failed: see the error above.")
        return 0 if ok else 1
    c = db()
    if cmd == "users":
        for r in c.execute("SELECT id, COALESCE(name, '(no name yet)'), datetime(created, 'unixepoch') FROM users ORDER BY id"):
            print(*r, sep="\t")
        return 0
    if cmd == "rename" and len(sys.argv) == 4:
        c.execute("UPDATE users SET name=? WHERE id=?", (sys.argv[3], int(sys.argv[2])))
        c.commit()
        print("Renamed.")
        return 0
    if cmd in ("tester", "untester") and len(sys.argv) == 3:
        u = c.execute("SELECT id, name FROM users WHERE name=?", (tidy(sys.argv[2]),)).fetchone()
        if u:
            c.execute("INSERT OR IGNORE INTO fl_testers (user_id) VALUES (?)" if cmd == "tester" else "DELETE FROM fl_testers WHERE user_id=?", (u[0],))
            c.commit()
        print(f"{u[1]} {'can' if cmd == 'tester' else 'can no longer'} start full leagues." if u else "No account has that display name.")
        return 0 if u else 1
    if cmd == "reports":
        for x in c.execute("""SELECT l.code, COALESCE(t.id, '-'), r.name, COALESCE(t.name, l.name), COUNT(*) FROM bb_reports r JOIN bb_leagues l ON l.id = r.league_id
                              LEFT JOIN bb_teams t ON t.id = r.team_id GROUP BY r.league_id, r.team_id ORDER BY COUNT(*) DESC"""):
            print("league " + x[0], f"team {x[1]}", f"reported as {x[2]!r}", f"now {x[3]!r}", f"{x[4]} reports", sep="\t")
        for i, name, body, n, up in full_leagues.league_chat.reported(c):
            print(f"message {i}", f"by {name}", f"{body!r}", "still up" if up else "already deleted", f"{n} reports", sep="\t")
        return 0
    if cmd in ("remove-message", "keep-message") and len(sys.argv) == 3 and whole(sys.argv[2]):
        ok = full_leagues.league_chat.settle(c, int(sys.argv[2]), cmd == "remove-message")
        print(("Removed." if cmd == "remove-message" else "Kept, and its reports are cleared.") if ok else "Not found.")
        return 0 if ok else 1
    if cmd == "feedback":
        for x in feedback.notes(c):
            print(feedback.words(x), "Sent: " + time.strftime("%Y-%m-%d %H:%M UTC", time.gmtime(x["at"])), "-" * 60, sep="\n")
        return 0
    if cmd == "feedback-done" and len(sys.argv) == 3 and sys.argv[2].isdigit():
        ok = feedback.finish(c, int(sys.argv[2]))
        print("Done." if ok else "Not found, or already done.")
        return 0 if ok else 1
    if cmd in ("rename-league", "rename-team") and len(sys.argv) == 4:
        with c:
            if cmd == "rename-league":
                row = c.execute("SELECT id, 0 FROM bb_leagues WHERE code=?", (sys.argv[2].upper(),)).fetchone()
            else:
                row = c.execute("SELECT league_id, id FROM bb_teams WHERE id=?", (whole(sys.argv[2]),)).fetchone()
            if row:
                c.execute(*(("UPDATE bb_teams SET name=? WHERE id=?", (sys.argv[3], row[1])) if row[1] else ("UPDATE bb_leagues SET name=? WHERE id=?", (sys.argv[3], row[0]))))
                c.execute("DELETE FROM bb_reports WHERE league_id=? AND team_id=?", row)
                bb_bump(c, row[0])
        print("Renamed." if row else "Not found.")
        return 0 if row else 1
    if cmd == "delete" and len(sys.argv) == 3:
        delete_user(c, int(sys.argv[2]))
        print("Deleted.")
        return 0
    print(__doc__)
    return 2


if __name__ == "__main__":
    sys.exit(main() or 0)
