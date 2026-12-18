#!/usr/bin/env python3
"""Backfill the values database with estimated dynasty history from DynastyProcess (weekly, February 2019 on).

DynastyProcess (github.com/dynastyprocess/data, GPL-3.0, credited on /credits/) publishes weekly dynasty values
in files/values.csv; every past week is in the repo's git history. Their numbers are on a different scale and come
from expert rankings, so they're converted to Dynasty Dealer's level using today's overlap:

  calibration  players valued by both today; their DynastyProcess superflex values (value_2qb) and Dynasty Dealer
               dynasty values are each sorted, and a value converts to the Dynasty Dealer value at the same rank
               (a quantile map, linear between points, scaled proportionally above the top and below the bottom).
  blended    each player's estimate is then scaled so their last estimated week meets their first Dynasty Dealer
             value, so the lines join without a jump; the scaling fades out over the year before (BLEND_DAYS).
  stored as    list "dyn_dp" in vals, only for weeks before Dynasty Dealer's first saved day, so the chart can mark
               it as an estimate. Dynasty Dealer keeps saving the real numbers ("dyn") every day from then on.

Players are matched through DynastyProcess's own id table (db_playerids.csv: FantasyPros id or name -> gsis and
Sleeper ids). Runs on the droplet (needs git and network), once:

  python3 scripts/backfill_dp.py            clones/updates the repo into $DP_DIR (default next to the database)
"""
import bisect
from datetime import date
import csv
import io
import json
import re
import os
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import values_db as vdb  # noqa: E402

DP_URL = "https://github.com/dynastyprocess/data"
DP_DIR = os.environ.get("DP_DIR", os.path.join(os.path.dirname(vdb.DB), "dynastyprocess"))


def git(*a):
    return subprocess.run(["git", "-C", DP_DIR, *a], check=True, capture_output=True, text=True).stdout


def rows_at(rev, path):
    return list(csv.DictReader(io.StringIO(git("show", f"{rev}:{path}").lstrip("\ufeff"))))


def num(x):
    try:
        return float(x)
    except (TypeError, ValueError):
        return None


BLEND_DAYS = 365  # how far back the per-player adjustment reaches, fading to none
BLEND_GAP = 60    # only blend players whose last estimate is this close to Dynasty Dealer's first day


def days_between(a, b):
    return (date.fromisoformat(b) - date.fromisoformat(a)).days


