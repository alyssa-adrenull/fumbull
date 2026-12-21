"""NFL and college history pages: the Hall of Fame (#hof), every Super Bowl (#superbowls), franchise timelines
(#franchises, #franchise-<TEAM>), and college trophies and awards (#college-awards).

Inputs:
  scripts/facts/hof.txt         Hall of Fame classes (hand-compiled public facts)
  scripts/facts/superbowls.txt  each Super Bowl's stadium, city, and MVP (hand-compiled public facts)
  scripts/facts/champions.txt   NFL, AFL, and AAFC champions before the Super Bowl decided it
  scripts/facts/franchises.txt  franchise names over the years
  scripts/facts/cfb_awards.txt  college award winners
  raw/nfl_games_538.csv         FiveThirtyEight's NFL games, 1920 to 2020 (CC BY 4.0), for seasons before 1999
  raw/games.csv                 nfldata schedules and results, 1999 on
  web/data/coaches.json         head coaches since 1999 (build_coaches.py)
  web/data/history/index.json   career page ids, to link players who played since 1999
  web/data/cfb/players.json, teams.json   this season's college players and teams, to link award winners

Writes web/data/legacy/{hof,superbowls,franchises,cfbawards}.json. Cheap; runs with the daily refresh.
Pre-1999 player stats are not used here.
"""
import csv, json, os, urllib.request
from collections import defaultdict

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
FACTS = os.path.join(ROOT, "scripts", "facts")
RAW = os.path.join(ROOT, "raw")
WEB = os.path.join(ROOT, "web", "data")
OUT = os.path.join(WEB, "legacy")
URL538 = "https://raw.githubusercontent.com/fivethirtyeight/nfl-elo-game/master/data/nfl_games.csv"
TEAMS = "ARI ATL BAL BUF CAR CHI CIN CLE DAL DEN DET GB HOU IND JAX KC LA LAC LV MIA MIN NE NO NYG NYJ PHI PIT SEA SF TB TEN WAS".split()
M538 = {"WSH": "WAS", "LAR": "LA", "OAK": "LV"}
MNOW = {"OAK": "LV", "SD": "LAC", "STL": "LA"}
AFL = {"BUF", "DEN", "KC", "LAC", "LV", "NE", "NYJ", "TEN", "MIA", "CIN"}


def facts(name):
    with open(os.path.join(FACTS, name), encoding="utf-8") as f:
        return [ln.rstrip("\n").split("|") for ln in f if ln.strip() and not ln.startswith("#")]


