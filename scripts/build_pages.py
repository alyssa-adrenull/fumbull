#!/usr/bin/env python3
"""Pre-render search-friendly pages for every player and team, plus the sitemap.

Reads web/data/*.json (built by build_data.py) and writes plain HTML that search
engines can read without running JavaScript:

  web/player/<slug>/index.html   one per player with a stat this season
  web/team/<abbr>/index.html     one per team: every season since 1999 (data/teamhist)
  web/team/<abbr>/season/        the same team's current season
  web/players/index.html         every player, by team
  web/teams/index.html           every team, by division
  web/sitemap.xml                all of the above plus the app home

Each page links into the full app (/#p-<id>, /#t-<abbr>) for splits,
projections, compare, and share cards. Run after build_data.py:

  python3 scripts/build_pages.py
"""
import html
import json
import re
import shutil
import sys
import unicodedata
from collections import defaultdict
from datetime import date, timedelta
from pathlib import Path

SITE = "https://fumbull.com"
REPO = "https://github.com/alyssa-adrenull/fumbull"
ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"
DATA = WEB / "data"

RELATED = "<!--related-->"  # marks where build_matchups.py adds a player's start/sit and comparison links

e = html.escape
try:
    import PIL  # noqa: F401  share cards (scripts/ogcard.py) need Pillow
    PIL_OK = True
except ImportError:
    PIL_OK = False


def number_link(n):
    return f' <a href="/#number-{e(str(n))}">#{e(str(n))}</a>' if n else ''


def load(name):
    return json.loads((DATA / name).read_text())



OLD_TEAMS = {"STL": "LA", "SD": "LAC", "OAK": "LV"}


def tmb(tid, alone=False):
    """A team's badge, the same as tmb() in web/app.js: our own mark, coloured by the .tmb-<team> rules in app.css.
    alone=True: it stands in for the team's name. Otherwise it sits before the name and is hidden from screen readers."""
    k = e(OLD_TEAMS.get(tid, tid))
    return f'<span class="tmb tmb-{k}">{e(tid)}</span>' if alone else f'<span class="tmb tmb-{k}" aria-hidden="true" data-t="{e(tid)}"></span>'


def slugify(s):
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode()
    s = s.lower().replace("'", "").replace("’", "")
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-") or "player"


# ---------- stat maths (mirrors agg/showStat in web/app.js) ----------
def lin(terms, v):
    return sum((v.get(k) or 0) * c for k, c in terms)


def agg(vs, s):
    if s.get("t"):
        return "; ".join(str(v[s["k"]]) for v in vs if v.get(s["k"])) or None
    if s.get("n"):
        n = sum(lin(s["n"], v) for v in vs)
        if not s.get("dn"):
            return n
        dn = sum(lin(s["dn"], v) for v in vs)
        return n / dn if dn else None
    have = [v[s["k"]] for v in vs if v.get(s["k"]) is not None]
    a = s.get("a")
    if a == "max":
        return max(have) if have else None
    if a == "avg":
        return sum(have) / len(have) if have else None
    if a == "w":
        w = sum(v.get(s["by"]) or 0 for v in vs)
        return sum((v.get(s["k"]) or 0) * (v.get(s["by"]) or 0) for v in vs) / w if w else None
    return sum(v.get(s["k"]) or 0 for v in vs)


def show(s, x):
    if x is None or x == "":
        return "–"
    if s.get("t"):
        return str(x)
    if s.get("pct"):
        return f"{x * 100:.{s.get('d', 1)}f}%"
    if s.get("d") is not None:
        return f"{x:.{s['d']}f}"
    x = round(x * 100) / 100
    if float(x).is_integer():
        return f"{int(x):,}"
    return f"{x:,.2f}".rstrip("0").rstrip(".")


def nonzero(x):
    return x is not None and x != 0 and x != ""


# Headline numbers per position group, for the page's top tiles and description.
HEAD = {
    "QB": ["passing_yards", "passing_tds", "passing_interceptions", "rushing_yards"],
    "RB": ["rushing_yards", "rushing_tds", "receptions", "receiving_yards"],
    "WR": ["receptions", "receiving_yards", "receiving_tds", "targets"],
    "TE": ["receptions", "receiving_yards", "receiving_tds", "targets"],
    "DL": ["tackles", "def_sacks", "def_tackles_for_loss", "def_qb_hits"],
    "LB": ["tackles", "def_sacks", "def_tackles_for_loss", "def_interceptions"],
    "DB": ["tackles", "def_interceptions", "def_pass_defended", "def_fumbles_forced"],
    "K": ["fg_made", "fg_att", "fg_pct", "fg_long"],
    "P": ["pt_att", "pt_avg", "pt_net", "pt_inside_20"],
}
PREF = {"QB": "passing", "RB": "rushing", "WR": "receiving", "TE": "receiving", "DL": "defense",
        "LB": "defense", "DB": "defense", "K": "kicking", "P": "punting"}
POS_WORD = {"QB": "quarterback", "RB": "running back", "WR": "wide receiver", "TE": "tight end",
            "OL": "offensive lineman", "DL": "defensive lineman", "LB": "linebacker", "DB": "defensive back",
            "K": "kicker", "P": "punter", "LS": "long snapper"}


NAV = [("/#home", "Home", ""), ("/#games", "Games", ""), ("/players/", "Players", "players"), ("/teams/", "Teams", "teams"),
       ("/#stats", "Stats", ""), ("/#compare", "Compare", ""), ("/#fantasy", "Fantasy", ""), ("/#picks", "Picks", ""), ("/#history", "History", ""), ("/#minigames", "Play", "")]



def header_html(section=""):
    """The site header, the same on every pre-rendered page (the hand-written privacy and terms pages
    carry a copy: keep them in step). Search sends the query to the app (/?q=...), which opens its search box."""
    nav = "".join(f'<a href="{h}"{' class="on" aria-current="page"' if section and k == section else ''}>{t}</a>' for h, t, k in NAV)
    return f"""<header class="top">
  <div class="wrap bar">
    <a class="mark" href="/"><img class="logo" src="/logo.webp" width="38" height="38" alt=""><span class="wm"><span class="name">fumbu<span>ll</span></span> <span class="slogan">Never fumble the stats</span><span class="vh"> (home)</span></span></a>
    <nav class="nav" aria-label="Main">
      {nav}
    </nav>
    <div class="tools" data-nosnippet>
      <button class="sbtn" id="sbtn" type="button" aria-label="Search players, teams, stats, and pages" aria-expanded="false" aria-controls="search"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M16.5 16.5L21 21" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg></button>
      <form class="search" action="/" method="get" role="search"><input id="search" name="q" type="search" placeholder="Search players, teams, stats" aria-label="Search players, teams, stats, and pages" autocomplete="off"></form>
      <a class="login-btn" id="loginbtn" href="/#account"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="12" cy="8" r="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg><span class="lbl">Log in</span></a>
      <a class="support-badge" href="https://ko-fi.com/fumbull" target="_blank" rel="noopener" aria-label="Support Fumbull"><span aria-hidden="true">♥</span><span class="lbl">Support</span></a>
      <button class="theme" id="theme" type="button" aria-label="Colour theme: match system"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/></svg></button>
    </div>
  </div>
</header>"""


