/* Fantasy playoff planner (#planner): weeks 15 to 17, when most fantasy leagues crown a champion.
   Players ranked by projected points across the playoff weeks (with each week's matchup), the
   handcuff RB behind every lead back, QB, TE, kicker, and defense streamers for each week, a start or sit
   call for any two players across the playoff weeks, and (with a Sleeper league connected) your best
   lineup for each playoff week with the close calls flagged. Uses the same weekly projection as start
   or sit. With a Sleeper league connected it marks your players and only suggests free agents. */
{
const F = window.Fumbull, { esc } = F;
const PO = [15, 16, 17];
const S = { pos: 'ALL', only: 'all', a: '', b: '' };
const weeks = () => PO.filter(w => w >= F.D.meta.nextWeek);

function rosTag(p, lg) {
  if (!lg?.mine) return '';
  return F.slMine(p) ? '<span class="pill good">Yours</span>' : F.slTaken(p) ? '<span class="mute small">Rostered</span>' : '<span class="pill">Free</span>';
}
function proj(p, ws) {
  const r = ws.map(wk => F.project(p, wk, true));
  return { r, tot: F.sum(r, 'pts') };
}
function targets(ws, lg) {
  const D = F.D, pace = p => F.ppg(p) * ws.length;
  let ps = D.players.filter(p => F.here(p) && ['QB', 'RB', 'WR', 'TE'].includes(p.pos) && p.wk.length >= 4 && p.wk[p.wk.length - 1].wk >= D.meta.lastWeek - 2 && F.injState(p)?.cls !== 'out' && (S.pos === 'ALL' || p.pos === S.pos));
  if (lg?.mine && S.only === 'free') ps = ps.filter(p => !F.slTaken(p));
  if (lg?.mine && S.only === 'mine') ps = ps.filter(p => F.slMine(p));
  const rows = ps.map(p => ({ p, ...proj(p, ws) })).map(x => ({ ...x, edge: x.tot - pace(x.p) })).sort((a, b) => b.tot - a.tot).slice(0, 25);
  const seg = F.seg('plpos', ['ALL', 'QB', 'RB', 'WR', 'TE'], S.pos, 'Position');
  const own = lg?.mine ? F.seg('plonly', [['all', 'Everyone'], ['mine', 'My team'], ['free', 'Free agents']], S.only, 'Show') : '';
  return `<div class="controls">${seg}${own}</div>
  <div class="card flush scroll"><h2>Best playoff schedules</h2><table><thead><tr><th class="l">Player</th>${ws.map(w => `<th>Week ${w}</th>`).join('')}<th>Playoff total</th><th>vs season pace</th>${lg?.mine ? '<th></th>' : ''}</tr></thead><tbody>
  ${rows.map(x => `<tr class="${F.slMine(x.p) ? 'me' : ''}"><td class="l">${F.pLink(x.p)}${F.injPill(x.p)} <span class="mute small">${esc(x.p.pos)} ${esc(x.p.team)}</span></td>${x.r.map(r => `<td>${r.bye ? '<span class="mute">Bye</span>' : `<span class="small mute">${F.matchTxt(r.g)}</span> ${F.f1(r.pts)}`}</td>`).join('')}<td><b>${F.f1(x.tot)}</b></td><td><span class="${x.edge >= 0 ? 'good' : 'bad'}">${F.sgn(x.edge, 1)}</span></td>${lg?.mine ? `<td>${rosTag(x.p, lg)}</td>` : ''}</tr>`).join('')}</tbody></table>
  <p class="note">Projected ${F.FMT[F.fmt]} points for weeks ${ws.join(', ')} with each week's opponent. "vs season pace" is the playoff projection minus his points a game this season times ${ws.length}: positive means the matchups help.</p></div>`;
}
function handcuffs(ws, lg) {
  const D = F.D, last = D.meta.lastWeek, recent = w => w.wk > last - 4;
  const rows = D.teams.map(t => {
    const rbs = D.players.filter(p => p.team === t.id && F.here(p) && p.pos === 'RB').map(p => ({ p, car: F.sum(p.wk.filter(recent), 'car') })).filter(x => x.car > 0).sort((a, b) => b.car - a.car);
    const all = F.sum(rbs, 'car');
    if (rbs.length < 2 || !all) return null;
    const [a, b] = rbs;
    return { t, a, b, share: b.car / all, aShare: a.car / all, aTot: proj(a.p, ws).tot, bTot: proj(b.p, ws).tot };
  }).filter(Boolean).sort((x, y) => y.aTot - x.aTot);
  return `<div class="card flush scroll"><h2>Handcuffs</h2><table><thead><tr><th class="l">Lead back</th><th>Playoff proj</th><th class="l">Handcuff</th><th>Carry share</th><th>Playoff proj</th>${lg?.mine ? '<th></th>' : ''}</tr></thead><tbody>
  ${rows.map(r => `<tr class="${F.slMine(r.a.p) ? 'me' : ''}"><td class="l">${F.pLink(r.a.p)}${F.injPill(r.a.p)} <span class="mute small">${esc(r.t.id)} · ${Math.round(r.aShare * 100)}% of carries</span></td><td>${F.f1(r.aTot)}</td><td class="l">${F.pLink(r.b.p)}${F.injPill(r.b.p)}</td><td>${Math.round(r.share * 100)}%</td><td>${F.f1(r.bTot)}</td>${lg?.mine ? `<td>${rosTag(r.b.p, lg)}</td>` : ''}</tr>`).join('')}</tbody></table>
  <p class="note">The back with the second-most carries over the last four weeks on each team, sorted by how much the lead back is projected to score in the playoffs: the higher up, the more a handcuff protects. A handcuff's own projection is what he scores in his current role; if the starter goes down, expect a lot more.</p></div>`;
}
function streamers(ws, lg) {
  const D = F.D, top = { QB: 12, TE: 12, K: 12, DEF: 12 }, NAME = { QB: 'quarterback', TE: 'tight end', K: 'kicker', DEF: 'defense' }, COL = { QB: 'Quarterback', TE: 'Tight end', K: 'Kicker', DEF: 'Defense' };
  const fresh = p => p.pos === 'K' || p.pos === 'DEF' || (p.wk.length && p.wk[p.wk.length - 1].wk >= D.meta.lastWeek - 2 && F.injState(p)?.cls !== 'out');
  const rankOf = pos => { const r = {}; D.players.filter(p => p.pos === pos).sort((a, b) => b.tot - a.tot).forEach((p, i) => { r[p.id] = i + 1; }); return r; };
  const card = pos => {
    const rk = rankOf(pos), pool = D.players.filter(p => p.pos === pos && F.here(p) && fresh(p) && (lg?.mine ? !F.slTaken(p) : rk[p.id] > top[pos]));
    return `<div class="card flush scroll"><h2>Stream a ${NAME[pos]}</h2><table><thead><tr><th class="l">Week</th><th class="l">${COL[pos]}</th><th class="l">Matchup</th><th>Proj</th></tr></thead><tbody>
    ${ws.map(wk => pool.map(p => ({ p, r: F.project(p, wk, true) })).filter(x => !x.r.bye).sort((a, b) => b.r.pts - a.r.pts).slice(0, 3).map((x, i) => `<tr><td class="l">${i ? '' : `<b>Week ${wk}</b>`}</td><td class="l">${F.pLink(x.p)}</td><td class="l">${F.matchTxt(x.r.g)}</td><td><b>${F.f1(x.r.pts)}</b></td></tr>`).join('')).join('')}</tbody></table>
    <p class="note">${lg?.mine ? `Free in ${esc(F.SL.lname)}.` : `Outside the season's top ${top[pos]}.`} Best three per week by matchup.</p></div>`;
  };
  return `<div class="grid2">${card('QB')}${card('TE')}${card('K')}${card('DEF')}</div>`;
}
// Start or sit across the playoff weeks: any two players, week by week.
function duel(ws) {
  const D = F.D, A = D.P[S.a], B = D.P[S.b];
  const pool = D.players.filter(p => p.wk.length >= 2 && p.pos !== 'DEF').sort((a, b) => b.tot - a.tot);
  const inp = (k, p) => `<label class="emb-l">Player ${k.toUpperCase()} <input list="pl-list" data-plduel="${k}" placeholder="Type a name" value="${p ? esc(p.name) : ''}" autocomplete="off"></label>`;
  let body = '<p class="note">Type two players to get a call for each playoff week.</p>';
  if (A && B) {
    const ra = proj(A, ws), rb = proj(B, ws);
    body = `<div class="scroll"><table><thead><tr><th class="l">Week</th><th>${F.nm(A.name)}</th><th>${F.nm(B.name)}</th><th class="l">Start</th></tr></thead><tbody>${ws.map((w, i) => {
      const a = ra.r[i], b = rb.r[i], pick = a.pts === b.pts ? null : a.pts > b.pts ? A : B, gap = Math.abs(a.pts - b.pts);
      const cell = r => r.bye ? '<span class="mute">Bye</span>' : `<span class="small mute">${F.matchTxt(r.g)}</span> ${F.f1(r.pts)}`;
      return `<tr><td class="l">Week ${w}</td><td>${cell(a)}</td><td>${cell(b)}</td><td class="l">${pick ? `<b>${esc(pick.name)}</b>${gap < 1.5 ? ' <span class="mute small">(close)</span>' : ''}` : 'Toss-up'}</td></tr>`; }).join('')}
      <tr class="me"><td class="l"><b>Total</b></td><td><b>${F.f1(ra.tot)}</b></td><td><b>${F.f1(rb.tot)}</b></td><td class="l">${esc((ra.tot >= rb.tot ? A : B).name)}</td></tr></tbody></table></div>`;
  }
  return `<div class="card"><h2>Start or sit for the playoffs</h2><datalist id="pl-list">${pool.map(p => `<option value="${esc(p.name)}">${esc(p.pos)} ${esc(p.team)}</option>`).join('')}</datalist>
    <div class="grid2">${inp('a', A)}${inp('b', B)}</div>${body}</div>`;
}
// With a Sleeper league: your best lineup for each playoff week, with bench players within 2 points of a starter.
function lineups(ws, lg) {
  if (!lg?.mine) return '';
  const D = F.D, ids = lg.ids(lg.mine), ps = ids.map(id => D.P[id]).filter(Boolean);
  const slots = (F.SLOTS.length ? F.SLOTS : F.TR_SLOTS).slice().sort((a, b) => F.SLOT_OK[a].length - F.SLOT_OK[b].length);
  const show = { WRRB_FLEX: 'W/R', REC_FLEX: 'W/T', SUPER_FLEX: 'SF', FLEX: 'FLEX' };
  const col = wk => {
    const pr = Object.fromEntries(ps.map(p => [p.id, F.project(p, wk, wk !== D.meta.nextWeek)])), used = new Set(), rows = [];
    for (const sl of slots) {
      const best = ps.filter(p => !used.has(p.id) && F.SLOT_OK[sl].includes(p.pos)).sort((a, b) => pr[b.id].pts - pr[a.id].pts)[0];
      if (best) { used.add(best.id); rows.push({ sl, p: best, r: pr[best.id] }); }
    }
    const order = ['QB', 'RB', 'WR', 'TE', 'FLEX', 'WRRB_FLEX', 'REC_FLEX', 'SUPER_FLEX', 'K', 'DEF'];
    rows.sort((a, b) => order.indexOf(a.sl) - order.indexOf(b.sl));
    const close = ps.filter(p => !used.has(p.id) && !pr[p.id].bye).map(p => ({ p, r: pr[p.id], vs: rows.filter(x => F.SLOT_OK[x.sl].includes(p.pos)).sort((a, b) => a.r.pts - b.r.pts)[0] }))
      .filter(x => x.vs && x.vs.r.pts - x.r.pts < 2).sort((a, b) => b.r.pts - a.r.pts).slice(0, 3);
    return `<div class="card flush scroll"><h2>Week ${wk} lineup</h2><table><thead><tr><th class="l">Slot</th><th class="l">Player</th><th class="l">Matchup</th><th>Proj</th></tr></thead><tbody>
      ${rows.map(x => `<tr><td class="l">${esc(show[x.sl] || x.sl)}</td><td class="l">${F.pLink(x.p)}${F.injPill(x.p)}</td><td class="l">${x.r.bye ? '<span class="bad">Bye</span>' : F.matchTxt(x.r.g)}</td><td><b>${F.f1(x.r.pts)}</b></td></tr>`).join('')}
      <tr class="me"><td class="l" colspan="3"><b>Projected total</b></td><td><b>${F.f1(F.sum(rows, x => x.r.pts))}</b></td></tr></tbody></table>
      <p class="note">${close.length ? `Close calls on your bench: ${close.map(x => `${F.pLink(x.p)} (${F.f1(x.r.pts)}, vs ${esc(x.vs.p.name)} ${F.f1(x.vs.r.pts)})`).join(', ')}.` : 'No bench player is within 2 points of a starter.'}</p></div>`;
  };
  return `<div class="stack"><h2 class="sh">Your playoff lineups</h2><div class="grid3">${ws.map(col).join('')}</div></div>`;
}
function view() {
  const ws = weeks(), lg = F.slState();
  if (F.SL && !lg) F.slEnsure();
  const hero = `<section class="hero ink"><div class="wrap"><a class="crumb" href="#fantasy">← Fantasy hub</a><h1>Fantasy playoff planner</h1><p>Most leagues are decided in weeks 15, 16, and 17. Get your best lineup for each playoff week, start or sit calls across the playoffs, the players with the friendliest playoff schedules, the handcuffs worth stashing, and a quarterback, tight end, kicker, and defense to stream every week, in ${F.FMT[F.fmt]} scoring.${lg?.mine ? ` Showing ${esc(F.SL.lname)}: your players are highlighted and streamers are free agents.` : ' <a href="#fantasy">Connect your Sleeper league</a> in the Fantasy hub to mark your players and see only free agents.'}</p></div></section>`;
  if (!ws.length) return `${hero}<section class="sec"><div class="wrap"><div class="card"><p>The ${F.D.meta.season} fantasy playoffs are over. The planner comes back next December.</p></div></div></section>`;
  return `${hero}<section class="sec"><div class="wrap stack">${lineups(ws, lg)}${duel(ws)}${targets(ws, lg)}${handcuffs(ws, lg)}${streamers(ws, lg)}
    <p class="note">Also see the <a href="#fantasy">Schedule tab</a> for every team's matchups by position.</p></div></section>`;
}
document.addEventListener('change', e => {
  const i = e.target.closest('[data-plduel]'); if (!i || !location.hash.startsWith('#planner')) return;
  const n = i.value.trim().toLowerCase(), p = F.D.players.filter(x => x.name.toLowerCase() === n).sort((a, b) => b.tot - a.tot)[0];
  if (p) { S[i.dataset.plduel] = p.id; F.route(true); }
});
document.addEventListener('click', e => {
  if (!location.hash.startsWith('#planner')) return;
  const b = e.target.closest('[data-plpos],[data-plonly]'); if (!b) return;
  if (b.dataset.plpos) S.pos = b.dataset.plpos; else S.only = b.dataset.plonly;
  F.route(true);
});
F.pages.push({ id: 'planner', match: h => h === 'planner', nav: 'fantasy', view });
F.search.push(q => /playoff planner|playoff helper|fantasy playoff|handcuff|stream|planner/.test(q) ? [{ href: '#planner', l: 'Fantasy playoff planner', s: 'Weeks 15-17 schedules, handcuffs, streamers' }] : []);
}
