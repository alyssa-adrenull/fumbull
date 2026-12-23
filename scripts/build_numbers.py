#!/usr/bin/env python3
"""Jersey numbers: who wore what, for which team, in every season since 1999 (#numbers, #number-<n>).

  python3 scripts/build_numbers.py         this season again (daily refresh; needs raw/ from fetch_data.sh)
  python3 scripts/build_numbers.py --all   every season since 1999 (downloads about 250 MB into raw/rosters/)
A finished season missing from data/numbers.json (right after a season ends) is downloaded and added by itself.

Source: nflverse rosters. Weekly rosters since 2002 show number changes and trades inside a season; 1999 to 2001
only have one roster a season. A number counts when the player was on the active roster (or inactive on game day)
wearing it; a season spent on injured reserve only extends a number already worn for that team. Before 2023 nobody could wear 0, so a 0 from then means the number is unknown.
nflverse has no numbers for seasons before 1999, so legends and retired numbers come from scripts/facts/numbers.txt.

Writes data/numbers.json (committed; finished seasons only, one row per player, season, team, and number) and,
from it, web/data/numbers/:
  index.json   {"first", "last", "n": {number: [players, wearing it now, [the top 3 as [id, name, pos, page]]]}}
  <n>.json     {"p": [[id, name, pos, [[team, from, to], ...], score, seasons, honors, page], ...]} best first,
                "old": [[id or "", name, pos, teams, years, team that retired it or "", hall of fame], ...]} legends and retired numbers
  now.json     {team: {number: [[id, name, pos, page], ...]}} this season's rosters, for the header search
  p/<xx>.json  {id: [[number, team, from, to], ...]} by player, split into 64 files like history/careers/
"page" is 1 when the player has a page on Fumbull. Team ids are as they were that season (OAK, SD, STL).

The score ranks the best to wear a number. Each season counts for the number worn most that year:
  production / the average of that season's top players at the position (12 QB, 24 RB, 36 WR, 12 TE, 40 DL, 40 LB,
  48 DB, 12 K, 12 P) x 10, at most 20 (kickers and punters x 4, at most 8)
plus honors, shared out by the seasons spent in each number: Hall of Fame 40, first-team All-Pro 6, Pro Bowl 2.
Production is PPR fantasy points on offense; tackles, sacks, takeaways, and passes defended on defense; field
goals and extra points; and punts. Offensive linemen have no stats, so half their career Approximate Value counts.
"""
import csv
import json
import os
import re
import sys
import urllib.request
from collections import Counter, defaultdict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "raw")
DATA = os.path.join(ROOT, "web", "data")
STORE = os.path.join(ROOT, "data", "numbers.json")
OUT = os.path.join(DATA, "numbers")
REL = "https://github.com/nflverse/nflverse-data/releases/download"
FIRST, WEEKLY, ZERO = 1999, 2002, 2023
SHARDS = 64
TEAM = {"ARZ": "ARI", "BLT": "BAL", "CLV": "CLE", "HST": "HOU", "SL": "STL"}
WORE = {"ACT", "INA", "RES"}
TOP = {"QB": 12, "RB": 24, "WR": 36, "TE": 12, "DL": 40, "LB": 40, "DB": 48, "K": 12, "P": 12}
GROUP = {"FB": "RB", "HB": "RB", "DE": "DL", "DT": "DL", "NT": "DL", "ILB": "LB", "OLB": "LB", "MLB": "LB", "CB": "DB", "S": "DB",
         "SS": "DB", "FS": "DB", "SAF": "DB", "PK": "K"}
BACK = {"CB": "CB", "SLOT_CB": "CB", "S": "S", "SS": "S", "FS": "S", "SAF": "S", "SAFETY": "S", "HIGH_SAFETY": "S"}


def shard(pid):
    # same hash as shardOf() in web/app.js and shard() in build_history.py
    h = 2166136261
    for ch in pid:
        h = ((h ^ ord(ch)) * 16777619) & 0xFFFFFFFF
    return h % SHARDS


