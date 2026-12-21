/* Defense deep dive (#defense, #defense-<team>, and a card on team pages): each defense's pass rush,
   coverage, which receiver positions hurt them, where on the field passes beat them, run defense by
   direction, third downs, and red zone, ranked 1-32 (1 = stingiest). Data: data/defense.json from
   scripts/build_defense.py (daily, nflverse play-by-play). Fantasy points allowed by position come from
   teams.json. */
{
const F = window.Fumbull, { esc } = F;
let X = null, busy = null;
const load = () => busy ||= F.getJSON('defense.json').then(d => { X = d || { teams: {}, lg: {} }; });
const S = { sort: 'epa_db', dir: 1 };
const v = (o, k) => o?.[k]?.[0];
const n = (o, k) => o?.[k]?.[1] || 0;
const P = x => x == null ? '–' : (x * 100).toFixed(1) + '%';
const D1 = x => x == null ? '–' : x.toFixed(1);
const E = x => x == null ? '–' : (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x).toFixed(2);
const name = id => F.D.T[id]?.name || id;
// [key, label, format, lower is better for the defense?, tip]
const COLS = [
  ['epa_db', 'EPA per dropback', E, true, 'Expected points added per pass play (sacks and scrambles included). Lower is better for a defense.'],
  ['sack', 'Sack rate', P, false, 'Sacks per dropback.'],
  ['hit', 'QB hit rate', P, false, 'Sacks plus QB hits per dropback.'],
  ['cmp', 'Comp % allowed', P, true, 'Completion percentage allowed.'],
  ['ypa', 'Yards per attempt', D1, true, 'Passing yards allowed per pass attempt.'],
  ['cpoe', 'CPOE allowed', x => x == null ? '–' : (x > 0 ? '+' : '') + x.toFixed(1), true, 'Completion percentage over expected allowed: how much more often throws are caught than their difficulty suggests.'],
  ['exp_p', '20+ yd passes', P, true, 'Share of pass attempts that gain 20 yards or more.'],
  ['epa_rush', 'EPA per rush', E, true, 'Expected points added per designed run. Lower is better.'],
  ['ypc', 'Yards per carry', D1, true, 'Rushing yards allowed per carry (designed runs).'],
  ['stuff', 'Stuff rate', P, false, 'Runs stopped at or behind the line.'],
  ['third', '3rd down %', P, true, 'Third downs the offense converted.'],
  ['rz_td', 'Red zone TD %', P, true, 'Drives reaching the 20 that ended in a touchdown.']
];
const rank = (id, k, low) => { const all = Object.entries(X.teams).map(([t, o]) => [t, v(o, k)]).filter(x => x[1] != null).sort((a, b) => low ? a[1] - b[1] : b[1] - a[1]); return all.findIndex(x => x[0] === id) + 1; };
const rk = r => `<span class="pv-rk${r <= 8 ? ' good' : r >= 25 ? ' bad' : ''}" title="${F.ord(r)} of 32">${F.ord(r)}</span>`;
const col = k => COLS.find(c => c[0] === k);

function leagueView() {
  const ids = Object.keys(X.teams).filter(id => F.D.T[id]);
  const c = col(S.sort) || COLS[0];
  ids.sort((a, b) => S.sort === 'team' ? name(a).localeCompare(name(b)) * S.dir : ((v(X.teams[a], c[0]) ?? 0) - (v(X.teams[b], c[0]) ?? 0)) * (c[3] ? 1 : -1) * S.dir);
  const th = (k, l, tip) => `<th${k === 'team' ? ' class="l stk"' : ''}><button class="tdsort${S.sort === k ? ' on' + (S.dir < 0 ? ' up' : '') : ''}" data-dfsort="${k}" title="${esc(tip || '')}">${esc(l)}</button></th>`;
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#teams">← Teams</a><h1>Defense deep dive</h1><p>Every defense this season: pass rush, coverage, run defense, third downs, and the red zone. Sorted best first; click a column to re-sort and a team for its full breakdown, including which positions it gives up the most to and where passes beat it.</p></div></section>
  <section class="sec"><div class="wrap stack"><div class="card flush scroll"><h2>Every defense</h2>
    <table class="tdt"><thead><tr>${th('team', 'Team')}${COLS.map(c => th(c[0], c[1], c[4])).join('')}</tr></thead><tbody>${ids.map(id => { const t = X.teams[id];
      return `<tr><td class="l stk"><a href="#defense-${esc(id)}">${F.tmb(id)}${esc(name(id))}</a></td>${COLS.map(c => { const r = rank(id, c[0], c[3]); return `<td class="${r <= 8 ? 'good' : r >= 25 ? 'bad' : ''}">${c[2](v(t, c[0]))}</td>`; }).join('')}</tr>`; }).join('')}
    <tr class="tdlg"><td class="l stk"><b>League</b></td>${COLS.map(c => `<td><b>${c[2](v(X.lg, c[0]))}</b></td>`).join('')}</tr></tbody></table>
    <p class="note">Green: top 8 defenses on that number. Red: bottom 8. Regular season and playoffs, from nflverse play-by-play.</p></div></div></section>`;
}

function zones(t, L) {
  const lens = [['deep', 'Deep (15+ air yards)'], ['short', 'Short']], locs = ['left', 'middle', 'right'];
  const cell = (len, loc) => { const k = `z_${len}_${loc}`, e = v(t, k + '_epa'), le = v(L, k + '_epa'), cnt = n(t, k + '_epa');
    const d = e != null && le != null ? e - le : 0, a = Math.min(1, Math.abs(d) / 0.35) * 22;
    const bg = cnt >= 8 && a >= 4 ? ` data-s="background:color-mix(in srgb, ${d > 0 ? 'var(--bad, #B4412B)' : 'var(--bar)'} ${a.toFixed(0)}%, transparent)"` : '';
    return `<td${bg} title="${cnt} throws. League EPA ${E(le)}"><b>${E(e)}</b><small>${P(v(t, k + '_cmp'))} caught · ${D1(v(t, k + '_ypa'))} yds/att</small><small>${cnt} throws</small></td>`; };
  return `<table class="tdgrid dfz"><thead><tr><th class="l">EPA per throw</th>${locs.map(l => `<th>${l[0].toUpperCase() + l.slice(1)}</th>`).join('')}</tr></thead><tbody>${lens.map(([len, l]) => `<tr><th class="l">${l}</th>${locs.map(loc => cell(len, loc)).join('')}</tr>`).join('')}</tbody></table>`;
}

function teamView(id) {
  const t = X.teams[id], L = X.lg, tm = F.D.T[id];
  if (!t || !tm) return F.notFound();
  const fig = (k, label) => { const c = col(k), r = rank(id, k, c[3]); return `<div class="fig"><b>${c[2](v(t, k))}</b><span>${esc(label || c[1])}</span><small>${F.ord(r)} of 32 · league ${c[2](v(L, k))}</small></div>`; };
  const row = k => { const c = col(k); return `<div class="tdsplit"><span>${esc(c[1])}</span><b>${c[2](v(t, k))}</b><small class="mute">${rk(rank(id, k, c[3]))} · lg ${c[2](v(L, k))}</small></div>`; };
  const g = t.g || 1, lg2 = (L.g || 1) * 2;
  const posRow = ps => { const tg = n(t, `t_${ps}_cmp`), ltg = n(L, `t_${ps}_cmp`);
    const al = tm.allowed?.[ps], ar = tm.allowedRank?.[ps];
    return `<tr><td class="l"><b>${ps}s</b></td><td>${F.f1(tg / g)} <span class="mute small">lg ${F.f1(ltg / lg2)}</span></td><td>${P(v(t, `t_${ps}_cmp`))}</td><td>${D1(v(t, `t_${ps}_ypt`))} <span class="mute small">lg ${D1(v(L, `t_${ps}_ypt`))}</span></td><td>${E(v(t, `t_${ps}_epa`))}</td><td>${n(t, `t_${ps}_td`) ? Math.round(v(t, `t_${ps}_td`) * n(t, `t_${ps}_td`)) : 0}</td><td>${al != null ? `${F.f1(al)} ${ar ? `<span class="pv-rk${ar <= 8 ? ' good' : ar >= 25 ? ' bad' : ''}" title="${ar === 1 ? 'Toughest' : F.ord(ar) + ' toughest'} on ${ps}s">${ar <= 8 ? 'tough' : ar >= 25 ? 'soft' : 'avg'}</span>` : ''}` : '–'}</td></tr>`; };
  const worst = ['WR', 'TE', 'RB'].map(ps => [ps, (v(t, `t_${ps}_epa`) ?? 0) - (v(L, `t_${ps}_epa`) ?? 0)]).sort((a, b) => b[1] - a[1])[0];
  const run = loc => `<div class="tdsplit"><span>Runs ${loc}</span><b>${D1(v(t, `r_${loc}_ypc`))} yds</b><small class="mute">${E(v(t, `r_${loc}_epa`))} EPA · lg ${D1(v(L, `r_${loc}_ypc`))} yds</small></div>`;
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#defense">← All defenses</a><p class="pv-k">Defense deep dive · ${F.D.meta.season}</p><h1>${F.tmb(id)}${esc(tm.name)} defense</h1>
    <p>Ranked 1 to 32, where 1 is the stingiest. Biggest soft spot by position: <b>${worst[0]}s</b> (${E(worst[1] + (v(L, `t_${worst[0]}_epa`) ?? 0))} EPA per target, league ${E(v(L, `t_${worst[0]}_epa`))}).</p>
    <div class="figs">${fig('epa_db', 'EPA per dropback allowed')}${fig('epa_rush', 'EPA per rush allowed')}${fig('sack')}${fig('third', '3rd downs converted')}</div></div></section>
  <section class="sec"><div class="wrap stack">
    <div class="grid2">
      <div class="card"><h2>Pass rush</h2><div class="tdsplits">${row('sack')}${row('hit')}</div><p class="note">QB hits include sacks. Pressure counts beyond hits and sacks aren't in the public play-by-play.</p></div>
      <div class="card"><h2>Coverage</h2><div class="tdsplits">${row('cmp')}${row('ypa')}${row('cpoe')}${row('exp_p')}<div class="tdsplit"><span>Deep ball comp %</span><b>${P(v(t, 'deep_cmp'))}</b><small class="mute">lg ${P(v(L, 'deep_cmp'))}</small></div><div class="tdsplit"><span>YAC per catch</span><b>${D1(v(t, 'yac'))}</b><small class="mute">lg ${D1(v(L, 'yac'))}</small></div></div></div>
    </div>
    <div class="card flush scroll"><h2>Who they give up to</h2><table><thead><tr><th class="l">Targets to</th><th>Per game</th><th>Caught</th><th>Yds per target</th><th>EPA per target</th><th>TDs</th><th>Fantasy pts allowed per game</th></tr></thead><tbody>${['WR', 'TE', 'RB'].map(posRow).join('')}</tbody></table>
      <p class="note">Fantasy points allowed are PPR per game to each position (from all of their players), with "tough" for a top-8 defense against that position and "soft" for a bottom 8.</p></div>
    <div class="card flush scroll"><h2>Where passes beat them</h2>${zones(t, X.lg)}<p class="note">Expected points added per throw to each part of the field (lower is better for the defense). Red: worse than the league there. Teal: better. Zones with fewer than 8 throws aren't shaded.</p></div>
    <div class="grid2">
      <div class="card"><h2>Run defense</h2><div class="tdsplits">${row('epa_rush')}${row('ypc')}${row('stuff')}<div class="tdsplit"><span>10+ yard runs</span><b>${P(v(t, 'exp_r'))}</b><small class="mute">lg ${P(v(L, 'exp_r'))}</small></div></div><div class="tdsplits">${run('left')}${run('middle')}${run('right')}</div></div>
      <div class="card"><h2>Situations</h2><div class="tdsplits">${row('third')}<div class="tdsplit"><span>3rd and 7+ converted</span><b>${P(v(t, 'third_long'))}</b><small class="mute">lg ${P(v(L, 'third_long'))}</small></div>${row('rz_td')}<div class="tdsplit"><span>Interceptions per attempt</span><b>${P(v(t, 'int'))}</b><small class="mute">lg ${P(v(L, 'int'))}</small></div></div></div>
    </div>
    <p class="note">Regular season and playoffs, ${t.g} games, from nflverse play-by-play. Runs are designed runs (scrambles count as dropbacks). <a href="#t-${esc(id)}">Back to the ${esc(tm.name)} page</a> · <a href="#defense">Every defense</a></p>
  </div></section>`;
}

function view(h) {
  if (!Object.keys(X.teams || {}).length) return `<section class="sec"><div class="wrap">${F.empty('No play-by-play yet', 'The defense pages fill in once this season\'s play-by-play is in.')}</div></section>`;
  return h.startsWith('defense-') ? teamView(h.slice(8).toUpperCase()) : leagueView();
}

document.addEventListener('click', e => {
  if (location.hash !== '#defense') return;
  const b = e.target.closest('[data-dfsort]'); if (!b) return;
  const k = b.dataset.dfsort; S.dir = S.sort === k ? -S.dir : 1; S.sort = k; F.route(true);
});
F.slots.team = [...(F.slots.team || []), tm => {
  if (!X) { load().then(() => { if (F.onTeam(tm.id, 1)) F.route(true); }); return ''; }
  return X.teams[tm.id] ? card(k => [v(X.teams[tm.id], k), rank(tm.id, k, col(k)[3]), 32], tm.id) : '';
}];
F.slots.teamPast = [...(F.slots.teamPast || []), p => { const me = p.X.def[p.id]; return me ? card(k => [me[k], 1 + Object.values(p.X.def).filter(o => col(k)[3] ? o[k] < me[k] : o[k] > me[k]).length, p.n]) : ''; }];
// get(stat) gives [value, rank, teams ranked]
function card(get, link) {
  const sp = k => { const c = col(k), [x, r, n] = get(k); return `<div class="tdsplit"><span>${esc(c[1])}</span><b>${c[2](x)}</b><small class="mute">${rk(r)} of ${n}</small></div>`; };
  return `<div class="card"><div class="head"><h2>Defense</h2>${link ? `<a class="more" href="#defense-${esc(link)}">Defense deep dive</a>` : ''}</div><div class="tdsplits">${sp('epa_db')}${sp('epa_rush')}${sp('sack')}${sp('third')}</div></div>`;
}
F.pages.push({ id: 'defense', match: h => h === 'defense' || h.startsWith('defense-'), nav: 'teams', need: () => X ? null : load(), view });
F.search.push(q => /defen|pass rush|coverage|sack rate/.test(q) ? [{ href: '#defense', l: 'Defense deep dive', s: 'Pass rush, coverage, run defense, soft spots' }] : []);
}
