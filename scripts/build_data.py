#!/usr/bin/env python3
"""Turns the raw nflverse CSVs in ./raw into the small JSON files the web app reads (web/data).

Usage: python3 scripts/build_data.py [season]
Run scripts/fetch_data.sh first.
"""
import csv, json, sys, os, datetime, hashlib
from zoneinfo import ZoneInfo
from collections import defaultdict
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from catalog import CATALOG, HIDDEN  # noqa: E402
from fantasy import FPOS, GROUP, SKILL, dst_tds, dst_week, kicker_week, num  # noqa: E402
import pbp  # noqa: E402
import predict  # noqa: E402
from whereabouts import whereabouts  # noqa: E402

SEASON = sys.argv[1] if len(sys.argv) > 1 else "2026"
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
RAW = os.path.join(ROOT, "raw")
OUT = os.path.join(ROOT, "web", "data")
os.makedirs(OUT, exist_ok=True)

TEAMS = {
    "BUF": ("Buffalo Bills", "AFC", "East"), "MIA": ("Miami Dolphins", "AFC", "East"),
    "NE": ("New England Patriots", "AFC", "East"), "NYJ": ("New York Jets", "AFC", "East"),
    "BAL": ("Baltimore Ravens", "AFC", "North"), "CIN": ("Cincinnati Bengals", "AFC", "North"),
    "CLE": ("Cleveland Browns", "AFC", "North"), "PIT": ("Pittsburgh Steelers", "AFC", "North"),
    "HOU": ("Houston Texans", "AFC", "South"), "IND": ("Indianapolis Colts", "AFC", "South"),
    "JAX": ("Jacksonville Jaguars", "AFC", "South"), "TEN": ("Tennessee Titans", "AFC", "South"),
    "DEN": ("Denver Broncos", "AFC", "West"), "KC": ("Kansas City Chiefs", "AFC", "West"),
    "LV": ("Las Vegas Raiders", "AFC", "West"), "LAC": ("Los Angeles Chargers", "AFC", "West"),
    "DAL": ("Dallas Cowboys", "NFC", "East"), "NYG": ("New York Giants", "NFC", "East"),
    "PHI": ("Philadelphia Eagles", "NFC", "East"), "WAS": ("Washington Commanders", "NFC", "East"),
    "CHI": ("Chicago Bears", "NFC", "North"), "DET": ("Detroit Lions", "NFC", "North"),
    "GB": ("Green Bay Packers", "NFC", "North"), "MIN": ("Minnesota Vikings", "NFC", "North"),
    "ATL": ("Atlanta Falcons", "NFC", "South"), "CAR": ("Carolina Panthers", "NFC", "South"),
    "NO": ("New Orleans Saints", "NFC", "South"), "TB": ("Tampa Bay Buccaneers", "NFC", "South"),
    "ARI": ("Arizona Cardinals", "NFC", "West"), "LA": ("Los Angeles Rams", "NFC", "West"),
    "SF": ("San Francisco 49ers", "NFC", "West"), "SEA": ("Seattle Seahawks", "NFC", "West"),
}


def rows(name):
    with open(os.path.join(RAW, name), newline="") as f:
        return list(csv.DictReader(f))


def dump(name, obj):
    with open(os.path.join(OUT, name), "w") as f:
        if isinstance(obj, list):  # one record per line, as the app's guide asks
            f.write("[\n" + ",\n".join(json.dumps(o, separators=(",", ":")) for o in obj) + "\n]\n")
        else:
            json.dump(obj, f, separators=(",", ":"))


# ---------- games / schedule ----------
games = [g for g in rows("games.csv") if g["season"] == SEASON and g["game_type"] == "REG"]
played = [g for g in games if g["result"] != ""]
# last fully completed week (a Thursday game alone doesn't finish a week)
last_week = max((w for w in {int(g["week"]) for g in played} if all(x["result"] != "" for x in games if int(x["week"]) == w)), default=0)
# the "current" week is the first week that still has unplayed games
next_week = min((int(g["week"]) for g in games if g["result"] == ""), default=last_week)

# ---------- players ----------
bio = {p["gsis_id"]: p for p in rows("players.csv")}
# this season's roster has newer jersey numbers than players.csv, which is blank for about 600 veterans
jersey = {r["gsis_id"]: r["jersey_number"] for r in rows("roster.csv") if r["gsis_id"] and r["jersey_number"]}
ref_to_gsis = {p["pfr_id"]: p["gsis_id"] for p in bio.values() if p["pfr_id"]}

