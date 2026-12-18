"""Defensive players for the awards race -> web/data/awards.json (daily).

players.json covers QBs, RBs, WRs, TEs, kickers, and team defenses, so the Defensive Player of the Year and
Defensive Rookie races need individual defenders: the season's regular-season totals for every defensive
player with a real stat line (from raw/stats_player_week.csv), with a rookie flag from raw/players.csv.
The races themselves (MVP, Offensive and Defensive Player of the Year, both Rookies of the Year) are scored
in the browser by web/awards.js.
"""
import csv, json, os
from collections import defaultdict

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
COLS = ["def_tackles_solo", "def_tackle_assists", "def_tackles_for_loss", "def_sacks", "def_qb_hits", "def_interceptions",
        "def_pass_defended", "def_fumbles_forced", "fumble_recovery_opp", "def_tds", "def_safeties"]
DEF = {"DL", "LB", "DB"}


def num(v):
    try:
        x = float(v)
        return 0.0 if x != x else x
    except (TypeError, ValueError):
        return 0.0


def main():
    meta = json.load(open(os.path.join(ROOT, "web", "data", "meta.json")))
    season = str(meta["season"])
    bio = {}
    pp = os.path.join(ROOT, "raw", "players.csv")
    if os.path.exists(pp):
        bio = {r["gsis_id"]: r for r in csv.DictReader(open(pp, newline=""))}
    tot = defaultdict(lambda: [0.0] * len(COLS))
    info, games = {}, defaultdict(set)
    for r in csv.DictReader(open(os.path.join(ROOT, "raw", "stats_player_week.csv"), newline="")):
        if r["season"] != season or r.get("season_type", "REG") != "REG" or r["position_group"] not in DEF or not r["player_id"]:
            continue
        pid = r["player_id"]
        t = tot[pid]
        for i, c in enumerate(COLS):
            t[i] += num(r.get(c))
        games[pid].add(int(r["week"]))
        info[pid] = (r["player_display_name"], r["position"] or r["position_group"], r["team"])
    rows = []
    for pid, t in tot.items():
        if t[0] + t[1] < 10 and t[3] < 2 and t[5] < 1:
            continue
        b = bio.get(pid, {})
        rookie = 1 if (b.get("rookie_season") or b.get("draft_year")) == season else 0
        dr = f"R{b['draft_round']} #{b['draft_pick']}" if b.get("draft_round") else ("UDFA" if b else "")
        name, pos, team = info[pid]
        rows.append([pid, name, pos, team, len(games[pid]), rookie, dr, *[round(x, 1) for x in t]])
    rows.sort(key=lambda r: -(r[7 + COLS.index("def_sacks")] * 4 + r[7 + COLS.index("def_interceptions")] * 5 + r[7 + COLS.index("def_tackles_for_loss")]))
    rows = [r for i, r in enumerate(rows) if i < 300 or r[5]]  # the leaders plus every rookie
    dst = os.path.join(ROOT, "web", "data", "awards.json")
    json.dump({"season": int(season), "cols": COLS, "def": rows}, open(dst, "w"), separators=(",", ":"))
    print(f"awards: {len(rows)} defenders ({sum(r[5] for r in rows)} rookies), {os.path.getsize(dst) // 1024} KB")


if __name__ == "__main__":
    main()
