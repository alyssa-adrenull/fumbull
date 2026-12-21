#!/usr/bin/env python3
"""Players from before 1999: bios, career totals, and year-by-year lines where they exist.

Fumbull's main history (build_history.py) starts in 1999, the first season of nflverse play-by-play.
This adds what free sources have for older careers:

  nflverse players.csv     bio for about 10,000 players who debuted before 1999 (birth date, college,
                           height, weight, position, years, draft slot)
  nflverse draft_picks.csv career totals, Pro Bowls, All-Pro teams, and the Hall of Fame flag for
                           players drafted 1980 to 1998
  ESPN athlete stats       regular season and playoff lines by year, for players nflverse links to an
                           ESPN id (mostly careers that started in the 1980s and 1990s). Unofficial and
                           not licensed, the same footing as the live red zone feed.
  data/legends.csv         lines typed in by hand for legends none of the above covers (see its header)

Usage:
  python3 scripts/build_pre1999.py --fetch   download ESPN lines into data/legacy/espn.json (slow, ~2 requests
                                            a player; cached in raw/legacy/, so a rerun only gets what's missing)
  python3 scripts/build_pre1999.py           build web/data/history/legacy/ from the files above (fast)
  python3 scripts/build_pre1999.py --todo    print legends that still need hand-entered lines

Writes web/data/history/legacy/:
  index.json      players who never played in 1999 or later, for search: [id, name, pos, first, last, team, ppr, lines]
                  (lines = 1 when there are year-by-year stats, 0 for bio and totals only)
  <xx>.json       per player id shard (same split as careers/): bio, honors, career totals, and pre-1999 lines
                  in the same column order as careers/ (null where a stat wasn't kept back then)
Old careers don't change, so .github/workflows/build-legacy.yml runs this by hand or when data/legends.csv changes.
"""
import csv, json, os, sys, time, urllib.request
from collections import defaultdict

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_history import COLS, SHARDS, REL, fetch, dump, shard  # noqa: E402

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
RAW = os.path.join(ROOT, "raw", "legacy")
SRC = os.path.join(ROOT, "data", "legacy")
ESPN_FILE = os.path.join(SRC, "espn.json")
LEGENDS = os.path.join(ROOT, "data", "legends.csv")
OUT = os.path.join(ROOT, "web", "data", "history", "legacy")
FIRST = 1999  # main history starts here; legacy lines stop the season before
ESPN = "https://site.api.espn.com/apis/common/v3/sports/football/nfl/athletes/{}/stats?seasontype={}"
UA = "fumbull-history/1"

# ESPN team id -> Fumbull's id for that season. Old homes get their own ids, which app.js maps to today's team.
def espn_team(tid, y):
    t = {"1": "ATL", "2": "BUF", "3": "CHI", "4": "CIN", "5": "CLE", "6": "DAL", "7": "DEN", "8": "DET", "9": "GB",
         "10": "TEN", "11": "IND", "12": "KC", "13": "LV", "14": "LA", "15": "MIA", "16": "MIN", "17": "NE", "18": "NO",
         "19": "NYG", "20": "NYJ", "21": "PHI", "22": "ARI", "23": "PIT", "24": "LAC", "25": "SF", "26": "SEA", "27": "TB",
         "28": "WAS", "29": "CAR", "30": "JAX", "33": "BAL", "34": "HOU"}.get(str(tid), "")
    if t == "TEN" and y <= 1996: return "OIL"   # Houston Oilers
    if t == "IND" and y <= 1983: return "BLC"   # Baltimore Colts
    if t == "LV": return "OAK" if y <= 1981 or y >= 1995 else "RAI"  # Los Angeles Raiders 1982-94
    if t == "LA": return "RAM" if y <= 1994 else "STL"  # Los Angeles Rams to 1994, then St. Louis
    if t == "LAC": return "SD"
    if t == "ARI": return "SLC" if y <= 1987 else "PHO" if y <= 1993 else "ARI"
    return t


def n(v):
    """'1,470' -> 1470, '12.5' -> 12.5, '' -> 0"""
    try:
        x = float(str(v).replace(",", ""))
    except ValueError:
        return 0
    return int(x) if x.is_integer() else round(x, 1)


def get_json(url, path):
    if os.path.exists(path):
        with open(path) as f:
            return json.load(f)
    for attempt in range(4):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=30) as r:
                d = json.load(r)
            break
        except Exception as e:
            if getattr(e, "code", 0) == 404:
                d = {}
                break
            if attempt == 3:
                print("  gave up:", url, e, flush=True)
                return None
            time.sleep(2 * (attempt + 1))
    with open(path, "w") as f:
        json.dump(d, f)
    time.sleep(0.25)  # be gentle
    return d