snaps, snaps_all = {}, {}
for s in rows("snap_counts.csv"):
    g = ref_to_gsis.get(s["pfr_player_id"])
    if g and s["game_type"] == "REG":
        snaps[(g, int(s["week"]))] = round(num(s["offense_pct"]) * 100)
        snaps_all[(g, int(s["week"]))] = {"off_snaps": num(s["offense_snaps"]), "off_pct": num(s["offense_pct"], 3),
                                          "def_snaps": num(s["defense_snaps"]), "def_pct": num(s["defense_pct"], 3),
                                          "st_snaps": num(s["st_snaps"]), "st_pct": num(s["st_pct"], 3)}

# latest injury line per player: game status from the latest week that has one, practice from the newest report
inj = {}
for r in sorted(rows("injuries.csv"), key=lambda r: int(r["week"])):
    k = r["gsis_id"]
    cur = inj.setdefault(k, {})
    wk = int(r["week"])
    if r["report_status"]:
        cur.update(status=r["report_status"], statusWeek=wk)
    elif wk >= next_week and cur.get("statusWeek", 0) < wk:
        cur.pop("status", None)
    cur.update(week=wk, injury=r["report_primary_injury"] or r["practice_primary_injury"],
               practice=r["practice_status"].replace(" in Practice", "").replace(" Participation", "").replace("Did Not Participate In Practice", "Did not practice").replace("Did Not Participate", "Did not practice"))
for k, v in list(inj.items()):
    if v["week"] < last_week:  # stale report, ignore
        del inj[k]; continue
    sw = v.pop("statusWeek", 0)
    if v.get("status") and sw < next_week:  # status was for last week's game
        v["lastStatus"] = v.pop("status")

players = {}
allowed = defaultdict(lambda: defaultdict(float))  # defense -> pos -> PPR allowed
allowed_games = defaultdict(set)
for r in rows("stats_player_week.csv"):
    pos = SKILL.get(r["position"])
    if not pos or r.get("season_type", "REG") != "REG":
        continue
    pid, wk = r["player_id"], int(r["week"])
    std = num(r["fantasy_points"], 1)
    ppr = num(r["fantasy_points_ppr"], 1)
    rec = num(r["receptions"])
    att, sk = num(r["attempts"]), num(r["sacks_suffered"])
    if pos == "K":
        w = {"wk": wk, "opp": r["opponent_team"], **kicker_week(r)}
        ppr = w["ppr"]
    else:
        w = {
            "wk": wk, "opp": r["opponent_team"], "ppr": ppr, "half": round(std + rec / 2, 1), "std": std,
            "cmp": num(r["completions"]), "att": att, "pyd": num(r["passing_yards"]), "ptd": num(r["passing_tds"]),
            "int": num(r["passing_interceptions"]), "sk": sk, "pepa": num(r["passing_epa"], 2),
            "cpoe": num(r["passing_cpoe"], 1),
            "car": num(r["carries"]), "ryd": num(r["rushing_yards"]), "rtd": num(r["rushing_tds"]),
            "repa": num(r["rushing_epa"], 2),
            "tgt": num(r["targets"]), "rec": rec, "yd": num(r["receiving_yards"]), "td": num(r["receiving_tds"]),
            "cepa": num(r["receiving_epa"], 2), "ts": num(r["target_share"], 3), "ays": num(r["air_yards_share"], 3),
            "ay": num(r["receiving_air_yards"]), "yac": num(r["receiving_yards_after_catch"]),
            "fl": num(r["fumbles_lost_total"]), "snap": snaps.get((pid, wk)),
        }
    w = {k: v for k, v in w.items() if v not in (0, None) or k in ("wk", "ppr")}
    p = players.get(pid)
    if not p:
        b = bio.get(pid, {})
        age = None
        if b.get("birth_date"):
            bd = datetime.date.fromisoformat(b["birth_date"])
            t = datetime.date.today()
            age = t.year - bd.year - ((t.month, t.day) < (bd.month, bd.day))
        draft = f"{b['draft_year']} round {b['draft_round']}, pick {b['draft_pick']}" if b.get("draft_round") else "Undrafted"
        p = players[pid] = {
            "id": pid, "name": r["player_display_name"], "pos": pos, "team": r["team"],
            "age": age, "born": (b.get("birth_date") or "")[:10] or None, "ht": b.get("height") or None, "wt": b.get("weight") or None,
            "college": b.get("college_name") or None, "draft": draft if b else None,
            "jersey": jersey.get(pid) or b.get("jersey_number") or None, "exp": b.get("years_of_experience") or None, "wk": [],
        }
    p["team"] = r["team"] if wk >= max((x["wk"] for x in p["wk"]), default=0) else p["team"]
    p["wk"].append(w)
    allowed[r["opponent_team"]][pos] += ppr
    allowed_games[r["opponent_team"]].add(wk)

