/* Special teams (#special, #special-<team>): kicking, punting, returns, coverage, and blocked kicks for every team since 1999,
   valued in points above an average team that season. ?y=<year> picks a past season, ?v=<view> the kind of play.
   Also a card on team pages (this season and past ones). Data: data/special/<year>.json and index.json from
   scripts/build_special.py, where every row format and the value formula are explained. */
{
const F = window.Fumbull, { esc } = F;
const Y = {}, busy = {};
let IX = null, ixBusy = null;
const loadIx = () => ixBusy ||= F.getJSON('special/index.json').then(d => { IX = d || { seasons: [], t: {} }; });
const named = (keys, row) => Object.fromEntries(keys.map((k, i) => [k, row[i]]));
const loadY = y => busy[y] ||= F.getJSON(`special/${y}.json`).then(d => {
  if (!d) { Y[y] = null; return; }
  const t = Object.fromEntries(Object.entries(d.t).map(([id, r]) => { const o = named(d.team, r); return [id, { id, ...o, tot: PARTS.reduce((s, p) => s + o['v_' + p[0]], 0) }]; }));
  Y[y] = { y, wk: d.wk, xp: d.xp, t, k: d.k.map(r => named(d.kicker, r)), p: d.p.map(r => named(d.punter, r)), r: d.r.map(r => named(d.returner, r)), big: d.big.map(r => named(d.play, r)) };
  const lg = {}; for (const o of Object.values(t)) for (const [k, v] of Object.entries(o)) if (typeof v === 'number') lg[k] = (lg[k] || 0) + v;
  Y[y].lg = lg;
});
const PARTS = [['fg', 'Field goals', 'Points above what an average kicker makes from the same distances'], ['xp', 'Extra points', 'Points above the league make rate'], ['pu', 'Punts', 'The punter and the coverage team'],
  ['pr', 'Punt returns', ''], ['ko', 'Kickoffs', 'The kicker and the coverage team'], ['kr', 'Kick returns', ''], ['bl', 'Blocks', 'Field goals and extra points they blocked, against the average team. Blocked punts count under punt returns']];
const DIST = ['Under 30', '30 to 39', '40 to 49', '50 to 59', '60 or more'];
const VIEWS = [['all', 'Overall value'], ['fg', 'Field goals'], ['punt', 'Punting'], ['ret', 'Returns and kickoffs'], ['block', 'Blocked kicks and TDs']];
const KIND = { PR: 'punt return', KR: 'kick return', BP: 'blocked punt', BF: 'blocked field goal', BX: 'blocked extra point', FG: 'missed field goal return', OT: 'fumble return on a kick' };
const S = { sort: '', dir: -1, more: false };

const sgn = x => F.sgn(x, 1), P = (a, b, d = 0) => b ? (a / b * 100).toFixed(d) + '%' : '–', A = (a, b, d = 1) => b ? (a / b).toFixed(d) : '–';
const sumK = (o, k) => [0, 1, 2, 3, 4].reduce((s, i) => s + o[k + i], 0);
const made = o => sumK(o, 'm'), tried = o => sumK(o, 'a');
const gross = o => o.pn - o.xpu; // punts that got off
const name = id => F.D.T[id]?.name || id;
const plink = o => o.id && (F.D.P[o.id] || o.page) ? `<a href="#${F.D.P[o.id] ? 'p' : 'c'}-${esc(o.id)}">${F.nm(o.name)}</a>` : esc(o.name || '');
const tone = v => v >= 0.05 ? 'good' : v <= -0.05 ? 'bad' : '';
const tint = (v, max) => { const a = Math.min(1, Math.abs(v) / max) * 42; return a < 4 ? '' : ` data-s="background-color:color-mix(in srgb, var(${v > 0 ? '--c0' : '--c1'}) ${a.toFixed(0)}%, transparent)"`; };
const rankOf = (d, id, val, low) => { const x = val(d.t[id]); return 1 + Object.values(d.t).filter(o => low ? val(o) < x : val(o) > x).length; };
const q = () => new URLSearchParams(location.hash.split('?')[1] || '');
const page = () => location.hash.slice(1).split('?')[0];
const yearOf = () => { const y = +q().get('y'); return IX?.seasons.includes(y) ? y : IX?.seasons[0]; };
const href = (id, y) => `#special${id ? '-' + id : ''}${y && y !== IX?.seasons[0] ? '?y=' + y : ''}`;
function setQ(o) {
  const p = q();
  for (const [k, v] of Object.entries(o)) v ? p.set(k, v) : p.delete(k);
  history.replaceState(null, '', '#' + page() + (p.toString() ? '?' + p : ''));
  F.route(true);
}
const select = (key, label, opts, cur) => `<label class="small">${label} <select data-spsel="${key}">${opts.map(([v, l]) => `<option value="${esc(v)}"${String(v) === String(cur) ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
const controls = (y, v, t) => `<div class="controls">${select('y', 'Season', IX.seasons.map(x => [x, x]), y)}${t === undefined ? select('v', 'Show', VIEWS, v) : ''}${select('t', 'Team', [['', 'Every team'], ...F.D.teams.map(x => [x.id, x.name]).sort((a, b) => a[1].localeCompare(b[1]))], t || '')}</div>`;
const span = d => d.y === F.D.meta.season ? `${d.y}, through week ${d.wk}` : `${d.y}`;

// Each view's columns: [key, header, value to sort by, what to show, tooltip, 1 if lower is better]
const pctCol = (k, l, a, b, tip, d = 0, low) => [k, l, o => b(o) ? a(o) / b(o) : null, o => P(a(o), b(o), d), tip, low];
const avgCol = (k, l, a, b, tip, low) => [k, l, o => b(o) ? a(o) / b(o) : null, o => A(a(o), b(o)), tip, low];
const numCol = (k, l, f, tip, low) => [k, l, f, o => f(o), tip, low];
const valCol = (k, l, tip) => ['v_' + k, l, o => o['v_' + k], o => sgn(o['v_' + k]), tip];
const COLS = {
  all: [['tot', 'Total', o => o.tot, o => `<b>${sgn(o.tot)}</b>`, 'Points above an average team, every part added up'], ...PARTS.map(p => valCol(...p))],
  fg: [valCol('fg', 'Points added', PARTS[0][2]), pctCol('fgp', 'FG %', made, tried, 'Field goals made', 1), ['fgm', 'Made', made, o => `${made(o)} of ${tried(o)}`, 'Field goals made and tried'],
    ...DIST.map((l, i) => ['d' + i, l, o => o['a' + i] ? o['m' + i] / o['a' + i] + o['a' + i] / 1e4 : null, o => o['a' + i] ? `${o['m' + i]} of ${o['a' + i]}` : '–', `Field goals from ${l.toLowerCase()} yards`]), numCol('fgl', 'Longest', o => o.fgl, 'Longest field goal made'), ['xpp', 'Extra points', o => o.xpa ? o.xpm / o.xpa : null, o => `${o.xpm} of ${o.xpa}`, 'Extra points made and tried']],
  punt: [valCol('pu', 'Points added', PARTS[2][2]), numCol('pn', 'Punts', o => o.pn), avgCol('gr', 'Average', o => o.py, gross, 'Yards per punt, leaving out blocked ones'), avgCol('net', 'Net', o => o.pnet, o => o.pn, 'Yards per punt after the return, with 20 yards off for a touchback. Blocked punts count as zero'),
    pctCol('p20', 'Inside 20', o => o.p20, o => o.pn, 'Punts that pinned the other team inside its 20'), numCol('ptb', 'Touchbacks', o => o.ptb, '', 1), avgCol('ra', 'Return average', o => o.pry_a, o => o.prr, 'Yards allowed per punt return', 1), numCol('rt', 'Return TDs', o => o.prt_a, 'Punt return touchdowns allowed', 1), numCol('xpu', 'Blocked', o => o.xpu, 'Punts they had blocked', 1)],
  ret: [avgCol('pr', 'Punt return avg', o => o.pry, o => o.prn, 'Yards per punt return'), numCol('prl', 'Longest', o => o.prl, 'Longest punt return'), numCol('prt', 'TD', o => o.prt, 'Punt return touchdowns'), avgCol('kr', 'Kick return avg', o => o.kry, o => o.krn, 'Yards per kickoff return'), numCol('krl', 'Longest', o => o.krl, 'Longest kickoff return'), numCol('krt', 'TD', o => o.krt, 'Kickoff return touchdowns'),
    avgCol('ds', 'Start after a kickoff', o => o.dst, o => o.dsn, 'The average yard line their drives start on after a kickoff'), avgCol('os', 'Opponents start', o => o.ost, o => o.osn, 'The average yard line opponents start on after this team kicks off', 1), avgCol('kra', 'Kick return avg allowed', o => o.kry_a, o => o.krn_a, 'Yards allowed per kickoff return', 1), pctCol('ktb', 'Touchback rate', o => o.ktb, o => o.kn, "Share of this team's kickoffs that were touchbacks")],
  block: [numCol('b', 'Kicks blocked', o => o.bfg + o.bxp + o.bpu, 'Field goals, extra points, and punts they blocked'), numCol('bfg', 'Field goals', o => o.bfg), numCol('bxp', 'Extra points', o => o.bxp), numCol('bpu', 'Punts', o => o.bpu), numCol('x', 'Had blocked', o => o.xfg + o.xxp + o.xpu, 'Their own kicks that were blocked', 1),
    numCol('td', 'TDs scored', o => o.td, 'Touchdowns on returns and blocked kicks'), numCol('tda', 'TDs allowed', o => o.tda, '', 1), ['on', 'Onside kicks', o => o.onr, o => `${o.onr} of ${o.ona}`, 'Onside kicks recovered and tried']]
};
const FIRST = { all: 'tot', fg: 'v_fg', punt: 'v_pu', ret: 'kr', block: 'b' };

function teamTable(d, v) {
  const cols = COLS[v], key = S.sort === 'team' || cols.some(c => c[0] === S.sort) ? S.sort : FIRST[v], col = cols.find(c => c[0] === key), dir = S.dir;
  const rows = Object.values(d.t), val = o => col[2](o);
  rows.sort((a, b) => key === 'team' ? name(a.id).localeCompare(name(b.id)) * -dir : val(a) == null ? 1 : val(b) == null ? -1 : (val(a) - val(b)) * dir || b.tot - a.tot);
  const th = (k, l, tip) => `<th${k === 'team' ? ' class="l stk"' : ''}><button class="tdsort${key === k ? ' on' + (dir > 0 ? ' up' : '') : ''}" data-spsort="${k}"${tip ? ` data-tip="${esc(tip)}"` : ''}>${l}</button></th>`;
  const lgRow = c => c[0] === 'tot' || c[0].startsWith('v_') ? '0.0' : /l$/.test(c[0]) ? Math.max(...rows.map(c[2])) : /^(num|b|bfg|bxp|bpu|x|td|tda|pn|ptb|rt|xpu|prt|krt)$/.test(c[0]) ? (rows.reduce((s, o) => s + c[2](o), 0) / rows.length).toFixed(1) : c[3](d.lg);
  return `<div class="card flush scroll" data-fold="Every team"><h2>${esc(VIEWS.find(x => x[0] === v)[1])}, ${span(d)}</h2><table class="tdt"><thead><tr><th>#</th>${th('team', 'Team')}${cols.map(c => th(c[0], c[1], c[4])).join('')}</tr></thead>
    <tbody>${rows.map((o, i) => `<tr><td>${i + 1}</td><td class="l stk"><a href="${href(o.id, d.y)}">${F.tmb(o.id)}${esc(name(o.id))}</a></td>${cols.map(c => `<td${c[0].startsWith('v_') ? tint(c[2](o), 15) : ''}>${c[3](o)}</td>`).join('')}</tr>`).join('')}
    <tr class="tdlg"><td></td><td class="l stk"><b>${v === 'all' ? 'Average team' : 'League'}</b></td>${cols.map(c => `<td><b>${lgRow(c)}</b></td>`).join('')}</tr></tbody></table>
    <p class="note">${v === 'all' ? 'Points above an average team that season. Teal is better than average, orange is worse. ' : v === 'ret' ? 'Kickoff rules changed in 2024 (returns are far more common now), so compare teams within a season. ' : ''}Regular season only. Click a column to sort, or a team for its page.</p></div>`;
}

const tdT = x => x.team ? `<a href="${href(x.team, yearOf())}">${F.tmb(x.team, 1)}</a>` : '';
const people = (title, rows, heads, cells, note) => rows.length ? `<div class="card flush scroll"><h2>${title}</h2><table><thead><tr><th class="l stk">Player</th><th>Team</th>${heads.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(o => `<tr><td class="l stk">${plink(o)}</td><td>${tdT(o)}</td>${cells(o).map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>${note ? `<p class="note">${note}</p>` : ''}</div>` : '';
const vCell = o => `<b class="${tone(o.v)}">${sgn(o.v)}</b>`;
const kickers = (rows, note) => people('Kickers', rows, ['Points added', 'FG', 'FG %', ...DIST, 'Longest', 'Extra points'], o => [vCell(o), `${made(o)} of ${tried(o)}`, P(made(o), tried(o), 1), ...DIST.map((_, i) => o['a' + i] ? `${o['m' + i]} of ${o['a' + i]}` : '–'), o.fgl || '–', `${o.xpm} of ${o.xpa}`], note);
const punters = (rows, note) => people('Punters', rows, ['Points added', 'Punts', 'Average', 'Net', 'Inside 20', 'Touchbacks', 'Longest', 'Blocked'], o => [vCell(o), o.pn, A(o.py, gross(o)), A(o.pnet, o.pn), P(o.p20, o.pn), o.ptb, o.ply, o.xpu], note);
const returners = (rows, note) => people('Returners', rows, ['Points added', 'Punt returns', 'Average', 'Longest', 'TD', 'Kick returns', 'Average', 'Longest', 'TD'], o => [vCell(o), o.prn, A(o.pry, o.prn), o.prn ? o.prl : '–', o.prt, o.krn, A(o.kry, o.krn), o.krn ? o.krl : '–', o.krt], note);

function bigPlays(d, list, title) {
  const shown = S.more ? list : list.slice(0, 12);
  if (!list.length) return `<div class="card"><h2>${title}</h2><p class="mute">No return touchdowns or blocked kicks${d.y === F.D.meta.season ? ' yet' : ''}.</p></div>`;
  const what = p => { const w = KIND[p.kind], blk = p.kind[0] === 'B';
    return blk ? `${p.name ? plink(p) + ' ' : ''}blocked ${p.kind === 'BF' ? `a ${p.yards}-yard field goal` : p.kind === 'BX' ? 'an extra point' : 'a punt'}${p.td ? ', returned for a touchdown' : ''}` : `${plink(p)} ${p.kind === 'OT' ? 'scored on a fumble return on a kick' : `${p.yards}-yard ${w} touchdown`}`; };
  return `<div class="card"><h2>${title}</h2><ol class="sp-big">${shown.map(p => `<li><span class="mute small">Week ${p.week}</span><div>${F.tmb(p.team, 1)} ${what(p)} <a class="small" href="${F.gHash(p.game)}">vs. ${esc(p.opp)}</a></div></li>`).join('')}</ol>${list.length > 12 && !S.more ? `<p class="mt"><button class="btn" data-spmore>Show all ${list.length}</button></p>` : ''}</div>`;
}
const newest = l => l.slice().reverse();

function leagueView(d) {
  const v = COLS[q().get('v')] ? q().get('v') : 'all', by = Object.values(d.t).sort((a, b) => b.tot - a.tot), best = by[0], worst = by[by.length - 1];
  const least = d.wk / 2; // about one kick or punt every other week to be listed
  const K = d.k.filter(o => tried(o) >= least), Pn = d.p.filter(o => o.pn >= d.wk * 1.5), R = d.r.filter(o => o.prn + o.krn >= least);
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#teams">← Teams</a><h1>Special teams</h1><p>Kicking, punting, returns, and blocked kicks for every team in ${d.y}, all measured in points above an average team. Click a team for its full breakdown.</p>
    <div class="figs"><div class="fig"><b>${esc(best.id)} ${sgn(best.tot)}</b><span>Best special teams</span><small>Points above average</small></div><div class="fig"><b>${esc(worst.id)} ${sgn(worst.tot)}</b><span>Worst special teams</span><small>Points above average</small></div>
      <div class="fig"><b>${P(d.lg.m3 + d.lg.m4, d.lg.a3 + d.lg.a4)}</b><span>Field goals made from 50 or more</span><small>${d.lg.m3 + d.lg.m4} of ${d.lg.a3 + d.lg.a4}</small></div><div class="fig"><b>${d.lg.bfg + d.lg.bxp + d.lg.bpu}</b><span>Kicks blocked</span><small>${d.lg.prt + d.lg.krt} return touchdowns</small></div></div></div></section>
  <section class="sec"><div class="wrap">${controls(d.y, v)}<div class="stack" data-jnall>${teamTable(d, v)}
    ${v === 'all' || v === 'fg' ? kickers(K.slice(0, v === 'fg' ? 60 : 10), v === 'fg' ? `Kickers with at least ${Math.ceil(least)} tries.` : 'The ten most valuable. Pick Field goals under Show for everyone.') : ''}
    ${v === 'all' || v === 'punt' ? punters(Pn.slice(0, v === 'punt' ? 60 : 10), v === 'punt' ? `Punters with at least ${Math.ceil(d.wk * 1.5)} punts. A punter's points include the coverage on his punts.` : 'The ten most valuable. Pick Punting under Show for everyone.') : ''}
    ${v === 'all' || v === 'ret' ? returners(R.slice(0, v === 'ret' ? 100 : 10), v === 'ret' ? `Players with at least ${Math.ceil(least)} returns.` : 'The ten most valuable. Pick Returns and kickoffs under Show for everyone.') : ''}
    ${v === 'all' || v === 'block' ? bigPlays(d, newest(d.big), 'Return touchdowns and blocked kicks') : ''}
    ${how(d)}</div></div></section>`;
}
const how = d => `<div class="card"><h2>How the points work</h2><p>Every kick, punt, and return is compared with an average one from the same season. A field goal earns 3 points minus what it was already worth: ${d.y === F.D.meta.season ? 'this season' : `in ${d.y}`} an average kicker made ${P(d.lg.m3, d.lg.a3)} from 50 to 59 yards, so a make from there is worth far more than a chip shot. Punts, kickoffs, and returns use expected points added.</p>
  <p class="note">Returns and coverage swing a lot from year to year, so a big number says more about what happened than about what comes next. Data from nflverse play by play. <a href="/how-it-works/#team-and-game-charts">The exact formula</a>.</p></div>`;

function valueBars(d, id) {
  const o = d.t[id], mx = Math.max(10, ...PARTS.map(p => Math.abs(o['v_' + p[0]])));
  return `<div class="sp-bars">${PARTS.map(([k, l, tip]) => { const x = o['v_' + k], w = Math.abs(x) / mx * 50, r = rankOf(d, id, t => t['v_' + k]);
    return `<div${tip ? ` data-tip="${esc(tip)}"` : ''}><span>${l}</span><i class="sp-tr"><b class="${x >= 0 ? 'up' : 'dn'}" data-s="width:${w.toFixed(1)}%;${x >= 0 ? 'left:50%' : `right:50%`}"></b></i><em><b class="${tone(x)}">${sgn(x)}</b> <small class="mute">${F.ord(r)}</small></em></div>`; }).join('')}</div>`;
}
function teamView(d, id) {
  const o = d.t[id], lg = d.lg, n = Object.keys(d.t).length;
  if (!o) return `<section class="sec"><div class="wrap">${controls(d.y, '', id)}${F.empty('No team that season', `The ${esc(name(id))} didn't play in ${d.y}. Pick another season.`)}</div></section>`;
  const rk = (val, low) => `${F.ord(rankOf(d, id, val, low))} of ${n}`, box = (l, v, s) => `<div class="tdsplit"><span>${l}</span><b>${v}</b><small class="mute">${s}</small></div>`;
  const hist = (IX.t[id] || []).slice().reverse(), mine = l => l.filter(x => x.team === id), avg = (a, b) => b ? a / b : 0;
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="${href('', d.y)}">← Every team</a><p class="pv-k">Special teams, ${span(d)}</p><h1>${F.tmb(id)}${esc(name(id))}</h1>
    <p>Special teams ${d.y === F.D.meta.season ? 'have been' : 'were'} worth ${Math.abs(o.tot).toFixed(1)} points ${o.tot >= 0 ? 'more' : 'less'} than an average team's, ${F.ord(rankOf(d, id, t => t.tot))} in the NFL.</p>
    <div class="figs"><div class="fig"><b>${sgn(o.tot)}</b><span>Points above average</span><small>${rk(t => t.tot)}</small></div><div class="fig"><b>${P(made(o), tried(o), 1)}</b><span>Field goals</span><small>${made(o)} of ${tried(o)}, longest ${o.fgl}</small></div>
      <div class="fig"><b>${A(o.pnet, o.pn)}</b><span>Net yards per punt</span><small>${rk(t => avg(t.pnet, t.pn))}</small></div><div class="fig"><b>${o.bfg + o.bxp + o.bpu}</b><span>Kicks blocked</span><small>${o.xfg + o.xxp + o.xpu} of their own blocked</small></div></div></div></section>
  <section class="sec"><div class="wrap">${controls(d.y, '', id)}<div class="stack">
    <div class="card"><h2>Where the points come from</h2>${valueBars(d, id)}<p class="note">Points above an average team in ${d.y}, with the rank among ${n} teams.</p></div>
    <div class="card flush scroll"><h2>Field goals by distance</h2><table><thead><tr><th class="l">Distance</th><th>Made</th><th>%</th><th>League</th></tr></thead><tbody>${DIST.map((l, i) => `<tr><td class="l">${l} yards</td><td>${o['m' + i]} of ${o['a' + i]}</td><td>${P(o['m' + i], o['a' + i])}</td><td class="mute">${P(lg['m' + i], lg['a' + i])}</td></tr>`).join('')}<tr><td class="l">Extra points</td><td>${o.xpm} of ${o.xpa}</td><td>${P(o.xpm, o.xpa)}</td><td class="mute">${P(lg.xpm, lg.xpa)}</td></tr></tbody></table>
      <p class="note">An average kicker would have made ${o.fgx.toFixed(1)} of the same ${tried(o)} field goals.</p></div>
    <div class="card"><h2>Punting and coverage</h2><div class="tdsplits">${box('Yards per punt', A(o.py, gross(o)), `lg ${A(lg.py, gross(lg))}, ${rk(t => avg(t.py, gross(t)))}`)}${box('Inside the 20', P(o.p20, o.pn), `${o.p20} of ${o.pn}, lg ${P(lg.p20, lg.pn)}`)}${box('Return average allowed', A(o.pry_a, o.prr), `lg ${A(lg.pry_a, lg.prr)}, ${rk(t => avg(t.pry_a, t.prr), 1)}`)}${box('Touchbacks', o.ptb, `${o.prt_a} return ${o.prt_a === 1 ? 'TD' : 'TDs'} allowed`)}</div></div>
    <div class="card"><h2>Returns</h2><div class="tdsplits">${box('Punt return average', A(o.pry, o.prn), `lg ${A(lg.pry, lg.prn)}, ${rk(t => avg(t.pry, t.prn))}`)}${box('Kick return average', A(o.kry, o.krn), `lg ${A(lg.kry, lg.krn)}, ${rk(t => avg(t.kry, t.krn))}`)}${box('Longest', Math.max(o.prl, o.krl) || '–', o.prl > o.krl ? 'punt return' : 'kick return')}${box('Return touchdowns', o.prt + o.krt, `${o.prt} punt, ${o.krt} kick`)}</div></div>
    <div class="card"><h2>Kickoffs</h2><div class="tdsplits">${box('Their drives start at', `Own ${A(o.dst, o.dsn)}`, `after a kickoff, ${rk(t => avg(t.dst, t.dsn))}`)}${box('Opponents start at', `Own ${A(o.ost, o.osn)}`, `after they kick, ${rk(t => avg(t.ost, t.osn), 1)}`)}${box('Return average allowed', A(o.kry_a, o.krn_a), `lg ${A(lg.kry_a, lg.krn_a)}, ${rk(t => avg(t.kry_a, t.krn_a), 1)}`)}${box('Onside kicks', `${o.onr} of ${o.ona}`, 'recovered')}</div></div>
    ${bigPlays(d, newest(d.big.filter(p => p.team === id)), 'Their return touchdowns and blocked kicks')}${bigPlays(d, newest(d.big.filter(p => p.opp === id)), 'Allowed')}
    ${kickers(mine(d.k))}${punters(mine(d.p))}${returners(mine(d.r).sort((a, b) => b.prn + b.krn - a.prn - a.krn).slice(0, 8), d.y === F.D.meta.season ? '' : 'Players are listed with their last team that season.')}
    ${hist.length > 1 ? `<div class="card"><h2>Every season</h2>${F.lineChart({ aria: `${name(id)} special teams points above average by season`, xName: 'Season', x: hist.map(h => "'" + String(h[0]).slice(2)), tipX: i => `${hist[i][0]}${hist[i][0] === F.D.meta.season ? ' so far' : ''}, ${F.ord(hist[i][2])}`, zero: true, fmt: sgn, series: [{ name: 'Points above average', vals: hist.map(h => h[1]) }] })}</div>` : ''}
    <p class="note">Regular season, from nflverse play by play. <a href="#${d.y === F.D.meta.season ? 't-' + esc(id) : `ts-${esc(id)}-${d.y}`}">Back to the ${esc(name(id))} page</a></p>
  </div></div></section>`;
}
const match = h => h.split('?')[0] === 'special' || /^special-[a-z]{2,3}$/i.test(h.split('?')[0]);
F.pages.push({ id: 'special', match, nav: 'teams',
  need: () => !IX ? loadIx().then(() => yearOf() && loadY(yearOf())) : yearOf() && Y[yearOf()] === undefined ? loadY(yearOf()) : null,
  view: h => { const d = Y[yearOf()], id = h.split('?')[0].slice(8).toUpperCase();
    if (!d) return `<section class="sec"><div class="wrap">${F.empty('No special teams stats yet', 'They appear after the next data refresh.')}</div></section>`;
    return !id ? leagueView(d) : F.D.T[id] ? teamView(d, id) : F.notFound(); } });

function card(d, id) {
  const o = d?.t[id]; if (!o) return '';
  return `<div class="card"><div class="head"><h2>Special teams</h2><a class="more" href="${href(id, d.y)}">Full breakdown</a></div>
    <p>${sgn(o.tot)} points against an average team, ${F.ord(rankOf(d, id, t => t.tot))} in the NFL.</p>${valueBars(d, id)}
    <p class="note">Field goals ${made(o)} of ${tried(o)}, ${A(o.pnet, o.pn)} net yards a punt, ${o.bfg + o.bxp + o.bpu} kicks blocked, and ${o.td} touchdowns.</p></div>`;
}
const slotCard = (id, y, here) => { if (!IX || Y[y] === undefined) { Promise.all([loadIx(), loadY(y)]).then(() => { if (here()) F.reroute(); }); return ''; } return card(Y[y], id); };
(F.slots.team ||= []).push(t => slotCard(t.id, F.D.meta.season, () => F.onTeam(t.id, 1)));
(F.slots.teamPast ||= []).push(p => slotCard(p.id, p.y, () => location.hash.toLowerCase().startsWith('#ts-') && location.hash.endsWith('-' + p.y)));

document.addEventListener('click', e => {
  const b = e.target.closest('[data-spsort],[data-spmore]'); if (!b) return;
  if (b.dataset.spmore !== undefined) S.more = true;
  else { const k = b.dataset.spsort, v = COLS[q().get('v')] ? q().get('v') : 'all', cur = S.sort === 'team' || COLS[v].some(c => c[0] === S.sort) ? S.sort : FIRST[v];
    S.dir = cur === k ? -S.dir : COLS[v].find(c => c[0] === k)?.[5] ? 1 : -1; S.sort = k; }
  F.route(true);
});
document.addEventListener('change', e => {
  const k = e.target.dataset?.spsel; if (!k) return;
  const v = e.target.value; S.more = false;
  if (k === 't') { location.hash = href(v, yearOf()); return; }
  if (k === 'v') { S.sort = ''; S.dir = -1; }
  setQ({ [k]: k === 'v' && v === 'all' || k === 'y' && +v === IX.seasons[0] ? '' : v });
});
F.search.push(x => /special team|punt|kicker|field goal|kickoff|kick return|returner|block(ed)? kick|onside/.test(x) ? [{ href: '#special', l: 'Special teams', s: 'Field goals by distance, punting, returns, and blocked kicks' }] : []);
}
