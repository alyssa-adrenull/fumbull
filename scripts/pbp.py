"""Play-by-play extras: per-week files of games for the game centre, and play-level counts
(success rate, red zone, third downs...) per player-week and team-week.

build(path, out_dir) -> (player_week, team_week, game ids); path can also be a list of plays already read, and
with no out_dir the per-week files are skipped (build_teamseasons.py). name is the per-week files' name pattern, and
edit(game) can change a game before it's written; post=True keeps playoff games too (both for build_pastgames.py)
  player_week[(gsis_id, week)] = {key: value}
  team_week[(team, week)] = {"own": {...}, "opp": {...}}
"""
import csv, gzip, json, os, re
from collections import defaultdict


def f(v):
    try:
        x = float(v)
        return 0.0 if x != x else x
    except (TypeError, ValueError):
        return 0.0


def field_pos(s, team):
    """'PHI 30' -> yards from that team's own goal line (0-100)."""
    if not s:
        return None
    m = re.match(r"([A-Z]+)?\s*(\d+)", s.strip())
    if not m:
        return None
    side, yd = m.group(1), int(m.group(2))
    if yd == 50 or side in (None, "MID"):
        return 50
    return yd if side == team else 100 - yd


def plays_in(path):
    """Every play in an nflverse play-by-play file, as dicts."""
    with gzip.open(path, "rt", newline="") as fh:
        yield from csv.DictReader(fh)


