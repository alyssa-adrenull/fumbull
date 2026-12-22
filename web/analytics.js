/* Advanced analytics (#analytics): EPA, success rate, win probability added, CPOE, aDOT, and the Bull rating (our own opponent-adjusted
   value) for every team, passer, runner, and receiver since 1999. ?y=<year> picks a season, ?v=<view> the table, ?t=<team> one team's
   players, and ?m=<half|all> lowers the minimum number of plays. Also cards on team and player pages. Data: data/analytics/<year>.json
   and index.json from scripts/build_analytics.py, where every number and the rating's formula are explained. */
{
const F = window.Fumbull, { esc } = F, q = F.hashQ;
const Y = {}, busy = {};
let IX = null, ixBusy = null;
const loadIx = () => ixBusy ||= F.getJSON('analytics/index.json').then(d => { IX = d || { seasons: [], t: {} }; });
const named = (keys, row) => Object.fromEntries(keys.map((k, i) => [k, row[i]]));
const loadY = y => busy[y] ||= F.getJSON(`analytics/${y}.json`).then(d => {
  Y[y] = d && { y, wk: d.wk, lg: d.lg, team: Object.entries(d.t).map(([id, r]) => ({ id, team: id, ...named(d.team, r) })), ...Object.fromEntries(['pass', 'rush', 'rec'].map(k => [k, d[k].map(r => named(d.player, r))])) };
});
const S = { sort: '', dir: -1 };
const VIEWS = [['team', 'Teams'], ['pass', 'Quarterbacks'], ['rush', 'Runners'], ['rec', 'Receivers']];
const UNIT = { pass: 'dropback', rush: 'run', rec: 'target' };
const PER = { pass: 14, rush: 6.25, rec: 3.5 }; // plays per week to qualify
const MIN = [['', 'Regulars'], ['half', 'Half as many plays'], ['all', 'Everyone']];
const AIR = 2006; // air yards and CPOE start here
const least = (d, v, m = '') => m === 'all' ? 0 : Math.ceil(d.wk * PER[v] * (m === 'half' ? 0.5 : 1));

const s1 = x => x == null ? '–' : F.sgn(+x.toFixed(1), 1), s2 = x => x == null ? '–' : F.sgn(+x.toFixed(2), 2), n1 = x => x == null ? '–' : F.f1(x), P = x => x == null ? '–' : (x * 100).toFixed(1) + '%';
const name = F.teamName;
const plink = o => F.D.P[o.id] || o.page ? `<a href="#${F.D.P[o.id] ? 'p' : 'c'}-${esc(o.id)}">${F.nm(o.name)}</a>` : esc(o.name);
const teamHref = (id, y) => y === F.D.meta.season ? F.tNow(id) : `#ts-${esc(id)}-${y}`;
const tint = (v, max) => { const a = Math.min(1, Math.abs(v || 0) / max) * 42; return a < 4 ? '' : ` data-s="background-color:color-mix(in srgb, var(${v > 0 ? '--c0' : '--c1'}) ${a.toFixed(0)}%, transparent)"`; };
const span = d => d.y === F.D.meta.season ? `${d.y}, through week ${d.wk}` : `${d.y}`;
const yearOf = () => { const y = +q().get('y'); return IX?.seasons.includes(y) ? y : IX?.seasons[0]; };
const viewOf = () => VIEWS.some(v => v[0] === q().get('v')) ? q().get('v') : 'team';
const rankOf = (rows, o, k, low) => 1 + rows.filter(x => x[k] != null && (low ? x[k] < o[k] : x[k] > o[k])).length;

// Columns: [key, header, format, tooltip, 1 if lower is better, tint scale]
const YSR = 'Plays that gained enough: 40% of the yards to go on 1st down, 60% on 2nd, and all of them on 3rd or 4th, without a turnover';
const SR = 'Plays with expected points added above zero, the success rate used on the rest of the site';
const COLS = {
  team: [['bull', 'Bull rating', s1, 'Points a game better than an average team, adjusted for opponents and situations', 0, 10], ['off', 'Offense', s1, 'The offense\'s part of the Bull rating, in points a game', 0, 8], ['def', 'Defense', s1, 'The defense\'s part of the Bull rating, in points a game. Higher is better', 0, 8],
    ['po', 'Pass offense', s1, 'Points per 100 dropbacks better than average, adjusted'], ['ro', 'Run offense', s1, 'Points per 100 runs better than average, adjusted'], ['pd', 'Pass defense', s1, 'Points per 100 dropbacks better than average, adjusted. Higher is better'], ['rd', 'Run defense', s1, 'Points per 100 runs better than average, adjusted. Higher is better'],
    ['epa', 'EPA per play', s2, 'Expected points added per play on offense, not adjusted'], ['epa_d', 'EPA allowed', s2, 'Expected points added per play by opponents, not adjusted. Lower is better', 1],
    ['ysr', 'Success (yards)', P, YSR], ['ysr_d', 'Success allowed', P, 'Success rate by yards for opponents. Lower is better', 1], ['sr', 'Success (EPA)', P, SR],
    ['wpa', 'Offense WPA', s2, 'Win probability added by the offense, in wins'], ['wpa_d', 'Defense WPA', s2, 'Win probability added by the defense, in wins'], ['cpoe', 'CPOE', s1, 'Completion percentage over expected'], ['adot', 'aDOT', n1, 'Average depth of target: how far downfield the average pass was thrown, in yards']],
  pass: [['n', 'Dropbacks', String, 'Passes, sacks, and scrambles'], ['bull', 'Bull rating', s1, 'Points per 100 dropbacks better than average, adjusted for opponents and situations', 0, 25], ['epa', 'EPA', s1, 'Expected points added on dropbacks'], ['epa_n', 'EPA per dropback', s2, ''], ['ysr', 'Success (yards)', P, YSR], ['sr', 'Success (EPA)', P, SR],
    ['wpa', 'WPA', s2, 'Win probability added on dropbacks, in wins'], ['tw', 'WPA with runs', s2, 'Win probability added on dropbacks and his own runs, in wins'], ['cpoe', 'CPOE', s1, 'Completion percentage over expected: how much more often he completes passes than an average quarterback would on the same throws'], ['adot', 'aDOT', n1, 'Average intended air yards per attempt: how far downfield he throws, caught or not']],
  rush: [['n', 'Runs', String, 'Designed runs, so no scrambles or kneel-downs'], ['bull', 'Bull rating', s1, 'Points per 100 runs better than average, adjusted for opponents and situations', 0, 20], ['epa', 'EPA', s1, 'Expected points added on runs'], ['epa_n', 'EPA per run', s2, ''], ['ysr', 'Success (yards)', P, YSR], ['sr', 'Success (EPA)', P, SR],
    ['wpa', 'WPA', s2, 'Win probability added on runs, in wins'], ['tw', 'Total WPA', s2, 'Win probability added on runs, targets, and dropbacks, in wins']],
  rec: [['n', 'Targets', String, ''], ['bull', 'Bull rating', s1, 'Points per 100 targets better than average, adjusted for opponents and situations', 0, 40], ['epa', 'EPA', s1, 'Expected points added on targets'], ['epa_n', 'EPA per target', s2, ''], ['ysr', 'Success (yards)', P, YSR], ['sr', 'Success (EPA)', P, SR],
    ['wpa', 'WPA', s2, 'Win probability added on targets, in wins'], ['tw', 'Total WPA', s2, 'Win probability added on targets and runs, in wins'], ['adot', 'aDOT', n1, 'Average depth of target: how far downfield he is when the ball is thrown to him, in yards']]
};
const colsOf = (v, y) => COLS[v].filter(c => y >= AIR || !['cpoe', 'adot'].includes(c[0]));
const sortKey = cols => S.sort === 'name' || cols.some(c => c[0] === S.sort) ? S.sort : 'bull';

function table(d, v, rows, note) {
  const cols = colsOf(v, d.y), key = sortKey(cols), dir = S.dir, team = v === 'team', lab = o => team ? name(o.id) : o.name;
  rows = rows.slice().sort((a, b) => key === 'name' ? lab(a).localeCompare(lab(b)) * -dir : a[key] == null ? 1 : b[key] == null ? -1 : (a[key] - b[key]) * dir || b.bull - a.bull);
  const th = (k, l, tip) => `<th${k === 'name' ? ' class="l stk"' : ''}><button class="tdsort${key === k ? ' on' + (dir > 0 ? ' up' : '') : ''}" data-ansort="${k}"${tip ? ` data-tip="${esc(tip)}"` : ''}>${l}</button></th>`;
  const lg = d.lg[team ? 'all' : v], avg = { epa: team ? lg.epa : null, epa_d: lg.epa, epa_n: lg.epa, ysr: lg.ysr, ysr_d: lg.ysr, sr: lg.sr, cpoe: lg.cpoe, adot: lg.adot, ...Object.fromEntries((team ? ['bull', 'off', 'def', 'po', 'ro', 'pd', 'rd'] : ['bull']).map(k => [k, 0])) };
  return `<div class="card flush scroll"><h2>${VIEWS.find(x => x[0] === v)[1]}, ${span(d)}</h2>${rows.length ? `<table class="tdt"><thead><tr><th>#</th>${th('name', team ? 'Team' : 'Player')}${team ? '' : '<th>Team</th>'}${cols.map(c => th(c[0], c[1], c[3])).join('')}</tr></thead>
    <tbody>${rows.map((o, i) => `<tr><td>${i + 1}</td><td class="l stk">${team ? `<a href="${teamHref(o.id, d.y)}">${F.tmb(o.id)}${esc(name(o.id))}</a>` : plink(o)}</td>${team ? '' : `<td><a href="${teamHref(o.team, d.y)}">${F.tmb(o.team, 1)}</a></td>`}${cols.map(c => `<td${c[5] ? tint(o[c[0]], c[5]) : ''}>${c[0] === 'bull' ? `<b>${c[2](o.bull)}</b>` : c[2](o[c[0]])}</td>`).join('')}</tr>`).join('')}
    <tr class="tdlg"><td></td><td class="l stk"><b>League</b></td>${team ? '' : '<td></td>'}${cols.map(c => `<td>${avg[c[0]] == null ? '' : `<b>${avg[c[0]] === 0 ? '0.0' : c[2](avg[c[0]])}</b>`}</td>`).join('')}</tr></tbody></table>` : '<p class="mute">Nobody has enough plays. Pick Everyone under Minimum plays.</p>'}<p class="note">${note}</p></div>`;
}

// Each view's chart: [x key, x label, y key, y label, heading, what the corners mean]
const chartOf = (v, y) => ({
  team: ['off', 'Better offense', 'def', 'Better defense', 'Offense and defense, adjusted', 'Bull rating points a game. Up and to the right is good on both sides of the ball.'],
  pass: y >= AIR ? ['adot', 'Throws deeper', 'cpoe', 'More accurate than expected', 'How deep they throw, and how well', 'aDOT against CPOE. Quarterbacks at the top right throw deep and still complete more than expected.'] : ['ysr', 'More steady', 'epa_n', 'More points added', 'Steady or explosive', 'Success rate by yards against EPA per dropback.'],
  rush: ['ysr', 'More steady', 'epa_n', 'More points added', 'Steady or explosive', 'Success rate by yards against EPA per run. The top left lives on big plays, and the bottom right keeps the chains moving.'],
  rec: y >= AIR ? ['adot', 'Targeted deeper', 'epa_n', 'More points added', 'How deep they\'re targeted, and what it\'s worth', 'aDOT against EPA per target.'] : ['ysr', 'More steady', 'epa_n', 'More points added', 'Steady or explosive', 'Success rate by yards against EPA per target.']
}[v]);
function scatter(d, v, rows) {
  const [kx, lx, ky, ly, title, text] = chartOf(v, d.y), team = v === 'team', col = k => COLS[v].find(c => c[0] === k);
  rows = rows.filter(o => o[kx] != null && o[ky] != null);
  if (rows.length < 5) return '';
  const small = innerWidth < 640, W = small ? 380 : 880, H = small ? 360 : 440, pad = { l: 34, r: 16, t: 16, b: 34 };
  const lg = d.lg[team ? 'all' : v], mid = k => team || k === 'cpoe' ? 0 : lg[k === 'epa_n' ? 'epa' : k];
  const ext = k => { const a = rows.map(o => o[k]).concat(mid(k)), lo = Math.min(...a), hi = Math.max(...a), g = (hi - lo) * 0.07 || 1; return [lo - g, hi + g]; };
  const [x0, x1] = ext(kx), [y0, y1] = ext(ky);
  const X = x => pad.l + (x - x0) / (x1 - x0) * (W - pad.l - pad.r), V = y => H - pad.b - (y - y0) / (y1 - y0) * (H - pad.t - pad.b);
  // the best players get their names first, and a name that would cover another is left to the tooltip
  const placed = rows.map(o => [X(o[kx]) - 5, V(o[ky]) - 5, X(o[kx]) + 5, V(o[ky]) + 5]), last = o => o.name.replace(/ (Jr\.|Sr\.|I{2,3}|IV|V)$/, '').split(' ').slice(1).join(' ') || o.name;
  const dots = rows.map((o, i) => ({ o, i })).sort((a, b) => b.o.bull - a.o.bull).map(({ o, i }) => {
    const cx = X(o[kx]), cy = V(o[ky]), t = team ? o.id : last(o), w = t.length * 7 + 4;
    const spots = [[cx + 8, cy + 4, 'start', cx + 7], [cx - 8, cy + 4, 'end', cx - 7 - w], [cx, cy - 9, 'middle', cx - w / 2], [cx, cy + 17, 'middle', cx - w / 2]].map(([x, y, a, l]) => ({ x, y, a, b: [l, y - 11, l + w, y + 2] }));
    const at = spots.find(p => p.b[0] > 2 && p.b[2] < W - 2 && p.b[1] > 2 && !placed.some((r, j) => j !== i && p.b[0] < r[2] && p.b[2] > r[0] && p.b[1] < r[3] && p.b[3] > r[1]));
    if (at) placed.push(at.b);
    const href = team ? teamHref(o.id, d.y) : F.D.P[o.id] ? '#p-' + o.id : o.page ? '#c-' + o.id : '';
    const tip = `${team ? name(o.id) : `${o.name} (${o.team})`}: ${col(kx)[1]} ${col(kx)[2](o[kx])}, ${col(ky)[1]} ${col(ky)[2](o[ky])}`;
    return `<a${href ? ` href="${esc(href)}"` : ''} data-tip="${esc(tip)}" aria-label="${esc(tip)}"><circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="5" fill="var(--bar)" stroke="var(--card)" stroke-width="1.5"/>${at ? `<text class="lbl" x="${at.x.toFixed(1)}" y="${at.y.toFixed(1)}" text-anchor="${at.a}">${esc(t)}</text>` : ''}<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="11" fill="transparent"/></a>`;
  }).join('');
  return `<div class="card"><h2>${title}</h2><p class="mute small">${text} The lines mark the league average.</p><svg class="an-sc" viewBox="0 0 ${W} ${H}" role="group" aria-label="${esc(`${col(kx)[1]} against ${col(ky)[1]}`)}">
    <line x1="${X(mid(kx))}" x2="${X(mid(kx))}" y1="${pad.t}" y2="${H - pad.b}"/><line x1="${pad.l}" x2="${W - pad.r}" y1="${V(mid(ky))}" y2="${V(mid(ky))}"/>
    <text x="${W - pad.r}" y="${H - 10}" text-anchor="end">${lx} →</text><text x="16" y="${pad.t}" transform="rotate(-90 16 ${pad.t})" text-anchor="end">${ly} →</text>${dots}</svg></div>`;
}

const GUIDE = [
  ['epa', 'EPA', 'Expected points added', 'How much a play changed the points a team could expect to score, from the down, distance, and field position. 5 yards on 3rd and 4 is worth far more than 5 yards on 3rd and 10.'],
  ['success-yards', 'Success rate', 'Did the play do its job?', 'A play succeeds when it gains 40% of the yards to go on 1st down, 60% on 2nd, or all of them on 3rd or 4th. Success (EPA) asks a different question: did the play raise expected points at all?'],
  ['bull-rating', 'Bull rating', 'Fumbull\'s opponent-adjusted value', 'Every play is compared with the league average in the same situation, then adjusted for how good the opponent was. The same idea as FTN\'s DVOA, with our own open formula, so the numbers won\'t match it.'],
  ['win-probability', 'WPA', 'Win probability added', 'How much a player or team moved the odds of winning, added up in wins. A touchdown in a tie game with a minute left counts for a lot, and one in a blowout for almost nothing.'],
  ['cpoe', 'CPOE', 'Completion percentage over expected', 'How often a quarterback completes passes, compared with how hard his throws were. Zero is average, and +5 is elite.'],
  ['adot', 'aDOT', 'Average depth of target', 'How far past the line of scrimmage the average pass is thrown, caught or not. It shows the kind of throws a player gets, not how good he is.']
];
const guide = () => `<div class="card"><h2>What the numbers mean</h2><div class="an-g">${GUIDE.map(([id, a, b, t]) => `<div><h3><a href="#glossary-${id}">${a}</a></h3><p class="small mute">${b}</p><p>${t}</p></div>`).join('')}</div>
  <p class="note">Regular season runs and passes from nflverse play by play, whose models give EPA, win probability, and expected completions. <a href="/how-it-works/#team-and-game-charts">The exact formulas</a>.</p></div>`;

const select = (k, label, opts, cur) => `<label class="small">${label} <select data-ansel="${k}">${opts.map(([v, l]) => `<option value="${esc(v)}"${String(v) === String(cur) ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
function view() {
  const d = Y[yearOf()];
  if (!d) return `<section class="sec"><div class="wrap">${F.empty('No analytics yet', 'They appear after the next data refresh.')}</div></section>`;
  const v = viewOf(), team = v === 'team', t = !team && F.D.T[q().get('t')] ? q().get('t') : '', m = MIN.some(x => x[0] === q().get('m')) ? q().get('m') : '', min = team ? 0 : least(d, v, m);
  const all = d[v].filter(o => team || o.n >= min), rows = all.filter(o => !t || o.team === t);
  const best = (list, k) => list.filter(o => o[k] != null).sort((a, b) => b[k] - a[k])[0];
  const top = best(d.team, 'bull'), qb = d.pass.filter(o => o.n >= least(d, 'pass')), qE = best(qb, 'epa_n'), qW = best(qb, 'tw'), qC = best(qb, 'cpoe');
  const fig = (o, val, label, who) => o ? `<div class="fig"><b>${val}</b><span>${label}</span><small>${who}</small></div>` : '';
  const none = v === 'rec' && !d.rec.length;
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#stats">← Stats</a><h1>Advanced analytics</h1><p>Yards don't tell you if a play helped. These do: points added, success rate, wins added, and how each team and player did against the opponents they really faced. Every season since 1999.</p>
    <div class="figs">${fig(top, s1(top.bull), 'Best Bull rating', `${esc(name(top.id))}, points a game`)}${fig(qE, s2(qE?.epa_n), 'Best EPA per dropback', esc(qE?.name))}${fig(qW, s2(qW?.tw), 'Most wins added (WPA)', esc(qW?.name))}${fig(qC, s1(qC?.cpoe), 'Best CPOE', esc(qC?.name))}</div></div></section>
  <section class="sec"><div class="wrap"><div class="controls">${select('v', 'Show', VIEWS, v)}${select('y', 'Season', IX.seasons.map(x => [x, x]), d.y)}${team ? '' : select('t', 'Team', [['', 'Every team'], ...F.D.teams.map(x => [x.id, x.name]).sort((a, b) => a[1].localeCompare(b[1]))], t) + select('m', 'Minimum plays', MIN, m)}</div><div class="stack">
    ${none ? `<div class="card"><h2>Receivers, ${d.y}</h2><p>From 2003 to 2008, the play by play doesn't say who an incomplete pass was meant for, so receivers can't be measured fairly. Pick another season.</p></div>` : table(d, v, rows, team ? 'The Bull rating columns are adjusted for opponents and situations, and everything else is what happened. It covers offense and defense only: kicking and returns are on the <a href="#special">special teams</a> page. Click a column to sort.'
      : `${min ? `Players with at least ${min} ${UNIT[v]}s. ` : `Players with at least ${v === 'pass' ? 20 : 10} ${UNIT[v]}s. `}${d.y < AIR && v !== 'rush' ? 'aDOT and CPOE start in 2006, when air yards were first tracked. ' : ''}Players are listed with their last team that season. Click a column to sort.`) + scatter(d, v, all)}
    ${guide()}</div></div></section>`;
}
F.pages.push({ id: 'analytics', match: h => h.split('?')[0] === 'analytics', nav: 'stats', view,
  need: () => !IX ? loadIx().then(() => yearOf() && loadY(yearOf())) : yearOf() && Y[yearOf()] === undefined ? loadY(yearOf()) : null });

// ---------- cards on team and player pages ----------
const link = (y, v) => '#analytics' + (y !== IX.seasons[0] || v !== 'team' ? '?' + new URLSearchParams({ ...(v !== 'team' && { v }), ...(y !== IX.seasons[0] && { y }) }) : '');
const box = (l, v, s) => `<div class="tdsplit"><span>${l}</span><b>${v}</b><small class="mute">${s}</small></div>`;
function teamCard(d, id) {
  const o = d?.team.find(x => x.id === id); if (!o) return '';
  const r = (k, low) => `${F.ord(rankOf(d.team, o, k, low))} in the NFL`;
  return `<div class="card"><div class="head"><h2>Advanced analytics</h2><a class="more" href="${link(d.y, 'team')}">Every team</a></div>
    <div class="tdsplits">${box('Bull rating', s1(o.bull), r('bull'))}${box('Offense', s1(o.off), r('off'))}${box('Defense', s1(o.def), r('def'))}${box('Success (yards)', P(o.ysr), r('ysr'))}${box('Success allowed', P(o.ysr_d), r('ysr_d', 1))}${box('Offense WPA', s2(o.wpa), r('wpa'))}${box('Defense WPA', s2(o.wpa_d), r('wpa_d'))}${o.cpoe == null ? '' : box('CPOE', s1(o.cpoe), r('cpoe')) + box('aDOT', n1(o.adot), `lg ${n1(d.lg.all.adot)}`)}</div>
    <p class="note">The Bull rating is points a game better than an average team, adjusted for opponents and situations. WPA is in wins.</p></div>`;
}
const slotCard = (y, here, card) => { if (!IX || Y[y] === undefined) { Promise.all([loadIx(), loadY(y)]).then(() => { if (here()) F.reroute(); }); return ''; } return card(Y[y]); };
(F.slots.team ||= []).push(t => slotCard(F.D.meta.season, () => F.onTeam(t.id, 1), d => teamCard(d, t.id)));
(F.slots.teamPast ||= []).push(p => slotCard(p.y, () => location.hash.toLowerCase().startsWith('#ts-') && location.hash.endsWith('-' + p.y), d => teamCard(d, p.id)));
(F.slots.teamAll ||= []).push(t => {
  if (!IX) { loadIx().then(() => { if (F.onTeam(t.id)) F.reroute(); }); return ''; }
  const h = (IX.t[t.id] || []).slice().sort((a, b) => a[0] - b[0]); if (h.length < 2) return '';
  return `<div class="card"><div class="head"><h2>Bull rating by season</h2><a class="more" href="#analytics">Every team</a></div>${F.lineChart({ aria: `${t.name} Bull rating by season`, xName: 'Season', x: h.map(r => "'" + String(r[0]).slice(2)), tipX: i => `${h[i][0]}${h[i][0] === F.D.meta.season ? ' so far' : ''}, ${F.ord(h[i][2])} in the NFL`, zero: true, fmt: s1, series: [{ name: 'Points a game above average', vals: h.map(r => r[1]) }] })}
    <p class="note">Points a game better than an average team, offense and defense together, adjusted for opponents and situations.</p></div>`;
});
(F.slots.player ||= []).push(p => ['QB', 'RB', 'WR', 'TE'].includes(p.pos) ? slotCard(F.D.meta.season, () => F.onPlayer(p.id), d => {
  const part = (v, title) => {
    const o = d?.[v].find(x => x.id === p.id); if (!o) return '';
    const min = least(d, v), Q = d[v].filter(x => x.n >= min), r = k => o.n >= min ? `${F.ord(rankOf(Q, o, k))} of ${Q.length}` : k === 'bull' ? 'too few to rank' : '';
    return `<h3 class="mt">${title}, ${o.n} ${UNIT[v]}s</h3><div class="tdsplits">${box('Bull rating', s1(o.bull), r('bull'))}${box(`EPA per ${UNIT[v]}`, s2(o.epa_n), r('epa_n'))}${box('Success (yards)', P(o.ysr), r('ysr'))}${box('WPA', s2(o.wpa), r('wpa'))}${v === 'pass' ? box('CPOE', s1(o.cpoe), r('cpoe')) : ''}${v === 'rush' ? '' : box('aDOT', n1(o.adot), `lg ${n1(d.lg[v].adot)}`)}</div>`;
  };
  const html = p.pos === 'QB' ? part('pass', 'Passing') + part('rush', 'Running') : p.pos === 'RB' ? part('rush', 'Running') + part('rec', 'Receiving') : part('rec', 'Receiving') + part('rush', 'Running');
  return html && `<div class="card"><div class="head"><h2>Advanced analytics</h2><a class="more" href="${link(d.y, p.pos === 'QB' ? 'pass' : p.pos === 'RB' ? 'rush' : 'rec')}">Everyone</a></div>${html}<p class="note">The Bull rating is points per 100 plays better than average, adjusted for the defenses faced. WPA is in wins. Ranks are among players with regular playing time.</p></div>`;
}) : '');

document.addEventListener('click', e => {
  const b = e.target.closest('[data-ansort]'); if (!b) return;
  const cols = COLS[viewOf()], k = b.dataset.ansort;
  S.dir = sortKey(cols) === k ? -S.dir : cols.find(c => c[0] === k)?.[4] ? 1 : -1; S.sort = k;
  F.route(true);
});
document.addEventListener('change', e => {
  const k = e.target.dataset?.ansel; if (!k) return;
  const v = e.target.value; if (k === 'v') { S.sort = ''; S.dir = -1; }
  history.replaceState(null, '', F.hashWith('analytics', { [k]: k === 'v' && v === 'team' || k === 'y' && +v === IX.seasons[0] ? '' : v }));
  F.route(true);
});
F.search.push(x => /analytic|advanced|\bepa\b|expected points|success rate|dvoa|bull rat|\bwpa\b|win prob|cpoe|adot|depth of target|air yards|efficien/.test(x) ? [{ href: '#analytics', l: 'Advanced analytics', s: 'EPA, success rate, WPA, CPOE, aDOT, and opponent-adjusted ratings' }] : []);
}
