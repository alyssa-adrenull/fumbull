/* Head-to-head history (#h2h, #h2h-<A>-<B>): every meeting between two franchises since 1999, playoffs
   included, with the series record, streaks, biggest wins, and the best passing, rushing, and receiving
   games in the series. Data: data/series/<A>-<B>.json and data/series/index.json from
   scripts/build_series.py (full rebuild yearly, this season's games daily). Also a "Series records"
   card on team pages and a link from matchup previews. */
{
const F = window.Fumbull, { esc } = F;
const fr = t => F.FR[t] || t;
const RD = { WC: 'Wild card', DIV: 'Divisional', CON: 'Conf. title', SB: 'Super Bowl' };
const KIND = { p: 'Passing', r: 'Rushing', c: 'Receiving' };
let IDX = null, idxBusy = null;
const PAIR = {}, busy = {};
const S = { kind: 'p', all: false };
const key = (a, b) => [a, b].sort().join('-');
const loadIdx = () => idxBusy ||= F.getJSON('series/index.json').then(d => d || ({ pairs: {} })).then(d => { IDX = d; });
const loadPair = k => busy[k] ||= F.getJSON(`series/${k}.json`).then(d => { PAIR[k] = d || { games: [] }; });
const parse = h => { const m = /^h2h-([a-z]{2,3})-([a-z]{2,3})$/i.exec(h); return m ? [m[1].toUpperCase(), m[2].toUpperCase()] : null; };
const ok = id => !!F.D.T[id];
const name = id => F.D.T[id]?.name || id;
const pl = (id, nm) => `<a href="${F.D.P[id] ? '#p-' : '#c-'}${esc(id)}">${F.nm(nm)}</a>`;
const line = l => l[0] === 'p' ? `${l[6]}/${l[7]}, ${l[4]} yds, ${l[5]} TD${l[9] ? `, ${l[9]} INT` : ''}`
  : l[0] === 'r' ? `${l[6]} car, ${l[4]} yds${l[5] ? `, ${l[5]} TD` : ''}` : `${l[6]} rec, ${l[4]} yds${l[5] ? `, ${l[5]} TD` : ''}`;
const gameTxt = m => m[1] === 'REG' ? `Week ${m[2]}` : RD[m[1]] || m[1];
const winner = m => m[5] > m[6] ? fr(m[3]) : m[6] > m[5] ? fr(m[4]) : null;

// Everything the page says, worked out once per pair (from A's point of view).
function sum(A, B, gs) {
  const s = { n: gs.length, w: 0, l: 0, t: 0, pw: 0, pl: 0, pts: 0, opp: 0, home: [0, 0], away: [0, 0], ot: 0, big: {}, close: null, streak: null, long: {} };
  let run = null;
  for (const m of gs) {
    const aHome = fr(m[4]) === A, pa = aHome ? m[6] : m[5], pb = aHome ? m[5] : m[6], w = winner(m), po = m[1] !== 'REG';
    s.pts += pa; s.opp += pb; if (m[7]) s.ot++;
    if (!w) { s.t++; run = null; continue; }
    const aw = w === A; aw ? s.w++ : s.l++;
    if (po) aw ? s.pw++ : s.pl++;
    (aHome ? s.home : s.away)[aw ? 0 : 1]++;
    const mg = Math.abs(pa - pb);
    if (!s.big[w] || mg > s.big[w][0]) s.big[w] = [mg, m];
    if (!s.close || mg < s.close[0] || (mg === s.close[0] && m[8] > s.close[1][8])) s.close = [mg, m];
    run = run && run.t === w ? { t: w, n: run.n + 1, from: run.from, to: m } : { t: w, n: 1, from: m, to: m };
    if (!s.long[w] || run.n > s.long[w].n) s.long[w] = run;
  }
  s.streak = run;
  return s;
}

function best(gs, kind, n = 10) {
  const out = [];
  for (const m of gs) for (const l of m[10] || []) if (l[0] === kind) out.push([l, m]);
  return out.sort((x, y) => y[0][4] - x[0][4] || y[0][5] - x[0][5]).slice(0, n);
}

function picker(A, B) {
  const ts = [...F.D.teams].sort((x, y) => x.name.localeCompare(y.name));
  const sel = (id, v) => `<label class="h2-pick"><span class="vh">${id === 'h2a' ? 'First team' : 'Second team'}</span><select id="${id}">${A && B ? '' : '<option value="">Pick a team</option>'}${ts.map(t => `<option value="${t.id}"${t.id === v ? ' selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>`;
  return `<div class="h2-picker">${sel('h2a', A)}<span class="h2-vs">vs</span>${sel('h2b', B)}</div>`;
}

function landing() {
  const P = IDX?.pairs || {}, my = F.store.get('myteam', '');
  const rows = Object.entries(P).sort((a, b) => b[1][3] - a[1][3]).slice(0, 12);
  const most = rows.map(([k, r]) => { const [a, b] = k.split('-'); return `<tr><td class="l"><a href="#h2h-${a}-${b}">${F.tmb(a)}${esc(name(a))} vs ${F.tmb(b)}${esc(name(b))}</a></td><td>${r[3]}</td><td class="l">${r[0] === r[1] ? `Level ${r[0]}-${r[1]}` : `${esc(r[0] > r[1] ? a : b)} lead ${Math.max(r[0], r[1])}-${Math.min(r[0], r[1])}`}${r[2] ? `-${r[2]}` : ''}</td></tr>`; }).join('');
  const lop = Object.entries(P).filter(([, r]) => r[3] >= 8).map(([k, r]) => [k, r, Math.max(r[0], r[1]) / (r[0] + r[1] + r[2])]).sort((a, b) => b[2] - a[2] || b[1][3] - a[1][3]).slice(0, 8);
  const lops = lop.map(([k, r]) => { const [a, b] = k.split('-'), lead = r[0] > r[1] ? a : b; return `<tr><td class="l"><a href="#h2h-${a}-${b}">${esc(name(lead))} over ${esc(name(lead === a ? b : a))}</a></td><td>${Math.max(r[0], r[1])}-${Math.min(r[0], r[1])}${r[2] ? `-${r[2]}` : ''}</td><td>${Math.round(Math.max(r[0], r[1]) / r[3] * 100)}%</td></tr>`; }).join('');
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#teams">← Teams</a><h1>Head-to-head history</h1><p>Every meeting between two teams since 1999, playoffs included: the series record, streaks, biggest wins, and the best individual games.</p>${picker(typeof my === 'string' && ok(my) ? my : '', '')}</div></section>
  <section class="sec"><div class="wrap stack"><div class="grid2">
    <div class="card flush scroll"><h2>Most-played series</h2><table><thead><tr><th class="l">Series</th><th>Games</th><th class="l">Record</th></tr></thead><tbody>${most}</tbody></table></div>
    <div class="card flush scroll"><h2>Most one-sided</h2><table><thead><tr><th class="l">Series</th><th>Record</th><th>Win %</th></tr></thead><tbody>${lops}</tbody></table><p class="note">Series with at least 8 meetings since 1999.</p></div>
  </div></div></section>`;
}

function pairView(A, B) {
  const P = PAIR[key(A, B)], gs = P?.games || [];
  if (!gs.length) return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#h2h">← Head-to-head</a><h1>${F.tmb(A)}${esc(name(A))} vs ${F.tmb(B)}${esc(name(B))}</h1>${picker(A, B)}</div></section><section class="sec"><div class="wrap">${F.empty('No meetings yet', 'These teams haven\'t played each other since 1999.')}</div></section>`;
  const s = sum(A, B, gs), last = gs[gs.length - 1];
  const lead = s.w === s.l ? `Level at ${s.w}-${s.l}` : s.w > s.l ? `${esc(A)} lead ${s.w}-${s.l}` : `${esc(B)} lead ${s.l}-${s.w}`;
  const st = s.streak, rng = r => r.from[0] === r.to[0] ? `${r.from[0]}` : `${r.from[0]}-${r.to[0]}`;
  const fig = (b, l, sm = '') => `<div class="fig"><b>${b}</b><span>${l}</span>${sm ? `<small>${sm}</small>` : ''}</div>`;
  const bigRow = t => { const b = s.big[t]; if (!b) return ''; const m = b[1]; return `<li><b>${esc(name(t))}</b> by ${b[0]}: ${esc(m[3])} ${m[5]}, @ ${esc(m[4])} ${m[6]} <span class="mute small">(${m[0]}, ${gameTxt(m)})</span></li>`; };
  const strip = gs.slice(-20).map(m => { const w = winner(m), r = !w ? 'T' : w === A ? 'W' : 'L'; return `<span class="pv-r ${r === 'W' ? 'w' : r === 'L' ? 'l' : 't'}" title="${m[0]} ${gameTxt(m)}: ${esc(m[3])} ${m[5]}, @ ${esc(m[4])} ${m[6]}">${r}</span>`; }).join('');
  const bp = best(gs, S.kind);
  const shown = S.all ? gs.slice().reverse() : gs.slice().reverse().slice(0, 12);
  const top = m => { const l = (m[10] || []).slice().sort((x, y) => y[8] - x[8])[0]; return l ? `${pl(l[1], l[2])} <span class="mute small">${esc(l[3])}, ${line(l)}</span>` : '<span class="mute">–</span>'; };
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#h2h">← Head-to-head</a>
    <p class="pv-k">All-time series since 1999</p><h1>${F.tmb(A)}${esc(name(A))} vs ${F.tmb(B)}${esc(name(B))}</h1>${picker(A, B)}${F.pages.some(p => p.id === 'rivalry') ? `<p class="mt"><a class="btn" href="#rivalry-${esc(A)}-${esc(B)}"><span class="bi" aria-hidden="true">🔥</span>The full rivalry back to 1920</a></p>` : ''}
    <div class="figs">
      ${fig(lead + (s.t ? `-${s.t}` : ''), 'Series record', `${s.n} games, playoffs included`)}
      ${s.pw + s.pl ? fig(`${s.pw}-${s.pl}`, `${esc(A)} in the playoffs`, `${s.pw + s.pl} playoff meeting${s.pw + s.pl > 1 ? 's' : ''}`) : ''}
      ${fig(`${F.f1(s.pts / s.n)}-${F.f1(s.opp / s.n)}`, 'Average score', `${esc(A)} first`)}
      ${st ? fig(`${esc(st.t)} ${st.n}`, 'Current streak', st.n > 1 ? `since ${st.from[0]}` : `last game ${last[0]}`) : ''}
    </div></div></section>
  <section class="sec"><div class="wrap stack">
    <div class="card"><h2>Last ${Math.min(20, gs.length)} meetings, oldest first</h2><div class="pv-form h2-strip">${strip}</div><p class="mute small">From the ${esc(name(A))}' side: W win, L loss, T tie. ${esc(A)} are ${s.home[0]}-${s.home[1]} at home and ${s.away[0]}-${s.away[1]} on the road in this series${s.ot ? `, and ${s.ot} game${s.ot > 1 ? 's' : ''} went to overtime` : ''}.</p></div>
    <div class="grid2">
      <div class="card"><h2>Biggest wins</h2><ul class="mt-list">${bigRow(A)}${bigRow(B)}</ul>${s.close ? `<p class="mute small">Closest: ${esc(s.close[1][3])} ${s.close[1][5]}, @ ${esc(s.close[1][4])} ${s.close[1][6]} (${s.close[1][0]}, ${gameTxt(s.close[1])}${s.close[1][7] ? ', overtime' : ''}).</p>` : ''}</div>
      <div class="card"><h2>Longest winning streaks</h2><ul class="mt-list">${[A, B].map(t => s.long[t] ? `<li><b>${esc(name(t))}</b>: ${s.long[t].n} straight <span class="mute small">(${rng(s.long[t])})</span></li>` : `<li><b>${esc(name(t))}</b>: no wins in this series since 1999</li>`).join('')}</ul></div>
    </div>
    <div class="card flush scroll"><h2>Best games in this series</h2><div class="controls">${F.seg('h2k', Object.entries(KIND), S.kind, 'Stat')}</div>
      <table><thead><tr><th>#</th><th class="l">Player</th><th class="l">Team</th><th class="l">Stat line</th><th>Yards</th><th class="l">Game</th></tr></thead><tbody>${bp.map(([l, m], i) => `<tr><td>${i + 1}</td><td class="l">${pl(l[1], l[2])}</td><td class="l">${esc(l[3])}</td><td class="l small">${line(l)}</td><td><b>${l[4]}</b></td><td class="l small">${m[0]} ${gameTxt(m)}</td></tr>`).join('') || '<tr><td colspan="6" class="empty">No lines kept for these games.</td></tr>'}</tbody></table>
      <p class="note">Each team's top passer, top two rushers, and top two receivers in every meeting (20+ yards to count), from nflverse weekly stats.</p></div>
    <div class="card flush scroll"><h2>Every meeting</h2><table><thead><tr><th class="l">Season</th><th class="l">Game</th><th class="l">Result</th><th class="l">Top player</th></tr></thead><tbody>${shown.map(m => { const w = winner(m);
      return `<tr><td class="l"><a href="#s-${m[0]}">${m[0]}</a></td><td class="l">${gameTxt(m)}</td><td class="l">${esc(m[3])} ${m[5]}, <span class="mute">@</span> ${esc(m[4])} ${m[6]}${m[7] ? ' <span class="mute small">OT</span>' : ''} <span class="${w ? 'mute' : 'tie'} small">(${w ? esc(w) + ' won' : 'tie'})</span></td><td class="l">${top(m)}</td></tr>`; }).join('')}</tbody></table>
      ${gs.length > 12 ? `<p class="note"><button class="btn ghost" data-h2all>${S.all ? 'Show fewer' : `Show all ${gs.length} meetings`}</button></p>` : ''}
      <p class="note">Top player is the best PPR fantasy day among the lines kept. Old team names (Oakland, San Diego, St. Louis) count as today's franchise.</p></div>
  </div></section>`;
}

function view(h) {
  const p = parse(h);
  if (!p) return landing();
  if (!ok(p[0]) || !ok(p[1]) || p[0] === p[1]) return F.notFound();
  return pairView(p[0], p[1]);
}

document.addEventListener('change', e => {
  if (e.target.id !== 'h2a' && e.target.id !== 'h2b') return;
  const a = document.getElementById('h2a').value, b = document.getElementById('h2b').value;
  if (a && b && a !== b) { S.all = false; location.hash = `#h2h-${a}-${b}`; }
});
document.addEventListener('click', e => {
  if (!location.hash.startsWith('#h2h')) return;
  const k = e.target.closest('[data-h2k]'); if (k) { S.kind = k.dataset.h2k; F.route(true); return; }
  if (e.target.closest('[data-h2all]')) { S.all = !S.all; F.route(true); }
});

// team pages: the record against every opponent
F.slots.teamAll = [...(F.slots.teamAll || []), t => {
  if (!IDX) { loadIdx().then(() => { if (F.onTeam(t.id)) F.route(true); }); return ''; }
  const rows = Object.entries(IDX.pairs).filter(([k]) => k.split('-').includes(t.id)).map(([k, r]) => {
    const [a, b] = k.split('-'), me = a === t.id, opp = me ? b : a;
    return { opp, w: me ? r[0] : r[1], l: me ? r[1] : r[0], t: r[2], n: r[3], last: r[4] };
  }).sort((x, y) => y.n - x.n || x.opp.localeCompare(y.opp));
  if (!rows.length) return '';
  return `<div class="card flush scroll"><h2>Series records since 1999</h2><table><thead><tr><th class="l">Opponent</th><th>Games</th><th>W-L${rows.some(r => r.t) ? '-T' : ''}</th><th>Win %</th><th>Last met</th></tr></thead><tbody>${rows.map(r =>
    `<tr><td class="l"><a href="#h2h-${t.id}-${r.opp}">${F.tmb(r.opp)}${esc(name(r.opp))}</a></td><td>${r.n}</td><td class="${r.w > r.l ? 'good' : r.w < r.l ? 'bad' : ''}">${r.w}-${r.l}${r.t ? `-${r.t}` : ''}</td><td>${Math.round((r.w + r.t / 2) / r.n * 100)}%</td><td>${r.last}</td></tr>`).join('')}</tbody></table>
    <p class="note">Regular season and playoffs. Click an opponent for the full head-to-head history.</p></div>`;
}];

F.pages.push({ id: 'h2h', match: h => h === 'h2h' || h.startsWith('h2h-'), nav: 'teams', need: h => {
  const p = parse(h), w = [];
  if (!IDX) w.push(loadIdx());
  if (p && ok(p[0]) && ok(p[1]) && p[0] !== p[1] && !PAIR[key(p[0], p[1])]) w.push(loadPair(key(p[0], p[1])));
  return w.length ? Promise.all(w) : null;
}, view });
F.search.push(q => /head.to.head|h2h|series|rivalr|vs\b/.test(q) ? [{ href: '#h2h', l: 'Head-to-head history', s: 'Every meeting between two teams since 1999' }] : []);
}