def load(p):
    with open(p) as f:
        return json.load(f)


def dump(p, v):
    os.makedirs(os.path.dirname(p), exist_ok=True)
    tmp = p + ".tmp"
    with open(tmp, "w") as f:
        json.dump(v, f, separators=(",", ":"), ensure_ascii=False)
    os.replace(tmp, p)


def rows(path):
    with open(path, newline="") as f:
        yield from csv.DictReader(f)


def number(r, y):
    try:
        n = int(float(r["jersey_number"]))
    except ValueError:
        return None
    return n if (0 if y >= ZERO else 1) <= n <= 99 else None


def season_rows(y, path):
    """[[id, name, pos, team, number, weeks, 1 if ever active], ...] for one season, in the order worn."""
    seen, who, active = {}, {}, set()
    for r in rows(path):
        n, pid = number(r, y), r["gsis_id"]
        if n is None or not pid or (y >= WEEKLY and r["status"] not in WORE):
            continue
        wk = int(float(r.get("week") or 0))
        k = (pid, TEAM.get(r["team"], r["team"]), n)
        seen.setdefault(k, set()).add(wk)
        if y < WEEKLY or r["status"] != "RES":
            active.add(k)
        who[pid] = (r["full_name"], r["depth_chart_position"] if r["position"] in ("OL", "DL", "DB", "") and r["depth_chart_position"] else r["position"])
    # on two teams in the same weeks: a mix-up in the source, so the longer run wins
    by = defaultdict(list)
    for k in seen:
        by[k[0]].append(k)
    for ks in by.values():
        ks.sort(key=lambda k: -len(seen[k]))
        for i, b in enumerate(ks):
            if any(a in seen and a[1] != b[1] and len(seen[a] & seen[b]) > max(1, len(seen[b]) / 2) for a in ks[:i]):
                del seen[b]
    out = [[pid, *who[pid], t, n, len(wks), int((pid, t, n) in active), min(wks)] for (pid, t, n), wks in seen.items()]
    # a number listed for a single week next to a longer run with the same team is a preseason leftover or a typo
    longest = Counter()
    for r in out:
        longest[r[0], r[3]] = max(longest[r[0], r[3]], r[5])
    out = [r for r in out if r[5] > 1 or longest[r[0], r[3]] == 1]
    out.sort(key=lambda r: (r[0], r[7]))
    return [r[:7] for r in out]


def fetch(url, path):
    if not os.path.exists(path):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        urllib.request.urlretrieve(url, path + ".tmp")
        os.replace(path + ".tmp", path)
    return path


def roster_file(y):
    kind = ("weekly_rosters", f"roster_weekly_{y}.csv") if y >= WEEKLY else ("rosters", f"roster_{y}.csv")
    return fetch(f"{REL}/{kind[0]}/{kind[1]}", os.path.join(RAW, "rosters", kind[1]))


def f(x):
    try:
        return float(x or 0)
    except ValueError:
        return 0.0


def production(g, v):
    if g in ("QB", "RB", "WR", "TE"):
        return v("fantasy_points_ppr")
    if g in ("DL", "LB", "DB"):
        return (v("def_tackles_solo") + v("def_tackle_assists") / 2 + v("def_tackles_for_loss") + v("def_sacks") * 4 + v("def_qb_hits")
                + v("def_interceptions") * 5 + v("def_pass_defended") * 1.5 + v("def_fumbles_forced") * 3 + v("def_tds") * 6)
    if g == "K":
        return v("fg_made") * 3 + v("pat_made")
    return v("pt_yards") / 40