# Where everyone is now, so key players, projections, and pickups drop a player who left before he plays anywhere else.
WHERE = whereabouts(rows("roster_weekly.csv"), int(SEASON)) if os.path.exists(os.path.join(RAW, "roster_weekly.csv")) else None


def settle(p, last_played):
    """Moves a player to the team that has him now, or marks him gone (see whereabouts.py)."""
    if WHERE:
        p.update(WHERE(p["id"], p["team"], last_played))


plist = []
for p in players.values():
    p["wk"].sort(key=lambda x: x["wk"])
    settle(p, p["wk"][-1]["wk"])
    if p["id"] in inj:
        p["inj"] = inj[p["id"]]
    p["tot"] = round(sum(x["ppr"] for x in p["wk"]), 1)
    plist.append(p)
plist.sort(key=lambda p: -p["tot"])

# ---------- teams ----------
tstats = defaultdict(dict)
for r in rows("stats_team_week.csv"):
    if r["season_type"] == "REG":
        tstats[r["team"]][int(r["week"])] = r

# ---------- team defenses (D/ST) as fantasy "players" ----------
# Scoring is in fantasy.py. Ids are "DEF-<team>"; Sleeper uses the team code (LAR for the Rams).
SLEEPER_TEAM = {"LA": "LAR"}
PBP = os.path.join(RAW, "pbp.csv.gz")
tds = dst_tds(pbp.plays_in(PBP)) if os.path.exists(PBP) else {}

for t, (name, _, _) in TEAMS.items():
    wks = []
    for g in played:
        if t not in (g["home_team"], g["away_team"]):
            continue
        home, wk = g["home_team"] == t, int(g["week"])
        opp, pa = (g["away_team"], num(g["away_score"])) if home else (g["home_team"], num(g["home_score"]))
        r = tstats[t].get(wk, {})
        w = {"wk": wk, "opp": opp, **dst_week(r, pa, tds.get((t, wk), 0))}
        pts = w["ppr"]
        wks.append({k: v for k, v in w.items() if v not in (0, None) or k in ("wk", "opp", "ppr", "half", "std", "pa")})
        allowed[opp]["DEF"] += pts
    wks.sort(key=lambda x: x["wk"])
    plist.append({"id": "DEF-" + t, "name": f"{name} D/ST", "pos": "DEF", "team": t, "wk": wks,
                  "tot": round(sum(x["ppr"] for x in wks), 1), "sl": SLEEPER_TEAM.get(t, t)})
plist.sort(key=lambda p: -p["tot"])

def plays(r):
    return num(r["attempts"]) + num(r["sacks_suffered"]) + num(r["carries"])

def epa(r):
    return num(r["passing_epa"]) + num(r["rushing_epa"])

