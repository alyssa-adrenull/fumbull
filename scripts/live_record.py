"""Records BALLDONTLIE's live player stats through each NFL game, to check later how closely they match nflverse's
official stats (fantasy scoring depends on it). Temporary: it stops by itself after UNTIL, and then this file, its two
uses in live_scores.py, and recordings/ can go.

live_scores.py calls save() with the stats it has just fetched, so this makes no requests of its own. Nothing here is
served by the site: files go to recordings/ (not in git), one per game, recordings/<nflverse game id>.jsonl. A line is
added only when a stat, the score, or the game's state changes:
  {"t": unix seconds, "st": "in_progress"|"final", "q": quarter, "left": seconds left in it, "as": 7, "hs": 10,
   "p": {BALLDONTLIE player id: {short stat name: new value, ...}}}
A player's first entry also has "id" (nflverse player id, "" if not matched), "n" (name), "tm", and "pos". Values are
totals so far, not differences, and null means BALLDONTLIE took a stat back.
Standard library only.
"""
import datetime as dt
import json
import os
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIR = os.path.join(ROOT, "recordings")
UNTIL = dt.date(2027, 2, 17)  # three days after the Super Bowl, for late corrections
CAP = 100 * 1024 * 1024       # bytes in recordings/ before it stops


def on(today):
    return today <= UNTIL


def save(rows, games, now):
    """rows: {game id: {player id: {"id", "n", "tm", "pos", "s": {stat: value}}}}, games: live.json's games,
    now: unix seconds."""
    os.makedirs(DIR, exist_ok=True)
    if sum(f.stat().st_size for f in os.scandir(DIR)) >= CAP:
        return
    last_path = os.path.join(DIR, ".last.json")  # what was last written for each game
    try:
        with open(last_path) as f:
            last = json.load(f)
    except (OSError, ValueError):
        last = {}
    changed = False
    for gid, players in rows.items():
        g, was = games[gid], last.get(gid, {"g": None, "p": {}})
        diff = {}
        for pid, r in players.items():
            old = was["p"].get(pid)
            d = {k: v for k, v in r["s"].items() if v != (old or {}).get(k)}
            d.update({k: None for k in old or {} if k not in r["s"]})
            if d:
                diff[pid] = d if old is not None else {"id": r["id"], "n": r["n"], "tm": r["tm"], "pos": r["pos"], **d}
        head = [g["st"], g["as"], g["hs"]]
        if not diff and head == was["g"]:
            continue
        line = {"t": int(now), "st": g["st"], "q": g.get("q"), "left": g.get("left"), "as": g["as"], "hs": g["hs"], "p": diff}
        with open(os.path.join(DIR, f"{gid}.jsonl"), "a") as f:
            f.write(json.dumps(line, separators=(",", ":")) + "\n")
        last[gid] = {"g": head, "p": {**was["p"], **{pid: r["s"] for pid, r in players.items()}}}
        changed = True
    if changed:
        last = {gid: v for gid, v in last.items() if gid in games}  # only this week's games
        fd, tmp = tempfile.mkstemp(dir=DIR, prefix=".last.")
        with os.fdopen(fd, "w") as f:
            json.dump(last, f, separators=(",", ":"))
        os.replace(tmp, last_path)
