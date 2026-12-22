#!/usr/bin/env python3
"""The all-time team builder (#alltime): every franchise's best players at each position, each with a rating.

  python3 scripts/build_alltime.py      (daily refresh, after build_numbers.py and build_legacy.py)

A rating is for what a player did for that one franchise. Every season with the team gets a value, about 10 for one of the
league's top starters at the position:
  1999 on, and offense and kickers before that when Fumbull has the stat line (defense from 1993): production against that
    year's top players at the position, the same score the jersey number pages use. Seasons before 1993 are measured
    against 1993 to 1998, scaled to the games played and the passing of the time.
  offensive linemen, and defenders before 1993: Approximate Value (AV) from nflverse's draft data (drafted 1980 on)
  anyone else with honors: a flat value for a season on the team
Honors in that season (from Wikipedia, scripts/facts/honors.txt) add to it. Then the seasons are added up best first, each
counting 5% less than the one before, plus a bonus for the Hall of Fame. Last, everyone who ever played the position for
any franchise is put in order, and the place in that order is the 50 to 99 rating.

Writes web/data/alltime/:
  <TEAM>.json  {"p": [[id, name, group, position, years, rating, [hof, all-pro, 2nd team, pro bowls], line, basis, page], ...]}
               best first. basis: s stats, v AV, h honors only; page is 1 when the player has a page
  index.json   {"season", "teams": {team: [best possible overall, players]}}
"""
import csv
import glob
import json
import os
import re
import sys
import unicodedata
from collections import Counter, defaultdict

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_numbers import DATA, GROUP, RAW, ROOT, STORE, TOP, dump, f, load, production, season_rows, season_scores  # noqa: E402

OUT = os.path.join(DATA, "alltime")
FRN = {"STL": "LA", "SD": "LAC", "OAK": "LV", "RAI": "LV", "RAM": "LA", "OIL": "TEN", "BLC": "IND", "SLC": "ARI", "PHO": "ARI"}
DRAFT = {"NWE": "NE", "GNB": "GB", "KAN": "KC", "TAM": "TB", "SFO": "SF", "NOR": "NO", "SDG": "LAC", "LAR": "LA", "LVR": "LV", "RAI": "LV",
         "OAK": "LV", "RAM": "LA", "PHO": "ARI"}
WIKI = {"quarterback": "QB", "running back": "RB", "halfback": "RB", "fullback": "RB", "tailback": "RB", "back": "RB", "wingback": "RB", "blocking back": "RB",
        "wide receiver": "WR", "flanker": "WR", "split end": "WR", "end": "WR", "tight end": "TE",
        "offensive tackle": "OL", "offensive guard": "OL", "guard": "OL", "center": "OL", "tackle": "OL", "offensive lineman": "OL", "left tackle": "OL",
        "right tackle": "OL", "defensive end": "DL", "defensive tackle": "DL", "nose tackle": "DL", "defensive lineman": "DL", "middle guard": "DL",
        "linebacker": "LB", "outside linebacker": "LB", "inside linebacker": "LB", "middle linebacker": "LB", "cornerback": "DB", "safety": "DB",
        "free safety": "DB", "strong safety": "DB", "defensive back": "DB", "placekicker": "K", "kicker": "K", "punter": "P"}
SHORT = {"halfback": "HB", "fullback": "FB", "tailback": "HB", "end": "E", "guard": "G", "offensive guard": "G", "center": "C", "tackle": "T", "offensive tackle": "T",
         "left tackle": "T", "right tackle": "T", "defensive end": "DE", "defensive tackle": "DT", "nose tackle": "NT", "cornerback": "CB", "safety": "S", "free safety": "S",
         "strong safety": "S"}
GROUP = {**GROUP, "OT": "OL", "OG": "OL", "T": "OL", "G": "OL", "C": "OL", "OL": "OL", "HB": "RB", "E": "WR", "FL": "WR"}
# starters at the position in the builder, which sets how many players share the top ratings
SLOTS = {"QB": 1, "RB": 2, "WR": 2, "TE": 1, "OL": 5, "DL": 4, "LB": 3, "DB": 4, "K": 1, "P": 1}
KEEP = {"QB": 14, "RB": 24, "WR": 28, "TE": 14, "OL": 36, "DL": 32, "LB": 28, "DB": 34, "K": 8, "P": 8}
DEF = {"DL", "LB", "DB"}


