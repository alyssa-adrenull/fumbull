"""Small readers shared by the NFL and college live scripts for ESPN's public (unofficial) feeds.

  weather(ev_or_info, indoor)  -> {"t": 39, "c": "Cloudy", "g": 20} or None
      The game's weather from a scoreboard event's "weather" or a game summary's gameInfo.weather (AccuWeather via
      ESPN): temperature in F, conditions, and wind gusts in mph when the summary has them. None for indoor games
      (venue.indoor), so dome and closed-roof games never show weather.
  drives(summary)  -> (rows, current index or None)
      Every drive in a game summary as [side, quarter, clock, start, end, plays, yards, time, result, scored],
      start/end in yards from the drive team's own goal line, side "a" or "h". The drive still going (live games)
      is listed last and its index returned, with result "".
  hold(gid, g, brk, last_sit, now, keep)
      For one live game: stamps a break with when it began, and fills in the last known ball spot (up to keep seconds
      old) when ESPN drops it between plays. brk and last_sit are remembered between runs.

Standard library only. Anything missing or odd just comes back empty.
"""

import datetime as dt

ABBR = {"LAR": "LA", "WSH": "WAS", "JAC": "JAX", "LVR": "LV", "OAK": "LV", "SD": "LAC", "STL": "LA"}  # ESPN team ids -> nflverse ids


def _num(v):
    try:
        return int(round(float(v)))
    except (TypeError, ValueError):
        return None


def weather(w, indoor=False):
    if indoor or not isinstance(w, dict):
        return None
    t = _num(w.get("temperature"))
    # ESPN swaps the two fields: before kickoff displayValue is the text ("Partly sunny") and conditionId a number,
    # during the game it's the other way round. Take whichever one is words.
    c = next((s.strip() for s in (w.get("displayValue"), w.get("conditionId")) if isinstance(s, str) and s.strip() and not s.strip().isdigit()), "")
    if t is None and not c:
        return None
    out = {"t": t, "c": c[:30]}
    g = _num(w.get("gust"))
    if g:
        out["g"] = g
    return out


def spot_of(text, team):
    """'FRES 15' -> yards from the drive team's own goal line (15 when FRES has the ball, 85 when the other team does)."""
    try:
        parts = (text or "").split()
        n = int(parts[-1])
    except (ValueError, IndexError):
        return None
    if len(parts) == 1 or n == 50:
        return n
    return n if parts[0] == team else 100 - n


def drives(d):
    comp = (d.get("header") or {}).get("competitions", [{}])[0]
    sides = {c.get("id"): ("h" if c.get("homeAway") == "home" else "a") for c in comp.get("competitors", [])}
    abbr = {c.get("id"): (c.get("team") or {}).get("abbreviation") for c in comp.get("competitors", [])}
    live = ((comp.get("status") or {}).get("type") or {}).get("state") == "in"
    dd = d.get("drives") or {}
    prev, cur = dd.get("previous") or [], dd.get("current") or None
    rows, cur_i = [], None
    for v in prev + ([cur] if cur and live and not any(p.get("id") == cur.get("id") for p in prev) else []):
        tid = (v.get("team") or {}).get("id")
        side, ab = sides.get(tid, ""), abbr.get(tid)
        s, e = v.get("start") or {}, v.get("end") or {}
        res = v.get("displayResult") or v.get("result") or ""
        going = live and cur is not None and v.get("id") == cur.get("id") and not res
        if going and not v.get("offensivePlays"):
            continue  # right after a kick: no snap yet, so no drive to draw
        start, end = spot_of(s.get("text"), ab), spot_of(e.get("text"), ab)
        if end is None and going:  # a drive still going has no end yet: where its last play left the ball
            last = next((p.get("end") or {} for p in reversed(v.get("plays") or []) if (p.get("end") or {}).get("possessionText")), {})
            end = spot_of(last.get("possessionText"), ab)
            if end is None and start is not None and isinstance(v.get("yards"), (int, float)):
                end = max(0, min(100, start + int(v["yards"])))
        rows.append([side, (s.get("period") or {}).get("number"), (s.get("clock") or {}).get("displayValue", ""),
                     start, end, v.get("offensivePlays"), v.get("yards"),
                     (v.get("timeElapsed") or {}).get("displayValue", ""), res, 1 if v.get("isScore") else 0])
        if going:
            cur_i = len(rows) - 1
    return rows, cur_i


def hold(gid, g, brk, last_sit, now, keep):
    if "brk" in g:
        if (brk.get(gid) or {}).get("k") != g["brk"]["k"]:
            brk[gid] = {"k": g["brk"]["k"], "t": now}
        g["brk"]["since"] = dt.datetime.fromtimestamp(brk[gid]["t"], dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        last_sit.pop(gid, None)
        return
    brk.pop(gid, None)
    if g.get("sit"):
        last_sit[gid] = {"t": now, "v": g["sit"]}
    elif "drive" not in g and gid in last_sit and now - last_sit[gid]["t"] < keep:
        g["sit"] = last_sit[gid]["v"]
