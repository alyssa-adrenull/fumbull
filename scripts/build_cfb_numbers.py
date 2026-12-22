#!/usr/bin/env python3
"""College jersey numbers: who wore what, for which FBS team (#college-numbers, #college-number-<n>).

  python3 scripts/build_cfb_numbers.py         this season again (cfb-data.yml, right after build_cfb.py; no calls)
  python3 scripts/build_cfb_numbers.py --all   start over from 2006 (one CollegeFootballData call per season)

Source: CollegeFootballData.com rosters, one per team and season, with two limits:
  - Rosters are complete from 2009 on. For 2006 to 2008 only some players have a number (nearly every stat leader does),
    and earlier rosters have next to none, so the pages start in 2006 and say so.
  - It keeps one number per player, the latest, and shows it on every roster he was ever on: Jalen Hurts is #1 at Alabama
    too, where he wore 2. So for the seasons before we started saving rosters (2026), a number only counts for the last
    school a player was at. From 2026 on, data/cfb_roster.json keeps each season as it was, so changes and transfers show.
Numbers retired by a school, which go back much further, come from scripts/facts/cfb_numbers.txt (Wikipedia). College
players could first wear 0 in 2020, so an earlier 0 means unknown.

build_cfb.py saves this season's roster to raw/cfb_roster.json from a call it makes anyway; it's copied to
data/cfb_roster.json (committed), {"season", "rows": [[id, name, pos, team id, number], ...]}. When a new season starts,
the old copy is first added to data/cfb_numbers.json (committed; finished seasons only):
{"last": season, "p": {id: [name, pos, [[number, team id, from, to], ...]]}}. From both, web/data/cfb/numbers/:
  index.json   {"first", "full", "last", "t": {id: [school, abbr, color]} for teams no longer in FBS,
                "n": {number: [players, wearing it now, [the top 3 as [id, name, pos, page]]]}}
  <n>.json     {"p": [[id, name, pos, [[team id, from, to], ...], score, seasons, awards, page], ...]} best first,
                "old": [[name, team id, years, year retired, hall of fame], ...]} numbers retired by a school
  now/<n>.json {team id: [[id, name, pos, page], ...]} this season's rosters, for the header search
  p/<xx>.json  {id: [[number, team id, from, to], ...]} for players with a page this season, split into 64 files
"page" is 1 when the player has a page (a stat this season).

The score ranks the best to wear a number: each time a player finished in the FBS top 60 of a stat (passing, rushing, and
receiving yards, passing and rushing touchdowns, catches, tackles, sacks, and interceptions) is worth up to 6 points, 6 for
first down to 0.1 for 60th, at most 20 a season; the Heisman Trophy adds 40, and each other major award 12. Everything goes
to the number worn that season.
"""
import os
import re
import sys
import unicodedata
from collections import Counter, defaultdict

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_cfb import OUT as CFB, ROOT, call, g  # noqa: E402
from build_cfb_history import LEAD, TOPN  # noqa: E402
from build_numbers import SHARDS, dump, load, shard  # noqa: E402

STORE = os.path.join(ROOT, "data", "cfb_numbers.json")
OUT = os.path.join(CFB, "numbers")
CACHE = os.path.join(ROOT, "raw", "cfb_rosters")
FRESH = os.path.join(ROOT, "raw", "cfb_roster.json")
NOW = os.path.join(ROOT, "data", "cfb_roster.json")
FIRST, FULL, ZERO = 2006, 2009, 2020
ALIAS = {"oluoluwatimi": "olusegunoluwatimi", "tretomlinson": "treviushodgestomlinson"}  # award lists' short names


def key(name):
    """A name without accents, punctuation, or a suffix, to match players across lists."""
    s = unicodedata.normalize("NFD", name).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z]", "", re.sub(r",?\s+(jr|sr|ii|iii|iv|v)\.?$", "", s))


def merge_doubles(players, page):
    """Drops the shorter (or the one without a page) of two entries that are one player under two ids: same name, number, and team, at the same time."""
    seen = {}
    for pid, (name, _, stints) in list(players.items()):
        n, team, a, b = stints[-1]
        k = (key(name), n, team)
        o = seen.get(k)
        if o and players[o][2][-1][2] <= b and a <= players[o][2][-1][3]:
            keep, gone = (pid, o) if (pid in page, b, -a) > (o in page, players[o][2][-1][3], -players[o][2][-1][2]) else (o, pid)
            if len(players[gone][2]) == 1:
                del players[gone]
                seen[k] = keep
        else:
            seen[k] = pid


