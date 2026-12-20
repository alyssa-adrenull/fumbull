"""Offseason hub data: next year's free agents (and where they sign), cap commitments, and every contract's end year.

  python3 scripts/build_offseason.py     downloads nflverse's contract data (from OverTheCap.com) -> web/data/offseason.json
                                          needs pyarrow (the file is Parquet): pip install pyarrow

A player is a free agent next year when his latest contract runs out this season (year signed + years - 1).
Once he signs again, OverTheCap lists the new deal, so the tracker shows "Re-signed" or "Signed with X".
Extensions signed during this season aren't free agents. Cap commitments are each team's sum of next year's
cap numbers on current contracts: no dead money, rollover, or top-51 rule, so treat cap room as a rough guide.

Also writes web/data/contracts.json for the contract value page (#contracts): every current contract of a player in
players.json (the fantasy positions): {"built", "season", "cap", "p": [[id, apy, apy share of the cap when signed,
years, year signed, total value, guaranteed, cap number this season, rookie deal 1/0], ...]}.

Output: {"built", "season", "next", "cap": {"value", "est"}, "teams": {abbr: committed next year ($M)},
         "fa": [[id, name, pos, team, apy, years, age, new team|null, new years, new value, new apy, new guaranteed]],
         "deals": {abbr: [[id, name, pos, last year, apy, guaranteed, cap next year], ...]}}   money in $ millions
"""
import datetime as dt
import io
import json
import os
import sys
import urllib.request

ROOT = os.path.join(os.path.dirname(__file__), "..")
WEB = os.path.join(ROOT, "web", "data")
URL = "https://github.com/nflverse/nflverse-data/releases/download/contracts/historical_contracts.parquet"
# Official salary caps ($M). Next year's is estimated at +7% until the league sets it (usually late February).
CAP = {2024: 255.4, 2025: 279.2, 2026: 301.2}


def r1(x):
    return None if x is None else round(float(x), 2)


def main():
    try:
        import pyarrow.parquet as pq
    except ImportError:
        print("build_offseason: pyarrow not installed, skipped")
        return 0
    meta = json.load(open(os.path.join(WEB, "meta.json")))
    season = meta["season"]
    nxt = season + 1
    teams = json.load(open(os.path.join(WEB, "teams.json")))
    abbr = {t["name"].split()[-1]: t["id"] for t in teams}
    players = {p["id"]: p for p in json.load(open(os.path.join(WEB, "players.json")))}
    try:
        with urllib.request.urlopen(URL, timeout=120) as r:
            raw = r.read()
    except Exception as e:
        print(f"build_offseason: download failed ({e}), keeping the old file")
        return 0
    rows = pq.read_table(io.BytesIO(raw)).to_pylist()

    ids = {t["id"] for t in teams}

    def tm(name):  # "Bills", or "PHI/NE" for a player traded during his contract (the last team is the current one)
        part = (name or "").split("/")[-1].strip()
        return part if part in ids else abbr.get(part, {"LAR": "LA", "JAC": "JAX", "OAK": "LV", "SD": "LAC", "STL": "LA"}.get(part))

    def end(r):
        return (r["year_signed"] or 0) + (r["years"] or 1) - 1

    by_player = {}
    for r in rows:
        key = r["gsis_id"] or f"otc{r['otc_id']}"
        by_player.setdefault(key, []).append(r)

    fa, deals, committed = [], {t["id"]: [] for t in teams}, {t["id"]: 0.0 for t in teams}
    paid = []
    for key, rs in by_player.items():
        rs.sort(key=lambda r: (r["year_signed"] or 0, r["is_active"]))
        latest = rs[-1]
        # contract commitments and end years: current contracts only
        if latest["is_active"]:
            team = tm(latest["team"])
            if key in players and players[key].get("team") in ids:
                team = players[key]["team"]  # traded during the season: nflverse's roster is newer
            cap_next = 0.0
            for s in latest["season_history"] or []:
                if s["year"] == str(nxt) and tm(s["team"]):
                    cap_next = s["cap_number"] or 0.0
                    committed[tm(s["team"])] += cap_next
            if key in players and end(latest) >= season:
                cap_now = next((x["cap_number"] for x in latest["season_history"] or [] if x["year"] == str(season)), None)
                kind = next((x["contract_type"] for x in reversed(latest["contract_history"] or []) if x["year_signed"] == latest["year_signed"]), "")
                paid.append([key, r1(latest["apy"]), latest["apy_cap_pct"], latest["years"], latest["year_signed"], r1(latest["value"]),
                             r1(latest["guaranteed"]), r1(cap_now), 1 if kind == "Drafted" else 0])
            if team and end(latest) >= season:
                deals[team].append([key, latest["player"], latest["position"], end(latest), r1(latest["apy"]), r1(latest["guaranteed"]), r1(cap_next)])
        # free agents: the latest contract ending this season, or a new one signed for next year after one that did
        prior = next((r for r in reversed(rs) if end(r) == season and (r["year_signed"] or 0) <= season), None)
        if not prior:
            continue
        if latest is prior:
            if not prior["is_active"]:
                continue  # released or retired before the season ended
            new = None
        elif (latest["year_signed"] or 0) >= nxt:
            new = latest
        else:
            continue  # extended during the season
        p = players.get(key)
        age = p.get("age") if p else None
        if age is None and prior.get("date_of_birth"):
            try:
                b = dt.date.fromisoformat(prior["date_of_birth"][:10])
                age = nxt - b.year - ((9, 1) < (b.month, b.day))
            except ValueError:
                age = None
        now_team = next((tm(s["team"]) for s in prior["season_history"] or [] if s["year"] == str(season) and tm(s["team"])), None)
        if p and p.get("team") in abbr.values():
            now_team = p["team"]  # traded during the season: nflverse's roster is newer
        fa.append([key, prior["player"], prior["position"], now_team or tm(prior["team"]), r1(prior["apy"]), prior["years"], age,
                   tm(new["team"]) if new else None, new["years"] if new else None, r1(new["value"]) if new else None,
                   r1(new["apy"]) if new else None, r1(new["guaranteed"]) if new else None])
    fa.sort(key=lambda x: -(x[4] or 0))
    for d in deals.values():
        d.sort(key=lambda x: -(x[4] or 0))
    cap_next = CAP.get(nxt)
    out = {"built": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d %H:%M UTC"), "season": season, "next": nxt,
           "cap": {"value": cap_next or round(CAP[max(CAP)] * 1.07, 1), "est": cap_next is None, "now": CAP.get(season)},
           "teams": {k: round(v, 2) for k, v in committed.items()}, "fa": fa, "deals": deals}
    with open(os.path.join(WEB, "offseason.json"), "w") as f:
        json.dump(out, f, separators=(",", ":"))
    with open(os.path.join(WEB, "contracts.json"), "w") as f:
        json.dump({"built": out["built"], "season": season, "cap": CAP.get(season), "p": paid}, f, separators=(",", ":"))
    print(f"contracts.json: {len(paid)} contracts for players on players.json")
    print(f"offseason.json: {len(fa)} free agents for {nxt} ({sum(1 for x in fa if x[7])} signed), {sum(len(d) for d in deals.values())} contracts")
    return 0


if __name__ == "__main__":
    sys.exit(main())