# The site footer: the same on every page, the app (web/index.html) included. Change it here, then run
# scripts/sync_footer.py to copy it into the app and the pages that are not rebuilt daily.
FOOTER = """<footer class="foot">
  <div class="wrap">
    <div class="foot-top">
      <div class="foot-brand">
      <a class="mark" href="/#home"><img class="logo" src="/logo.webp" width="34" height="34" alt=""><span class="wm"><span class="name">fumbu<span>ll</span></span><span class="slogan">Never fumble the stats</span></span></a>
      <p>Free NFL stats, analytics, and fantasy tools. <span id="built"></span></p>
      </div>
      <nav class="foot-nav" aria-label="Footer"><details open><summary class="foot-h">Stats and scores</summary><ul><li><a href="/players/">All players</a></li><li><a href="/teams/">All teams</a></li><li><a href="/stats/">Stat leaders</a></li><li><a href="/standings/">Standings</a></li><li><a href="/#oddstracker">Playoff odds tracker</a></li><li><a href="/#analytics">Advanced analytics</a></li><li><a href="/#passing">Passing by distance</a></li><li><a href="/#runlanes">Run lanes</a></li><li><a href="/#targetmap">Receiver target map</a></li><li><a href="/#kick">Kick from anywhere</a></li><li><a href="/#matchup">QB vs. defense matchups</a></li><li><a href="/#special">Special teams</a></li><li><a href="/#twins">Season twins</a></li><li><a href="/#stadiums">Stadium guide</a></li><li><a href="/#numbers">Jersey numbers</a></li><li><a href="/#clutch">Clutch ratings</a></li><li><a href="/#winsbyday">Wins by day of the week</a></li><li><a href="/scores/">Scores</a></li><li><a href="/#redzone">Red Zone (live)</a></li><li><a href="/#college-redzone">College Red Zone (live)</a></li><li><a href="/schedule/">NFL schedule</a></li><li><a href="/#college">College football</a></li><li><a href="/#college-recruiting">College recruiting</a></li><li><a href="/#college-awards">College awards</a></li><li><a href="/#college-numbers">College jersey numbers</a></li><li><a href="/recap/">Weekly recaps</a></li></ul></details><details open><summary class="foot-h">Fantasy and picks</summary><ul><li><a href="/fantasy/rankings/">Fantasy rankings</a></li><li><a href="/start-sit/">Start or sit</a></li><li><a href="/#mockdraft">Mock draft</a></li><li><a href="/#bestball">Leagues</a></li><li><a href="/#snaps">Snap count trends</a></li><li><a href="/#contracts">Contract value</a></li><li><a href="/#leaguehistory">Sleeper league history</a></li><li><a href="/compare/">Player comparisons</a></li><li><a href="/#careers">Compare careers</a></li><li><a href="/#vs">Player vs. defense history</a></li><li><a href="/picks/">Game picks</a></li><li><a href="/#pickem">Pick'em contest</a></li><li><a href="/#survivor">Survivor pool</a></li><li><a href="/#predict-standings">Predict the standings</a></li><li><a href="/#bracket">Playoff bracket challenge</a></li><li><a href="/#playoff-fantasy">Playoff fantasy</a></li><li><a href="/#trivia">Daily trivia</a></li><li><a href="/#minigames">Mini games</a></li><li><a href="/#bingo">Football bingo</a></li><li><a href="/#squares">Super Bowl squares</a></li><li><a href="/#props">Super Bowl prop sheet</a></li></ul></details><details open><summary class="foot-h">History</summary><ul><li><a href="/history/">Past seasons</a></li><li><a href="/#playoffs-2025">Past playoff brackets</a></li><li><a href="/#greatest">Greatest games ever</a></li><li><a href="/#hof">Hall of Fame</a></li><li><a href="/#halltracker">Hall of Fame tracker</a></li><li><a href="/#era">Era adjuster</a></li><li><a href="/#scorigami">Scorigami</a></li><li><a href="/#superbowls">Super Bowl history</a></li><li><a href="/#franchises">Franchise timelines</a></li><li><a href="/#alltime">All-time team builder</a></li><li><a href="/#rivalries">Rivalries</a></li><li><a href="/#coaches">Head coaches</a></li><li><a href="/#draftgrades">Draft report cards</a></li></ul></details><details open><summary class="foot-h">Guides</summary><ul><li><a href="/#ask">Ask Fumbull</a></li><li><a href="/features/">All features</a></li><li><a href="/how-it-works/">How the charts work</a></li><li><a href="/glossary/">Stat glossary</a></li><li><a href="/#install">Install the app</a></li><li><a href="/#embed">Embed a card</a></li><li><button class="link" type="button" data-kbhelp>Keyboard shortcuts</button></li></ul></details><details open><summary class="foot-h">About</summary><ul><li><a href="/#account">Your account</a></li><li><a href="/#notifications">Notifications</a></li><li><a href="/credits/">Credits</a></li><li><a href="/privacy/">Privacy</a></li><li><a href="/privacy/#cookies">Cookies and GDPR</a></li><li><a href="/terms/">Terms</a></li><li><a href="https://github.com/alyssa-adrenull/fumbull/issues">Report a problem</a></li></ul></details></nav>
    </div>
    <div class="foot-base">
      <div>
      <p>Data: <a href="https://github.com/nflverse/nflverse-data">nflverse</a> open NFL data (player and team stats, snap counts, injury reports, schedule, and lines). Projections, waiver picks, and game picks come from simple in-house formulas, not a betting or ranking service. Not affiliated with the NFL or any team.</p>
      <p>Picks and projections are for fun, not betting advice. Bet only if you are of legal age. Gambling problem? Call <a href="tel:18006973738">1-800-MY-RESET</a>.</p>
      </div>
      <div class="foot-support" data-nosnippet>
        <a class="support-badge" href="https://ko-fi.com/fumbull" target="_blank" rel="noopener" data-support><span aria-hidden="true">♥</span> Support Fumbull</a>
        <p>Fumbull is free. If it helps you, you can chip in to keep it that way.</p>
      </div>
    </div>
  </div>
</footer>"""


