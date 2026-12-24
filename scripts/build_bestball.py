#!/usr/bin/env python3
"""The player list for best ball drafts: web/data/bestball.json, read by the draft room (web/bestball.js) and by the
accounts server, which checks picks against it, ranks it for each league's own lineup and scoring, and autopicks from it.

  {"season": 2027, "players": [[id, name, pos, team, age next September, [proj PPR, half, standard], [rank PPR, half, standard]], ...],
   "more": the same rows for kickers and team defenses, unranked, for leagues that use them,
   "cols": {"skill": [stats], "K": [...], "DEF": [...]}, "st": {id: [projected season total for each of those stats]},
   "bye": [season, {team: week off}],
   "inj": {id: "IR", "Out", "Doubtful", or "Questionable"},  for full leagues' lineups and injured reserve
   "dyn": {id: dynasty value, 0 to 10,000},  Dynasty Dealer's, from values.json, to rank players in dynasty leagues
   "rook": [ids of the newest rookie class]}

The last stat in each list, "other", is points that no setting changes (2-point conversions, return touchdowns, and what last
season's totals don't break down; for defenses, points allowed). Projections follow the draft kit (web/draftkit.js): points per
game this season and last (last counts half), weighted by games played, times 17, adjusted for age. The rank is by points
over the last player a 12-team best ball league would start or lean on at the position. Players on a roster without enough
games to project are listed after everyone else, with a projection of 0, so they can still be drafted by name.
The weeks off are this season's until the NFL releases the next schedule in May; the draft room says which year they are.
Kickers and defenses repeat little of one season in the next, so theirs keep a third of the gap to the average (STEADY).
Usage: python3 scripts/build_bestball.py   (after build_data.py; raw/games.csv has the schedule; raw/roster.csv and
raw/roster_next.csv add the players without stats)
"""
import csv
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA, RAW = os.path.join(ROOT, "web", "data"), os.path.join(ROOT, "raw")
POS = ("QB", "RB", "WR", "TE")
FORMATS = ("ppr", "half", "std")
DEPTH = {"QB": 18, "RB": 40, "WR": 54, "TE": 16}  # the replacement player at each position in a 12-team best ball league
PEAK = {"QB": 36, "RB": 27, "WR": 30, "TE": 31}
COLS = {"skill": ("pyd", "ptd", "int", "ryd", "rtd", "rec", "reyd", "retd", "fl", "other"),
        "K": ("fg", "fg40", "fg50", "fgmiss", "xp", "xpmiss", "other"), "DEF": ("dsk", "dint", "fr", "sfty", "blk", "dtd", "other")}
PPR = {"pyd": 0.04, "ptd": 4, "int": -2, "ryd": 0.1, "rtd": 6, "rec": 1, "reyd": 0.1, "retd": 6, "fl": -2, "fg": 3, "fg40": 4, "fg50": 5,
       "fgmiss": -1, "xp": 1, "xpmiss": -1, "dsk": 1, "dint": 2, "fr": 2, "sfty": 2, "blk": 2, "dtd": 6, "other": 1}
TREND = {"pyd": "passing_yards", "ptd": "passing_tds", "ryd": "rushing_yards", "rtd": "rushing_tds", "rec": "receptions",
         "reyd": "receiving_yards", "retd": "receiving_tds"}
STEADY = 0.35
MIN_GAMES = 4  # this season's games plus half of last season's


def load(name):
    with open(os.path.join(DATA, name)) as f:
        return json.load(f)


def age_factor(pos, age):
    """draftkit.js's age curve, for the age a player will be next September."""
    if not age or age <= PEAK[pos]:
        return 1.05 if age and age <= 23 else 1
    return max(0.7, 1 - 0.08 * (age - PEAK[pos]))


def last_season(trends, pid, season):
    """(games, [points per game in each format]) for one season, or (0, None)."""
    row = trends["players"].get(pid)
    ix = {k: i + 2 for i, k in enumerate(trends["cols"])}
    r = next((x for x in reversed(row[2]) if x[0] == season), None) if row else None
    if not r or not r[ix["games"]]:
        return 0, None
    g, std, ppr = r[ix["games"]], r[ix["fantasy_points"]] or 0, r[ix["fantasy_points_ppr"]] or 0
    return g, [ppr / g, (ppr + std) / 2 / g, std / g]


