"""Season drive charts for Year in review -> web/data/history/drives-<season>.json.

Every drive of every game in a season, from nflverse play by play (fixed_drive), compact enough for the browser:

  {"season": 2026, "v": 1, "games": [{"id": "2026_01_DAL_PHI", "wk": 1, "post": 0, "a": "DAL", "h": "PHI",
     "as": 20, "hs": 24, "d": [[side "a"|"h", quarter, start, end, plays, seconds, result]]}]}

  start/end   yards from the drive team's own goal line (touchdown drives end at 100)
  result      td, fg, punt, to (turnover, including a defensive or return touchdown and a safety), downs, miss
              (missed or blocked field goal), end (end of half or game), oth
  cb          the winner's biggest deficit, when it came back from 10 or more
  gw          [team, quarter, clock, play] when the winner took the lead for good in the 4th quarter or overtime
  "m": {team: [[game id, week, quarter, clock, win probability gained, play]]}   each team's 6 biggest swings

Team abbreviations are as nflverse wrote them that season (OAK, SD, STL...); the browser maps them to today's teams.
Year in review (web/yir.js) works out each team's season drive analytics and league ranks from it.

  python3 scripts/build_drives_season.py [season]   one season (default: the current one, from raw/pbp.csv.gz)
  python3 scripts/build_drives_season.py --all       every season from 1999 (build-history.yml)
"""
import json, os, re, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pbp_hist  # noqa: E402
from pbp import field_pos  # noqa: E402

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
OUT = os.path.join(ROOT, "web", "data", "history")
RES = {"Touchdown": "td", "Field goal": "fg", "Punt": "punt", "Turnover": "to", "Opp touchdown": "to", "Safety": "to",
       "Turnover on downs": "downs", "Missed field goal": "miss", "End of half": "end"}


def num(v):
    try:
        x = float(v)
        return None if x != x else x
    except (TypeError, ValueError):
        return None


def clean(desc):
    """A play's text without the replay review boilerplate or tackler brackets, at most 200 characters."""
    d = re.sub(r"\s*(The )?Replay Official reviewed.*$|\s*\[[^\]]*\]", "", desc or "", flags=re.I).strip()
    return d if len(d) <= 200 else d[:197].rsplit(" ", 1)[0] + "…"


def secs(t):
    try:
        m, s = (t or "").split(":")
        return int(m) * 60 + int(s)
    except ValueError:
        return None


def build(season, current):
    games, swings = {}, {}
    for r in pbp_hist.rows(season, current):
        gid, pos = r.get("game_id"), r.get("posteam")
        if not gid:
            continue
        g = games.get(gid)
        if not g:
            g = games[gid] = {"id": gid, "wk": int(num(r["week"]) or 0), "post": 0 if r.get("season_type") == "REG" else 1,
                              "a": r["away_team"], "h": r["home_team"], "as": 0, "hs": 0, "_d": {}}
        hs, as_ = num(r.get("total_home_score")), num(r.get("total_away_score"))
        if hs is not None:
            g["hs"] = max(g["hs"], int(hs))
        if as_ is not None:
            g["as"] = max(g["as"], int(as_))
        q, clock, desc = int(num(r.get("qtr")) or 0), (r.get("time") or "")[:5], (r.get("desc") or "").strip()
        if (g["hs"], g["as"]) != g.get("_last", (0, 0)):
            g.setdefault("_sc", []).append((q, clock, g["hs"], g["as"], desc))
            g["_last"] = (g["hs"], g["as"])
        wpa = num(r.get("wpa"))
        if wpa is not None and pos and desc and r.get("play_type"):
            hw = wpa if pos == g["h"] else -wpa
            for side, gain in ((g["h"], hw), (g["a"], -hw)):
                if gain > 0.08:
                    swings.setdefault(side, []).append([gid, g["wk"], q, clock, round(gain, 3), clean(desc)])
        d = int(num(r.get("fixed_drive")) or 0)
        if not d or not pos or d in g["_d"]:
            continue
        res = RES.get(r.get("fixed_drive_result") or "", "oth")
        start = field_pos(r.get("drive_start_yard_line"), pos)
        end = 100 if res == "td" else field_pos(r.get("drive_end_yard_line"), pos)
        g["_d"][d] = ["h" if pos == g["h"] else "a", int(num(r.get("drive_quarter_start")) or num(r.get("qtr")) or 0), start, end,
                      int(num(r.get("drive_play_count")) or 0), secs(r.get("drive_time_of_possession")), res]
    out = []
    for g in sorted(games.values(), key=lambda g: (g["wk"], g["id"])):
        g["d"] = [g["_d"][k] for k in sorted(g["_d"])]
        sc = g.pop("_sc", [])
        for k in ("_d", "_last"):
            g.pop(k, None)
        if g["hs"] != g["as"]:
            hw = g["hs"] > g["as"]
            lead = lambda h, a: (h - a) if hw else (a - h)  # the winner's margin
            worst = min([0] + [lead(h, a) for _, _, h, a, _ in sc])
            if worst <= -10:
                g["cb"] = -worst
            prev = 0
            took = None
            for q, clock, h, a, desc in sc:
                m = lead(h, a)
                if m > 0 >= prev:
                    took = (q, clock, desc)
                prev = m
            if took and took[0] >= 4:
                g["gw"] = [g["h"] if hw else g["a"], took[0], took[1], clean(took[2])]
        out.append(g)
    moments = {t: sorted(v, key=lambda x: -x[4])[:6] for t, v in swings.items()}
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, f"drives-{season}.json")
    with open(path, "w") as f:
        json.dump({"season": season, "v": 1, "games": out, "m": moments}, f, separators=(",", ":"))
    print(f"{path}: {len(out)} games, {sum(len(g['d']) for g in out)} drives", flush=True)


def main():
    meta = json.load(open(os.path.join(ROOT, "web", "data", "meta.json")))
    cur = int(meta["season"])
    if "--all" in sys.argv:
        for y in range(1999, cur + 1):
            build(y, cur)
    else:
        args = [a for a in sys.argv[1:] if a.isdigit()]
        build(int(args[0]) if args else cur, cur)


if __name__ == "__main__":
    main()
