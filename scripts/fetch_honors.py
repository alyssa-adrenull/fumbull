#!/usr/bin/env python3
"""Pro Bowl, All-Pro, and team years for every honored player in league history -> scripts/facts/honors.txt.

  python3 scripts/fetch_honors.py           read the articles from Wikipedia, then write the file (about 10 minutes: Wikipedia limits the pace)
  python3 scripts/fetch_honors.py --parse   write the file again from the articles already in raw/wiki/

Run by hand once a year, after the Pro Bowl and All-Pro teams are out. nflverse has no honors by season, none at all for
undrafted players, and nothing before the 1980 draft, so the all-time team builder (build_alltime.py) takes them from here.

Players come from Wikipedia's lists of Pro Bowl players, its All-Pro team articles for 1920 to 1950 and since 2018, its Pro Bowl
articles since 2018, and our own Hall of Fame list.
Teams, years, and honors come from each player's infobox. Wikipedia text is CC BY-SA 4.0 and is credited on the credits page.
"""
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, "raw", "wiki")
OUT = os.path.join(ROOT, "scripts", "facts", "honors.txt")
API = "https://en.wikipedia.org/w/api.php"
LISTS = ["List of Pro Bowl players, " + x for x in ("A", "B", "C–F", "G–H", "I–K", "L–M", "N–R", "S–V", "W–Z")]
OLD = [f"{y} All-Pro Team" for y in range(1920, 1951)]
# the Pro Bowl lists stopped being kept up around 2021, so newer players come from each season's own teams
NEW = 2018
RECENT = [t for y in range(NEW, time.gmtime().tm_year + 1) for t in (f"{y} All-Pro Team", f"{y + 1} Pro Bowl", f"{y + 1} Pro Bowl Games")]

# team name -> today's franchise; clubs that no longer exist are left out
TEAM = {}
for code, names in {
    "ARI": "Arizona Cardinals|Phoenix Cardinals|St. Louis Cardinals|Chicago Cardinals|Racine Cardinals", "ATL": "Atlanta Falcons",
    "BAL": "Baltimore Ravens", "BUF": "Buffalo Bills", "CAR": "Carolina Panthers", "CHI": "Chicago Bears|Chicago Staleys|Decatur Staleys",
    "CIN": "Cincinnati Bengals", "CLE": "Cleveland Browns", "DAL": "Dallas Cowboys", "DEN": "Denver Broncos",
    "DET": "Detroit Lions|Portsmouth Spartans", "GB": "Green Bay Packers", "HOU": "Houston Texans", "IND": "Indianapolis Colts|Baltimore Colts",
    "JAX": "Jacksonville Jaguars", "KC": "Kansas City Chiefs|Dallas Texans", "LA": "Los Angeles Rams|St. Louis Rams|Cleveland Rams",
    "LAC": "Los Angeles Chargers|San Diego Chargers", "LV": "Las Vegas Raiders|Oakland Raiders|Los Angeles Raiders", "MIA": "Miami Dolphins",
    "MIN": "Minnesota Vikings", "NE": "New England Patriots|Boston Patriots", "NO": "New Orleans Saints", "NYG": "New York Giants",
    "NYJ": "New York Jets|New York Titans|Titans of New York", "PHI": "Philadelphia Eagles", "PIT": "Pittsburgh Steelers|Pittsburgh Pirates", "SEA": "Seattle Seahawks",
    "SF": "San Francisco 49ers", "TB": "Tampa Bay Buccaneers", "TEN": "Tennessee Titans|Tennessee Oilers|Houston Oilers",
    "WAS": "Washington Commanders|Washington Football Team|Washington Redskins|Boston Redskins|Boston Braves",
}.items():
    for n in names.split("|"):
        TEAM[n] = code


def api(**k):
    k.update(format="json", formatversion="2")
    req = urllib.request.Request(API, data=urllib.parse.urlencode(k).encode(), headers={"User-Agent": "fumbull-history/1"})
    for _ in range(40):
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code != 429:
                raise
            time.sleep(int(e.headers.get("Retry-After") or 10) + 1)
    raise SystemExit("Wikipedia kept asking us to wait; run this again later")


def articles(titles, **extra):
    """{title: wikitext} for up to 50 titles, and {asked for: real title} for the ones that redirect."""
    text, moved, more = {}, {}, {}
    while True:
        r = api(action="query", prop="revisions", rvprop="content", rvslots="main", redirects=1, titles="|".join(titles), **extra, **more)
        q = r["query"]
        for x in q.get("normalized", []) + q.get("redirects", []):
            moved[x["from"]] = x["to"]
        for p in q["pages"]:
            if "revisions" in p:
                text[p["title"]] = p["revisions"][0]["slots"]["main"]["content"]
        if "continue" not in r:
            return text, moved
        more = r["continue"]