def espn_lines(d):
    """ESPN's per-category tables -> {season: [team, {col: value}]}, rows for one season merged."""
    out = {}
    for cat in (d or {}).get("categories", []):
        names = cat.get("names", [])
        for st in cat.get("statistics", []):
            y = st.get("season", {}).get("year")
            if not y or y >= FIRST:
                continue
            v = dict(zip(names, st.get("stats", [])))
            team = espn_team(st.get("teamId", ""), y)
            rec = out.setdefault(y, {"teams": [], "v": defaultdict(float), "gp": {}})
            if team and team not in rec["teams"]:
                rec["teams"].append(team)
            o = rec["v"]
            rec["gp"][team] = max(rec["gp"].get(team, 0), n(v.get("gamesPlayed")))  # one row per team: add teams up
            o["games"] = sum(rec["gp"].values())
            c = cat["name"]
            if c == "passing":
                o["completions"] += n(v.get("completions")); o["attempts"] += n(v.get("passingAttempts"))
                o["passing_yards"] += n(v.get("passingYards")); o["passing_tds"] += n(v.get("passingTouchdowns"))
                o["passing_interceptions"] += n(v.get("interceptions")); o["sacks_suffered"] += n(v.get("sacks"))
            elif c == "rushing":
                o["carries"] += n(v.get("rushingAttempts")); o["rushing_yards"] += n(v.get("rushingYards"))
                o["rushing_tds"] += n(v.get("rushingTouchdowns")); o["fumbles_lost_total"] += n(v.get("rushingFumblesLost"))
            elif c == "receiving":
                o["targets"] += n(v.get("receivingTargets")); o["receptions"] += n(v.get("receptions"))
                o["receiving_yards"] += n(v.get("receivingYards")); o["receiving_tds"] += n(v.get("receivingTouchdowns"))
                o["fumbles_lost_total"] += n(v.get("receivingFumblesLost"))
            elif c == "defensive":
                o["def_tackles_solo"] += n(v.get("soloTackles")); o["def_tackle_assists"] += n(v.get("assistTackles"))
                o["def_sacks"] += n(v.get("sacks")); o["def_interceptions"] += n(v.get("interceptions"))
                o["def_pass_defended"] += n(v.get("passesDefended")); o["def_fumbles_forced"] += n(v.get("fumblesForced"))
                o["def_tds"] += n(v.get("interceptionTouchdowns"))
            elif c == "kicking":
                m, _, a = str(v.get("fieldGoalsMade-fieldGoalAttempts", "")).partition("-")
                o["fg_made"] += n(m); o["fg_att"] += n(a)
                o["fg_long"] = max(o["fg_long"], n(v.get("longFieldGoalMade")))
                o["pat_made"] += n(v.get("extraPointsMade")); o["pat_att"] += n(v.get("extraPointAttempts"))
            elif c == "punting":
                o["pt_att"] += n(v.get("punts")); o["pt_yards"] += n(v.get("puntYards"))
            elif c == "returning":
                o["punt_return_yards"] += n(v.get("puntReturnYards")); o["kickoff_return_yards"] += n(v.get("kickReturnYards"))
                o["special_teams_tds"] += n(v.get("puntReturnTouchdowns")) + n(v.get("kickReturnTouchdowns"))
    return {y: [r["teams"][-1] if r["teams"] else "", r["v"]] for y, r in sorted(out.items())}


# stats nobody kept (or ESPN doesn't carry) before 1999: shown as a dash, not a zero
NOT_KEPT = {"passing_epa", "rushing_epa", "receiving_epa", "def_tackles_for_loss", "def_qb_hits"}


def fantasy(v):
    std = (v.get("passing_yards", 0) * 0.04 + v.get("passing_tds", 0) * 4 - v.get("passing_interceptions", 0) * 2
           + (v.get("rushing_yards", 0) + v.get("receiving_yards", 0)) * 0.1
           + (v.get("rushing_tds", 0) + v.get("receiving_tds", 0) + v.get("special_teams_tds", 0)) * 6
           - v.get("fumbles_lost_total", 0) * 2)
    return round(std, 2), round(std + v.get("receptions", 0), 2)


