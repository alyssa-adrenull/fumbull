"""Schedule pages for search, called by build_pages.py after the team pages exist (it owns the sitemap).

  /schedule/                      the season at a glance: every week with its dates, and all 32 team schedules
  /schedule/week-<n>/             all 18 weeks, by day: kickoff time, TV channel, and the result or Fumbull's pick
  /team/<abbr>/schedule/          each team's 17 games and bye: dates, kickoff times, TV, results, with
                                  SportsEvent structured data for every game

Kickoff times are printed in Eastern time (what people search for and what Google reads); web/static.js
rewrites <time class="ko"> into the reader's own timezone when it differs. TV channels come from
web/data/tv.json (scripts/fetch_tv.py); a game without one just shows a dash. The Android app hides them
(web/appmode.js: the TV column, and class "tvch" elsewhere).
build(...) returns (path, changefreq) pairs for the sitemap.
"""
import json
import shutil
from collections import defaultdict
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

from build_pages import DATA, SITE, WEB, e, load, page, tmb
from build_seo import crumbs, hero, img, write

ET = ZoneInfo("America/New_York")


def et(ko):
    """UTC ISO kickoff ('2026-12-20T01:20Z') -> aware datetime in New York time, or None."""
    if not ko:
        return None
    try:
        return datetime.fromisoformat(ko.replace("Z", "+00:00")).astimezone(ET)
    except ValueError:
        return None


def clock(d):
    return f"{d.strftime('%I').lstrip('0')}:{d.strftime('%M')} {d.strftime('%p')}"


def ko_html(ko, with_day=False):
    """Kickoff as <time>: '8:20 PM ET' (or 'Sat, Dec 19, 8:20 PM ET'); static.js localises it."""
    d = et(ko)
    if not d:
        return "TBD"
    txt = (f"{d.strftime('%a, %b')} {d.day}, " if with_day else "") + clock(d) + " ET"
    return f'<time class="ko" datetime="{e(ko)}" data-f="{"dt" if with_day else "t"}">{txt}</time>'


def ko_text(ko):
    d = et(ko)
    return f"{d.strftime('%a, %b')} {d.day}, {clock(d)} ET" if d else ""


def long_date(day):
    """'2026-12-19' -> 'Dec 19, 2026'."""
    d = datetime.strptime(day, "%Y-%m-%d")
    return f"{d.strftime('%b')} {d.day}, {d.year}"


def table(head, rows):
    """Every column left-aligned (times, names, channels, and results are all text here)."""
    th = "".join(f'<th class="l">{h}</th>' for h in head)
    return f'<div class="scroll"><table><thead><tr>{th}</tr></thead><tbody>{"".join(rows)}</tbody></table></div>'


def season_games(teams, season):
    """Every game once, from the teams file: {gid: game} with away/home, scores, kickoff, line."""
    games = {}
    for t in teams:
        for g in t["games"]:
            gid = g.get("gid")
            if not gid or gid in games:
                continue
            home = t["id"] if g["home"] else g["opp"]
            away = g["opp"] if g["home"] else t["id"]
            hs, as_ = (g.get("pf"), g.get("pa")) if g["home"] else (g.get("pa"), g.get("pf"))
            sp = g.get("spread")
            games[gid] = {"gid": gid, "wk": g["wk"], "date": g["date"], "ko": g.get("ko"), "home": home, "away": away, "hs": hs, "as": as_,
                          "done": bool(g.get("res")), "spread": (sp if g["home"] else -sp) if sp is not None else None, "total": g.get("total"),
                          "path": f"/matchup/{season}-week-{g['wk']}-{away.lower()}-at-{home.lower()}/"}
    return games


