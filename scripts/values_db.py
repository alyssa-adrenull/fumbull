#!/usr/bin/env python3
"""Permanent Dynasty Dealer value history in SQLite, on the droplet.

The daily refresh Action writes web/data/values.json (scripts/build_values.py), and the droplet pulls it.
This script, run once a day by a systemd timer (deploy/setup-values-db.sh), stores that day's values in
a SQLite database that keeps everything (values-hist.json only keeps 60 days):

  players(key, name, pos, team, updated)          key = our player id, "sl:<sleeper id>" or a pick id
  vals(key, list, day, value)                       one row per change: a value is stored only when it differs
                                                    from that player's last stored value on that list
  lists: dyn (dynasty, superflex-based), ppr, half, std, ppr_sf, half_sf, std_sf (redraft),
         dyn_dp (estimated dynasty history before Dynasty Dealer, from DynastyProcess: scripts/backfill_dp.py)

It then exports one small file per player for the site's value history charts:
  web/data/vh/<key>.json  {"key":..., "last": day, "dyn": [[day, value], ...], "ppr": [...], ...}
(":" in a key becomes "-" in the file name). Values are Dynasty Dealer's own 0 to 10,000 numbers.
The export folder is gitignored and served by Caddy like live.json.

  python3 scripts/values_db.py            store today's values.json and export
  python3 scripts/values_db.py --seed     also load every day in values-hist.json (first run)
"""
import json
import os
import sqlite3
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "web", "data")
DB = os.environ.get("VALUES_DB", "/var/lib/fumbull-values/values.db")
OUT = os.path.join(DATA, "vh")


def connect():
    os.makedirs(os.path.dirname(DB), exist_ok=True)
    db = sqlite3.connect(DB)
    db.executescript("""
      CREATE TABLE IF NOT EXISTS players (key TEXT PRIMARY KEY, name TEXT, pos TEXT, team TEXT, updated TEXT);
      CREATE TABLE IF NOT EXISTS vals (key TEXT NOT NULL, list TEXT NOT NULL, day TEXT NOT NULL, value INTEGER,
                                       PRIMARY KEY (key, list, day));
      CREATE INDEX IF NOT EXISTS vals_day ON vals (day);
    """)
    return db


def store(db, day, lists):
    """lists: {list name: {key: value}}. Stores only changes; a player who drops off a list gets a NULL."""
    n = 0
    for lst, m in lists.items():
        last = dict(db.execute("""SELECT v.key, v.value FROM vals v JOIN (SELECT key, MAX(day) d FROM vals WHERE list = ? AND day <= ? GROUP BY key) l
                                  ON v.key = l.key AND v.day = l.d WHERE v.list = ?""", (lst, day, lst)))
        rows = [(k, lst, day, v) for k, v in m.items() if last.get(k, -1) != v]
        rows += [(k, lst, day, None) for k, v in last.items() if v is not None and k not in m]
        db.executemany("INSERT OR REPLACE INTO vals VALUES (?, ?, ?, ?)", rows)
        n += len(rows)
    return n


def export(db, day):
    """One file per player: change points per list (web/data/vh/<key>.json)."""
    os.makedirs(OUT, exist_ok=True)
    per = {}
    for k, lst, d, v in db.execute("SELECT key, list, day, value FROM vals ORDER BY key, list, day"):
        per.setdefault(k, {}).setdefault(lst, []).append([d, v])
    for k, m in per.items():
        tmp = os.path.join(OUT, ".tmp.json")
        with open(tmp, "w") as f:
            json.dump({"key": k, "last": day, **m}, f, separators=(",", ":"))
        os.replace(tmp, os.path.join(OUT, k.replace(":", "-").replace("/", "-") + ".json"))
    return per


def players_of(V, P):
    out = {}
    for k, w in (V.get("who") or {}).items():
        out[k] = (w[0], w[1], w[2])
    for k in V.get("dyn", {}):
        if k in P:
            out[k] = (P[k]["name"], P[k]["pos"], P[k].get("team"))
    for k, name, _ in V.get("picks", []):
        out[k] = (name, "PICK", "")
    return out


def main():
    V = json.load(open(os.path.join(DATA, "values.json")))
    pj = json.load(open(os.path.join(DATA, "players.json")))
    P = {p["id"]: p for p in (pj["players"] if isinstance(pj, dict) else pj)}
    day = (V.get("updated") or "")[:10]
    db = connect()
    if "--seed" in sys.argv:
        hp = os.path.join(DATA, "values-hist.json")
        if os.path.exists(hp):
            H = json.load(open(hp))
            for i, d in enumerate(H.get("days", [])):
                lists = {"dyn": {k: a[i] for k, a in H.get("v", {}).items() if i < len(a) and a[i] is not None},
                         "ppr": {k: a[i] for k, a in H.get("r", {}).items() if i < len(a) and a[i] is not None}}
                store(db, d, lists)
    lists = {"dyn": dict(V.get("dyn", {}))}
    lists["dyn"].update({k: v for k, _, v in V.get("picks", [])})
    lists.update(V.get("red", {}))
    n = store(db, day, lists)
    db.executemany("INSERT OR REPLACE INTO players VALUES (?, ?, ?, ?, ?)", [(k, *w, day) for k, w in players_of(V, P).items()])
    db.commit()

    per = export(db, day)
    rows = db.execute("SELECT COUNT(*) FROM vals").fetchone()[0]
    days = db.execute("SELECT COUNT(DISTINCT day) FROM vals").fetchone()[0]
    print(f"values db: {n} changes stored for {day}; {rows} rows over {days} days; exported {len(per)} players to {OUT}")


if __name__ == "__main__":
    main()