def row(season, team, v, sparse=False):
    v = dict(v)
    v["fantasy_points"], v["fantasy_points_ppr"] = fantasy(v)
    out = [season, team]
    for c in COLS:
        x = v.get(c)
        if c in NOT_KEPT or (c == "targets" and not x) or (sparse and x is None):
            out.append(None)
        else:
            x = x or 0
            out.append(int(x) if float(x).is_integer() else round(x, 1))
    return out


def has_stats(r):
    return any(x for c, x in zip(COLS, r[2:]) if c not in ("games", "fantasy_points", "fantasy_points_ppr"))


def legacy_players(players):
    out = {}
    for p in players:
        rk, ls = p.get("rookie_season") or "", p.get("last_season") or ""
        first = int(rk) if rk.isdigit() else int(ls) if ls.isdigit() else None
        if first is not None and first < FIRST and p.get("gsis_id") and p.get("display_name"):
            out[p["gsis_id"]] = p
    return out


def do_fetch():
    players = legacy_players(fetch(f"{REL}/players/players.csv", "players.csv", force=True))
    os.makedirs(RAW, exist_ok=True)
    have = {}
    if os.path.exists(ESPN_FILE):
        with open(ESPN_FILE) as f:
            have = json.load(f).get("players", {})
    todo = [(gid, p["espn_id"]) for gid, p in players.items() if p.get("espn_id")]
    print(f"{len(todo)} players with an ESPN id", flush=True)
    res = {}

    def one(item):
        gid, eid = item
        if gid in have and not os.path.exists(os.path.join(RAW, f"{eid}-2.json")):
            return gid, have[gid]
        reg = get_json(ESPN.format(eid, 2), os.path.join(RAW, f"{eid}-2.json"))
        if reg is None:
            return gid, have.get(gid)
        s = espn_lines(reg)
        p = {}
        if s:  # a player with no pre-1999 regular season has no pre-1999 playoffs either
            post = get_json(ESPN.format(eid, 3), os.path.join(RAW, f"{eid}-3.json"))
            p = espn_lines(post) if post else {}
        if s or p:
            return gid, {"e": eid, "s": [row(y, t, v) for y, (t, v) in s.items()], "p": [row(y, t, v) for y, (t, v) in p.items()]}
        return gid, None

    from concurrent.futures import ThreadPoolExecutor
    with ThreadPoolExecutor(4) as ex:  # four at a time, each pausing between calls
        for i, (gid, r) in enumerate(ex.map(one, todo)):
            if r:
                res[gid] = r
            if i % 200 == 0:
                print(f"  {i}/{len(todo)}", flush=True)
    os.makedirs(SRC, exist_ok=True)
    with open(ESPN_FILE, "w") as f:
        json.dump({"source": "ESPN athlete stats (site.api.espn.com), unofficial", "cols": COLS,
                   "fetched": time.strftime("%Y-%m-%d"), "players": res}, f, separators=(",", ":"))
    print(f"ESPN lines for {len(res)} players -> {os.path.relpath(ESPN_FILE, ROOT)}")


LEGEND_KEYS = ["id", "name", "pos", "season", "type", "team"] + COLS


def read_legends():
    """data/legends.csv: one line per player season. Blank cells mean 'not kept', not zero."""
    out = defaultdict(lambda: {"s": [], "p": [], "name": "", "pos": ""})
    if not os.path.exists(LEGENDS):
        return out
    with open(LEGENDS, newline="") as f:
        lines = [l for l in f if not l.startswith("#")]
    for r in csv.DictReader(lines):
        if not (r.get("id") and (r.get("season") or "").strip().isdigit()):
            continue
        y = int(r["season"])
        v = {c: n(r[c]) if (r.get(c) or "").strip() else None for c in COLS if c not in ("fantasy_points", "fantasy_points_ppr")}
        vv = {k: x or 0 for k, x in v.items()}
        fp, ppr = fantasy(vv)
        line = [y, r.get("team", "").strip()] + [
            (fp if c == "fantasy_points" else ppr if c == "fantasy_points_ppr" else v.get(c)) for c in COLS]
        e = out[r["id"].strip()]
        e["name"] = e["name"] or r.get("name", "").strip()
        e["pos"] = e["pos"] or r.get("pos", "").strip()
        e["p" if (r.get("type") or "").strip().lower().startswith("p") else "s"].append(line)
    return out


