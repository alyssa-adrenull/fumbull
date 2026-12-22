#!/usr/bin/env python3
"""Everything the current team page shows, for every finished season: web/data/teamseasons/<year>.json (all teams in one file).

  python3 scripts/build_teamseasons.py            finished seasons without a file, or still missing the draft that followed (none on most days)
  python3 scripts/build_teamseasons.py --all      every season since 1999 (about 2 minutes, plus 450 MB of downloads)
  python3 scripts/build_teamseasons.py 2011 2024  just these

Used by web/teamseason.js (#ts-<team>-<year>), next to data/history. Finished seasons don't change, so each is built once:
the yearly history build redoes them all, and the daily
refresh adds the draft picks once they're in. Reads raw/games.csv, raw/players.csv and raw/draft_picks.csv, and downloads
that season's play-by-play, player and team stats by week, and snap counts from nflverse into raw/past.

The numbers are worked out the way the current season's are: pbp.py, build_tendencies.py, build_defense.py, build_needs.py,
fantasy.py, and predict.py with past_odds.py. Stats nflverse doesn't have for a season (GAPS) are left out, not shown as 0.

  keys   stat names, for "own" and "opp" below
  tend   {"lg": {...}, team: {...}} play-calling: neu (neutral pass rate), proe, "d3_1-3" (3rd and short), go4sm (4th and short)
  def    {team: {...}} epa_db, epa_rush, sack, third
  needs  {"units": [{id, l (label)}] that could be ranked, "teams": {team: {u: {unit: [rank]}, lead: {position: [id, name, age]}}}}
  t      {team: {gp, oe de or dr (EPA per play and ranks), pr, ypg, own, opp (season totals, theirs and their opponents'),
          fp, fpr (PPR points allowed a game to QB RB WR TE K D/ST, and ranks, 1 = fewest),
          g [[week, offense EPA per play, defense, success rate, pass rate over expected]],
          sk skill players [id, name, position, games, standard points, catches, snap %, target share],
          inj who gained when a starter sat [id, name, position, [weeks missed], [[id, name, position, then with and without:
              targets, carries, snap %, standard points, catches]]],
          sos [opponents' w, l, t, rank (1 = easiest), {position: [points they allowed a game, rank]}],
          po playoff odds by week, draft next spring's draft picks [round, pick, id, name, position, college, 1 if he has a career page],
          z zodiac [name, position, unit, birth date]}}
Teams are filed under today's abbreviation (2003 Oakland is LV).
"""
import csv
import json
import os
import sys
import urllib.request
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_defense  # noqa: E402
import build_needs  # noqa: E402
import build_tendencies  # noqa: E402
import past_odds  # noqa: E402
import pbp  # noqa: E402
import predict  # noqa: E402
from build_bio import DRAFT_TEAM  # noqa: E402
from build_birthdays import UNIT  # noqa: E402
from build_teamhist import FIRST, FR, fr, team_season  # noqa: E402
from catalog import CATALOG, HIDDEN  # noqa: E402
from fantasy import FPOS, GROUP, SKILL, dst_tds, dst_week, kicker_week, num  # noqa: E402

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
RAW = os.path.join(ROOT, "raw")
DATA = os.path.join(ROOT, "web", "data")
OUT = os.path.join(DATA, "teamseasons")
URL = "https://github.com/nflverse/nflverse-data/releases/download/"
SNAPS = 2013  # the first full season of snap counts

# Seasons where nflverse has nothing, or only part of it, for a stat
OLD, NO_TARGETS = range(FIRST, 2006), range(2003, 2009)
GAPS = {**{k: OLD for k in ("passing_air_yards", "receiving_air_yards", "passing_yards_after_catch", "receiving_yards_after_catch", "def_qb_hits")},
        **{k: NO_TARGETS for k in ("targets", "receiving_epa")},
        **{k: range(2003, 2012) for k in ("def_tackles_for_loss", "def_tackles_for_loss_yards")},
        **{k: range(FIRST, 2015) for k in ("def_2pt_atts", "def_2pt_made")},
        **{k: range(FIRST, 2001) for k in ("pbp_xpass", "pbp_xpass_n")}}
