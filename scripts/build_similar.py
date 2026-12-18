#!/usr/bin/env python3
"""Player similarity ("plays like..."): for every QB, RB, WR, and TE with enough volume this season,
find the five most similar player-seasons since 1999 at the same position.

Each season becomes a profile of per-game usage and efficiency plus age, standardised within the
position, and compared by distance. Every comp lists that player's following season too, so the page
can show how similar players did a year later. Reads web/data/players.json (this season) and
web/data/history/ (season-*.json and careers/*.json for birth dates). Writes web/data/similar.json:
  {"season": 2026, "comps": {player_id: [[id, name, season, team, age, score, ppg, next_ppg], ...]}}
Run by the daily refresh after build_data.py; needs no network.
"""
import glob
import json
import math
import os

ROOT = os.path.join(os.path.dirname(__file__), "..", "web", "data")
HIST = os.path.join(ROOT, "history")
POS = ("QB", "RB", "WR", "TE")


def load(p):
    with open(p) as f:
        return json.load(f)


def feats(pos, g, s):
    """Per-game profile from season totals s (dict). Returns None when volume is too low."""
    if g <= 0:
        return None
    att, cmp_, car, tgt, rec = s["att"], s["cmp"], s["car"], s["tgt"], s["rec"]
    if pos == "QB":
        if att < 12 * g or att < 100:
            return None
        drop = att + s["sk"]
        return [att / g, cmp_ / att, s["pyd"] / att, s["ptd"] / att, s["int"] / att, s["sk"] / drop if drop else 0,
                s["ryd"] / g, s["rtd"] / g]
    if pos == "RB":
        if car + tgt < 7 * g or car < 40:
            return None
        return [car / g, s["ryd"] / max(car, 1), s["rtd"] / g, tgt / g, s["yd"] / g, rec / max(tgt, 1)]
    if tgt < 3 * g or tgt < 25:
        return None
    return [tgt / g, rec / tgt, s["yd"] / max(rec, 1), s["yd"] / g, s["td"] / g, s["ryd"] / g]


def main():
    seasons = sorted(glob.glob(os.path.join(HIST, "season-*.json")))
    born = {}
    for f in glob.glob(os.path.join(HIST, "careers", "*.json")):
        for pid, p in load(f)["players"].items():
            if p.get("born"):
                born[pid] = int(p["born"][:4])
    hist, by_key = [], {}
    for f in seasons:
        d = load(f)
        yr, cols = d["season"], d["cols"]
        ix = {c: i + 4 for i, c in enumerate(cols)}
        for r in d["players"]:
            pid, name, pos, team = r[:4]
            if pos not in POS:
                continue
            g = r[ix["games"]]
            v = lambda c: r[ix[c]] or 0
            s = {"att": v("attempts"), "cmp": v("completions"), "pyd": v("passing_yards"), "ptd": v("passing_tds"),
                 "int": v("passing_interceptions"), "sk": v("sacks_suffered"), "car": v("carries"), "ryd": v("rushing_yards"),
                 "rtd": v("rushing_tds"), "tgt": v("targets"), "rec": v("receptions"), "yd": v("receiving_yards"), "td": v("receiving_tds")}
            ppg = v("fantasy_points_ppr") / g if g else 0
            by_key[(pid, yr)] = ppg if g >= 4 else None
            if g < 8 or pid not in born:
                continue
            x = feats(pos, g, s)
            if x:
                age = yr - born[pid]
                hist.append({"id": pid, "name": name, "pos": pos, "team": team, "yr": yr, "age": age, "ppg": ppg, "x": x + [age, ppg]})
    cur = load(os.path.join(ROOT, "players.json"))
    meta = load(os.path.join(ROOT, "meta.json"))
    season = meta.get("season", 2026)
    out = {}
    for pos in POS:
        H = [h for h in hist if h["pos"] == pos]
        if not H:
            continue
        n = len(H[0]["x"])
        mu = [sum(h["x"][i] for h in H) / len(H) for i in range(n)]
        sd = [math.sqrt(sum((h["x"][i] - mu[i]) ** 2 for h in H) / len(H)) or 1 for i in range(n)]
        w = [1.0] * (n - 2) + [0.8, 1.5]  # age a little less, fantasy output a little more
        z = lambda x: [(x[i] - mu[i]) / sd[i] for i in range(n)]
        HZ = [(h, z(h["x"])) for h in H]
        for p in cur:
            if p["pos"] != pos or not p.get("age"):
                continue
            wk = p["wk"]
            g = len(wk)
            if g < 4:
                continue
            t = lambda k: sum(x.get(k) or 0 for x in wk)
            s = {"att": t("att"), "cmp": t("cmp"), "pyd": t("pyd"), "ptd": t("ptd"), "int": t("int"), "sk": t("sk"), "car": t("car"),
                 "ryd": t("ryd"), "rtd": t("rtd"), "tgt": t("tgt"), "rec": t("rec"), "yd": t("yd"), "td": t("td")}
            x = feats(pos, g, s)
            if not x:
                continue
            ppg = t("ppr") / g
            zx = z(x + [p["age"], ppg])
            best = {}
            for h, hz in HZ:
                if h["id"] == p["id"]:
                    continue
                d = math.sqrt(sum(w[i] * (zx[i] - hz[i]) ** 2 for i in range(n)) / sum(w))
                if h["id"] not in best or d < best[h["id"]][0]:
                    best[h["id"]] = (d, h)
            top = sorted(best.values(), key=lambda b: b[0])[:5]
            out[p["id"]] = [[h["id"], h["name"], h["yr"], h["team"], h["age"], max(0, round(100 * math.exp(-d * d / 2))), round(h["ppg"], 1),
                             None if by_key.get((h["id"], h["yr"] + 1)) is None else round(by_key[(h["id"], h["yr"] + 1)], 1)] for d, h in top]
    with open(os.path.join(ROOT, "similar.json"), "w") as f:
        json.dump({"season": season, "comps": out}, f, separators=(",", ":"))
    print(f"similar.json: {len(out)} players, from {len(hist)} past seasons")


if __name__ == "__main__":
    main()