def dump(path, v):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path + ".tmp", "w") as f:
        json.dump(v, f)
    os.replace(path + ".tmp", path)


def hall():
    with open(os.path.join(ROOT, "scripts", "facts", "hof.txt")) as f:
        return [ln.rstrip("\n").split("|") for ln in f if ln.strip() and ln[0] != "#"]


def fetch():
    path = os.path.join(CACHE, "pages.json")
    lists = {}
    pages = LISTS + OLD + RECENT
    for i in range(0, len(pages), 10):
        lists.update(articles(pages[i:i + 10])[0])
    dump(os.path.join(CACHE, "lists.json"), {k: v for k, v in lists.items() if k in LISTS})
    names = {h[1] for h in hall() if h[2] == "P"}
    for title, t in lists.items():
        if title in LISTS:
            names |= {m[1].strip() for row in t.split("\n|-")[1:] if (m := re.search(r"\[\[([^\]|]+)", row))}
        else:
            t = re.sub(r"<ref.*?(?:/>|</ref>)", "", t, flags=re.S)
            names |= {m[1].strip() for m in re.finditer(r"\[\[([^\]|#]+)", t)}
    skip = re.compile(r"^(File|Category|Image|:)|season|All-Pro|Pro Bowl|\bNFL\b|National Football")
    text, moved = {}, {}
    if os.path.exists(path):
        with open(path) as f:
            text, moved = json.load(f)
    todo = sorted(n for n in names if not skip.search(n) and n not in text and n not in moved)
    for i in range(0, len(todo), 50):
        a, b = articles(todo[i:i + 50], rvsection=0)
        text.update(a)
        moved.update(b)
        dump(path, [text, moved])  # so a stopped run picks up where it left off
        print(f"{min(i + 50, len(todo))} of {len(todo)}", flush=True)


def field(t, name):
    m = re.search(r"\n\s*\|\s*" + name + r"\s*=(.*?)(?=\n\s*\|\s*[a-z_0-9]+\s*=|\n\}\}|\Z)", t, re.S | re.I)
    return m[1].strip() if m else ""


def plain(s):
    """Wikitext -> text, with year templates as "1961-1971" and links as what they show."""
    s = re.sub(r"<ref.*?(?:/>|</ref>)|<!--.*?-->", "", s, flags=re.S)
    s = re.sub(r"\{\{\s*(?:NFL Year|nfly|NFLy|AFL Year|AFLy|AAFC Year)\s*\|([^{}]*)\}\}", years_tpl, s, flags=re.I)
    s = re.sub(r"\[\[(?:[^\]|]*\|)?([^\]]*)\]\]", r"\1", s)
    s = re.sub(r"&ndash;|–|—|−|‒|&minus;|&#8211;|\{\{ndash\}\}|\{\{en dash\}\}", "-", s)
    return s.replace("&nbsp;", " ").replace("&times;", "×").replace("'''", "").replace("''", "")


def years_tpl(m):
    ys = [p.strip() for p in m[1].split("|") if "=" not in p and p.strip()]
    return ", ".join("-".join(ys[i:i + 2]) for i in range(0, len(ys), 2))


def years(s, last=None):
    """'1961-1964, 1966' -> [1961, 1962, 1963, 1964, 1966]; '1965-69' and '2019-present' work too."""
    out = set()
    for a, b in re.findall(r"\b((?:19|20)\d\d)(?:\s*-\s*(\d{4}|\d\d|present)?)?", s):
        a = int(a)
        z = a if not b and not re.search(rf"{a}\s*-\s*(?:\)|$)", s) else (last or a) if not b or b == "present" else int(b) if len(b) == 4 else a // 100 * 100 + int(b)
        if a <= z <= a + 30:
            out.update(range(a, z + 1))
    return sorted(out)


def spans(ys):
    out = []
    for y in ys:
        if out and y == out[-1][1] + 1:
            out[-1][1] = y
        else:
            out.append([y, y])
    return " ".join(f"{a}-{b}" if b > a else str(a) for a, b in out)


