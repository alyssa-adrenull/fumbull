"""Stadium guide -> web/data/stadiums.json (#stadiums, #stadium-<id>).

Every venue that has hosted an NFL game since 1999, from nfldata's schedule (raw/games.csv): each home team's
record there, scoring against the league average, games over the betting total, the weather on game days
(temperature and wind from nfldata; this season's from web/data/weather.json, which reads the play-by-play
weather text; rain and snow from web/data/history/gamewx.json and weather.json), biggest wins, the highest
scoring games, playing surfaces over the years, Super Bowls hosted, and the next games there. FACTS adds what
the schedule doesn't say: city, year opened, capacity, elevation, roof, and quirks.

  python3 scripts/build_stadiums.py   (daily, after build_weather.py; needs raw/games.csv)
"""
import csv, json, os
from collections import defaultdict, Counter

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
RAW = os.path.join(ROOT, "raw", "games.csv")
DATA = os.path.join(ROOT, "web", "data")
DST = os.path.join(DATA, "stadiums.json")

# Current home venues: [city, opened, capacity, elevation in feet (about), roof, quirks]. Capacity is the usual
# NFL seating; elevation is the field's height above sea level, rounded.
FACTS = {
    "ATL97": ["Atlanta, Georgia", 2017, 71000, 1000, "Retractable roof", ["The roof opens like a camera lens: eight panels slide out from the centre.", "A 360-degree halo video board rings the top of the bowl.", "Sits about 1,000 feet up, among the higher stadiums in the league."]],
    "BAL00": ["Baltimore, Maryland", 1998, 71000, 30, "Open air", ["Next door to Oriole Park at Camden Yards, downtown by the Inner Harbor.", "Went from artificial turf back to natural grass in 2016."]],
    "BOS00": ["Foxborough, Massachusetts", 2002, 65900, 290, "Open air", ["Built next door to old Foxboro Stadium, the Patriots' home until 2001.", "The lighthouse at the open north end lights up when the Patriots score.", "Late-season games are cold, with wind coming through the open end."]],
    "BUF26": ["Orchard Park, New York", 2026, 62000, 650, "Open air, canopy over most seats", ["Opened in 2026 across the road from the Bills' old home, which they played in from 1973 to 2025.", "The roof canopy keeps snow and rain off most fans, but the field stays open to the lake-effect weather off Lake Erie."]],
    "CAR00": ["Charlotte, North Carolina", 1996, 74900, 750, "Open air", ["Downtown, with bronze panther statues at the gates."]],
    "CHI98": ["Chicago, Illinois", 1924, 61500, 600, "Open air", ["The oldest stadium in the NFL; the bowl inside the classic columns was rebuilt in 2003.", "The smallest NFL stadium by seats.", "Wind off Lake Michigan swirls in the open bowl, and its grass field is notorious for rough late-season footing."]],
    "CIN00": ["Cincinnati, Ohio", 2000, 65500, 490, "Open air", ["On the banks of the Ohio River.", "The Bengals won their first playoff game in 31 years here, in January 2022."]],
    "CLE00": ["Cleveland, Ohio", 1999, 67400, 580, "Open air", ["On the Lake Erie shore: wind off the lake makes kicking at the open end hard, especially late in the season.", "The 'Dawg Pound' bleachers sit behind the east end zone.", "The Browns plan to move to a domed stadium in suburban Brook Park."]],
    "DAL00": ["Arlington, Texas", 2009, 80000, 600, "Retractable roof", ["Its centre-hung video board stretches about 60 yards, between the 20-yard lines.", "Seats 80,000 and can be expanded well past 100,000 for big events.", "Glass end-zone doors are among the largest in the world."]],
    "DEN00": ["Denver, Colorado", 2001, 76100, 5280, "Open air", ["A mile above sea level: the thin air makes kicks and punts travel farther, and visiting teams often tire late.", "Matt Prater kicked a 64-yard field goal here in 2013, a record at the time."]],
    "DET00": ["Detroit, Michigan", 2002, 65000, 600, "Fixed dome", ["Built into an old warehouse, whose brick walls form one side of the stadium.", "Justin Tucker kicked a 66-yard field goal here in 2021, a record at the time.", "Hosts the Thanksgiving Day game every year."]],
    "GNB00": ["Green Bay, Wisconsin", 1957, 81400, 640, "Open air", ["The oldest continuously used NFL stadium, and the 'Frozen Tundra': the Ice Bowl was played here at minus 13 degrees F in 1967.", "Players leap into the end-zone stands after touchdowns (the Lambeau Leap).", "The grass field has heating pipes and synthetic fibres woven in to survive December."]],
    "HOU00": ["Houston, Texas", 2002, 72200, 50, "Retractable roof", ["The first NFL stadium with a retractable roof.", "Next to the Astrodome, the world's first domed stadium, which still stands."]],
    "IND00": ["Indianapolis, Indiana", 2008, 67000, 715, "Retractable roof", ["Both the roof and a giant window wall at the north end can open.", "Home of the NFL Scouting Combine every February."]],
    "JAX00": ["Jacksonville, Florida", 1995, 67800, 20, "Open air", ["Has pools in the north end-zone stands.", "Early-season heat is a real edge: the Jaguars take the shaded sideline and leave visitors in the sun."]],
    "KAN00": ["Kansas City, Missouri", 1972, 76400, 860, "Open air", ["Set a Guinness record for the loudest outdoor stadium: 142.2 decibels in 2014.", "Swirling wind in the open bowl and frigid January playoff games, including the 2024 wild card at minus 4 degrees F, one of the coldest games ever."]],
    "LAX01": ["Inglewood, California", 2020, 70200, 100, "Fixed translucent roof, open sides", ["Shared by the Rams and the Chargers.", "The two-sided, oval 'Infinity Screen' video board hangs over the field.", "The field sits about 100 feet below ground level, and the roof lets in light while the open sides let in the breeze."]],
    "MIA00": ["Miami Gardens, Florida", 1987, 65300, 10, "Open air, canopy over most seats", ["A canopy added in 2016 shades most of the seats but not the field.", "Heat and humidity early in the season: the Dolphins sit on the shaded side and leave visitors in the sun.", "Also home to the Miami Hurricanes and the Miami Open tennis."]],
    "MIN01": ["Minneapolis, Minnesota", 2016, 66900, 830, "Fixed roof, clear panels", ["The roof is mostly clear plastic panels, so it's bright inside even in a Minnesota winter.", "Its sharp prow points west toward downtown.", "Hosted the 2018 Super Bowl."]],
    "NAS00": ["Nashville, Tennessee", 1999, 69100, 400, "Open air", ["On the east bank of the Cumberland River, across from downtown.", "The Titans plan to move into a new domed stadium next door in 2027."]],
    "NOR00": ["New Orleans, Louisiana", 1975, 73200, 10, "Fixed dome", ["One of the loudest stadiums in the league with the roof trapping the crowd noise.", "Sheltered thousands after Hurricane Katrina in 2005; the Saints played that season elsewhere and returned in 2006.", "Has hosted more Super Bowls than any other stadium."]],
    "NYC01": ["East Rutherford, New Jersey", 2010, 82500, 10, "Open air", ["Shared by the Giants and the Jets; the lighting changes to the home team's colours.", "The largest NFL stadium by seats.", "Wind swirls in the Meadowlands. It hosted the 2026 World Cup final."]],
    "PHI00": ["Philadelphia, Pennsylvania", 2003, 69800, 30, "Open air", ["In the South Philadelphia sports complex with the Phillies, 76ers, and Flyers.", "Solar panels and wind turbines cover much of the outside."]],
    "PHO00": ["Glendale, Arizona", 2006, 63400, 1070, "Retractable roof", ["Its grass field sits on a giant tray that rolls outside to get sun between games.", "Hosted the Super Bowl in 2008, 2015, and 2023."]],
    "PIT00": ["Pittsburgh, Pennsylvania", 2001, 68400, 730, "Open air", ["Where the Allegheny and Monongahela rivers meet to form the Ohio.", "The grass field is shared with the University of Pittsburgh and gets chewed up late in the season, so kickers dread it.", "The open south end looks out on downtown."]],
    "SEA00": ["Seattle, Washington", 2002, 68700, 20, "Open air, roof over most seats", ["The roof over most seats bounces crowd noise back onto the field: the crowd caused a small earthquake reading during Marshawn Lynch's 'Beast Quake' run in 2011.", "Visiting teams have more false starts here than almost anywhere."]],
    "SFO01": ["Santa Clara, California", 2014, 68500, 10, "Open air", ["About 45 miles south of San Francisco, in Silicon Valley.", "The sunny east side gets hot at early-season day games.", "Hosted the Super Bowl in 2016 and in 2026."]],
    "TAM00": ["Tampa, Florida", 1998, 65600, 30, "Open air", ["A 103-foot pirate ship in the north end zone fires its cannons when the Buccaneers score.", "Hosted the Super Bowl in 2001, 2009, and 2021; the Bucs won the 2021 game at home, the first team to do so."]],
    "VEG00": ["Las Vegas, Nevada", 2020, 65000, 2100, "Fixed roof, clear panels", ["A dome with a grass field: it grows outside on a tray and rolls in for games.", "About 2,100 feet up, so the ball carries a little farther.", "A huge torch at the open end burns in memory of Al Davis."]],
    "WAS00": ["Landover, Maryland", 1997, 62000, 200, "Open air", ["In the suburbs east of Washington, D.C.", "The Commanders plan to move back into the city, to a new stadium on the old RFK Stadium site."]],
}
NAMES = {"BUF00": "Old Highmark Stadium", "HOU00": "NRG Stadium"}  # renamed after nfldata stopped updating it
SPLIT = {"BUF00": (2026, "BUF26")}  # same nfldata id, new stadium from that season
RENAME = {"Tottenham Hotspur Stadium": "LON02", "Tottenham Stadium": "LON02"}  # rows filed under the home team's own stadium id
SURF = {"grass": "Grass", "fieldturf": "FieldTurf (artificial)", "a_turf": "A-Turf (artificial)", "astroturf": "AstroTurf (artificial)",
        "matrixturf": "Matrix Turf (artificial)", "sportturf": "SportTurf (artificial)", "astroplay": "AstroPlay (artificial)", "dessograss": "Desso hybrid grass"}