def stats(kind, weeks):
    """Totals of COLS[kind] over some of players.json's weeks, with "other" making up the rest of their PPR points."""
    t = lambda k: sum(w.get(k) or 0 for w in weeks)
    if kind == "K":
        s = {"fg": t("fgm") - t("fg40") - t("fg50"), "fg40": t("fg40"), "fg50": t("fg50"), "fgmiss": t("fga") - t("fgm"), "xp": t("xpm"), "xpmiss": t("xpa") - t("xpm")}
    elif kind == "DEF":
        s = {k: t(k) for k in COLS["DEF"][:-1]}
    else:
        s = {**{k: t(k) for k in ("pyd", "ptd", "int", "ryd", "rtd", "rec", "fl")}, "reyd": t("yd"), "retd": t("td")}
    s["other"] = t("ppr") - sum(v * PPR[k] for k, v in s.items())
    return s


def last_stats(trends, pid, season):
    """The same per game for last season, from what trends.json has."""
    row = next(x for x in reversed(trends["players"][pid][2]) if x[0] == season)
    v = {k: row[i + 2] or 0 for i, k in enumerate(trends["cols"])}
    s = {k: v[c] for k, c in TREND.items()}
    s["other"] = v["fantasy_points_ppr"] - sum(x * PPR[k] for k, x in s.items())
    return {k: x / v["games"] for k, x in s.items()}


def kickers_and_defenses(st):
    """Rows for "more", adding their projected stats to st."""
    rows = []
    for kind in ("K", "DEF"):
        ps = [p for p in load("players.json") if p["pos"] == kind]
        per = {p["id"]: {k: v / len(p["wk"]) * 17 for k, v in stats(kind, p["wk"]).items()} for p in ps if len(p["wk"]) >= MIN_GAMES}
        full = [per[p["id"]] for p in ps if len(p["wk"]) >= 8] or list(per.values())
        avg = {k: sum(s[k] for s in full) / max(1, len(full)) for k in COLS[kind]}
        for p in ps:
            pts = 0
            if p["id"] in per:
                s = {k: avg[k] + STEADY * (per[p["id"]][k] - avg[k]) for k in COLS[kind]}
                pts = round(sum(v * PPR[k] for k, v in s.items()), 1)
                st[p["id"]] = [round(s[k], 1) for k in COLS[kind]]
            rows.append([p["id"], p["name"], kind, p.get("team") or "", int(p["age"]) + 1 if p.get("age") else 0, [pts] * 3, [0, 0, 0]])
    return sorted(rows, key=lambda r: (-r[5][0], r[1]))


def byes(season):
    """[season, {team: its week off}] from raw/games.csv: next season's once the whole schedule is in, else this season's."""
    with open(os.path.join(RAW, "games.csv"), newline="") as f:
        reg = [g for g in csv.DictReader(f) if g["game_type"] == "REG" and g["season"] in (str(season), str(season + 1))]
    for y in (season + 1, season):
        weeks = {}
        for g in reg:
            if g["season"] == str(y):
                for t in (g["home_team"], g["away_team"]):
                    weeks.setdefault(t, set()).add(int(g["week"]))
        last = max((max(w) for w in weeks.values()), default=0)
        off = {t: [k for k in range(1, last + 1) if k not in w] for t, w in sorted(weeks.items())}
        if len(off) == 32 and all(len(x) == 1 for x in off.values()):
            return [y, {t: x[0] for t, x in off.items()}]
    return [season, {}]


def hurt():
    """{id: status}: injured reserve from the rosters, and the rest from the latest injury report."""
    out = {}
    for p in load("players.json"):
        i = p.get("inj") or {}
        st = i.get("status") or i.get("lastStatus")
        if st in ("Out", "Doubtful", "Questionable") and (i.get("status") or st == "Out"):  # last week's lighter tags have expired
            out[p["id"]] = st
    path = os.path.join(RAW, "roster.csv")
    if os.path.exists(path):
        with open(path, newline="") as f:
            out.update({r["gsis_id"]: "IR" for r in csv.DictReader(f) if r["status"] == "RES" and r["gsis_id"]})
    return out