def player(title, t, last):
    if not re.search(r"\{\{\s*Infobox[^\n|]*(NFL|gridiron|football|sportsperson|person)", t, re.I):
        return None
    teams = {}
    raw = field(t, "past_?teams") + "\n* " + field(t, "current_?team")
    for ln in re.split(r"\n\s*\*|<br\s*/?>|\{\{ubl\||(?<=\))\s*\|", plain(raw)):
        name = next((n for n in sorted(TEAM, key=len, reverse=True) if n in ln), None)
        m = re.search(r"\(([^()]*\d{4}[^()]*)\)\s*(\S?)", ln)
        if not name or not m or m[2] in ("*", "†"):  # * and † mark the offseason or the practice squad only
            continue
        ys = years(m[1], last)
        if TEAM[name] == "IND":
            ys = [y for y in ys if y >= 1953]  # the first Baltimore Colts (1947 to 1950) were another club
        elif name == "Dallas Texans":
            ys = [y for y in ys if y >= 1960]  # so were the 1952 Texans
        elif name == "Buffalo Bills":
            ys = [y for y in ys if y >= 1960]  # and the 1947 to 1949 Bills
        elif name == "Boston Braves":
            ys = [y for y in ys if y == 1932]
        teams.setdefault(TEAM[name], set()).update(ys)
    got = {"ap": set(), "ap2": set(), "pb": set()}
    for ln in re.split(r"\n\s*\*|<br\s*/?>", plain(field(t, "highlights"))):
        m = re.search(r"\(([^()]*\d{4}[^()]*)\)", ln)
        if not m or re.search(r"All-(?!Pro|AFL|Star|AAFC)[A-Z]|college", ln):
            continue
        key = ("ap2" if re.search("second|2nd", ln, re.I) else "ap") if re.search(r"All-(Pro|AFL|AAFC)\b", ln) else "pb" if re.search(r"Pro Bowl(?!.*(MVP|Most|Player))|(AFL|NFL) All-Star(?!.*(MVP|Most|Player))", ln) else None
        if key:
            got[key].update(years(m[1], last))
    got["ap2"] -= got["ap"]
    if not teams or not any(teams.values()):
        return None
    b = re.search(r"(\d{4})\s*\|\s*(\d{1,2})\s*\|\s*(\d{1,2})", field(t, "birth_date"))
    born = f"{b[1]}-{int(b[2]):02d}-{int(b[3]):02d}" if b else ""
    pos = re.split(r"[,/\n]|<br|\band\b|\*", re.sub(r"^[\s*]+|\{\{(?:ubl|hlist|plainlist|flatlist)\|?", "", plain(field(t, "position")), flags=re.I).strip(" *\n"))[0].strip(" {}|")
    return [re.sub(r"\s*\(.*", "", title), pos, born, ", ".join(f"{k} {spans(sorted(v))}" for k, v in teams.items() if v), *(spans(sorted(got[k])) for k in ("ap", "ap2", "pb"))]


def list_positions():
    """{article: position} from the Pro Bowl lists, for players whose infobox now gives a coaching job."""
    with open(os.path.join(CACHE, "lists.json")) as f:
        lists = json.load(f)
    rows = (row for t in lists.values() for row in t.split("\n|-")[1:])
    return {m[1].strip(): plain(m[2]).strip() for row in rows if (m := re.search(r"\[\[([^\]|]+)[^\n]*?\]\][^\n|]*\|\|(.*?)\|\|", row, re.S))}


def parse():
    with open(os.path.join(CACHE, "pages.json")) as f:
        text, _ = json.load(f)
    with open(os.path.join(ROOT, "web", "data", "meta.json")) as f:
        last = json.load(f)["season"]
    halls = {re.sub(r"[^a-z]", "", h[1].lower()) for h in hall() if h[2] == "P"}
    rows, listed = [], list_positions()
    for title, t in sorted(text.items()):
        r = player(title, t, last)
        if r and (not r[1] or len(r[1]) > 30 or re.search("coach|manager|scout|position|list|president|owner|coordinator|analyst|advisor|assistant|head of|officer", r[1], re.I)):
            r[1] = listed.get(title, "")
        if r and (r[4] or r[5] or r[6] or re.sub(r"[^a-z]", "", r[0].lower()) in halls):
            rows.append("|".join(x.replace("|", " ").replace("\n", " ") for x in r))
    with open(OUT, "w") as f:
        f.write('# Every player in league history with a Pro Bowl, an All-Pro team, or a place in the Hall of Fame:\n'
                '# "name|position|born|team and years, ...|first-team All-Pro|second-team All-Pro|Pro Bowl or AFL All-Star". Teams are\n'
                "# today's franchise codes, and honor years are seasons. From Wikipedia (each player's infobox), CC BY-SA 4.0.\n"
                f'# Written by scripts/fetch_honors.py, last read {time.strftime("%d %b %Y")}.\n')
        f.write("\n".join(rows) + "\n")
    print(f"honors: {len(rows)} of {len(text)} articles")


if __name__ == "__main__":
    if "--parse" not in sys.argv:
        fetch()
    parse()
