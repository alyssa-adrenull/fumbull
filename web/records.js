/* Records and milestones tracker (#milestones): players close to round-number career and season
   marks, and anyone on pace to chase the best single season since 1999. Data: data/milestones.json
   from scripts/build_milestones.py (daily refresh). Also a card on player pages ('player' slot) and
   a home-page line while something could fall this week. */
{
const F = window.Fumbull, esc = (...a) => F.esc(...a);
let M = null, busy = null;
const load = () => busy ||= fetch('data/milestones.json').then(r => r.ok ? r.json() : { items: [] }).catch(() => ({ items: [] })).then(d => { M = d; });
const S = { pos: 'ALL' };
const n0 = v => Math.round(v).toLocaleString('en-US');
const ETA = { week: 'Could happen this week', season: 'On pace this season', close: 'Just out of reach on pace' };
const games = i => Math.max(1, Math.ceil(i.need / i.rate));
const what = i => i.kind === 'record'
  ? `Most ${i.label} in a season since 1999: ${n0(i.target)} (${esc(i.holder[1])}, ${i.holder[0]})`
  : `${n0(i.target)} ${i.kind === 'career' ? 'career' : 'season'} ${i.label}`;
const when = i => i.kind === 'record' ? `On pace for ${n0(i.pace)} with ${i.games_left} game${i.games_left === 1 ? '' : 's'} left` : i.eta === 'week' ? `Needs ${n0(i.need)}, averages ${F.f1(i.rate)} a game` : `Needs ${n0(i.need)}: about ${games(i)} game${games(i) === 1 ? '' : 's'} at his pace, ${i.games_left} left`;
const row = (i, name = true) => `<tr><td class="l">${name ? `<a href="#p-${esc(i.id)}">${F.nm(i.name)}</a> <span class="mute small">${esc(i.pos)} ${esc(i.team)}</span>` : ''}</td><td class="l">${i.kind === 'record' ? '🏆 ' : ''}${what(i)}</td><td><span class="ms-bar"><i style="width:${Math.min(100, i.cur / i.target * 100).toFixed(1)}%"></i></span> ${n0(i.cur)}</td><td class="l small">${when(i)}</td></tr>`;
const table = (rows, name = true) => `<table class="ms"><thead><tr><th class="l">${name ? 'Player' : '<span class="vh">Player</span>'}</th><th class="l">Milestone</th><th>So far</th><th class="l">Outlook</th></tr></thead><tbody>${rows.map(i => row(i, name)).join('')}</tbody></table>`;

function view() {
  const its = M.items.filter(i => S.pos === 'ALL' || i.pos === S.pos);
  const rec = its.filter(i => i.kind === 'record');
  const sec = k => { const r = its.filter(i => i.kind !== 'record' && i.eta === k); return r.length ? `<div class="card flush scroll"><h2>${ETA[k]}</h2>${table(r)}</div>` : ''; };
  const rb = Object.entries(M.records || {}).map(([k, r]) => `<tr><td class="l">${esc(k.replace(/_/g, ' ').replace('tds', 'TDs'))}</td><td class="l"><b>${n0(r[3])}</b></td><td class="l">${esc(r[1])}, ${r[0]} ${esc(r[2])}</td></tr>`).join('');
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#players">← Players</a><h1>Records and milestones</h1><p>Who's about to reach a round-number career or season mark, and who's chasing the best single season since 1999, going into week ${M.week}. Career totals include every season since 1999, which covers every active player's whole career.</p></div></section>
  <section class="sec"><div class="wrap stack"><div class="controls">${F.seg('mspos', ['ALL', 'QB', 'RB', 'WR', 'TE'], S.pos, 'Position')}</div>
    ${rec.length ? `<div class="card flush scroll"><h2>Record chase</h2>${table(rec)}<p class="note">Players whose pace would land within 8% of the best season since 1999.</p></div>` : ''}
    ${sec('week')}${sec('season')}${sec('close')}
    <div class="card flush scroll"><h2>Best single seasons since 1999</h2><table><thead><tr><th class="l">Stat</th><th class="l">Record</th><th class="l">Held by</th></tr></thead><tbody>${rb}</tbody></table><p class="note">Regular season only. Fumbull's history starts in 1999, so older records aren't counted.</p></div>
    <p class="note">"Pace" is this season's per-game average times the games his team has left. Players who haven't played in the last few weeks are left out.</p></div></section>`;
}
document.addEventListener('click', e => {
  if (!location.hash.startsWith('#milestones')) return;
  const b = e.target.closest('[data-mspos]'); if (!b) return;
  S.pos = b.dataset.mspos; F.route(true);
});
(F.slots.player ||= []).push(p => {
  if (!M) { load().then(() => { if (location.hash === '#p-' + p.id) F.route(true); }); return ''; }
  const r = M.items.filter(i => i.id === p.id);
  return r.length ? `<div class="card flush scroll"><h2>Milestone watch</h2>${table(r, false)}<p class="note"><a href="#milestones">Everyone chasing a milestone →</a></p></div>` : '';
});
(F.slots.home ||= []).push(() => {
  if (!M) { load().then(() => { if (!location.hash || location.hash === '#home') F.route(true); }); return ''; }
  const wk = M.items.filter(i => i.eta === 'week' && i.kind !== 'record');
  if (!wk.length) return '';
  const top = wk.slice(0, 3).map(i => `${esc(i.name)} (${n0(i.target)} ${i.kind === 'career' ? 'career ' : ''}${i.label})`).join(', ');
  return `<a class="card tv-home" href="#milestones"><b>Milestone watch</b><span>${wk.length} could fall this week: ${top}${wk.length > 3 ? ' and more' : ''}.</span><span class="tv-go">See all →</span></a>`;
});
F.pages.push({ id: 'milestones', match: h => h === 'milestones', nav: 'players', need: () => M ? null : load(), view });
F.search.push(q => /record|milestone|chase|career high/.test(q) ? [{ href: '#milestones', l: 'Records and milestones', s: 'Who is close to a big number' }] : []);
}