def fr(t):
    return FRN.get(t, t)


def drafted_by(t, y):
    if t == "HOU" and y < 2002: return "TEN"
    if t == "STL": return "ARI" if y < 1988 else "LA"
    if t == "BAL" and y < 1984: return "IND"
    return DRAFT.get(t, t)


# the Hall of Fame list's name -> the name on the honors list
ALIAS = {"rooseveltbrown": "roseybrown", "johnnybloodmcnally": "johnnymcnally"}


def key(n):
    n = unicodedata.normalize("NFKD", n)
    return re.sub(r"[^a-z]", "", re.sub(r"\b(jr|sr|ii|iii|iv|v)\b\.?", "", n.lower()))


def spread(s):
    """'1961-1964 1966' -> {1961, ..., 1964, 1966}"""
    out = set()
    for p in s.split():
        a, _, b = p.partition("-")
        out.update(range(int(a), int(b or a) + 1))
    return out


def spans(ys, last):
    out = []
    for y in sorted(ys):
        if out and y <= out[-1][1] + 1: out[-1][1] = y
        else: out.append([y, y])
    return ", ".join(str(a) if a == b else f"{a}-{'now' if b == last else b}" for a, b in out)


class Player:
    def __init__(self, name, pos, g):
        self.name, self.pos, self.g, self.born = name, pos, g, ""
        self.val = {}                         # (team, year) -> value from production
        self.on = defaultdict(dict)           # team -> {year: weeks}
        self.sum = defaultdict(Counter)       # team -> stat totals
        self.sumy = defaultdict(set)          # team -> years those totals cover
        self.ap, self.ap2, self.pb = set(), set(), set()
        self.hof, self.av = 0, None           # av: (drafting team, year, AV for it, career AV, last season)


def box_totals(season):
    """{(id, year): {team: Counter}}: regular season stats split by team, 1999 on."""
    out = defaultdict(lambda: defaultdict(Counter))
    for p in glob.glob(os.path.join(DATA, "history", "box", "*.json")):
        y, w = map(int, os.path.basename(p)[:-5].split("-"))
        if w > (17 if y < 2021 else 18) or y >= season:
            continue
        d = load(p)
        for g in d["g"].values():
            for pid, _, _, t, sp in g:
                c = out[pid, y][fr(t)]
                c["games"] += 1
                for i in range(0, len(sp), 2):
                    c[d["cols"][sp[i]]] += sp[i + 1]
    keep = set(next(iter(load(p)["cols"] for p in glob.glob(os.path.join(DATA, "history", "box", "*.json")))))
    with open(os.path.join(RAW, "stats_player_week.csv"), newline="") as fh:
        for r in csv.DictReader(fh):
            if r["season_type"] == "REG":
                c = out[r["player_id"], season][fr(r["team"])]
                c["games"] += 1
                for k in keep & r.keys():
                    c[k] += f(r[k])
    return out


def legacy_scores(leg):
    """{(id, year): (team, value, line)} for seasons before 1999 with a stat line."""
    lines = defaultdict(list)
    for pid, (c, ix) in leg.items():
        g = GROUP.get(c["pos"].split("/")[0], c["pos"])
        if g not in TOP:
            continue
        for r in c.get("s", []):
            v = {k: r[i] or 0 for k, i in ix.items()}
            if g not in DEF or r[0] >= 1993:
                lines[g, r[0]].append((production(g, lambda k, v=v: v.get(k, 0)), pid, fr(r[1])))
    top = lambda g, y: sum(sorted((p for p, _, _ in lines[g, y]), reverse=True)[:TOP[g]]) / TOP[g]  # noqa: E731
    base = {g: sum(top(g, y) for y in range(1993, 1999)) / 6 for g in TOP}
    out = {}
    for (g, y), ps in lines.items():
        games = {1982: 9, 1987: 15}.get(y, 16 if y >= 1978 else 14 if y >= 1961 else 12 if y >= 1947 else 11)
        era = 1 if y >= 1978 or g not in ("QB", "WR", "TE") else 0.8 if y >= 1950 else 0.65
        avg = top(g, y) if y >= 1993 else base[g] * games / 16 * era
        for p, pid, t in ps:
            out[pid, y] = (t, max(0, min(20, p / avg * 10)))
    return out


