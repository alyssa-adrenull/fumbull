"""Pre-render the home page's top banner (the hero) into web/index.html.

The app draws every page in the browser after it has downloaded players.json, which takes a few
seconds on a slow phone. Until then the page used to show only a loading line, so the first real
content (and Google's "Largest Contentful Paint") waited for the data. This writes the same hero the
app draws for the home page (default PPR scoring), with this build's numbers, between the
<!--shell--> and <!--/shell--> markers in web/index.html. app.js swaps it for the live version as
soon as the data is in, and drops it straight away when the address is another page.

It must match home() in web/app.js; if the hero there changes, change it here too.
Run by build_pages.py (daily refresh) and the game-day workflow.
"""
import html
import json
import math
import re
from pathlib import Path

WEB = Path(__file__).resolve().parent.parent / "web"
DATA = WEB / "data"


def esc(v):
    return html.escape(str(v if v is not None else ""), quote=True).replace("&#x27;", "&#39;")


def f1(n):  # JS: (Math.round(n * 10) / 10).toFixed(1)
    return f"{math.floor(n * 10 + 0.5) / 10:.1f}"


def sgn(n, d=2):
    return ("+" if n > 0 else "") + f"{n:.{d}f}"


def rec(t):
    return f"{t['w']}-{t['l']}" + (f"-{t['t']}" if t.get("t") else "")


def inj_state(p, nxt):
    i = p.get("inj")
    if not i:
        return False
    if i.get("status"):
        return True
    prac = i.get("practice") or ""
    if re.search("did not", prac, re.I) and (i.get("week") or 0) >= nxt:
        return True
    if re.search("limited", prac, re.I) and (i.get("week") or 0) >= nxt:
        return True
    return i.get("lastStatus") == "Out"


def hero(meta, teams, players):
    pts = lambda w: w.get("ppr") or 0  # noqa: E731
    lead = sorted(teams, key=lambda t: (-(t["w"] - t["l"]), -(t["pf"] - t["pa"])))[0]
    seen = {}
    for t in teams:
        for g in t["games"]:
            if g["gid"] not in seen:
                seen[g["gid"]] = g
    slate = [g for g in seen.values() if g["wk"] == meta["nextWeek"]]
    played = sum(1 for g in slate if g.get("pf") is not None)

    def week_of(wk):
        rows = [(p, next((x for x in p["wk"] if x["wk"] == wk), None)) for p in players]
        return sorted([r for r in rows if r[1]], key=lambda r: -pts(r[1]))

    cur = week_of(meta["nextWeek"]) if meta["nextWeek"] > meta["lastWeek"] and played else []
    now = len(cur) > 0
    wk = meta["nextWeek"] if now else meta["lastWeek"]
    sofar = now and played < len(slate)
    week_pts = cur if now else week_of(wk)
    if not week_pts:
        return None
    sp, sw = week_pts[0]
    left = len(slate) - played
    crumb = (f"week {wk} is in the books" if not now else
             f"week {wk} is under way, {played} of {len(slate)} games played" if sofar else f"week {wk} is in the books")
    over = meta["lastWeek"] >= 18  # the app adds the playoff games left
    slate_txt = ("" if over else f"Week {meta['nextWeek']} has {len(slate)} games on the slate." if not now else
                 f"{left} more {'game' if left == 1 else 'games'} to go this week." if sofar else "")
    best = sorted(teams, key=lambda t: -t["offEpa"])[0]
    diff = lead["pf"] - lead["pa"]
    hurt = sum(1 for p in players if inj_state(p, meta["nextWeek"]))
    s = " so far" if sofar else ""
    return f"""<section class="hero" data-shell><div class="wrap">
    <span class="crumb">{meta['season']} season · {crumb}</span>
    <h1>{esc(lead['name'])} {"finished with the best record," if over else "lead the league at"} <span class="nw">{rec(lead)}</span></h1>
    <p>Week {wk}'s top fantasy score {'so far is' if sofar else 'was'} {esc(sp['name'])} with {f1(pts(sw))} PPR points. {slate_txt}</p>
    <div class="figs">
      <div class="fig"><b>{f1(pts(sw))}</b><span>Top score in week {wk}{s}</span><small>{esc(sp['name'])}, {esc(sp['pos'])}</small></div>
      <div class="fig"><b>{sgn(best['offEpa'])}</b><span>Best offense, EPA per play</span><small>{esc(best['name'])}</small></div>
      <div class="fig"><b>{'+' if diff > 0 else ''}{diff}</b><span>{esc(lead['id'])} point differential</span><small>{lead['pf']} scored, {lead['pa']} allowed</small></div>
      <div class="fig"><b>{hurt}</b><span>Fantasy players on injury watch</span><small>Latest reports, week {meta['nextWeek']} practice included</small></div>
    </div>
  </div></section>"""


def main():
    load = lambda n: json.loads((DATA / n).read_text())  # noqa: E731
    h = hero(load("meta.json"), load("teams.json"), load("players.json")) or ""
    idx = WEB / "index.html"
    s = idx.read_text()
    new, n = re.subn(r"<!--shell-->.*?<!--/shell-->", lambda _: f"<!--shell-->{h}<!--/shell-->", s, flags=re.S)
    if n != 1:
        raise SystemExit("build_shell: no <!--shell--> markers in web/index.html")
    if new != s:
        idx.write_text(new)
    print("build_shell: home hero", "written" if h else "left empty (no games yet)")


if __name__ == "__main__":
    main()