def event_ld(g, T, tv=None, stadium=None, desc=None):
    """schema.org SportsEvent for one game (shared with the matchup pages)."""
    team = lambda tid: {"@type": "SportsTeam", "name": T[tid]["name"], "sport": "American football", "url": f"{SITE}/team/{tid.lower()}/"}
    name = f"{T[g['away']]['name']} at {T[g['home']]['name']}"
    ev = {"@type": "SportsEvent", "name": name, "startDate": g.get("ko") and g["ko"].replace("Z", "+00:00") or g["date"],
          "sport": "American football", "url": SITE + g["path"],
          "eventStatus": "https://schema.org/EventScheduled", "eventAttendanceMode": "https://schema.org/OfflineEventAttendanceMode",
          "homeTeam": team(g["home"]), "awayTeam": team(g["away"]), "competitor": [team(g["away"]), team(g["home"])],
          "organizer": {"@type": "SportsOrganization", "name": "National Football League", "url": "https://www.nfl.com/"}}
    if desc:
        ev["description"] = desc
    elif g["done"]:
        ev["description"] = f"Final score: {T[g['away']]['name']} {g['as']}, {T[g['home']]['name']} {g['hs']}."
    elif tv:
        ev["description"] = (f"Kickoff {ko_text(g['ko'])} on {tv}." if g.get("ko") else f"On {tv}.")
    if stadium:
        ev["location"] = {"@type": "Place", "name": stadium}
    return ev


