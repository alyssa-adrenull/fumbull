"""Search pages for games, weekly start/sit, and player comparisons, plus share cards. Called by build_pages.py.

  /matchup/<season>-week-<n>-<away>-at-<home>/   every game this season: preview (records, pick, line,
                                                 head-to-head, key fantasy players) or final (score, top
                                                 performers), with SportsEvent structured data
  /start-sit/ and /start-sit/<player>/           next week's projections by position, and a page per
                                                 fantasy-relevant player: start, flex, or sit
  /compare/ and /compare/<a>-vs-<b>/             head-to-head pages for the top players at each position

Projections mirror project() in web/app.js (PPR): half last-4 average, half season average, times the
opponent's points allowed to the position over the league average, capped at 0.85-1.15; ruled out = 0.
A start/sit or comparison page that exists keeps being rebuilt after its players leave the top lists, so
addresses search engines already know never turn into "not found" as rankings move.
build(...) returns (path, changefreq) pairs for the sitemap.
"""
import json
import shutil
from collections import defaultdict
from datetime import date
from itertools import combinations

from build_pages import DATA, RELATED, SITE, WEB, e, load, page, tmb
from build_schedule import event_ld, ko_html, ko_text, long_date, season_games
from ogcard import card

FPOS = ["QB", "RB", "WR", "TE"]
# start/flex lines by projected rank in a 12-team, 1QB league
LINES = {"QB": (12, 18), "RB": (24, 36), "WR": (30, 42), "TE": (10, 14)}
PAGES = {"QB": 36, "RB": 60, "WR": 72, "TE": 32}       # start/sit pages per position
PAIRS = {"QB": 12, "RB": 16, "WR": 20, "TE": 10}       # top N by season points, every pair gets a page
STATS = {  # season totals shown on compare pages: (label, key)
    "QB": [("Passing yards", "pyd"), ("Passing TDs", "ptd"), ("Interceptions", "int"), ("Rushing yards", "ryd"), ("Rushing TDs", "rtd")],
    "RB": [("Carries", "car"), ("Rushing yards", "ryd"), ("Rushing TDs", "rtd"), ("Catches", "rec"), ("Receiving yards", "yd"), ("Receiving TDs", "td")],
    "WR": [("Targets", "tgt"), ("Catches", "rec"), ("Receiving yards", "yd"), ("Receiving TDs", "td")],
    "TE": [("Targets", "tgt"), ("Catches", "rec"), ("Receiving yards", "yd"), ("Receiving TDs", "td")],
}
RD = {"WC": "Wild card", "DIV": "Divisional", "CON": "Conference", "SB": "Super Bowl"}


def nice(d):
    y, m, dd = map(int, d.split("-"))
    x = date(y, m, dd)
    return f"{x.strftime('%a')} {x.strftime('%b')} {dd}"


def crumbs(*items):
    return {"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
        {"@type": "ListItem", "position": i + 1, "name": n, "item": SITE + u} for i, (n, u) in enumerate(items)]}


def table(head, rows, left=1):
    th = "".join(f'<th{" class=\"l\"" if i < left else ""}>{h}</th>' for i, h in enumerate(head))
    return f'<div class="scroll"><table><thead><tr>{th}</tr></thead><tbody>{"".join(rows)}</tbody></table></div>'


def write(path, html):
    d = WEB / path.strip("/")
    d.mkdir(parents=True, exist_ok=True)
    (d / "index.html").write_text(html)


def hero(h1, p, crumb=None, ink=False, acts=""):
    c = f'<a class="crumb" href="{crumb[1]}">← {e(crumb[0])}</a>\n  ' if crumb else ""
    return f'<section class="hero{" ink" if ink else ""}"><div class="wrap">\n  {c}<h1>{h1}</h1><p>{p}</p>{f"<p class=\"mt\">{acts}</p>" if acts else ""}\n</div></section>'