def num(v):
    try:
        x = float(v)
        return None if x != x else x
    except (TypeError, ValueError):
        return None


def load(name, default):
    try:
        return json.load(open(os.path.join(DATA, name)))
    except (OSError, ValueError):
        return default


def main():
    rows = [r for r in csv.DictReader(open(RAW, newline="")) if int(r["season"]) >= 1999]
    season = max(int(r["season"]) for r in rows)
    wx_now = load("weather.json", {}).get("games", {})
    wx_old = load(os.path.join("history", "gamewx.json"), {})
    # league averages per season, for "against the league"
    lg = defaultdict(lambda: [0, 0, 0, 0])  # games, total points, home games (not neutral), home wins
    for r in rows:
        if r["result"] == "":
            continue
        s = int(r["season"]); x = lg[s]
        x[0] += 1; x[1] += int(r["home_score"]) + int(r["away_score"])
        if r["location"] != "Neutral":
            x[2] += 1; x[3] += (int(r["home_score"]) > int(r["away_score"])) + 0.5 * (r["home_score"] == r["away_score"])
    V = defaultdict(lambda: {"names": Counter(), "last_name": None, "seasons": set(), "rec": defaultdict(lambda: [0, 0, 0, 0, 0]),
                             "n": 0, "pts": 0, "lgpts": 0, "hw": 0, "hn": 0, "lghw": 0, "ou": [0, 0, 0], "wx": [], "rain": 0, "snow": 0,
                             "surf": {}, "roof": Counter(), "games": [], "sb": [], "next": [], "neutral": 0, "teams": Counter()})
    for r in rows:
        sid = RENAME.get(r["stadium"], r["stadium_id"])
        s = int(r["season"])
        if sid in SPLIT and s >= SPLIT[sid][0]:
            sid = SPLIT[sid][1]
        v = V[sid]
        v["seasons"].add(s)
        v["names"][r["stadium"]] += 1
        if r["result"] != "" or not v["last_name"]:
            v["last_name"] = r["stadium"]  # the name at its latest played game (future rows can lag a rename)
        gid, h, a = r["game_id"], r["home_team"], r["away_team"]
        if r["result"] == "":
            if s == season:
                v["next"].append([gid, r["gameday"], h, a, r["game_type"]])
            continue
        hs, as_ = int(r["home_score"]), int(r["away_score"])
        neutral = r["location"] == "Neutral"
        if r["surface"]:
            v["surf"][s] = r["surface"].strip().lower()
        if r["roof"]:
            v["roof"][r["roof"]] += 1
        v["n"] += 1; v["pts"] += hs + as_; v["lgpts"] += lg[s][1] / lg[s][0]
        if neutral:
            v["neutral"] += 1
        else:
            v["teams"][h] += 1
            rec = v["rec"][h]
            if r["game_type"] == "REG":
                rec[0 if hs > as_ else 1 if hs < as_ else 2] += 1
            elif hs != as_:
                rec[3 if hs > as_ else 4] += 1
            v["hn"] += 1; v["hw"] += (hs > as_) + 0.5 * (hs == as_); v["lghw"] += lg[s][3] / lg[s][2]
        tl = num(r["total_line"])
        if tl is not None:
            v["ou"][0 if hs + as_ > tl else 1 if hs + as_ < tl else 2] += 1
        if r["game_type"] == "SB":
            v["sb"].append([s, h if hs > as_ else a, a if hs > as_ else h, max(hs, as_), min(hs, as_)])
        # weather: nfldata first, this season's play-by-play text for the blanks
        t, w = num(r["temp"]), num(r["wind"])
        now = wx_now.get(gid)
        if now and t is None and not now[0]:
            t, w = now[2], now[3]
        pre = (now[4] if now else "") or wx_old.get(gid, "")
        indoor = r["roof"] in ("dome", "closed") or (now and now[0])
        if pre == "rain" and not indoor:
            v["rain"] += 1
        if pre == "snow" and not indoor:
            v["snow"] += 1
        g = [gid, s, int(r["week"]), r["gameday"], h, a, hs, as_, r["game_type"], None if indoor else t, None if indoor else w, pre if not indoor else ""]
        v["games"].append(g)
    out = []
    for sid, v in V.items():
        if not v["n"] and not v["next"]:
            continue
        gs = v["games"]
        wxg = [g for g in gs if g[9] is not None]
        months = defaultdict(list)
        for g in wxg:
            months[int(g[3][5:7])].append(g[9])
        surf, hist = None, []
        for s in sorted(v["surf"]):
            if v["surf"][s] != surf:
                surf = v["surf"][s]; hist.append([s, SURF.get(surf, surf.title())])
        roof = v["roof"].most_common(1)[0][0] if v["roof"] else ""
        f = FACTS.get(sid)
        tenants = [t for t, n in v["teams"].most_common() if n >= 4]
        active = season in v["seasons"] and any(g[1] == season for g in gs if g[4] in tenants) or bool(f and v["next"])
        out.append({
            "id": sid, "name": NAMES.get(sid, v["last_name"]), "names": [n for n, _ in v["names"].most_common() if n != NAMES.get(sid, v["last_name"]) and n not in RENAME],
            "first": min(v["seasons"]), "last": max(v["seasons"]), "active": bool(f) and active, "abroad": not tenants,
            "teams": tenants, "rec": {t: v["rec"][t] for t in tenants},
            "facts": f, "roof": roof, "surface": hist[-1][1] if hist else None, "surfaces": hist,
            "n": v["n"], "neutral": v["neutral"], "ppg": round(v["pts"] / v["n"], 1) if v["n"] else None,
            "lgppg": round(v["lgpts"] / v["n"], 1) if v["n"] else None,
            "homewin": round(v["hw"] / v["hn"], 3) if v["hn"] else None, "lghomewin": round(v["lghw"] / v["hn"], 3) if v["hn"] else None,
            "ou": v["ou"],
            "wx": {"n": len(wxg), "avg": round(sum(g[9] for g in wxg) / len(wxg), 1) if wxg else None,
                   "freezing": sum(1 for g in wxg if g[9] <= 32), "hot": sum(1 for g in wxg if g[9] >= 85),
                   "windy": sum(1 for g in wxg if (g[10] or 0) >= 15), "rain": v["rain"], "snow": v["snow"],
                   "months": {m: [len(x), round(sum(x) / len(x), 1)] for m, x in sorted(months.items())},
                   "cold": sorted(wxg, key=lambda g: g[9])[:5], "hottest": sorted(wxg, key=lambda g: -g[9])[:3],
                   "wind": sorted([g for g in wxg if g[10] is not None], key=lambda g: -g[10])[:3]},
            "high": sorted(gs, key=lambda g: -(g[6] + g[7]))[:5], "low": sorted(gs, key=lambda g: g[6] + g[7])[:3],
            "bighome": sorted([g for g in gs if g[4] in tenants], key=lambda g: g[7] - g[6])[:3],
            "bigaway": sorted([g for g in gs if g[4] in tenants], key=lambda g: g[6] - g[7])[:3],
            "recent": sorted(gs, key=lambda g: g[3])[-6:][::-1], "sb": sorted(v["sb"]), "next": sorted(v["next"], key=lambda g: g[1])[:4],
        })
    out.sort(key=lambda x: (not x["active"], x["abroad"], -x["last"], x["name"]))
    json.dump({"season": season, "first": 1999, "stadiums": out}, open(DST, "w"), separators=(",", ":"))
    print(f"stadiums.json: {len(out)} venues, {sum(x['active'] for x in out)} current homes")


if __name__ == "__main__":
    main()