def build(path, out_dir=None, name="week-{:02d}.json", edit=None, post=False):
    games = defaultdict(list)
    for r in plays_in(path) if isinstance(path, str) else path:
        if post or r["season_type"] == "REG":
            games[r["game_id"]].append(r)

    pw = defaultdict(lambda: defaultdict(float))
    tw = defaultdict(lambda: {"own": defaultdict(float), "opp": defaultdict(float)})
    if out_dir:
        os.makedirs(out_dir, exist_ok=True)
    index, by_week = [], defaultdict(dict)

    for gid, rows in games.items():
        rows.sort(key=lambda r: (f(r.get("order_sequence")), f(r["play_id"])))  # play ids alone put late corrections out of order
        g0 = rows[0]
        home, away, week = g0["home_team"], g0["away_team"], int(g0["week"])
        plays, drives = [], {}
        box = {home: defaultdict(float), away: defaultdict(float)}
        for r in rows:
            pt, pos = r["play_type"], r["posteam"]
            if r["desc"] in ("GAME", "END GAME", "END QUARTER 1", "END QUARTER 3") or not r["desc"]:
                continue
            hs, as_ = int(f(r["total_home_score"])), int(f(r["total_away_score"]))
            plays.append([int(f(r["qtr"])), r["time"], pos, int(f(r["down"])) or None, int(f(r["ydstogo"])) or None,
                          int(f(r["yardline_100"])) if r["yardline_100"] else None, pt, int(f(r["yards_gained"])),
                          round(f(r["epa"]), 2), round(f(r["home_wp"]), 3) if r["home_wp"] else None, r["desc"], hs, as_,
                          int(f(r["success"])), int(f(r["fixed_drive"])) or None, round(f(r["wpa"]), 3),
                          int(f(r["game_seconds_remaining"]))])
            d = int(f(r["fixed_drive"]))
            if d and pos and d not in drives:
                drives[d] = {"n": d, "team": pos, "q": int(f(r["drive_quarter_start"]) or f(r["qtr"])),
                             "clock": r["drive_game_clock_start"], "start": field_pos(r["drive_start_yard_line"], pos),
                             "end": field_pos(r["drive_end_yard_line"], pos), "plays": int(f(r["drive_play_count"])),
                             "top": r["drive_time_of_possession"], "first": int(f(r["drive_first_downs"])),
                             "res": r["fixed_drive_result"], "score": int(f(r["drive_ended_with_score"]))}
            scrim = pt in ("pass", "run") and r["qb_kneel"] != "1" and r["qb_spike"] != "1"
            if not scrim or not pos:
                continue
            de = r["defteam"] if "defteam" in r else (home if pos == away else away)
            succ, epa, yds, wpa = f(r["success"]), f(r["epa"]), f(r["yards_gained"]), f(r["wpa"]) if f(r["down"]) else 0  # no two-point tries in WPA
            down, yl = int(f(r["down"])), f(r["yardline_100"])
            is_pass = r["qb_dropback"] == "1"
            stats = {
                "pbp_plays": 1, "pbp_succ": succ, "pbp_epa": epa, "pbp_wpa": wpa,
                "pbp_db": 1 if is_pass else 0, "pbp_db_succ": succ if is_pass else 0,
                "pbp_rush": 0 if is_pass else 1, "pbp_rush_succ": 0 if is_pass else succ,
                "pbp_early": 1 if down in (1, 2) else 0, "pbp_early_pass": 1 if down in (1, 2) and is_pass else 0,
                "pbp_3rd": 1 if down == 3 else 0, "pbp_3rd_conv": f(r["third_down_converted"]),
                "pbp_4th": 1 if down == 4 else 0, "pbp_4th_conv": f(r["fourth_down_converted"]),
                "pbp_expl": 1 if (is_pass and yds >= 20) or (not is_pass and yds >= 10) else 0,
                "pbp_xpass": f(r["xpass"]) if r["xpass"] else 0, "pbp_xpass_n": 1 if r["xpass"] else 0,
                "pbp_rz": 1 if yl and yl <= 20 else 0,
            }
            for k, v in stats.items():
                tw[(pos, week)]["own"][k] += v
                tw[(de, week)]["opp"][k] += v
                box[pos][k] += v
            box[pos]["yds"] += yds
            # players
            rusher, recv, passer = r["rusher_player_id"], r["receiver_player_id"], r["passer_player_id"]
            if is_pass and r["qb_scramble"] == "1":
                passer = passer or rusher  # nflverse only names the runner on a scramble
            if passer and is_pass:
                p = pw[(passer, week)]
                p["pbp_db"] += 1; p["pbp_db_succ"] += succ; p["pbp_wpa"] += wpa
                if r["qb_scramble"] == "1":
                    p["pbp_scramble"] += 1; p["pbp_scramble_yds"] += yds
            if rusher and not is_pass:
                p = pw[(rusher, week)]
                p["pbp_rush"] += 1; p["pbp_rush_succ"] += succ; p["pbp_wpa"] += wpa
                if yl and yl <= 20: p["pbp_rz_car"] += 1
                if yl and yl <= 5: p["pbp_gl_car"] += 1
            if recv:
                p = pw[(recv, week)]
                p["pbp_tgt"] += 1; p["pbp_tgt_succ"] += succ; p["pbp_wpa"] += wpa
                if yl and yl <= 20: p["pbp_rz_tgt"] += 1
                if yl and yl <= 10: p["pbp_ez_tgt"] += 1 if f(r["air_yards"]) >= yl else 0
                if r["xyac_mean_yardage"] and r["complete_pass"] == "1":
                    p["pbp_yac_oe"] += f(r["yards_after_catch"]) - f(r["xyac_mean_yardage"]); p["pbp_rec_x"] += 1

        # red zone trips and touchdowns by drive
        for d in drives.values():
            if d["team"] in box:
                b = box[d["team"]]
                b["drives"] += 1
                if d["res"] == "Touchdown": b["td_drives"] += 1
                if d["score"]: b["score_drives"] += 1
                reached = any(p[14] == d["n"] and p[5] is not None and p[5] <= 20 and p[6] in ("pass", "run") for p in plays)
                if reached:
                    b["rz_trips"] += 1
                    if d["res"] == "Touchdown": b["rz_td"] += 1
        for t, b in box.items():
            o = home if t == away else away
            for k in ("drives", "td_drives", "score_drives", "rz_trips", "rz_td"):
                tw[(t, week)]["own"]["pbp_" + k] += b[k]
                tw[(o, week)]["opp"]["pbp_" + k] += b[k]

        game = {"id": gid, "week": week, "home": home, "away": away, "date": g0["game_date"],
                "stadium": g0.get("stadium") or g0.get("game_stadium"), "weather": g0.get("weather"),
                "hs": max(int(f(r["total_home_score"])) for r in rows), "as": max(int(f(r["total_away_score"])) for r in rows),
                "plays": plays, "drives": sorted(drives.values(), key=lambda d: d["n"]),
                "box": {t: {k: round(v, 3) for k, v in b.items()} for t, b in box.items()}}
        by_week[week][gid] = edit(game) if edit else game
        index.append(gid)

    for wk, gs in by_week.items() if out_dir else ():  # one file per week keeps the number of files small
        with open(os.path.join(out_dir, name.format(wk)), "w") as fh:
            json.dump(gs, fh, separators=(",", ":"))

    def clean(d):
        return {k: round(v, 3) for k, v in d.items() if v}
    return ({k: clean(v) for k, v in pw.items()},
            {k: {"own": clean(v["own"]), "opp": clean(v["opp"])} for k, v in tw.items()}, sorted(index))
