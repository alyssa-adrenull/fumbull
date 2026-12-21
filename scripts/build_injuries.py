"""Injury timelines: every injury stint since 2013 and the games each one cost.

A game counts as missed through injury when the player took no snaps in a game his team played and
either he was on that week's injury report, or the weekly roster had him on a reserve list (injured
reserve, PUP), or he was already missing games with the same injury, until he plays again.
Weeks he was listed but still played are kept as "played through it".
Snap counts (nflverse, 2013+) cover every position, so linemen and defenders count too.

  python3 scripts/build_injuries.py          current season, from raw/ (fetch_data.sh) -> web/data/injuries-now.json
  python3 scripts/build_injuries.py --all    finished seasons 2013..last, downloads injuries and snap counts
                                             -> web/data/injuries/NN.json (64 shards, same hash as shardOf())

Output per player id: [[season, team, injury, first week, last week, games missed, played through, status, season over,
week codes from first to last week: m missed, t listed but played, . bye or played without a listing], ...]
"""
import csv
import io
import json
import os
import sys
import urllib.request
from collections import defaultdict

ROOT = os.path.join(os.path.dirname(__file__), "..")
RAW = os.path.join(ROOT, "raw")
WEB = os.path.join(ROOT, "web", "data")
REL = "https://github.com/nflverse/nflverse-data/releases/download"
FIRST = 2013  # nflverse snap counts start in 2013
OUT_STATUS = {"Out", "Doubtful"}


def shard(pid):
    h = 2166136261
    for c in pid:
        h ^= ord(c)
        h = (h * 16777619) & 0xFFFFFFFF
    return h % 64


def fetch_csv(url):
    with urllib.request.urlopen(url, timeout=120) as r:
        return list(csv.DictReader(io.TextIOWrapper(r, encoding="utf-8")))


