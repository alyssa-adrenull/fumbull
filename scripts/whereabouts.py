"""Where each player is now, from nflverse's weekly rosters.

Stats only say which team a player last played for, so someone who was cut stayed on his old team's lists for the rest
of the season. whereabouts() returns a lookup: where(id, team, last week played) -> what to change on the player:
  {}                 still on that team (injured reserve, other reserve lists, and its practice squad count), or unknown
  {"team": "WAS"}    another team has him on its roster or a reserve list
  {"gone": ""}       no team has him
  {"gone": "ATL"}    he left, and is on another team's practice squad (he keeps the old team until he plays)
A roster older than his last game is ignored, so a late roster file never undoes a move the stats already show.
"""
from collections import defaultdict

from build_rosters import LEFT, PRACTICE, state, team


def whereabouts(roster, season):
    newest, seen = defaultdict(int), defaultdict(dict)  # {team: its newest week}, {player: {team: (week, status)}}
    for r in roster:
        if not r["gsis_id"] or not r["week"]:
            continue
        w, t = int(float(r["week"])), team(r["team"])
        newest[t] = max(newest[t], w)
        s = state({**r, "wk": w}, season)
        s = LEFT if s is None else s
        was = seen[r["gsis_id"]].get(t, (0, LEFT))
        if w > was[0] or (w == was[0] and s < was[1]):  # listed twice in a week, like cut and back on the practice squad
            seen[r["gsis_id"]][t] = (w, s)

    def where(pid, now, last_played):
        mine = seen.get(pid)
        if not mine or max(w for w, _ in mine.values()) < last_played:
            return {}
        on = {t: s for t, (w, s) in mine.items() if w == newest[t] and s != LEFT}
        if now in on:
            return {}
        if not on:
            return {} if newest[now] < last_played else {"gone": ""}
        t = min(on, key=lambda t: on[t])
        return {"gone": t} if on[t] == PRACTICE else {"team": t}
    return where
