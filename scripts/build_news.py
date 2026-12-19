"""Player news feed: injury reports, depth chart moves, and roster moves for every player in players.json.

  python3 scripts/build_news.py      reads raw/ (fetch_data.sh) -> web/data/news.json

Sources (all nflverse):
  depth_charts.csv    team depth charts, snapshots about twice a day. A move is reported when a player's
                      place at his position changes between one day's last snapshot and the next day's, and
                      one of the two places was 1st or 2nd. A move that flips back the next day is dropped.
  injuries.csv        the weekly injury report: Out, Doubtful, or Questionable, with the injury, and
                      "off the injury report" the week after a listing.
  roster_weekly.csv   weekly roster status: new team (signed or traded), injured reserve and other reserve
                      lists, back from reserve, practice squad, released.

Dates for injury reports are the Friday before the team's game, and roster moves the Wednesday of that game
week, since nflverse doesn't date them. Depth chart dates are real.

Output: {"built": "...", "season": 2026, "ev": [[date, player id, kind, text], ...]} newest first, last 70 days.
kind: inj (injury report), depth, move (team or roster status).
"""
import csv
import datetime as dt
import json
import os
from collections import defaultdict

ROOT = os.path.join(os.path.dirname(__file__), "..")
RAW = os.path.join(ROOT, "raw")
WEB = os.path.join(ROOT, "web", "data")
DAYS = 70
POS = {"QB": "QB", "RB": "RB", "WR": "WR", "TE": "TE", "PK": "K"}
RES = {"R01": "injured reserve", "R48": "injured reserve (designated to return)", "R04": "the PUP list",
       "R05": "the non-football injury list"}


def rows(name):
    path = os.path.join(RAW, name)
    if not os.path.exists(path):
        print(f"build_news: {name} missing, skipped")
        return []
    with open(path, newline="", encoding="utf-8") as f:
        yield from csv.DictReader(f)