def read_csv(name):
    with open(os.path.join(RAW, name), newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def team_weeks(games, season):
    """team -> sorted weeks in which the team played a game that has a score."""
    tw = defaultdict(set)
    for g in games:
        if int(g["season"]) != season or g["home_score"] in ("", "NA") or g["away_score"] in ("", "NA"):
            continue
        for t in (g["home_team"], g["away_team"]):
            tw[t].add(int(g["week"]))
    return {t: sorted(w) for t, w in tw.items()}


def clean(s):
    s = (s or "").strip()
    return "" if s.lower() in ("", "na", "none", "not injury related", "rest") or s.lower().startswith("not injury related") else s


def season_stints(season, inj_rows, snap_rows, games, ref2gsis, roster_rows=()):
    tw = team_weeks(games, season)
    played = defaultdict(set)  # gsis -> weeks with snaps
    team_of = {}
    for r in snap_rows:
        if int(r["season"]) != season:
            continue
        pid = ref2gsis.get(r["pfr_player_id"])
        if not pid:
            continue
        snaps = sum(float(r[k] or 0) for k in ("offense_snaps", "defense_snaps", "st_snaps"))
        if snaps > 0:
            played[pid].add(int(r["week"]))
            team_of[(pid, int(r["week"]))] = r["team"]
    report = defaultdict(dict)  # gsis -> week -> (team, injury, status)
    for r in inj_rows:
        if int(r["season"]) != season or not r["gsis_id"]:
            continue
        injury = clean(r["report_primary_injury"]) or clean(r["practice_primary_injury"])
        status = r["report_status"] if r["report_status"] not in ("", "NA") else ""
        if not injury and status not in OUT_STATUS:
            continue
        report[r["gsis_id"]][int(r["week"])] = (r["team"], injury or "Undisclosed", status)
    # Reserve-list weeks from the weekly rosters: the injury report stops listing a player once he is on IR.
    for r in roster_rows:
        if r["status"] != "RES" or not r["gsis_id"]:
            continue
        pid, w = r["gsis_id"], int(r["week"])
        if w in played[pid] or w in report[pid]:
            continue
        prev = [report[pid][x] for x in sorted(report[pid]) if x < w and report[pid][x][2] != "IR"]
        report[pid][w] = (r["team"], prev[-1][1] if prev else "Undisclosed", "IR")

    out = defaultdict(list)
    for pid, weeks in report.items():
        first_wk = min(weeks)
        team = weeks[first_wk][0]
        sched = [w for w in tw.get(team, []) if w >= first_wk]
        cur = None

        def close():
            nonlocal cur
            if cur and (cur["missed"] or cur["thru"]):
                row = [season, cur["team"], cur["inj"], cur["a"], cur["b"], cur["missed"], cur["thru"], cur["st"], cur["over"], cur["w"]]
                prev = out[pid][-1] if out[pid] else None
                # One absence split in two (a reserve stint, then the report names the injury): join them.
                if (prev and prev[0] == season and prev[5] and cur["missed"] and "Undisclosed" in (prev[2], cur["inj"])
                        and not any(prev[4] < w < cur["a"] for w in played[pid])):
                    prev[2] = cur["inj"] if prev[2] == "Undisclosed" else prev[2]
                    prev[4], prev[5], prev[6], prev[8] = cur["b"], prev[5] + cur["missed"], prev[6] + cur["thru"], cur["over"]
                    prev[9].update(cur["w"])
                    prev[7] = "IR" if "IR" in (prev[7], cur["st"]) else cur["st"] or prev[7]
                else:
                    out[pid].append(row)
            cur = None

        for w in sched:
            rep = weeks.get(w)
            if rep and rep[0] != team and w not in played[pid]:
                # traded or signed elsewhere: follow the new team's schedule from here
                team = rep[0]
            did = w in played[pid]
            if rep:
                t, inj, st = rep
                if st == "IR" and cur and not did:
                    inj = cur["inj"]  # same absence, now on a reserve list
                if cur and cur["inj"] != inj and not (cur["missed"] and not did and inj == "Undisclosed"):
                    close()
                if not cur:
                    cur = {"team": t, "inj": inj, "a": w, "b": w, "missed": 0, "thru": 0, "st": "", "over": 0, "w": {}}
                cur["b"] = w
                if did:
                    cur["thru"] += 1 if st else 0
                    if st:
                        cur["w"][w] = "t"
                    if cur["missed"]:  # back on the field after missing time: the stint ends here
                        close()
                else:
                    cur["missed"] += 1
                    cur["w"][w] = "m"
                    if st == "IR" or (st in OUT_STATUS and cur["st"] != "IR") or not cur["st"]:
                        cur["st"] = st or cur["st"]
            elif cur and cur["missed"] and not did:
                cur["missed"] += 1  # still out with the same injury
                cur["w"][w] = "m"
                cur["b"] = w
            elif cur:
                close()
        if cur and cur["missed"] and cur["b"] == (tw.get(cur["team"]) or [0])[-1]:
            cur["over"] = 1
        close()
    return pack(out)


def pack(out):
    for rows in out.values():
        for r in rows:
            r[9] = "".join(r[9].get(w, ".") for w in range(r[3], r[4] + 1))
    return out


def ref_map():
    m = {}
    for r in read_csv("players.csv"):
        if r.get("pfr_id") and r.get("gsis_id"):
            m[r["pfr_id"]] = r["gsis_id"]
    return m


def main():
    games = read_csv("games.csv")
    ref2gsis = ref_map()
    if "--all" in sys.argv:
        last = max(int(g["season"]) for g in games if g["home_score"] not in ("", "NA")) - 1
        allp = defaultdict(list)
        for y in range(FIRST, last + 1):
            inj = fetch_csv(f"{REL}/injuries/injuries_{y}.csv")
            snaps = fetch_csv(f"{REL}/snap_counts/snap_counts_{y}.csv")
            ros = fetch_csv(f"{REL}/weekly_rosters/roster_weekly_{y}.csv")
            got = season_stints(y, inj, snaps, games, ref2gsis, ros)
            for pid, rows in got.items():
                allp[pid].extend(rows)
            print(y, len(got), "players", flush=True)
        d = os.path.join(WEB, "injuries")
        os.makedirs(d, exist_ok=True)
        shards = defaultdict(dict)
        for pid, rows in allp.items():
            shards[shard(pid)][pid] = rows
        for k in range(64):
            with open(os.path.join(d, f"{k:02d}.json"), "w") as f:
                json.dump(shards.get(k, {}), f, separators=(",", ":"))
        with open(os.path.join(d, "meta.json"), "w") as f:
            json.dump({"first": FIRST, "last": last}, f)
        print(f"injuries/: {len(allp)} players, seasons {FIRST}-{last}")
    else:
        inj = read_csv("injuries.csv")
        season = max(int(r["season"]) for r in inj)
        ros = read_csv("roster_weekly.csv") if os.path.exists(os.path.join(RAW, "roster_weekly.csv")) else []
        got = season_stints(season, inj, read_csv("snap_counts.csv"), games, ref2gsis, ros)
        with open(os.path.join(WEB, "injuries-now.json"), "w") as f:
            json.dump({"season": season, "p": got}, f, separators=(",", ":"))
        print(f"injuries-now.json: {season}, {len(got)} players")


if __name__ == "__main__":
    main()