def season_scores(season):
    """{(id, season): points for that season, set against that year's top players at the position}"""
    prod = defaultdict(list)
    hist = os.path.join(DATA, "history", "careers")
    for s in sorted(os.listdir(hist)):
        sh = load(os.path.join(hist, s))
        ix = {c: i + 2 for i, c in enumerate(sh["cols"])}
        for pid, c in sh["players"].items():
            g = GROUP.get(c.get("pos"), c.get("pos"))
            if g in TOP:
                for r in c["s"]:
                    prod[g, r[0]].append((production(g, lambda k, r=r: r[ix[k]] or 0), pid))
    last = max(y for _, y in prod)
    if season > last:
        tot, pos = defaultdict(Counter), {}
        for r in rows(os.path.join(RAW, "stats_player_week.csv")):
            if r["season_type"] != "REG":
                continue
            pos[r["player_id"]] = r["position"]
            for k, x in r.items():
                if k.startswith(("def_", "fg_made", "pat_made", "fantasy_points_ppr", "pt_yards", "punt_yards")):
                    tot[r["player_id"]][k] += f(x)
        for pid, t in tot.items():
            g = GROUP.get(pos[pid], pos[pid])
            if g in TOP:
                prod[g, season].append((production(g, lambda k, t=t: t[k]), pid))
    out = {}
    for (g, y), ps in prod.items():
        ps.sort(reverse=True)
        top = ps[:TOP[g]]
        avg = sum(p for p, _ in top) / len(top)
        w, cap = (4, 8) if g in ("K", "P") else (10, 20)
        for p, pid in ps:
            out[pid, y] = max(0, min(cap, p / avg * w)) if avg else 0
    return out


def db_positions(store):
    """{id: "CB" or "S"} for defensive backs: what the season rosters listed them as most often (Ronde Barber's latest is FS,
    after 13 seasons at CB), and for the ones only ever called a DB, players.csv (PFF's position, the NFL's tracking position, and the plain one). The rest really are just "DB"."""
    count = defaultdict(Counter)
    for rs in store.values():
        for pid, _, pos, *_ in rs:
            if pos in BACK:
                count[pid][BACK[pos]] += 1
    out = {pid: c.most_common(1)[0][0] for pid, c in count.items()}
    for r in rows(os.path.join(RAW, "players.csv")):
        back = next((BACK[r[k]] for k in ("pff_position", "ngs_position", "position") if r[k] in BACK), None)
        if back:
            out.setdefault(r["gsis_id"], back)
    return out


def honors():
    """{id: [hall of fame, first-team All-Pros, Pro Bowls, career AV]} from nflverse's draft data, plus our Hall of Fame list."""
    out = {}
    for r in rows(os.path.join(RAW, "draft_picks.csv")):
        if r["gsis_id"]:
            out[r["gsis_id"]] = [int(r["hof"].upper() == "TRUE"), int(f(r["allpro"])), int(f(r["probowls"])), f(r["car_av"])]
    return out


def hall():
    """{(name, position group): 1} for Hall of Fame players, to catch the undrafted ones like Kurt Warner."""
    key = lambda n: re.sub(r"[^a-z]", "", n.lower())  # noqa: E731
    return {key(m[1]): (m[0], set(m[4])) for m in load(os.path.join(DATA, "legacy", "hof.json"))["m"] if m[2] == "P"}, key


def legends():
    """{number: [[id or "", name, pos, teams, years, retired by, hall of fame], ...]} from scripts/facts/numbers.txt."""
    out = defaultdict(list)
    with open(os.path.join(ROOT, "scripts", "facts", "numbers.txt")) as fh:
        for line in fh:
            if line.strip() and not line.startswith("#"):
                n, name, pos, teams, years, retired, hof, pid = line.rstrip("\n").split("|")
                out[int(n)].append([pid, name, pos, teams.split(), years, retired, int(hof or 0)])
    return out


