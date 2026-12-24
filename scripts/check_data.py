#!/usr/bin/env python3
"""Sanity checks for web/data before it goes live. Exits 1 if anything looks broken.

Usage: python3 scripts/check_data.py [--prev DIR]
  --prev DIR   a copy of web/data from before the rebuild. Used to check that locked
               picks did not change and that the season did not go backwards.
"""
import json, math, os, re, sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
DATA = os.path.join(ROOT, "web", "data")
errors, notes = [], []


def load(path):
    try:
        with open(path) as f:
            return json.load(f)
    except (OSError, ValueError) as e:
        errors.append(f"{os.path.relpath(path, ROOT)}: can't read ({e})")
        return None


def check(cond, msg):
    if not cond:
        errors.append(msg)
    return cond


def finite(x):
    return isinstance(x, (int, float)) and math.isfinite(x)


prev = sys.argv[sys.argv.index("--prev") + 1] if "--prev" in sys.argv else None

meta = load(os.path.join(DATA, "meta.json")) or {}
teams = load(os.path.join(DATA, "teams.json")) or []
players = load(os.path.join(DATA, "players.json")) or []
stats = load(os.path.join(DATA, "stats.json")) or []
catalog = load(os.path.join(DATA, "catalog.json")) or {}
preds = load(os.path.join(DATA, "predictions.json")) or {}

last = meta.get("lastWeek", 0)
check(isinstance(meta.get("season"), int), "meta.json: season missing")
check(1 <= last <= 18, f"meta.json: lastWeek {last} out of range")
check(meta.get("nextWeek", 0) >= last, "meta.json: nextWeek is before lastWeek")

check(len(teams) == 32, f"teams.json: {len(teams)} teams, expected 32")
for t in teams:
    played = [g for g in t.get("games", []) if "res" in g]
    check(len(t.get("games", [])) == 17, f"teams.json: {t.get('id')} has {len(t.get('games', []))} games, expected 17")
    check(t["w"] + t["l"] + t["t"] == len(played), f"teams.json: {t['id']} record doesn't match games played")
    check(finite(t.get("offEpa")) and finite(t.get("defEpa")), f"teams.json: {t['id']} EPA is not a number")

for t in teams:  # the all-seasons team pages end on the same record as the season page
    th = load(os.path.join(DATA, "teamhist", f"{t.get('id')}.json"))
    if th is not None:
        s = th["s"][-1]
        check(len(th["s"]) >= 20 and all("oe" in x for x in th["s"][:-1]), f"teamhist/{t['id']}.json: a season is missing")
        check(s["y"] != meta.get("season") or (s["w"], s["l"], s["t"]) == (t["w"], t["l"], t["t"]), f"teamhist/{t['id']}.json: record doesn't match teams.json")

done = load(os.path.join(DATA, "history", "seasons.json")) or {"seasons": []}
for x in done["seasons"]:  # past season team pages
    ts = load(os.path.join(DATA, "teamseasons", f"{x['season']}.json"))
    if ts is not None:
        check(len(ts["t"]) == len(x["teams"]), f"teamseasons/{x['season']}.json: {len(ts['t'])} teams, expected {len(x['teams'])}")
        check(all(finite(t["oe"]) and len(t["own"]) == len(t["opp"]) == len(ts["keys"]) and t["sk"] and t["po"] for t in ts["t"].values()), f"teamseasons/{x['season']}.json: a team is missing numbers")

for y in [*(x["season"] for x in done["seasons"]), meta.get("season")]:  # team season rosters
    ro = load(os.path.join(DATA, "rosters", f"{y}.json")) or {"t": {}}
    check(len(ro["t"]) >= 31 and all(45 <= sum(not p[14] for p in v) <= 120 for v in ro["t"].values()), f"rosters/{y}.json: a team is missing players")