def main():
    meta = json.load(open(os.path.join(WEB, "meta.json")))
    season = meta["season"]
    players = {p["id"]: p for p in json.load(open(os.path.join(WEB, "players.json")))}
    teams = json.load(open(os.path.join(WEB, "teams.json")))
    gdate = {(t["id"], g["wk"]): g["date"] for t in teams for g in t["games"]}
    wk_date = defaultdict(list)
    for (_tm, wk), d in gdate.items():
        wk_date[wk].append(d)

    def week_day(team, wk, back):
        d = gdate.get((team, wk)) or (min(wk_date[wk]) if wk_date.get(wk) else None)
        if not d:
            return None
        return min(dt.date.fromisoformat(d) - dt.timedelta(days=back), dt.date.today()).isoformat()

    ev = []
    # ---- depth charts: last snapshot of each day ----
    snaps = defaultdict(dict)  # day -> {(pid): (team, pos, rank)}
    last_ts = {}
    for r in rows("depth_charts.csv"):
        pid, pos = r["gsis_id"], POS.get(r["pos_abb"])
        if pid not in players or not pos or pos != players[pid]["pos"]:
            continue
        ts = r["dt"]
        day = ts[:10]
        if last_ts.get(day, "") < ts:  # a newer snapshot that day replaces what we had
            if day in last_ts:
                snaps[day] = {}
            last_ts[day] = ts
        if ts != last_ts[day]:
            continue
        try:
            rank = int(r["pos_rank"])
        except ValueError:
            continue
        cur = snaps[day].get(pid)
        if cur is None or rank < cur[2]:
            snaps[day][pid] = (r["team"], pos, rank)
    days = sorted(snaps)
    cutoff = (dt.date.today() - dt.timedelta(days=DAYS)).isoformat()
    moves = []
    for a, b in zip(days, days[1:], strict=False):
        if b < cutoff:
            continue
        A, B = snaps[a], snaps[b]
        for pid in set(A) | set(B):
            x, y = A.get(pid), B.get(pid)
            if x and y and x[0] != y[0]:
                continue  # team change: reported from rosters
            rx, ry = (x[2] if x else None), (y[2] if y else None)
            if rx == ry or min(v for v in (rx, ry) if v is not None) > 2:
                continue
            pos = (y or x)[1]
            if ry is None:
                text = f"Off the {(x[0])} depth chart (was {pos}{rx})"
            elif rx is None:
                text = f"Added to the depth chart as {pos}{ry}"
            elif ry < rx:
                text = f"Up to {pos}{ry} on the depth chart (was {pos}{rx})"
            else:
                text = f"Down to {pos}{ry} on the depth chart (was {pos}{rx})"
            moves.append([b, pid, rx, ry, text])
    # drop moves that flip straight back the next day (depth chart noise)
    by_pid = defaultdict(list)
    for m in moves:
        by_pid[m[1]].append(m)
    for ms in by_pid.values():
        ms.sort()
        drop = set()
        for i in range(len(ms) - 1):
            a, b = ms[i], ms[i + 1]
            if a[2] == b[3] and a[3] == b[2] and (dt.date.fromisoformat(b[0]) - dt.date.fromisoformat(a[0])).days <= 1:
                drop.update((i, i + 1))
        ev += [[m[0], m[1], "depth", m[4]] for i, m in enumerate(ms) if i not in drop]

    # ---- injury reports ----
    rep = defaultdict(dict)  # pid -> wk -> (status, injury, team)
    for r in rows("injuries.csv"):
        if r["season"] != str(season) or r["game_type"] != "REG" or r["gsis_id"] not in players:
            continue
        inj = (r["report_primary_injury"] or r["practice_primary_injury"] or "").strip()
        rep[r["gsis_id"]][int(r["week"])] = (r["report_status"].strip(), inj, r["team"])
    for pid, wks in rep.items():
        for wk in sorted(wks):
            st, inj, tm = wks[wk]
            day = week_day(tm, wk, 2)
            if not day:
                continue
            if st:
                ev.append([day, pid, "inj", f"{st} for week {wk}{f' ({inj.lower()})' if inj and inj.lower() != 'not injury related' else ''}"])
            elif wks.get(wk - 1, ("",))[0]:
                ev.append([day, pid, "inj", f"Off the injury report for week {wk}"])

    # ---- weekly rosters: team and status changes ----
    ros = defaultdict(dict)
    for r in rows("roster_weekly.csv"):
        if r["gsis_id"] in players and r["game_type"] == "REG":
            ros[r["gsis_id"]][int(r["week"])] = (r["team"], r["status"], r["status_description_abbr"])
    for pid, wks in ros.items():
        ws = sorted(wks)
        for a, b in zip(ws, ws[1:], strict=False):
            (ta, sa, da), (tb, sb, db) = wks[a], wks[b]
            day = week_day(tb, b, 4)
            if not day:
                continue
            if ta != tb:
                ev.append([day, pid, "move", f"Now with {tb} (was {ta})"])
            elif sb == "RES" and sa != "RES":
                ev.append([day, pid, "move", f"Placed on {RES.get(db, 'a reserve list')}"])
            elif sa == "RES" and sb == "ACT":
                ev.append([day, pid, "move", f"Activated from {RES.get(da, 'a reserve list')}"])
            elif sb == "CUT" and sa != "CUT":
                ev.append([day, pid, "move", "Released"])
            elif sb == "DEV" and sa == "ACT":
                ev.append([day, pid, "move", "Moved to the practice squad"])
            elif sa in ("DEV", "CUT") and sb == "ACT":
                ev.append([day, pid, "move", "Signed to the active roster"])

    ev = [e for e in ev if e[0] >= cutoff]
    order = {"move": 0, "inj": 1, "depth": 2}
    ev.sort(key=lambda e: (e[0], -order[e[2]]), reverse=True)
    out = {"built": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d %H:%M UTC"), "season": season, "ev": ev}
    with open(os.path.join(WEB, "news.json"), "w") as f:
        json.dump(out, f, separators=(",", ":"))
    print(f"news.json: {len(ev)} items ({sum(e[2] == 'depth' for e in ev)} depth, {sum(e[2] == 'inj' for e in ev)} injury, {sum(e[2] == 'move' for e in ev)} roster)")


if __name__ == "__main__":
    main()
