"""Player game finder data: every player game since 1999 with the box score line and the game's conditions.

  python3 scripts/build_finder.py          this season, from raw/stats_player_week.csv and raw/pbp.csv.gz (daily)
  python3 scripts/build_finder.py --all    finished seasons from raw/history/week_<year>.csv (build_history.py)
                                           plus web/data/history/gamewx.json (rain/snow, from build_weather.py --all)

Writes web/data/finder/<season>.json and web/data/finder/index.json (seasons, columns):
  p     players [id, name, position]
  g     games {game id: [date, away, home, away score, home score, week, kind, indoors, temp, wind, precip]}
        kind: "" regular season, or WC/DIV/CON/SB. precip: "rain", "snow" or "". temp/wind null indoors.
  c     stat columns
  r     rows [player index, game id index, team is home 1/0, *stats in c order]
Kept: games with an offensive or kicking stat, and defenders with a sack, interception, forced fumble, or 8+ solo tackles.
"""
import csv
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_weather import cond, wx_text  # noqa: E402

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
OUT = os.path.join(ROOT, "web", "data", "finder")
COLS = [
    ("cmp", "completions"), ("att", "attempts"), ("pyd", "passing_yards"), ("ptd", "passing_tds"), ("int", "passing_interceptions"),
    ("car", "carries"), ("ryd", "rushing_yards"), ("rtd", "rushing_tds"),
    ("rec", "receptions"), ("tgt", "targets"), ("reyd", "receiving_yards"), ("retd", "receiving_tds"),
    ("fl", "fumbles_lost_total"), ("sk", "def_sacks"), ("dint", "def_interceptions"), ("tkl", "def_tackles_solo"),
    ("ff", "def_fumbles_forced"), ("fgm", "fg_made"), ("fga", "fg_att"), ("fgl", "fg_long"), ("ppr", "fantasy_points_ppr"),
]
FR = {"SD": "LAC", "OAK": "LV", "STL": "LA"}
KIND = {"WC": "WC", "DIV": "DIV", "CON": "CON", "SB": "SB"}


def num(v):
    try:
        x = float(v)
        return 0 if x != x else x
    except (TypeError, ValueError):
        return 0


def tidy(x):
    return int(x) if float(x).is_integer() else round(x, 1)


def build_season(season, rows, games, wx_of):
    G = {g["game_id"]: g for g in games if g["season"] == str(season) and g["home_score"] not in ("", "NA")}
    pidx, players, gidx, gl, out = {}, [], {}, {}, []
    for r in rows:
        gid = r.get("game_id")
        if gid not in G:
            continue
        vals = [num(r.get(src)) for _, src in COLS]
        if not any(vals[:-1]):
            continue
        st = dict(zip((k for k, _ in COLS), vals))
        # defenders only when they did something notable (keeps each season file small)
        if not any(st[k] for k in ("att", "car", "rec", "tgt", "fga")) and not (st["sk"] or st["dint"] or st["ff"] or st["tkl"] >= 8):
            continue
        pid = r["player_id"]
        if pid not in pidx:
            pidx[pid] = len(players)
            players.append([pid, r.get("player_display_name") or r.get("player_name") or pid, r.get("position") or ""])
        if gid not in gidx:
            g = G[gid]
            c = cond(g, "")
            pr = wx_of(gid)
            gidx[gid] = len(gl)
            gl[gid] = [g["gameday"], g["away_team"], g["home_team"], int(num(g["away_score"])), int(num(g["home_score"])),
                       int(g["week"]), KIND.get(g["game_type"], ""), c[0], c[2], c[3], pr]
        # nflverse stats use today's abbreviations (LAC, LV, LA) where nfldata keeps the old ones (SD, OAK, STL)
        home = 1 if FR.get(r.get("team"), r.get("team")) == FR.get(G[gid]["home_team"], G[gid]["home_team"]) else 0
        out.append([pidx[pid], gidx[gid], home] + [tidy(v) for v in vals])
    return {"season": season, "p": players, "g": gl, "gi": list(gl), "c": [k for k, _ in COLS], "r": out}


def write(season, data):
    os.makedirs(OUT, exist_ok=True)
    # the browser indexes games by position: keep them as a list in "gi" order
    data["g"] = [data["g"][gid] + [gid] for gid in data.pop("gi")]
    with open(os.path.join(OUT, f"{season}.json"), "w") as f:
        json.dump(data, f, separators=(",", ":"))
    return os.path.getsize(os.path.join(OUT, f"{season}.json")) // 1024


def update_index():
    seasons = sorted(int(n[:4]) for n in os.listdir(OUT) if n[:4].isdigit() and n.endswith(".json"))
    with open(os.path.join(OUT, "index.json"), "w") as f:
        json.dump({"seasons": seasons, "c": [k for k, _ in COLS]}, f, separators=(",", ":"))


def main():
    games = list(csv.DictReader(open(os.path.join(ROOT, "raw", "games.csv"), newline="")))
    if "--all" in sys.argv:
        wxp = os.path.join(ROOT, "web", "data", "history", "gamewx.json")
        wx = json.load(open(wxp)) if os.path.exists(wxp) else {}
        for season in range(1999, 2100):
            path = os.path.join(ROOT, "raw", "history", f"week_{season}.csv")
            if not os.path.exists(path):
                continue
            rows = list(csv.DictReader(open(path, newline="")))
            kb = write(season, build_season(season, rows, games, lambda gid: wx.get(gid, "")))
            print(f"finder: {season}, {kb} KB", flush=True)
    else:
        rows = list(csv.DictReader(open(os.path.join(ROOT, "raw", "stats_player_week.csv"), newline="")))
        season = max(int(r["season"]) for r in rows)
        pbp = os.path.join(ROOT, "raw", "pbp.csv.gz")
        wtxt = wx_text(pbp) if os.path.exists(pbp) else {}
        from build_weather import precip
        kb = write(season, build_season(season, rows, games, lambda gid: precip(wtxt.get(gid, ""))))
        print(f"finder: {season}, {kb} KB")
    update_index()


if __name__ == "__main__":
    main()