# and the same for the position group ranks: QB hits, and passes to receivers (incomplete ones didn't name the target)
NEEDS_GAPS = {**{k: OLD for k in ("hit", "d_press")}, **{k: NO_TARGETS for k in ("wr_epa", "wr_ypt", "te_epa", "te_ypt")}}
TEXT = {s["k"] for c in CATALOG for s in c["stats"] if s.get("t") == "text"}
KEYS = [k for k in dict.fromkeys([s["k"] for c in CATALOG if c["id"] not in ("snaps", "fantasy") for s in c["stats"] if "n" not in s and not s.get("a")] + HIDDEN) if k not in TEXT]
SKILL_POS = ("QB", "RB", "WR", "TE")


def rows(path):
    with open(path, newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def load(path):
    with open(path) as f:
        return json.load(f)


def past(rel):
    """A season's file from nflverse, downloaded once into raw/past."""
    path = os.path.join(RAW, "past", os.path.basename(rel))
    if not os.path.exists(path):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        urllib.request.urlretrieve(URL + rel, path + ".part")
        os.replace(path + ".part", path)
    return path


def tidy(x, d=1):
    x = round(x, d)
    return int(x) if x == int(x) else x


def ranks(vals, low=True):
    """{key: 1 for the lowest (or highest)...}; ties share a rank."""
    return {k: 1 + sum(o < v if low else o > v for o in vals.values()) for k, v in vals.items()}


def mean(ws, k):
    return sum(w.get(k) or 0 for w in ws) / len(ws) if ws else 0


def injuries(players, weeks):
    """Who picked up the work when a starter sat, for one team (the rules in web/injury.js). players: {id: player};
    weeks: the weeks the team played."""
    out = []
    for pid, p in players.items():
        mine = {w["wk"] for w in p["wk"]}
        missed = [w for w in weeks if w > min(mine) and w not in mine]
        if p["pos"] not in SKILL_POS or len(p["wk"]) < 3 or not missed or (mean(p["wk"], "ppr") < 8 and mean(p["wk"], "snap") < 60):
            continue
        gained = []
        for qid, q in players.items():
            if qid == pid or q["pos"] not in SKILL_POS:
                continue
            wo = [w for w in q["wk"] if w["wk"] in missed]
            wi = [w for w in q["wk"] if w["wk"] in mine and w["wk"] in weeks]
            if not wo or not wi:
                continue
            d = {k: (mean(wi, k), mean(wo, k)) for k in ("tgt", "car", "snap", "std", "rec", "ppr")}
            up = {k: b - a for k, (a, b) in d.items()}
            if up["tgt"] + up["car"] > 0.5 or up["snap"] > 8 or up["ppr"] > 2:
                gained.append((up["ppr"], [qid, q["name"], q["pos"], *(tidy(x) for k in ("tgt", "car", "snap", "std", "rec") for x in d[k])]))
        if gained:
            gained.sort(key=lambda g: -g[0])
            out.append((mean(p["wk"], "ppr"), [pid, p["name"], p["pos"], missed, [g[1] for g in gained[:5]]]))
    return [r for _, r in sorted(out, key=lambda r: -r[0])[:4]]


def build(y):
    hist = load(os.path.join(DATA, "history", f"season-{y}.json"))
    teams = {t["fr"]: t for t in hist["teams"]}
    bio = {p["gsis_id"]: p for p in rows(os.path.join(RAW, "players.csv")) if p["gsis_id"]}
    games = [{**g, "home_team": fr(g["home_team"]), "away_team": fr(g["away_team"])} for g in rows(os.path.join(RAW, "games.csv")) if int(g["season"]) in (y - 1, y)]
    reg = [g for g in games if int(g["season"]) == y and g["game_type"] == "REG" and g["result"] != ""]
    keys = [k for k in KEYS if y not in GAPS.get(k, ())]

    # ---- team stats: season totals for each team and its opponents, and efficiency
    tw = [r for r in rows(past(f"stats_team/stats_team_week_{y}.csv")) if r["season_type"] == "REG"]
    stat = {(fr(r["team"]), int(r["week"])): r for r in tw}
    eff = team_season(tw)
    plays = list(pbp.plays_in(past(f"pbp/play_by_play_{y}.csv.gz")))
    _, extra, _ = pbp.build(plays)
    extra = {(fr(t), wk): v for (t, wk), v in extra.items()}
    T = {t: {"gp": 0, "own": defaultdict(float), "opp": defaultdict(float), "g": [], "sk": []} for t in teams}
    sched = defaultdict(dict)  # team -> week -> (opponent, points allowed)
    for g in reg:
        h, a, wk = g["home_team"], g["away_team"], int(g["week"])
        sched[h][wk], sched[a][wk] = (a, num(g["away_score"])), (h, num(g["home_score"]))
    for t, o in T.items():
        for wk, (opp, _) in sorted(sched[t].items()):
            for side, r in (("own", stat.get((t, wk))), ("opp", stat.get((opp, wk)))):
                for k in keys if r else ():
                    o[side][k] += num(r.get(k))
            o["gp"] += (t, wk) in stat
            v = extra.get((t, wk))
            if not v:
                continue
            for side in ("own", "opp"):
                for k, x in v[side].items():
                    if k in keys:
                        o[side][k] += x
            a, b = v["own"], v["opp"]
            if a.get("pbp_plays") and b.get("pbp_plays"):
                o["g"].append([wk, round(a.get("pbp_epa", 0) / a["pbp_plays"], 3), round(b.get("pbp_epa", 0) / b["pbp_plays"], 3), round(a.get("pbp_succ", 0) / a["pbp_plays"], 3),
                               round(a.get("pbp_db", 0) / a["pbp_plays"] - a["pbp_xpass"] / a["pbp_xpass_n"], 3) if a.get("pbp_xpass_n") else None])
        e = eff[t]
        o.update({"oe": e["oe"], "de": e["de"], "or": e["or"], "dr": e["dr"], "pr": e["pr"], "ypg": e["yo"]})
        for side in ("own", "opp"):
            o[side] = [tidy(o[side].get(k, 0), 2) for k in keys]

    # ---- players: fantasy points allowed, skill players, injury impact, zodiac signs
    snaps, gsis = {}, {p["pfr_id"]: i for i, p in bio.items() if p["pfr_id"]}
    if y >= SNAPS:
        for s in rows(past(f"snap_counts/snap_counts_{y}.csv")):
            if s["game_type"] == "REG" and s["pfr_player_id"] in gsis:
                snaps[gsis[s["pfr_player_id"]], int(s["week"])] = round(num(s["offense_pct"]) * 100)
    allowed, squad, skill = defaultdict(lambda: defaultdict(float)), {}, {}
    for r in sorted(rows(past(f"stats_player/stats_player_week_{y}.csv")), key=lambda r: int(r["week"])):
        pid, wk, t = r["player_id"], int(r["week"]), fr(r["team"])
        if not pid or t not in T:
            continue
        squad[pid] = (t, r["player_display_name"], r["position"] or bio.get(pid, {}).get("position") or "")
        pos = SKILL.get(r["position"])
        if not pos or r["season_type"] != "REG":
            continue
        if pos == "K":
            w = {"std": kicker_week(r)["std"]}
            w["ppr"] = w["std"]
        else:
            w = {"std": num(r["fantasy_points"], 1), "ppr": num(r["fantasy_points_ppr"], 1), "rec": num(r["receptions"]), "tgt": 0 if y in NO_TARGETS else num(r["targets"]),
                 "car": num(r["carries"]), "ts": None if y in NO_TARGETS else num(r["target_share"], 3) or None, "snap": snaps.get((pid, wk)) or None}
        p = skill.setdefault(pid, {"name": r["player_display_name"], "pos": pos, "wk": []})
        p["team"] = t
        p["wk"].append({"wk": wk, **w})
        allowed[fr(r["opponent_team"])][pos] += w["ppr"]
    tds = {(fr(t), wk): n for (t, wk), n in dst_tds(r for r in plays if r["season_type"] == "REG").items()}
    for t in T:
        wks = []
        for wk, (opp, pa) in sorted(sched[t].items()):
            if (t, wk) in stat:  # three early games have no team stats
                w = {"wk": wk, **dst_week(stat[t, wk], pa, tds.get((t, wk), 0))}
                wks.append(w)
                allowed[opp]["DEF"] += w["ppr"]
        skill["DEF-" + t] = {"name": f"{teams[t]['name']} D/ST", "pos": "DEF", "team": t, "wk": wks}
    for t, o in T.items():
        o["fp"] = [round(allowed[t][p] / max(1, len(sched[t])), 1) for p in FPOS]
    for i in range(len(FPOS)):
        for t, n in ranks({t: o["fp"][i] for t, o in T.items()}).items():
            T[t].setdefault("fpr", []).append(n)
    for t, o in T.items():
        mine = {pid: p for pid, p in skill.items() if p["team"] == t}
        for pid, p in sorted(mine.items(), key=lambda x: -sum(w["ppr"] for w in x[1]["wk"]))[:20]:
            avg = lambda k, d: (lambda v: round(sum(v) / len(v), d) if v else None)([w[k] for w in p["wk"] if w.get(k) is not None])  # noqa: B023
            o["sk"].append([pid if p["pos"] != "DEF" else "", p["name"], p["pos"], len(p["wk"]), tidy(sum(w["std"] for w in p["wk"])), sum(w.get("rec", 0) for w in p["wk"]), avg("snap", 0), avg("ts", 3)])
        o["inj"] = injuries(mine, sorted(sched[t]))
        o["z"] = []
    for pid, (t, name, pos) in sorted(squad.items(), key=lambda x: x[1][1]):
        u, born = UNIT.get(GROUP.get(pos)), (bio.get(pid, {}).get("birth_date") or "")[:10]
        if u and len(born) == 10:
            T[t]["z"].append([name, pos, u, born])

    # ---- schedule strength: the final records of the teams they played, and the fantasy points those teams allowed
    sos = {}
    for t in T:
        opp = [o for o, _ in sched[t].values()]
        rec = [sum(teams[o][k] for o in opp) for k in "wlt"]
        sos[t] = (rec, past_odds.pct(*rec), [sum(T[o]["fp"][i] for o in opp) / len(opp) for i in range(4)])
    overall = ranks({t: s[1] for t, s in sos.items()})
    by_pos = [ranks({t: s[2][i] for t, s in sos.items()}, low=False) for i in range(4)]
    for t, (rec, _, fp) in sos.items():
        T[t]["sos"] = [*rec, overall[t], {p: [round(fp[i], 1), by_pos[i][t]] for i, p in enumerate(SKILL_POS)}]

    # ---- playoff odds by week
    # ratings start from the season before (1999, the first season of data, starts every team level)
    weekly = predict.run(games, y, os.path.join(OUT, "none"))["weekly"]
    made = {t for t, x in teams.items() if x["po"]}
    po = past_odds.odds(y, {t: x["div"] for t, x in teams.items()}, [(int(g["week"]), g["home_team"], g["away_team"], num(g["home_score"]), num(g["away_score"])) for g in reg], weekly, made)

    # ---- the draft that followed, linked when the player has a career page
    known = {p[0] for p in load(os.path.join(DATA, "history", "index.json"))["players"]}
    for t in T:
        T[t]["po"], T[t]["draft"] = po[t], []
    for r in rows(os.path.join(RAW, "draft_picks.csv")):
        t = fr(DRAFT_TEAM.get(r["team"], r["team"]))
        if int(r["season"]) == y + 1 and t in T:
            T[t]["draft"].append([int(r["round"]), int(r["pick"]), r["gsis_id"], r["pfr_player_name"], r["position"], r["college"], int(r["gsis_id"] in known)])

    # ---- play-calling, defense, and position groups, from the play-by-play (playoffs included, like the current season's)
    position = {i: p["position"] for i, p in bio.items()}
    _, tend = build_tendencies.compute(plays)
    dfn = build_defense.compute(plays, position)
    _, needs = build_needs.compute(plays, position, skip={k for k, ys in NEEDS_GAPS.items() if y in ys})
    pick = lambda d, ks: {k: d[k][0] for k in ks if d.get(k) and d[k][0] is not None}
    vol = lambda p: sum((w.get("tgt") or w.get("rec") or 0) if p["pos"] in ("WR", "TE") else w.get("car") or 0 for w in p["wk"])
    lead = defaultdict(dict)
    atts = defaultdict(float)
    for r in plays:
        if r["season_type"] == "REG" and r["pass_attempt"] == "1" and r["sack"] != "1" and r["passer_player_id"]:
            atts[r["passer_player_id"]] += 1
    for pid, p in skill.items():
        if p["pos"] in SKILL_POS:
            x = atts[pid] if p["pos"] == "QB" else vol(p)
            if x > lead[p["team"]].get(p["pos"], (0,))[0]:
                lead[p["team"]][p["pos"]] = (x, pid)

    def age(pid):  # at the end of that season, on December 31
        b = bio.get(pid, {}).get("birth_date") or ""
        return y - int(b[:4]) if len(b) >= 10 else None
    out = {"season": y, "keys": keys,
           "tend": {t: pick(a.out(), ("neu", "proe", "d3_1-3", "go4sm")) for t, a in tend.items()},
           "def": {t: pick(a.out(), ("epa_db", "epa_rush", "sack", "third")) for t, a in dfn.items() if t != "lg"},
           "needs": {"units": [{"id": u[0], "l": u[1]} for u in build_needs.UNITS if u[0] in next(iter(needs.values()))["u"]],
                     "teams": {t: {"u": {u: r[:1] for u, r in n["u"].items()}, "lead": {p: [pid, skill[pid]["name"], age(pid)] for p, (_, pid) in lead[t].items()}} for t, n in needs.items()}},
           "t": dict(sorted(T.items()))}
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, f"{y}.json")
    with open(path, "w", encoding="utf-8") as f:
        json.dump(out, f, separators=(",", ":"), ensure_ascii=False)
    return f"teamseasons {y}: {len(T)} teams, {os.path.getsize(path) // 1024} KB"


def missing(y, drafts):
    """No file yet, or it was built before the next draft."""
    path = os.path.join(OUT, f"{y}.json")
    return not os.path.exists(path) or (y + 1 in drafts and not any(t["draft"] for t in load(path)["t"].values()))


def main():
    done = [s["season"] for s in load(os.path.join(DATA, "history", "seasons.json"))["seasons"]]
    args = sys.argv[1:]
    drafts = {int(r["season"]) for r in rows(os.path.join(RAW, "draft_picks.csv"))}
    want = done if "--all" in args else [int(a) for a in args] if args else [y for y in done if missing(y, drafts)]
    if not want:
        print("teamseasons: every finished season is built")
        return
    with ProcessPoolExecutor(min(3, os.cpu_count() or 1)) as pool:
        for line in pool.map(build, want):
            print(line, flush=True)


if __name__ == "__main__":
    main()
