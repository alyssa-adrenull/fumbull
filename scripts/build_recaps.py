#!/usr/bin/env python3
"""Write a recap for every finished NFL week of the season.

Reads web/data/*.json (built by build_data.py) and writes:

  web/data/recaps/index.json        list of weeks with their headline (used by web/recap.js)
  web/data/recaps/week-NN.json      one recap: the facts, plus the HTML body the app shows at #recap-NN
  web/recap/<season>-wNN/index.html pre-rendered page for search engines and links
  web/recap/<season>-wNN/card.png   1200x630 share image (also the page's og:image)
  web/recap/index.html              every recap of the season

A recap covers: every score, underdogs that won by the betting line and whether the
Fumbull pick saw it coming, top fantasy scores by position, the biggest booms and busts
against each player's own average, the week's stat leaders (flagged when they set a new
season high), team notes (highest scoring game, biggest win, streaks) and how the
playoff picture moved. The daily data Action runs this, so a week's recap appears the
morning after its Monday night game. Run after build_data.py and before build_pages.py
(which adds the recap pages to the sitemap):

  python3 scripts/build_recaps.py
"""
import html
import json
import shutil
import sys
from collections import defaultdict
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_pages import DATA, SITE, WEB, figs, load, page, player_slugs, tmb  # noqa: E402
from ogcard import badge  # noqa: E402

e = html.escape
OUT_DATA = DATA / "recaps"
OUT_WEB = WEB / "recap"
FONT = Path(__file__).resolve().parent / "fonts" / "Rubik.ttf"

POS = ["QB", "RB", "WR", "TE", "K", "DEF"]
POS_N = {"QB": 3, "RB": 3, "WR": 3, "TE": 3, "K": 1, "DEF": 1}
# stat leaders of the week: (catalog key, label, unit)
MARKS = [("passing_yards", "Passing yards", "yds"), ("passing_tds", "Passing TDs", "TD"),
         ("rushing_yards", "Rushing yards", "yds"), ("rushing_tds", "Rushing TDs", "TD"),
         ("receiving_yards", "Receiving yards", "yds"), ("receptions", "Receptions", "rec"),
         ("receiving_tds", "Receiving TDs", "TD"), ("def_sacks", "Sacks", "sacks"),
         ("def_interceptions", "Interceptions", "INT"), ("fg_long", "Longest field goal", "yds")]


def num(x):
    return f"{x:g}" if isinstance(x, (int, float)) else str(x)


def nick(name):
    return "Football Team" if name.endswith("Football Team") else name.split(" ")[-1]


def nice_date(d):
    y, m, dd = map(int, d.split("-"))
    return date(y, m, dd).strftime("%b %-d")


def stat_line(pos, w):
    """Short box-score line for a fantasy week (players.json keys)."""
    g = lambda k: w.get(k) or 0
    out = []
    if pos == "QB":
        out.append(f"{g('cmp')}/{g('att')}, {g('pyd')} yds, {g('ptd')} TD" + (f", {g('int')} INT" if g("int") else ""))
        if g("ryd") or g("rtd"):
            out.append(f"{g('ryd')} rush yds" + (f", {g('rtd')} rush TD" if g("rtd") else ""))
    elif pos in ("RB", "WR", "TE"):
        if g("car"):
            out.append(f"{g('car')} car, {g('ryd')} yds" + (f", {g('rtd')} TD" if g("rtd") else ""))
        if g("rec") or g("tgt"):
            out.append(f"{g('rec')} rec, {g('yd')} yds" + (f", {g('td')} TD" if g("td") else ""))
    elif pos == "K":
        out.append(f"{g('fgm')}/{g('fga')} FG" + (f", long {g('fglng')}" if g("fglng") else "") + f", {g('xpm')}/{g('xpa')} XP")
    elif pos == "DEF":
        bits = [f"{g('dsk'):g} sacks" if g("dsk") else "", f"{g('dint')} INT" if g("dint") else "",
                f"{g('fr')} FR" if g("fr") else "", f"{g('dtd')} TD" if g("dtd") else "", f"{g('pa')} pts allowed"]
        out.append(", ".join(b for b in bits if b))
    return "; ".join(out)


def record(rs):
    w, l, t = rs
    return f"{w}-{l}" + (f"-{t}" if t else "")


def wpct(rs):
    n = sum(rs)
    return (rs[0] + rs[2] / 2) / n if n else 0


