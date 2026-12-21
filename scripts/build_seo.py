"""Search-friendly pages for the app's tools, called by build_pages.py (which owns the sitemap).

The app keeps its tools behind #hash links, which search engines don't index. These plain
HTML pages give Google something to rank for the questions people actually search, and each
one links into the matching app view for sorting, filters, and charts:

  /stats/ and /stats/<stat>/          season leaderboards (top 50) for the main stats
  /fantasy/rankings/[<pos>/]          season fantasy points by position, PPR, half, and standard
  /standings/                         division standings
  /scores/ and /scores/week-<n>/      results by week with each side's top fantasy scorer
  /picks/                             this week's Fumbull picks and the season record
  /history/ and /history/<year>/      past seasons since 1999: standings, playoffs, leaders

build(...) writes the pages and returns their (path, changefreq) for the sitemap.
"""
import json
import shutil
from collections import defaultdict

from build_pages import DATA, SITE, WEB, agg, e, load, page, show, slugify, tmb
from ogcard import card


def img(path, kicker, title, sub="", tiles=(), teams=()):
    """Draw the page's share card at <path>card.png; returns its site path, or None without Pillow."""
    return path + "card.png" if card(WEB / (path.strip("/") + "/card.png"), kicker, title, sub, tiles, teams=teams) else None

# The leaderboards worth a page of their own, in hub order. Rate stats need a minimum
# denominator (40% of the leader's volume) so a one-catch player doesn't top yards per catch.
LEADERS = [
    ("Passing", ["passing_yards", "passing_tds", "passing_interceptions", "completions", "cmp_pct", "ypa", "epa_db", "sacks_suffered"]),
    ("Rushing", ["rushing_yards", "rushing_tds", "carries", "ypc", "rushing_first_downs"]),
    ("Receiving", ["receiving_yards", "receptions", "receiving_tds", "targets", "ypr", "receiving_yards_after_catch"]),
    ("Defense", ["tackles", "def_sacks", "def_interceptions", "def_tackles_for_loss", "def_qb_hits", "def_pass_defended", "def_fumbles_forced"]),
    ("Kicking and returns", ["fg_made", "fg_pct", "fg_long", "pt_avg", "kickoff_return_yards", "punt_return_yards"]),
    ("Fantasy", ["fantasy_points_ppr", "half", "fantasy_points"]),
]
# Search-style names and URLs where the app's short label doesn't make a good page name.
NAMES = {"cmp_pct": "Completion percentage", "fg_pct": "Field goal percentage", "fg_made": "Field goals made", "fg_long": "Longest field goal",
         "pt_avg": "Punting average", "sacks_suffered": "Times sacked", "fantasy_points_ppr": "PPR fantasy points", "half": "Half PPR fantasy points",
         "fantasy_points": "Standard fantasy points", "tackles": "Tackles", "receptions": "Receptions", "epa_db": "EPA per dropback"}
FPOS = [("qb", "QB", "quarterback"), ("rb", "RB", "running back"), ("wr", "WR", "wide receiver"), ("te", "TE", "tight end"), ("k", "K", "kicker")]
RD = {"WC": "Wild card", "DIV": "Divisional", "CON": "Conference championship", "SB": "Super Bowl"}


LEFT = {"#", "Player", "Pos", "Team", "Date", "Matchup", "Pick", "Top scorers", "Playoffs", "Round", "Week", ""}


def table(head, rows):
    th = "".join(f'<th{' class="l"' if h in LEFT else ''}>{h}</th>' for h in head)
    return f'<div class="scroll"><table><thead><tr>{th}</tr></thead><tbody>{"".join(rows)}</tbody></table></div>'


def write(path, html):
    d = WEB / path.strip("/")
    d.mkdir(parents=True, exist_ok=True)
    (d / "index.html").write_text(html)


def crumbs(*items):
    return {"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
        {"@type": "ListItem", "position": i + 1, "name": n, "item": SITE + u} for i, (n, u) in enumerate(items)]}


