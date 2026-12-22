"""PPR fantasy points for every playoff game, for playoff fantasy (web/pofantasy.js and accounts/fumbull_accounts.py).

  {"season": 2026, "games": {"19_CAR_LA": {"st": "live"|"final", "p": {player id: [points, "stat line"]}}}}

Games are keyed by nflverse week (19 to 22) and the two teams in alphabetical order, so ESPN and nflverse agree even when
they list home and away differently (the Super Bowl). A player missing from a game's "p" didn't record a stat: 0 points.

Two files, and nflverse's game always wins:
  web/data/pofantasy.json       official stats, from this script in the daily refresh (tracked in git)
  web/data/pofantasy-live.json  during and right after games, from ESPN's public game summary through live_scores.py ->
                                save_live() (not tracked in git)
Scoring is PPR, with 2-point conversions and return touchdowns, and fantasy.py's rules for kickers and team defenses. Every
lost fumble costs 2, returns included (nflverse's own fantasy points skip those), so points don't move overnight.
Checked on the 13 playoff games of the 2025 season: the two sources gave every player and team the same points.
Standard library only.
"""
import csv
import json
import os
import re
import sys

from fantasy import GROUP, SKILL, dst_week, kicker_week, num, pa_points

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA, RAW = os.path.join(ROOT, "web", "data"), os.path.join(ROOT, "raw")
OUT, LIVE = os.path.join(DATA, "pofantasy.json"), os.path.join(DATA, "pofantasy-live.json")


def key(week, a, b):
    return "_".join([str(int(week)), *sorted((a, b))])


def plural(n, one, many=None):
    return f"{n:g} {one if n == 1 else many or one + 's'}"


# ---------- stat lines, the same for both sources ----------
def skill_line(s):
    """s: {cmp, att, pyd, ptd, int, car, ryd, rtd, rec, reyd, retd, sttd, two, fl}"""
    v = lambda k: s.get(k) or 0
    out = []
    if v("att"):
        out.append(f"{v('cmp'):g}/{v('att'):g}, {v('pyd'):g} pass yds" + (f", {v('ptd'):g} pass TD" if v("ptd") else "") + (f", {v('int'):g} int" if v("int") else ""))
    if v("car") or v("rtd"):
        out.append(f"{v('ryd'):g} rush yds" + (f", {v('rtd'):g} rush TD" if v("rtd") else ""))
    if v("rec") or v("retd"):
        out.append(f"{v('rec'):g} rec, {v('reyd'):g} yds" + (f", {v('retd'):g} TD" if v("retd") else ""))
    if v("sttd"):
        out.append(plural(v("sttd"), "return TD"))
    if v("two"):
        out.append(plural(v("two"), "2-pt conversion"))
    if v("fl"):
        out.append(plural(v("fl"), "lost fumble"))
    return "; ".join(out)


def skill_points(s):
    v = lambda k: s.get(k) or 0
    return round(v("pyd") * 0.04 + v("ptd") * 4 - v("int") * 2 + (v("ryd") + v("reyd")) * 0.1 + (v("rtd") + v("retd") + v("sttd")) * 6
                 + v("rec") + v("two") * 2 - v("fl") * 2, 1)


def kick_line(fgm, fga, xpm, xpa):
    return f"{fgm:g}/{fga:g} FG, {xpm:g}/{xpa:g} XP"


def dst_line(w):
    return ", ".join([f"{w['pa']:g} allowed"] + [plural(w[k], n, m) for k, n, m in (("dsk", "sack", None), ("dint", "int", None),
                     ("fr", "fumble rec", "fumble recs"), ("blk", "blocked kick", None), ("sfty", "safety", "safeties"), ("dtd", "TD", None)) if w[k]])


