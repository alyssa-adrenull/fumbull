/* Playoff clinch tracker (#clinch): for this week's games, what each contender needs to clinch a playoff
   spot, its division, or the No. 1 seed ("clinches with a win plus a DAL loss"), and what would knock it out.

   How: for each team, the rest of the season is played out V times in two stress tests. For clinching, the
   team loses every game after this week; for elimination, it wins every game after this week. All other
   games (and the team's own game this week) are coin flips, so unlikely paths get explored, not just likely
   ones. Each run is seeded with the playoff simulator's tiebreakers (app.js poSeed, simplified NFL rules).
   A scenario is a set of up to three of this week's results after which the team got in (or was out) in
   every one of the runs that had those results. It's a strong simulation, not a proof: very rare
   tiebreaker paths can be missed, and ties aren't modelled. Results are kept per data build in
   localStorage (fumbull.clinch) so a revisit is instant. */
{
const F = window.Fumbull, esc = (...a) => F.esc(...a);
const V = 2000, MIN = 40, EXP = 8, GOALS = [['top', 'the No. 1 seed'], ['div', 'the division'], ['po', 'a playoff spot']];
let R = null, busy = false, key = '', prog = 0;

const pop = a => { let c = 0; for (let x of a) { x -= (x >>> 1) & 0x55555555; x = (x & 0x33333333) + ((x >>> 2) & 0x33333333); c += (((x + (x >>> 4)) & 0x0F0F0F0F) * 0x01010101) >>> 24; } return c; };
const and = (a, b) => { const o = new Uint32Array(a.length); for (let i = 0; i < a.length; i++) o[i] = a[i] & b[i]; return o; };
const hits = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] & b[i]) return true; return false; };
const not = (a, n) => { const o = new Uint32Array(a.length); for (let i = 0; i < a.length; i++) o[i] = ~a[i]; if (n % 32) o[o.length - 1] &= (1 << (n % 32)) - 1; return o; };

// One stress test for team t: its games after this week forced to `win` (true/false), everything else a coin flip.
function batch(ctx, t, win) {
  const { K, S, ix, left, base, W, wk, rnd } = ctx, words = Math.ceil(V / 32), ti = ix[t];
  const home = W.map(() => new Uint32Array(words)), IN = { po: new Uint32Array(words), div: new Uint32Array(words), top: new Uint32Array(words) };
  for (let i = 0; i < V; i++) {
    const res = left.map(g => { const mine = g.wk > wk && (g.h === t || g.a === t), hw = mine ? (g.h === t) === win : rnd() < 0.5; return hw ? [ix[g.h], ix[g.a]] : [ix[g.a], ix[g.h]]; });
    const w = i >>> 5, b = 1 << (i & 31);
    W.forEach(([g, k], j) => { if (res[k][0] === ix[g.h]) home[j][w] |= b; });
    const seeds = K.seed(S, K.records(S, res, base), rnd)[S.conf[ti]], r = seeds.indexOf(t);
    if (r >= 0 && r < 7) IN.po[w] |= b; if (r >= 0 && r < 4) IN.div[w] |= b; if (r === 0) IN.top[w] |= b;
  }
  return { home, away: home.map(h => not(h, V)), IN };
}

