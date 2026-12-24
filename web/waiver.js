/* Waiver wire assistant (#waiver): ranks the free agents in your Sleeper league by how much they would add
   to YOUR team, not by raw points. For each free agent it builds your best lineup, week by week over the
   chosen weeks (next week, rest of season, or your fantasy playoffs), with and without him, using your league's
   lineup slots and the same weekly projection as Start or sit. The gain is what's left after dropping the
   bench player you'd miss least. Also shows where your roster is thin compared with the rest of the league,
   and, in FAAB leagues, a suggested bid. Calls Sleeper's public API from the browser, like the league sync. */
{
const F = window.Fumbull, { esc } = F;
const S = { hz: 'ros', pos: 'ALL', show: 'up', lg: null, lgFor: '', busy: false, err: '', cache: null, ck: '' };
const LAST = 17; // most fantasy seasons end in NFL week 17
const lineSlots = () => F.SLOTS.slice().sort((a, b) => F.SLOT_OK[a].length - F.SLOT_OK[b].length);

async function loadLeague() {
  const L = F.SL; if (!L || S.busy || S.lgFor === L.lid) return;
  S.busy = true;
  try { const r = await fetch('https://api.sleeper.app/v1/league/' + encodeURIComponent(L.lid)); if (!r.ok) throw new Error(`Sleeper answered ${r.status}`); S.lg = await r.json(); S.lgFor = L.lid; S.err = ''; }
  catch (e) { S.err = e.message === 'Failed to fetch' ? 'Couldn\'t reach Sleeper. Check your connection and try again.' : e.message; S.lgFor = L.lid; }
  S.busy = false;
  if (location.hash === '#waiver') F.route(true);
}
function weeksFor(hz) {
  const D = F.D, nx = D.meta.nextWeek, end = Math.max(nx, LAST), po = +(S.lg?.settings?.playoff_week_start || 15);
  if (hz === 'next') return [nx];
  if (hz === 'po') { const w = []; for (let k = Math.max(po, nx); k <= end; k++) w.push(k); return w.length ? w : [nx]; }
  const w = []; for (let k = nx; k <= end; k++) w.push(k); return w;
}
// Points a player is projected for each week. Next week counts injuries; players who haven't played in 3+ weeks get 0.
function projRow(p, ws) {
  const nx = F.D.meta.nextWeek, stale = F.D.meta.lastWeek - (p.wk[p.wk.length - 1]?.wk || 0) > 2;
  return ws.map(wk => stale ? 0 : F.project(p, wk, wk !== nx).pts || 0);
}
// Best lineup total (and points by position) over the weeks, filling the strictest slots first.
function lineup(players, P, nw, slots) {
  let tot = 0; const byPos = {};
  for (let i = 0; i < nw; i++) {
    const used = new Set();
    for (const sl of slots) {
      let best = null, bv = -1;
      for (const p of players) { if (used.has(p.id) || !F.SLOT_OK[sl].includes(p.pos)) continue; const v = P[p.id][i]; if (v > bv) { bv = v; best = p; } }
      if (best) { used.add(best.id); tot += bv; byPos[best.pos] = (byPos[best.pos] || 0) + bv; }
    }
  }
  return { tot, byPos };
}
const trend = p => { const r = p.wk.slice(-2), b = p.wk.slice(0, -2); return F.avg(r.map(F.pts)) - (b.length ? F.avg(b.map(F.pts)) : 0); };

function compute(s) {
  const D = F.D, ws = weeksFor(S.hz), nw = ws.length, slots = lineSlots();
  const ck = [F.SL.lid, S.hz, F.fmt, ws.join(), (s.mine.players || []).join(), s.taken.size, F.D.meta.built].join('|');
  if (S.cache && S.ck === ck) return S.cache;
  const ok = new Set(slots.flatMap(x => F.SLOT_OK[x]));
  const reserve = new Set([...(s.mine.reserve || []), ...(s.mine.taxi || [])]);
  const mine = (s.mine.players || []).filter(id => !reserve.has(id)).map(id => s.M[id]).filter(Boolean);
  const P = {}; const pr = p => (P[p.id] ||= projRow(p, ws));
  mine.forEach(pr);
  const base = lineup(mine, P, nw, slots);
  // where you're thin: your lineup's points at each position against every other team in the league
  const teams = [s.mine, ...s.teams].map(r => { const ps = (r.players || []).filter(id => !(r.reserve || []).includes(id)).map(id => s.M[id]).filter(Boolean); ps.forEach(pr); return { r, lu: lineup(ps, P, nw, slots) }; });
  const need = [...ok].map(pos => {
    const vals = teams.map(t => t.lu.byPos[pos] || 0), me = base.byPos[pos] || 0;
    const rank = 1 + vals.filter(v => v > me + 1e-9).length, med = vals.slice().sort((a, b) => a - b)[Math.floor(vals.length / 2)];
    return { pos, me, med, rank, n: vals.length };
  });
  // roster room: lineup slots plus bench, not counting IR or taxi
  const cap = (F.SL.slots || []).filter(x => !['IR', 'TAXI'].includes(x)).length, room = mine.length < cap;
  const cand = D.players.filter(p => F.here(p) && ok.has(p.pos) && p.sl && !s.taken.has(p.sl) && p.wk.length >= 2 && p.wk[p.wk.length - 1].wk >= D.meta.lastWeek - 2 && F.injState(p)?.cls !== 'out');
  cand.forEach(pr);
  const sum = p => P[p.id].reduce((a, b) => a + b, 0);
  const pool = Object.values(cand.reduce((g, p) => { (g[p.pos] ||= []).push(p); return g; }, {})).flatMap(g => g.sort((a, b) => sum(b) - sum(a)).slice(0, 40));
  const rows = pool.map(c => {
    const withC = [...mine, c], up = lineup(withC, P, nw, slots).tot - base.tot;
    let drop = null, net = up;
    if (!room) {
      let bestT = -Infinity;
      for (const d of mine) { const t = lineup(withC.filter(x => x !== d), P, nw, slots).tot; if (t > bestT) { bestT = t; drop = d; } }
      net = bestT - base.tot;
    }
    return { p: c, tot: sum(c), next: P[c.id][0], net, drop, tr: trend(c) };
  }).sort((a, b) => b.net - a.net || b.tot - a.tot);
  const lg = S.lg?.settings || {}, faab = +lg.waiver_type === 2, budget = +(lg.waiver_budget ?? 100), left = Math.max(0, budget - +(s.mine.settings?.waiver_budget_used || 0));
  return (S.cache = { ws, base, need, rows, room, faab, left, cap }, S.ck = ck, S.cache);
}
function bid(net, nw, left) {
  if (net <= 0.5 || !left) return 0;
  return Math.max(1, Math.round(left * Math.min(0.5, net / (nw * 25))));
}

function view() {
  const hero = sub => `<section class="hero ink"><div class="wrap"><a class="crumb" href="#fantasy">← Fantasy hub</a><h1>Waiver wire assistant</h1><p>${sub}</p></div></section>`;
  if (!F.SL) return hero('Free agents in your Sleeper league, ranked by how much each one would add to your starting lineup.') +
    `<section class="sec"><div class="wrap">${F.empty('Link your Sleeper league first', 'It takes your Sleeper username, nothing else. Once it\'s linked, come back here.', '<button class="btn" data-sblink>Link a Sleeper league</button>')}<p class="note">No Sleeper league? The <a href="#fantasy">Fantasy hub</a>'s Waiver risers tab lists players outside the season's top scorers whose role is growing.</p></div></section>`;
  F.slEnsure(); loadLeague();
  const s = F.slState();
  if (!s || (S.busy && !S.lg)) return hero(esc(F.SL.lname)) + F.loadingHTML('Loading your league from Sleeper…');
  if (!s.mine) return hero(esc(F.SL.lname)) + `<section class="sec"><div class="wrap">${F.empty('No team found', `We couldn't find a team for ${esc(F.SL.user)} in this league.`, '<a class="btn" href="#fantasy">Open the Fantasy hub</a>')}</div></section>`;
  const c = compute(s), nw = c.ws.length, posList = ['ALL', ...['QB', 'RB', 'WR', 'TE', 'K', 'DEF'].filter(p => c.need.some(n => n.pos === p))];
  const nT = s.teams.length + 1, third = Math.max(1, Math.floor(nT / 3));
  const needs = c.need.filter(n => n.rank > nT - third).map(n => n.pos), strong = c.need.filter(n => n.rank <= third).map(n => n.pos);
  const hzTxt = { next: `week ${c.ws[0]}`, ros: `weeks ${c.ws[0]} to ${c.ws[nw - 1]}`, po: `your playoff weeks (${c.ws.join(', ')})` }[S.hz] || '';
  let rows = c.rows.filter(x => S.pos === 'ALL' || x.p.pos === S.pos);
  if (S.show === 'up') rows = rows.filter(x => x.net > 0.05);
  else if (S.show === 'need') rows = rows.filter(x => needs.includes(x.p.pos));
  rows = rows.slice(0, 30);
  const top = c.rows.find(x => x.net > 0.05);
  const verdict = top ? `<p class="verdict">Top claim: <b>${esc(top.p.name)}</b> (${esc(top.p.pos)}, ${esc(top.p.team)}) would add ${F.f1(top.net)} points to your best lineup over ${esc(hzTxt)}${top.drop ? `, dropping ${esc(top.drop.name)}` : ''}${c.faab ? `. Suggested bid: $${bid(top.net, nw, c.left)} of your $${c.left} left` : ''}.</p>` : `<p class="verdict">No free agent beats what you have for ${esc(hzTxt)}. Hold your claims.</p>`;
  const needCard = `<div class="card"><h2>Where your lineup is thin</h2><div class="kv">${c.need.map(n => `<div><span>${esc(n.pos)}</span><b class="${needs.includes(n.pos) ? 'bad' : strong.includes(n.pos) ? 'good' : ''}">${F.ord(n.rank)}</b><small>${F.f1(n.me / nw)} a week, league middle ${F.f1(n.med / nw)}</small></div>`).join('')}</div>
    <p class="note">Your best lineup's projected points from each position over ${esc(hzTxt)}, ranked against the ${c.need[0]?.n || 0} teams in ${esc(F.SL.lname)} (1st is the best). ${needs.length ? `Needs: ${needs.join(', ')}.` : 'No position stands out as a need.'}${strong.length ? ` Strengths: ${strong.join(', ')}.` : ''}</p></div>`;
  const table = `<div class="card flush scroll"><h2>Free agents for your team</h2><table><thead><tr><th>#</th><th class="l stk">Player</th><th>Pos</th><th class="l">Week ${c.ws[0]}</th><th>Proj ${nw > 1 ? `weeks ${c.ws[0]}-${c.ws[nw - 1]}` : ''}</th><th>Lineup gain</th>${c.room ? '' : '<th class="l">Drop</th>'}${c.faab ? '<th>Bid</th>' : ''}<th>Trend</th></tr></thead><tbody>
    ${rows.length ? rows.map((x, i) => `<tr><td>${i + 1}</td><td class="l stk">${F.pLink(x.p)}${F.injPill(x.p)} <span class="mute small">${esc(x.p.team)}</span></td><td>${esc(x.p.pos)}${needs.includes(x.p.pos) ? ' <span class="pill q">Need</span>' : ''}</td><td class="l">${F.matchTxt(F.D.T[x.p.team]?.games.find(g => g.wk === c.ws[0]))} <span class="mute small">${F.f1(x.next)}</span></td><td>${F.f1(x.tot)}</td><td><b class="${x.net > 0.05 ? 'good' : 'mute'}">${x.net > 0.05 ? '+' + F.f1(x.net) : '0'}</b></td>${c.room ? '' : `<td class="l">${x.drop && x.net > 0.05 ? F.pLink(x.drop) : '<span class="mute">–</span>'}</td>`}${c.faab ? `<td>${x.net > 0.05 ? '$' + bid(x.net, nw, c.left) : '–'}</td>` : ''}<td class="${x.tr > 0 ? 'good' : x.tr < 0 ? 'bad' : ''}">${F.sgn(x.tr, 1)}</td></tr>`).join('') : `<tr><td colspan="9" class="mute">${S.show === 'up' ? 'No free agent improves your lineup here. Try "All free agents".' : 'No free agents match.'}</td></tr>`}</tbody></table>
    <p class="note">Lineup gain: how many more ${esc(F.FMT[F.fmt])} points your best lineup projects over ${esc(hzTxt)} with this player${c.room ? ' (you have an open roster spot)' : ', after dropping the player shown, the one your lineup would miss least'}. It uses your league's lineup slots and Start or sit's weekly projection, and it counts byes. Players on your IR or taxi squad aren't counted or dropped. ${c.faab ? `Bid is a rough guide: a share of your $${c.left} FAAB left that grows with the gain, up to half. ` : ''}Trend: points a game in his last two games against before. Projections are for fun, not betting advice.</p></div>`;
  return hero(`${esc(F.SL.lname)}: free agents ranked by how much they'd add to <b>${esc(s.name(s.mine))}</b>, not by raw points.`) +
    `<section class="sec"><div class="wrap">
      <div class="controls">${F.seg('wvhz', [['next', `Week ${F.D.meta.nextWeek}`], ['ros', 'Rest of season'], ['po', 'Fantasy playoffs']], S.hz, 'Weeks')}${F.seg('wvpos', posList, S.pos, 'Position')}${F.seg('wvshow', [['up', 'Upgrades only'], ['need', 'My needs'], ['all', 'All free agents']], S.show, 'Show')}</div>
      <div class="stack"><div class="card">${verdict}<p class="mute small">${S.err ? `League settings couldn't load (${esc(S.err)}), so FAAB and playoff weeks use defaults. ` : ''}<button class="linkbtn" data-wvre="1">Refresh from Sleeper</button></p></div>${needCard}${table}</div>
    </div></section>`;
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-wvhz],[data-wvpos],[data-wvshow],[data-wvre]'); if (!b) return;
  const d = b.dataset;
  if (d.wvhz) S.hz = d.wvhz; else if (d.wvpos) S.pos = d.wvpos; else if (d.wvshow) S.show = d.wvshow;
  else { S.lgFor = ''; S.cache = null; F.slReload(); loadLeague(); }
  F.route(true);
});
F.pages.push({ id: 'waiver', match: h => h === 'waiver', nav: 'fantasy', view });
F.search.push(q => /waiver|free agent|pickup|faab/.test(q) ? [{ href: '#waiver', l: 'Waiver wire assistant', s: 'Free agents in your Sleeper league ranked for your roster' }] : []);
}
