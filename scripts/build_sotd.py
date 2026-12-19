"""Stat of the day -> web/data/sotd.json: standout numbers from the current season (hot streaks, runaway league
leads, odd efficiency, team streaks, and close-game records), each scored for how unusual it is. The home page
shows one a day (web/sotd.js picks by date) with arrows to see the others, and a share card.

Each fact: {big, unit, t (headline), s (context), h (link), name, team, score}. Runs daily after build_data.py.
"""
import csv, json, os
from collections import defaultdict

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
RAW = os.path.join(ROOT, "raw")
OUT = os.path.join(ROOT, "web", "data", "sotd.json")


def num(v):
    try:
        x = float(v)
    except (TypeError, ValueError):
        return 0.0
    return 0.0 if x != x else x


def fmt(v):
    return f"{v:,.0f}" if float(v).is_integer() else f"{v:,.1f}"


def main():
    meta = json.load(open(os.path.join(ROOT, "web", "data", "meta.json")))
    season = int(meta["season"])
    games = [g for g in csv.DictReader(open(os.path.join(RAW, "games.csv"), newline="")) if int(g["season"]) == season and g["game_type"] == "REG" and g["home_score"] != ""]
    games.sort(key=lambda g: (int(g["week"]), g["gameday"]))
    last_wk = max(int(g["week"]) for g in games)
    team_games = defaultdict(list)
    for g in games:
        team_games[g["home_team"]].append(int(g["week"]))
        team_games[g["away_team"]].append(int(g["week"]))
    P = defaultdict(list)
    info = {}
    for x in csv.DictReader(open(os.path.join(RAW, "stats_player_week.csv"), newline="")):
        if x["season_type"] != "REG" or int(x["season"]) != season:
            continue
        P[x["player_id"]].append(x)
        info[x["player_id"]] = (x["player_display_name"], x["position"], x["team"])
    for v in P.values():
        v.sort(key=lambda r: int(r["week"]))
    TN = {t["id"]: t["name"].split()[-1] for t in json.load(open(os.path.join(ROOT, "web", "data", "teams.json")))}
    TN["WAS"] = "Commanders"
    facts = []

    def add(big, unit, t, s, h, name, team, score):
        facts.append({"big": big, "unit": unit, "t": t, "s": s, "h": h, "name": name, "team": team, "score": round(score, 2)})

    # 1. active streaks, counted over games played and still alive in the player's latest game
    STREAKS = [
        ("rush100", "straight games with 100+ rushing yards", lambda r: num(r["rushing_yards"]) >= 100, 3, ("RB", "QB", "WR")),
        ("rec100", "straight games with 100+ receiving yards", lambda r: num(r["receiving_yards"]) >= 100, 3, ("WR", "TE", "RB")),
        ("td", "straight games with a touchdown", lambda r: num(r["rushing_tds"]) + num(r["receiving_tds"]) >= 1, 5, ("RB", "WR", "TE", "QB")),
        ("pass300", "straight games with 300+ passing yards", lambda r: num(r["passing_yards"]) >= 300, 3, ("QB",)),
        ("ptd2", "straight games with 2+ touchdown passes", lambda r: num(r["passing_tds"]) >= 2, 6, ("QB",)),
        ("noint", "straight games without throwing an interception", lambda r: num(r["attempts"]) >= 15 and num(r["passing_interceptions"]) == 0, 5, ("QB",)),
        ("sack", "straight games with a sack", lambda r: num(r["def_sacks"]) >= 1, 5, None),
    ]
    best = {}
    for pid, rs in P.items():
        name, pos, team = info[pid]
        # the streak must include the team's latest game (a missed game ends it)
        if not rs or int(rs[-1]["week"]) != max(team_games.get(rs[-1]["team"], [0])):
            continue
        for key, lab, ok, mn, poss in STREAKS:
            if poss and pos not in poss:
                continue
            n = 0
            for r in reversed(rs):
                if not ok(r):
                    break
                n += 1
            if n >= mn and (key not in best or n > best[key][0]):
                best[key] = (n, pid, name, team, lab, mn)
    for n, pid, name, team, lab, mn in best.values():
        add(n, lab, f"{name} has {n} {lab}", "The longest active streak in the NFL.", f"p-{pid}", name, team, 1 + (n - mn) / mn * 2)

    # 2. runaway league leads: the leader against the runner-up
    LEADS = [("rushing_yards", "rushing yards", None), ("receiving_yards", "receiving yards", None), ("passing_yards", "passing yards", None),
             ("passing_tds", "touchdown passes", None), ("def_sacks", "sacks", None), ("def_interceptions", "interceptions", None),
             ("receiving_tds", "receiving touchdowns", None), ("rushing_tds", "rushing touchdowns", None), ("receptions", "catches", None)]
    for col, lab, _ in LEADS:
        tot = sorted(((sum(num(r[col]) for r in rs), pid) for pid, rs in P.items()), reverse=True)
        (a, pa), (b, _) = tot[0], tot[1]
        if a <= 0 or b <= 0:
            continue
        gap = a - b
        name, pos, team = info[pa]
        rel = gap / b
        if rel < 0.06:
            continue
        add(fmt(a), lab, f"{name} leads the NFL with {fmt(a)} {lab}", f"{fmt(gap)} more than anyone else ({info[tot[1][1]][0]} is next with {fmt(b)}).", f"p-{pa}", name, team, 0.8 + rel * 6)

    # 3. efficiency oddities with a volume floor
    def rate(col_n, col_d, floor, lab, fmtv, h, ctx):
        rows = []
        for pid, rs in P.items():
            d = sum(num(r[col_d]) for r in rs)
            if d >= floor:
                rows.append((sum(num(r[col_n]) for r in rs) / d, d, pid))
        if len(rows) < 5:
            return
        rows.sort(reverse=True)
        v, d, pid = rows[0]
        avg = sum(r[0] for r in rows) / len(rows)
        name, pos, team = info[pid]
        add(fmtv(v), lab, h(name, v), ctx(d, avg, len(rows)), f"p-{pid}", name, team, 0.6 + (v / avg - 1) * 2)
    rate("rushing_yards", "carries", 80, "yards per carry", lambda v: f"{v:.1f}", lambda n, v: f"{n} averages {v:.1f} yards a carry",
         lambda d, avg, k: f"Best of the {k} players with 80+ carries ({d:.0f} carries); their average is {avg:.1f}.")
    rate("receiving_yards", "targets", 50, "yards per target", lambda v: f"{v:.1f}", lambda n, v: f"{n} averages {v:.1f} yards per target",
         lambda d, avg, k: f"Best of the {k} players with 50+ targets ({d:.0f} targets); their average is {avg:.1f}.")
    rate("receiving_tds", "receptions", 30, "of catches go for a touchdown", lambda v: f"{v * 100:.0f}%", lambda n, v: f"{v * 100:.0f}% of {n}'s catches are touchdowns",
         lambda d, avg, k: f"Best of the {k} players with 30+ catches ({d:.0f} catches); their average is {avg * 100:.0f}%.")

    # 4. kickers: perfect on field goals, or the most from 50+
    for pid, rs in P.items():
        att, miss = sum(num(r["fg_att"]) for r in rs), sum(num(r["fg_missed"]) + num(r["fg_blocked"]) for r in rs)
        name, pos, team = info[pid]
        if att >= 15 and miss == 0:
            add(f"{att:.0f}/{att:.0f}", "field goals", f"{name} hasn't missed a field goal all season", f"{att:.0f} for {att:.0f} so far this season.", f"p-{pid}", name, team, 0.9 + att / 30)
    k50 = sorted(((sum(num(r["fg_made_50_59"]) + num(r["fg_made_60_"]) for r in rs), pid) for pid, rs in P.items()), reverse=True)
    if k50 and k50[0][0] >= 5 and k50[0][0] > k50[1][0]:
        n, pid = k50[0]
        name, pos, team = info[pid]
        add(f"{n:.0f}", "field goals from 50+", f"{name} has made {n:.0f} field goals from 50 yards or more", f"The most in the NFL this season ({info[k50[1][1]][0]} has {k50[1][0]:.0f}).", f"p-{pid}", name, team, 0.7 + (n - k50[1][0]) / 3)

    # 5. teams: active win and losing streaks, one-score games, scoring
    res = defaultdict(list)
    for g in games:
        hs, as_ = int(g["home_score"]), int(g["away_score"])
        res[g["home_team"]].append((hs, as_))
        res[g["away_team"]].append((as_, hs))
    streak = {True: [], False: []}
    for t, rs in res.items():
        for won in (True, False):
            n = 0
            for a, b in reversed(rs):
                if (a > b) != won or a == b:
                    break
                n += 1
            streak[won].append((n, t))
    for won in (True, False):
        n, t = max(streak[won])
        if n >= 4:
            add(n, "straight wins" if won else "straight losses", f"The {TN[t]} {'have won' if won else 'have lost'} {n} in a row",
                f"The longest active {'winning' if won else 'losing'} streak in the NFL.", f"t-{t}", t, t, 0.8 + (n - 4) / 3)
    for t, rs in res.items():
        close = [(a, b) for a, b in rs if abs(a - b) <= 8]
        w = sum(1 for a, b in close if a > b)
        l = sum(1 for a, b in close if a < b)
        if len(close) >= 6 and (w - l) >= 5:
            add(f"{w}-{l}", "in one-score games", f"The {TN[t]} are {w}-{l} in games decided by 8 points or fewer", f"Of their {len(rs)} games this season, {len(close)} were one-score games.", f"t-{t}", t, t, 0.7 + (w - l) / 8)
        if len(close) >= 6 and (l - w) >= 5:
            add(f"{w}-{l}", "in one-score games", f"The {TN[t]} are {w}-{l} in games decided by 8 points or fewer", f"Of their {len(rs)} games this season, {len(close)} were one-score games.", f"t-{t}", t, t, 0.7 + (l - w) / 8)
    ppg = sorted(((sum(a for a, _ in rs) / len(rs), t) for t, rs in res.items()), reverse=True)
    pa = sorted(((sum(b for _, b in rs) / len(rs), t) for t, rs in res.items()))
    lg = sum(v for v, _ in ppg) / len(ppg)
    add(f"{ppg[0][0]:.1f}", "points per game", f"The {TN[ppg[0][1]]} score {ppg[0][0]:.1f} points a game, the most in the NFL", f"The league average is {lg:.1f}; the {TN[ppg[1][1]]} are next at {ppg[1][0]:.1f}.", f"t-{ppg[0][1]}", ppg[0][1], ppg[0][1], 0.5 + (ppg[0][0] - ppg[1][0]) / 3)
    add(f"{pa[0][0]:.1f}", "points allowed per game", f"The {TN[pa[0][1]]} allow {pa[0][0]:.1f} points a game, the fewest in the NFL", f"The league average is {lg:.1f}; the {TN[pa[1][1]]} are next at {pa[1][0]:.1f}.", f"t-{pa[0][1]}", pa[0][1], pa[0][1], 0.5 + (pa[1][0] - pa[0][0]) / 3)

    facts.sort(key=lambda f: -f["score"])
    with open(OUT, "w") as f:
        json.dump({"season": season, "week": last_wk, "built": meta.get("built", ""), "facts": facts[:24]}, f, separators=(",", ":"))
    print("stat of the day:", len(facts), "facts")


if __name__ == "__main__":
    main()
