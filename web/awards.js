/* Season awards race (#awards): Fumbull's own odds for MVP, Offensive and Defensive Player of the Year, and
   Offensive and Defensive Rookie of the Year, from this season's stats. Each award has a simple score
   (below), the top 12 are compared, and the gap between them turns into a chance that grows more certain
   as the season goes on. A stats model, not betting odds and not a prediction of how voters will think.
   Data: players.json, rookies.json (rookie ids) and awards.json (defenders, scripts/build_awards.py). */
{
const F = window.Fumbull, esc = (...a) => F.esc(...a);
let A = null, RK = null, busy = null;
const load = () => busy ||= Promise.all([
  fetch('data/awards.json').then(r => r.ok ? r.json() : null).catch(() => null),
  fetch('data/rookies.json').then(r => r.ok ? r.json() : null).catch(() => null)
]).then(([a, r]) => { A = a || { cols: [], def: [] }; RK = r || { ids: {} }; });
const S = { all: {} };
const SKILL = ['QB', 'RB', 'WR', 'TE'];
const sum = (p, k) => p.wk.reduce((a, w) => a + (w[k] || 0), 0);
const epa = p => sum(p, 'pepa') + sum(p, 'repa') + sum(p, 'cepa');
const winPct = t => t ? (t.w + t.t / 2) / Math.max(1, t.w + t.l + t.t) : 0.5;
const n0 = v => Math.round(v).toLocaleString('en-US');

function offLine(p) {
  if (p.pos === 'QB') return `${n0(sum(p, 'pyd'))} pass yds, ${sum(p, 'ptd')} TD, ${sum(p, 'int')} INT${sum(p, 'ryd') >= 150 ? `, ${n0(sum(p, 'ryd'))} rush yds` : ''}`;
  const sc = sum(p, 'ryd') + sum(p, 'yd'), td = sum(p, 'rtd') + sum(p, 'td');
  return p.pos === 'RB' ? `${n0(sum(p, 'ryd'))} rush yds, ${n0(sum(p, 'yd'))} rec yds, ${td} TD` : `${sum(p, 'rec')} catches, ${n0(sc)} yds, ${td} TD`;
}
const defIx = k => 7 + A.cols.indexOf(k);
const dv = (r, k) => r[defIx(k)] || 0;
const defScore = r => dv(r, 'def_sacks') * 4 + dv(r, 'def_qb_hits') * 0.8 + dv(r, 'def_tackles_for_loss') * 1.5 + dv(r, 'def_interceptions') * 5 + dv(r, 'def_pass_defended') * 1.2
  + dv(r, 'def_fumbles_forced') * 3 + dv(r, 'fumble_recovery_opp') * 2 + dv(r, 'def_tds') * 6 + dv(r, 'def_safeties') * 3 + (dv(r, 'def_tackles_solo') + dv(r, 'def_tackle_assists') / 2) * 0.25;
const defLine = r => [dv(r, 'def_sacks') ? `${dv(r, 'def_sacks')} sacks` : '', dv(r, 'def_interceptions') ? `${dv(r, 'def_interceptions')} INT` : '', dv(r, 'def_tackles_for_loss') ? `${dv(r, 'def_tackles_for_loss')} TFL` : '',
  dv(r, 'def_pass_defended') ? `${dv(r, 'def_pass_defended')} PD` : '', dv(r, 'def_fumbles_forced') ? `${dv(r, 'def_fumbles_forced')} FF` : '', `${n0(dv(r, 'def_tackles_solo') + dv(r, 'def_tackle_assists'))} tackles`].filter(Boolean).join(', ');

// scores -> chances: the top 12, spread by how far each is above the pack, sharper later in the season
function odds(list) {
  const top = list.sort((a, b) => b.s - a.s).slice(0, 12); if (!top.length) return [];
  const m = top.reduce((a, x) => a + x.s, 0) / top.length, sd = Math.sqrt(top.reduce((a, x) => a + (x.s - m) ** 2, 0) / top.length) || 1;
  const prog = Math.min(1, F.D.meta.lastWeek / 18), k = 0.6 + 1.3 * prog;
  const e = top.map(x => Math.exp(k * (x.s - m) / sd)), tot = e.reduce((a, b) => a + b, 0);
  top.forEach((x, i) => { x.c = e[i] / tot; });
  return top;
}

function races() {
  const D = F.D, T = D.T, gp = D.meta.lastWeek;
  const off = D.players.filter(p => SKILL.includes(p.pos) && p.wk.length >= Math.max(3, gp / 2));
  const mvp = odds(off.map(p => ({ p, s: epa(p) * (0.5 + winPct(T[p.team])) * (p.pos === 'QB' ? 1 : 0.55), why: `${offLine(p)}. ${F.sgn(epa(p), 0)} EPA; ${esc(p.team)} ${T[p.team] ? F.rec(T[p.team]) : ''}` })));
  const prod = p => sum(p, 'std') + 0.5 * epa(p);
  const opoy = odds(off.map(p => ({ p, s: prod(p) * (p.pos === 'QB' ? 0.7 : 1), why: `${offLine(p)}. ${F.sgn(epa(p), 0)} EPA` })));
  const rk = id => !!RK.ids?.[id];
  const oroy = odds(D.players.filter(p => SKILL.includes(p.pos) && rk(p.id) && p.wk.length >= 3).map(p => ({ p, s: prod(p), why: `${offLine(p)}. ${esc(RK.ids[p.id])}` })));
  const dpoy = odds(A.def.map(r => ({ r, s: defScore(r), why: defLine(r) })));
  const droy = odds(A.def.filter(r => r[5]).map(r => ({ r, s: defScore(r), why: `${defLine(r)}. ${esc(r[6])}` })));
  return [
    ['mvp', 'Most Valuable Player', mvp, 'Total EPA (expected points added) passing, rushing and receiving, scaled up for a winning team. Non-quarterbacks count at a little over half, as voters weigh them.'],
    ['opoy', 'Offensive Player of the Year', opoy, 'Standard fantasy points plus half of total EPA: raw production with a nod to efficiency. Quarterbacks count at 70% since the award usually goes elsewhere.'],
    ['dpoy', 'Defensive Player of the Year', dpoy, 'Sacks ×4, interceptions ×5, forced fumbles ×3, defensive TDs ×6, tackles for loss ×1.5, passes defended ×1.2, QB hits ×0.8, fumble recoveries ×2, plus a little for tackles.'],
    ['oroy', 'Offensive Rookie of the Year', oroy, 'The Offensive Player of the Year score, rookies only.'],
    ['droy', 'Defensive Rookie of the Year', droy, 'The Defensive Player of the Year score, rookies only.']
  ];
}

function card([id, title, list, how]) {
  const show = S.all[id] ? list : list.slice(0, 6), lead = list[0];
  const who = x => x.p ? `${F.pLink(x.p)} <span class="mute small">${esc(x.p.pos)} ${esc(x.p.team)}</span>` : `<a href="#p-${esc(x.r[0])}">${F.nm(x.r[1])}</a> <span class="mute small">${esc(x.r[2])} ${esc(x.r[3])}</span>`;
  return `<div class="card flush scroll aw" id="aw-${id}"><div class="head"><h2>${esc(title)}</h2>${lead ? `<span class="mute small">Favourite: <b>${esc((lead.p || {}).name || lead.r[1])}</b></span>` : ''}</div>
    <table><thead><tr><th>#</th><th class="l">Player</th><th>Chance</th><th class="l">Case</th></tr></thead><tbody>${show.map((x, i) => `<tr><td>${i + 1}</td><td class="l">${who(x)}</td><td><span class="aw-bar"><i style="width:${(x.c * 100).toFixed(1)}%"></i></span> <b>${x.c >= 0.995 ? '>99' : x.c < 0.005 ? '<1' : Math.round(x.c * 100)}%</b></td><td class="l small">${x.why}</td></tr>`).join('') || '<tr><td colspan="4" class="empty">Not enough games yet.</td></tr>'}</tbody></table>
    ${list.length > 6 ? `<p class="note"><button class="btn ghost" data-awall="${id}">${S.all[id] ? 'Show the top 6' : 'Show the top 12'}</button></p>` : ''}
    <p class="note">How it's scored: ${esc(how)}</p></div>`;
}

function view() {
  const R = races(), wk = F.D.meta.lastWeek;
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#players">← Players</a><h1>Awards race</h1><p>Fumbull's odds for the ${F.D.meta.season} season awards through week ${wk}, worked out from the stats alone. The chances get sharper as the season goes on.</p>
    <div class="figs">${R.filter(r => r[2][0]).map(([id, t, l]) => `<a class="fig" href="#awards" data-awjump="${id}"><b>${esc((l[0].p || {}).name || l[0].r[1])}</b><span>${esc(t)}</span><small>${Math.round(l[0].c * 100)}% chance</small></a>`).join('')}</div></div></section>
  <section class="sec"><div class="wrap stack">${R.map(card).join('')}
    <p class="note">A stats model for fun: real awards are voted on by media members, who also weigh narrative, team success and the season's story. These aren't betting odds. See <a href="/terms/">terms</a>.</p></div></section>`;
}

document.addEventListener('click', e => {
  if (location.hash !== '#awards') return;
  const a = e.target.closest('[data-awall]'), j = e.target.closest('[data-awjump]');
  if (a) { S.all[a.dataset.awall] = !S.all[a.dataset.awall]; F.route(true); }
  if (j) { e.preventDefault(); document.getElementById('aw-' + j.dataset.awjump)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
});
F.pages.push({ id: 'awards', match: h => h === 'awards', nav: 'players', need: () => A ? null : load(), view });
F.search.push(q => /award|mvp|rookie of|player of the year|dpoy|opoy|roy/.test(q) ? [{ href: '#awards', l: 'Awards race', s: 'MVP, OPOY, DPOY and Rookie of the Year odds' }] : []);
}