def build_week(N, ctx):
    T, teams, preds, fp, sx, keys, slug = (ctx[k] for k in ("T", "teams", "preds", "fp", "sx", "keys", "slug"))
    season = ctx["season"]

    # ---------- games ----------
    games = []
    for t in teams:
        for g in t["games"]:
            if g["wk"] == N and g.get("home") and g.get("pf") is not None:
                pr = preds.get(g["gid"], {})
                hs, as_ = g["pf"], g["pa"]
                sp = pr.get("spread", g.get("spread"))
                win = t["id"] if hs > as_ else g["opp"] if as_ > hs else None
                fav = t["id"] if sp and sp > 0 else g["opp"] if sp and sp < 0 else None
                games.append({"gid": g["gid"], "date": g["date"], "home": t["id"], "away": g["opp"], "hs": hs, "as": as_,
                              "spread": sp, "fav": fav, "win": win,
                              "upset": bool(fav and win and win != fav), "pick": pr.get("pick"), "ats": pr.get("ats"),
                              "pickWin": pr.get("win"), "atsWin": pr.get("atsWin"), "kind": pr.get("kind")})
    if not games:
        return None
    games.sort(key=lambda g: (g["date"], g["gid"]))
    upsets = sorted([g for g in games if g["upset"]], key=lambda g: -abs(g["spread"]))
    su = [sum(1 for g in games if g["pickWin"] is True), sum(1 for g in games if g["pickWin"] is False)]
    ats = [sum(1 for g in games if g["atsWin"] is True), sum(1 for g in games if g["atsWin"] is False)]
    ats.append(sum(1 for g in games if g["ats"] and g["atsWin"] is None))

    # ---------- fantasy: top scores, booms, busts (PPR) ----------
    def who(p):
        return {"id": p["id"], "name": p["name"], "pos": p["pos"], "team": p["team"],
                "slug": None if p["pos"] == "DEF" else slug.get(p["id"])}

    top, deltas = {}, []
    for pos in POS:
        rows = []
        for p in fp:
            if p["pos"] != pos:
                continue
            w = next((x for x in p["wk"] if x["wk"] == N), None)
            if not w:
                continue
            rows.append({**who(p), "opp": w.get("opp"), "pts": w.get("ppr", 0), "line": stat_line(pos, w)})
            prior = [x.get("ppr", 0) for x in p["wk"] if x["wk"] < N]
            if len(prior) >= 3 and pos in ("QB", "RB", "WR", "TE"):
                avg = sum(prior) / len(prior)
                low_snaps = w.get("snap") is not None and w["snap"] < 35  # left early or barely played: not a real bust
                if avg >= 8 and not (low_snaps and w.get("ppr", 0) < avg):
                    deltas.append({**rows[-1], "avg": round(avg, 1), "diff": round(w.get("ppr", 0) - avg, 1)})
        rows.sort(key=lambda r: -r["pts"])
        top[pos] = rows[:POS_N[pos]]
    booms = sorted([d for d in deltas if d["diff"] > 0], key=lambda d: -d["diff"])[:6]
    busts = sorted([d for d in deltas if d["diff"] < 0], key=lambda d: d["diff"])[:6]

    # ---------- stat leaders and season highs ----------
    kidx = {k: str(i) for i, k in enumerate(keys)}
    leaders = []
    for k, label, unit in MARKS:
        if k not in kidx:
            continue
        i, best, prev, who_ = kidx[k], None, None, []
        for p in sx:
            for wk, opp, s in p["wk"]:
                v = s.get(i)
                if not v:
                    continue
                if wk == N:
                    if best is None or v > best:
                        best, who_ = v, [(p, opp)]
                    elif v == best:
                        who_.append((p, opp))
                elif wk < N and (prev is None or v > prev):
                    prev = v
        if best is None or len(who_) > 6:  # a 21-way tie at 1 interception is not news
            continue
        flag = None
        if N > 1 and prev is not None:
            flag = "high" if best > prev else "ties" if best == prev else None
        leaders.append({"k": k, "label": label, "unit": unit, "v": best, "prev": prev, "flag": flag,
                        "who": [{"id": p["id"], "name": p["name"], "team": p["team"], "pos": p.get("pos"),
                                 "slug": slug.get(p["id"]), "opp": opp} for p, opp in who_[:3]], "more": max(0, len(who_) - 3)})

    # ---------- standings before and after, streaks, playoff picture ----------
    def records(upto):
        R = {t["id"]: {"all": [0, 0, 0], "div": [0, 0, 0], "conf": [0, 0, 0], "pd": 0, "res": []} for t in teams}
        for t in teams:
            for g in t["games"]:
                if g["wk"] > upto or g.get("pf") is None:
                    continue
                r = R[t["id"]]
                k = 0 if g["pf"] > g["pa"] else 1 if g["pf"] < g["pa"] else 2
                r["all"][k] += 1
                r["pd"] += g["pf"] - g["pa"]
                r["res"].append("WLT"[k])
                o = T.get(g["opp"])
                if o and o["conf"] == t["conf"]:
                    r["conf"][k] += 1
                    if o["div"] == t["div"]:
                        r["div"][k] += 1
        return R

    def seeds(R):
        out = {}
        for conf in ("AFC", "NFC"):
            ct = [t for t in teams if t["conf"] == conf]
            key = lambda t: (-wpct(R[t["id"]]["all"]), -wpct(R[t["id"]]["div"]), -wpct(R[t["id"]]["conf"]), -R[t["id"]]["pd"], t["id"])
            divs = defaultdict(list)
            for t in ct:
                divs[t["div"]].append(t)
            winners = sorted((sorted(ts, key=key)[0] for ts in divs.values()), key=key)
            rest = sorted((t for t in ct if t not in winners), key=key)
            out[conf] = [t["id"] for t in winners] + [t["id"] for t in rest]
        return out

    now, before = records(N), records(N - 1)
    S1, S0 = seeds(now), seeds(before)
    picture = {}
    for conf in ("AFC", "NFC"):
        rows = []
        for i, tid in enumerate(S1[conf][:10]):
            was = S0[conf].index(tid) + 1 if N > 1 else None
            rows.append({"team": tid, "seed": i + 1, "was": was, "rec": record(now[tid]["all"]), "pd": now[tid]["pd"],
                         "div": i < 4})
        picture[conf] = rows
    moved_in = [tid for c in ("AFC", "NFC") for tid in S1[c][:7] if N > 1 and tid not in S0[c][:7]]
    moved_out = [tid for c in ("AFC", "NFC") for tid in S0[c][:7] if N > 1 and tid not in S1[c][:7]]

    def streak(res):
        if not res:
            return "", 0
        k, n = res[-1], 0
        for x in reversed(res):
            if x != k:
                break
            n += 1
        return k, n

    st = {tid: streak(r["res"]) for tid, r in now.items()}
    wins = sorted([(n, tid) for tid, (k, n) in st.items() if k == "W" and n >= 3], reverse=True)
    losses = sorted([(n, tid) for tid, (k, n) in st.items() if k == "L" and n >= 3], reverse=True)
    unbeaten = [tid for tid, r in now.items() if r["all"][1] == 0 and r["all"][0] > 0]
    winless = [tid for tid, r in now.items() if r["all"][0] == 0 and r["all"][1] > 0]

    # ---------- team notes ----------
    notes = []
    hi = max(games, key=lambda g: g["hs"] + g["as"])
    notes.append({"k": "Most points", "gid": hi["gid"], "text": f"{nm(T, hi['away'])} {hi['as']}, {nm(T, hi['home'])} {hi['hs']}: {hi['hs'] + hi['as']} combined points."})
    big = max(games, key=lambda g: abs(g["hs"] - g["as"]))
    bw, bl = (big["home"], big["away"]) if big["hs"] > big["as"] else (big["away"], big["home"])
    notes.append({"k": "Biggest win", "gid": big["gid"], "text": f"{nm(T, bw)} beat the {nm(T, bl)} by {abs(big['hs'] - big['as'])} ({max(big['hs'], big['as'])}-{min(big['hs'], big['as'])})."})
    close = [g for g in games if abs(g["hs"] - g["as"]) <= 3]
    if close:
        notes.append({"k": "Close calls", "text": f"{len(close)} game{'s' if len(close) != 1 else ''} decided by 3 points or fewer."})
    ties = [g for g in games if g["hs"] == g["as"]]
    if ties:
        notes.append({"k": "Tie", "gid": ties[0]["gid"], "text": " ".join(f"{nm(T, g['away'])} and {nm(T, g['home'])} tied {g['hs']}-{g['as']}." for g in ties)})
    lo = min(games, key=lambda g: g["hs"] + g["as"])
    if lo is not hi and lo["hs"] + lo["as"] <= 30:
        notes.append({"k": "Defensive battle", "gid": lo["gid"], "text": f"{nm(T, lo['away'])} {lo['as']}, {nm(T, lo['home'])} {lo['hs']}: only {lo['hs'] + lo['as']} points."})
    if wins:
        notes.append({"k": "Hot", "text": "Win streaks: " + ", ".join(f"{nm(T, tid)} {n}" for n, tid in wins[:4]) + "."})
    if losses:
        notes.append({"k": "Cold", "text": "Losing streaks: " + ", ".join(f"{nm(T, tid)} {n}" for n, tid in losses[:4]) + "."})
    if unbeaten:
        notes.append({"k": "Unbeaten", "text": ", ".join(f"{T[t]['name']} ({record(now[t]['all'])})" for t in unbeaten) + " still without a loss."})
    if winless and N >= 3:
        notes.append({"k": "Winless", "text": ", ".join(f"{T[t]['name']} ({record(now[t]['all'])})" for t in winless) + " still looking for a first win."})

    # ---------- headline and summary ----------
    star = max((r for pos in ("QB", "RB", "WR", "TE") for r in top[pos]), key=lambda r: r["pts"])
    total = sum(g["hs"] + g["as"] for g in games)
    dates = [games[0]["date"], games[-1]["date"]]
    # headline: the most remarkable of the biggest upset, the top fantasy day, and a big new season high
    cands = []
    if upsets:
        u = upsets[0]
        lw, ll = max(u["hs"], u["as"]), min(u["hs"], u["as"])
        verb = ("stun", "upset", "shock")[N % 3]
        cands.append((abs(u["spread"]) * 4, f"{nm(T, u['win'])} {verb} the {nm(T, u['fav'])} {lw}-{ll} as {abs(u['spread']):g}-point underdogs", "upset"))
    cands.append((star["pts"], f"{star['name']} leads week {N} with {star['pts']:.1f} fantasy points", "star"))
    for l in leaders:
        if N >= 4 and l["flag"] == "high" and l["k"] in ("passing_yards", "rushing_yards", "receiving_yards", "passing_tds") and len(l["who"]) == 1:
            w = l["who"][0]
            cands.append((44, f"{w['name']}{"'" if w['name'].endswith('s') else "'s"} {num(l['v'])} {l['label'].lower()} set a new season high", "high"))
    score, headline, kind = max(cands, key=lambda c: c[0])
    summary = [f"{len(games)} games, {total} points ({total / len(games):.1f} a game)."]
    if upsets:
        summary.append(f"{len(upsets)} underdog{'s' if len(upsets) != 1 else ''} won outright"
                       + (f", led by the {nm(T, upsets[0]['win'])} as {abs(upsets[0]['spread']):g}-point dogs." if upsets[0]['spread'] else "."))
    else:
        summary.append("Every favourite won.")
    if kind != "star":
        summary.append(f"{star['name']} had the top fantasy day: {star['pts']:.1f} PPR points against {star['opp']}.")
    highs = [l for l in leaders if l["flag"] == "high"]
    if highs and kind != "high":
        h = highs[0]
        summary.append(f"{h['who'][0]['name']} set a new season high with {num(h['v'])} {h['label'].lower()}.")
    summary.append(f"Fumbull picks went {su[0]}-{su[1]} straight up and {ats[0]}-{ats[1]}{'-' + str(ats[2]) if ats[2] else ''} against the spread.")

    return {"season": season, "week": N, "dates": dates, "headline": headline, "summary": summary,
            "games": games, "upsets": [g["gid"] for g in upsets], "picks": {"su": su, "ats": ats, "kind": games[0].get("kind")},
            "top": top, "booms": booms, "busts": busts, "leaders": leaders, "notes": notes,
            "playoffs": {"conf": picture, "in": moved_in, "out": moved_out},
            "star": star, "totalPts": total}