def build(players, teams, meta, T):
    """players: build_pages' stat players (with slugs); teams: teams.json; T: teams by id."""
    season, last, nxt = meta["season"], meta["lastWeek"], meta.get("nextWeek")
    # pages from earlier builds, by folder name: these stay even when a player drops out of the top lists
    kept = {d: {x.parent.name for x in (WEB / d).glob("*/index.html")} for d in ("start-sit", "compare")}
    for d in ("matchup", "start-sit", "compare"):
        if (WEB / d).exists():
            shutil.rmtree(WEB / d, ignore_errors=True)
    urls = []
    slug_of = {p["id"]: p["slug"] for p in players}
    nick = lambda tid: T[tid]["name"].split()[-1] if tid in T else tid
    tname = lambda tid: T[tid]["name"] if tid in T else tid
    tlink = lambda tid: f'<a href="/team/{tid.lower()}/">{tmb(tid)}{e(tname(tid))}</a>' if tid in T else e(tid)
    rec = lambda t: f"{t['w']}-{t['l']}{'-' + str(t['t']) if t['t'] else ''}"

    # ---------- fantasy players and projections ----------
    F = [p for p in load("players.json") if p["pos"] in FPOS and p.get("wk")]
    lg = {pos: sum(t["allowed"][pos] for t in teams) / len(teams) for pos in FPOS}
    nextg = {t["id"]: next((g for g in t["games"] if g["wk"] == nxt), None) for t in teams}

    def ppg(p):
        return sum(w["ppr"] for w in p["wk"]) / len(p["wk"])

    def last4(p):
        w = p["wk"][-4:]
        return sum(x["ppr"] for x in w) / len(w)

    def project(p):
        if p.get("gone") is not None:  # not on a roster, or on another team's practice squad
            return {"stale": True, "pts": 0}
        g = nextg.get(p["team"])
        if not g:
            return {"bye": True, "pts": 0}
        if last - p["wk"][-1]["wk"] > 2:
            return {"stale": True, "pts": 0, "g": g}
        base = 0.5 * last4(p) + 0.5 * ppg(p)
        opp = T[g["opp"]]
        m = min(1.15, max(0.85, opp["allowed"][p["pos"]] / lg[p["pos"]]))
        st = (p.get("inj") or {}).get("status") or ""
        out = bool(st) and any(k in st.lower() for k in ("out", "ir"))
        return {"pts": 0 if out else base * m, "base": base, "m": m, "g": g, "opp": opp, "out": out, "st": st}

    for p in F:
        p["pj"] = project(p)
        p["slug"] = slug_of.get(p["id"])
        p["tot"] = sum(w["ppr"] for w in p["wk"])
    ranked = {}
    for pos in FPOS:
        rs = sorted((p for p in F if p["pos"] == pos and not p["pj"].get("bye") and not p["pj"].get("stale")), key=lambda p: -p["pj"]["pts"])
        for i, p in enumerate(rs):
            p["rk"] = i + 1
        ranked[pos] = rs
    allowed_rank = lambda tid, pos: T[tid]["allowedRank"][pos]  # 1 = allows the fewest points

    def verdict(p):
        pj = p["pj"]
        if pj.get("bye"):
            return "On bye", "mute"
        if pj.get("stale"):
            return "Sit: not expected to play", "bad"
        if pj.get("out"):
            return f"Sit: {pj['st'].lower()}", "bad"
        s, f = LINES[p["pos"]]
        if p["rk"] <= s:
            return "Start", "good"
        if p["rk"] <= f:
            return ("Superflex start" if p["pos"] == "QB" else "Flex" if p["pos"] != "TE" else "Streaming option"), "warn"
        return "Sit", "bad"

    plink = lambda p: f'<a href="/player/{p["slug"]}/">{e(p["name"])}</a>' if p.get("slug") else e(p["name"])
    sslink = lambda p: f'<a href="/start-sit/{p["slug"]}/">{e(p["name"])}</a>' if p.get("ss") else plink(p)

    # ---------- stadiums (from game files: the home team's most recent venue) ----------
    venue, BOX = {}, {}
    for f in sorted((DATA / "games").glob("week-*.json")):
        for g in json.loads(f.read_text()).values():
            if g.get("stadium"):
                venue[g["home"]] = g["stadium"]
            BOX[g["id"]] = {"box": g.get("box") or {}, "weather": g.get("weather"), "stadium": g.get("stadium")}
    tv = load("tv.json") if (DATA / "tv.json").exists() else {}

    # ---------- games ----------
    pr = load("predictions.json")["games"] if (DATA / "predictions.json").exists() else []
    PR = {g["gid"]: g for g in pr}
    H2H = load("h2h.json") if (DATA / "h2h.json").exists() else {}
    games = season_games(teams, season)

    def side_players(tid, wk):
        out = []
        for p in F:
            w = next((x for x in p["wk"] if x["wk"] == wk), None)
            if w and p["team"] == tid:
                out.append((w["ppr"], p, w))
        return sorted(out, key=lambda r: -r[0])[:3]

    def line_txt(pos, w):
        if pos == "QB":
            return f"{w.get('cmp', 0)}/{w.get('att', 0)}, {w.get('pyd', 0)} yds, {w.get('ptd', 0)} TD" + (f", {w['int']} INT" if w.get("int") else "")
        bits = []
        if w.get("car"):
            bits.append(f"{w['car']} car, {w.get('ryd', 0)} yds")
        if w.get("rec") or w.get("tgt"):
            bits.append(f"{w.get('rec', 0)} rec, {w.get('yd', 0)} yds")
        td = (w.get("rtd") or 0) + (w.get("td") or 0)
        if td:
            bits.append(f"{td} TD")
        return ", ".join(bits)

    def leaders(tid, wk):
        """Box score leaders for one side: (label, player, line) for passing, rushing, and receiving."""
        ws = [(p, next((x for x in p["wk"] if x["wk"] == wk), None)) for p in F if p["team"] == tid]
        ws = [(p, w) for p, w in ws if w]
        out = []
        for label, k, fmt in (("Passing", "pyd", lambda w: f"{w.get('cmp', 0)}/{w.get('att', 0)}, {w.get('pyd', 0)} yds, {w.get('ptd', 0)} TD" + (f", {w['int']} INT" if w.get("int") else "")),
                              ("Rushing", "ryd", lambda w: f"{w.get('car', 0)} car, {w.get('ryd', 0)} yds" + (f", {w['rtd']} TD" if w.get("rtd") else "")),
                              ("Receiving", "yd", lambda w: f"{w.get('rec', 0)} rec, {w.get('yd', 0)} yds" + (f", {w['td']} TD" if w.get("td") else ""))):
            best = max(ws, key=lambda r: r[1].get(k) or 0, default=None)
            if best and (best[1].get(k) or 0) > 0:
                out.append((label, best[0], fmt(best[1])))
        return out

    def box_card(g):
        bx = (BOX.get(g["gid"]) or {}).get("box") or {}
        a, h = bx.get(g["away"]), bx.get(g["home"])
        rows = []
        if a and h:
            def row(label, f):
                try:
                    rows.append(f'<tr><td class="l">{label}</td><td>{f(a)}</td><td>{f(h)}</td></tr>')
                except (TypeError, ZeroDivisionError, KeyError):
                    pass
            row("Total yards", lambda b: f"{b['yds']:.0f}")
            row("Plays", lambda b: f"{b['pbp_plays']:.0f}")
            row("Yards per play", lambda b: f"{b['yds'] / b['pbp_plays']:.1f}")
            row("Third downs", lambda b: f"{b['pbp_3rd_conv']:.0f} of {b['pbp_3rd']:.0f}")
            row("Fourth downs", lambda b: f"{b['pbp_4th_conv']:.0f} of {b['pbp_4th']:.0f}")
            row("Red zone touchdowns", lambda b: f"{b['rz_td']:.0f} of {b['rz_trips']:.0f}")
            row("Success rate", lambda b: f"{b['pbp_succ'] / b['pbp_plays'] * 100:.0f}%")
            row("Explosive plays", lambda b: f"{b['pbp_expl']:.0f}")
        lead_rows = []
        for tid in (g["away"], g["home"]):
            for label, p, txt in leaders(tid, g["wk"]):
                lead_rows.append(f'<tr><td class="l">{label}</td><td class="l">{plink(p)} <span class="mute">{e(tid)}</span></td><td class="l">{e(txt)}</td></tr>')
        out = ""
        if rows:
            out += f'<div class="card"><h2>Team stats</h2>{table(["", e(nick(g["away"])), e(nick(g["home"]))], rows)}<p class="mute small">Success rate: plays that added expected points (EPA above zero). Explosive plays: runs of 10+ and passes of 20+ yards.</p></div>'
        if lead_rows:
            out += f'<div class="card"><h2>Box score leaders</h2>{table(["Stat", "Player", "Line"], lead_rows, 3)}</div>'
        return out

    def info_card(g, line):
        x = BOX.get(g["gid"]) or {}
        kv = [("Date", long_date(g["date"]))]
        if g.get("ko"):
            kv.append(("Kickoff", ko_html(g["ko"])))
        kv.append(("TV", e(tv.get(g["gid"], "Not announced yet" if not g["done"] else "–"))))
        st = x.get("stadium") or venue.get(g["home"])
        if st:
            kv.append(("Stadium", e(st)))
        if g["done"] and x.get("weather"):
            kv.append(("Weather", e(x["weather"].split(", Humidity")[0].replace("Temp: ", ""))))
        if line:
            kv.append(("Line", e(line) + (f", total {g['total']:g}" if g.get("total") else "")))
        return f'<div class="card"><h2>Game info</h2><div class="kv">{"".join(f"<div><span>{k}</span><b>{v}</b></div>" for k, v in kv)}</div></div>'

    # start/sit pages come before matchups link to them
    for pos in FPOS:
        for p in ranked[pos][:PAGES[pos]]:
            if p.get("slug"):
                p["ss"] = True
    for p in F:
        if p["slug"] in kept["start-sit"]:
            p["ss"] = True

    for g in sorted(games.values(), key=lambda g: (g["wk"], g["date"], g["gid"])):
        A, Hm = T.get(g["away"]), T.get(g["home"])
        if not A or not Hm:
            continue
        wk, path = g["wk"], g["path"]
        pk = PR.get(g["gid"])
        stadium = venue.get(g["home"])
        title_teams = f"{A['name']} at {Hm['name']}"
        sp = g["spread"]
        line = (f"{g['home'] if sp > 0 else g['away']} -{abs(sp):g}" if sp else "Pick'em") if sp is not None else None
        tiles, parts = [], []
        if g["done"]:
            won = g["home"] if g["hs"] > g["as"] else g["away"] if g["as"] > g["hs"] else None
            score = f"{nick(g['away'])} {g['as']}, {nick(g['home'])} {g['hs']}"
            lead = (f"The {e(tname(won))} beat the {e(tname(g['home'] if won == g['away'] else g['away']))} {max(g['hs'], g['as'])}-{min(g['hs'], g['as'])}"
                    if won else f"The {e(A['name'])} and {e(Hm['name'])} tied {g['hs']}-{g['as']}") + f" in week {wk} of the {season} season"
            lead += f", at {e(stadium)}." if stadium else "."
            if pk and pk.get("win") is not None:
                lead += f" Fumbull picked the {e(tname(pk['pick']))}, so the pick was {'right' if pk['win'] else 'wrong'}."
            perf = []
            for tid in (g["away"], g["home"]):
                for pts, p, w in side_players(tid, wk):
                    perf.append(f'<tr><td class="l">{plink(p)}</td><td class="l">{e(p["pos"])}, {e(tid)}</td><td class="l">{e(line_txt(p["pos"], w))}</td><td><b>{pts:.1f}</b></td></tr>')
            parts.append(info_card(g, line) + box_card(g))
            if perf:  # player stats land the morning after; a score from the game-day rebuild comes first
                parts.append(f'<div class="card"><h2>Top fantasy performers</h2>{table(["Player", "Pos", "Line", "PPR"], perf, 3)}</div>')
            else:
                parts.append('<p class="mute small">Player stats for this game arrive with the next morning\'s data update.</p>')
            desc = (f"{A['name']} vs. {Hm['name']} final score, {long_date(g['date'])} (week {wk}): {score}. Box score leaders, team stats, top fantasy performers, "
                    f"and the full play-by-play on Fumbull.")
            ttl = f"{nick(g['away'])} vs. {nick(g['home'])} Score, {long_date(g['date'])}: {g['as']}-{g['hs']} Final, Box Score, and Stats | Fumbull"
            tiles = [(f"{g['as']}-{g['hs']}", "Final score"), (rec(A) + " / " + rec(Hm), "Records now"), (line, "Closing line") if line else None]
            sub = f"Final · {stadium}" if stadium else "Final"
            h1 = f"{e(A['name'])} {g['as']}, {e(Hm['name'])} {g['hs']}"
            cta = f'<a class="btn" href="/#g-{g["gid"].replace("_", "-")}">Drive chart, win probability, and play-by-play</a>'
        else:
            lead = f"The {e(A['name'])} ({rec(A)}) visit the {e(Hm['name'])} ({rec(Hm)}) in week {wk} of the {season} season, on {nice(g['date'])}"
            lead += (f" at {ko_html(g['ko'])}" if g.get("ko") else "") + (f' <span class="tvch">on {e(tv[g["gid"]])}</span>' if g["gid"] in tv else "")
            lead += f", at {e(stadium)}." if stadium else "."
            if line:
                lead += f" The betting line is {e(line)}" + (f", with a total of {g['total']:g} points." if g.get("total") else ".")
            if pk:
                fav = pk["pick"]
                wp = pk["wp"] if fav == g["home"] else 1 - pk["wp"]
                lead += f" Fumbull picks the {e(tname(fav))} by {abs(pk['pred']):.1f} points, a {wp * 100:.0f}% win chance."
                tiles.append((f"{nick(fav)} {wp * 100:.0f}%", "Fumbull pick"))
            tiles += [(rec(A), f"{nick(g['away'])} record"), (rec(Hm), f"{nick(g['home'])} record")]
            if line and len(tiles) < 3:
                tiles.append((line, "Line"))
            ttl = f"{nick(g['away'])} vs. {nick(g['home'])}, {long_date(g['date'])}: Kickoff Time, TV Channel, Prediction, and Odds | Fumbull"
            desc = (f"{A['name']} ({rec(A)}) at {Hm['name']} ({rec(Hm)}), NFL week {wk}, {ko_text(g.get('ko')) or nice(g['date'])}"
                    + (f" on {tv[g['gid']]}" if g["gid"] in tv else "") + ". "
                    + (f"Fumbull picks the {tname(pk['pick'])} by {abs(pk['pred']):.1f}. " if pk else "")
                    + "Team stats, head-to-head history, and fantasy start/sit for both sides.")
            sub = f"{stadium} · {nice(g['date'])}" if stadium else nice(g["date"])
            h1 = f"{e(A['name'])} at {e(Hm['name'])}"
            cta = '<a class="btn" href="/#picks">All of this week\'s picks</a>'
            parts.append(info_card(g, line))
            # team comparison
            def ppg_t(t):
                return t["pf"] / max(1, t["gp"]), t["pa"] / max(1, t["gp"])
            ap, aa = ppg_t(A)
            hp, ha = ppg_t(Hm)
            rows = [f'<tr><td class="l">Record</td><td>{rec(A)}</td><td>{rec(Hm)}</td></tr>',
                    f'<tr><td class="l">Points scored per game</td><td>{ap:.1f}</td><td>{hp:.1f}</td></tr>',
                    f'<tr><td class="l">Points allowed per game</td><td>{aa:.1f}</td><td>{ha:.1f}</td></tr>',
                    f'<tr><td class="l">Offense EPA per play (rank)</td><td>{A["offEpa"]:+.3f} ({A["offEpaRank"]})</td><td>{Hm["offEpa"]:+.3f} ({Hm["offEpaRank"]})</td></tr>',
                    f'<tr><td class="l">Defense EPA per play (rank)</td><td>{A["defEpa"]:+.3f} ({A["defEpaRank"]})</td><td>{Hm["defEpa"]:+.3f} ({Hm["defEpaRank"]})</td></tr>',
                    f'<tr><td class="l">Yards per game</td><td>{A["ypg"]:.1f}</td><td>{Hm["ypg"]:.1f}</td></tr>']
            parts.append(f'<div class="card"><h2>Team comparison</h2>{table(["", e(nick(g["away"])), e(nick(g["home"]))], rows)}'
                         '<p class="mute small">EPA per play: expected points added. Defense: lower is better. Ranks are out of 32.</p></div>')
            h2 = H2H.get(g["gid"])
            if h2 and h2.get("n"):
                r = h2["rec"]
                hrow = [f'<tr><td class="l">{x[0]}</td><td class="l">{RD.get(x[1], "Week " + str(x[2]))}</td><td class="l">{e(x[3])} at {e(x[4])}</td><td>{x[5]}-{x[6]}</td></tr>' for x in h2.get("last", [])]
                parts.append(f'<div class="card"><h2>Head-to-head since {h2.get("first", 1999)}</h2><p>{e(nick(g["away"]))} {r.get(g["away"], 0)}, {e(nick(g["home"]))} {r.get(g["home"], 0)}'
                             f'{", " + str(r["tie"]) + " tie" + ("s" if r["tie"] != 1 else "") if r.get("tie") else ""} in {h2["n"]} meetings.</p>'
                             f'{table(["Season", "Game", "Matchup", "Score"], hrow, 3)}<p class="mt"><a href="/#h2h-{e(g["away"])}-{e(g["home"])}">Full series history</a></p></div>')
            if wk == nxt:
                kp = []
                for tid in (g["away"], g["home"]):
                    side = sorted((p for p in F if p["team"] == tid and p.get("rk")), key=lambda p: -p["pj"]["pts"])[:4]
                    for p in side:
                        v, cls = verdict(p)
                        kp.append(f'<tr><td class="l">{sslink(p)}</td><td class="l">{e(p["pos"])}, {e(tid)}</td><td>{p["pj"]["pts"]:.1f}</td><td class="l"><span class="{cls}">{e(v)}</span></td></tr>')
                if kp:
                    parts.append(f'<div class="card"><h2>Key fantasy players</h2>{table(["Player", "Pos", "Projected PPR", "Call"], kp, 2)}'
                                 '<p class="mute small">Projections: half recent form, half season average, adjusted for the opponent. <a href="/start-sit/">All start/sit calls</a>.</p></div>')
        img = path + "card.png"
        has = card(WEB / img.strip("/"), f"Week {wk} · {nice(g['date'])}", title_teams if not g["done"] else f"{nick(g['away'])} {g['as']}, {nick(g['home'])} {g['hs']}", sub, tiles, teams=(g["away"], g["home"]))
        g["img"] = img if has else None
        # upcoming weeks have no scores page yet (build_seo makes one through next week), so those link to /scores/
        wk_path = f"/scores/week-{wk}/" if (WEB / f"scores/week-{wk}/index.html").exists() else "/scores/"
        cta += (f' <a class="btn ghost" href="/team/{g["away"].lower()}/schedule/">{e(nick(g["away"]))} schedule</a>'
                f' <a class="btn ghost" href="/team/{g["home"].lower()}/schedule/">{e(nick(g["home"]))} schedule</a>'
                f' <a class="btn ghost" href="/schedule/week-{wk}/">Week {wk} schedule</a>')
        body = (hero(h1, lead, (f"Week {wk} scores", wk_path), ink=True, acts=cta)
                + f'<section class="sec"><div class="wrap stack">{"".join(parts)}'
                + '<aside class="disclaimer" role="note"><b>Just for fun, not betting advice.</b> Fumbull\'s picks come from a simple public rating model. Gambling problem? Call <a href="tel:18006973738">1-800-MY-RESET</a>.</aside>'
                + '</div></section>')
        ev = {"@context": "https://schema.org", **event_ld(g, T, tv.get(g["gid"]), stadium, desc), **({"image": SITE + g["img"]} if g["img"] else {})}
        write(path, page(ttl, desc, path, body, [ev, crumbs(("Scores", "/scores/"), (f"Week {wk}", wk_path), (title_teams, path))], image=g["img"]))
        urls.append((path, "daily" if wk in (last, nxt) else "monthly" if g["done"] else "weekly"))

    # ---------- start/sit ----------
    hub_cards = []
    for pos in FPOS:
        rows = []
        for p in ranked[pos][:PAGES[pos]]:
            v, cls = verdict(p)
            pj = p["pj"]
            g = pj["g"]
            rows.append(f'<tr><td class="l">{p["rk"]}</td><td class="l">{sslink(p)}</td><td class="l">{e(p["team"])}</td><td class="l">{"vs" if g["home"] else "@"} {e(g["opp"])}</td>'
                        f'<td><b>{pj["pts"]:.1f}</b></td><td class="l"><span class="{cls}">{e(v)}</span></td></tr>')
        hub_cards.append(f'<div class="card"><h2 id="{pos.lower()}">{pos} rankings, week {nxt}</h2>{table(["#", "Player", "Team", "Opp", "Proj PPR", "Call"], rows, 4)}</div>')
    hub_img = "/start-sit/card.png"
    top = {pos: ranked[pos][0] for pos in FPOS if ranked[pos]}
    has_hub = card(WEB / hub_img.strip("/"), f"{season} · Week {nxt}", f"Week {nxt} start or sit: every QB, RB, WR, and TE", "Projections and start, flex, or sit calls",
                   [(f"{top[p]['pj']['pts']:.1f}", f"Top {p}: {top[p]['name']}") for p in ("QB", "RB", "WR") if p in top])
    write("/start-sit/", page(f"Week {nxt} Fantasy Rankings {season}: Start or Sit Every QB, RB, WR, and TE | Fumbull",
                              f"Week {nxt} fantasy football rankings and start/sit calls for {season}: projected PPR points for every QB, RB, WR, and TE, with matchups and injury news.",
                              "/start-sit/",
                              hero(f"Week {nxt} start or sit", f"Projected PPR points for week {nxt}, with a start, flex, or sit call for a 12-team, 1QB league. Pick a player for the reasons.", ink=True,
                                   acts='<a class="btn ghost" href="#qb">QB</a> <a class="btn ghost" href="#rb">RB</a> <a class="btn ghost" href="#wr">WR</a> <a class="btn ghost" href="#te">TE</a> <a class="btn" href="/#fantasy">Start or sit with your own lineup</a>')
                              + f'<section class="sec"><div class="wrap stack">{"".join(hub_cards)}'
                              + '<aside class="disclaimer" role="note"><b>Advice, not a guarantee.</b> Projections come from a simple formula: half recent form, half season average, adjusted for the opponent. Check injury news before kickoff.</aside></div></section>',
                              [crumbs(("Start or sit", "/start-sit/"))], image=hub_img if has_hub else None))
    urls.append(("/start-sit/", "daily"))

    for pos in FPOS:
        for p in (x for x in F if x["pos"] == pos and x.get("ss")):
            pj, g = p["pj"], p["pj"].get("g")
            v, cls = verdict(p)
            log = [f'<tr><td class="l">{w["wk"]}</td><td class="l">{e(w["opp"])}</td><td class="l">{e(line_txt(pos, w))}</td><td><b>{w["ppr"]:.1f}</b></td></tr>' for w in reversed(p["wk"][-5:])]
            path = f"/start-sit/{p['slug']}/"
            title = f"Should I Start {p['name']} in Week {nxt}? {pos} Start/Sit {season} | Fumbull"
            acts = f'<a class="btn" href="/#p-{e(p["id"])}">Open {e(p["name"])} in Fumbull</a> <a class="btn ghost" href="/start-sit/#{pos.lower()}">All {pos} rankings</a>'
            log_card = f'<div class="card"><h2>Last {len(log)} games</h2>{table(["Week", "Opp", "Line", "PPR"], log, 3)}</div>'
            if not p.get("rk"):  # on bye, or hasn't played lately: no projection or ranking this week
                why = (f"{e(tname(p['team']))} don't play in week {nxt}, so {e(p['name'])} has no projection." if pj.get("bye") else
                       f"{e(p['name'])} last played in week {p['wk'][-1]['wk']}, so Fumbull has no projection for week {nxt}.")
                if pj.get("bye") and p["team"] in T:
                    why = "The " + why
                desc = f"{v}: {p['name']} ({pos}, {p['team']}) has no projection for week {nxt}. {ppg(p):.1f} PPR points a game in {season}, with recent games and other {pos}s to start."
                body = (hero(f"Should I start {e(p['name'])} in week {nxt}?", f"<b>{e(v)}.</b> {pos}, {tlink(p['team'])}.", ("Week " + str(nxt) + " start or sit", "/start-sit/"), acts=acts)
                        + '<section class="sec"><div class="wrap stack">'
                        + f'<div class="card"><h2>Why</h2><ul class="why"><li>{why}</li><li>Season average: {ppg(p):.1f} PPR points a game in {len(p["wk"])} game{"s" if len(p["wk"]) != 1 else ""}.</li></ul></div>'
                        + log_card + '</div></section>')
                write(path, page(title, desc, path, body, [crumbs(("Start or sit", "/start-sit/"), (p["name"], path))]))
                urls.append((path, "daily"))
                continue
            opp = T[g["opp"]]
            ar = allowed_rank(g["opp"], pos)
            ease = "one of the toughest" if ar <= 6 else "a tough" if ar <= 12 else "an average" if ar <= 20 else "a friendly" if ar <= 26 else "one of the friendliest"
            gm = next((x for x in games.values() if x["gid"] == g["gid"]), None)
            mlink = f'<a href="{gm["path"]}">{e(opp["name"])}</a>' if gm else e(opp["name"])
            why = [f"Fumbull projects {e(p['name'])} for <b>{pj['pts']:.1f} PPR points</b> against the {mlink} in week {nxt}, {ordinal(p['rk'])} among quarterbacks." if pos == "QB" else
                   f"Fumbull projects {e(p['name'])} for <b>{pj['pts']:.1f} PPR points</b> against the {mlink} in week {nxt}, {ordinal(p['rk'])} among {pos}s."]
            why.append(f"He's averaging {ppg(p):.1f} points a game this season and {last4(p):.1f} over his last {min(4, len(p['wk']))} games.")
            why.append(f"The {e(opp['name'])} allow {opp['allowed'][pos]:.1f} points a game to {pos}s, {ease} matchup ({ordinal(33 - ar)} easiest of 32).")
            if pj.get("st"):
                why.append(f"Injury: listed as <b>{e(pj['st'])}</b>{' (' + e(p['inj'].get('injury', '')) + ')' if p['inj'].get('injury') else ''}.")
            elif (p.get("inj") or {}).get("practice"):
                why.append(f"Practice report: {e(p['inj']['practice'].lower())}{' (' + e(p['inj'].get('injury', '')) + ')' if p['inj'].get('injury') else ''}.")
            # close calls: the players ranked just above and below
            rs = ranked[pos]
            near = [x for x in rs[max(0, p["rk"] - 3):p["rk"] + 2] if x is not p]
            nrow = [f'<tr><td class="l">{x["rk"]}</td><td class="l">{sslink(x)}</td><td class="l">{"vs" if x["pj"]["g"]["home"] else "@"} {e(x["pj"]["g"]["opp"])}</td><td>{x["pj"]["pts"]:.1f}</td></tr>'
                    for x in near]
            desc = (f"{v.split(':')[0]}: Fumbull projects {p['name']} ({pos}, {p['team']}) for {pj['pts']:.1f} PPR points vs {opp['name']} in week {nxt}, "
                    f"{ordinal(p['rk'])} at the position. Matchup, recent games, and injury news.")
            body = (hero(f"Should I start {e(p['name'])} in week {nxt}?", f"<b>{e(v)}.</b> {pos}, {tlink(p['team'])}, {'vs' if g['home'] else 'at'} the {e(opp['name'])}.",
                         ("Week " + str(nxt) + " start or sit", "/start-sit/"), acts=acts)
                    + '<section class="sec"><div class="wrap stack">'
                    + f'<div class="card"><h2>Why</h2><ul class="why">{"".join(f"<li>{x}</li>" for x in why)}</ul></div>'
                    + f'<div class="card"><h2>Close calls at {pos}</h2>{table(["#", "Player", "Opp", "Proj PPR"], nrow, 3)}</div>'
                    + log_card
                    + '<aside class="disclaimer" role="note"><b>Advice, not a guarantee.</b> Projections come from a simple formula. Check injury news before kickoff.</aside>'
                    + '</div></section>')
            img = (gm or {}).get("img")
            write(path, page(title, desc, path, body, [crumbs(("Start or sit", "/start-sit/"), (p["name"], path))], image=img))
            urls.append((path, "daily"))

    # ---------- compare ----------
    hub, pairs, others = [], {}, defaultdict(list)  # others: player id -> [(the other player, page)], best first
    for pos in FPOS:
        at_pos = sorted((p for p in F if p["pos"] == pos and p.get("slug")), key=lambda p: -p["tot"])
        top_ids = {p["id"] for p in at_pos[:PAIRS[pos]]}
        pairs[pos] = []
        for a, b in combinations(at_pos, 2):
            x, y = sorted((a, b), key=lambda p: p["slug"])
            sl = f"{x['slug']}-vs-{y['slug']}"
            if (a["id"] in top_ids and b["id"] in top_ids) or sl in kept["compare"]:
                path = f"/compare/{sl}/"
                pairs[pos].append((x, y, path))
                others[a["id"]].append((b, path))
                others[b["id"]].append((a, path))

    def related(p, skip=None, n=8):
        """Links to a player's start/sit page and comparisons, for his own page and his comparison pages."""
        li = [f'<li><a href="/start-sit/{p["slug"]}/">Should I start {e(p["name"])} in week {nxt}?</a></li>'] if p.get("ss") and not skip else []
        o = [x for x in others[p["id"]] if x[1] != skip]
        li += [f'<li><a href="{path}">{e(p["name"])} vs {e(q["name"])}</a></li>' for q, path in (o[:n] if skip else o)]
        return f'<ul class="plist">{"".join(li)}</ul>' if li else ""

    for pos in FPOS:
        items = []
        for a, b, path in pairs[pos]:
            rows = []

            def row(label, va, vb, fmt="{:,.0f}", high=True):
                ba = "<b>" if (va > vb) == high and va != vb else ""
                bb = "<b>" if (vb > va) == high and va != vb else ""
                rows.append(f'<tr><td class="l">{label}</td><td>{ba}{fmt.format(va)}{"</b>" if ba else ""}</td><td>{bb}{fmt.format(vb)}{"</b>" if bb else ""}</td></tr>')
            row("PPR points per game", ppg(a), ppg(b), "{:.1f}")
            row("PPR points", a["tot"], b["tot"], "{:.1f}")
            row(f"Last {min(4, len(a['wk']), len(b['wk']))} games, per game", last4(a), last4(b), "{:.1f}")
            row("Games", len(a["wk"]), len(b["wk"]))
            for lab, k in STATS[pos]:
                row(lab, sum(w.get(k) or 0 for w in a["wk"]), sum(w.get(k) or 0 for w in b["wk"]), high=k != "int")
            pa, pb = a["pj"], b["pj"]
            better = a if ppg(a) >= ppg(b) else b
            other = b if better is a else a
            lead = (f"{plink(better)} has been the better fantasy {pos} in {season}, averaging {ppg(better):.1f} PPR points a game to {ppg(other):.1f} for {plink(other)}.")
            pj_txt = ""
            if bool(pa.get("pts")) != bool(pb.get("pts")):
                hi, lo = (a, b) if pa.get("pts") else (b, a)
                pj_txt = f" For week {nxt}, Fumbull projects {e(hi['name'])} for {hi['pj']['pts']:.1f}, while {e(lo['name'])} has no projection, so start {e(hi['name'])}."
            elif pa.get("pts"):
                hi = a if pa.get("pts", 0) >= pb.get("pts", 0) else b
                lo = b if hi is a else a
                opp_t = lambda x: f"{'vs' if x['pj']['g']['home'] else 'at'} {x['pj']['g']['opp']}" if x["pj"].get("g") else "bye"
                pj_txt = (f" For week {nxt}, Fumbull projects {e(hi['name'])} ({opp_t(hi)}) for {hi['pj'].get('pts', 0):.1f} and {e(lo['name'])} ({opp_t(lo)}) for {lo['pj'].get('pts', 0):.1f}, "
                          f"so start {e(hi['name'])} if you have to pick one.")
            # week by week: both players' PPR points, and who won the weeks they both played
            wa, wb = {w["wk"]: w for w in a["wk"]}, {w["wk"]: w for w in b["wk"]}
            both = [w for w in wa if w in wb]
            na, nb = sum(wa[w]["ppr"] > wb[w]["ppr"] for w in both), sum(wb[w]["ppr"] > wa[w]["ppr"] for w in both)

            def cell(w, o):
                if not w:
                    return '<td class="mute">–</td>'
                t = f'{w["ppr"]:.1f}'
                return f'<td>{f"<b>{t}</b>" if o and w["ppr"] > o["ppr"] else t} <span class="mute">{e(w["opp"])}</span></td>'
            wrows = [f'<tr><td class="l">{w}</td>{cell(wa.get(w), wb.get(w))}{cell(wb.get(w), wa.get(w))}</tr>' for w in sorted(wa.keys() | wb.keys())]
            hi_n, lo_n, ahead = (na, nb, a) if na >= nb else (nb, na, b)
            split = (f"{e(a['name'])} and {e(b['name'])} haven't played in the same week yet." if not both else
                     f"They've each won {na} of the {len(both)} weeks they both played." if na == nb else
                     f"{e(ahead['name'])} scored more in {hi_n} of the {len(both)} week{'s' if len(both) != 1 else ''} they both played.")
            weekly = (f'<div class="card"><h2>PPR points by week</h2><p>{split}</p>{table(["Week", plink(a), plink(b)], wrows)}'
                      '<p class="mute small">The higher score is bold. The opponent is beside each score.</p></div>')
            more = "".join(f'<div class="card"><h2>More {e(x["name"])} comparisons</h2>{r}</div>' for x in (a, b) if (r := related(x, path)))
            title = f"{a['name']} vs {b['name']}: Stats and Fantasy Comparison {season} | Fumbull"
            desc = (f"{a['name']} vs {b['name']} in {season}: PPR points per game {ppg(a):.1f} vs {ppg(b):.1f}, season stats side by side, and Fumbull's week {nxt} start/sit pick.")
            img = path + "card.png"
            has = card(WEB / img.strip("/"), f"{pos} comparison · {season}", f"{a['name']} vs {b['name']}", f"{a['team']} vs {b['team']} · who's the better fantasy {pos}?", teams=(a["team"], b["team"]))
            body = (hero(f"{e(a['name'])} vs {e(b['name'])}", f"{pos}s, {tlink(a['team'])} and {tlink(b['team'])}. {season} season through week {last}.", ("All comparisons", "/compare/"),
                         acts='<a class="btn" href="/#compare">Compare any two players</a>')
                    + f'<section class="sec"><div class="wrap stack"><p class="lead">{lead}{pj_txt}</p>'
                    + f'<div class="card"><h2>{season} side by side</h2>{table(["", plink(a), plink(b)], rows)}<p class="mute small">Bold is better. Fewer interceptions is better.</p></div>'
                    + weekly
                    + f'<p><a href="/player/{a["slug"]}/">{e(a["name"])} stats</a> · <a href="/player/{b["slug"]}/">{e(b["name"])} stats</a>'
                    + "".join(f' · <a href="/start-sit/{x["slug"]}/">Start {e(x["name"])}?</a>' for x in (a, b) if x.get("ss")) + "</p>"
                    + more
                    + '</div></section>')
            write(path, page(title, desc, path, body, [crumbs(("Compare", "/compare/"), (f"{a['name']} vs {b['name']}", path))], image=img if has else None))
            urls.append((path, "weekly"))
            items.append(f'<li><a href="{path}">{e(a["name"])} vs {e(b["name"])}</a></li>')
        if items:
            hub.append(f'<div class="card"><h2>{pos}</h2><ul class="plist">{"".join(items)}</ul></div>')
    write("/compare/", page(f"NFL Player Comparisons {season}: QB, RB, WR, and TE | Fumbull",
                            f"Head-to-head {season} comparisons of the top fantasy quarterbacks, running backs, wide receivers, and tight ends: points per game, season stats, and who to start.",
                            "/compare/", hero(f"Player comparisons, {season}", "The top fantasy players at each position, side by side. For any other pair, use Compare in the app.", ink=True,
                                              acts='<a class="btn" href="/#compare">Compare any two players</a>')
                            + f'<section class="sec"><div class="wrap"><div class="grid-dir">{"".join(hub)}</div></div></section>',
                            [crumbs(("Compare", "/compare/"))]))
    urls.append(("/compare/", "weekly"))

    # player pages were written first with a marker where these links go
    pages = {p["slug"]: p for p in F if p.get("slug")}
    for p in players:
        f = WEB / "player" / p["slug"] / "index.html"
        r = related(pages[p["slug"]]) if p["slug"] in pages else ""
        f.write_text(f.read_text().replace(f"  {RELATED}\n", f'  <div class="card"><h2>Start or sit, and comparisons</h2>{r}</div>\n' if r else "", 1))
    return urls, {gid: g for gid, g in games.items()}


def ordinal(n):
    return f"{n}{'th' if 10 <= n % 100 <= 20 else {1: 'st', 2: 'nd', 3: 'rd'}.get(n % 10, 'th')}"