allt = load(os.path.join(DATA, "alltime", "index.json")) or {"teams": {}}
check(len(allt["teams"]) == 32 and all(v[0] >= 70 and v[1] >= 150 for v in allt["teams"].values()), "alltime/index.json: a franchise is missing players")
era = load(os.path.join(DATA, "era.json")) or {"y": {}, "top": {}}
check(len(era["y"]) >= len(done["seasons"]) and era["top"] and all(finite(x) for v in era["y"].values() for x in v[2] if x is not None) and all(len(t) >= 50 for t in era["top"].values()), "era.json: seasons or leaders are missing")
hall = load(os.path.join(DATA, "halltracker.json")) or {"a": [], "h": []}
check(len(hall["a"]) >= 60 and len(hall["h"]) >= 80 and all(finite(r[6]) and finite(r[7]) for r in hall["a"]), "halltracker.json: too few players")
sgm = load(os.path.join(DATA, "scorigami", "scores.json")) or {"n": 0, "s": [], "t": {}}
check(sgm["n"] >= 18458 and len(sgm["s"]) >= 1103 and sum(s[2] for s in sgm["s"]) == sgm["n"] and len(sgm["t"]) == 32, "scorigami/scores.json: games or scores are missing")
special = load(os.path.join(DATA, "special", "index.json")) or {"seasons": [], "t": {}}
check(len(special["seasons"]) >= len(done["seasons"]) and len(special["t"]) == 32 and all(finite(r[1]) for v in special["t"].values() for r in v), "special/index.json: seasons or teams are missing")
an = load(os.path.join(DATA, "analytics", "index.json")) or {"seasons": [], "t": {}}
an_now = load(os.path.join(DATA, "analytics", f"{an['seasons'][0]}.json")) if an["seasons"] else None
check(len(an["seasons"]) >= len(done["seasons"]) and len(an["t"]) == 32 and all(finite(r[1]) and abs(r[1]) < 25 for v in an["t"].values() for r in v), "analytics/index.json: seasons or teams are missing, or a rating is out of range")
check(an_now and an_now["pass"] and all(len(r) == len(an_now["player"]) and finite(r[5]) for k in ("pass", "rush", "rec") for r in an_now[k]), "analytics/: this season's players are missing or broken")
ps = load(os.path.join(DATA, "passing", "league.json")) or {"s": {}, "m": None}
ps_now = load(os.path.join(DATA, "passing", f"{max(ps['s'])}.json")) if ps["s"] else None
check(len(ps["s"]) >= 20 and ps["m"] and len(ps["m"]["c"]) == 18 and all(finite(v) for r in ps["m"]["c"] for v in r), "passing/league.json: seasons or the model are missing")
check(ps_now and ps_now["q"] and all(sum(b[0] for b in r[7]) == r[4] and os.path.exists(os.path.join(DATA, "passing", "q", f"{r[0]}.json")) for r in ps_now["q"]), "passing/: this season's quarterbacks are missing or broken")
df = load(os.path.join(DATA, "passing", "def", "league.json")) or {"s": {}}
df_now = load(os.path.join(DATA, "passing", "def", f"{max(df['s'])}.json")) if df["s"] else None
check(set(df["s"]) == set(ps["s"]) and df_now and all(len(z) == 18 for z in df_now["t"].values()) and [sum(z[k][0] for z in df_now["t"].values()) for k in range(18)] == [z[0] for z in df["s"][max(df["s"])]], "passing/def/: seasons are missing, or the defenses don't add up to the league")
for kind, size in (("runlanes", 7), ("targetmap", 18)):
    d = load(os.path.join(DATA, kind, f"{season_now}.json")) if (season_now := max((n[:4] for n in os.listdir(os.path.join(DATA, kind)) if n[:4].isdigit()), default="")) else None
    check(d and d["lg"] and d["r"] and all(len(r[7]) == size and sum(x[0] for x in r[7]) == r[5] and os.path.exists(os.path.join(DATA, kind, "p", f"{r[0]}.json")) for r in d["r"]), f"{kind}/: this season's players are missing or broken")