def nm(T, tid):
    t = T.get(tid)
    return nick(t["name"]) if t else tid


# ---------- HTML (one renderer for the static page and the in-app view) ----------
def render(r, T, app):
    """app=True: links into the app (#p-<id>, #t-<id>, #g-<gid>); False: static pages."""
    N = r["week"]

    def plink(p):
        if p.get("pos") == "DEF" or str(p["id"]).startswith("DEF-"):
            return tlink(p["team"], T[p["team"]]["name"] if p["team"] in T else p["name"])
        if app:
            return f'<a href="#p-{e(p["id"])}">{e(p["name"])}</a>'
        return f'<a href="/player/{e(p["slug"])}/">{e(p["name"])}</a>' if p.get("slug") else e(p["name"])

    def tlink(tid, label=None):
        label = label if label is not None else nm(T, tid)
        return f'<a href="#t-{e(tid)}">{tmb(tid)}{e(label)}</a>' if app else f'<a href="/team/{e(tid.lower())}/">{tmb(tid)}{e(label)}</a>'

    def glink(gid, label):
        return f'<a href="{"" if app else "/"}#g-{e(gid.replace("_", "-"))}">{label}</a>'

    # scores
    cards = []
    for g in r["games"]:
        def side(tid, pts, won):
            return f'<div class="rc-side{" won" if won else " tied" if g["hs"] == g["as"] else ""}"><span>{tlink(tid)}</span><b>{pts}</b></div>'
        line = ""
        if g["spread"]:
            line = f'{e(g["fav"])} −{abs(g["spread"]):g}'
        elif g["spread"] == 0:
            line = "Pick 'em"
        pick = ""
        if g["pick"]:
            ok = g["pickWin"]
            pick = f'<span class="{"good" if ok else "bad" if ok is False else ""}">Fumbull: {e(g["pick"])} {"✓" if ok else "✗" if ok is False else ""}</span>'
        cards.append(f'<div class="rc-game{" upset" if g["upset"] else ""}">'
                     f'{side(g["away"], g["as"], g["win"] == g["away"])}{side(g["home"], g["hs"], g["win"] == g["home"])}'
                     f'<div class="rc-meta"><span>{e(line)}{" · " if line else ""}{e(nice_date(g["date"]))}</span>{pick}</div>'
                     f'{"<span class=" + chr(34) + "pill q" + chr(34) + ">Upset</span>" if g["upset"] else ""}'
                     f'<div class="rc-go">{glink(g["gid"], "Box score and plays")}</div></div>')
    scores = f'<div class="card"><h2>Scores</h2><div class="rc-games">{"".join(cards)}</div></div>'

    # upsets
    G = {g["gid"]: g for g in r["games"]}
    if r["upsets"]:
        items = []
        for gid in r["upsets"]:
            g = G[gid]
            lw, ll = (g["hs"], g["as"]) if g["win"] == g["home"] else (g["as"], g["hs"])
            called = "Fumbull picked them." if g["pick"] == g["win"] else "Fumbull missed this one."
            items.append(f'<li><b>{tlink(g["win"])}</b> beat the {tlink(g["fav"])} {lw}-{ll} as {abs(g["spread"]):g}-point underdogs. '
                         f'<span class="mute">{called}</span></li>')
        upsets = f'<div class="card"><h2>Upsets</h2><p class="mute small">Underdogs by the closing line that won outright, biggest first.</p><ul class="rc-list">{"".join(items)}</ul></div>'
    else:
        upsets = '<div class="card"><h2>Upsets</h2><p>No upsets: every favourite by the betting line won.</p></div>'

    pk = r["picks"]
    ats = f'{pk["ats"][0]}-{pk["ats"][1]}' + (f'-{pk["ats"][2]}' if pk["ats"][2] else "")
    picks_note = ("These picks were a backtest: the model only used results from before each game."
                  if pk.get("kind") == "backtest" else "These picks were locked before kickoff.")
    picks = (f'<div class="card"><h2>Fumbull picks</h2><div class="rc-nums"><div><b>{pk["su"][0]}-{pk["su"][1]}</b><span>Straight up</span></div>'
             f'<div><b>{ats}</b><span>Against the spread</span></div></div><p class="note">{picks_note} '
             f'<a href="{"" if app else "/"}#picks">All picks</a></p></div>')

    # top performers
    blocks = []
    for pos in POS:
        rows = r["top"].get(pos) or []
        if not rows:
            continue
        lis = "".join(f'<li><div><b>{plink(p)}</b> <span class="mute">{e(p["team"])} vs {e(p["opp"] or "")}</span>'
                      f'<small>{e(p["line"])}</small></div><span class="rc-pts">{p["pts"]:.1f}</span></li>' for p in rows)
        blocks.append(f'<div class="rc-pos"><h3>{"D/ST" if pos == "DEF" else pos}</h3><ol class="rc-top">{lis}</ol></div>')
    top = f'<div class="card"><h2>Top fantasy scores</h2><p class="mute small">PPR points.</p><div class="rc-posgrid">{"".join(blocks)}</div></div>'

    def bb(rows, title, sub, cls):
        if not rows:
            return ""
        body = "".join(f'<tr><td class="l">{plink(p)} <span class="mute">{e(p["pos"])}, {e(p["team"])}</span></td><td>{p["pts"]:.1f}</td>'
                       f'<td>{p["avg"]:.1f}</td><td class="{cls}">{"+" if p["diff"] > 0 else "−"}{abs(p["diff"]):.1f}</td></tr>' for p in rows)
        return (f'<div class="card"><h2>{title}</h2><p class="mute small">{sub}</p><div class="scroll"><table><thead><tr><th class="l">Player</th>'
                f'<th>Pts</th><th>Avg</th><th>Diff</th></tr></thead><tbody>{body}</tbody></table></div></div>')
    sub = "PPR points this week against the player's average from earlier weeks (3 or more games, averaging 8 or more)."
    boombust = (bb(r["booms"], "Booms", sub, "good") + bb(r["busts"], "Busts", sub.replace(".", ". Players who left early are left out.", 1), "bad"))

    # leaders
    lrows = []
    for l in r["leaders"]:
        names = ", ".join(f'{plink(w)} <span class="mute">{e(w["team"])}</span>' for w in l["who"]) + (f' <span class="mute">+{l["more"]} more</span>' if l["more"] else "")
        flag = ('<span class="pill q">Season high</span>' if l["flag"] == "high" else
                '<span class="pill">Ties season high</span>' if l["flag"] == "ties" else "")
        lrows.append(f'<tr><td class="l">{e(l["label"])}</td><td class="l">{names}</td><td><b>{num(l["v"])}</b> {flag}</td></tr>')
    leaders = (f'<div class="card"><h2>Stat leaders</h2><p class="mute small">Best single-game mark this week. “Season high” means nobody had more in any earlier week this season.</p>'
               f'<div class="scroll"><table class="rc-lead"><thead><tr><th class="l">Stat</th><th class="l">Leader</th><th>Total</th></tr></thead><tbody>{"".join(lrows)}</tbody></table></div></div>')

    notes = "".join(f'<li><b>{e(n["k"])}.</b> {e(n["text"])}{" " + glink(n["gid"], "Game") if n.get("gid") else ""}</li>' for n in r["notes"])
    notes = f'<div class="card"><h2>Team notes</h2><ul class="rc-list">{notes}</ul></div>'

    # playoff picture
    pc = []
    for conf in ("AFC", "NFC"):
        rows = []
        for x in r["playoffs"]["conf"][conf]:
            mv = ""
            if x["was"]:
                d = x["was"] - x["seed"]
                mv = (f'<span class="good" title="Up from {x["was"]}">▲{d}</span>' if d > 0 else
                      f'<span class="bad" title="Down from {x["was"]}">▼{-d}</span>' if d < 0 else '<span class="mute">–</span>')
            cut = ' class="rc-cut"' if x["seed"] == 8 else ""
            rows.append(f'<tr{cut}><td>{x["seed"]}</td><td class="l">{tlink(x["team"])}{" <span class=" + chr(34) + "mute small" + chr(34) + ">div</span>" if x["div"] else ""}</td>'
                        f'<td>{x["rec"]}</td><td>{"+" if x["pd"] > 0 else ""}{x["pd"]}</td><td>{mv}</td></tr>')
        pc.append(f'<div><h3>{conf}</h3><table class="rc-po"><thead><tr><th>Seed</th><th class="l">Team</th><th>W-L</th><th>Diff</th><th>Move</th></tr></thead><tbody>{"".join(rows)}</tbody></table></div>')
    mv = []
    if r["playoffs"]["in"]:
        mv.append("Moved into the top 7: " + ", ".join(tlink(t, T[t]["name"]) for t in r["playoffs"]["in"]) + ".")
    if r["playoffs"]["out"]:
        mv.append("Dropped out: " + ", ".join(tlink(t, T[t]["name"]) for t in r["playoffs"]["out"]) + ".")
    po = (f'<div class="card"><h2>Playoff picture after week {N}</h2>{"<p>" + " ".join(mv) + "</p>" if mv else ""}'
          f'<div class="rc-pogrid">{"".join(pc)}</div><p class="note">Seeds if the season ended now, with simplified tiebreakers '
          f'(record, then division and conference record, then point differential). Seeds 1 to 4 are division leaders. '
          f'Move compares with the week before. For real odds, try the <a href="{"" if app else "/"}#playoffs">playoff simulator</a>.</p></div>')

    return (f'<div class="grid2">{scores}<div class="stack">{upsets}{picks}{notes}</div></div>'
            f'{top}<div class="grid2">{boombust}</div>{leaders}{po}')