def build(teams, meta, T, preds=None):
    season, last, nxt = meta["season"], meta["lastWeek"], meta.get("nextWeek")
    if (WEB / "schedule").exists():
        shutil.rmtree(WEB / "schedule")
    urls = []
    tv = load("tv.json") if (DATA / "tv.json").exists() else {}
    PR = {g["gid"]: g for g in (preds or [])}
    venue = {}
    for f in sorted((DATA / "games").glob("week-*.json")):
        for g in json.loads(f.read_text()).values():
            if g.get("stadium"):
                venue[g["home"]] = g["stadium"]
    games = season_games(teams, season)
    tname = lambda tid: T[tid]["name"] if tid in T else tid
    nick = lambda tid: tname(tid).split()[-1]
    rec = lambda t: f"{t['w']}-{t['l']}{'-' + str(t['t']) if t['t'] else ''}"
    now = datetime.now(timezone.utc)
    by_wk = defaultdict(list)
    for g in games.values():
        by_wk[g["wk"]].append(g)
    weeks = sorted(by_wk)
    sortkey = lambda g: (g.get("ko") or g["date"] + "T99", g["gid"])

    def result_cell(g, side=None):
        """Score (linked to the game page) for finished games; Fumbull's pick or the line otherwise."""
        if g["done"]:
            if side:
                us, them = (g["hs"], g["as"]) if side == g["home"] else (g["as"], g["hs"])
                wl = "W" if us > them else "L" if us < them else "T"
                return f'<a href="{g["path"]}"><b class="{ {"W": "good", "L": "bad", "T": "tie"}[wl] }">{wl}</b> {us}-{them}</a>'
            return f'<a href="{g["path"]}">{nick(g["away"])} {g["as"]}, {nick(g["home"])} {g["hs"]}</a>'
        pk = PR.get(g["gid"])
        if pk:
            return f'<a href="{g["path"]}">Pick: {e(nick(pk["pick"]))} by {abs(pk["pred"]):.1f}</a>'
        sp = g["spread"]
        if sp is not None:
            return f'<a href="{g["path"]}">{e(g["home"] if sp > 0 else g["away"])} -{abs(sp):g}</a>' if sp else f'<a href="{g["path"]}">Pick\'em</a>'
        return f'<a href="{g["path"]}">Preview</a>'

    # ---------- league schedule by week ----------
    wk_items = []
    for w in weeks:
        gs = sorted(by_wk[w], key=sortkey)
        days = defaultdict(list)
        for g in gs:
            days[g["date"]].append(g)
        cards = []
        for day, dg in days.items():
            d = datetime.strptime(day, "%Y-%m-%d")
            rows = [f'<tr><td class="l">{ko_html(g.get("ko"))}</td><td class="l"><a href="{g["path"]}">{e(tname(g["away"]))} at {e(tname(g["home"]))}</a></td>'
                    f'<td class="l">{e(tv.get(g["gid"], "–"))}</td><td class="l">{result_cell(g)}</td></tr>' for g in dg]
            cards.append(f'<div class="card"><h2>{d.strftime("%A, %B")} {d.day}</h2>{table(["Kickoff", "Matchup", "TV", "Result" if all(g["done"] for g in dg) else ""], rows)}</div>')
        done = sum(g["done"] for g in gs)
        first, lastd = gs[0]["date"], gs[-1]["date"]
        span = long_date(first) if first == lastd else f"{long_date(first).rsplit(',', 1)[0]} to {long_date(lastd)}"
        byes = sorted(set(T) - {g["home"] for g in gs} - {g["away"] for g in gs})
        path = f"/schedule/week-{w}/"
        nav = " ".join(x for x in (f'<a class="btn ghost" href="/schedule/week-{w - 1}/">Week {w - 1}</a>' if w - 1 in by_wk else "",
                                   f'<a class="btn ghost" href="/schedule/week-{w + 1}/">Week {w + 1}</a>' if w + 1 in by_wk else "") if x)
        scores = f' <a class="btn ghost" href="/scores/week-{w}/">Week {w} scores</a>' if (WEB / f"scores/week-{w}/index.html").exists() else ""
        prime = [g for g in gs if (et(g.get("ko")) or datetime(2000, 1, 1, tzinfo=ET)).hour >= 19]
        lead = (f"Week {w} of the {season} NFL season runs {span}, with {len(gs)} games"
                + (f" and {len(byes)} teams on bye ({', '.join(e(nick(b)) for b in byes)})" if byes else "") + ". "
                + (f"All {done} games are final. " if done == len(gs) else f"{done} of {len(gs)} games are final. " if done else "")
                + (f"Prime time: {'; '.join(f'{e(nick(g['away']))} at {e(nick(g['home']))}, {e(ko_text(g['ko']))}' + (f' <span class="tvch">on {e(tv[g['gid']])}</span>' if g['gid'] in tv else '') for g in prime)}." if prime else ""))
        tbd = any(not g.get("ko") for g in gs) or any(g["gid"] not in tv for g in gs if not g["done"])
        title = f"NFL Week {w} Schedule {season}: Kickoff Times, TV Channels, and {'Scores' if done else 'Picks'} | Fumbull"
        desc = (f"NFL week {w} {season} schedule ({span}): all {len(gs)} games with kickoff times, TV channels, and "
                + ("final scores." if done == len(gs) else "Fumbull's picks.") + (f" Byes: {', '.join(tname(b) for b in byes)}." if byes else ""))
        body = (hero(f"NFL week {w} schedule, {season}", f"{e(span)}. Kickoff times are Eastern unless your browser shows your own timezone.", ("Full season schedule", "/schedule/"),
                     acts=nav + scores + ' <a class="btn" href="/#games">Live scores</a> <a class="btn ghost" href="/#redzone">Red Zone (live)</a>')
                + f'<section class="sec"><div class="wrap stack"><p class="lead">{lead}</p>{"".join(cards)}'
                + ('<p class="mute small">Times or TV channels for late-season games are set by the NFL a few weeks ahead (flexible scheduling), so a dash means not announced yet.</p>' if tbd else "")
                + "</div></section>")
        ld = {"@context": "https://schema.org", "@type": "ItemList", "name": f"NFL week {w} {season} schedule",
              "itemListElement": [{"@type": "ListItem", "position": i + 1, "item": event_ld(g, T, tv.get(g["gid"]), venue.get(g["home"]))} for i, g in enumerate(gs)]}
        im = img(path, f"{season} · {span}", f"NFL week {w} schedule", f"{len(gs)} games, kickoff times and TV",
                 [(ko_text(g["ko"]).split(", ", 1)[0], f"{nick(g['away'])} at {nick(g['home'])}") for g in prime[:3]])
        write(path, page(title, desc, path, body, [ld, crumbs(("Schedule", "/schedule/"), (f"Week {w}", path))], image=im))
        urls.append((path, "daily" if w in (last, nxt) else "weekly" if w > last else "monthly"))
        cur = ' <span class="good">this week</span>' if w == nxt else ""
        wk_items.append(f'<li><a href="{path}">Week {w}</a> <span class="mute">{e(span)}{", final" if done == len(gs) else ""}</span>{cur}</li>')

    # ---------- team schedules ----------
    divs = defaultdict(list)
    for t in teams:
        tid, slug = t["id"], t["id"].lower()
        if not (WEB / "team" / slug).exists():
            continue
        tg = sorted((games[g["gid"]] for g in t["games"] if g.get("gid") in games), key=lambda g: g["wk"])
        played = {g["wk"] for g in tg}
        rows = []
        for w in range(1, max(weeks) + 1):
            g = next((x for x in tg if x["wk"] == w), None)
            if not g:
                if w < max(weeks):
                    rows.append(f'<tr><td class="l">{w}</td><td class="l" colspan="5"><span class="mute">Bye week</span></td></tr>')
                continue
            home = g["home"] == tid
            opp = g["away"] if home else g["home"]
            rows.append(f'<tr><td class="l">{w}</td><td class="l">{e(datetime.strptime(g["date"], "%Y-%m-%d").strftime("%a, %b"))} {int(g["date"][-2:])}</td>'
                        f'<td class="l">{ko_html(g.get("ko"))}</td>'
                        f'<td class="l">{"vs" if home else "at"} <a href="/team/{opp.lower()}/schedule/">{tmb(opp)}{e(tname(opp))}</a></td>'
                        f'<td class="l">{e(tv.get(g["gid"], "–"))}</td><td class="l">{result_cell(g, tid)}</td></tr>')
        bye = next((w for w in range(1, max(weeks)) if w not in played), None)
        up = [g for g in tg if not g["done"]]
        nx = up[0] if up else None
        left = [T[g["away"] if g["home"] == tid else g["home"]] for g in up]
        lw = sum(o["w"] for o in left)
        ll = sum(o["l"] for o in left)
        homes = sum(g["home"] == tid for g in tg)
        def opp_of(g, tid=tid):
            return g["away"] if g["home"] == tid else g["home"]
        nx_txt = ""
        if nx:
            where = "vs." if nx["home"] == tid else "at"
            nx_txt = (f"Next up: week {nx['wk']}, {where} the {e(tname(opp_of(nx)))}"
                      + (f", {e(ko_text(nx['ko']))}" if nx.get("ko") else f", {e(long_date(nx['date']))}")
                      + (f' <span class="tvch">on {e(tv[nx["gid"]])}</span>' if nx["gid"] in tv else "") + ".")
        lead = (f"The {e(t['name'])} are {rec(t)} in {season}" + (f" with {len(up)} game{'s' if len(up) != 1 else ''} left" if up else ", season complete")
                + (f", and their remaining opponents are a combined {lw}-{ll}" if up else "") + ". "
                + nx_txt + f" {homes} home games and {len(tg) - homes} on the road" + (f", with the bye in week {bye}." if bye else "."))
        path = f"/team/{slug}/schedule/"
        desc = (f"{t['name']} {season} schedule: all {len(tg)} games with dates, kickoff times, TV channels, and results. "
                + (f"Next: {'vs.' if nx['home'] == tid else 'at'} {tname(opp_of(nx))}, {ko_text(nx.get('ko')) or long_date(nx['date'])}"
                   + (f" on {tv[nx['gid']]}" if nx["gid"] in tv else "") + ". " if nx else "") + f"Record: {rec(t)}.")
        title = f"{t['name']} Schedule {season}: Dates, Kickoff Times, TV, and Results | Fumbull"
        body = (hero(f"{e(t['name'])} schedule, {season}", f"{e(t['conf'])} {e(t['div'])} · {rec(t)}. Kickoff times are Eastern unless your browser shows your own timezone.",
                     (f"{t['name']} stats", f"/team/{slug}/season/"), ink=True,
                     acts=f'<a class="btn" href="/#t-{e(tid)}">Open the {e(nick(tid))} in Fumbull</a> <a class="btn ghost" href="/schedule/">Every team\'s schedule</a> <a class="btn ghost" href="/#redzone">Red Zone (live)</a>')
                + f'<section class="sec"><div class="wrap stack"><p class="lead">{lead}</p>'
                + f'<div class="card"><h2>{season} schedule and results</h2>{table(["Week", "Date", "Kickoff", "Opponent", "TV", "Result"], rows)}</div>'
                + '<p class="mute small">Late-season kickoff times and channels are set by the NFL a few weeks ahead, so a dash means not announced yet. '
                  f'Strength of schedule and playoff odds are in the <a href="/#t-{e(tid)}">Fumbull app</a>.</p></div></section>')
        ld = [{"@context": "https://schema.org", "@type": "SportsTeam", "name": t["name"], "sport": "American football", "url": f"{SITE}/team/{slug}/",
               "memberOf": {"@type": "SportsOrganization", "name": "NFL"},
               "event": [event_ld(g, T, tv.get(g["gid"]), venue.get(g["home"])) for g in tg]},
              crumbs(("Schedule", "/schedule/"), (t["name"], path))]
        im = img(path, f"{season} schedule", f"{t['name']} schedule", f"{t['conf']} {t['div']} · {rec(t)}",
                 [((("vs " if g["home"] == tid else "at ") + opp_of(g)), (ko_text(g.get("ko")) or long_date(g["date"])).replace(" ET", "") + (f" · {tv[g['gid']]}" if g["gid"] in tv else ""))
                  for g in up[:3]] or [(rec(t), "Final record")], teams=(t["id"],))
        write(path, page(title, desc, path, body, ld, section="teams", image=im))
        urls.append((path, "daily"))
        divs[f"{t['conf']} {t['div']}"].append(t)

    # ---------- hub ----------
    tcards = "".join(f'<div class="card"><h2>{e(dv)}</h2><ul class="plist">'
                     + "".join(f'<li><a href="/team/{t["id"].lower()}/schedule/">{tmb(t["id"])}{e(t["name"])} schedule</a> <span class="mute">{rec(t)}</span></li>' for t in sorted(ts, key=lambda x: x["name"]))
                     + "</ul></div>" for dv, ts in sorted(divs.items()))
    nxt_g = sorted((g for g in games.values() if not g["done"] and g.get("ko") and g["ko"] >= now.strftime("%Y-%m-%dT%H:%MZ")), key=sortkey)
    soon = "".join(f'<li><a href="{g["path"]}">{e(tname(g["away"]))} at {e(tname(g["home"]))}</a> <span class="mute">{ko_html(g["ko"], True)}'
                   f'{"<span class=tvch> · " + e(tv[g["gid"]]) + "</span>" if g["gid"] in tv else ""}</span></li>' for g in nxt_g[:8])
    path = "/schedule/"
    write(path, page(f"NFL Schedule {season}: Every Week and Team, With Kickoff Times and TV | Fumbull",
                     f"The full {season} NFL schedule: all 18 weeks and all 32 team schedules, with kickoff times, TV channels, final scores, and Fumbull's picks. Free on Fumbull.",
                     path, hero(f"NFL schedule, {season}", "Every week and every team, with kickoff times, TV channels, and results.", ink=True,
                                acts=(f'<a class="btn" href="/schedule/week-{nxt}/">Week {nxt} schedule</a> ' if nxt in by_wk else "") + '<a class="btn ghost" href="/scores/">Scores</a> <a class="btn ghost" href="/#redzone">Red Zone (live)</a> <a class="btn ghost" href="/standings/">Standings</a>')
                     + '<section class="sec"><div class="wrap stack">'
                     + (f'<div class="card"><h2>Coming up</h2><ul class="plist">{soon}</ul></div>' if soon else "")
                     + f'<div class="card"><h2>By week</h2><ul class="plist">{"".join(wk_items)}</ul></div>'
                     + f'<h2>By team</h2><div class="grid-dir">{tcards}</div></div></section>',
                     [crumbs(("Schedule", path))], image=img(path, f"{season} season", "NFL schedule", "Every week and team, with kickoff times and TV")))
    urls.append((path, "daily"))
    return urls