def kickoff_utc(day, hm):
    et = datetime.datetime.fromisoformat(f"{day}T{hm}").replace(tzinfo=ZoneInfo("America/New_York"))
    return et.astimezone(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%MZ")

teams = []
for t, (name, conf, div) in TEAMS.items():
    sched, w, l, ti, pf, pa = [], 0, 0, 0, 0, 0
    for g in sorted(games, key=lambda g: int(g["week"])):
        home = g["home_team"] == t
        if t not in (g["home_team"], g["away_team"]):
            continue
        opp = g["away_team"] if home else g["home_team"]
        e = {"wk": int(g["week"]), "opp": opp, "home": home, "date": g["gameday"], "gid": g["game_id"]}
        if g.get("gametime"):  # kickoff in UTC (nflverse lists it in US Eastern), so the app can show it in the viewer's timezone
            e["ko"] = kickoff_utc(g["gameday"], g["gametime"])
        if g["result"] != "":
            a, b = (num(g["home_score"]), num(g["away_score"])) if home else (num(g["away_score"]), num(g["home_score"]))
            e.update(pf=a, pa=b, res="W" if a > b else "L" if a < b else "T")
            w += a > b; l += a < b; ti += a == b; pf += a; pa += b
        elif g["spread_line"]:
            sp = num(g["spread_line"]) * (1 if home else -1)  # + means this team is favoured
            e.update(spread=sp, total=num(g["total_line"]))
        sched.append(e)
    own = tstats[t]
    opp_rows = [tstats[o["opp"]].get(o["wk"]) for o in sched if "res" in o]
    opp_rows = [r for r in opp_rows if r]
    op = sum(plays(r) for r in own.values()) or 1
    dp = sum(plays(r) for r in opp_rows) or 1
    passes = sum(num(r["attempts"]) + num(r["sacks_suffered"]) for r in own.values())
    g_count = len(allowed_games[t]) or 1
    teams.append({
        "id": t, "name": name, "conf": conf, "div": div, "w": w, "l": l, "t": ti, "pf": pf, "pa": pa,
        "offEpa": round(sum(epa(r) for r in own.values()) / op, 3),
        "defEpa": round(sum(epa(r) for r in opp_rows) / dp, 3),
        "passRate": round(passes / op, 3),
        "ypg": round(sum(num(r["passing_yards"]) + num(r["rushing_yards"]) for r in own.values()) / max(len(own), 1), 1),
        "allowed": {k: round(allowed[t][k] / g_count, 1) for k in FPOS},
        "games": sched,
    })
for key, rev in (("offEpa", True), ("defEpa", False)):
    for i, t in enumerate(sorted(teams, key=lambda t: t[key], reverse=rev)):
        t[key + "Rank"] = i + 1
for pos in FPOS:  # rank 1 = toughest matchup (fewest points allowed)
    for i, t in enumerate(sorted(teams, key=lambda t: t["allowed"][pos])):
        t.setdefault("allowedRank", {})[pos] = i + 1

# ---------- every stat, every player (lazy-loaded by the app) ----------
KEYS = [st["k"] for c in CATALOG for st in c["stats"] if "n" not in st]
KEYS += [k for k in HIDDEN if k not in KEYS]
# playoff games get their play by play too (week-19.json, the wild card round, to week-22.json, the Super Bowl), but every
# season stat below stays regular season only
pw, tw, _ = pbp.build(PBP, os.path.join(OUT, "games"), post=True) if os.path.exists(PBP) else ({}, {}, [])
TEXT = {st["k"] for c in CATALOG for st in c["stats"] if st.get("t") == "text"}
def stat_vals(src, extra=None):
    out = {}
    for i, k in enumerate(KEYS):
        v = (extra or {}).get(k) if k not in src else src[k]
        if k in TEXT:
            if v and v not in ("NA", "0"):
                out[str(i)] = v
        else:
            v = num(v, 3)
            if v:
                out[str(i)] = v
    return out

allp = {}
for r in rows("stats_player_week.csv"):
    if r.get("season_type", "REG") != "REG":
        continue
    pid, wk = r["player_id"], int(r["week"])
    p = allp.get(pid)
    if not p:
        b = bio.get(pid, {})
        p = allp[pid] = {"id": pid, "name": r["player_display_name"], "pos": r["position"] or b.get("position") or "",
                         "grp": GROUP.get(r["position"] or b.get("position"), "Other"), "team": r["team"],
                         "born": (b.get("birth_date") or "")[:10] or None,
                         "ht": b.get("height") or None, "wt": b.get("weight") or None, "college": b.get("college_name") or None,
                         "jersey": jersey.get(pid) or b.get("jersey_number") or None, "wk": []}
    p["team"] = r["team"]
    p["wk"].append([wk, r["opponent_team"], stat_vals(r, {**snaps_all.get((pid, wk), {}), **pw.get((pid, wk), {})})])
for p in allp.values():
    p["wk"].sort(key=lambda w: w[0])
    settle(p, p["wk"][-1][0])
dump("stats.json", sorted(allp.values(), key=lambda p: p["name"]))

for t in teams:  # season totals for the team and for its opponents
    own = list(tstats[t["id"]].values())
    opp = [tstats[g["opp"]].get(g["wk"]) for g in t["games"] if "res" in g]
    opp = [r for r in opp if r]
    t["gp"] = len(own)
    t["tot"] = {k: round(sum(num(r.get(k)) for r in own), 2) for k in KEYS if k not in TEXT and k in own[0]}
    t["opp"] = {k: round(sum(num(r.get(k)) for r in opp), 2) for k in KEYS if k not in TEXT and k in own[0]}
    for (team, wk), v in tw.items():
        if team == t["id"] and wk <= 18:
            for side, d in (("own", t["tot"]), ("opp", t["opp"])):
                for k, x in v[side].items():
                    d[k] = round(d.get(k, 0) + x, 3)
    for d in (t["tot"], t["opp"]):
        for k in [k for k, v in d.items() if not v]:
            del d[k]
    # per-game efficiency for the team page charts: offense and defense EPA per play, success rate,
    # and pass rate over expected (dropback share minus nflverse's expected pass share)
    for g in t["games"]:
        v = tw.get((t["id"], g["wk"])) if "res" in g else None
        if not v or not v["own"].get("pbp_plays") or not v["opp"].get("pbp_plays"):
            continue
        o, d = v["own"], v["opp"]
        g["oe"] = round(o["pbp_epa"] / o["pbp_plays"], 3)
        g["de"] = round(d["pbp_epa"] / d["pbp_plays"], 3)
        g["sr"] = round(o["pbp_succ"] / o["pbp_plays"], 3)
        if o.get("pbp_xpass_n"):
            g["proe"] = round(o["pbp_db"] / o["pbp_plays"] - o["pbp_xpass"] / o["pbp_xpass_n"], 3)
dump("teams.json", teams)
dump("catalog.json", {"keys": KEYS, "cats": CATALOG})
# Next season's games as soon as nflverse lists them (usually in May), so the survivor pool can open before the site moves
# to that season: [game id, week, home, away, kickoff, home score, away score]
all_reg = [g for g in rows("games.csv") if g["game_type"] == "REG"]
upcoming = max(int(g["season"]) for g in all_reg)
if upcoming > int(SEASON):
    score = lambda v: int(v) if v not in ("", "NA") else None
    dump("next-schedule.json", {"season": upcoming, "games": [
        [g["game_id"], int(g["week"]), g["home_team"], g["away_team"], kickoff_utc(g["gameday"], g["gametime"]) if g["gametime"] else None,
         score(g["home_score"]), score(g["away_score"])] for g in all_reg if int(g["season"]) == upcoming]})
dump("predictions.json", predict.run(rows("games.csv"), int(SEASON), os.path.join(OUT, "predictions.json")))

meta = {
    "season": int(SEASON), "lastWeek": last_week, "nextWeek": next_week,
    # playoff games on the schedule so far: the app only asks for po.json once there are some
    "playoffs": sum(g["season"] == SEASON and g["game_type"] in ("WC", "DIV", "CON", "SB") for g in rows("games.csv")),
    "built": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
    "source": "nflverse (nflverse-data and nfldata), CC-BY 4.0 / open data",
    # lets the game-day workflow skip a rebuild when the schedule (scores) hasn't changed
    "gamesHash": hashlib.sha256(open(os.path.join(RAW, "games.csv"), "rb").read()).hexdigest(),
}
dump("meta.json", meta)
# Sleeper ids (for league sync in the fantasy hub) from the nflverse weekly roster file.
if os.path.exists(os.path.join(RAW, "roster.csv")):
    sleeper = {r["gsis_id"]: r["sleeper_id"] for r in rows("roster.csv") if r.get("sleeper_id") not in (None, "", "NA") and r.get("gsis_id") not in (None, "", "NA")}
    for p in plist:
        if p["id"] in sleeper:
            p["sl"] = sleeper[p["id"]]
dump("players.json", plist)
# draft picks and combine results for player pages (skipped if those raw files are missing)
import build_bio  # noqa: E402
build_bio.main()
# last meetings for each upcoming game, for the matchup previews
import build_h2h  # noqa: E402
build_h2h.main(SEASON)
print(f"season {SEASON}: through week {last_week}, next week {next_week}; {len(plist)} players, {len(teams)} teams")
