/* Rookie tracker (#rookies): this season's QB, RB, WR and TE rookies ranked against every rookie class since
   1999 at the same point of the season (running totals through the same week), the closest past rookie
   start for each, the best rookie starts ever through this week, and how the whole class stacks up.
   Data: data/rookies.json (this season's rookie ids and draft slots, daily) and data/rookies-past.json
   (past rookie seasons, week by week, yearly) from scripts/build_rookies.py. Also a card on rookies'
   player pages. */
{
const F = window.Fumbull, esc = (...a) => F.esc(...a);
let R = null, PAST = null, busy = null;
const load = () => busy ||= Promise.all([
  fetch('data/rookies.json').then(r => r.ok ? r.json() : null).catch(() => null),
  fetch('data/rookies-past.json').then(r => r.ok ? r.json() : null).catch(() => null)
]).then(([a, b]) => { R = a || { ids: {} }; PAST = b || { rows: [], weeks: 18 }; });
const POS = ['QB', 'RB', 'WR', 'TE'];
const S = { pos: 'ALL', best: 'WR', all: false };
const YD = { QB: 'Pass yds', RB: 'Scrimmage yds', WR: 'Rec yds', TE: 'Rec yds' };
const n0 = v => Math.round(v).toLocaleString('en-US');
const W = () => Math.min(F.D.meta.lastWeek, PAST.weeks || 18);

// this season's rookies as rows shaped like the past ones: [id, name, pos, season, team, draft, ppr, yds, td, games]
function current() {
  const wk = W(), out = [];
  for (const [id, dr] of Object.entries(R.ids || {})) {
    const p = F.D.P[id]; if (!p || !POS.includes(p.pos)) continue;
    const ws = p.wk.filter(w => w.wk <= wk); if (!ws.length) continue;
    const s = k => ws.reduce((a, w) => a + (w[k] || 0), 0);
    const yds = p.pos === 'QB' ? s('pyd') : p.pos === 'RB' ? s('ryd') + s('yd') : s('yd');
    out.push({ id, name: p.name, pos: p.pos, season: R.season, team: p.team, draft: dr, ppr: s('ppr'), yds, td: s('ptd') + s('rtd') + s('td'), g: ws.length, cur: true, p });
  }
  return out;
}
function past() {
  const i = W() - 1;
  return PAST.rows.filter(r => r[3] !== R.season).map(r => ({ id: r[0], name: r[1], pos: r[2], season: r[3], team: r[4], draft: r[5], ppr: r[6][i], yds: r[7][i], td: r[8][i], g: r[9][i], fin: r[6][r[6].length - 1] }))
    .filter(r => r.g > 0);
}
let memo = null;
function all() {
  const key = `${W()}|${PAST.rows.length}|${Object.keys(R.ids).length}`;
  if (memo?.key === key) return memo;
  const cur = current(), old = past(), rank = {};
  for (const pos of POS) {
    const list = [...old.filter(r => r.pos === pos), ...cur.filter(r => r.pos === pos)].sort((a, b) => b.ppr - a.ppr);
    list.forEach((r, i) => { if (r.cur) rank[r.id] = i + 1; });
    rank[pos] = list;
  }
  for (const r of cur) {
    // the past rookie whose start is closest in fantasy points, and where he finished
    const o = old.filter(x => x.pos === r.pos).sort((a, b) => Math.abs(a.ppr - r.ppr) - Math.abs(b.ppr - r.ppr))[0];
    r.comp = o; r.rank = rank[r.id];
  }
  return memo = { key, cur: cur.sort((a, b) => b.ppr - a.ppr), old, rank };
}
const link = r => `<a href="${r.cur || F.D.P[r.id] ? '#p-' : '#c-'}${esc(r.id)}">${F.nm(r.name)}</a>`;

function classes(M) {
  // a class's strength: fantasy points of its 10 best skill rookies through this week
  const by = {};
  for (const r of [...M.old, ...M.cur]) (by[r.season] ||= []).push(r.ppr);
  const rows = Object.entries(by).map(([s, v]) => [+s, v.sort((a, b) => b - a).slice(0, 10).reduce((a, b) => a + b, 0)]).sort((a, b) => b[1] - a[1]);
  return rows;
}

function view() {
  const M = all(), wk = W(), esc_ = esc;
  if (!M.cur.length) return `<section class="sec"><div class="wrap">${F.empty('No rookies yet', 'The rookie tracker fills in once this year\'s rookies have played.')}</div></section>`;
  const cl = classes(M), crank = cl.findIndex(c => c[0] === R.season) + 1, mx = cl[0][1];
  const top = M.cur[0];
  const full = M.cur.filter(r => S.pos === 'ALL' || r.pos === S.pos), list = S.all ? full : full.slice(0, 25);
  const best = M.rank[S.best].slice(0, 15);
  const ofN = pos => M.rank[pos].length;
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#players">← Players</a><h1>Rookie tracker</h1>
    <p>The ${R.season} rookie class through week ${wk}, ranked against every rookie since 1999 at the same point of their first season.</p>
    <div class="figs">
      <div class="fig"><b>${esc_(top.name)}</b><span>Top rookie so far</span><small>${F.f1(top.ppr)} PPR points, ${F.ord(top.rank)} among ${top.pos} rookies since 1999</small></div>
      <div class="fig"><b>${F.ord(crank)} of ${cl.length}</b><span>Class strength</span><small>Top 10 rookies' points through week ${wk}</small></div>
      <div class="fig"><b>${M.cur.length}</b><span>Rookies who have played</span><small>QB, RB, WR and TE</small></div>
    </div></div></section>
  <section class="sec"><div class="wrap stack">
    <div class="card flush scroll"><h2>The ${R.season} class</h2><div class="controls">${F.seg('rkpos', ['ALL', ...POS], S.pos, 'Position')}</div>
      <table><thead><tr><th class="l">Player</th><th class="l">Pos</th><th class="l">Draft</th><th>G</th><th>PPR pts</th><th>Yards</th><th>TD</th><th>Rank since 1999</th><th class="l">Closest past start</th></tr></thead><tbody>${list.map(r => `<tr><td class="l">${link(r)} <span class="mute small">${esc(r.team)}</span></td><td class="l">${esc(r.pos)}</td><td class="l small">${esc(r.draft)}</td><td>${r.g}</td><td><b>${F.f1(r.ppr)}</b></td><td>${n0(r.yds)} <span class="mute small">${YD[r.pos].split(' ')[0].toLowerCase()}</span></td><td>${r.td}</td><td>${F.ord(r.rank)} <span class="mute small">of ${ofN(r.pos)}</span></td><td class="l small">${r.comp && r.ppr >= 20 ? `${link(r.comp)} ${r.comp.season} <span class="mute">(${F.f1(r.comp.ppr)}, finished with ${F.f1(r.comp.fin)})</span>` : ''}</td></tr>`).join('')}</tbody></table>
      ${full.length > 25 ? `<p class="note"><button class="btn ghost" data-rkall>${S.all ? 'Show the top 25' : `Show all ${full.length} rookies`}</button></p>` : ''}
      <p class="note">Running totals through week ${wk}, regular season, PPR scoring for everyone. Yards are passing yards for QBs, rushing plus receiving for RBs, receiving for WRs and TEs; TDs count every kind. Rank is against the best rookies of every class since 1999 at the same position (the top 10 QBs, 24 RBs, 30 WRs and 12 TEs of each class). Closest past start is shown from 20 points up.</p></div>
    <div class="card flush scroll"><h2>Best rookie starts through week ${wk}</h2><div class="controls">${F.seg('rkbest', POS, S.best, 'Position')}</div>
      <table><thead><tr><th>#</th><th class="l">Player</th><th class="l">Season</th><th class="l">Draft</th><th>G</th><th>PPR pts</th><th>${YD[S.best]}</th><th>TD</th><th>Finished with</th></tr></thead><tbody>${best.map((r, i) => `<tr class="${r.cur ? 'me' : ''}"><td>${i + 1}</td><td class="l">${link(r)} <span class="mute small">${esc(r.team)}</span></td><td class="l">${r.season}</td><td class="l small">${esc(r.draft)}</td><td>${r.g}</td><td><b>${F.f1(r.ppr)}</b></td><td>${n0(r.yds)}</td><td>${r.td}</td><td>${r.cur ? '<span class="mute small">this season</span>' : F.f1(r.fin)}</td></tr>`).join('')}</tbody></table>
      <p class="note">Highlighted rows are this year's rookies. "Finished with" is that rookie's whole regular season in PPR points.</p></div>
    <div class="card"><h2>Class strength through week ${wk}</h2><p class="mute small">Fantasy points of each class's 10 best QB, RB, WR and TE rookies at this point of the season.</p>
      ${cl.map(([s, v]) => `<div class="tdbar rkbar${s === R.season ? ' me' : ''}"><span class="l">${s === R.season ? `<b>${s}</b>` : `<a href="#s-${s}">${s}</a>`}</span><span class="tdtrack"><i style="width:${(v / mx * 100).toFixed(1)}%"></i></span><span class="r"><b>${n0(v)}</b></span></div>`).join('')}</div>
  </div></section>`;
}

document.addEventListener('click', e => {
  if (location.hash !== '#rookies') return;
  const a = e.target.closest('[data-rkpos]'), b = e.target.closest('[data-rkbest]');
  if (a) { S.pos = a.dataset.rkpos; F.route(true); }
  if (b) { S.best = b.dataset.rkbest; F.route(true); }
  if (e.target.closest('[data-rkall]')) { S.all = !S.all; F.route(true); }
});

(F.slots.player ||= []).push(p => {
  if (!R || !PAST) { load().then(() => { if (location.hash === '#p-' + p.id) F.route(true); }); return ''; }
  if (!R.ids?.[p.id]) return '';
  const r = all().cur.find(x => x.id === p.id); if (!r || r.ppr < 5) return '';
  const wk = W();
  return `<div class="card"><div class="head"><h2>Rookie tracker</h2><a class="more" href="#rookies">Whole class →</a></div>
    <p>${F.f1(r.ppr)} PPR points through week ${wk}: the <b>${F.ord(r.rank)} best start</b> by a ${esc(r.pos)} rookie since 1999 (of ${all().rank[r.pos].length}).${r.comp && r.ppr >= 20 ? ` Closest past start: ${link(r.comp)} in ${r.comp.season} (${F.f1(r.comp.ppr)} through week ${wk}), who finished with ${F.f1(r.comp.fin)}.` : ''}</p></div>`;
});

F.pages.push({ id: 'rookies', match: h => h === 'rookies', nav: 'players', need: () => R && PAST ? null : load(), view });
F.search.push(q => /rookie/.test(q) ? [{ href: '#rookies', l: 'Rookie tracker', s: 'This class against every rookie class since 1999' }] : []);
}
