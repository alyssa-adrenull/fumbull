"""Shared reader for nflverse play-by-play files, used by build_fourth.py and build_refs.py.

rows(season) yields each play as a dict. The current season comes from raw/pbp.csv.gz (scripts/fetch_data.sh);
past seasons are downloaded once to raw/history/pbp_<season>.csv.gz and reused.
"""
import csv, gzip, os, urllib.request

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
RAW = os.path.join(ROOT, "raw")
URL = "https://github.com/nflverse/nflverse-data/releases/download/pbp/play_by_play_{}.csv.gz"


def path(season, current):
    if season == current and os.path.exists(os.path.join(RAW, "pbp.csv.gz")):
        return os.path.join(RAW, "pbp.csv.gz")
    p = os.path.join(RAW, "history", f"pbp_{season}.csv.gz")
    if not os.path.exists(p):
        os.makedirs(os.path.dirname(p), exist_ok=True)
        print("->", os.path.basename(p), flush=True)
        with urllib.request.urlopen(URL.format(season), timeout=300) as r, open(p + ".part", "wb") as f:
            f.write(r.read())
        os.replace(p + ".part", p)
    return p


def rows(season, current):
    with gzip.open(path(season, current), "rt", newline="") as f:
        yield from csv.DictReader(f)


def num(v, d=None):
    try:
        x = float(v)
    except (TypeError, ValueError):
        return d
    return d if x != x else x


def current_season():
    """The season in web/data/meta.json (what the rest of the site shows)."""
    import json
    with open(os.path.join(ROOT, "web", "data", "meta.json")) as f:
        return int(json.load(f)["season"])
