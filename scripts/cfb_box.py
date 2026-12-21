"""College game box scores for fumbull.com -> web/data/cfb/box/<game id>.json.

Reads ESPN's public college game summary (the same unofficial feed as the live tracker; ESPN game ids are
CollegeFootballData's ids) and keeps only what the college game page shows:

  {"v": 1, "id", "st": "pre"|"in"|"post", "upd",
   "ts":  [[label, away, home], ...]                       team stats
   "box": [{"k", "l", "cols": [...], "a": [[name, stat...]], "h": [...]}]   player stats by category
   "dr":  [[side, q, clock, start, end, plays, yards, time, result, score]]  drives (start/end: yards from own goal)
   "cur": index in "dr" of the drive still going (live games only; its result is "")
   "wx":  {t, c, g} game weather with wind gusts (live games; shown only for outdoor games)
   "pl":  [[q, clock, side, down, dist, spot, text, away pts, home pts, scoring, home win %]]  every play
   "off": [[position, name], ...]   officials, when ESPN lists them
   "att": attendance}

Run by scripts/cfb_live.py on the droplet: live games every minute, finished games once (then never again),
and a slow backfill of the season's finished games. The browser only ever reads these files; it never
contacts ESPN. `python3 scripts/cfb_box.py <id> [<id> ...]` fetches games by hand.
"""
import json, os, sys, time, urllib.request

from espn_common import drives, weather

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BOX = os.path.join(ROOT, "web", "data", "cfb", "box")
# site.api.espn.com answers 403 to DigitalOcean; site.web.api.espn.com serves the same JSON there.
URLS = ["https://site.web.api.espn.com/apis/site/v2/sports/football/college-football/summary?event={}",
        "https://site.api.espn.com/apis/site/v2/sports/football/college-football/summary?event={}"]
CAT = {"passing": "Passing", "rushing": "Rushing", "receiving": "Receiving", "fumbles": "Fumbles", "defensive": "Defense",
       "interceptions": "Interceptions", "kickReturns": "Kick returns", "puntReturns": "Punt returns", "kicking": "Kicking", "punting": "Punting"}


def fetch(gid):
    err = None
    for u in URLS:
        try:
            req = urllib.request.Request(u.format(gid), headers={"User-Agent": "fumbull.com college box scores"})
            with urllib.request.urlopen(req, timeout=20) as r:
                return json.load(r)
        except Exception as e:  # try the other host
            err = e
    raise err


def trim(d, gid):
    comp = (d.get("header") or {}).get("competitions", [{}])[0]
    sides = {c.get("id"): ("h" if c.get("homeAway") == "home" else "a") for c in comp.get("competitors", [])}
    st = ((comp.get("status") or {}).get("type") or {}).get("state", "pre")
    bx = d.get("boxscore") or {}

    ts = []
    by = {sides.get(t["team"]["id"]): {s.get("label"): s.get("displayValue") for s in t.get("statistics", [])} for t in bx.get("teams", [])}
    if "a" in by and "h" in by:
        for t in bx["teams"]:
            for s in t.get("statistics", []):
                lab = s.get("label")
                if lab and not any(r[0] == lab for r in ts):
                    ts.append([lab, by["a"].get(lab, ""), by["h"].get(lab, "")])

    box = {}
    for t in bx.get("players", []):
        side = sides.get(t["team"]["id"])
        for c in t.get("statistics", []):
            k = c.get("name")
            if k not in CAT or not side:
                continue
            e = box.setdefault(k, {"k": k, "l": CAT[k], "cols": c.get("labels", []), "a": [], "h": []})
            e[side] = [[(a.get("athlete") or {}).get("displayName", "")] + list(a.get("stats", [])) for a in c.get("athletes", [])]
    box = [box[k] for k in CAT if k in box]

    wp = {w.get("playId"): w.get("homeWinPercentage") for w in d.get("winprobability") or []}
    dr, cur = drives(d)
    pl = []
    for v in (d.get("drives") or {}).get("previous", []) or []:
        tid = (v.get("team") or {}).get("id")
        side = sides.get(tid, "")
        for p in v.get("plays", []) or []:
            ps = p.get("start") or {}
            pside = sides.get((ps.get("team") or {}).get("id"), side)
            yte = ps.get("yardsToEndzone")
            w = wp.get(p.get("id"))
            pl.append([(p.get("period") or {}).get("number"), (p.get("clock") or {}).get("displayValue", ""), pside,
                       ps.get("down") or 0, ps.get("distance") or 0, 100 - yte if isinstance(yte, (int, float)) else None,
                       p.get("text", ""), p.get("awayScore"), p.get("homeScore"), 1 if p.get("scoringPlay") else 0,
                       round(w, 4) if isinstance(w, (int, float)) else None])

    gi = d.get("gameInfo") or {}
    off = [[(o.get("position") or {}).get("displayName", ""), o.get("displayName") or o.get("fullName", "")] for o in gi.get("officials", []) or []]
    out = {"v": 1, "id": gid, "st": st, "upd": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
           "ts": ts, "box": box, "dr": dr, "pl": pl, "off": off, "att": gi.get("attendance") or None}
    if cur is not None:
        out["cur"] = cur
    wx = weather(gi.get("weather"))  # the summary has no indoor flag: the page shows this only with live.json's "wx"
    if wx and st != "post":
        out["wx"] = wx
    return out


def save(gid, data):
    os.makedirs(BOX, exist_ok=True)
    path = os.path.join(BOX, f"{gid}.json")
    tmp = path + ".tmp"
    with open(tmp, "w") as f:
        json.dump(data, f, separators=(",", ":"))
    os.replace(tmp, path)


def state(gid):
    """'post' when this game's final box score is already saved, else what was saved last (or None)."""
    try:
        with open(os.path.join(BOX, f"{gid}.json")) as f:
            return json.load(f).get("st")
    except Exception:
        return None


def update(gid, keep_empty=False):
    data = trim(fetch(gid), gid)
    if keep_empty or data["st"] != "pre" or data["pl"] or data["box"]:
        save(gid, data)
    return data["st"]


if __name__ == "__main__":
    for a in sys.argv[1:]:
        print(a, update(int(a)))
