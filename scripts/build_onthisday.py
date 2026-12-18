"""On this day in NFL history: for every calendar date, the best games and performances played on it.

Reads the finished-season week files from build_history.py (web/data/history/weeks-<year>.json) and
writes web/data/onthisday.json: {"MM-DD": [item, ...]}, best first, at most 6 per date.
An item is {"y": calendar year, "k": "game" | "perf", "t": headline, "s": detail line, "h": link hash, "rd": round}.
Run by build-history.yml after build_history.py. No downloads.
"""
import glob
import json
import os

ROOT = os.path.join(os.path.dirname(__file__), "..")
HIST = os.path.join(ROOT, "web", "data", "history")
OUT = os.path.join(ROOT, "web", "data", "onthisday.json")
ROUND = {"WC": "Wild Card round", "DIV": "Divisional round", "CON": "Conference championship", "SB": "Super Bowl"}
ROUND_PTS = {"WC": 22, "DIV": 28, "CON": 38, "SB": 60}


def game_item(season, wk, g):
    a, h, as_, hs = g["a"], g["h"], g["as"], g["hs"]
    if as_ is None or hs is None:
        return None
    margin, total = abs(as_ - hs), as_ + hs
    rd = wk["kind"] if wk["kind"] in ROUND else ""
    score = ROUND_PTS.get(rd, 0) + (14 if g.get("ot") else 0) + max(0, 8 - margin) * 2.5 + max(0, total - 40) * 0.6
    if margin <= 3:
        score += 6
    if score < 18:
        return None
    win, lose, ws, ls = (a, h, as_, hs) if as_ > hs else (h, a, hs, as_)
    head = f"{win} and {lose} tied {ws}-{ls}" if as_ == hs else f"{win} beat {lose} {ws}-{ls}"
    bits = [ROUND.get(rd) or f"Week {wk['wk']}", "in overtime" if g.get("ot") else "", f"{total} points" if total >= 60 else ""]
    return {"y": int(g["day"][:4]), "k": "game", "t": head, "s": ", ".join(b for b in bits if b), "h": f"s-{season}", "rd": rd, "_sc": score}


def perf_item(season, wk, cols, row, day):
    pid, name, pos, team, opp, ppr = row[:6]
    v = dict(zip(cols, row[5:]))
    py, ry, rey = v.get("passing_yards", 0), v.get("rushing_yards", 0), v.get("receiving_yards", 0)
    ptd, rtd, retd = v.get("passing_tds", 0), v.get("rushing_tds", 0), v.get("receiving_tds", 0)
    sk, di = v.get("def_sacks", 0), v.get("def_interceptions", 0)
    parts, score = [], 0
    if py >= 300 or ptd >= 4:
        parts.append(f"threw for {py} yards and {ptd} TD{'s' if ptd != 1 else ''}")
        score = max(score, (py - 300) / 6 + ptd * 6)
    if ry >= 140 or rtd >= 3:
        parts.append(f"ran for {ry} yards" + (f" and {rtd} TD{'s' if rtd != 1 else ''}" if rtd else ""))
        score = max(score, (ry - 140) / 2.5 + rtd * 7)
    if rey >= 150 or retd >= 3:
        rec = v.get("receptions", 0)
        parts.append(f"caught {rec} passes for {rey} yards" + (f" and {retd} TD{'s' if retd != 1 else ''}" if retd else ""))
        score = max(score, (rey - 150) / 2.5 + retd * 7)
    if sk >= 3.5:
        parts.append(f"had {sk:g} sacks")
        score = max(score, sk * 9)
    if di >= 3:
        parts.append(f"picked off {di} passes")
        score = max(score, di * 12)
    if not parts:
        return None
    score += ppr / 4 + ROUND_PTS.get(wk["kind"], 0) / 2
    txt = " and ".join(parts[:2]) if len(parts) > 1 else parts[0]
    stage = ROUND.get(wk["kind"]) or f"Week {wk['wk']}"
    return {"y": int(day[:4]), "k": "perf", "t": f"{name} {txt}", "s": f"{pos}, {team} vs {opp}, {stage}", "h": f"c-{pid}",
            "rd": wk["kind"] if wk["kind"] in ROUND else "", "_sc": score, "_day": day}


def main():
    by_day = {}
    for path in sorted(glob.glob(os.path.join(HIST, "weeks-*.json"))):
        d = json.load(open(path))
        season, cols = d["season"], d["cols"]
        for wk in d["weeks"]:
            day_of = {}
            for g in wk["games"]:
                if not g.get("day"):
                    continue
                day_of[g["a"]] = day_of[g["h"]] = g["day"]
                it = game_item(season, wk, g)
                if it:
                    by_day.setdefault(g["day"][5:], []).append(it)
            for row in wk.get("top", []):
                day = day_of.get(row[3])
                if not day:
                    continue
                it = perf_item(season, wk, cols, row, day)
                if it:
                    by_day.setdefault(day[5:], []).append(it)
    out = {}
    for md, items in sorted(by_day.items()):
        items.sort(key=lambda x: -x["_sc"])
        games = [i for i in items if i["k"] == "game"][:3]
        perfs, seen = [], set()
        for i in items:  # one performance per player per date
            if i["k"] == "perf" and i["h"] not in seen:
                seen.add(i["h"])
                perfs.append(i)
            if len(perfs) == 3:
                break
        pick = sorted(games + perfs, key=lambda x: -x["_sc"])
        out[md] = [{k: v for k, v in i.items() if not k.startswith("_")} for i in pick]
    with open(OUT, "w") as f:
        json.dump(out, f, separators=(",", ":"))
    print(f"onthisday.json: {len(out)} dates, {sum(len(v) for v in out.values())} items, {os.path.getsize(OUT) // 1024} KB")


if __name__ == "__main__":
    main()