def build():
    players = fetch(f"{REL}/players/players.csv", "players.csv", force=True)
    by_pfr = {p["pfr_id"]: p["gsis_id"] for p in players if p.get("pfr_id") and p.get("gsis_id")}
    legacy = legacy_players(players)
    picks = {}
    for d in fetch(f"{REL}/draft_picks/draft_picks.csv", "draft_picks.csv", force=True):
        gid = d.get("gsis_id") or by_pfr.get(d.get("pfr_player_id"))
        if gid and int(d["season"]) < FIRST:
            picks[gid] = d
    espn = {}
    if os.path.exists(ESPN_FILE):
        with open(ESPN_FILE) as f:
            espn = json.load(f)["players"]
    legends = read_legends()
    main_ids = set()
    hidx = os.path.join(ROOT, "web", "data", "history", "index.json")
    if os.path.exists(hidx):
        with open(hidx) as f:
            main_ids = {r[0] for r in json.load(f)["players"]}

    def num0(x):
        return n(x) if x not in (None, "", "NA") else 0

    shards, index = defaultdict(dict), []
    for gid in sorted(set(legacy) | set(legends)):
        b = legacy.get(gid, {})
        lg = legends.get(gid)
        e = espn.get(gid, {})
        s = (lg["s"] if lg and lg["s"] else e.get("s", []))
        s = [r for r in s if r[0] < FIRST]
        pst = [r for r in (lg["p"] if lg and lg["p"] else e.get("p", [])) if r[0] < FIRST]
        s = [r for r in s if has_stats(r) or r[2]]
        pst = [r for r in pst if has_stats(r) or r[2]]
        d = picks.get(gid)
        name = b.get("display_name") or (lg and lg["name"]) or (d and d.get("pfr_player_name")) or ""
        if not name:
            continue
        pos = b.get("position") or (lg and lg["pos"]) or (d and d.get("position")) or ""
        draft = ""
        if b.get("draft_year") and b.get("draft_round"):
            draft = f"{b['draft_year']} round {b['draft_round']}, pick {b.get('draft_pick') or '?'}" + (f" ({b['draft_team']})" if b.get("draft_team") else "")
        elif d:
            draft = f"{d['season']} round {d['round']}, pick {d['pick']} ({d['team']})"
        elif (b.get("rookie_season") or "0").isdigit() and int(b.get("rookie_season") or 0) >= 1980:
            draft = "Undrafted"  # nflverse's draft data starts in 1980, so older players may just be missing it
        rk, ls = b.get("rookie_season") or "", b.get("last_season") or ""
        yrs = [r[0] for r in s + pst]
        first = min(yrs + ([int(rk)] if rk.isdigit() else [])) if (yrs or rk.isdigit()) else None
        last = max(yrs + ([int(ls)] if ls.isdigit() else [])) if (yrs or ls.isdigit()) else None
        tot = None
        if d and num0(d.get("games")):
            tot = {"games": num0(d["games"]), "completions": num0(d["pass_completions"]), "attempts": num0(d["pass_attempts"]),
                   "passing_yards": num0(d["pass_yards"]), "passing_tds": num0(d["pass_tds"]), "passing_interceptions": num0(d["pass_ints"]),
                   "carries": num0(d["rush_atts"]), "rushing_yards": num0(d["rush_yards"]), "rushing_tds": num0(d["rush_tds"]),
                   "receptions": num0(d["receptions"]), "receiving_yards": num0(d["rec_yards"]), "receiving_tds": num0(d["rec_tds"]),
                   "def_tackles_solo": num0(d["def_solo_tackles"]), "def_interceptions": num0(d["def_ints"]), "def_sacks": num0(d["def_sacks"]),
                   "to": num0(d.get("to"))}
        entry = {
            "name": name, "pos": pos, "born": b.get("birth_date") or None,
            "college": (b.get("college_name") or (d and d.get("college")) or None),
            "draft": draft or None, "ht": num0(b.get("height")) or None, "wt": num0(b.get("weight")) or None,
            "first": first, "last": last,
            "hof": 1 if d and d.get("hof") == "TRUE" else 0,
            "pb": num0(d.get("probowls")) if d else 0, "ap": num0(d.get("allpro")) if d else 0,
            "tot": tot, "s": s, "p": pst,
            "src": "hand" if lg and (lg["s"] or lg["p"]) else "espn" if (s or pst) else None,
        }
        # keep the file small: drop a bio-only player we know nothing useful about
        if not (s or pst or tot or entry["born"] or entry["college"] or first):
            continue
        shards[shard(gid)][gid] = entry
        if gid not in main_ids:
            ppr_i = 2 + COLS.index("fantasy_points_ppr")
            ppr = round(sum(r[ppr_i] or 0 for r in s), 1)
            team = (s or pst)[-1][1] if (s or pst) else b.get("latest_team") or ""
            index.append([gid, name, pos, first or 0, last or 0, team, ppr, 1 if (s or pst) else 0])
    for k in range(SHARDS):
        dump(os.path.join(OUT, f"{k:02d}.json"), {"cols": COLS, "players": shards.get(k, {})})
    index.sort(key=lambda r: (-r[7], -r[6], r[1]))
    dump(os.path.join(OUT, "index.json"), {"first": FIRST, "players": index})
    nl = sum(1 for sh in shards.values() for e in sh.values() if e["s"] or e["p"])
    print(f"Legacy: {sum(len(v) for v in shards.values())} players ({nl} with year-by-year lines), {len(index)} new to search.")


