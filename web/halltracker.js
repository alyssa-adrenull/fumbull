/* Hall of Fame tracker (#halltracker, #halltracker?p=<id>): active players next to the Hall of Famers at their position when
   they were the same age. Also a card on player and career pages.
   Data: data/halltracker.json (scripts/build_halltracker.py, which explains the score and the chances). */
{
const F = window.Fumbull, { esc, n0 } = F;
let H = null, busy = null;
const load = () => busy ||= F.getJSON('halltracker.json').then(d => { H = d || { a: [], h: [], stats: {}, n: {}, thru: 0 };
  H.by = new Map(H.a.map(r => [r[0], r])); H.hall = {}; for (const r of H.h) (H.hall[r[2]] ||= []).push(r); });
const NAME = { QB: 'quarterbacks', RB: 'running backs', WR: 'wide receivers', TE: 'tight ends', OL: 'offensive linemen', DL: 'defensive linemen', LB: 'linebackers', DB: 'defensive backs' };
const FROM = { QB: 1978, RB: 1978, WR: 1978, TE: 1978, OL: 1975, DL: 1993, LB: 1993, DB: 1993 }; // START in build_halltracker.py
const SL = { passing_yards: 'Pass yds', passing_tds: 'Pass TD', rushing_yards: 'Rush yds', tds: 'TD', receptions: 'Catches', receiving_yards: 'Rec yds', receiving_tds: 'Rec TD', def_sacks: 'Sacks', def_interceptions: 'INT' };
const ui = { pos: 'ALL', q: '', sort: 'pace', dir: -1 };
const q = () => new URLSearchParams(location.hash.split('?')[1] || '');
// few careers ever score high enough to test a chance near 100%, so it never claims more than 97%
const pc = x => x < 0.01 ? '<1%' : x > 0.97 ? '97%+' : Math.round(x * 100) + '%';
// a track is [first age, scores, first teams, second teams, Pro Bowls, stats], running totals by age; totals stay put after the last season
const ageOf = t => t[0] + t[1].length - 1, at = (t, a) => Math.min(a, ageOf(t)) - t[0];
const pick = (t, k, a) => { const i = at(t, a); return i < 0 ? 0 : t[k][i]; };
const quant = (l, p) => { const s = [...l].sort((a, b) => a - b), i = (s.length - 1) * p, k = Math.floor(i); return s.length ? s[k] + ((s[k + 1] ?? s[k]) - s[k]) * (i - k) : 0; };
const middle = (g, a) => quant((H.hall[g] || []).map(r => pick(r[6], 1, a)), 0.5);
const page = (r, i) => r[i] ? `#${F.D?.P?.[r[0]] ? 'p' : 'c'}-${esc(r[0])}` : '';
const hero = (h1, text, more = '', back = ['history', 'History']) => `<section class="hero ink"><div class="wrap"><a class="crumb" href="#${back[0]}">← ${back[1]}</a><h1>${h1}</h1><p>${text}</p>${more}</div></section>`;
const METHOD = '<a href="/how-it-works/#history-and-draft-charts">How it works</a>';

function list() {
  const all = H.a.map((r, i) => ({ r, i, t: r[8], a: ageOf(r[8]) })).filter(x => (ui.pos === 'ALL' || x.r[2] === ui.pos) && (!ui.q || x.r[1].toLowerCase().includes(ui.q.trim().toLowerCase())));
  const last = (x, k) => x.t[k].at(-1);
  const val = { name: x => x.r[1], age: x => x.a, pace: x => x.r[6], now: x => x.r[7], ap: x => last(x, 2), ap2: x => last(x, 3), pb: x => last(x, 4), score: x => last(x, 1), mid: x => last(x, 1) - middle(x.r[2], x.a) }[ui.sort];
  all.sort((x, y) => (ui.sort === 'name' ? val(y).localeCompare(val(x)) : val(x) - val(y)) * ui.dir || x.i - y.i);
  const th = (k, l, tip = '', c = '') => `<th${c}><button class="tdsort${ui.sort === k ? ' on' + (ui.dir > 0 ? ' up' : '') : ''}" data-hts="${k}"${tip ? ` data-tip="${esc(tip)}"` : ''}>${l}</button></th>`;
  return hero('Hall of Fame tracker', `Who's on a Hall of Fame pace? Every active player's career through the ${H.thru} season, next to the Hall of Famers at the same position when they were the same age.`, '<div class="acts mt"><a class="btn" href="#hof"><span class="bi" aria-hidden="true">🏛️</span>Hall of Fame members</a></div>')
    + `<section class="sec"><div class="wrap"><div class="controls"><label class="small">Search <input type="search" data-htq placeholder="Any name" value="${esc(ui.q)}" autocomplete="off"></label></div>
    <div class="controls">${F.seg('htpos', [['ALL', 'Every position'], ...Object.entries(NAME).map(([k, l]) => [k, l[0].toUpperCase() + l.slice(1)])], ui.pos, 'Position')}</div>
    <div class="stack"><div class="card flush scroll"><h2>${ui.pos === 'ALL' ? 'Active players' : `Active ${NAME[ui.pos]}`}</h2><table class="tdt"><thead><tr><th>#</th>${th('name', 'Player', '', ' class="l stk"')}<th class="l">Pos</th><th class="l">Team</th>${th('age', 'Age', `On September 1, ${H.thru}`)}${th('pace', 'On pace', 'How often a career like this at the same age ended in the Hall of Fame')}${th('now', 'If retired', 'The same chance if they never played again')}${th('ap', '1st team', 'First-team All-Pro')}${th('ap2', '2nd team', 'Second-team All-Pro')}${th('pb', 'Pro Bowls')}${th('score', 'Score', 'Points for every season, added up')}${th('mid', 'vs. Hall', 'Score against the middle Hall of Famer at the position at the same age')}</tr></thead><tbody>
    ${all.map((x, i) => { const d = Math.round(last(x, 1) - middle(x.r[2], x.a)); return `<tr><td>${i + 1}</td><td class="l stk"><a href="#halltracker?p=${esc(x.r[0])}">${F.nm(x.r[1])}</a></td><td class="l">${esc(x.r[3])}</td><td class="l">${F.tmb(x.r[4], 1)}</td><td>${x.a}</td><td><b>${pc(x.r[6])}</b></td><td>${pc(x.r[7])}</td><td>${last(x, 2)}</td><td>${last(x, 3)}</td><td>${last(x, 4)}</td><td>${last(x, 1)}</td><td><span class="${d > 0 ? 'good' : d < 0 ? 'bad' : ''}">${F.sgn(d, 0)}</span></td></tr>`; }).join('') || '<tr><td colspan="12" class="empty">No active player here has a 1% chance yet.</td></tr>'}</tbody></table>
    <p class="note">Players under 1% both ways aren't listed, and rookies join after their first season. Honors and stats count through ${H.thru}: ${F.D?.meta.season > H.thru ? `the ${F.D.meta.season} season is added once it's over and its All-Pro teams are out. ` : ''}Kickers, punters, fullbacks, and return specialists are left out, because too few have made it to compare with. This is Fumbull's own estimate, not a prediction from the Hall of Fame's voters. ${METHOD}.</p></div></div></div></section>`;
}

function detail(r) {
  const [id, name, g, pos, team, , pace, now, t] = r, a = ageOf(t), hall = H.hall[g] || [], nm = esc(name), st = H.stats[g], [n, made] = H.n[g];
  const end = Math.max(a, ...hall.map(x => ageOf(x[6]))), start = Math.min(t[0], ...hall.map(x => x[6][0])), X = Array.from({ length: end - start + 1 }, (_, i) => start + i);
  const score = t[1].at(-1), mid = Math.round(middle(g, a)), few = hall.length < 5;
  const series = [{ name, vals: X.map(x => x < t[0] || x > a ? null : pick(t, 1, x)) }, { name: 'Middle Hall of Famer', vals: X.map(x => middle(g, x)) }];
  if (!few) series.push({ name: 'Lowest quarter', vals: X.map(x => quant(hall.map(h => pick(h[6], 1, x)), 0.25)) });
  const rows = [...hall.map(h => ({ h, t: h[6] })), { me: 1, t }].sort((x, y) => pick(y.t, 1, a) - pick(x.t, 1, a) || (y.me || 0) - (x.me || 0));
  const place = rows.findIndex(x => x.me) + 1, P = page(r, 5);
  const statCells = x => st.map((_, i) => { const v = at(x.t, a) < 0 ? 0 : x.t[5][at(x.t, a)][i]; return `<td>${v == null ? '–' : Number.isInteger(v) ? n0(v) : F.f1(v)}</td>`; }).join('');
  const cnt = (k, one, many) => { const v = t[k].at(-1); return v ? `${v} ${v === 1 ? one : many}` : ''; };
  const hon = [cnt(2, 'first-team All-Pro', 'first-team All-Pros'), cnt(3, 'second team', 'second teams'), cnt(4, 'Pro Bowl', 'Pro Bowls')].filter(Boolean);
  return hero(`${nm}'s Hall of Fame pace`, `${nm} (${esc(pos)}, ${esc(team)}) through age ${a}, the ${H.thru} season, next to the ${hall.length} Hall of Fame ${NAME[g]} who started in ${FROM[g]} or later.`,
    `<div class="acts mt">${P ? `<a class="btn" href="${P}">Player page</a>` : ''}${P ? `<a class="btn" href="#careers?a=${esc(id)}">Compare careers</a>` : ''}</div><div class="figs">
      <div class="fig"><b>${pc(pace)}</b><span>On pace</span><small>careers like this at ${a} that made it</small></div><div class="fig"><b>${pc(now)}</b><span>If retired today</span><small>with no more seasons</small></div>
      <div class="fig"><b>${score}</b><span>Score through age ${a}</span><small>${mid} for the middle Hall of Famer</small></div><div class="fig"><b>${t[2].at(-1)}</b><span>First-team All-Pros</span><small>${t[4].at(-1)} Pro Bowl${t[4].at(-1) === 1 ? '' : 's'}</small></div></div>`, ['halltracker', 'Hall of Fame tracker'])
  + `<section class="sec"><div class="wrap stack">
    <div class="card"><h2>Career score by age</h2>${F.lineChart({ aria: `${name}'s career score by age next to Hall of Fame ${NAME[g]}`, xName: 'Age', x: X.map(String), tipX: i => `Age ${X[i]}`, zero: true, none: 'not yet', fmt: v => n0(v), series })}
      <p class="note">${hon.length ? `${nm} has ${F.and ? F.and(hon) : hon.length > 2 ? `${hon.slice(0, -1).join(', ')}, and ${hon.at(-1)}` : hon.join(' and ')}. ` : ''}Each season adds ${g === 'OL' ? 'points for honors only, since linemen have no stats' : 'up to 20 points for production against the best at the position that year, plus honors'}: ${H.w[0]} for first-team All-Pro, ${H.w[1]} for second team, and ${H.w[2]} for a Pro Bowl${g === 'WR' || g === 'RB' ? ' (honors for returning kicks don\'t count)' : ''}. A Hall of Famer's line stays level after the last season.${few ? '' : ' A quarter of them were below the lowest quarter line at that age.'}</p></div>
    <div class="card flush scroll"><h2>Hall of Fame ${NAME[g]} at age ${a}</h2><table><thead><tr><th>#</th><th class="l stk">Player</th><th>Class</th><th>Score</th><th>1st team</th><th>2nd team</th><th>Pro Bowls</th>${st.map(k => `<th>${SL[k]}</th>`).join('')}<th>Final score</th></tr></thead><tbody>
      ${rows.map((x, i) => { const w = x.h, l = w && page(w, 5), y = k => pick(x.t, k, a); return `<tr class="${x.me ? 'me' : ''}"><td>${i + 1}</td><td class="l stk">${x.me ? `<b>${F.nm(name)}</b>` : l ? `<a href="${l}">${F.nm(w[1])}</a>` : F.nm(w[1])}</td><td>${x.me ? '–' : w[4] || '–'}</td><td><b>${y(1)}</b></td><td>${y(2)}</td><td>${y(3)}</td><td>${y(4)}</td>${statCells(x)}<td>${x.me ? '–' : x.t[1].at(-1)}</td></tr>`; }).join('')}</tbody></table>
      <p class="note">Career totals through age ${a}, regular season, by age on September 1. ${nm} would be number ${place} of ${rows.length}. The chances come from ${n0(n)} ${NAME[g]} whose careers are over, ${made} of them in the Hall of Fame${made < 8 ? ', so read them loosely' : ''}. A dash means part of that player's stats are missing. ${METHOD}.</p></div>
  </div></section>`;
}
function view() {
  if (!H.a.length) return hero('Hall of Fame tracker', 'Active players next to Hall of Famers at the same age.') + `<section class="sec"><div class="wrap">${F.empty('Couldn\'t load the tracker', 'Check your connection and try again.')}</div></section>`;
  const id = q().get('p'); if (!id) return list();
  const r = H.by.get(id); if (r) return detail(r);
  return hero('Hall of Fame tracker', 'Active players next to Hall of Famers at the same age.', '', ['halltracker', 'Hall of Fame tracker']) + `<section class="sec"><div class="wrap">${F.empty('Not on the tracker', 'It lists active players with at least a 1% chance. Rookies join after their first season, and kickers, punters, fullbacks, and return specialists are left out.')}</div></section>`;
}
F.pages.push({ id: 'halltracker', match: h => h === 'halltracker' || h.startsWith('halltracker?'), nav: 'history', need: () => H ? null : load(), view });

function card(id) {
  if (!H) { load().then(() => { if (/^#[pc]-/.test(location.hash) && location.hash.slice(3).split('?')[0] === id) F.reroute(); }); return ''; }
  const r = H.by.get(id); if (!r) return '';
  const t = r[8], a = ageOf(t), one = n => n === 1 ? '' : 's';
  return `<div class="card"><div class="head"><h2>Hall of Fame pace</h2><a class="small" href="#halltracker?p=${esc(id)}">Next to Hall of Famers</a></div><div class="kv">
    <div><span>On pace</span><b>${pc(r[6])}</b><small>careers like this at ${a} that made it</small></div><div><span>If retired today</span><b>${pc(r[7])}</b><small>with no more seasons</small></div>
    <div><span>Career score</span><b>${t[1].at(-1)}</b><small>${Math.round(middle(r[2], a))} for the middle Hall of Famer at ${a}</small></div><div><span>First-team All-Pros</span><b>${t[2].at(-1)}</b><small>${t[4].at(-1)} Pro Bowl${one(t[4].at(-1))}</small></div></div>
    <p class="note">Through the ${H.thru} season, against Hall of Fame ${NAME[r[2]]} at the same age.</p></div>`;
}
(F.slots.player ||= []).push(p => card(p.id));
(F.slots.career ||= []).push(id => card(id));

document.addEventListener('click', e => {
  const b = e.target.closest('[data-htpos],[data-hts]'); if (!b) return;
  if (b.dataset.htpos) ui.pos = b.dataset.htpos;
  else { const k = b.dataset.hts; ui.dir = ui.sort === k ? -ui.dir : -1; ui.sort = k; }
  F.route(true);
});
document.addEventListener('input', e => { if (e.target.dataset?.htq === undefined) return; const p = e.target.selectionStart; ui.q = e.target.value; F.route(true);
  const i = document.querySelector('[data-htq]'); if (i) { i.focus({ preventScroll: true }); try { i.setSelectionRange(p, p); } catch {} } });
F.search.push(s => /hall|fame|canton|hof\b/.test(s) ? [{ href: '#halltracker', l: 'Hall of Fame tracker', s: 'Active players next to Hall of Famers at the same age' }] : []);
}