def dynasty(rows):
    """({id: dynasty value}, [ids of the newest rookies]). values.json goes by our id when we had one, and by Sleeper's when not,
    so the rosters' Sleeper ids find most of the rest, and a name and position the last few."""
    path = os.path.join(DATA, "values.json")
    if not os.path.exists(path):
        return {}, []
    V, sleeper, entry = load("values.json"), {}, {}
    for name in ("roster.csv", "roster_next.csv"):
        path = os.path.join(RAW, name)
        if os.path.exists(path):
            with open(path, newline="") as f:
                for r in csv.DictReader(f):
                    if r["gsis_id"]:
                        sleeper[r["gsis_id"]] = r.get("sleeper_id") or sleeper.get(r["gsis_id"])
                        entry[r["gsis_id"]] = r.get("entry_year") or ""
    named = {(w[0].lower(), w[1]): k for k, w in V.get("who", {}).items()}
    out = {}
    for r in rows:
        v = V["dyn"].get(r[0]) or V["dyn"].get(f"sl:{sleeper.get(r[0])}") or V["dyn"].get(named.get((r[1].lower(), r[2])))
        if v:
            out[r[0]] = v
    newest = max((entry[r[0]] for r in rows if r[0] in entry), default="")
    return out, sorted(r[0] for r in rows if newest and entry.get(r[0]) == newest)


def main():
    season, trends = load("meta.json")["season"], load(os.path.join("history", "trends.json"))
    pool = {}
    for p in load("players.json"):
        if p["pos"] in POS:
            pool[p["id"]] = {"name": p["name"], "pos": p["pos"], "team": p.get("team") or "", "age": int(p.get("age") or 0), "wk": p["wk"]}
    for name in ("roster_next.csv", "roster.csv"):  # next season's rosters, once nflverse has them, win for teams and rookies
        path = os.path.join(RAW, name)
        if not os.path.exists(path):
            continue
        with open(path, newline="") as f:
            for r in csv.DictReader(f):
                pid = r["gsis_id"]
                if not pid or r["position"] not in POS or r["status"] in ("CUT", "RET"):
                    continue
                if pid in pool:
                    if name == "roster_next.csv":
                        pool[pid]["team"] = r["team"]
                else:
                    born = r.get("birth_date") or ""
                    pool[pid] = {"name": r["full_name"], "pos": r["position"], "team": r["team"], "age": season - int(born[:4]) if born else 0, "wk": []}
    rows, st = [], {}
    for pid, p in pool.items():
        g, (pg, prev) = len(p["wk"]), last_season(trends, pid, season - 1)
        w, age = g + pg / 2, p["age"] + 1 if p["age"] else 0
        proj = [0, 0, 0]
        if w >= MIN_GAMES:
            f = age_factor(p["pos"], age)
            proj = [round((sum(x.get(k) or 0 for x in p["wk"]) + (prev[i] * pg / 2 if prev else 0)) / w * f * 17, 1) for i, k in enumerate(FORMATS)]
            s, old = stats("skill", p["wk"]), last_stats(trends, pid, season - 1) if prev else {}
            st[pid] = [round((s[k] + old.get(k, 0) * pg / 2) / w * f * 17, 1) for k in COLS["skill"]]
        rows.append([pid, p["name"], p["pos"], p["team"], age, proj, [0, 0, 0]])
    for i in range(len(FORMATS)):
        base = {}
        for pos in POS:
            best = sorted((r[5][i] for r in rows if r[2] == pos), reverse=True)
            base[pos] = best[min(DEPTH[pos], len(best)) - 1] if best else 0
        for n, r in enumerate(sorted(rows, key=lambda r: (r[5][i] <= 0, base[r[2]] - r[5][i], r[1])), 1):
            r[6][i] = n
    rows.sort(key=lambda r: r[6][0])
    more = kickers_and_defenses(st)
    ids, inj, (dyn, rook) = {r[0] for r in rows + more}, hurt(), dynasty(rows)
    with open(os.path.join(DATA, "bestball.json"), "w") as f:
        json.dump({"season": season + 1, "players": rows, "more": more, "cols": COLS, "st": st, "bye": byes(season),
                   "inj": {k: v for k, v in sorted(inj.items()) if k in ids}, "dyn": dyn, "rook": rook}, f, separators=(",", ":"), ensure_ascii=False)
    print(f"bestball: {len(rows)} players for {season + 1}, {sum(r[5][0] > 0 for r in rows)} projected, plus {len(more)} kickers and defenses")


if __name__ == "__main__":
    main()