def page(title, desc, path, body, jsonld=None, og_type="website", section="", image=None):
    """image: site path of this page's 1200x630 share card (scripts/ogcard.py); default /og.png."""
    url = SITE + path
    img = SITE + (image or "/og.png")
    ld = "".join('<script type="application/ld+json">' + json.dumps(x, ensure_ascii=False).replace("</", "<\\/") + "</script>\n" for x in (jsonld or []))
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{e(title)}</title>
<meta name="description" content="{e(desc)}">
<link rel="canonical" href="{url}">
<meta name="theme-color" content="#0E2F36">
<script>try{{var t=JSON.parse(localStorage.getItem('fumbull.theme'));if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}}catch(e){{}}</script>
<script src="/prefs.js"></script>
<link rel="icon" href="/favicon.ico" sizes="16x16 32x32 48x48">
<link rel="icon" type="image/png" sizes="192x192" href="/icon-192.png">
<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<meta property="og:type" content="{og_type}">
<meta property="og:site_name" content="Fumbull">
<meta property="og:title" content="{e(title)}">
<meta property="og:description" content="{e(desc)}">
<meta property="og:url" content="{url}">
<meta property="og:image" content="{img}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="{e(title)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="{img}">
<link rel="preload" href="/fonts/inter-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/fonts/rubik-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/app.css">
<link rel="stylesheet" href="/more.css">
{ld}</head>
<body class="static">
<a class="skip" href="#view">Skip to content</a>
{header_html(section)}
<main id="view" class="view">
{body}
</main>
{FOOTER}
<script src="/static.js"></script>
<script src="/gq.js" defer></script>
</body>
</html>
"""


COL_CAT = {"passing": "Passing", "rushing": "Rushing", "receiving": "Receiving", "defensive": "Defense",
           "interceptions": "Interceptions", "kicking": "Kicking", "punting": "Punting"}
COL_ST = {"COMPLETIONS": "Cmp", "ATT": "Att", "YDS": "Yds", "TD": "TD", "INT": "INT", "CAR": "Car", "REC": "Rec",
          "TOT": "Tackles", "SOLO": "Solo", "TFL": "TFL", "SACKS": "Sacks", "PD": "PD", "FGM": "FGM", "FGA": "FGA",
          "XPM": "XPM", "XPA": "XPA", "LONG": "Long", "NO": "Punts"}


def college_card(col, pid):
    """College stat lines (from data/college.json, scripts/build_college.py), same layout as the app's card."""
    rows = col["players"].get(pid)
    if not rows:
        return ""
    out = []
    for c, keys in col["cats"].items():
        rs = [r for r in rows if r[2].get(c)]
        if not rs:
            continue
        ks = [k for k in keys if any(r[2][c].get(k) is not None for r in rs)]
        head = "".join(f"<th>{e(COL_ST.get(k, k))}</th>" for k in ks)
        body = "".join(f'<tr><td class="l">{r[0]}</td><td class="l">{e(r[1])}</td>'
                       + "".join(f"<td>{e(str(r[2][c].get(k, '–')))}</td>" for k in ks) + "</tr>" for r in rs)
        out.append(f'<h3 class="mt">{e(COL_CAT.get(c, c))}</h3><div class="scroll"><table><thead><tr><th class="l">Season</th>'
                   f'<th class="l">School</th>{head}</tr></thead><tbody>{body}</tbody></table></div>')
    if not out:
        return ""
    return (f'<div class="card" id="college"><h2>College stats</h2>{"".join(out)}<p class="note">College stats: data provided by '
            f'<a href="https://collegefootballdata.com" rel="noopener">CollegeFootballData.com</a>. Not official NCAA data. '
            f'Regular season and bowl games, from {e(str(col.get("first", "")))} on.</p></div>')


def assign_slugs(players):
    """Stable, unique slugs: the plain name, then name-position, then name-position-id digits.
    Shared with build_recaps.py so recap pages link to the same /player/<slug>/ pages."""
    by_name = defaultdict(list)
    for p in players:
        by_name[slugify(p["name"])].append(p)
    for base, ps in by_name.items():
        ps.sort(key=lambda x: x["id"])
        for i, p in enumerate(ps):
            if i == 0:
                p["slug"] = base
            else:
                alt = f"{base}-{p['pos'].lower() or 'x'}"
                p["slug"] = alt if all(q.get("slug") != alt for q in ps) else f"{alt}-{re.sub(r'[^0-9]', '', p['id'])[-4:]}"
    return {p["id"]: p["slug"] for p in players}


def player_slugs():
    """id -> slug for every player that gets a page (same filter as main())."""
    return assign_slugs([{"id": p["id"], "name": p["name"], "pos": p.get("pos") or ""} for p in load("stats.json")
                         if p.get("id") and p.get("name") and p.get("wk")])


ROUND = {"SB": "Won the Super Bowl", "SBL": "Lost the Super Bowl", "CON": "Lost the conference title game", "DIV": "Lost in the divisional round",
         "WC": "Lost in the wild card round", "IN": "In the playoffs"}
LEAD = [("passing_yards", "Passing yards"), ("rushing_yards", "Rushing yards"), ("receiving_yards", "Receiving yards"), ("td", "Rushing and receiving TDs"),
        ("tackles", "Tackles"), ("def_sacks", "Sacks"), ("def_interceptions", "Interceptions"), ("fg_made", "Field goals made")]


def team_page(t, d, ld, season, slugs):
    """/team/<abbr>/: every season since 1999, from web/data/teamhist (build_teamhist.py). d is the page's folder."""
    from ogcard import card
    h = json.loads((WEB / "data" / "teamhist" / f"{t['id']}.json").read_text())
    tid, name, s = t["id"].lower(), t["name"], h["s"]
    wlt = lambda w, l, ti: f"{w}-{l}{f'-{ti}' if ti else ''}"
    pct = lambda w, l, ti: f"{(w + ti / 2) / max(1, w + l + ti):.0%}"
    span = lambda a, b: str(a) if a == b else f"{a}–{b}"
    who = lambda pid, n: f'<a href="/player/{slugs[pid]}/">{e(n)}</a>' if pid in slugs else e(n)
    w, l, ti, pw, pl = (sum(r[k] for r in s) for k in ("w", "l", "t", "pw", "pl"))
    trips, titles = sum(1 for r in s if r["pw"] + r["pl"]), [r["y"] for r in s if r["po"] == "SB"]
    now = next((r for r in s if r["y"] == season), None)
    ended = lambda r: ROUND.get(r["po"]) or ("In progress" if r["y"] == season and not h["done"] else "Missed")
    epa = lambda r, k, rk: f"{r[k]:+.2f}" + f' <span class="mute small">#{r[rk]}</span>' if k in r else "–"
    seasons = "".join(f'<tr><td class="l">{r["y"]}</td><td><b>{wlt(r["w"], r["l"], r["t"])}</b></td><td>{r["pf"]}</td><td>{r["pa"]}</td><td>{epa(r, "oe", "or")}</td><td>{epa(r, "de", "dr")}</td>'
                      f'<td class="l">{e(", ".join(r["hc"]))}</td><td class="l">{who(*r["qb"]) if r["qb"] else "–"}</td><td class="l">{ended(r)}</td></tr>' for r in reversed(s))
    lead = "".join(f'<div><h3>{e(label)}</h3><ol class="plist">' + "".join(f'<li>{who(r[0], r[1])} <span class="mute">{r[3]:,} · {span(r[5], r[6])}</span></li>' for r in h["lead"][k]) + "</ol></div>" for k, label in LEAD if h["lead"][k])
    qbs = "".join(f'<tr><td class="l">{who(q[0], q[1])}</td><td class="l">{span(q[5], q[6])}</td><td>{sum(q[2:5])}</td><td>{wlt(*q[2:5])}</td><td>{pct(*q[2:5])}</td></tr>' for q in h["qb"][:10])
    hcs = "".join(f'<tr><td class="l">{e(c[0])}</td><td class="l">{span(c[6], c[7])}</td><td>{wlt(*c[1:4])}</td><td>{f"{c[4]}-{c[5]}" if c[4] + c[5] else "–"}</td></tr>' for c in h["hc"])
    body = f"""<section class="hero ink"><div class="wrap">
  <a class="crumb" href="/teams/">← All teams</a>
  <div class="ph"><div class="tmb-big">{tmb(t['id'])}</div>
    <div class="who-t"><h1>{e(name)}</h1><div class="facts"><span>{e(t['conf'])} {e(t['div'])}</span><span>Every season, {s[0]['y']} to {s[-1]['y']}</span></div></div>
    <div class="acts"><a class="btn" href="/team/{tid}/season/">{season} season</a><a class="btn" href="/#t-{e(t['id'])}">Open in Fumbull</a></div></div>
  {figs([(f"Record since {s[0]['y']}", wlt(w, l, ti), f"{pct(w, l, ti)} of games won"), ("Playoff trips", str(trips), f"{pw}-{pl} in playoff games" if trips else ""), ("Super Bowl wins", str(len(titles)), ", ".join(map(str, titles))), (f"{season} record", wlt(now["w"], now["l"], now["t"]) if now else "–", "")])}
</div></section>
<section class="sec"><div class="wrap stack">
  <p class="lead">The {e(name)} are {wlt(w, l, ti)} since {s[0]['y']}, with {trips} playoff trip{'' if trips == 1 else 's'} and {len(titles)} Super Bowl win{'' if len(titles) == 1 else 's'}. This year's schedule, roster, and stats are on the <a href="/team/{tid}/season/">{season} season page</a>. For charts of every season, <a href="/#t-{e(t['id'])}">open the {e(name)} in the Fumbull app</a>.</p>
  <div class="card"><h2>Every season</h2><div class="scroll"><table><thead><tr><th class="l">Season</th><th>W-L</th><th>Points for</th><th>Points against</th><th>Off EPA</th><th>Def EPA</th><th class="l">Head coach</th><th class="l">Main QB</th><th class="l">Playoffs</th></tr></thead><tbody>{seasons}</tbody></table></div><p class="note">Regular season. EPA is expected points added per play, with the rank that season.</p></div>
  <div class="card"><h2>Team leaders since {h['first']}</h2><div class="roster">{lead}</div></div>
  <div class="card"><h2>Starting quarterbacks</h2><div class="scroll"><table><thead><tr><th class="l">Quarterback</th><th class="l">Seasons</th><th>Starts</th><th>W-L</th><th>Win %</th></tr></thead><tbody>{qbs}</tbody></table></div></div>
  <div class="card"><h2>Head coaches</h2><div class="scroll"><table><thead><tr><th class="l">Coach</th><th class="l">Seasons</th><th>W-L</th><th>Playoffs</th></tr></thead><tbody>{hcs}</tbody></table></div></div>
</div></section>"""
    has = card(d / "card.png", f"Every season, {s[0]['y']} to {s[-1]['y']}", name, f"{t['conf']} {t['div']}", [(wlt(w, l, ti), "Record"), (str(trips), "Playoff trips"), (str(len(titles)), "Super Bowl wins")], teams=(t["id"],))
    desc = (f"{name} stats for every season since {s[0]['y']}: {wlt(w, l, ti)} record, {trips} playoff trip{'' if trips == 1 else 's'}, efficiency by year, team leaders, "
            "starting quarterbacks, and head coaches, free on Fumbull.")
    (d / "index.html").write_text(page(f"{name} Stats by Season, {s[0]['y']} to {s[-1]['y']} | Fumbull", desc, f"/team/{tid}/", body, ld, section="teams", image=f"/team/{tid}/card.png" if has else None))


def figs(items):
    return '<div class="figs">' + "".join(
        f'<div class="fig"><b>{e(v)}</b><span>{e(l)}</span>{f"<small>{e(sm)}</small>" if sm else ""}</div>' for l, v, sm in items) + "</div>"



CREDITS = [
    ("nflverse", "https://github.com/nflverse", "The backbone of Fumbull. Every NFL stat, play-by-play row, roster, injury report, schedule, draft pick, combine result, and birth date on the site comes from the nflverse project and its open data releases.",
     ["<a href=\"https://github.com/nflverse/nflverse-data\">nflverse-data</a>: play-by-play, weekly player and team stats, snap counts, rosters, injury reports, draft picks, and combine results, shared under <a href=\"https://creativecommons.org/licenses/by/4.0/\">CC-BY 4.0</a>.",
      "<a href=\"https://github.com/nflverse/nflfastR\">nflfastR</a>: the models behind EPA, win probability, CPOE, and the other play-level numbers.",
      "<a href=\"https://github.com/nflverse/nfldata\">nfldata</a> by Lee Sharpe: schedules and results (also for pick'em, the survivor pool, and predict the standings), betting lines, and each team's head coach and starting quarterback, for the coach and team pages and their records against the spread, and stadiums, roofs, surfaces, and game-day temperature and wind since 1999 for the stadium guide, and game days neutral sites for wins by day of the week, and head coaches for player vs. defense history.",
      "Officials for every game since 2015, for referee crew stats, and play-by-play expected points since 1999 for the fourth down decision grades, and play-by-play win probability since 1999 for the greatest games list and clutch ratings. Every kick, punt, and return since 1999, for the special teams pages, and every run and pass since 1999, for advanced analytics and the Bull rating, every pass since 2006, for passing by distance and the matchup field, every run since 1999, for run lanes, every target since 2009, for the receiver target map, and every field goal since 1999, with the wind and temperature, for kick from anywhere.",
      "<a href=\"https://ftnfantasy.com\">FTN Data</a> via nflverse: hand charting of every pass since 2022 (catchable, dropped, or thrown away, and the hash mark), for on target rates and the field on the passing page, and drops and on target passes on the receiver target map, shared under <a href=\"https://creativecommons.org/licenses/by-sa/4.0/\">CC BY-SA 4.0</a>. Fumbull adds it up by quarterback, receiver, and distance, and the files made from it (data/passing and data/targetmap) are shared under the same license.",
      "Depth charts, injury reports, and weekly rosters for the player news feed, weekly snap counts for snap count trends, and draft picks with Approximate Value for the draft pick trade value chart and the draft class report cards.",
      "Weekly rosters since 2002, and season rosters from 1999 to 2001, for the roster on every team season page, the jersey number pages, the numbers on player pages, and the Nameplate game.",
      "Player birth dates from nflverse's player list, for birthdays, ages, and zodiac signs.",
      "Bios for about 10,000 players whose careers began before 1999 (position, years, college, height, weight, and draft spot) from nflverse's player list, and career totals, Pro Bowls, All-Pro teams, and Hall of Fame status for players drafted 1980 to 1998 from nflverse's draft picks.",
      "History back to 1999, career pages, career comparisons, wins by day of the week, player vs. defense history, the era adjuster, the Hall of Fame tracker, scorigami since 1999, advanced analytics, special teams, season twins, the playoff odds tracker, trends, records, rookies, rookie classes, age curves, draft pick hit rates, head-to-head, weather splits, defense, team needs, the clinch tracker, year in review, the weekly digest, matchup, start or sit, and player comparison pages, and the game centre are all built from it."]),
    ("BALLDONTLIE", "https://www.balldontlie.io", "Live NFL scores, box scores, and team stats while games are on, so the game centre, live win probability, the home page ticker, the Red Zone page, embedded score cards, best ball and fantasy league scores, and alerts update during the game instead of the next morning.",
     ["Fetched on Fumbull's server every few seconds on game days; the API key never reaches your browser.",
      "Live numbers are unofficial and get replaced by nflverse's final data after each game."]),
    ("ESPN", "https://www.espn.com/nfl/scoreboard", "Game-day details BALLDONTLIE's plan doesn't include: who has the ball, the down and distance, the red zone (the red border on game cards), timeouts, and the latest play in the home page ticker, the Red Zone page, and the live field on game pages, plus each game's TV channel, live and on the schedule and game pages, the officiating crew and live drive chart on NFL game pages, and game-time weather for outdoor games (AccuWeather, as listed by ESPN). For college games, also the live score, clock, ball, down and distance, red zone, timeouts, latest play, game leaders, and TV channel, plus each college game's box score, drives, play by play, and win probability.",
     ["Read from ESPN's public scoreboard by Fumbull's server and the daily data build only; your browser never contacts ESPN.",
      "Year-by-year regular season and playoff stats for players whose careers began before 1999 (mostly the 1980s and 1990s) come from ESPN's public player stats, read once by Fumbull's data build. These are unofficial.",
      "Playoff seeds, matchups, kickoff times, and results for the playoff bracket challenge and the bracket on the Playoff picture page come from ESPN's public standings and scoreboard.",
      "Playoff fantasy points during games are worked out by Fumbull from ESPN's public box scores, and replaced by nflverse's official stats the next morning.",
      "The Super Bowl prop sheet and squares are scored by Fumbull from ESPN's public game summary: the score by quarter, scoring plays, and box score.",
      "Football bingo's squares are marked by Fumbull from ESPN's public play by play.",
      "During the playoffs, ESPN's scoreboard also fills in the live score of any game BALLDONTLIE doesn't list.",
      "Apart from the playoffs, live NFL scores never come from ESPN, and neither does any stat from 1999 on, apart from marking bingo squares and scoring playoff fantasy, the Super Bowl prop sheet, and squares grids during games: those are BALLDONTLIE and nflverse."]),
    ("OverTheCap.com", "https://overthecap.com", "Contracts, cap numbers, and free agents in the offseason hub, the offseason card on team season pages, and contract value (who outplays or underplays their salary), through nflverse's copy of OverTheCap's contract data.",
     ["Fetched once a day by Fumbull's data build. Cap room is Fumbull's own rough estimate, not OverTheCap's figure."]),
    ("CollegeFootballData.com", "https://collegefootballdata.com", "Everything in Fumbull College (scores, live games, teams, standings, rankings, team and player pages, jersey numbers, and recruiting classes with 247Sports Composite rankings), the college stat lines on NFL player pages, and the incoming rookies big board and prospect pages.",
     ["Data provided by CollegeFootballData.com. It is not official NCAA data.",
      "Recruiting stars, ratings, and rankings are the 247Sports Composite, as provided by CollegeFootballData.com. Fumbull isn't affiliated with 247Sports.",
      "During games, live college scores come from ESPN's public scoreboard every 15 seconds, with CollegeFootballData checked every two minutes as the backup and for the live win chance."]),
    ("Sleeper", "https://docs.sleeper.com/", "League sync, the live league scoreboard, the fantasy playoff helper, the waiver wire assistant, league power rankings, the Season Playbook, and custom scoring copy in the fantasy hub use Sleeper's free public API.",
     ["Your browser talks to Sleeper directly; Fumbull doesn't store your league on a server."]),
    ("Dynasty Dealer", "https://www.dynastydealer.com", "Market values in the dynasty trade value chart, young players risers and fallers, both trade calculators, dynasty leagues, the waiver value tracker, value vs production, value history charts, and team value over time.",
     ["Values by Dynasty Dealer, built from real fantasy trades. Fetched once a day by Fumbull's data build."]),
    ("Wikipedia", "https://en.wikipedia.org/", "Jersey numbers of legends from before 1999 and numbers teams have retired, on the jersey number pages, numbers colleges have retired, on the college ones, and year-by-year stats for 37 legends from before the 1980s, like Jim Brown, Johnny Unitas, and Walter Payton, on their career pages. Also the All-Pro, Pro Bowl, and team years behind the ratings in the all-time team builder and the Hall of Fame tracker.",
     ["Retired numbers come from <a href=\"https://en.wikipedia.org/wiki/List_of_NFL_retired_numbers\">List of NFL retired numbers</a>, and Hall of Famers' numbers from each player's article, under CC BY-SA 4.0.",
      "Retired college numbers come from <a href=\"https://en.wikipedia.org/wiki/List_of_NCAA_football_retired_numbers\">List of NCAA football retired numbers</a>, under CC BY-SA 4.0.",
      "All-Pro, Pro Bowl, and team years come from the <a href=\"https://en.wikipedia.org/wiki/Lists_of_Pro_Bowl_players\">lists of Pro Bowl players</a>, the All-Pro team articles, and the infobox on each player's article, under CC BY-SA 4.0. Fumbull's copy is <a href=\"https://github.com/alyssa-adrenull/fumbull/blob/main/scripts/facts/honors.txt\">honors.txt</a>, under the same license.",
      "Stats entered by hand from each player's Wikipedia article, under <a href=\"https://creativecommons.org/licenses/by-sa/4.0/\">CC BY-SA 4.0</a>, and checked against the career totals on the same page. The list of source articles is in the repository's data/legends.csv history and pull request 224."]),
    ("FiveThirtyEight", "https://github.com/fivethirtyeight/nfl-elo-game", "Historical NFL scores from 1920 to 1998, with pregame Elo win chances, for the all-time series on the rivalry pages, every season on the franchise timelines, every final score on the scorigami page, and the scores of Super Bowls I to XXXIII.",
     ["From FiveThirtyEight's open nfl-elo-game data. Downloaded once by Fumbull's data build; 1999 on comes from nfldata."]),
    ("Public records, compiled by Fumbull", "https://github.com/alyssa-adrenull/fumbull/tree/main/scripts/facts", "Facts typed in by hand from public records: Pro Football Hall of Fame classes, Super Bowl MVPs, stadiums, and cities, NFL, AFL, and AAFC champions before the Super Bowl, franchise names over the years, and the winners of 15 college awards (the Heisman Trophy, Maxwell, Walter Camp, Davey O'Brien, Doak Walker, Biletnikoff, Mackey, Outland, Rimington, Bednarik, Nagurski, Butkus, Thorpe, Groza, and Ray Guy awards).",
     ["Checked against the Hall of Fame's and each award's published lists. Kept as plain text files in the code, so anyone can spot and fix a mistake."]),
    ("DynastyProcess", "https://github.com/dynastyprocess/data", "Weekly dynasty values back to 2019, converted to Dynasty Dealer's scale, for the estimated part of the value history charts (player pages, compare value history, and team value over time).",
     ["Open data from DynastyProcess.com under the GPL-3.0 license, based on FantasyPros expert rankings.", "Used only for history before Fumbull started saving Dynasty Dealer values in December 2026."]),
]
BUILT_WITH = [
    ("Team badges and jerseys", "Drawn by Fumbull in its own style. NFL team colors from nflverse, college team colors from CollegeFootballData.com and ESPN's public team list. No team or league logos are used."),
    ("Bull logo", "<a href=\"https://openclipart.org/\">Openclipart</a> art (public domain, CC0), reworked for Fumbull."),
    ("Fonts", "<a href=\"https://fonts.google.com/specimen/Rubik\">Rubik</a> and <a href=\"https://fonts.google.com/specimen/Inter\">Inter</a>, both under the SIL Open Font License and served from Fumbull's own server."),
    ("Share images", "Drawn with <a href=\"https://python-pillow.org/\">Pillow</a>."),
    ("Phone alerts", "Sent with <a href=\"https://github.com/web-push-libs/pywebpush\">pywebpush</a>."),
    ("Hosting", "Runs on a <a href=\"https://www.digitalocean.com/\">DigitalOcean</a> droplet."),
    ("Web server", "<a href=\"https://caddyserver.com/\">Caddy</a>, which also handles HTTPS."),
    ("Sign-in emails", "<a href=\"https://postmarkapp.com/\">Postmark</a> delivers the one-time sign-in links for optional accounts."),
    ("Backups", "Encrypted copies of the site's databases are kept at <a href=\"https://www.backblaze.com/cloud-storage\">Backblaze</a>, made with <a href=\"https://restic.net/\">restic</a>."),
    ("Code", "On <a href=\"https://github.com/alyssa-adrenull/fumbull\">GitHub</a> under the MIT license (the Fumbull name and logo are reserved)."),
]


def guide_pages():
    """/features/ and /how-it-works/ (content in scripts/guides.py)."""
    import guides
    for slug_, title, desc, body in [("features", "Everything on Fumbull", "Every feature on Fumbull in one place: scores, player and team pages, stats, history, fantasy, dynasty, draft, and college tools.", guides.features_body()),
                                     ("how-it-works", "How the charts work", "Where every Fumbull chart and number comes from, and the formulas behind them.", guides.methods_body())]:
        d = WEB / slug_
        d.mkdir(exist_ok=True)
        # entry names can carry {season} (the Season Playbook), filled from the data so it rolls over each year
        season = json.loads((WEB / "data" / "meta.json").read_text())["season"]
        (d / "index.html").write_text(page(f"{title} - Fumbull", desc, f"/{slug_}/", body.replace("{season}", str(season))))


def credits_page():
    """/credits/: thanks to the data sources and tools Fumbull is built on."""
    sid = lambda n: "".join(c if c.isalnum() else "-" for c in n.lower()).strip("-")
    cards = "".join(
        f'<div class="card cr-card toc-sec" id="{sid(n)}"><div class="head"><h2><a href="{u}">{e(n)}</a></h2></div><p>{e(d)}</p>'
        f'<ul>{"".join(f"<li>{x}</li>" for x in xs)}</ul></div>' for n, u, d, xs in CREDITS)
    toc = "".join(f'<a href="#{sid(n)}">{e(n)}</a>' for n, *_ in CREDITS) + '<a href="#built-with">Built with</a>'
    built = "".join(f"<div><span>{e(k)}</span><p>{v}</p></div>" for k, v in BUILT_WITH)
    body = f"""<section class="hero ink"><div class="wrap"><h1>Acknowledgements</h1><p>Fumbull is free because of people who share their work openly. Thank you to everyone behind these projects.</p></div></section>
<section class="sec"><div class="wrap"><nav class="gl-toc" aria-label="On this page">{toc}</nav><div class="stack">{cards}
<div class="card toc-sec" id="built-with"><h2>Built with</h2><div class="cr-built">{built}</div></div>
<p class="note">Fumbull is a fan project. It is not affiliated with or endorsed by the NFL, the NCAA, any team, ESPN, nflverse, OverTheCap.com, BALLDONTLIE, CollegeFootballData.com, Sleeper, Dynasty Dealer, DynastyProcess, FiveThirtyEight, Wikipedia, the Pro Football Hall of Fame, or any college award. Spotted a missing credit? <a href="https://github.com/alyssa-adrenull/fumbull/issues">Open an issue on GitHub</a>.</p></div></div></section>"""
    d = WEB / "credits"
    d.mkdir(exist_ok=True)
    (d / "index.html").write_text(page("Acknowledgements - Fumbull", "The open data and tools Fumbull is built on: nflverse, BALLDONTLIE, CollegeFootballData.com, Sleeper, and more.", "/credits/", body))

def not_found_page():
    """web/404.html, which Caddy sends for addresses that don't exist (@lost in deploy/Caddyfile.fumbull).
    notFound in web/app.js draws the same thing for bad links inside the app, so change both."""
    body = """<section class="hero nf"><div class="wrap"><div class="nf-txt"><span class="crumb">Page not found</span><h1>You fumbled the link</h1><p>There's no page at this address. Check it for a typo, search for what you wanted, or pick up the ball from here.</p>
    <form class="nf-find" action="/" method="get" role="search"><input name="q" type="search" placeholder="Player, team, or stat" aria-label="Search Fumbull" autocomplete="off" required><button class="btn on">Search</button></form>
    <p class="acts"><a class="btn" href="/#home">Home</a><a class="btn" href="/#games">Games</a><a class="btn" href="/players/">Players</a></p></div>
    <picture class="nf-art"><source media="(prefers-reduced-motion: reduce)" srcset="/bull-lost-still.svg"><img src="/bull-lost.svg" width="526" height="290" alt=""></picture></div></section>"""
    html = page("Page not found - Fumbull", "There's no page at this address on Fumbull.", "/404.html", body)
    html = re.sub(r'<link rel="canonical"[^>]*>', '<meta name="robots" content="noindex">', html)
    html = re.sub(r'<meta (?:property="og:|name="twitter:)[^>]*>\n', "", html)
    (WEB / "404.html").write_text(html)


def security_txt(today):
    """web/.well-known/security.txt (RFC 9116): where to report a security problem in private.

    The file must carry an expiry date less than a year away, so the daily build moves it on once a month."""
    expires = today.replace(day=1) + timedelta(days=330)
    return f"""# Found a security problem in Fumbull? Please report it in private here.
Contact: {REPO}/security/advisories/new
Policy: {REPO}/security/policy
Expires: {expires.isoformat()}T00:00:00Z
Preferred-Languages: en
Canonical: {SITE}/.well-known/security.txt
"""


NO_LASTMOD = ("/recap/", "/glossary/", "/privacy/", "/terms/")  # not written here, so changes can't be seen


def main_part(url):
    """What a page says, without the header and footer (None if there's no page)."""
    f = WEB / url.strip("/") / "index.html"
    if not f.exists():
        return None
    m = re.search(r"<main.*?</main>", f.read_text(), re.S)
    return m and m.group(0)


def last_build():
    """{url: (lastmod, content)} from the sitemap and pages of the build before this one."""
    f = WEB / "sitemap.xml"
    found = re.findall(r"<loc>(.*?)</loc><lastmod>(.*?)</lastmod>", f.read_text()) if f.exists() else []
    return {u.removeprefix(SITE): (d, main_part(u.removeprefix(SITE))) for u, d in found}


def sitemap(urls, built, before):
    """Google only trusts lastmod when it's the day a page really changed, so unchanged pages keep their old date."""
    out = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
    for u, cf in urls:
        d, old = before.get(u, (None, None))
        day = "" if u.startswith(NO_LASTMOD) else d if old and old == main_part(u) else built
        out.append(f"  <url><loc>{SITE}{u}</loc>{f'<lastmod>{day}</lastmod>' if day else ''}<changefreq>{cf}</changefreq></url>")
    return "\n".join([*out, "</urlset>"]) + "\n"


def main():
    before = last_build()
    meta, teams, cat = load("meta.json"), load("teams.json"), load("catalog.json")
    raw = load("stats.json")
    season, last = meta["season"], meta["lastWeek"]
    keys = cat["keys"]
    cats = cat["cats"]
    stat_by_key = {s["k"]: s for c in cats for s in c["stats"]}
    T = {t["id"]: t for t in teams}

    players = []
    for p in raw:
        if not p.get("id") or not p.get("name"):
            continue
        wk = [(w, opp, {keys[int(i)]: v for i, v in s.items()}) for w, opp, s in p["wk"]]
        if not wk:
            continue
        players.append({**p, "wk": wk})

    assign_slugs(players)

    out_p, out_t = WEB / "player", WEB / "team"
    for d in (out_p, out_t):
        if d.exists():
            shutil.rmtree(d)
        d.mkdir(parents=True)

    ppr = stat_by_key.get("fantasy_points_ppr")
    col = load("college.json") if (DATA / "college.json").exists() else {"players": {}, "cats": {}}
    urls = [("/", "daily"), ("/players/", "daily"), ("/teams/", "daily"), ("/privacy/", "monthly"), ("/terms/", "monthly"), ("/credits/", "monthly"), ("/features/", "monthly"), ("/how-it-works/", "monthly")]
    credits_page()
    guide_pages()
    not_found_page()
    # weekly recaps (scripts/build_recaps.py writes the pages; listed here so the sitemap stays in one place)
    if (WEB / "glossary" / "index.html").exists():
        urls.append(("/glossary/", "monthly"))
    rix = DATA / "recaps" / "index.json"
    if rix.exists():
        r = json.loads(rix.read_text())
        urls.append(("/recap/", "weekly"))
        urls += [(f"/recap/{r['season']}-w{w['week']:02d}/", "monthly") for w in r["weeks"]]
    roster = defaultdict(list)

    for p in players:
        vs = [s for _, _, s in p["wk"]]
        grp, team = p["grp"], T.get(p["team"])
        tname = team["name"] if team else p["team"]
        g = len(vs)
        heads = [(stat_by_key[k], agg(vs, stat_by_key[k])) for k in HEAD.get(grp, []) if k in stat_by_key]
        heads = [(s, x) for s, x in heads if x is not None]
        fp = agg(vs, ppr) if ppr else None
        pos_word = POS_WORD.get(p["pos"], p["pos"] or "player")
        line = ", ".join(f"{show(s, x)} {s['l'].lower()}" for s, x in heads[:3])
        desc = (f"{p['name']} {season} stats: {line + ' ' if line else ''}in {g} game{'s' if g != 1 else ''} for the {tname}"
                f"{f', {fp:.1f} PPR fantasy points' if nonzero(fp) and grp in ('QB', 'RB', 'WR', 'TE') else ''}. "
                f"Game log and every stat, free on Fumbull.")
        title = f"{p['name']} Stats {season}: {p['pos']}, {tname} | Fumbull"
        facts = [f"{e(p['pos'])}{number_link(p.get('jersey'))}, <a href=\"/team/{e(p['team'].lower())}/\">{tmb(p['team'])}{e(tname)}</a>"]
        if p.get("ht"):
            ht = int(float(p["ht"]))
            facts.append(f"{ht // 12}′{ht % 12}″{', ' + e(str(p['wt'])) + ' lb' if p.get('wt') else ''}")
        if p.get("college"):
            facts.append(e(p["college"]))
        tiles = [(s["l"], show(s, x), "") for s, x in heads]
        if nonzero(fp) and grp in ("QB", "RB", "WR", "TE"):
            tiles = tiles[:3] + [("PPR fantasy points", f"{fp:.1f}", f"{fp / g:.1f} per game")]
        # every stat, season totals
        blocks = []
        for c in cats:
            ss = [s for s in c["stats"] if not s.get("t") and nonzero(agg(vs, s))]
            if not ss:
                continue
            kv = "".join(f"<div><span>{e(s['l'])}</span><b>{e(show(s, agg(vs, s)))}</b></div>" for s in ss)
            blocks.append(f'<div class="card"><h2>{e(c["label"])}</h2><div class="kv">{kv}</div></div>')
        # game log in the player's main category
        main_cat = next((c for c in cats if c["id"] == PREF.get(grp)), None)
        if not main_cat or not any(nonzero(agg(vs, s)) for s in main_cat["stats"] if not s.get("t")):
            main_cat = next((c for c in cats if c["id"] not in ("snaps",) and any(nonzero(agg(vs, s)) for s in c["stats"] if not s.get("t"))), None)
        log = ""
        if main_cat:
            cols = [s for s in main_cat["stats"] if not s.get("t") and any(nonzero(agg([v], s)) for v in vs)][:9]
            if ppr and grp in ("QB", "RB", "WR", "TE"):
                cols = [ppr] + cols[:8]
            head = "".join(f"<th>{e(s['l'])}</th>" for s in cols)
            rows = "".join(
                f'<tr><td class="l">{w}</td><td class="l"><a href="/team/{e(o.lower())}/">{tmb(o, True)}</a></td>'
                + "".join(f"<td>{e(show(s, agg([v], s)))}</td>" for s in cols) + "</tr>"
                for w, o, v in p["wk"])
            tot = "".join(f"<td><b>{e(show(s, agg(vs, s)))}</b></td>" for s in cols)
            log = (f'<div class="card"><h2>{season} game log: {e(main_cat["label"].lower())}</h2><div class="scroll"><table>'
                   f'<thead><tr><th class="l">Week</th><th class="l">Opp</th>{head}</tr></thead><tbody>{rows}'
                   f'<tr class="tot"><td class="l"><b>Season</b></td><td></td>{tot}</tr></tbody></table></div></div>')
        college = college_card(col, p["id"])
        initials = "".join(x[0] for x in p["name"].split()[:2])
        body = f"""<section class="hero"><div class="wrap">
  <a class="crumb" href="/players/">← All players</a>
  <div class="ph"><div class="avatar" aria-hidden="true">{e(initials)}</div>
    <div class="who-t"><h1>{e(p['name'])} stats</h1><div class="facts">{''.join(f'<span>{f}</span>' for f in facts)}</div></div>
    <div class="acts">{'<a class="btn ghost" href="#college">College stats</a> ' if college else ''}<a class="btn" href="/#p-{e(p['id'])}">Open in Fumbull</a></div></div>
  {figs(tiles) if tiles else ''}
</div></section>
<section class="sec"><div class="wrap stack">
  <p class="lead">{e(p['name'])} is a {e(pos_word)} for the {e(tname)}. Here are {e(p['name'])}’s {season} NFL stats through week {last}, {g} game{'s' if g != 1 else ''} played.
  For weekly fantasy points, splits, percentile ranks, projections, and a head-to-head compare, <a href="/#p-{e(p['id'])}">open {e(p['name'])} in the Fumbull app</a>.</p>
  {log}
  {college}
  {RELATED}
  {''.join(blocks)}
</div></section>"""
        ld = [{"@context": "https://schema.org", "@type": "ProfilePage", "url": f"{SITE}/player/{p['slug']}/",
               "mainEntity": {"@type": "Person", "name": p["name"], "jobTitle": f"NFL {pos_word}",
                              **({"affiliation": {"@type": "SportsTeam", "name": tname, "sport": "American football",
                                                  "url": f"{SITE}/team/{p['team'].lower()}/"}} if team else {})}},
              {"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
                  {"@type": "ListItem", "position": 1, "name": "Players", "item": f"{SITE}/players/"},
                  {"@type": "ListItem", "position": 2, "name": p["name"], "item": f"{SITE}/player/{p['slug']}/"}]}]
        d = out_p / p["slug"]
        d.mkdir()
        (d / "index.html").write_text(page(title, desc, f"/player/{p['slug']}/", body, ld, "profile", section="players", image=f"/team/{p['team'].lower()}/card.png" if team and PIL_OK else None))
        urls.append((f"/player/{p['slug']}/", "weekly"))
        roster[p["team"]].append(p)

    # ---------- teams ----------
    tcats = [c for c in cats if c["id"] not in ("snaps", "fantasy")]
    for t in teams:
        tid = t["id"].lower()
        rec = f"{t['w']}-{t['l']}{'-' + str(t['t']) if t['t'] else ''}"
        diff = t["pf"] - t["pa"]
        sched = "".join(
            f'<tr><td class="l">{g["wk"]}</td><td class="l">{g["date"]}</td><td class="l">{"vs" if g["home"] else "@"} '
            f'<a href="/team/{e(g["opp"].lower())}/">{tmb(g["opp"])}{e(T[g["opp"]]["name"] if g["opp"] in T else g["opp"])}</a></td>'
            f'<td><a href="/matchup/{season}-week-{g["wk"]}-{(g["opp"] if g["home"] else t["id"]).lower()}-at-{(t["id"] if g["home"] else g["opp"]).lower()}/">'
            f'{(g["res"] + " " + str(g["pf"]) + "-" + str(g["pa"])) if g.get("res") else "Preview"}</a></td></tr>'
            for g in t["games"])
        groups = defaultdict(list)
        for p in roster.get(t["id"], []):
            groups[p["grp"]].append(p)
        order = ["QB", "RB", "WR", "TE", "OL", "DL", "LB", "DB", "K", "P", "LS", "Other"]
        ros = "".join(
            f'<div><h3>{e(gname)}</h3><ul class="plist">'
            + "".join(f'<li><a href="/player/{p["slug"]}/">{e(p["name"])}</a></li>' for p in sorted(groups[gname], key=lambda x: x["name"]))
            + "</ul></div>" for gname in order if groups.get(gname))
        blocks = []
        for c in tcats:
            ss = [s for s in c["stats"] if not s.get("t") and s.get("a") not in ("avg", "w", "max") and nonzero(agg([t["tot"]], s))]
            if not ss:
                continue
            kv = "".join(f"<div><span>{e(s['l'])}</span><b>{e(show(s, agg([t['tot']], s)))}</b><small>{e(show(s, agg([t['opp']], s)))} allowed</small></div>" for s in ss)
            blocks.append(f'<div class="card"><h2>{e(c["label"])}</h2><div class="kv">{kv}</div></div>')
        desc = (f"{t['name']} {season} stats: {rec} record, {t['pf']} points scored and {t['pa']} allowed through week {last}. "
                f"Schedule, results, roster, and every team stat, free on Fumbull.")
        title = f"{t['name']} Stats {season}: Record, Schedule, Roster | Fumbull"
        body = f"""<section class="hero ink"><div class="wrap">
  <a class="crumb" href="/teams/">← All teams</a>
  <div class="ph"><div class="tmb-big">{tmb(t['id'])}</div>
    <div class="who-t"><h1>{e(t['name'])} stats</h1><div class="facts"><span>{e(t['conf'])} {e(t['div'])}</span><span>{season} season, through week {last}</span></div></div>
    <div class="acts"><a class="btn" href="/#ts-{e(t['id'])}-{season}">Open in Fumbull</a></div></div>
  {figs([("Record", rec, ""), ("Points scored", str(t['pf']), f"{t['pf'] / max(1, t['gp']):.1f} per game"), ("Points allowed", str(t['pa']), f"{t['pa'] / max(1, t['gp']):.1f} per game"), ("Point differential", f"{diff:+d}", "")])}
</div></section>
<section class="sec"><div class="wrap stack">
  <p class="lead">The {e(t['name'])} are {e(rec)} in {season}. For charts, power ratings, fantasy matchups, and a head-to-head compare, <a href="/#ts-{e(t['id'])}-{season}">open the {e(t['name'])} in the Fumbull app</a>.</p>
  <div class="card"><h2>{season} schedule and results</h2><p class="mt"><a href="/team/{tid}/schedule/">Full {e(t['name'])} schedule with kickoff times and TV</a></p><div class="scroll"><table><thead><tr><th class="l">Week</th><th class="l">Date</th><th class="l">Opponent</th><th>Result</th></tr></thead><tbody>{sched}</tbody></table></div></div>
  {''.join(blocks)}
  <div class="card"><h2>Players with a stat this season</h2><div class="roster">{ros}</div></div>
</div></section>"""
        body = body.replace('<a class="crumb" href="/teams/">← All teams</a>', f'<a class="crumb" href="/team/{tid}/">← {e(t["name"])}, all seasons</a>', 1)
        ld = [{"@context": "https://schema.org", "@type": "SportsTeam", "name": t["name"], "sport": "American football",
               "memberOf": {"@type": "SportsOrganization", "name": "NFL"}, "url": f"{SITE}/team/{tid}/"}]
        d = out_t / tid / "season"
        d.mkdir(parents=True)
        from ogcard import card
        has = card(d / "card.png", f"{season} season · through week {last}", t["name"], f"{t['conf']} {t['div']}",
                   [(rec, "Record"), (f"{t['pf'] / max(1, t['gp']):.1f}", "Points per game"), (f"{t['pa'] / max(1, t['gp']):.1f}", "Allowed per game")], teams=(t["id"],))
        (d / "index.html").write_text(page(title, desc, f"/team/{tid}/season/", body, ld, section="teams", image=f"/team/{tid}/season/card.png" if has else None))
        urls.append((f"/team/{tid}/season/", "daily"))
        team_page(t, out_t / tid, ld, season, {p["id"]: p["slug"] for p in players})
        urls.append((f"/team/{tid}/", "daily"))

    # ---------- directories ----------
    # Team filter (same picker as the app). web/tf.js draws it from data-teams and hides
    # [data-team] items that don't match; without JavaScript the full list still shows.
    tf_teams = json.dumps([[t["id"], t["name"], t["conf"], t["div"]] for t in teams], separators=(",", ":"))

    def tf_bar(unit, pos=None):
        pa = f' data-pos="{e(json.dumps(pos, separators=(",", ":")))}"' if pos else ""
        sb = ('<label class="tfsearch"><input type="search" id="tf-q" aria-label="Search players by name" '
              'placeholder="Search players by name…" autocomplete="off" spellcheck="false"></label>'
              '<div class="tfcol" id="tf-col"></div>') if pos else ""
        return (sb + f'<div class="tf" id="tf" role="group" aria-label="Filter by team" data-unit="{unit}" data-teams="{e(tf_teams)}"{pa}></div>'
                '<p class="mute small" id="tf-count" aria-live="polite"></p><script src="/tf.js" defer></script>')
    divs = defaultdict(list)
    for t in teams:
        divs[f"{t['conf']} {t['div']}"].append(t)
    tlist = "".join(
        f'<div class="card" data-tfbox><h2>{e(dv)}</h2><ul class="plist">'
        + "".join(f'<li data-team="{t["id"]}" data-count="1"><a href="/team/{t["id"].lower()}/">{tmb(t["id"])}{e(t["name"])}</a> <span class="mute">{t["w"]}-{t["l"]}{"-" + str(t["t"]) if t["t"] else ""}</span></li>' for t in sorted(ts, key=lambda x: (-x["w"], x["l"])))
        + "</ul></div>" for dv, ts in sorted(divs.items()))
    (WEB / "teams").mkdir(exist_ok=True)
    (WEB / "teams" / "index.html").write_text(page(
        f"NFL Team Stats {season}: All 32 Teams | Fumbull",
        f"Stats, schedules, results, and rosters for all 32 NFL teams in {season}, through week {last}. Free on Fumbull.",
        "/teams/",
        f'<section class="hero ink"><div class="wrap"><h1>NFL teams</h1><p>All 32 teams, {season} season through week {last}.</p></div></section>'
        f'<section class="sec"><div class="wrap">{tf_bar("teams")}<div class="grid-dir">{tlist}</div></div></section>', section="teams"))
    plist = "".join(
        f'<div class="card" data-tfbox><h2><a href="/team/{t["id"].lower()}/">{tmb(t["id"])}{e(t["name"])}</a></h2><ul class="plist">'
        + "".join(f'<li data-team="{t["id"]}" data-pos="{e(p["grp"])}" data-col="{e((p.get("college") or "").replace("; ", ";"))}" data-count="1"><a href="/player/{p["slug"]}/">{e(p["name"])}</a> <span class="mute">{e(p["pos"])}</span></li>'
                  for p in sorted(roster.get(t["id"], []), key=lambda x: (order.index(x["grp"]) if x["grp"] in order else 99, x["name"])))
        + "</ul></div>" for t in sorted(teams, key=lambda x: x["name"]))
    (WEB / "players").mkdir(exist_ok=True)
    (WEB / "players" / "index.html").write_text(page(
        f"NFL Player Stats {season}: Every Player by Team | Fumbull",
        f"Stats for all {len(players):,} NFL players who have recorded a stat in {season}, by team: passing, rushing, receiving, defense, kicking, and fantasy points.",
        "/players/",
        f'<section class="hero"><div class="wrap"><h1>NFL players</h1><p>Every player with a stat in {season}, by team. Through week {last}.</p><p class="mt"><a class="btn" href="/#minigames">🎮 Mini games</a> <a class="btn" href="/#trivia">🏈 Daily trivia: guess the player</a></p></div></section>'
        f'<section class="sec"><div class="wrap">{tf_bar("players", [g for g in order if any(p["grp"] == g for ps in roster.values() for p in ps)])}<div class="grid-dir">{plist}</div></div></section>', section="players"))

    # ---------- leaderboards, rankings, standings, scores, picks, past seasons ----------
    from build_seo import build as build_seo
    urls += build_seo(players, teams, meta, stat_by_key, T)
    from build_matchups import build as build_matchups
    urls += build_matchups(players, teams, meta, T)[0]
    from build_schedule import build as build_schedule
    urls += build_schedule(teams, meta, T, load("predictions.json")["games"] if (DATA / "predictions.json").exists() else [])
    import build_shell
    build_shell.main()  # the home page's pre-drawn banner, with today's numbers

    (WEB / ".well-known").mkdir(exist_ok=True)
    (WEB / ".well-known" / "security.txt").write_text(security_txt(date.today()))

    built = meta.get("built", "")[:10]
    (WEB / "sitemap.xml").write_text(sitemap(urls, built, before))
    print(f"Wrote {len(players)} player pages, {len(teams)} team pages, sitemap with {len(urls)} URLs.", file=sys.stderr)


if __name__ == "__main__":
    main()
