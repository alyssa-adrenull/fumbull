"""Playoff odds week by week for a finished season, for build_teamseasons.py.

The same method as the playoff odds tracker (web/oddstracker.js) and simulator (poSeed and friends in web/app.js): for each
point in the season (before week 1, then after each week), the games still to come are played RUNS times with the ratings
from predict.py as they stood going into the next week, then seeded with simplified NFL tiebreakers. The format follows the
season: six playoff teams a conference through 2019 (three division winners through 2001, four since), seven since 2020.
After the last week it's no longer odds: 100 for the teams that made it, 0 for the rest.
"""
import math
import random

RUNS = 1000
HFA, SPREAD = 1.5, 13.5


def pct(w, l, t):
    g = w + l + t
    return (w + t / 2) / g if g else 0


class Season:
    def __init__(self, teams, games):
        """teams: {id: "AFC East"}; games: [(week, home, away, home points, away points)]."""
        self.ids = sorted(teams)
        ix = {t: i for i, t in enumerate(self.ids)}
        self.n = len(self.ids)
        self.div = [teams[t] for t in self.ids]
        self.conf = [d[:3] for d in self.div]
        self.games = [(w, ix[h], ix[a], hs, as_) for w, h, a, hs, as_ in games]
        self.opp = [[] for _ in self.ids]
        for _, h, a, _, _ in self.games:
            self.opp[h].append(a)
            self.opp[a].append(h)
        self.oppset = [set(o) for o in self.opp]

    def blank(self):
        """[overall, division, conference] as [w, l, t] for each team, and wins, losses, ties for each pair."""
        n = self.n
        return [[0] * 9 for _ in range(n)], [[0] * n for _ in range(n)], [[0] * n for _ in range(n)]

    def add(self, q, x, y, tie=False):
        """x beat y, or they tied."""
        R, W, T = q
        both = ([0] + [3] * (self.div[x] == self.div[y]) + [6] * (self.conf[x] == self.conf[y]))
        for o in both:
            R[x][o + (2 if tie else 0)] += 1
            R[y][o + (2 if tie else 1)] += 1
        if tie:
            T[x][y] += 1
            T[y][x] += 1
        else:
            W[x][y] += 1

    def best(self, q, ids, is_div, rnd):
        """The team that wins a tie: head-to-head, division record, common games, conference record, strength of victory,
        strength of schedule, then a coin flip."""
        R, W, T = q

        def vs(i, others):
            w = l = t = 0
            for o in others:
                if o != i:
                    w += W[i][o]
                    l += W[o][i]
                    t += T[i][o]
            return pct(w, l, t)

        def common(i):
            c = set.intersection(*(self.oppset[j] for j in ids))
            return vs(i, c) if is_div or len(c) >= 4 else 0

        def sov(i):
            c = sum(W[i])
            return sum(w * pct(*R[o][:3]) for o, w in enumerate(W[i]) if w) / c if c else 0

        steps = []
        if is_div or all(b in self.oppset[a] for a in ids for b in ids if a != b):
            steps.append(lambda i: vs(i, ids))
        if is_div:
            steps.append(lambda i: pct(*R[i][3:6]))
        steps += [common, lambda i: pct(*R[i][6:9]), sov, lambda i: sum(pct(*R[o][:3]) for o in self.opp[i]) / len(self.opp[i]), lambda i: rnd.random()]
        for f in steps:
            v = [f(i) for i in ids]
            top = max(v)
            nxt = [i for i, x in zip(ids, v) if x >= top - 1e-9]
            if len(nxt) == 1:
                return nxt[0]
            if len(nxt) < len(ids):
                return self.best(q, nxt, is_div, rnd)
        return ids[0]

    def rank(self, q, ids, is_div, rnd, k):
        out, left = [], list(ids)
        p = {i: pct(*q[0][i][:3]) for i in ids}
        while left and len(out) < k:
            top = max(p[i] for i in left)
            tied = [i for i in left if p[i] >= top - 1e-9]
            if not is_div and len(tied) > 1:  # wild card: only the best team from each division first
                by = {}
                for i in tied:
                    by.setdefault(self.div[i], []).append(i)
                tied = [self.best(q, g, True, rnd) if len(g) > 1 else g[0] for g in by.values()]
            pick = self.best(q, tied, is_div, rnd) if len(tied) > 1 else tied[0]
            out.append(pick)
            left.remove(pick)
        return out

    def field(self, q, wild, rnd):
        """Every playoff team: the division winners and the wild cards."""
        out = []
        for c in ("AFC", "NFC"):
            ids = [i for i in range(self.n) if self.conf[i] == c]
            win = [self.rank(q, [i for i in ids if self.div[i] == d], True, rnd, 1)[0] for d in sorted({self.div[i] for i in ids})]
            out += win + self.rank(q, [i for i in ids if i not in win], False, rnd, wild)
        return out


def odds(year, teams, games, weekly, made):
    """{team: [% before week 1, % after week 1, ...]}. weekly: ratings going into each week; made: the real playoff teams."""
    S = Season(teams, games)
    wild = 3 if year >= 2020 or year < 2002 else 2
    rnd = random.Random(year)
    last = max(g[0] for g in S.games)
    out = [[] for _ in S.ids]
    for wk in range(last):
        rt = weekly[str(wk + 1)]
        base, left = S.blank(), []
        for w, h, a, hs, as_ in S.games:
            if w <= wk:
                S.add(base, *((h, a) if hs >= as_ else (a, h)), hs == as_)
            else:
                d = rt.get(S.ids[h], 0) - rt.get(S.ids[a], 0) + HFA
                left.append((h, a, 0.5 * (1 + math.erf(d / SPREAD / math.sqrt(2)))))
        got = [0] * S.n
        for _ in range(RUNS):
            q = tuple([r[:] for r in m] for m in base)
            for h, a, p in left:
                S.add(q, h, a) if rnd.random() < p else S.add(q, a, h)
            for i in S.field(q, wild, rnd):
                got[i] += 1
        for i, x in enumerate(got):
            out[i].append(round(x / RUNS * 100, 1))
    return {t: [int(x) if x == int(x) else x for x in v] + [100 if t in made else 0] for t, v in zip(S.ids, out)}