kk = load(os.path.join(DATA, "kicks", "league.json")) or {"m": {"c": []}, "s": {}, "r": {}}
check(len(kk["s"]) > len(done["seasons"]) - 1 and len(kk["m"]["c"]) == 10 and all(finite(v) for v in kk["m"]["c"]), "kicks/league.json: seasons or the model are missing")
check(all(kk["r"].get(y) and all(len(r) == len(kk["row"]) and abs(r[10]) < 2 and abs(r[11]) < 1 for r in kk["r"][y]) for y in [*kk["s"], "all"]), "kicks/league.json: a season's kickers are missing or out of range")
twins = load(os.path.join(DATA, "twins.json")) or {"t": [], "f": []}
check(len(twins["t"]) >= 31 * len(done["seasons"]) and all(len(r[-1]) == len(twins["f"]) and all(v is None or finite(v) for v in r[-1]) for r in twins["t"]), "twins.json: team seasons are missing or broken")
drama = [load(os.path.join(DATA, "greatest", f"{x}.json")) or {"g": []} for x in ("past", "now")]
check(len(drama[0]["g"]) >= 7000 and all(len(g) == 14 and finite(g[11]) for d in drama for g in d["g"]), "greatest/: games are missing or broken")
clutch = load(os.path.join(DATA, "clutch", "career.json")) or {"a": {}}
check(all(len(clutch["a"].get(k, [])) >= 50 for k in ("QB", "RB", "WR", "TE", "K", "DEF")), "clutch/career.json: too few players")
check(len((load(os.path.join(DATA, "vs", "now.json")) or {"t": {}})["t"]) == 32, "vs/now.json: a team is missing its head coach")
sq = load(os.path.join(DATA, "squares.json")) or {}
check(all(k in sq and all(len(c) == 100 and sum(c) == 2 * sq[k]["n"] for c in sq[k]["c"]) for k in ("all", "post", "sb")), "squares.json: counts don't add up")
props = (load(os.path.join(DATA, "superbowl-props.json")) or {"props": []})["props"]
check(len(props) >= 20 and all(len({a["id"] for a in x["a"]}) == len(x["a"]) >= 2 for x in props), "superbowl-props.json: questions are missing or broken")
bb = (load(os.path.join(DATA, "bestball.json")) or {"players": []})["players"]
check(len(bb) >= 400 and len({p[0] for p in bb}) == len(bb) and all(len(p) == 7 and p[2] in ("QB", "RB", "WR", "TE") and all(finite(v) for v in p[5]) for p in bb), "bestball.json: players are missing or broken")
bp = load(os.path.join(DATA, "bestball-points", f"{meta.get('season')}.json")) or {"games": {}, "p": {}}
check(len(bp["games"]) >= 250 and all(len(bp["p"].get(gid, {})) >= 8 for gid, g in bp["games"].items() if g[4]) and all(finite(v) for p in bp["p"].values() for s, _ in p.values() for v in s.values()) and all(sum(i.startswith("DEF-") for i in p) == 2 for p in bp["p"].values()), "bestball-points/: this season's games are missing or broken")
for wk in sorted({g[0] for g in bp["games"].values() if g[4]}):  # every scored week has its big plays (Watch the tape)
    big = load(os.path.join(DATA, "bigplays", f"{meta.get('season')}-{wk:02d}.json")) or {}
    check(all(len(big.get(gid, [])) >= 3 and all(len(p) == 4 and p[2] and p[3] for p in big[gid]) for gid, g in bp["games"].items() if g[4] and g[0] == wk), f"bigplays: week {wk} is missing games or plays")