// Up to three of this week's results that settle a goal for team t in every run of batch B that had them.
function scenarios(ctx, B, t, goal, want) {
  const { W, S } = ctx, conf = S.conf[S.ix[t]];
  const bad = want ? not(B.IN[goal], V) : B.IN[goal]; // runs that would break the claim
  const lits = [];
  W.forEach(([g], j) => {
    if (S.conf[S.ix[g.h]] !== conf && S.conf[S.ix[g.a]] !== conf) return;
    lits.push({ j, win: g.h, lose: g.a, b: B.home[j] }, { j, win: g.a, lose: g.h, b: B.away[j] });
  });
  // A result set only counts if, were it irrelevant, we'd have expected at least EXP breaking runs among
  // the runs that had it: so a long shot that rarely gets in isn't "eliminated" by a quirk of sampling.
  // Checked against each smaller set too (the same results minus one), so every result in a scenario matters.
  const out = [], sub = (a, b) => a.every(x => b.includes(x)), all = new Uint32Array(Math.ceil(V / 32)).fill(0xFFFFFFFF);
  const conj = c => c.reduce((m, l) => and(m, l.b), all), rate = m => { const n = pop(m); return n ? pop(and(m, bad)) / n : 0; };
  const tryC = c => {
    if (out.some(o => sub(o, c))) return;
    const m = conj(c), n = pop(m);
    if (n < MIN || hits(m, bad)) return;
    const parents = c.length === 1 ? [all.slice(0, Math.ceil(V / 32))] : c.map((_, k) => conj(c.filter((__, j) => j !== k)));
    if (parents.every(pm => n * rate(pm) >= EXP)) out.push(c);
  };
  for (let a = 0; a < lits.length; a++) tryC([lits[a]]);
  for (let a = 0; a < lits.length; a++) for (let b = a + 1; b < lits.length; b++) if (lits[a].j !== lits[b].j) tryC([lits[a], lits[b]]);
  for (let a = 0; a < lits.length && out.length < 8; a++) for (let b = a + 1; b < lits.length; b++) for (let c = b + 1; c < lits.length; c++)
    if (new Set([lits[a].j, lits[b].j, lits[c].j]).size === 3) tryC([lits[a], lits[b], lits[c]]);
  const own = l => l.win === t || l.lose === t;
  return out.sort((x, y) => x.length - y.length || own(y[0]) - own(x[0])).slice(0, 4).map(c => c.sort((x, y) => own(y) - own(x)).map(l =>
    l.win === t ? 'a win' : l.lose === t ? 'a loss' : S.conf[S.ix[l.lose]] === conf ? `${l.lose} loss` : `${l.win} win`).join(' + '));
}