# ---------- share image ----------
def share_png(r, T, path):
    try:
        from PIL import Image, ImageDraw, ImageFont
    except ImportError:
        print("Pillow not installed: skipping recap share images.", file=sys.stderr)
        return False
    W, H = 1200, 630
    ink, card, cream, mute, amber = "#0E2F36", "#15414A", "#F4F2EC", "#A9BEC2", "#C9533A"
    im = Image.new("RGB", (W, H), ink)
    d = ImageDraw.Draw(im)

    def font(size, weight):
        f = ImageFont.truetype(str(FONT), size)
        try:
            f.set_variation_by_axes([weight])
        except Exception:
            pass
        return f

    def fit(txt, weight, size, maxw, minsize=20):
        while size > minsize and d.textlength(txt, font=font(size, weight)) > maxw:
            size -= 2
        return font(size, weight)

    d.rectangle([0, H - 10, W, H], fill=amber)
    logo = WEB / "icon-192.png"
    if logo.exists():
        lg = Image.open(logo).convert("RGBA").resize((60, 60))
        m = Image.new("L", (60, 60), 0)
        ImageDraw.Draw(m).rounded_rectangle([0, 0, 59, 59], 14, fill=255)
        im.paste(lg, (60, 44), m)
    f = font(38, 800)
    d.text((136, 80), "fumbu", font=f, fill=cream, anchor="ls")
    d.text((136 + d.textlength("fumbu", font=f), 80), "ll", font=f, fill=amber, anchor="ls")
    d.text((137, 102), "NEVER FUMBLE THE STATS", font=font(15, 600), fill=mute, anchor="ls")
    a, b = r["dates"]
    d.text((W - 60, 80), f"{r['season']} · WEEK {r['week']} RECAP", font=font(20, 700), fill=amber, anchor="rs")
    d.text((W - 60, 104), f"{nice_date(a)} – {nice_date(b)}" if a != b else nice_date(a), font=font(18, 500), fill=mute, anchor="rs")

    # headline, wrapped to two lines
    words, lines, size = r["headline"].split(), [], 60
    while True:
        fh = font(size, 800)
        lines, cur = [], ""
        for w in words:
            t = (cur + " " + w).strip()
            if d.textlength(t, font=fh) <= 1080:
                cur = t
            else:
                lines.append(cur)
                cur = w
        lines.append(cur)
        if len(lines) <= 2 or size <= 36:
            break
        size -= 4
    y = 190
    for ln in lines[:2]:
        d.text((60, y), ln, font=fh, fill=cream, anchor="ls")
        y += int(size * 1.15)

    # three tiles
    G = {g["gid"]: g for g in r["games"]}
    st = r["star"]
    hi = max(r["games"], key=lambda g: g["hs"] + g["as"])
    tiles = [(f"{st['pts']:.1f}", "Top fantasy score", f"{st['name']}, {st['pos']} {st['team']}", [st["team"]])]
    if r["upsets"]:
        u = G[r["upsets"][0]]
        tiles.append((f"{len(r['upsets'])}", "Underdogs won" if len(r["upsets"]) != 1 else "Underdog won",
                      f"Biggest: {nm(T, u['win'])} (+{abs(u['spread']):g})", [u["win"]]))
    else:
        tiles.append(("0", "Upsets", "Every favourite won", []))
    tiles.append((f"{hi['hs'] + hi['as']}", "Most points in a game", f"{hi['away']} {hi['as']} at {hi['home']} {hi['hs']}", [hi["away"], hi["home"]]))
    gap, tw, ty = 20, (1080 - 40) / 3, 330
    for i, (v, l, sm, ids) in enumerate(tiles):
        x = 60 + i * (tw + gap)
        d.rounded_rectangle([x, ty, x + tw, ty + 170], 18, fill=card)
        bx = x + tw - 20
        for t in reversed(ids):
            bw = badge(im, t, bx, ty + 32, 36, right=True)
            bx -= bw + 8 if bw else 0
        d.text((x + 24, ty + 72), v, font=fit(v, 800, 58, bx - x - 36), fill=amber if i == 0 else cream, anchor="ls")
        d.text((x + 24, ty + 108), l, font=fit(l, 600, 22, tw - 48, 14), fill=cream, anchor="ls")
        d.text((x + 24, ty + 140), sm, font=fit(sm, 500, 19, tw - 48, 12), fill=mute, anchor="ls")
    pk = r["picks"]
    d.text((W - 60, H - 38), f"Fumbull picks {pk['su'][0]}-{pk['su'][1]} straight up", font=font(20, 600), fill=mute, anchor="rs")
    d.text((60, H - 38), "fumbull.com/recap", font=font(24, 800), fill=cream, anchor="ls")
    im.save(path, optimize=True)
    return True


