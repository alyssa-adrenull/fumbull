/* Era adjuster (#era?p=<id>&y=<season>&to=<season>, or #era?stat=<stat>&to=<season> for the leaders): what a season since
   1999 would look like in any other season. Also a card on career pages.
   A stat moves by (league average per team game there / here) x (games on the schedule there / here). Completions, field
   goals, and extra points move their attempts that way and shift the percentage, so nobody ends up over 100%.
   League averages and the leaders come from data/era.json (scripts/build_era.py), player seasons from history.js. */
{
const F = window.Fumbull, { esc, f1, n0 } = F;
let E = null, busy = null, IDX = null, idxBusy = null;
const load = () => busy ||= F.getJSON('era.json').then(d => { E = d || { y: {}, c: [], top: {} }; E.ix = Object.fromEntries(E.c.map((c, i) => [c, i])); E.years = Object.keys(E.y).map(Number); });
const loadIdx = () => idxBusy ||= F.careerIndex().then(d => { IDX = d.players; }).catch(() => { IDX = []; });
const q = () => new URLSearchParams(location.hash.split('?')[1] || '');
const setQ = o => { const p = q(); for (const [k, v] of Object.entries(o)) v ? p.set(k, v) : p.delete(k); location.hash = '#era' + (p.toString() ? '?' + p : ''); };

const LAB = { attempts: 'Pass attempts', completions: 'Completions', passing_yards: 'Passing yards', passing_tds: 'Passing TDs', passing_interceptions: 'Interceptions thrown', sacks_suffered: 'Times sacked',
  carries: 'Carries', rushing_yards: 'Rushing yards', rushing_tds: 'Rushing TDs', targets: 'Targets', receptions: 'Catches', receiving_yards: 'Receiving yards', receiving_tds: 'Receiving TDs', fumbles_lost_total: 'Fumbles lost',
  tackles: 'Tackles', def_tackles_for_loss: 'Tackles for loss', def_sacks: 'Sacks', def_qb_hits: 'Quarterback hits', def_interceptions: 'Interceptions', def_pass_defended: 'Passes defended', def_fumbles_forced: 'Forced fumbles',
  fg_made: 'Field goals made', fg_att: 'Field goals tried', pat_made: 'Extra points made', pat_att: 'Extra points tried' };
const PASS = ['completions', 'attempts', 'passing_yards', 'passing_tds', 'passing_interceptions', 'sacks_suffered'], RUSH = ['carries', 'rushing_yards', 'rushing_tds'],
  REC = ['targets', 'receptions', 'receiving_yards', 'receiving_tds'], DEFS = ['tackles', 'def_tackles_for_loss', 'def_sacks', 'def_qb_hits', 'def_interceptions', 'def_pass_defended', 'def_fumbles_forced'], KICK = ['fg_made', 'fg_att', 'pat_made', 'pat_att'];
const OFF = ['QB', 'RB', 'WR', 'TE'], DEFP = /^(DE|DT|NT|DL|I?LB|OLB|MLB|CB|S|FS|SS|DB|SAF)$/;
const grp = pos => DEFP.test(pos) ? 'DEF' : pos === 'FB' || pos === 'HB' ? 'RB' : pos;
const ROWS = { QB: [PASS, RUSH, ['fumbles_lost_total']], RB: [RUSH, REC, ['fumbles_lost_total']], WR: [REC, RUSH, ['fumbles_lost_total']], TE: [REC, RUSH, ['fumbles_lost_total']], DEF: [DEFS], K: [KICK] };
const HEAD = { QB: ['passing_yards', 'passing_tds', 'passing_interceptions'], RB: ['rushing_yards', 'rushing_tds', 'receiving_yards'], WR: ['receiving_yards', 'receptions', 'receiving_tds'], TE: ['receiving_yards', 'receptions', 'receiving_tds'],
  DEF: ['tackles', 'def_sacks', 'def_interceptions'], K: ['fg_made', 'fg_att', 'pat_made'] };
const OUT_OF = { completions: 'attempts', fg_made: 'fg_att', pat_made: 'pat_att' };
const FAMOUS = [['Peyton Manning', 2004], ['LaDainian Tomlinson', 2006], ['Randy Moss', 2007], ['Tom Brady', 2007], ['Calvin Johnson', 2012], ['Adrian Peterson', 2012], ['Michael Strahan', 2001], ['Priest Holmes', 2003]];

const show = (c, v) => v == null ? '–' : c === 'def_sacks' ? f1(v).replace('.0', '') : n0(v);
const sched = y => E.y[y][0], rate = (c, y) => E.y[y]?.[2][E.ix[c]] ?? null;
const real = (v, c) => c === 'tackles' ? (v.def_tackles_solo || 0) + (v.def_tackle_assists || 0) : v[c] || 0;
const mult = (c, a, b) => rate(c, a) && rate(c, b) ? rate(c, b) / rate(c, a) * sched(b) / sched(a) : null;
// a player's make rate moves on the odds scale by as much as the league's did; a tiny sample is held back a little
const logit = p => Math.log(p / (1 - p)), inv = x => 1 / (1 + Math.exp(-x));
function moved(v, c, a, b) {
  if (a === b) return real(v, c);
  const of = OUT_OF[c];
  if (!of) { const m = mult(c, a, b); return m == null ? null : real(v, c) * m; }
  const n = v[of] || 0, m = mult(of, a, b); if (!n || m == null) return n ? null : 0;
  const p = v[c] / n, soft = (v[c] + 0.5) / (n + 1), lg = y => rate(c, y) / rate(of, y);
  return n * m * Math.max(0, Math.min(1, p + inv(logit(soft) + logit(lg(b)) - logit(lg(a))) - soft));
}
// fantasy points in the scoring from the top bar: the real total, plus what each moved stat adds or takes away
const STD = { passing_yards: 0.04, passing_tds: 4, passing_interceptions: -2, rushing_yards: 0.1, rushing_tds: 6, receiving_yards: 0.1, receiving_tds: 6, fumbles_lost_total: -2 };
function fantasy(v, pos, a, b) {
  const w = { ...v }, g = sched(b) / sched(a); let std = (v.fantasy_points || 0);
  for (const [c, k] of Object.entries(STD)) { w[c] = moved(v, c, a, b) ?? real(v, c) * g; std += k * (w[c] - real(v, c)); }
  for (const c of ['completions', 'attempts', 'carries', 'receptions', 'targets', 'sacks_suffered']) w[c] = moved(v, c, a, b) ?? real(v, c) * g;
  w.fantasy_points = std; w.fantasy_points_ppr = std + w.receptions;
  return F.careerPts(w, pos);
}
const seasonsOf = c => c.seasons.filter(s => E.y[s.season]);
const bestOf = (c, k = HEAD[grp(c.pos)]?.[0]) => { const l = seasonsOf(c); if (grp(c.pos) === 'DEF') k = ['def_sacks', 'def_interceptions', 'tackles'].map(x => [x, Math.max(0, ...l.map(s => real(s.v, x) / rate(x, s.season) / sched(s.season)))]).sort((a, b) => b[1] - a[1])[0][0];
  return l.reduce((b, s) => !b || real(s.v, k) > real(b.v, k) ? s : b, null); };
const today = () => E.years.at(-1);
const awayFrom = y => y >= today() - 1 ? 2004 : today(); // where to move a season by default

/* ---------- the page ---------- */
const hero = (h1, text, more = '') => `<section class="hero ink"><div class="wrap"><a class="crumb" href="#${q().get('p') ? 'era' : 'history'}">← ${q().get('p') ? 'Era adjuster' : 'History'}</a><h1>${h1}</h1><p>${text}</p>${more}</div></section>`;
const picker = name => `<label class="small">Player <input list="era-names" id="era-in" placeholder="Type a name" value="${esc(name)}" autocomplete="off"></label><datalist id="era-names"></datalist>`;
const yearSel = (attr, label, ys, on, more = () => '') => `<label class="small">${label} <select ${attr}>${[...ys].reverse().map(y => `<option value="${y}" ${y === on ? 'selected' : ''}>${y}${more(y)}</option>`).join('')}</select></label>`;
const soFar = y => y === F.D?.meta.season ? ' so far' : '';
const toSel = on => yearSel('data-erato', 'Move it to', E.years, on, y => y === F.D?.meta.season ? ' (this season)' : '');
const fig = (b, s, sm) => `<div class="fig"><b>${b}</b><span>${s}</span><small>${sm}</small></div>`;
const change = (a, b) => b == null || !a ? '–' : `${b >= a ? '+' : '−'}${Math.abs(Math.round((b / a - 1) * 100))}%`;
const HOW = 'Every stat moves by how much the whole league did per team game in each season, and by the length of the schedule (16 games through 2020, 17 since). It says nothing about how a player would handle different rules, defenses, or workloads. <a href="/how-it-works/#history-and-draft-charts">How it works</a>.';

function landing() {
  const p = q(), c = E.top[p.get('stat')] ? p.get('stat') : 'passing_yards', to = E.y[p.get('to')] ? +p.get('to') : today();
  const by = n => IDX?.find(r => r[1] === n);
  const list = E.top[c].map(r => ({ r, x: r[7] * rate(c, to) * sched(to) }));
  return hero('Era adjuster', 'What would a 2004 season look like in today\'s NFL? Pick any player since 1999 and move their season to another year, forward or back, and every stat changes with the way the league played.')
    + `<section class="sec"><div class="wrap"><div class="controls">${picker('')}</div><div class="controls"><label class="small">Stat <select data-erastat>${Object.keys(E.top).map(k => `<option value="${k}" ${k === c ? 'selected' : ''}>${LAB[k]}</option>`).join('')}</select></label>${toSel(to)}</div>
    <div class="stack"><div class="card"><h2>Try one of these</h2><div class="rv-grid">${FAMOUS.map(([n, y]) => [by(n), y]).filter(x => x[0]).map(([r, y]) => `<a class="rv-card" href="#era?p=${esc(r[0])}&y=${y}"><b>${esc(r[1])}</b><span>${y} in ${today()}</span></a>`).join('')}</div></div>
    <div class="card flush scroll"><h2>Best seasons since ${E.years[0]}, moved to ${to}: ${LAB[c].toLowerCase()}</h2><table><thead><tr><th>#</th><th class="l stk">Player</th><th class="l">Season</th><th class="l">Team</th><th>Games</th><th>Real</th><th>In ${to}</th></tr></thead><tbody>
      ${list.map(({ r, x }, i) => `<tr><td>${i + 1}</td><td class="l stk"><a href="#era?p=${esc(r[0])}&y=${r[3]}&to=${to === r[3] ? awayFrom(r[3]) : to}">${F.nm(r[1])}</a></td><td class="l nw">${r[3]}${soFar(r[3])}</td><td class="l">${F.tmb(r[4], 1)}</td><td>${r[5]}</td><td>${show(c, r[6])}</td><td><b>${show(c, x)}</b></td></tr>`).join('')}</tbody></table>
      <p class="note">The top ${list.length} seasons against the league they happened in. The order is the same whichever season you pick, because everyone from the same year moves by the same amount.</p></div>
    <div class="card"><h2>${LAB[c]} per team game, by season</h2>${leagueChart(c)}<p class="note">${HOW}</p></div></div></div></section>`;
}
const leagueChart = c => F.lineChart({ aria: `League average ${LAB[c].toLowerCase()} per team game by season`, xName: 'Season', x: E.years.map(y => "'" + String(y).slice(2)), tipX: i => String(E.years[i]), none: 'not kept', fmt: v => v.toFixed(rate(c, today()) < 10 ? 2 : 0), series: [{ name: LAB[c], vals: E.years.map(y => rate(c, y)) }] });

function view() {
  if (!E.years.length) return hero('Era adjuster', 'Move any season since 1999 to another year.') + `<section class="sec"><div class="wrap">${F.empty('Couldn\'t load the league averages', 'Check your connection and try again.')}</div></section>`;
  const p = q(), id = p.get('p'); if (!id) return landing();
  const c = F.careerOf(id), g = c && grp(c.pos), all = c ? seasonsOf(c) : [];
  if (!all.length || !HEAD[g]) return hero(c ? esc(c.name) : 'Era adjuster', 'Move any season since 1999 to another year.') + `<section class="sec"><div class="wrap"><div class="controls">${picker(c?.name || '')}</div>${F.empty('No season to move', `The era adjuster covers quarterbacks, running backs, receivers, tight ends, defenders, and kickers with stats since ${E.years[0]}.`)}</div></section>`;
  const s = all.find(x => x.season === +p.get('y')) || bestOf(c), a = s.season, to = E.y[p.get('to')] ? +p.get('to') : awayFrom(a), nm = esc(c.name);
  const G = v => Math.round((v.games || 0) * sched(to) / sched(a));
  const head = HEAD[g].filter(k => real(s.v, k)), k0 = head[0] || HEAD[g][0];
  const rows = ROWS[g].filter(set => set.some(k => real(s.v, k))).flat().map(k => [LAB[k], real(s.v, k), moved(s.v, k, a, to), k]).filter(r => r[1] || r[2]);
  const pctRow = (n, d, l) => real(s.v, d) ? [[l, s.v[n] / s.v[d] * 100, moved(s.v, d, a, to) ? moved(s.v, n, a, to) / moved(s.v, d, a, to) * 100 : null]] : [];
  const pcts = g === 'QB' ? pctRow('completions', 'attempts', 'Completion %') : g === 'K' ? pctRow('fg_made', 'fg_att', 'Field goal %') : [];
  const fp = OFF.includes(g) ? [F.careerPts(s.v, c.pos), fantasy(s.v, c.pos, a, to)] : null;
  const tr = (l, x, y, f) => `<tr><td class="l">${l}</td><td>${f(x)}</td><td><b>${y == null ? '–' : f(y)}</b></td><td>${f(x) === (y == null ? '' : f(y)) ? 'same' : change(x, y)}</td></tr>`;
  const missing = rows.filter(r => r[2] == null).map(r => r[0].toLowerCase());
  const line = E.years.map(y => moved(s.v, k0, a, y));
  const tot = head.map(k => [0, 0]), body = all.map(x => { const cells = head.map((k, i) => { const r = real(x.v, k), m = moved(x.v, k, x.season, to); tot[i][0] += r; tot[i][1] += m ?? r; return `<td>${show(k, r)}</td><td><b>${show(k, m)}</b></td>`; }).join('');
    return `<tr class="${x === s ? 'me' : ''}"><td class="l stk nw"><a href="#era?p=${esc(id)}&y=${x.season}&to=${to}">${x.season}</a>${soFar(x.season)}</td><td class="l">${F.tmb(x.team, 1)}</td>${cells}</tr>`; }).join('');
  return hero(`${nm}'s ${a} season in ${to}`, `What ${nm} did in ${a}${soFar(a)}, moved to the way the league played in ${to}${soFar(to)}.`,
    `<div class="acts mt"><a class="btn" href="#${F.D?.P?.[id] ? 'p' : 'c'}-${esc(id)}">Player page</a><a class="btn" href="#careers?a=${esc(id)}">Compare careers</a></div><div class="figs">${head.map(k => fig(show(k, moved(s.v, k, a, to)), LAB[k], `${show(k, real(s.v, k))} in ${a}`)).join('')}${fp ? fig(f1(fp[1]), `${F.FMT[F.fmt]} points`, `${f1(fp[0])} in ${a}`) : ''}</div>`)
  + `<section class="sec"><div class="wrap"><div class="controls">${picker(c.name)}</div><div class="controls">${yearSel('data-eray', 'Season', all.map(x => x.season), a, soFar)}${toSel(to)}</div><div class="stack">
    <div class="card flush scroll"><h2>${a} next to ${to}</h2><table><thead><tr><th class="l">Stat</th><th>Real, ${a}</th><th>In ${to}</th><th>Change</th></tr></thead><tbody>
      ${tr('Games', s.v.games, G(s.v), n0)}${rows.map(r => tr(r[0], r[1], r[2], x => show(r[3], x))).join('')}${pcts.map(r => tr(r[0], r[1], r[2], x => f1(x))).join('')}${fp ? tr(`${F.FMT[F.fmt]} points`, fp[0], fp[1], f1) : ''}</tbody></table>
      <p class="note">${missing.length ? `A dash means the free data has no league-wide count of ${missing.join(' or ')} in one of the two seasons. ` : ''}${HOW}</p></div>
    <div class="card"><h2>${a} in every season: ${LAB[k0].toLowerCase()}</h2>${F.lineChart({ aria: `${c.name}'s ${a} ${LAB[k0].toLowerCase()} moved to every season since ${E.years[0]}`, xName: 'Season', x: E.years.map(y => "'" + String(y).slice(2)), tipX: i => `In ${E.years[i]}`, none: 'not kept', fmt: v => show(k0, v), series: [{ name: LAB[k0], vals: line }] })}</div>
    ${all.length > 1 ? `<div class="card flush scroll"><h2>The whole career in ${to}</h2><table><thead><tr><th class="l stk">Season</th><th class="l">Team</th>${head.map(k => `<th>${LAB[k]}</th><th>In ${to}</th>`).join('')}</tr></thead><tbody>${body}
      <tr class="tot"><td class="l stk"><b>Total</b></td><td></td>${tot.map((t, i) => `<td><b>${show(head[i], t[0])}</b></td><td><b>${show(head[i], t[1])}</b></td>`).join('')}</tr></tbody></table>
      <p class="note">As if every season had been played in ${to}. Regular season only.${c.seasons.length > all.length ? ` Seasons before ${E.years[0]} are left out, because Fumbull has no league totals for them.` : ''}</p></div>` : ''}
  </div></div></section>`;
}
// careerOf() already answers with this season alone before a player's past seasons are in, so keep track of who has been loaded
const got = new Set();
const need = () => { const id = q().get('p'), w = [E ? null : load(), id ? (got.has(id) ? null : F.careerLoad(id).catch(() => null).then(() => got.add(id))) : IDX ? null : loadIdx()].filter(Boolean); return w.length ? Promise.all(w) : null; };
F.pages.push({ id: 'era', match: h => h === 'era' || h.startsWith('era?'), nav: 'history', need, view });

/* ---------- career pages: the best season, moved to now (or a season from now, moved back) ---------- */
(F.slots.career ||= []).push(id => {
  if (!E) { load().then(() => { if (location.hash.slice(1).split('?')[0] === 'c-' + id) F.reroute(); }); return ''; }
  const c = F.careerOf(id), g = c && grp(c.pos); if (!c || !HEAD[g] || !seasonsOf(c).length) return '';
  const s = bestOf(c), a = s.season, to = awayFrom(a), head = HEAD[g].filter(k => real(s.v, k)); if (!head.length || s.v.games < 4) return '';
  return `<div class="card"><div class="head"><h2>${a} in the ${to} NFL</h2><a class="small" href="#era?p=${esc(id)}&y=${a}">Era adjuster</a></div><div class="kv">${head.map(k => `<div><span>${LAB[k]}</span><b>${show(k, moved(s.v, k, a, to))}</b><small>${show(k, real(s.v, k))} in ${a}</small></div>`).join('')}</div>
    <p class="note">${esc(c.name)}'s best season, moved to how much the league throws, runs, and scores in ${to}, over a ${sched(to)}-game schedule.</p></div>`;
});

