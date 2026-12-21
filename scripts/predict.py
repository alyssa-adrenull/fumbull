"""Fumbull picks: a small, transparent margin rating model with a public track record.

Every team has a rating in points. Predicted home margin = home rating - away rating + 1.5 (home field).
After each game both ratings move 10% of the way toward explaining the actual margin.
Ratings carry over from last season, pulled a third of the way back to average.

"weekly" holds every team's rating going into each week of this season (week 1 = after the carry-over),
so the playoff odds tracker (#oddstracker) can replay the season with only what was known at the time.

Picks for games already played are a backtest: made with only the results known before that game.
Picks for upcoming games are locked the first time they are written to predictions.json and never changed.
"""
import json, math, os, datetime

HFA, K, CARRY = 1.5, 0.10, 2 / 3


def phi(x):
    return 0.5 * (1 + math.erf(x / math.sqrt(2)))


def run(games, season, prev_path):
    prev = {}
    if os.path.exists(prev_path):
        try:
            prev = {g["gid"]: g for g in json.load(open(prev_path))["games"] if g.get("kind") == "locked"}
        except (ValueError, KeyError):
            prev = {}
    now = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    games = [g for g in games if g["game_type"] == "REG" and int(g["season"]) in (season - 1, season)]
    games.sort(key=lambda g: (int(g["season"]), int(g["week"]), g["gameday"], g["game_id"]))
    R, cur_season, out, weekly = {}, None, [], {}
    upcoming_week = min((int(g["week"]) for g in games if int(g["season"]) == season and g["result"] == ""), default=None)
    for g in games:
        s = int(g["season"])
        if s != cur_season:
            R = {t: r * CARRY for t, r in R.items()}
            cur_season = s
        if s == season and str(g["week"]) not in weekly:  # ratings going into each week, for the playoff odds tracker
            weekly[str(int(g["week"]))] = {t: round(r, 2) for t, r in sorted(R.items())}
        h, a = g["home_team"], g["away_team"]
        hfa = 0 if g["location"] == "Neutral" else HFA
        pred = R.get(h, 0) - R.get(a, 0) + hfa
        played = g["result"] != ""
        if s == season and (played or int(g["week"]) == upcoming_week):
            spread = float(g["spread_line"]) if g["spread_line"] else None
            rec = {"gid": g["game_id"], "wk": int(g["week"]), "home": h, "away": a, "date": g["gameday"],
                   "pred": round(pred, 1), "wp": round(phi(pred / 13.5), 3), "spread": spread,
                   "kind": "backtest" if played else "locked", "made": None if played else now}
            if g["game_id"] in prev:  # a locked pick never changes
                keep = prev[g["game_id"]]
                rec.update({k: keep[k] for k in ("pred", "wp", "made") if k in keep})
                rec["kind"] = "locked"
            rec["pick"] = h if rec["pred"] >= 0 else a
            if spread is not None and rec["pred"] != spread:
                rec["ats"] = h if rec["pred"] > spread else a
            if played:
                hs, as_ = int(g["home_score"]), int(g["away_score"])
                margin = hs - as_
                rec.update(hs=hs, **{"as": as_})
                rec["win"] = None if margin == 0 else (rec["pick"] == (h if margin > 0 else a))
                if "ats" in rec:
                    cover = margin - spread
                    rec["atsWin"] = None if cover == 0 else (rec["ats"] == (h if cover > 0 else a))
                rec["err"] = round(abs(margin - rec["pred"]), 1)
                if spread is not None:
                    rec["vegasErr"] = round(abs(margin - spread), 1)
            out.append(rec)
        if played:
            err = float(g["result"]) - pred
            R[h] = R.get(h, 0) + K * err
            R[a] = R.get(a, 0) - K * err
    ratings = sorted(({"team": t, "r": round(r, 1)} for t, r in R.items()), key=lambda x: -x["r"])
    return {"about": __doc__.strip(), "built": now, "ratings": ratings, "games": out, "weekly": weekly}