# Legends worth a hand-entered line: Hall of Famers and greats from before 1999 that no free source above covers.
# (name, position, years) - checked against the built data by --todo.
LEGEND_LIST = [
    ("Jim Brown", "RB", "1957-1965"), ("Johnny Unitas", "QB", "1956-1973"), ("Walter Payton", "RB", "1975-1987"),
    ("Gale Sayers", "RB", "1965-1971"), ("Dick Butkus", "LB", "1965-1973"), ("Joe Namath", "QB", "1965-1977"),
    ("Bart Starr", "QB", "1956-1971"), ("Roger Staubach", "QB", "1969-1979"), ("Terry Bradshaw", "QB", "1970-1983"),
    ("Fran Tarkenton", "QB", "1961-1978"), ("O.J. Simpson", "RB", "1969-1979"), ("Earl Campbell", "RB", "1978-1985"),
    ("Tony Dorsett", "RB", "1977-1988"), ("Franco Harris", "RB", "1972-1984"), ("Lance Alworth", "WR", "1962-1972"),
    ("Don Hutson", "WR", "1935-1945"), ("Raymond Berry", "WR", "1955-1967"), ("Paul Warfield", "WR", "1964-1977"),
    ("Lynn Swann", "WR", "1974-1982"), ("John Stallworth", "WR", "1974-1987"), ("Steve Largent", "WR", "1976-1989"),
    ("Kellen Winslow", "TE", "1979-1987"), ("John Mackey", "TE", "1963-1972"), ("Mike Ditka", "TE", "1961-1972"),
    ("Deacon Jones", "DE", "1961-1974"), ("Joe Greene", "DT", "1969-1981"), ("Jack Lambert", "LB", "1974-1984"),
    ("Ray Nitschke", "LB", "1958-1972"), ("Night Train Lane", "CB", "1952-1965"), ("Mel Blount", "CB", "1970-1983"),
    ("Sammy Baugh", "QB", "1937-1952"), ("Otto Graham", "QB", "1946-1955"), ("Y.A. Tittle", "QB", "1948-1964"),
    ("Bob Griese", "QB", "1967-1980"), ("Ken Stabler", "QB", "1970-1984"), ("Dan Fouts", "QB", "1973-1987"),
    ("Jim Kelly", "QB", "1986-1996"), ("Joe Montana", "QB", "1979-1994"), ("John Riggins", "RB", "1971-1985"),
    ("Eric Dickerson", "RB", "1983-1993"), ("Marcus Allen", "RB", "1982-1997"), ("Barry Sanders", "RB", "1989-1998"),
    ("Jan Stenerud", "K", "1967-1985"), ("George Blanda", "QB/K", "1949-1975"), ("Ray Guy", "P", "1973-1986"),
    ("Lawrence Taylor", "LB", "1981-1993"), ("Reggie White", "DE", "1985-2000"), ("Mike Singletary", "LB", "1981-1992"),
    ("Ronnie Lott", "S", "1981-1994"), ("Paul Krause", "S", "1964-1979"),
]


def todo():
    """Legends with no year-by-year lines yet, with the id to use in data/legends.csv."""
    have = {}
    for k in range(SHARDS):
        p = os.path.join(OUT, f"{k:02d}.json")
        if os.path.exists(p):
            with open(p) as f:
                for gid, e in json.load(f)["players"].items():
                    have.setdefault(e["name"].lower(), []).append((gid, e))
    for name, pos, yrs in LEGEND_LIST:
        es = have.get(name.lower(), [])
        if any(e["s"] for _, e in es):
            continue
        gid = es[0][0] if es else "leg-" + "".join(c if c.isalnum() else "-" for c in name.lower()).strip("-")
        print(f"{gid},{name},{pos},{yrs}" + ("" if es else ",new id (not in nflverse)"))


if __name__ == "__main__":
    if "--fetch" in sys.argv:
        do_fetch()
    elif "--todo" in sys.argv:
        todo()
    else:
        build()