def hero(h1, p, crumb=None, ink=False, acts=""):
    c = f'<a class="crumb" href="{crumb[1]}">← {e(crumb[0])}</a>\n  ' if crumb else ""
    return f'<section class="hero{" ink" if ink else ""}"><div class="wrap">\n  {c}<h1>{h1}</h1><p>{p}</p>{f"<p class=\"mt\">{acts}</p>" if acts else ""}\n</div></section>'


def build(players, teams, meta, stat_by_key, T):
    season, last, nxt = meta["season"], meta["lastWeek"], meta.get("nextWeek")
    for d in ("stats", "fantasy", "standings", "scores", "picks", "history"):
        if (WEB / d).exists():
            shutil.rmtree(WEB / d)
    urls = []
    plink = lambda p: f'<a href="/player/{p["slug"]}/">{e(p["name"])}</a>'
    tname = lambda tid: T[tid]["name"] if tid in T else tid
    tlink = lambda tid: f'<a href="/team/{tid.lower()}/">{tmb(tid)}{e(tname(tid))}</a>' if tid in T else e(tid)
    vals = [[v for _, _, v in p["wk"]] for p in players]
    thru = f"through week {last}"

    # ---------- stat leaderboards ----------
    hub = []
    for group, ks in LEADERS:
        items = []
        for k in ks:
            s = stat_by_key.get(k)
            if not s:
                continue
            name = NAMES.get(k, s["l"])
            slug = slugify(name)
            rows = []
            for p, vs in zip(players, vals):
                x = agg(vs, s)
                if x is None or x == 0:
                    continue
                dn = sum(sum((v.get(t) or 0) * c for t, c in s["dn"]) for v in vs) if s.get("dn") else None
                rows.append((x, dn, p, len(vs)))
            if not rows:
                continue
            note = ""
            if s.get("dn"):
                floor = 0.4 * max(r[1] for r in rows)
                rows = [r for r in rows if r[1] >= floor]
                unit = " + ".join(stat_by_key[t]["l"].lower() if t in stat_by_key else t for t, _ in s["dn"])
                note = f" Minimum {floor:.0f} {e(unit)} to qualify."
            low = k in ("passing_interceptions", "sacks_suffered")
            rows.sort(key=lambda r: -r[0])
            rows = rows[:50]
            label = name
            lw = " ".join(w if any(c.isupper() for c in w[1:]) else w.lower() for w in label.split())
            tcase = " ".join(w if w.isupper() else w.capitalize() if w not in ("per", "for", "of", "after") else w for w in label.split())
            lead = rows[0]
            tr = [f'<tr><td class="l">{i + 1}</td><td class="l">{plink(p)}</td><td class="l">{e(p["pos"] or "")}</td><td class="l">{tlink(p["team"])}</td><td>{g}</td>'
                  f'{f"<td>{show(stat_by_key[s["dn"][0][0]], dn) if s["dn"][0][0] in stat_by_key else round(dn)}</td>" if s.get("dn") else ""}<td><b>{e(show(s, x))}</b></td></tr>'
                  for i, (x, dn, p, g) in enumerate(rows)]
            head = ["#", "Player", "Pos", "Team", "G"] + ([e(stat_by_key[s["dn"][0][0]]["l"])] if s.get("dn") and s["dn"][0][0] in stat_by_key else (["Volume"] if s.get("dn") else [])) + [e(label)]
            title = f"NFL {tcase} Leaders {season} | Fumbull"
            desc = (f"{lead[2]['name']} leads the NFL in {lw} in {season} with {show(s, lead[0])}. "
                    f"Top 50 {lw} leaders {thru}, with team and games played. Free on Fumbull.")
            body = (hero(f"{e(label)} leaders, {season}", f"Top 50 NFL players by {e(lw)}, {thru}.{note}" + (" Most is listed first." if low else ""),
                         ("All stat leaders", "/stats/"), acts='<a class="btn" href="/#stats">Sort and filter every stat in Fumbull</a>')
                    + f'<section class="sec"><div class="wrap stack"><p class="lead">{plink(lead[2])} of the {tlink(lead[2]["team"])} leads the league in {e(lw)} with {e(show(s, lead[0]))}'
                    + (f', ahead of {plink(rows[1][2])} ({e(show(s, rows[1][0]))})' if len(rows) > 1 else "") + ".</p>"
                    + f'<div class="card">{table(head, tr)}</div></div></section>')
            im = img(f"/stats/{slug}/", f"{season} · through week {last}", f"{label} leaders", "Top 50 on Fumbull",
                     [(show(s, x), p["name"]) for x, _, p, _ in rows[:3]])
            write(f"/stats/{slug}/", page(title, desc, f"/stats/{slug}/", body, [crumbs(("Stat leaders", "/stats/"), (label, f"/stats/{slug}/"))], image=im))
            urls.append((f"/stats/{slug}/", "daily"))
            items.append(f'<li><a href="/stats/{slug}/">{e(label)}</a> <span class="mute">{e(lead[2]["name"])}, {e(show(s, lead[0]))}</span></li>')
        if items:
            hub.append(f'<div class="card"><h2>{e(group)}</h2><ul class="plist">{"".join(items)}</ul></div>')
    write("/stats/", page(f"NFL Stat Leaders {season}: Passing, Rushing, Receiving, Defense | Fumbull",
                          f"{season} NFL stat leaders {thru}: passing, rushing, receiving, defense, kicking, and fantasy points, top 50 for each stat. Free on Fumbull.",
                          "/stats/", hero(f"NFL stat leaders, {season}", f"Who leads the league in each stat, {thru}. Pick a stat for its top 50.", ink=True,
                                          acts='<a class="btn" href="/#stats">All 150 stats with filters</a> <a class="btn ghost" href="/fantasy/rankings/">Fantasy rankings</a>')
                          + f'<section class="sec"><div class="wrap"><div class="grid-dir">{"".join(hub)}</div></div></section>',
                          [crumbs(("Stat leaders", "/stats/"))], image=img("/stats/", f"{season} · through week {last}", "NFL stat leaders", "Passing, rushing, receiving, defense, kicking, and fantasy")))
    urls.append(("/stats/", "daily"))

    # ---------- fantasy rankings ----------
    fk = [stat_by_key[k] for k in ("fantasy_points_ppr", "half", "fantasy_points") if k in stat_by_key]
    if len(fk) == 3:
        ppr, half, std = fk
        fr = []
        for p, vs in zip(players, vals):
            if p["grp"] in ("QB", "RB", "WR", "TE", "K"):
                x = agg(vs, ppr) or 0
                if x > 0:
                    fr.append((x, agg(vs, half) or 0, agg(vs, std) or 0, p, len(vs)))
        fr.sort(key=lambda r: -r[0])
        have = {r[3]["grp"] for r in fr}  # kickers can have no fantasy points in the data: no page, so no tab either
        tabs = '<a class="btn" href="/fantasy/rankings/">All</a> ' + " ".join(f'<a class="btn ghost" href="/fantasy/rankings/{s}/">{P}</a>' for s, P, _ in FPOS if P in have)

        def rank_page(rows, path, h1, title, desc, crumb_name, n):
            tr = [f'<tr><td class="l">{i + 1}</td><td class="l">{plink(p)}</td><td class="l">{e(p["pos"] or "")}</td><td class="l">{tlink(p["team"])}</td><td>{g}</td>'
                  f'<td><b>{a:.1f}</b></td><td>{a / g:.1f}</td><td>{b:.1f}</td><td>{c:.1f}</td></tr>' for i, (a, b, c, p, g) in enumerate(rows[:n])]
            lead = rows[0]
            body = (hero(h1, f"Season fantasy points {thru}, ranked by PPR. Half PPR and standard scoring alongside.", ("Fantasy rankings", "/fantasy/rankings/") if crumb_name else None,
                         acts=tabs + ' <a class="btn ghost" href="/#fantasy">Start or sit, waivers, and projections</a>')
                    + f'<section class="sec"><div class="wrap stack"><p class="lead">{plink(lead[3])} leads {"this group" if crumb_name else "all players"} with {lead[0]:.1f} PPR points ({lead[0] / lead[4]:.1f} a game). '
                    f'For next week\'s projections, start or sit calls, and waiver risers, <a href="/#fantasy">open the Fantasy hub</a>.</p>'
                    + f'<div class="card">{table(["#", "Player", "Pos", "Team", "G", "PPR", "PPR/G", "Half", "Std"], tr)}</div>'
                    + '<aside class="disclaimer" role="note"><b>Season totals, not projections.</b> Rankings are points scored so far this season.</aside></div></section>')
            cr = [("Fantasy rankings", "/fantasy/rankings/")] + ([(crumb_name, path)] if crumb_name else [])
            im = img(path, f"{season} · through week {last}", h1.replace(f", {season}", ""), "Season PPR points", [(f"{a:.1f}", p["name"]) for a, _, _, p, _ in rows[:3]])
            write(path, page(title, desc, path, body, [crumbs(*cr)], image=im))
            urls.append((path, "daily"))

        rank_page(fr, "/fantasy/rankings/", f"Fantasy football rankings, {season}",
                  f"Fantasy Football Rankings {season}: PPR, Half PPR, Standard | Fumbull",
                  f"{season} fantasy football rankings {thru}: the top 200 players by PPR points, with half PPR, standard, and points per game. Free on Fumbull.", None, 200)
        for s, P, word in FPOS:
            rows = [r for r in fr if r[3]["grp"] == P]
            if rows:
                rank_page(rows, f"/fantasy/rankings/{s}/", f"Fantasy {P} rankings, {season}",
                          f"Fantasy Football {P} Rankings {season}: PPR and Standard | Fumbull",
                          f"{season} fantasy {word} rankings {thru}: every {word} by PPR, half PPR, and standard points, plus points per game. Free on Fumbull.", P, 60 if P != "K" else 32)

    # ---------- standings ----------
    def win_pct(t):
        g = t["w"] + t["l"] + t["t"]
        return (t["w"] + 0.5 * t["t"]) / g if g else 0
    rec = lambda t: f"{t['w']}-{t['l']}{'-' + str(t['t']) if t['t'] else ''}"
    divs = defaultdict(list)
    for t in teams:
        divs[(t["conf"], t["div"])].append(t)
    cards = []
    for (cf, dv), ts in sorted(divs.items()):
        ts.sort(key=lambda t: (-win_pct(t), -(t["pf"] - t["pa"])))
        tr = [f'<tr><td class="l">{tlink(t["id"])}</td><td>{rec(t)}</td><td>{win_pct(t):.3f}</td><td>{t["pf"]}</td><td>{t["pa"]}</td><td>{t["pf"] - t["pa"]:+d}</td></tr>' for t in ts]
        cards.append(f'<div class="card"><h2>{e(cf)} {e(dv)}</h2>{table(["Team", "W-L", "Pct", "PF", "PA", "Diff"], tr)}</div>')
    best = max(teams, key=lambda t: (win_pct(t), t["pf"] - t["pa"]))
    write("/standings/", page(f"NFL Standings {season}: Every Division | Fumbull",
                              f"{season} NFL standings {thru}: all eight divisions with records, points for and against, and point differential. {best['name']} lead the league at {rec(best)}.",
                              "/standings/", hero(f"NFL standings, {season}", f"All eight divisions, {thru}. Ties in the table are ordered by point differential, not the NFL's tiebreakers.", ink=True,
                                                  acts='<a class="btn" href="/#playoffs">Playoff odds and simulator</a> <a class="btn ghost" href="/#clinch">Clinch tracker</a>')
                              + f'<section class="sec"><div class="wrap"><div class="grid-dir">{"".join(cards)}</div></div></section>',
                              [crumbs(("Standings", "/standings/"))], image=img("/standings/", f"{season} · through week {last}", "NFL standings", "All eight divisions",
                                                                                [(rec(t), t["name"]) for t in sorted(teams, key=lambda t: (-win_pct(t), -(t["pf"] - t["pa"])))[:3]])))
    urls.append(("/standings/", "daily"))

    # ---------- scores by week ----------
    games = {}
    for t in teams:
        for g in t["games"]:
            if g.get("gid") and g["gid"] not in games:
                home = t["id"] if g["home"] else g["opp"]
                away = g["opp"] if g["home"] else t["id"]
                hs, as_ = (g.get("pf"), g.get("pa")) if g["home"] else (g.get("pa"), g.get("pf"))
                games[g["gid"]] = {"gid": g["gid"], "wk": g["wk"], "date": g["date"], "home": home, "away": away, "hs": hs, "as": as_, "done": bool(g.get("res"))}
    top = {}  # (week, team) -> best PPR scorer
    if fk:
        for p, vs in zip(players, vals):
            for (w, _, v) in p["wk"]:
                x = agg([v], fk[0]) or 0
                if x > top.get((w, p["team"]), (0, None))[0]:
                    top[(w, p["team"])] = (x, p)
    by_wk = defaultdict(list)
    for g in games.values():
        by_wk[g["wk"]].append(g)
    weeks = sorted(w for w in by_wk if w <= last or w == nxt)
    wk_items = []
    for w in weeks:
        gs = sorted(by_wk[w], key=lambda g: (g["date"], g["gid"]))
        done = [g for g in gs if g["done"]]
        tr = []
        for g in gs:
            score = f'{g["as"]}-{g["hs"]}' if g["done"] else "–"
            tops = " · ".join(f'{plink(top[(w, s)][1])} {top[(w, s)][0]:.1f}' for s in (g["away"], g["home"]) if (w, s) in top) if g["done"] else ""
            tr.append(f'<tr><td class="l">{e(g["date"])}</td><td class="l"><a href="/matchup/{season}-week-{w}-{g["away"].lower()}-at-{g["home"].lower()}/">{e(tname(g["away"]))} at {e(tname(g["home"]))}</a></td><td><a href="/#g-{g["gid"].replace("_", "-")}">{score}</a></td><td class="l">{tops}</td></tr>')
        path = f"/scores/week-{w}/"
        nav = " ".join(x for x in (f'<a class="btn ghost" href="/scores/week-{w - 1}/">Week {w - 1}</a>' if w - 1 in by_wk and w - 1 in weeks else "",
                                   f'<a class="btn ghost" href="/scores/week-{w + 1}/">Week {w + 1}</a>' if w + 1 in weeks else "") if x)
        upcoming = not done
        title = f"NFL Week {w} {'Schedule' if upcoming else 'Scores'} {season}{'' if upcoming else ': Results and Top Performers'} | Fumbull"
        desc = (f"NFL week {w} {season} schedule: all {len(gs)} games with dates. Fumbull's picks for every game are on the Picks page." if upcoming else
                f"NFL week {w} {season} scores: final results for all {len(done)} games, with each team's top fantasy scorer and a link to every game's play-by-play.")
        body = (hero(f"Week {w} {'schedule' if upcoming else 'scores'}, {season}", f"{len(gs)} games. Click a score for the drive chart, win probability, and box score.", ("All weeks", "/scores/"),
                     acts=nav + (' <a class="btn" href="/picks/">This week\'s picks</a>' if upcoming else "") + (' <a class="btn ghost" href="/#redzone">Red Zone (live)</a>' if w >= last else ""))
                + f'<section class="sec"><div class="wrap stack"><div class="card">{table(["Date", "Matchup", "Score", "Top scorers"] if not upcoming else ["Date", "Matchup", "Score", ""], tr)}</div></div></section>')
        hi = max(done, key=lambda g: g["hs"] + g["as"]) if done else None
        im = img(path, f"{season} · week {w}", f"NFL week {w} {'schedule' if upcoming else 'scores'}", f"{len(gs)} games",
                 [] if upcoming else [(f"{hi['as']}-{hi['hs']}", f"{tname(hi['away']).split()[-1]} at {tname(hi['home']).split()[-1]}, most points")])
        write(path, page(title, desc, path, body, [crumbs(("Scores", "/scores/"), (f"Week {w}", path))], image=im))
        urls.append((path, "daily" if w >= last else "monthly"))
        wk_items.append(f'<li><a href="{path}">Week {w}</a> <span class="mute">{"upcoming" if upcoming else f"{len(done)} games"}</span></li>')
    write("/scores/", page(f"NFL Scores {season}: Every Week | Fumbull", f"{season} NFL scores and results week by week, {thru}, with top fantasy performers and play-by-play for every game.",
                           "/scores/", hero(f"NFL scores, {season}", "Results for every week of the season. During games, watch every live game at once on the Red Zone page.", ink=True,
                                            acts='<a class="btn" href="/#games">Games and live scores</a> <a class="btn ghost" href="/#redzone">Red Zone (live)</a>')
                           + f'<section class="sec"><div class="wrap"><div class="card"><ul class="plist">{"".join(reversed(wk_items))}</ul></div></div></section>',
                           [crumbs(("Scores", "/scores/"))], image=img("/scores/", f"{season} season", "NFL scores, every week", "Results, top performers, and play-by-play")))
    urls.append(("/scores/", "daily"))

    # ---------- picks ----------
    pr = load("predictions.json") if (DATA / "predictions.json").exists() else None
    if pr:
        pg = pr["games"]
        up = sorted([g for g in pg if g["wk"] == nxt], key=lambda g: (g["date"], g["gid"]))
        played = [g for g in pg if g.get("win") is not None]
        su = sum(1 for g in played if g["win"])
        ats = [g for g in played if g.get("atsWin") is not None]
        atsw = sum(1 for g in ats if g["atsWin"])
        tr = []
        for g in up:
            fav = g["pick"]
            margin = abs(g["pred"])
            wp = g["wp"] if fav == g["home"] else 1 - g["wp"]
            tr.append(f'<tr><td class="l">{e(g["date"])}</td><td class="l"><a href="/matchup/{season}-week-{g["wk"]}-{g["away"].lower()}-at-{g["home"].lower()}/">{e(tname(g["away"]))} at {e(tname(g["home"]))}</a></td><td class="l"><b>{e(tname(fav))}</b></td><td>{margin:.1f}</td><td>{wp * 100:.0f}%</td></tr>')
        wk_rows = []
        for w in sorted({g["wk"] for g in played}, reverse=True):
            gw = [g for g in played if g["wk"] == w]
            a = [g for g in gw if g.get("atsWin") is not None]
            wk_rows.append(f'<tr><td class="l">Week {w}</td><td>{sum(g["win"] for g in gw)}-{sum(not g["win"] for g in gw)}</td><td>{sum(g["atsWin"] for g in a)}-{sum(not g["atsWin"] for g in a)}</td></tr>')
        body = (hero(f"NFL week {nxt} picks, {season}", f"Fumbull's pick and predicted margin for every game, from a simple public rating model. Season record: {su}-{len(played) - su} straight up, {atsw}-{len(ats) - atsw} against the spread.", ink=True,
                     acts='<a class="btn" href="/#picks">Picks with past weeks and ratings</a> <a class="btn ghost" href="/how-it-works/">How the picks work</a>')
                + '<section class="sec"><div class="wrap stack">'
                + (f'<div class="card"><h2>Week {nxt} picks</h2>{table(["Date", "Matchup", "Pick", "Margin", "Win chance"], tr)}</div>' if tr else "")
                + f'<div class="card"><h2>Track record</h2>{table(["Week", "Straight up", "Against the spread"], wk_rows)}</div>'
                + '<aside class="disclaimer" role="note"><b>Just for fun, not betting advice.</b> Picks for past weeks are a backtest that only used results known before each game. Bet only if you are of legal age. Gambling problem? Call <a href="tel:18006973738">1-800-MY-RESET</a>.</aside>'
                + '</div></section>')
        write("/picks/", page(f"NFL Week {nxt} Picks {season}: Every Game | Fumbull",
                              f"Fumbull's NFL week {nxt} picks for every game, with predicted margin and win chance. Season record {su}-{len(played) - su} straight up. Free, for fun.",
                              "/picks/", body, [crumbs(("Picks", "/picks/"))],
                              image=img("/picks/", f"{season} · week {nxt}", f"Fumbull's week {nxt} picks", "Every game, with predicted margin and win chance",
                                        [(f"{su}-{len(played) - su}", "Straight up"), (f"{atsw}-{len(ats) - atsw}", "Against the spread")])))
        urls.append(("/picks/", "daily"))

    # ---------- past seasons ----------
    hix = DATA / "history" / "seasons.json"
    if hix.exists():
        hs = json.loads(hix.read_text())
        slug_of = {p["id"]: p["slug"] for p in players}
        hp = lambda pid, name: f'<a href="/player/{slug_of[pid]}/">{e(name)}</a>' if pid in slug_of else f'<a href="/#c-{e(pid)}">{e(name)}</a>'
        LEAD = [("passing_yards", "Passing yards"), ("passing_tds", "Passing TDs"), ("rushing_yards", "Rushing yards"), ("rushing_tds", "Rushing TDs"),
                ("receiving_yards", "Receiving yards"), ("receptions", "Receptions"), ("receiving_tds", "Receiving TDs"), ("def_sacks", "Sacks"),
                ("def_interceptions", "Interceptions"), ("fantasy_points_ppr", "PPR fantasy points")]
        years = []
        for y in range(hs["first"], hs["last"] + 1):
            f = DATA / "history" / f"season-{y}.json"
            if not f.exists():
                continue
            s = json.loads(f.read_text())
            ci = {c: i + 4 for i, c in enumerate(s["cols"])}
            tm = {t["id"]: t for t in s["teams"]}
            hn = lambda tid: e(tm[tid]["name"]) if tid in tm else e(tid)
            champ = next((g for g in s.get("playoffs", []) if g["rd"] == "SB"), None)
            sb = ""
            if champ:
                wn, ln = (champ["h"], champ["a"]) if champ["hs"] > champ["as"] else (champ["a"], champ["h"])
                sb = f'{hn(wn)} beat the {hn(ln)} {max(champ["hs"], champ["as"])}-{min(champ["hs"], champ["as"])} in Super Bowl {_roman(y - 1965)}'
            dv = defaultdict(list)
            for t in s["teams"]:
                dv[t["div"]].append(t)
            stand = "".join(
                f'<div class="card"><h2>{e(d)}</h2>' + table(["Team", "W-L", "PF", "PA", "Playoffs"], [
                    f'<tr><td class="l"><a href="/#ts-{e(t["id"])}-{y}">{e(t["name"])}</a></td><td>{t["w"]}-{t["l"]}{"-" + str(t["t"]) if t["t"] else ""}</td><td>{t["pf"]}</td><td>{t["pa"]}</td><td class="l">{e(t["po"] or "")}</td></tr>'
                    for t in sorted(ts, key=lambda t: (-(t["w"] + 0.5 * t["t"]), -(t["pf"] - t["pa"])))]) + "</div>"
                for d, ts in sorted(dv.items()))
            po = table(["Round", "Matchup", "Score"], [
                f'<tr><td class="l">{RD.get(g["rd"], g["rd"])}</td><td class="l">{hn(g["a"])} at {hn(g["h"])}</td><td>{g["as"]}-{g["hs"]}{" OT" if g.get("ot") else ""}</td></tr>' for g in s.get("playoffs", [])])
            leaders = []
            for k, lab in LEAD:
                if k not in ci:
                    continue
                top10 = sorted((r for r in s["players"] if r[ci[k]]), key=lambda r: -r[ci[k]])[:10]
                if top10:
                    fmt = (lambda v: f"{v:.1f}") if isinstance(top10[0][ci[k]], float) and not float(top10[0][ci[k]]).is_integer() else (lambda v: f"{int(v):,}" if float(v).is_integer() else f"{v:.1f}")
                    leaders.append(f'<div class="card"><h2>{e(lab)}</h2><ol class="plist">' + "".join(f'<li>{hp(r[0], r[1])} <span class="mute">{e(r[3])}, {fmt(r[ci[k]])}</span></li>' for r in top10) + "</ol></div>")
            py = f"/history/{y}/"
            first = {k: max(s["players"], key=lambda r: r[ci[k]]) for k in ("passing_yards", "rushing_yards", "receiving_yards") if k in ci}
            ltxt = ", ".join(f'{r[1]} led in {k.split("_")[0]} yards ({int(r[ci[k]]):,})' for k, r in first.items())
            desc = f"The {y} NFL season: {sb + '. ' if sb else ''}{ltxt}. Final standings, playoff results, and stat leaders on Fumbull."
            body = (hero(f"{y} NFL season", (e(sb) + ". " if sb else "") + "Final standings, playoff results, and the season's stat leaders.", ("All seasons", "/history/"),
                         acts=(f'<a class="btn ghost" href="/history/{y - 1}/">{y - 1}</a> ' if y > hs["first"] else "") + (f'<a class="btn ghost" href="/history/{y + 1}/">{y + 1}</a> ' if y < hs["last"] else "")
                         + f'<a class="btn" href="/#s-{y}">Open {y} in Fumbull</a>')
                    + '<section class="sec"><div class="wrap stack">'
                    + f'<h2 class="sh">Stat leaders</h2><div class="grid-dir">{"".join(leaders)}</div>'
                    + (f'<div class="card"><h2>Playoffs</h2>{po}</div>' if s.get("playoffs") else "")
                    + f'<h2 class="sh">Final standings</h2><div class="grid-dir">{stand}</div></div></section>')
            im = img(py, "NFL history", f"The {y} NFL season", sb, [(f"{int(r[ci[k]]):,}", f"{r[1]}, {k.split('_')[0]} yds") for k, r in first.items()])
            write(py, page(f"{y} NFL Season: Standings, Playoffs, and Stat Leaders | Fumbull", desc, py, body, [crumbs(("Past seasons", "/history/"), (str(y), py))], image=im))
            urls.append((py, "monthly"))
            years.append((y, sb))
        at = []
        for k, lab in LEAD:
            rows = hs.get("alltime", {}).get(k)
            if rows:
                at.append(f'<div class="card"><h2>{e(lab)}</h2><ol class="plist">' + "".join(f'<li>{hp(r[0], r[1])} <span class="mute">{e(r[2])}, {r[3]:,.0f}</span></li>' for r in rows[:10]) + "</ol></div>")
        ylist = "".join(f'<li><a href="/history/{y}/">{y} season</a> <span class="mute">{e(sb)}</span></li>' for y, sb in reversed(years))
        write("/history/", page(f"NFL History Since {hs['first']}: Every Season and All-Time Leaders | Fumbull",
                                f"Every NFL season from {hs['first']} to {hs['last']}: Super Bowl results, final standings, playoff games, and stat leaders, plus all-time leaders since {hs['first']}.",
                                "/history/", hero("NFL seasons and all-time leaders", f"Every season from {hs['first']} to {hs['last']}. All-time leaders count regular seasons since {hs['first']} only.", ink=True,
                                                  acts='<a class="btn" href="/#history">Season explorer and careers</a>')
                                + f'<section class="sec"><div class="wrap stack"><div class="card"><h2>Seasons</h2><ul class="plist">{ylist}</ul></div>'
                                + f'<h2 class="sh">All-time leaders since {hs["first"]}</h2><div class="grid-dir">{"".join(at)}</div></div></section>',
                                [crumbs(("Past seasons", "/history/"))], image=img("/history/", f"{hs['first']} to {hs['last']}", "Every NFL season and all-time leaders", "Standings, playoffs, and stat leaders")))
        urls.append(("/history/", "monthly"))
    return urls


def _roman(n):
    out = ""
    for v, s in ((50, "L"), (40, "XL"), (10, "X"), (9, "IX"), (5, "V"), (4, "IV"), (1, "I")):
        while n >= v:
            out, n = out + s, n - v
    return out