function compute(done) {
  const K = F.poKit, games = K.games(), S = K.setup(games), ix = S.ix;
  const played = games.filter(g => g.done).map(g => g.hs === g.as ? [ix[g.h], ix[g.a], true] : g.hs > g.as ? [ix[g.h], ix[g.a]] : [ix[g.a], ix[g.h]]);
  const left = games.filter(g => !g.done), base = K.records(S, played);
  if (!left.length) { R = { over: true }; return done(); }
  const wk = Math.min(...left.map(g => g.wk)), W = left.map((g, k) => [g, k]).filter(([g]) => g.wk === wk);
  let s = 777; const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
  const ctx = { K, S, ix, left, base, W, wk, rnd }, teams = S.ids.slice(), rows = {};
  let i = 0;
  const step = () => {
    const t = teams[i];
    const lo = batch(ctx, t, false), hi = batch(ctx, t, true), all = (B, g) => pop(B.IN[g]) === V, none = (B, g) => pop(B.IN[g]) === 0;
    let st = null;
    if (all(lo, 'top')) st = ['good', 'Clinched No. 1 seed']; else if (all(lo, 'div')) st = ['good', 'Clinched division']; else if (all(lo, 'po')) st = ['good', 'Clinched playoff spot'];
    else if (none(hi, 'po')) st = ['out', 'Eliminated'];
    const lines = [];
    if (!st || st[0] === 'good') for (const [g, label] of GOALS) {
      if (all(lo, g) || none(hi, g)) continue; // already clinched, or out of reach
      const sc = scenarios(ctx, lo, t, g, true);
      if (sc.length) lines.push(['c', label, sc]);
    }
    if (!st) { const ko = scenarios(ctx, hi, t, 'po', false); if (ko.length) lines.push(['e', '', ko]); }
    rows[t] = { st, lines };
    prog = ++i / teams.length;
    if (location.hash.startsWith('#clinch')) { const el = document.querySelector('[data-clprog]'); if (el) el.textContent = Math.round(prog * 100) + '%'; }
    if (i < teams.length) return setTimeout(step, 0);
    R = { wk, W: W.map(([g]) => [g.a, g.h]), rows }; done();
  };
  step();
}
function confCard(c) {
  const D = F.D, P = F.poRun(), ids = D.teams.filter(t => t.conf === c).map(t => t.id).sort((a, b) => P.C[b].po - P.C[a].po || P.C[b].div - P.C[a].div || P.C[b].w - P.C[a].w);
  const live = ids.map(id => ({ id, ...R.rows[id] })).filter(r => r.lines.length || r.st);
  const line = ([k, label, sc]) => k === 'c' ? `<li><b>Clinches ${label}</b> with ${sc.map(esc).join('; <i>or</i> ')}</li>` : `<li class="bad"><b>Eliminated</b> with ${sc.map(esc).join('; <i>or</i> ')}</li>`;
  return `<div class="card flush scroll"><h2>${c}</h2><table class="cl-t"><thead><tr><th class="l stk">Team</th><th class="l">Status</th><th class="l">Week ${R.wk} scenarios</th></tr></thead><tbody>${live.map(r => `<tr><td class="l stk"><a href="#t-${esc(r.id)}">${F.tmb(r.id)}${esc(D.T[r.id].name)}</a> <span class="mute small">${F.rec(D.T[r.id])}</span></td><td class="l">${r.st ? `<span class="pill ${r.st[0]}">${esc(r.st[1])}</span>` : '<span class="mute small">Alive</span>'}</td><td class="l wrapc">${r.lines.length ? `<ul class="cl-l">${r.lines.map(line).join('')}</ul>` : '<span class="mute small">Nothing to clinch or lose this week</span>'}</td></tr>`).join('')}</tbody></table></div>`;
}
function view() {
  const D = F.D, k = D.meta.built + '|' + D.meta.lastWeek + '|' + JSON.stringify(D.teams.map(t => t.w + t.l + t.t));
  const hero = `<section class="hero ink"><div class="wrap"><a class="crumb" href="#playoffs">← Playoff picture</a><h1>Playoff clinch tracker</h1><p>What each team needs this week to clinch a playoff spot, its division, or the No. 1 seed, and what would knock it out. "+" means all of those results; "or" separates different ways.</p></div></section>`;
  if (!R && !busy) { const c = F.store.get('clinch', null); if (c?.k === k) { R = c.R; key = k; } }
  if (R && R.over) return `${hero}<section class="sec"><div class="wrap">${F.empty('The regular season is over', 'Every playoff spot is settled. See the bracket on the Playoff picture page.', '<a class="btn" href="#playoffs">Playoff picture</a>')}</div></section>`;
  if (!R || key !== k) {
    if (!busy) { busy = true; key = k; R = null; prog = 0; setTimeout(() => compute(() => { busy = false; F.store.set('clinch', { k, R }); if (location.hash.startsWith('#clinch')) F.route(true); }), 30); }
    return `${hero}<div class="wrap loading" role="status"><span class="spin" aria-hidden="true"></span>Stress-testing every team's path to the playoffs… <b data-clprog>${Math.round(prog * 100)}%</b></div>`;
  }
  const games = R.W.map(([a, h]) => `${esc(a)} at ${esc(h)}`).join(', ');
  return `${hero}<section class="sec"><div class="wrap stack">${confCard('AFC')}${confCard('NFC')}
    <p class="note">Week ${R.wk} games still to play: ${games}. Teams with nothing to clinch or lose this week are left out. How it works: for every team, the rest of the season is played out ${(2 * V).toLocaleString()} times as coin flips, once with the team losing every game after this week (to test clinching) and once with it winning every game after this week (to test elimination), using the NFL tiebreakers in simplified form (head-to-head, division, common games, conference, strength of victory, and schedule). A scenario is listed when the team got in (or was out) in every simulated finish with those results, and there were enough of them to rule out luck. That's very reliable but not a mathematical proof: a rare tiebreaker path can slip through, and ties aren't modelled. The NFL publishes the official scenarios each week. Odds are on the <a href="#playoffs">Playoff picture</a>.</p></div></section>`;
}
(F.slots.playoffsTop ||= []).unshift(() => `<section class="sec"><div class="wrap"><p><a class="btn" href="#clinch"><span class="bi" aria-hidden="true">🔒</span>Clinch scenarios for this week</a></p></div></section>`);
F.pages.push({ id: 'clinch', match: h => h === 'clinch', nav: 'teams', need: () => F.PR ? null : F.prLoad(), view });
F.search.push(q => /clinch|scenario|magic number|eliminat/.test(q) ? [{ href: '#clinch', l: 'Playoff clinch tracker', s: 'What each team needs this week' }] : []);
}