def roster_rows(raw, ids):
    """[[id, name, pos, team id, number or None], ...] from CollegeFootballData's /roster, FBS teams only."""
    out = []
    for r in raw:
        t = ids.get(r.get("team"))
        # a few names carry a stray "ESPN" in the middle
        name = " ".join(x.strip() for x in (g(r, "firstName", "first_name"), g(r, "lastName", "last_name")) if x).replace(" ESPN ", " ")
        if t is not None and name:
            out.append([str(r["id"]), name, r.get("position") or "", t, r.get("jersey")])
    return out


def past_roster(y):
    """A finished season's roster, kept in raw/ once fetched."""
    path = os.path.join(CACHE, f"{y}.json")
    if not os.path.exists(path):
        token = os.environ.get("CFBD_API_KEY", "").strip()
        if not token:
            sys.exit(f"The {y} college rosters are needed, and CFBD_API_KEY is not set.")
        ids = {t[1]: t[0] for t in load(os.path.join(CFB, "history", f"{y}.json"))["teams"]}
        rows = roster_rows(call(f"/roster?year={y}", token, []) or [], ids)
        if len(rows) < 1000:
            sys.exit(f"CollegeFootballData's {y} rosters came back almost empty ({len(rows)} players).")
        dump(path, rows)
    return load(path)


def worn(rows, y):
    """{id: [name, pos, team id, number]} for the rows with a real number."""
    out = {}
    for pid, name, pos, team, n in rows:
        if n is not None and (0 if y >= ZERO else 1) <= n <= 99:
            out.setdefault(pid, []).append([name, "" if pos == "?" else pos, team, n])
    return out


def add_season(players, y, rows):
    """Adds one season to {id: [name, pos, stints]}, in season order."""
    for pid, rs in worn(rows, y).items():
        p = players.setdefault(pid, ["", "", []])
        last = p[2][-1] if p[2] else None
        # listed for two schools (a transfer already on the next roster): the one he was at before counts
        name, pos, team, n = next((r for r in rs if last and last[1] == r[2]), rs[0])
        p[0], p[1] = name, pos or p[1]
        # same number and team as his last one: the same stint, also over one season without a number on the roster
        if last and last[:2] == [n, team] and last[3] >= y - 2:
            last[3] = y
        else:
            p[2].append([n, team, y, y])


def backfill(season, rows):
    """Every season from FIRST to the one before this, counting a player's number only for his last school."""
    players = {}
    for y in range(FIRST, season):
        add_season(players, y, past_roster(y))
    here = worn(rows, season)
    for pid in list(players):
        p = players[pid]
        p[2] = p[2][-1:]
        if pid in here and p[2][0][1] not in {r[2] for r in here[pid]}:
            del players[pid]  # moved this season: the number is the new school's
    return players


def season_leaders(season):
    """{season: {(name key, team id): points}} from the season stat leaders."""
    out = {}
    for y in range(FIRST, season + 1):
        pts = Counter()
        if y < season:
            tops = [[(r[0], r[1]) for r in c["top"][:TOPN]] for c in load(os.path.join(CFB, "history", f"{y}.json"))["leaders"].values()]
        else:
            d = load(os.path.join(CFB, "players.json"))
            tops = []
            for cat, stat, _ in LEAD:
                i = d["cats"][cat].index(stat)
                ps = sorted((p for p in d["players"] if p[4].get(cat) and p[4][cat][i]), key=lambda p: -p[4][cat][i])
                tops.append([(p[1], p[3]) for p in ps[:TOPN]])
        for top in tops:
            for i, (name, team) in enumerate(top):
                if team:
                    pts[key(name), team] += (TOPN - i) / TOPN * 6
        out[y] = {k: min(20, v) for k, v in pts.items()}
    return out


def awards():
    """{(name key, season): [award ids]} since FIRST."""
    out = defaultdict(list)
    with open(os.path.join(ROOT, "scripts", "facts", "cfb_awards.txt")) as fh:
        for line in fh:
            if line.strip() and not line.startswith("#"):
                a, y, name, _, school = line.rstrip("\n").replace("Miami (FL)", "Miami").split("|")
                if int(y) >= FIRST:
                    out[ALIAS.get(key(name), key(name)), int(y)].append((a, school))
    return out