# ---------- nflverse, the morning after ----------
def official(players, teams, games):
    """Rows of stats_player_week, stats_team_week, and games.csv (one season's) -> {game key: {"st", "p"}}."""
    out, score = {}, {}
    for g in games:
        if g["game_type"] != "REG" and g["result"] != "":
            k = key(g["week"], g["away_team"], g["home_team"])
            score[k] = {g["away_team"]: num(g["home_score"]), g["home_team"]: num(g["away_score"])}  # points each team allowed
    fumble_tds = {}  # nflverse's def_tds leaves out fumbles returned for a touchdown
    for r in players:
        if r["season_type"] == "POST" and num(r["fumble_recovery_tds"]) and GROUP.get(r["position"]) in ("DL", "LB", "DB"):
            k = key(r["week"], r["team"], r["opponent_team"]), r["team"]
            fumble_tds[k] = fumble_tds.get(k, 0) + num(r["fumble_recovery_tds"])
    for r in teams:
        k = key(r["week"], r["team"], r["opponent_team"]) if r["season_type"] == "POST" else None
        if k in score:
            w = dst_week(r, score[k][r["team"]])
            more = fumble_tds.get((k, r["team"]), 0)
            w.update(dtd=w["dtd"] + more, ppr=w["ppr"] + 6 * more)
            out.setdefault(k, {"st": "final", "p": {}})["p"]["DEF-" + r["team"]] = [w["ppr"], dst_line(w)]
    for r in players:
        pos = SKILL.get(r["position"])
        k = key(r["week"], r["team"], r["opponent_team"]) if pos and r["season_type"] == "POST" else None
        if k not in out:
            continue
        if pos == "K":
            pts, line = kicker_week(r)["ppr"], kick_line(*(num(r[x]) for x in ("fg_made", "fg_att", "pat_made", "pat_att")))
        else:
            x = {"cmp": num(r["completions"]), "att": num(r["attempts"]), "pyd": num(r["passing_yards"]), "ptd": num(r["passing_tds"]),
                 "int": num(r["passing_interceptions"]), "car": num(r["carries"]), "ryd": num(r["rushing_yards"]), "rtd": num(r["rushing_tds"]),
                 "rec": num(r["receptions"]), "reyd": num(r["receiving_yards"]), "retd": num(r["receiving_tds"]), "sttd": num(r["special_teams_tds"]),
                 "two": sum(num(r[y + "_2pt_conversions"]) for y in ("passing", "rushing", "receiving")), "fl": num(r["fumbles_lost_total"])}
            pts, line = skill_points(x), skill_line(x)
        if line or pts:
            out[k]["p"][r["player_id"]] = [pts, line]
    # a game counts once both teams' rows are in
    return {k: g for k, g in out.items() if sum(i.startswith("DEF-") for i in g["p"]) == 2}


# ---------- ESPN's game summary, during games ----------
TWO = re.compile(r"\((.+?) (?:Pass to (.+?)|Run) for Two-Point Conversion\)", re.I)
FG = re.compile(r"^(.+?) (\d+) Yd Field Goal", re.I)


def from_summary(d, fix):
    """({team: {player name: {"jersey", "s": stats}}}, {team: D/ST week}) from one ESPN game summary. fix: ESPN team id -> nflverse's."""
    people, tot = {}, {}
    for t in d["boxscore"].get("players") or []:
        ab = fix(t["team"]["abbreviation"])
        for grp in t.get("statistics") or []:
            for a in grp.get("athletes") or []:
                who, r = a["athlete"], dict(zip(grp["labels"], a.get("stats") or []))
                if not r:
                    continue
                s = people.setdefault(ab, {}).setdefault(who["displayName"], {"jersey": str(who.get("jersey") or ""), "s": {}})["s"]
                pair = lambda k, r=r: [num(x) for x in (r.get(k) or "0/0").split("/")]
                if grp["name"] == "passing":
                    s["cmp"], s["att"] = pair("C/ATT")
                    s.update(pyd=num(r.get("YDS")), ptd=num(r.get("TD")), int=num(r.get("INT")))
                elif grp["name"] == "rushing":
                    s.update(car=num(r.get("CAR")), ryd=num(r.get("YDS")), rtd=num(r.get("TD")))
                elif grp["name"] == "receiving":
                    s.update(rec=num(r.get("REC")), reyd=num(r.get("YDS")), retd=num(r.get("TD")))
                elif grp["name"] == "fumbles":
                    s["fl"] = num(r.get("LOST"))
                elif grp["name"] in ("kickReturns", "puntReturns"):
                    s["sttd"] = s.get("sttd", 0) + num(r.get("TD"))
                elif grp["name"] == "kicking":
                    s["fgm"], s["fga"] = pair("FG")
                    s["xpm"], s["xpa"] = pair("XP")
    for t in d["boxscore"].get("teams") or []:
        tot[fix(t["team"]["abbreviation"])] = {x["name"]: x.get("displayValue") or "" for x in t.get("statistics") or []}
    comp = d["header"]["competitions"][0]["competitors"]
    score = {fix(c["team"]["abbreviation"]): num(c.get("score")) for c in comp}
    dst = {}
    for t in score:
        o = next(x for x in score if x != t)
        x = tot.get(o, {})
        dst[t] = {"dsk": num((x.get("sacksYardsLost") or "0").split("-")[0]), "dint": num(x.get("interceptions")), "fr": num(x.get("fumblesLost")),
                  "sfty": 0, "blk": 0, "dtd": 0, "pa": score[o]}
    for p in d.get("scoringPlays") or []:
        t, kind, text = fix(p["team"]["abbreviation"]), (p.get("type") or {}).get("text") or "", p.get("text") or ""
        mine = people.get(t, {})
        if t not in dst:
            continue
        if "safety" in kind.lower():
            dst[t]["sfty"] += 1
        elif (p.get("scoringType") or {}).get("name") == "touchdown" and not re.match(r"(passing|rushing) touchdown", kind, re.I):
            dst[t]["dtd"] += 1
        for name in filter(None, (TWO.search(text) or re.match("()", "")).groups()):
            if name in mine:
                mine[name]["s"]["two"] = mine[name]["s"].get("two", 0) + 1
        m = FG.match(text)
        if m and m[1] in mine:
            k = "fg50" if int(m[2]) >= 50 else "fg40" if int(m[2]) >= 40 else None
            if k:
                mine[m[1]]["s"][k] = mine[m[1]]["s"].get(k, 0) + 1
    for dr in (d.get("drives") or {}).get("previous") or []:
        ab = fix((dr.get("team") or {}).get("abbreviation") or "")
        for p in dr.get("plays") or []:
            kind = (p.get("type") or {}).get("text") or ""
            if re.search(r"blocked (field goal|punt)", kind, re.I) and ab in dst:
                other = next(x for x in dst if x != ab)
                dst[other]["blk"] += 1
                if "field goal" in kind.lower():  # a blocked try costs the kicker nothing, as in fantasy.py
                    k = next((x for x in people.get(ab, {}).values() if x["s"].get("fga")), None)
                    if k:
                        k["s"]["fgb"] = k["s"].get("fgb", 0) + 1
    return people, dst