def main():
    meta, teams, preds_all = load("meta.json"), load("teams.json"), load("predictions.json")
    cat, sx, fp = load("catalog.json"), load("stats.json"), load("players.json")
    season, last = meta["season"], meta["lastWeek"]
    T = {t["id"]: t for t in teams}
    ctx = {"T": T, "teams": teams, "preds": {g["gid"]: g for g in preds_all["games"]}, "fp": fp,
           "sx": [p for p in sx if p.get("id") and p.get("name")], "keys": cat["keys"], "slug": player_slugs(), "season": season}

    for p in (OUT_DATA, OUT_WEB):
        if p.exists():
            shutil.rmtree(p)
        p.mkdir(parents=True)

    weeks = []
    for N in range(1, last + 1):
        r = build_week(N, ctx)
        if not r:
            continue
        r["html"] = render(r, T, app=True)
        (OUT_DATA / f"week-{N:02d}.json").write_text(json.dumps(r, separators=(",", ":"), ensure_ascii=False))
        weeks.append(r)

    for i, r in enumerate(weeks):
        N, path = r["week"], f"/recap/{season}-w{r['week']:02d}/"
        d = OUT_WEB / f"{season}-w{N:02d}"
        d.mkdir()
        has_png = share_png(r, T, d / "card.png")
        prev_ = weeks[i - 1] if i else None
        next_ = weeks[i + 1] if i + 1 < len(weeks) else None
        a, b = r["dates"]
        st = r["star"]
        tiles = [("Games", str(len(r["games"])), f"{r['totalPts'] / len(r['games']):.1f} points a game"),
                 ("Underdogs won", str(len(r["upsets"])), "by the betting line"),
                 ("Top fantasy score", f"{st['pts']:.1f}", f"{st['name']}, {st['pos']}"),
                 ("Fumbull picks", f"{r['picks']['su'][0]}-{r['picks']['su'][1]}", "straight up")]
        pn = "".join([f'<a class="btn" href="/recap/{season}-w{prev_["week"]:02d}/">← Week {prev_["week"]}</a>' if prev_ else "",
                      f'<a class="btn rc-next" href="/recap/{season}-w{next_["week"]:02d}/">Week {next_["week"]}</a>' if next_ else ""])
        body = f"""<section class="hero ink"><div class="wrap">
  <a class="crumb" href="/recap/">← All {season} recaps</a>
  <p class="rc-kick">Week {N} recap · {e(nice_date(a))}{' – ' + e(nice_date(b)) if a != b else ''}, {season}</p>
  <h1>{e(r['headline'])}</h1>
  <p>{e(' '.join(r['summary']))}</p>
  <div class="acts rc-acts"><a class="btn" href="/#recap-{N}">Open in Fumbull</a>{f'<a class="btn ghost" href="card.png" download="fumbull-week-{N}-recap.png">Share image</a>' if has_png else ''}</div>
  {figs(tiles)}
</div></section>
<section class="sec"><div class="wrap stack">
{render(r, T, app=False)}
<div class="rc-pn">{pn}</div>
</div></section>"""
        desc = f"NFL week {N} {season} recap: {' '.join(r['summary'])}"
        if len(desc) > 300:
            desc = desc[:297].rsplit(" ", 1)[0] + "…"
        ld = [{"@context": "https://schema.org", "@type": "Article", "headline": f"Week {N} recap: {r['headline']}",
               "datePublished": b, "url": SITE + path, "image": SITE + path + "card.png" if has_png else SITE + "/og.png",
               "publisher": {"@type": "Organization", "name": "Fumbull", "url": SITE}},
              {"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
                  {"@type": "ListItem", "position": 1, "name": "Weekly recaps", "item": f"{SITE}/recap/"},
                  {"@type": "ListItem", "position": 2, "name": f"Week {N}", "item": SITE + path}]}]
        html_ = page(f"NFL Week {N} Recap {season}: {r['headline']} | Fumbull", desc, path, body, ld, "article", section="recap")
        if has_png:
            html_ = html_.replace(f'content="{SITE}/og.png"', f'content="{SITE}{path}card.png"')
        (d / "index.html").write_text(html_)

    # index page
    items = "".join(
        f'<li><a href="/recap/{season}-w{r["week"]:02d}/"><span class="rc-wk">Week {r["week"]}</span><b>{e(r["headline"])}</b>'
        f'<small>{e(nice_date(r["dates"][0]))} – {e(nice_date(r["dates"][1]))} · {len(r["games"])} games · {len(r["upsets"])} upset{"s" if len(r["upsets"]) != 1 else ""}</small></a></li>'
        for r in reversed(weeks))
    body = (f'<section class="hero ink"><div class="wrap"><h1>NFL weekly recaps, {season}</h1><p>Every week of the {season} season: scores, upsets, '
            f'top fantasy days, booms and busts, stat leaders, and the playoff picture. A new recap appears the morning after Monday night.</p></div></section>'
            f'<section class="sec"><div class="wrap"><ul class="rc-index">{items}</ul></div></section>')
    (OUT_WEB / "index.html").write_text(page(f"NFL Weekly Recaps {season} | Fumbull",
                                             f"Recaps of every NFL week in {season}: scores, upsets, top fantasy scores, booms and busts, stat leaders, and the playoff picture.",
                                             "/recap/", body, section="recap"))
    (OUT_DATA / "index.json").write_text(json.dumps({"season": season, "weeks": [
        {"week": r["week"], "headline": r["headline"], "dates": r["dates"], "games": len(r["games"]), "upsets": len(r["upsets"])} for r in weeks]},
        separators=(",", ":"), ensure_ascii=False))
    print(f"Wrote {len(weeks)} weekly recaps (weeks 1-{last}).", file=sys.stderr)


if __name__ == "__main__":
    main()
