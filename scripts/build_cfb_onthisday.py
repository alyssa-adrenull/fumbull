"""On this day in college football: for every calendar date, the best FBS games played on it since 1978.

Reads the finished seasons from build_cfb_history.py (web/data/cfb/history/<year>.json) and writes
web/data/cfb/onthisday.json: {"MM-DD": [item, ...]}, best first, at most 6 per date, in the same shape as
build_onthisday.py's: {"y": calendar year, "k": "title" | "game", "t": headline, "s": detail line, "h": link hash}.
The college home page shows it (web/onthisday.js). Run by cfb-history.yml after build_cfb_history.py. No downloads.
"""
import glob
import json
import os
import re

CFB = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "web", "data", "cfb")
OUT = os.path.join(CFB, "onthisday.json")
PER_DATE, PER_SEASON = 6, 2  # items kept per date, and from any one season on it
TITLE = re.compile(r"national championship", re.I)
PLAYOFF = re.compile(r"playoff|semifinal", re.I)
BIG_BOWL = re.compile(r"\b(rose|sugar|orange|cotton|fiesta|peach) bowl\b", re.I)

# BCS title games before 2006 are listed under their bowl's name only, or none: the winner by season
BCS = {1998: "Tennessee", 1999: "Florida State", 2000: "Oklahoma", 2001: "Miami", 2002: "Ohio State", 2003: "LSU", 2004: "USC", 2005: "Texas"}
# words that aren't simply capitalized when a name comes in capitals
WORDS = {**{w: w for w in ("BCS", "CFP", "GMAC", "SBC", "BBVA", "DXL", "FBC", "AT&T", "BCA", "V100", "R+L", "'O'", "TaxSlayer", "FedEx", "GoDaddy", "PlayStation", "AutoZone", "Chick-fil-A", "Cheez-It")},
         "GODADDY.COM": "GoDaddy.com", "BRADY'S": "Brady's", **{w: w.lower() for w in ("AT", "OF")}}
WORDS = {k.upper(): v for k, v in WORDS.items()}


def tidy(notes):
    """A game's name without its presenting sponsor, and not in capitals: "Rose Bowl Game - CFP Semifinal"."""
    notes = re.sub(r"\s*(- )?\b(presented|pres\.) by .*?(?= - |$)", "", notes, flags=re.I)
    notes = re.sub(r" - Rescheduled .*$| AT [A-Z. ]+ [A-Z]{2}$", "", notes).strip()  # " AT GLENDALE AZ"
    if re.match(r"at |sept\. ", notes, re.I):  # only a place, or a note about a postponement
        return ""
    letters = [c for c in notes if c.isalpha()]
    if sum(c.isupper() for c in letters) > 0.6 * len(letters):
        notes = " ".join(WORDS.get(w.upper(), w[:1] + w[1:].lower() if w.isupper() else w) for w in notes.split())
    return notes


def comeback(win_line, lose_line):
    """The most points the winner trailed by at the end of a quarter in regulation."""
    w = l = most = 0
    for a, b in list(zip(win_line, lose_line))[:4]:
        w, l = w + (a or 0), l + (b or 0)
        most = max(most, l - w)
    return most


def item(season, g, names, ranks):
    wk, post, hid, aid, hp, ap, hn, an, day, gid, _, hl, al, notes = g[:14]
    if not day or not gid or hp == ap:  # ties ended in 1996 and rarely make the list
        return None
    home = hp > ap
    (w, wn, ws, wl), (l, ln, ls, ll) = ((hid, hn, hp, hl), (aid, an, ap, al))[::1 if home else -1]
    wname, lname = names.get(w) or wn, names.get(l) or ln
    if not wname or not lname:
        return None
    margin, total, rw, rl = ws - ls, ws + ls, ranks.get(w), ranks.get(l)
    ot, back = max(0, min(len(wl), len(ll)) - 4), comeback(wl, ll)
    score = max(0, 9 - margin) * 1.5 + (8 + 3 * ot if ot else 0) + max(0, total - 90) * 0.4 + max(0, back - 13) * 1.2 + max(0, ws - 69) * 0.6
    title = bool(post and (TITLE.search(notes) or day[5:7] == "01" and BCS.get(season) == wname))
    name = tidy(notes)
    if title:
        score += 70
    elif post:
        score += 34 if PLAYOFF.search(notes) else 18 if BIG_BOWL.search(notes) else 5
    elif "championship" in notes.lower():
        score += 12
    if rw and rl:
        score += 32 - (rw + rl) * 0.5
    elif rl:
        score += (26 - rl) * 0.8 + (30 if w not in names else 0)  # a ranked team lost to an unranked or FCS one
    stage = name or ("Bowl game" if post else f"Week {wk}")
    if title and not TITLE.search(stage):
        stage = "BCS National Championship" + (f" ({name})" if name else "")
    bits = [stage]
    if ot:
        bits.append("in overtime" if ot == 1 else f"in {ot} overtimes")
    if back >= 14:
        bits.append(f"after trailing by {back}")
    if total >= 100:
        bits.append(f"{total} points")
    if rw and rl:
        bits.append(f"No. {rw} and No. {rl} in the final AP poll")
    elif rl:
        bits.append(f"{lname} finished No. {rl} in the AP poll")
    elif rw and title:
        bits.append(f"{wname} finished No. {rw} in the AP poll")
    return {"y": int(day[:4]), "k": "title" if title else "game", "t": f"{wname} beat {lname} {ws}-{ls}", "s": ", ".join(bits),
            "h": f"college-history-{season}-g-{gid}", "_sc": score, "_yr": season}


def main():
    by_day = {}
    for path in sorted(glob.glob(os.path.join(CFB, "history", "[12]*.json"))):
        d = json.load(open(path))
        names = {t[0]: t[1] for t in d["teams"]}
        ranks = {r[1]: r[0] for r in d["ap"] if r[1]}
        for g in d["all"]:
            it = item(d["season"], g, names, ranks)
            if it and it["_sc"] >= 12:
                by_day.setdefault(g[8][5:], []).append(it)
    out = {}
    for md, items in sorted(by_day.items()):
        items.sort(key=lambda x: -x["_sc"])
        pick, per = [], {}
        for i in items:
            if per.get(i["_yr"], 0) < PER_SEASON and len(pick) < PER_DATE:
                per[i["_yr"]] = per.get(i["_yr"], 0) + 1
                pick.append({k: v for k, v in i.items() if not k.startswith("_")})
        out[md] = pick
    if len(out) < 100:
        raise SystemExit(f"only {len(out)} dates have games: the history files look broken, keeping the old file")
    with open(OUT, "w") as f:
        json.dump(out, f, separators=(",", ":"))
    print(f"cfb/onthisday.json: {len(out)} dates, {sum(len(v) for v in out.values())} items, {os.path.getsize(OUT) // 1024} KB")


if __name__ == "__main__":
    main()
