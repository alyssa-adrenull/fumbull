"""Fantasy market values from Dynasty Dealer's free API (https://www.dynastydealer.com) -> web/data/values.json.

Dynasty Dealer builds values from real fantasy trades plus community votes. Their terms: free for any use,
including commercial, with a visible "Values by Dynasty Dealer" link wherever the values appear. We fetch once a
day (they ask callers to cache) with 7 calls: dynasty (players plus rookie picks per slot), and redraft for PPR,
half and standard, each in 1QB and superflex.

values.json:
  updated   ISO time of the fetch
  dyn       {key: value 0-10000}  dynasty, superflex-based (Dynasty Dealer has one dynasty list)
  red       {"ppr"|"half"|"std" + ("_sf"): {key: value}}  redraft, rest of season
  picks     [[id, name, value], ...]  rookie draft picks (slots and early/mid/late)
  who       {key: [name, position, team, age, rookie 1/0]}  for players not in players.json (incoming rookies)
  key is our player id (players.json "id", matched through the Sleeper id "sl") or "sl:<sleeper id>".
Also keeps web/data/values-hist.json: one dynasty snapshot a day for 60 days, for risers and fallers.
"""
import json
import os
import sys
import time
import urllib.request
from datetime import datetime, timezone

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
DATA = os.path.join(ROOT, "web", "data")
API = "https://www.dynastydealer.com/api/player-values"
UA = "Fumbull data build (+https://fumbull.com/credits/)"


def get(qs=""):
    for attempt in range(3):
        try:
            req = urllib.request.Request(API + qs, headers={"User-Agent": UA, "Accept": "application/json"})
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.load(r)
        except Exception as e:  # noqa: BLE001
            if attempt == 2:
                raise
            print("retry", qs, e, file=sys.stderr)
            time.sleep(5 * (attempt + 1))


def main():
    players = json.load(open(os.path.join(DATA, "players.json")))
    by_sl = {str(p["sl"]): p["id"] for p in players if p.get("sl")}
    key = lambda sid: by_sl.get(str(sid)) or f"sl:{sid}"
    who = {}

    def note(p, k):
        if k.startswith("sl:"):
            who[k] = [p.get("name") or "", p.get("position") or "", p.get("team") or "", p.get("age"), 1 if p.get("is_rookie") else 0]

    try:
        dyn_raw = get("?perSlot=true")
    except Exception as e:  # keep yesterday's values if the API is down
        print("values: Dynasty Dealer unreachable, keeping the old file:", e)
        return
    dyn, picks = {}, []
    for p in dyn_raw.get("players", []):
        sid, v = p.get("sleeper_id"), int(p.get("current_value") or 0)
        if p.get("position") == "PICK":
            picks.append([sid, p.get("name"), v])
        elif sid:
            k = key(sid)
            dyn[k] = v
            note(p, k)
    red = {}
    for sc in ("ppr", "half", "std"):
        for sf in (False, True):
            d = get(f"?format=redraft&scoring={sc}" + ("&sf=true" if sf else ""))
            m = {}
            for p in d.get("players", []):
                if p.get("sleeper_id") and p.get("position") != "PICK":
                    k = key(p["sleeper_id"])
                    m[k] = int(p.get("current_value") or 0)
                    note(p, k)
            red[sc + ("_sf" if sf else "")] = m
    now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ")
    out = {"updated": now, "source": "Dynasty Dealer", "url": "https://www.dynastydealer.com", "dyn": dyn, "red": red,
           "picks": picks, "who": who}
    with open(os.path.join(DATA, "values.json"), "w") as f:
        json.dump(out, f, separators=(",", ":"))
    # daily dynasty snapshots for risers and fallers
    hp = os.path.join(DATA, "values-hist.json")
    hist = json.load(open(hp)) if os.path.exists(hp) else {"days": [], "v": {}}
    hist.setdefault("r", {})  # "v": dynasty values; "r": redraft PPR (1QB) values, for the waiver value tracker
    day = now[:10]
    if hist["days"] and hist["days"][-1] == day:  # same day: replace the last snapshot
        for hk in ("v", "r"):
            hist[hk] = {k: v[:-1] for k, v in hist[hk].items()}
        hist["days"] = hist["days"][:-1]
    n = len(hist["days"])
    for hk, cur in (("v", dyn), ("r", red.get("ppr", {}))):
        for k in set(hist[hk]) | set(cur):
            a = hist[hk].setdefault(k, [])
            a += [None] * (n - len(a))
            a.append(cur.get(k))
    hist["days"].append(day)
    if len(hist["days"]) > 60:
        cut = len(hist["days"]) - 60
        hist["days"] = hist["days"][cut:]
        for hk in ("v", "r"):
            hist[hk] = {k: v[cut:] for k, v in hist[hk].items()}
    for hk in ("v", "r"):
        hist[hk] = {k: v for k, v in hist[hk].items() if any(x is not None for x in v)}
    with open(hp, "w") as f:
        json.dump(hist, f, separators=(",", ":"))
    print(f"values.json: {len(dyn)} dynasty, {len(picks)} picks, {sum(len(m) for m in red.values())} redraft rows, "
          f"{len(who)} not in players.json; history {len(hist['days'])} days")


if __name__ == "__main__":
    main()