def load_json(*p):
    try:
        with open(os.path.join(WEB, *p), encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


def num(v):
    try:
        return int(float(v))
    except (TypeError, ValueError):
        return None


def league_of(t, s):
    if t in ("CLE", "SF") and s <= 1949:
        return "AAFC"
    if t in AFL and 1960 <= s <= 1969:
        return "AFL"
    return "NFL"


def games():
    """Every game as dicts: season, date, home, away, hs, as, po (round or ''), neutral, gid. 538 before 1999, nfldata after."""
    p538 = os.path.join(RAW, "nfl_games_538.csv")
    if not os.path.exists(p538):
        os.makedirs(RAW, exist_ok=True)
        with urllib.request.urlopen(URL538, timeout=120) as r, open(p538, "wb") as f:
            f.write(r.read())
    out = []
    with open(p538, newline="") as f:
        for x in csv.DictReader(f):
            s = int(x["season"])
            if s >= 1999:
                continue
            h, a = M538.get(x["team1"], x["team1"]), M538.get(x["team2"], x["team2"])
            out.append({"season": s, "date": x["date"], "home": h, "away": a, "hs": num(x["score1"]), "as": num(x["score2"]),
                        "po": "P" if x["playoff"] == "1" else "", "neutral": x["neutral"] == "1", "gid": None})
    with open(os.path.join(RAW, "games.csv"), newline="") as f:
        for x in csv.DictReader(f):
            s = int(x["season"])
            if s < 1999:
                continue
            h, a = MNOW.get(x["home_team"], x["home_team"]), MNOW.get(x["away_team"], x["away_team"])
            gt = x["game_type"]
            out.append({"season": s, "date": x["gameday"], "home": h, "away": a, "hs": num(x["home_score"]), "as": num(x["away_score"]),
                        "po": "" if gt == "REG" else gt, "neutral": x["location"] == "Neutral", "gid": x["game_id"]})
    return out


def career_index():
    h = load_json("history", "index.json") or {"players": []}
    by = defaultdict(list)
    for r in h["players"]:
        by[r[1].lower()].append(r)
    return by


def find_career(by, name, lo, hi):
    """Career page id for a name whose first season is between lo and hi (inclusive), if exactly one fits."""
    hits = [r for r in by.get(name.lower(), []) if lo <= r[3] <= hi]
    return hits[0][0] if len(hits) == 1 else None


def eras():
    e = defaultdict(list)
    for t, y, n in facts("franchises.txt"):
        e[t].append([int(y), n])
    return e


def name_in(E, t, s):
    if t not in E:
        return t
    n = E[t][0][1]
    for y, nm in E[t]:
        if y <= s:
            n = nm
    return n


def build_hof(by):
    rows = []
    for cls, name, kind, pos, teams in facts("hof.txt"):
        c = int(cls)
        cid = find_career(by, name, 1975, c - 5) if kind == "P" else None
        rows.append([c, name, kind, pos, teams.split(" ") if teams else [], cid])
    return rows


def build_superbowls(G, by, E):
    sbf = {int(r[1]): r for r in facts("superbowls.txt")}
    out = []
    by_season = defaultdict(list)
    for g in G:
        if g["po"]:
            by_season[g["season"]].append(g)
    for s in sorted(sbf):
        f = sbf[s]
        ps = by_season.get(s, [])
        g = None
        if s >= 1999:
            g = next((x for x in ps if x["po"] == "SB"), None)
        elif ps:
            g = max(ps, key=lambda x: x["date"])
        row = {"n": f[0], "season": s, "stadium": f[2], "city": f[3]}
        if g and g["hs"] is not None and g["as"] is not None and (g["hs"] or g["as"]):
            w, l, ws, ls = (g["home"], g["away"], g["hs"], g["as"]) if g["hs"] > g["as"] else (g["away"], g["home"], g["as"], g["hs"])
            row.update({"date": g["date"], "w": w, "l": l, "ws": ws, "ls": ls, "wn": name_in(E, w, s), "ln": name_in(E, l, s), "gid": g["gid"]})
            if f[4]:
                names, poss = f[4].split(" & "), f[5].split(" & ")
                row["mvp"] = [[n, poss[i] if i < len(poss) else poss[0], f[6], find_career(by, n, 1980, s)] for i, n in enumerate(names)]
        elif g:
            row.update({"date": g["date"], "w": None})
        else:
            row["w"] = None  # not played yet
        out.append(row)
    return out


def build_franchises(G, E, by, hof, sbs):
    champs = defaultdict(dict)  # season -> league -> team
    for s, lg, t in facts("champions.txt"):
        champs[int(s)][lg] = t
    for sb in sbs:
        if sb.get("w"):
            champs[sb["season"]]["SB"] = sb["w"]
    seasons = defaultdict(dict)  # team -> season -> row
    po_games = defaultdict(list)
    for g in G:
        if g["hs"] is None or g["as"] is None:
            continue
        if g["po"]:
            po_games[g["season"]].append(g)
            continue
        for t, pf, pa in ((g["home"], g["hs"], g["as"]), (g["away"], g["as"], g["hs"])):
            if t not in TEAMS:
                continue
            r = seasons[t].setdefault(g["season"], {"w": 0, "l": 0, "t": 0, "pf": 0, "pa": 0, "pw": 0, "pl": 0, "fin": ""})
            r["pf"] += pf
            r["pa"] += pa
            r["w" if pf > pa else "l" if pf < pa else "t"] += 1
    # playoffs
    for s, ps in po_games.items():
        ps.sort(key=lambda x: x["date"])
        sb_game = None
        if s >= 1999:
            sb_game = next((x for x in ps if x["po"] == "SB"), None)
        elif s >= 1966:
            sb_game = ps[-1]
        teams = {t for g in ps for t in (g["home"], g["away"]) if t in TEAMS}
        for t in teams:
            r = seasons[t].setdefault(s, {"w": 0, "l": 0, "t": 0, "pf": 0, "pa": 0, "pw": 0, "pl": 0, "fin": ""})
            mine = [g for g in ps if t in (g["home"], g["away"])]
            for g in mine:
                won = (g["hs"] > g["as"]) == (g["home"] == t)
                r["pw" if won else "pl"] += 1
            last = mine[-1]
            won_last = (last["hs"] > last["as"]) == (last["home"] == t)
            lg = league_of(t, s)
            if sb_game is not None and t in (sb_game["home"], sb_game["away"]):
                r["fin"] = "SB" if won_last else "SBL"
            elif s < 1970 and champs[s].get(lg) == t:
                r["fin"] = "CH"
            elif s >= 1999:
                r["fin"] = last["po"] if not won_last else ""
            elif not won_last:
                # how many rounds were left: games the league's eventual champion played after this one (not the Super Bowl)
                ref = champs[s].get("SB") if s >= 1970 else champs[s].get(lg)
                later = [g for g in ps if ref in (g["home"], g["away"]) and g is not sb_game and g["date"] > _plus(last["date"], 3)]
                d = len(later) + (1 if s >= 1970 else 0)
                if s >= 1970:
                    r["fin"] = {1: "CON", 2: "DIV"}.get(d, "WC")
                else:
                    r["fin"] = "CHL" if d == 0 else "PO"
    # league titles decided by the standings (no title game)
    for s, lgs in champs.items():
        for lg, t in lgs.items():
            if lg != "SB" and t in TEAMS and s in seasons[t] and not seasons[t][s]["fin"]:
                seasons[t][s]["fin"] = "CH"
    co = load_json("coaches.json") or {"c": {}}
    coach_by = defaultdict(lambda: defaultdict(list))  # team -> season -> names
    for n, o in co["c"].items():
        for row in o["s"]:
            coach_by[MNOW.get(row[1], row[1])][row[0]].append(n)
    out = {}
    for t in TEAMS:
        rows = []
        for s in sorted(seasons[t]):
            r = seasons[t][s]
            rows.append([s, league_of(t, s), r["w"], r["l"], r["t"], r["pf"], r["pa"], r["pw"], r["pl"], r["fin"], coach_by[t].get(s, [])])
        hofs = [[h[1], h[0], h[2], h[3], h[5]] for h in hof if t in h[4]]
        out[t] = {"eras": E[t], "s": rows, "hof": hofs,
                  "titles": [[s, lg] for s in sorted(champs) for lg, x in champs[s].items() if x == t and lg != "SB"]}
    return out


def _plus(d, days):
    from datetime import date, timedelta
    y, m, dd = map(int, d.split("-"))
    return (date(y, m, dd) + timedelta(days=days)).isoformat()


AWARDS = [
    ("heisman", "Heisman Trophy", "The most outstanding player in college football"),
    ("maxwell", "Maxwell Award", "College player of the year"),
    ("camp", "Walter Camp Award", "Player of the year, voted by coaches and sports information directors"),
    ("obrien", "Davey O'Brien Award", "Best quarterback (best player in the Southwest before 1981)"),
    ("walker", "Doak Walker Award", "Best running back"),
    ("biletnikoff", "Biletnikoff Award", "Best receiver"),
    ("mackey", "John Mackey Award", "Best tight end"),
    ("outland", "Outland Trophy", "Best interior lineman, on offense or defense"),
    ("rimington", "Rimington Trophy", "Best center"),
    ("bednarik", "Chuck Bednarik Award", "Best defensive player"),
    ("nagurski", "Bronko Nagurski Trophy", "Best defensive player"),
    ("butkus", "Butkus Award", "Best linebacker"),
    ("thorpe", "Jim Thorpe Award", "Best defensive back"),
    ("groza", "Lou Groza Award", "Best place-kicker"),
    ("guy", "Ray Guy Award", "Best punter"),
]


def build_cfb_awards(by):
    pl = load_json("cfb", "players.json") or {"players": []}
    tm = load_json("cfb", "teams.json")
    meta = load_json("cfb", "meta.json") or {}
    school_id = {}
    tlist = tm.get("teams", tm) if isinstance(tm, dict) else (tm or [])
    if isinstance(tlist, dict):
        tlist = list(tlist.values())
    for t in tlist:
        if isinstance(t, dict) and t.get("school"):
            school_id[t["school"]] = t.get("id")
    cur = {}
    for p in pl["players"]:
        cur.setdefault(p[1].lower(), []).append(p)
    rows = []
    for aw, y, name, pos, school in facts("cfb_awards.txt"):
        y = int(y)
        cid = find_career(by, name, y + 1, y + 5)
        pid = None
        hits = cur.get(name.lower(), [])
        if hits and y >= int(meta.get("season") or 0):
            sid = school_id.get(school)
            pick = [p for p in hits if sid is None or p[3] == sid]
            pid = pick[0][0] if len(pick) == 1 else None
        rows.append([aw, y, name, pos, school, cid, pid])
    hist = sorted(int(f[:4]) for f in os.listdir(os.path.join(WEB, "cfb", "history")) if f[:4].isdigit()) if os.path.isdir(os.path.join(WEB, "cfb", "history")) else []
    return {"awards": [{"id": a, "name": n, "what": w} for a, n, w in AWARDS], "w": rows, "schools": school_id, "hist": hist}


def main():
    os.makedirs(OUT, exist_ok=True)
    G = games()
    by = career_index()
    E = eras()
    hof = build_hof(by)
    sbs = build_superbowls(G, by, E)
    fr = build_franchises(G, E, by, hof, sbs)
    co = load_json("coaches.json") or {}
    cur = co.get("cur")
    dump = lambda n, d: json.dump(d, open(os.path.join(OUT, n), "w", encoding="utf-8"), separators=(",", ":"), ensure_ascii=False)
    dump("hof.json", {"m": hof})
    dump("superbowls.json", {"sb": sbs, "season": cur})
    dump("franchises.json", {"t": fr, "season": cur, "coachFrom": co.get("from", 1999)})
    dump("cfbawards.json", build_cfb_awards(by))
    print(f"legacy: {len(hof)} Hall of Famers, {len(sbs)} Super Bowls, {len(fr)} franchises")


if __name__ == "__main__":
    main()