/* ---------- the name box and the menus ---------- */
const LABS = new Map();
const label = r => `${r[1]} (${r[2]}, ${r[3] === r[4] ? r[3] : r[3] + '–' + r[4]})`;
function fill(inp) {
  const v = inp.value.trim().toLowerCase(), dl = document.getElementById('era-names'); if (!dl || v.length < 2 || LABS.has(inp.value.trim())) return;
  if (!IDX) { loadIdx().then(() => { if (document.contains(inp)) fill(inp); }); return; }
  const y = F.D.meta.season, seen = new Set(), out = [];
  for (const r of IDX) if (r[4] >= 1999 && HEAD[grp(r[2])] && r[1].toLowerCase().includes(v)) { seen.add(r[0]); out.push(F.D.P[r[0]] ? [r[0], r[1], r[2], r[3], y, r[5], r[6] + 1e6] : r); }
  for (const p of F.D.players) if (!seen.has(p.id) && p.pos !== 'DST' && p.name.toLowerCase().includes(v)) out.push([p.id, p.name, p.pos, y, y, p.team, 0]);
  out.sort((a, b) => (b[1].toLowerCase().startsWith(v) - a[1].toLowerCase().startsWith(v)) || b[6] - a[6]);
  const top = out.slice(0, 25); top.forEach(r => LABS.set(label(r), r[0]));
  dl.innerHTML = top.map(r => `<option value="${esc(label(r))}"></option>`).join('');
}
document.addEventListener('input', e => { if (e.target.id === 'era-in') fill(e.target); });
document.addEventListener('change', e => {
  const t = e.target, d = t.dataset || {};
  if (d.erato !== undefined) return setQ({ to: t.value });
  if (d.eray !== undefined) return setQ({ y: t.value });
  if (d.erastat !== undefined) return setQ({ stat: t.value });
  if (t.id !== 'era-in') return;
  const v = t.value.trim(), id = LABS.get(v) || [...LABS].find(([k]) => k.toLowerCase().startsWith(v.toLowerCase() + ' ('))?.[1];
  if (id) setQ({ p: id, y: '', stat: '' });
});
F.search.push(s => /\beras?\b|adjust|inflation|today'?s (nfl|game)/.test(s) ? [{ href: '#era', l: 'Era adjuster', s: 'Move any season since 1999 to another year' }] : []);
}