def kick_points(s):
    v = lambda k: s.get(k) or 0
    return 3 * v("fgm") + v("fg40") + 2 * v("fg50") + v("xpm") - max(0, v("fga") - v("fgm") - v("fgb")) - (v("xpa") - v("xpm"))


def dst_points(w):
    return w["dsk"] + 2 * (w["dint"] + w["fr"] + w["sfty"] + w["blk"]) + 6 * w["dtd"] + pa_points(w["pa"])


def score_summary(d, fix, find):
    """{player id: [points, line]} from a game summary. find(team, name, jersey) -> nflverse id or None."""
    people, dst = from_summary(d, fix)
    out = {"DEF-" + t: [dst_points(w), dst_line(w)] for t, w in dst.items()}
    for t, mine in people.items():
        for name, x in mine.items():
            pid, s = find(t, name, x["jersey"]), x["s"]
            if not pid:
                continue
            if s.get("fga") or s.get("xpa"):
                out[pid] = [kick_points(s), kick_line(s.get("fgm", 0), s.get("fga", 0), s.get("xpm", 0), s.get("xpa", 0))]
            else:
                line = skill_line(s)
                if line:
                    out[pid] = [skill_points(s), line]
    return out


def read(path):
    try:
        with open(path) as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def write(path, obj):
    tmp = os.path.join(DATA, f".live.{os.path.basename(path)}.tmp")
    with open(tmp, "w") as f:
        json.dump(obj, f, separators=(",", ":"))
    os.chmod(tmp, 0o644)
    os.replace(tmp, path)


def save_live(season, week, summary, st, fix, index):
    """Called by live_scores.py with each playoff game's summary. index: its roster_index()."""
    by_jersey, by_name, norm = index

    def find(team, name, jersey):
        last = norm(name).split()[-1:]
        hit = [x for x in by_jersey.get((team, jersey), []) if norm(x["name"]).split()[-1:] == last]
        return hit[0]["id"] if hit else by_name.get((team, norm(name))) or by_name.get(("*", norm(name)))

    got = score_summary(summary, fix, find)
    teams = [i[4:] for i in got if i.startswith("DEF-")]
    if len(teams) != 2 or not summary.get("drives"):
        return  # not started, or an odd answer: keep what's there
    old = read(LIVE)
    all_games = old.get("games", {}) if old.get("season") == season else {}
    all_games[key(week, *teams)] = {"st": "final" if st == "final" else "live", "p": got}
    write(LIVE, {"season": season, "games": all_games})


def main():
    def rows(name):
        with open(os.path.join(RAW, name), newline="", encoding="utf-8") as f:
            return list(csv.DictReader(f))
    season = str(sys.argv[1] if len(sys.argv) > 1 else read(os.path.join(DATA, "meta.json"))["season"])
    games = official(rows("stats_player_week.csv"), rows("stats_team_week.csv"), [g for g in rows("games.csv") if g["season"] == season])
    write(OUT, {"season": int(season), "games": games})
    print(f"playoff fantasy: {len(games)} finished playoff games")


if __name__ == "__main__":
    main()