def line(g, c, first):
    n = lambda k: f"{round(c[k]):,}"  # noqa: E731
    half = lambda k: f"{c[k]:,.1f}".replace(".0", "")  # noqa: E731
    td = lambda *ks: f"{round(sum(c[k] for k in ks)):,} TD"  # noqa: E731
    if g == "QB" and c["passing_yards"]: return f"{n('passing_yards')} pass yds, {td('passing_tds')}"
    if g == "RB" and c["rushing_yards"]: return f"{n('rushing_yards')} rush yds, {td('rushing_tds', 'receiving_tds')}"
    if g in ("WR", "TE") and c["receiving_yards"]: return f"{n('receptions')} rec, {n('receiving_yards')} yds, {td('receiving_tds')}"
    if g in DEF:
        tk = c["def_tackles_solo"] + c["def_tackle_assists"]
        out = [f"{round(tk):,} tackles" if tk and first >= 1993 else "", f"{half('def_sacks')} sacks" if c["def_sacks"] and g != "DB" else "",
               f"{n('def_interceptions')} INT" if c["def_interceptions"] and g != "DL" else ""]
        return ", ".join(x for x in out if x)
    if g == "K" and c["fg_made"]: return f"{n('fg_made')} of {n('fg_att')} FG"
    if g == "P" and c["pt_att"]: return f"{c['pt_yards'] / c['pt_att']:.1f} yds a punt"
    return ""


def honors_rows():
    with open(os.path.join(ROOT, "scripts", "facts", "honors.txt")) as fh:
        for ln in fh:
            if ln.strip() and ln[0] != "#":
                name, pos, born, teams, ap, ap2, pb = ln.rstrip("\n").split("|")
                yield name, pos, born, {t.split()[0]: spread(t.split(" ", 1)[1]) for t in teams.split(", ")}, spread(ap), spread(ap2), spread(pb)


