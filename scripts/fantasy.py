"""Fantasy scoring shared by build_data.py (this season) and build_teamseasons.py (finished ones)."""

SKILL = {"QB": "QB", "RB": "RB", "FB": "RB", "WR": "WR", "TE": "TE", "K": "K"}
FPOS = ("QB", "RB", "WR", "TE", "K", "DEF")  # fantasy positions
GROUP = {"QB": "QB", "RB": "RB", "FB": "RB", "WR": "WR", "TE": "TE", "OT": "OL", "G": "OL", "C": "OL",
         "DE": "DL", "DT": "DL", "DL": "DL", "NT": "DL", "LB": "LB", "OLB": "LB", "MLB": "LB", "ILB": "LB",
         "CB": "DB", "SAF": "DB", "FS": "DB", "S": "DB", "DB": "DB", "K": "K", "P": "P", "LS": "LS"}


def num(v, nd=None):
    try:
        x = float(v)
    except (TypeError, ValueError):
        return 0
    if x != x:
        return 0
    if nd is None:
        return int(x) if x.is_integer() else x
    return round(x, nd)


def kicker_week(r):
    """Standard kicker scoring: FG 0-39 yds 3, 40-49 4, 50+ 5, PAT 1, missed FG or PAT -1."""
    fg_short = num(r["fg_made_0_19"]) + num(r["fg_made_20_29"]) + num(r["fg_made_30_39"])
    fg40, fg50 = num(r["fg_made_40_49"]), num(r["fg_made_50_59"]) + num(r["fg_made_60_"])
    pts = round(3 * fg_short + 4 * fg40 + 5 * fg50 + num(r["pat_made"]) - num(r["fg_missed"]) - num(r["pat_missed"]), 1)
    return {"ppr": pts, "half": pts, "std": pts, "fgm": num(r["fg_made"]), "fga": num(r["fg_att"]), "fg40": fg40, "fg50": fg50,
            "fglng": num(r["fg_long"]), "xpm": num(r["pat_made"]), "xpa": num(r["pat_att"])}


def pa_points(pa):
    return 10 if pa == 0 else 7 if pa <= 6 else 4 if pa <= 13 else 1 if pa <= 20 else 0 if pa <= 27 else -1 if pa <= 34 else -4


def dst_tds(plays):
    """{(team, week): touchdowns by its defense and special teams}, from the play-by-play. nflverse's weekly team stats leave out
    fumbles returned for a touchdown."""
    out = {}
    for r in plays:
        if num(r["touchdown"]) and r["td_team"] and (r["td_team"] != r["posteam"] or num(r["special_teams_play"]) or r["play_type"] in ("kickoff", "punt", "field_goal")):
            k = r["td_team"], int(r["week"])
            out[k] = out.get(k, 0) + 1
    return out


def dst_week(r, pa, tds=0):
    """One game for a team defense (D/ST). Standard scoring: sack 1, interception 2, fumble recovery 2, safety 2, blocked punt
    or FG 2, defensive or special teams TD 6, plus points allowed: 0 -> 10, 1-6 -> 7, 7-13 -> 4, 14-20 -> 1, 21-27 -> 0,
    28-34 -> -1, 35+ -> -4. r is the team's row in nflverse's team stats by week, and tds its count from dst_tds (the row's own
    count stands in when the play-by-play isn't out yet)."""
    w = {"dsk": num(r.get("def_sacks")), "dint": num(r.get("def_interceptions")),
         "fr": num(r.get("fumble_recovery_opp")), "sfty": num(r.get("def_safeties")),
         "blk": num(r.get("def_punt_blocks")) + num(r.get("def_fg_blocks")),
         "dtd": max(tds, num(r.get("def_tds")) + num(r.get("special_teams_tds"))), "pa": pa}
    pts = round(w["dsk"] + 2 * (w["dint"] + w["fr"] + w["sfty"] + w["blk"]) + 6 * w["dtd"] + pa_points(pa), 1)
    w.update(ppr=pts, half=pts, std=pts)
    return w
