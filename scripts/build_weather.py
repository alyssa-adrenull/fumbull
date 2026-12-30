"""Weather and venue splits -> web/data/weather.json.

  games    this season's games (played and scheduled): [indoors 1/0, grass 1/0, temp F, wind mph, precip]
           precip: "rain", "snow" or "" (from the play-by-play weather text). Temp and wind are null indoors.
  players  career splits before this season, for every QB, RB, WR, and TE in players.json:
           bucket -> [games, std pts, ppr pts, rec, pass yds, pass td, int, rush yds, rush td, rec yds, rec td, fumbles lost]
           The browser adds this season from players.json and "games", so the daily build only redoes "games".

Buckets: dome (dome or closed roof), out (outdoors or open roof), grass, turf, cold (outdoors, 40 F or colder),
hot (outdoors, 80 F or warmer), wind (outdoors, 15 mph or more), rain, snow.

  python3 scripts/build_weather.py         daily: keeps "players", redoes "games" (raw/games.csv, raw/pbp.csv.gz)
  python3 scripts/build_weather.py --all   also career splits (build-history.yml): streams each season's
                                           play-by-play for the weather text and reads raw/history/week_<year>.csv;
                                           also writes web/data/history/gamewx.json (rain/snow games) for the game finder
"""
import csv, gzip, io, json, os, re, sys
from collections import defaultdict

from download import open_url

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
DST = os.path.join(ROOT, "web", "data", "weather.json")
PBP = "https://github.com/nflverse/nflverse-data/releases/download/pbp/play_by_play_{}.csv.gz"
COLS = ["fantasy_points", "fantasy_points_ppr", "receptions", "passing_yards", "passing_tds", "passing_interceptions",
        "rushing_yards", "rushing_tds", "receiving_yards", "receiving_tds", "fumbles_lost_total"]
SKILL = {"QB", "RB", "WR", "TE"}


def num(v):
    try:
        x = float(v)
        return None if x != x else x
    except (TypeError, ValueError):
        return None


def precip(w):
    """'Light Rain Temp: 45° F' -> rain; forecasts like '0% Chance of Rain' don't count."""
    w = (w or "").lower()
    w = re.sub(r"\d+\s*%\s*chance of \w+|chance of \w+|no rain|rain(?:fall)? (?:expected )?later", "", w)
    if re.search(r"snow|flurr|sleet|blizzard", w):
        return "snow"
    if re.search(r"rain|shower|drizzle|storm|thunder|precip", w):
        return "rain"
    return ""


def wx_text(path_or_url, stream=False):
    """game id -> weather text, from a play-by-play file (first play of each game)."""
    out = {}
    if stream:
        with open_url(path_or_url, timeout=300) as r:
            f = io.TextIOWrapper(gzip.GzipFile(fileobj=r), newline="")
            for x in csv.DictReader(f):
                out.setdefault(x["game_id"], x.get("weather") or "")
    else:
        with gzip.open(path_or_url, "rt", newline="") as f:
            for x in csv.DictReader(f):
                out.setdefault(x["game_id"], x.get("weather") or "")
    return out


def cond(g, wtxt):
    indoors = g["roof"] in ("dome", "closed")
    grass = "grass" in (g["surface"] or "")
    temp, wind = num(g["temp"]), num(g["wind"])
    if not indoors and temp is None and wtxt:
        m = re.search(r"temp:?\s*(-?\d+)", wtxt, re.I)
        temp = float(m.group(1)) if m else None
    if not indoors and wind is None and wtxt:
        m = re.search(r"(\d+)\s*mph", wtxt, re.I)
        wind = float(m.group(1)) if m else None
    if not g["surface"]:
        grass = None
    return [1 if indoors else 0, None if grass is None else 1 if grass else 0,
            None if indoors or temp is None else int(temp), None if indoors or wind is None else int(wind),
            "" if indoors else precip(wtxt)]


def buckets(c):
    indoors, grass, temp, wind, pr = c
    out = ["dome" if indoors else "out"]
    if grass is not None:
        out.append("grass" if grass else "turf")
    if not indoors:
        if temp is not None and temp <= 40: out.append("cold")
        if temp is not None and temp >= 80: out.append("hot")
        if wind is not None and wind >= 15: out.append("wind")
        if pr: out.append(pr)
    return out


def main():
    games = list(csv.DictReader(open(os.path.join(ROOT, "raw", "games.csv"), newline="")))
    played = [g for g in games if g["home_score"] not in ("", "NA")]
    cur = max(int(g["season"]) for g in played)
    old = json.load(open(DST)) if os.path.exists(DST) else {}
    pbp = os.path.join(ROOT, "raw", "pbp.csv.gz")
    wx = wx_text(pbp) if os.path.exists(pbp) else {}
    out = {"season": cur, "games": {g["game_id"]: cond(g, wx.get(g["game_id"], "")) for g in games if g["season"] == str(cur)},
           "players": old.get("players", {})}
    if "--all" in sys.argv:
        ids = {p["id"]: p["pos"] for p in json.load(open(os.path.join(ROOT, "web", "data", "players.json"))) if p["pos"] in SKILL}
        acc = defaultdict(lambda: defaultdict(lambda: [0] * (1 + len(COLS))))
        gwx = {}  # rain/snow games since 1999, for the game finder (build_finder.py --all)
        for season in range(1999, cur):
            path = os.path.join(ROOT, "raw", "history", f"week_{season}.csv")
            if not os.path.exists(path):
                print(f"weather: {path} missing, skipped"); continue
            w = wx_text(PBP.format(season), stream=True)
            gc = {g["game_id"]: cond(g, w.get(g["game_id"], "")) for g in played if g["season"] == str(season)}
            gwx.update({gid: c[4] for gid, c in gc.items() if c[4]})
            for r in csv.DictReader(open(path, newline="")):
                if r["player_id"] not in ids or r["game_id"] not in gc:
                    continue
                for b in buckets(gc[r["game_id"]]):
                    a = acc[r["player_id"]][b]
                    a[0] += 1
                    for i, c in enumerate(COLS):
                        a[i + 1] += num(r.get(c)) or 0
            print(f"weather: {season}, {sum(1 for c in gc.values() if c[4])} rain/snow games", flush=True)
        json.dump(gwx, open(os.path.join(ROOT, "web", "data", "history", "gamewx.json"), "w"), separators=(",", ":"))
        out["players"] = {pid: {b: [round(x, 1) for x in v] for b, v in bs.items()} for pid, bs in acc.items()}
    json.dump(out, open(DST, "w"), separators=(",", ":"))
    print(f"weather: {len(out['games'])} games this season, {len(out['players'])} players, {os.path.getsize(DST) // 1024} KB")


if __name__ == "__main__":
    main()