def gather(season):
    P, bio = {}, {}
    with open(os.path.join(RAW, "players.csv"), newline="") as fh:
        for r in csv.DictReader(fh):
            bio[r["gsis_id"]] = r
    # seasons since 1999: rosters say who was on which team, box scores split the stats by team
    store = load(STORE)
    store[str(season)] = season_rows(season, os.path.join(RAW, "roster_weekly.csv"))
    names = {r[0]: (r[1], r[2]) for r in load(os.path.join(DATA, "history", "index.json"))["players"]}
    names.update({p["id"]: (p["name"], p["pos"]) for p in load(os.path.join(DATA, "stats.json"))})
    has_page = set(names)

    def add(pid, name, pos):
        if pid not in P:
            name, pos = names.get(pid, (name, pos))
            b = bio.get(pid, {})
            g = GROUP.get(pos, pos)
            if g not in SLOTS and GROUP.get(b.get("position")) in SLOTS:
                pos = b["position"]
                g = GROUP[pos]
            P[pid] = Player(name, pos, g)
            P[pid].born = b.get("birth_date") or ""
        return P[pid]

    for y, rs in sorted(store.items()):
        for pid, name, pos, team, _, wks, active in rs:
            if active:
                o = add(pid, name, pos).on[fr(team)]
                o[int(y)] = o.get(int(y), 0) + wks
    box, sc = box_totals(season), season_scores(season)
    for (pid, y), by in box.items():
        if pid not in names:
            continue
        p = add(pid, *names[pid])
        made = {t: production(p.g, lambda k, c=c: c[k]) if p.g in TOP else 0 for t, c in by.items()}
        whole = sum(max(0, m) for m in made.values())
        for t, c in by.items():
            p.sum[t].update(c)
            p.sumy[t].add(y)
            p.on[t].setdefault(y, c["games"])
            if p.g in TOP and (pid, y) in sc:
                v = sc[pid, y] * (2.5 if p.g in ("K", "P") else 1)
                p.val[t, y] = v * (max(0, made[t]) / whole if whole else 1 / len(by))

    # before 1999
    leg = {}
    for p in glob.glob(os.path.join(DATA, "history", "legacy", "[0-9]*.json")):
        d = load(p)
        ix = {c: i + 2 for i, c in enumerate(d["cols"])}
        for pid, c in d["players"].items():
            leg[pid] = (c, ix)
    for r in load(os.path.join(DATA, "history", "legacy", "index.json"))["players"]:
        has_page.add(r[0])
    ls = legacy_scores(leg)
    for pid, (c, ix) in leg.items():
        p = add(pid, c["name"], c["pos"].split("/")[0])
        p.born = p.born or c.get("born") or ""
        for r in c.get("s", []):
            t = fr(r[1])
            if not t or t == "BCO":
                continue
            p.on[t][r[0]] = 16
            p.sum[t].update({k: r[i] or 0 for k, i in ix.items()})
            p.sumy[t].add(r[0])
            if (pid, r[0]) in ls:
                p.val[t, r[0]] = ls[pid, r[0]][1]
    with open(os.path.join(RAW, "draft_picks.csv"), newline="") as fh:
        for r in csv.DictReader(fh):
            if r["gsis_id"] in P and (r["dr_av"] or r["car_av"]):
                y = int(r["season"])
                P[r["gsis_id"]].av = (drafted_by(r["team"], y), y, f(r["dr_av"]), max(f(r["car_av"]), f(r["dr_av"])), int(f(r["to"]) or y))

    # honors: match each article to a player by name and birthday, then by name and overlapping seasons
    by_name = defaultdict(list)
    for pid, p in P.items():
        by_name[key(p.name)].append(pid)
    by_born = defaultdict(list)
    for pid, p in P.items():
        if p.born:
            by_born[p.born, key(p.name.split()[-1]) or key(p.name)].append(pid)
    lost = 0
    for name, pos, born, teams, ap, ap2, pb in honors_rows():
        low = pos.lower()
        g = WIKI.get(low) or GROUP.get(pos.split(",")[0].upper()) or (pos.upper() if pos.upper() in SLOTS else None)
        ys = set().union(*teams.values())
        c = [i for i in by_name[key(name)] if born and P[i].born == born] or by_born.get((born, key(re.sub(r" (Jr\.|Sr\.|II|III|IV|V)$", "", name).split()[-1])), [])
        if not c:
            # birthdays disagree for some (Walter Payton): the same name on the same team in the same years will do
            c = [i for i in by_name[key(name)] if any(set(P[i].on.get(t, ())) & v for t, v in teams.items()) or not P[i].on and (not born or P[i].born[5:] in ("", born[5:]) or P[i].av and P[i].av[0] in teams)]
        if len(c) > 1:
            c = [max(c, key=lambda i: sum(len(v) for v in P[i].on.values()))]
        if c:
            p = P[c[0]]
        else:
            if g is None:
                lost += 1
                continue
            p = P[next(k for k in ("w-" + key(name), "w-" + key(name) + born[:4], "w-" + key(name) + born) if k not in P)] = Player(name, SHORT.get(low, g if low not in ("end",) else "E"), g)
        if p.g not in SLOTS and g:
            p.g, p.pos = g, SHORT.get(low, g)
        p.wiki = True
        p.ap, p.ap2, p.pb = p.ap | ap, p.ap2 | ap2, p.pb | pb
        for t, v in teams.items():
            for y in v:
                if y < 1999 or not any(y in o for o in p.on.values()):
                    p.on[t].setdefault(y, 1)
    return P, has_page, lost


def hall_flags(P):
    hof = defaultdict(list)
    for m in load(os.path.join(DATA, "legacy", "hof.json"))["m"]:
        if m[2] == "P":
            hof[ALIAS.get(key(m[1]), key(m[1]))].append(m)
    best = {}
    for pid, p in P.items():
        for m in hof.get(key(p.name), []):
            shared = sum(len(p.on.get(t, ())) for t in m[4])
            if shared and shared + 100 * hasattr(p, "wiki") > best.get((m[0], m[1]), (0,))[0]:
                best[m[0], m[1]] = (shared + 100 * hasattr(p, "wiki"), pid)
    for _, pid in best.values():
        P[pid].hof = 1
    return [f"{y} {n}" for n0 in hof.values() for (y, n, *_) in n0 if (y, n) not in best]