def main():
    season = load(os.path.join(DATA, "meta.json"))["season"]
    store = load(STORE) if os.path.exists(STORE) else {}
    if "--all" in sys.argv:
        store = {}
    missing = [y for y in range(FIRST, season) if str(y) not in store]
    for y in missing:
        store[str(y)] = season_rows(y, roster_file(y))
    if missing:
        dump(STORE, dict(sorted(store.items())))
    store[str(season)] = season_rows(season, os.path.join(RAW, "roster_weekly.csv"))

    pages = {r[0]: (r[1], r[2]) for r in load(os.path.join(DATA, "history", "index.json"))["players"]}
    pages.update({p["id"]: (p["name"], p["pos"]) for p in load(os.path.join(DATA, "stats.json"))})
    sc, hon, (hof, key) = season_scores(season), honors(), hall()
    FRN = {"STL": "LA", "SD": "LAC", "OAK": "LV"}

    names, stints, main_no, seasons_in = {}, defaultdict(list), {}, defaultdict(set)
    for y, rs in sorted(store.items()):
        y = int(y)
        weeks = defaultdict(Counter)
        for pid, name, pos, team, n, wks, active in rs:
            names[pid] = (name, pos)
            st = stints[pid]
            old = next((s for s in reversed(st) if s[0] == n and s[1] == team and s[3] >= y - 1), None)
            if old:
                old[3] = y
            elif not active:
                continue
            else:
                st.append([n, team, y, y])
            weeks[pid][n] += wks
            seasons_in[pid, n].add(y)
        for pid, c in weeks.items():
            main_no[pid, y] = c.most_common(1)[0][0]
    names.update({p: pages[p] for p in names if p in pages})
    backs = db_positions(store)
    names.update({p: (nm, backs[p]) for p, (nm, pos) in names.items() if (pos == "DB" or pos in BACK) and p in backs})

    points, years = Counter(), Counter(p for p, _ in main_no)
    for (pid, y), n in main_no.items():
        points[pid, n] += sc.get((pid, y), 0)
    byn, medals = defaultdict(list), {}
    for pid, st in stints.items():
        h = list(hon.get(pid, [0, 0, 0, 0]))
        if not h[0]:
            m = hof.get(key(names[pid][0]))
            h[0] = int(bool(m and m[1] & {FRN.get(s[1], s[1]) for s in st} and years[pid] >= 5))
        medals[pid] = h
        for n in dict.fromkeys(s[0] for s in st):
            share = sum(1 for y in seasons_in[pid, n] if main_no[pid, y] == n) / years[pid]
            s = points[pid, n] + share * (h[0] * 40 + h[1] * 6 + h[2] * 2)
            if GROUP.get(names[pid][1], names[pid][1]) not in TOP:
                s += share * h[3] / 2
            byn[n].append([pid, names[pid][0], names[pid][1], [s2[1:] for s2 in st if s2[0] == n], round(s, 1), len(seasons_in[pid, n]),
                           [h[0], h[1], h[2]], int(pid in pages)])

    now, cur = defaultdict(lambda: defaultdict(list)), Counter()
    latest = {}
    for r in store.get(str(season), []):
        latest[r[0]] = r  # the last team and number of the season so far
    here = {r["gsis_id"]: TEAM.get(r["team"], r["team"]) for r in rows(os.path.join(RAW, "roster.csv")) if r["status"] in WORE}
    for pid, r in latest.items():
        if here.get(pid) == r[3]:
            now[r[3]][r[4]].append([pid, *names[pid], int(pid in pages)])
            cur[r[4]] += 1
    dump(os.path.join(OUT, "now.json"), {t: dict(sorted(v.items())) for t, v in sorted(now.items())})

    index, old = {}, legends()
    for n in range(100):
        ps = sorted(byn[n], key=lambda r: (-r[4], -r[5], r[1]))
        index[n] = [len(ps), cur[n], [[r[0], r[1], r[2], r[7]] for r in ps[:3]]]
        dump(os.path.join(OUT, f"{n}.json"), {"p": ps, "old": old[n]})
    dump(os.path.join(OUT, "index.json"), {"first": FIRST, "last": season, "n": index})
    sh = defaultdict(dict)
    for pid, st in stints.items():
        if pid in pages:
            sh[shard(pid)][pid] = st
    for i in range(SHARDS):
        dump(os.path.join(OUT, "p", f"{i:02d}.json"), sh[i])
    print(f"numbers: {len(stints)} players since {FIRST}, {sum(cur.values())} on rosters now")


if __name__ == "__main__":
    main()