def main():
    if not os.path.isdir(os.path.join(DP_DIR, ".git")):
        subprocess.run(["git", "clone", "-q", "--filter=blob:none", "--no-checkout", DP_URL, DP_DIR], check=True)
    else:
        git("fetch", "-q", "origin")
    head = "origin/HEAD" if git("rev-parse", "--verify", "-q", "origin/HEAD").strip() else "HEAD"

    V = json.load(open(os.path.join(vdb.DATA, "values.json")))
    dd = V.get("dyn", {})
    pj = json.load(open(os.path.join(vdb.DATA, "players.json")))
    ours = {p["id"] for p in (pj["players"] if isinstance(pj, dict) else pj)}

    # DynastyProcess ids -> our keys (gsis id when we know the player, else "sl:<sleeper id>")
    by_fp, by_name = {}, {}
    for r in rows_at(head, "files/db_playerids.csv"):
        g, sl = r.get("gsis_id") or "", r.get("sleeper_id") or ""
        g = "" if g == "NA" else g
        sl = "" if sl == "NA" else sl
        k = g if g and (g in dd or g in ours) else f"sl:{sl}" if sl and (f"sl:{sl}" in dd or not g) else g or None
        if not k:
            continue
        if r.get("fantasypros_id") not in (None, "", "NA"):
            by_fp[r["fantasypros_id"]] = k
        if r.get("merge_name"):
            by_name.setdefault(re.sub("[^a-z]", "", r["merge_name"].lower()), k)

    def key_of(r):
        fp = r.get("fp_id")
        if fp and fp in by_fp:
            return by_fp[fp]
        name = re.sub("[^a-z]", "", (r.get("player") or r.get("mergename") or "").lower())
        return by_name.get(name)

    def val(r):
        return num(r.get("value_2qb") or r.get("2QB Value"))

    # calibration on the latest week
    now = {key_of(r): val(r) for r in rows_at(head, "files/values.csv") if r.get("pos") != "PICK"}
    pairs = [(v, dd[k]) for k, v in now.items() if k in dd and v]
    if len(pairs) < 50:
        sys.exit(f"Only {len(pairs)} players matched for calibration; stopping.")
    xs = sorted(p[0] for p in pairs)
    ys = sorted(p[1] for p in pairs)

    def conv(v):
        if v is None:
            return None
        if v >= xs[-1]:
            return round(ys[-1] * v / xs[-1])
        if v <= xs[0]:
            return round(ys[0] * v / xs[0]) if xs[0] else ys[0]
        i = bisect.bisect_right(xs, v)
        x0, x1, y0, y1 = xs[i - 1], xs[i], ys[i - 1], ys[i]
        return round(y0 + (y1 - y0) * (v - x0) / (x1 - x0 or 1))

    db = vdb.connect()
    first_dd = db.execute("SELECT MIN(day) FROM vals WHERE list = 'dyn'").fetchone()[0] or (V.get("updated") or "")[:10]
    log = git("log", "--reverse", "--format=%H %ad", "--date=short", head, "--", "files/values.csv").split("\n")
    weekly = []
    for line in filter(None, log):
        rev, day = line.split()
        rows = rows_at(rev, "files/values.csv")
        day = (rows[0].get("scrape_date") or day) if rows and rows[0].get("scrape_date") not in (None, "", "NA") else day
        if day >= first_dd:
            continue
        m, tm = {}, {}
        for r in rows:
            if r.get("pos") == "PICK":
                continue
            k, v = key_of(r), conv(val(r))
            if k and v is not None:
                m[k] = v
                tm[k] = (r.get("team"), r.get("pos"))
        weekly.append((day, m, tm))

    # Blend into Dynasty Dealer: each player's estimate is scaled so its last week meets their first Dynasty Dealer
    # value, with the adjustment fading out over the year before (older weeks stay on the plain rank map).
    first = dict(db.execute("""SELECT v.key, v.value FROM vals v JOIN (SELECT key, MIN(day) d FROM vals WHERE list = 'dyn'
                               AND value IS NOT NULL GROUP BY key) f ON v.key = f.key AND v.day = f.d WHERE v.list = 'dyn'"""))
    last_est = {}
    for day, m, _ in weekly:
        for k, v in m.items():
            last_est[k] = (day, v)
    ratio = {}
    for k, (day, v) in last_est.items():
        if k in first and v and days_between(day, first_dd) <= BLEND_GAP:
            ratio[k] = min(max(first[k] / v, 0.2), 5)

    db.execute("DELETE FROM vals WHERE list = 'dyn_dp'")
    db.execute("DELETE FROM teamvals WHERE src = 'dp'")
    sizes = [len(m) for _, m, _ in weekly]
    weeks = n = 0
    for i, (day, m, tm) in enumerate(weekly):
        full = 0.8 * max(sizes[max(0, i - 1):i + 2])  # team totals skip a partial snapshot (far fewer players than its neighbours)
        w = max(0.0, 1 - days_between(day, first_dd) / BLEND_DAYS)
        if w:
            m = {k: round(v * (1 + (ratio[k] - 1) * w)) if k in ratio else v for k, v in m.items()}
        n += vdb.store(db, day, {"dyn_dp": m})
        if len(m) >= full:
            db.executemany("INSERT OR REPLACE INTO teamvals VALUES (?, ?, 'dp', ?)", [(t, day, v) for t, v in vdb.team_totals(m, tm).items()])
        weeks += 1
    db.commit()
    per = vdb.export(db, (V.get("updated") or "")[:10])
    vdb.export_teams(db, (V.get("updated") or "")[:10])
    print(f"DynastyProcess backfill: {weeks} weeks before {first_dd}, {n} rows, calibrated on {len(pairs)} players, blended {len(ratio)}; exported {len(per)} players")


if __name__ == "__main__":
    main()