def worth(p):
    """{team: (value, basis)} for one player."""
    AP, AP2, PB = 4, 2.5, 1.5
    if p.av:
        dt, dy, dav, cav, to = p.av
        if not p.on:  # no roster, stats, or article: all that's known is the AV with the team that drafted him
            p.on[dt] = {y: 1 for y in range(dy, to + 1)} if dav >= cav * 0.95 else {}
        rest = sum(len(v) for t, v in p.on.items() if t != dt) or 1
    out, honored = {}, p.hof or p.ap or p.ap2 or p.pb
    for t, ys in p.on.items():
        vals, basis = [], Counter()
        for y, wk in ys.items():
            most = max(p.on, key=lambda q, y=y: (p.on[q].get(y, 0), len(p.on[q])))  # a traded player's honors go to one team
            mine = most == t
            up = (AP if y in p.ap else AP2 if y in p.ap2 else 0) + (PB if y in p.pb else 0) if mine else 0
            if (t, y) in p.val:
                vals.append(p.val[t, y] + up)
                basis["s"] += 1
            elif p.g in TOP and y >= (1993 if p.g in DEF else 1999) and not up:
                continue  # on the roster without a stat
            elif p.av:
                vals.append(0.85 * (p.av[2] / max(1, len(ys)) if t == p.av[0] else (p.av[3] - p.av[2]) / rest) + up)
                basis["v"] += 1
            elif honored:
                vals.append(13 if y in p.ap and mine else 11 if y in p.ap2 and mine else 9.5 if y in p.pb and mine else 6 if p.hof else 4.5)
                basis["h"] += 1
        if not vals:
            continue
        vals.sort(reverse=True)
        v = sum(x * 0.95 ** i for i, x in enumerate(vals))
        out[t] = [v, basis.most_common(1)[0][0]]
    whole = sum(v for v, _ in out.values())
    for o in out.values():
        o[0] += p.hof * 20 * o[0] / whole if whole else 0
    return out


def best_team(rows):
    """Overall of the best lineup: the same slots and weights as web/alltime.js."""
    by = defaultdict(list)
    for r in rows:
        by[r[2]].append(r[5])
    n = {"QB": 1, "RB": 1, "WR": 2, "TE": 1, "OL": 5, "DL": 4, "LB": 3, "DB": 4, "K": 1, "P": 1}
    w = {"QB": 3, "K": 0.5, "P": 0.5}
    tot = sum(w.get(g, 1) * sum(by[g][:k]) for g, k in n.items()) + max(by["RB"][1], by["WR"][2], by["TE"][1])
    return round(tot / (sum(w.get(g, 1) * k for g, k in n.items()) + 1), 1)


def main():
    season = load(os.path.join(DATA, "meta.json"))["season"]
    P, has_page, lost = gather(season)
    no_hall = hall_flags(P)
    ranked = defaultdict(list)
    for pid, p in P.items():
        if p.g in SLOTS:
            for t, (v, b) in worth(p).items():
                ranked[p.g].append((v, pid, t, b))
    teams = defaultdict(list)
    for g, rs in ranked.items():
        rs.sort(key=lambda r: (-r[0], r[1], r[2]))
        n, seen = 32 * SLOTS[g], Counter()
        for i, (v, pid, t, b) in enumerate(rs):
            rating = max(50, round(99 - 17 * (i / n) ** 0.6))
            if seen[t] >= KEEP[g] or v <= 0:
                continue
            seen[t] += 1
            p = P[pid]
            ys = p.on[t]
            lead = {y for y in ys if max(p.on, key=lambda q, y=y: (p.on[q].get(y, 0), len(p.on[q]))) == t}
            hon = [p.hof, len(p.ap & lead), len(p.ap2 & lead), len(p.pb & lead)]
            text = line(g, p.sum[t], min(p.sumy[t])) if p.sumy[t] else ""
            teams[t].append([pid, p.name, g, p.pos, spans(ys, season), rating, hon, text, b, int(pid in has_page)])
    index = {}
    for t, rs in sorted(teams.items()):
        rs.sort(key=lambda r: -r[5])
        dump(os.path.join(OUT, f"{t}.json"), {"p": rs})
        index[t] = [best_team(rs), len(rs)]
    dump(os.path.join(OUT, "index.json"), {"season": season, "teams": index})
    print(f"alltime: {sum(v[1] for v in index.values())} players on {len(index)} teams; {lost} honors rows without a position;"
          f" Hall of Famers not placed: {len(no_hall)} {', '.join(no_hall[:80])}")
    if "--show" in sys.argv:
        for g, rs in ranked.items():
            print(g, len(rs), "; ".join(f"{P[i].name} {t} {v:.0f}{b}" for v, i, t, b in rs[:30]))


if __name__ == "__main__":
    main()