bm = load(os.path.join(DATA, "bestball.json")) or {}
check(sum(p[2] == "DEF" for p in bm.get("more", [])) == 32 and sum(p[2] == "K" for p in bm.get("more", [])) >= 28 and len(bm.get("st", {})) >= 300 and all(finite(v) for s in bm["st"].values() for v in s), "bestball.json: kickers, defenses, or projected stats are missing or broken")
check(len((bm.get("bye") or [0, {}])[1]) == 32, "bestball.json: a team is missing its bye week")
check(len(bm.get("dyn", {})) >= 300 and all(finite(v) for v in bm["dyn"].values()), "bestball.json: dynasty values are missing or broken")
check(isinstance(bm.get("inj"), dict) and set(bm["inj"].values()) <= {"IR", "Out", "Doubtful", "Questionable"}, "bestball.json: injuries are missing or broken")
nums = load(os.path.join(DATA, "numbers", "index.json")) or {"n": {}}
check(len(nums["n"]) == 100 and all(v[0] >= 20 for v in nums["n"].values()), "numbers/index.json: a jersey number is missing its players")
check(sum(v[1] for v in nums["n"].values()) >= 1000 or last < 2, "numbers/index.json: too few players on rosters now")
cnums = load(os.path.join(DATA, "cfb", "numbers", "index.json")) or {"n": {}}
check(len(cnums["n"]) == 100 and all(v[0] >= 50 for v in cnums["n"].values()), "cfb/numbers/index.json: a jersey number is missing its players")
check(len(players) >= 300, f"players.json: only {len(players)} players")
bad = [p["name"] for p in players if not p.get("wk") or not all(finite(w.get("ppr")) for w in p["wk"])]
check(not bad, f"players.json: bad weekly data for {bad[:5]}")
check(len(stats) >= 1000, f"stats.json: only {len(stats)} players")
check(len(catalog.get("keys", [])) >= 100, "catalog.json: too few stat keys")
nkeys = len(catalog.get("keys", []))
check(all(int(i) < nkeys for p in stats[:200] for w in p["wk"] for i in w[2]), "stats.json: stat index outside the catalog")

for wk in range(1, last + 1):
    g = load(os.path.join(DATA, "games", f"week-{wk:02d}.json"))
    if g is not None:
        check(len(g) >= 10, f"games/week-{wk:02d}.json: only {len(g)} games")
        check(all(len(x.get("plays", [])) > 80 for x in g.values()), f"games/week-{wk:02d}.json: a game has too few plays")

# the embed cards keep their own copy of the team badge colors
badge_css = [re.findall(r"\.tmb-[A-Z]{2,3}\{--c:[^}]*\}", open(os.path.join(ROOT, "web", *p)).read()) for p in (("app.css",), ("embed", "embed.css"))]
check(len(badge_css[0]) == 32 and badge_css[0] == badge_css[1], "team badge colors differ between app.css and embed/embed.css")

games = preds.get("games", [])
check(len(games) >= 100, f"predictions.json: only {len(games)} picks")

if prev:
    pm = load(os.path.join(prev, "meta.json")) or {}
    check(last >= pm.get("lastWeek", 0), f"season went backwards: week {pm.get('lastWeek')} -> {last}")
    pp = load(os.path.join(prev, "predictions.json")) or {}
    now = {g["gid"]: g for g in games}
    for g in pp.get("games", []):
        if g.get("kind") != "locked":
            continue
        n = now.get(g["gid"])
        if not check(n is not None, f"locked pick {g['gid']} disappeared"):
            continue
        for k in ("pick", "pred", "wp", "made"):
            check(n.get(k) == g.get(k), f"locked pick {g['gid']} changed {k}: {g.get(k)} -> {n.get(k)}")
    notes.append(f"compared with previous data (week {pm.get('lastWeek')})")

print(f"Checked season {meta.get('season')} through week {last}: {len(teams)} teams, {len(players)} fantasy players, "
      f"{len(stats)} players with stats, {len(games)} picks. " + " ".join(notes))
if errors:
    print(f"\n{len(errors)} problem(s):")
    for e in errors:
        print(" -", e)
    sys.exit(1)
print("All good.")