def retired():
    out = defaultdict(list)
    with open(os.path.join(ROOT, "scripts", "facts", "cfb_numbers.txt")) as fh:
        for line in fh:
            if line.strip() and not line.startswith("#"):
                n, name, team, _, years, year, hof = line.rstrip("\n").split("|")
                out[int(n)].append([name, int(team), years, year, int(hof)])
    return out


def main():
    season = load(os.path.join(CFB, "meta.json"))["season"]
    fresh = next((load(p) for p in (FRESH, NOW) if os.path.exists(p)), {})
    if fresh.get("season") != season or len(fresh["rows"]) < 5000:
        print("college numbers: no full roster for this season (build_cfb.py saves it), nothing rebuilt")
        return
    if "--all" in sys.argv or not os.path.exists(STORE):
        store = {"last": season - 1, "p": backfill(season, fresh["rows"])}
        dump(STORE, store)
    else:
        store = load(STORE)
        if store["last"] < season - 1:
            done = load(NOW)
            if done["season"] != store["last"] + 1:
                sys.exit(f"data/cfb_roster.json is {done['season']}, expected {store['last'] + 1}: run with --all.")
            add_season(store["p"], done["season"], done["rows"])
            store["last"] = done["season"]
            dump(STORE, store)
    dump(NOW, fresh)
    players = store["p"]
    add_season(players, season, fresh["rows"])
    teams = {t["id"]: t["school"] for t in load(os.path.join(CFB, "teams.json"))}
    gone = {}
    for y in range(FIRST, season):
        for t in load(os.path.join(CFB, "history", f"{y}.json"))["teams"]:
            if t[0] not in teams:
                gone[t[0]] = [t[1], t[2], t[4]]
    school = {**teams, **{k: v[0] for k, v in gone.items()}}
    page = {p[0] for p in load(os.path.join(CFB, "players.json"))["players"]}
    merge_doubles(players, page)
    lead, won = season_leaders(season), awards()

    byn, now, missed = defaultdict(list), defaultdict(lambda: defaultdict(list)), set(won)
    for pid, (name, pos, stints) in players.items():
        k = key(name)
        has = int(pid in page)
        for n in dict.fromkeys(s[0] for s in stints):
            mine = [s for s in stints if s[0] == n]
            score, got = 0, []
            for _, team, a, b in mine:
                for y in range(a, b + 1):
                    score += lead[y].get((k, team), 0)
                    for award, where in won.get((k, y), []):
                        if key(where) == key(school[team]):
                            missed.discard((k, y))
                            score += 40 if award == "heisman" else 12
                            got.append([award, y])
            byn[n].append([pid, name, pos, [s[1:] for s in mine], round(score, 1), sum(s[3] - s[2] + 1 for s in mine), got, has])
        n, team, _, last = stints[-1]
        if last == season:
            now[n][team].append([pid, name, pos, has])

    index, old = {}, retired()
    for n in range(100):
        ps = sorted(byn[n], key=lambda r: (-r[4], -r[5], r[1], r[0]))
        index[n] = [len(ps), sum(map(len, now[n].values())), [[r[0], r[1], r[2], r[7]] for r in ps[:3]]]
        dump(os.path.join(OUT, f"{n}.json"), {"p": ps, "old": old[n]})
        dump(os.path.join(OUT, "now", f"{n}.json"), {t: sorted(v, key=lambda r: r[1]) for t, v in sorted(now[n].items())})
    dump(os.path.join(OUT, "index.json"), {"first": FIRST, "full": FULL, "last": season, "t": dict(sorted(gone.items())), "n": index})
    sh = defaultdict(dict)
    for pid in sorted(page & players.keys()):
        sh[shard(pid)][pid] = players[pid][2]
    for i in range(SHARDS):
        dump(os.path.join(OUT, "p", f"{i:02d}.json"), sh[i])
    print(f"college numbers: {len(players)} players since {FIRST}, {sum(v[1] for v in index.values())} on rosters now")
    if missed:
        print("award winners without a number that season:", ", ".join(f"{k} {y}" for k, y in sorted(missed, key=lambda x: x[1])))


if __name__ == "__main__":
    main()
