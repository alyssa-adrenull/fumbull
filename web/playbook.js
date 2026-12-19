/* Fumbull Season Playbook (#playbook, titled with the data's season, e.g. "Fumbull 2026 Season Playbook"): your own fantasy season in your Sleeper league, told like a season on tape.
   The final score (record, points, finish), the MVP and the rest of the starting lineup, the highlight reel
   (best week, biggest win, closest escape), the "Fumbull of the year" (the costliest bench call, the lowest week,
   and the heartbreaker), the front office (best waiver pickups and how each trade turned out), rivalries,
   and points by week, with a share card. Before the fantasy season ends it's "the season so far".
   Everything comes from Sleeper's public API (matchups, transactions, and the playoff bracket), fetched in
   the browser and kept in memory only. Players Fumbull doesn't track (individual defenders) aren't named. */
{
const F = window.Fumbull, { esc } = F;
const API = 'https://api.sleeper.app/v1';
const PB = { lid: '', data: null, busy: false, err: '' };
const get = path => fetch(API + path).then(r => { if (!r.ok) throw new Error(`Sleeper answered ${r.status}`); return r.json(); });

async function load(force) {
  const L = F.SL; if (!L || PB.busy || (!force && PB.lid === L.lid && (PB.data || PB.err))) return;
  PB.busy = true; PB.err = '';
  try {
    const lg = await get(`/league/${encodeURIComponent(L.lid)}`) || {}, st = lg.settings || {};
    const start = +st.playoff_week_start || 15, teams = +st.playoff_teams || 6;
    const end = Math.min(18, start + Math.max(1, Math.ceil(Math.log2(Math.max(2, teams)))) - 1);
    const W = Math.max(1, Math.min(end, F.D.meta.lastWeek)), wks = Array.from({ length: W }, (_, i) => i + 1);
    const [mu, tx, br] = await Promise.all([
      Promise.all(wks.map(w => get(`/league/${L.lid}/matchups/${w}`).catch(() => []))),
      Promise.all(wks.map(w => get(`/league/${L.lid}/transactions/${w}`).catch(() => []))),
      get(`/league/${L.lid}/winners_bracket`).catch(() => []),
    ]);
    PB.data = { lg, start, end, W, mu: mu.map(x => x || []), tx: tx.flat().filter(t => t && t.status === 'complete'), br: br || [] };
  } catch (e) { PB.err = e.message === 'Failed to fetch' ? 'Couldn\'t reach Sleeper. Check your connection and try again.' : e.message; }
  PB.lid = L.lid; PB.busy = false;
  if (location.hash === '#playbook') F.route(true);
}

// Best possible lineup from the points each rostered player actually scored that week. Starters Fumbull can't
// place (players it doesn't track) keep their slot and points.
function optimal(m, M, slots) {
  const pp = m.players_points || {}, st = m.starters || [], fixed = [], open = [];
  slots.forEach((sl, i) => { const id = st[i]; if (id && id !== '0' && !M[id]) fixed.push(+(m.starters_points?.[i] ?? pp[id] ?? 0)); else open.push(sl); });
  const pool = (m.players || []).filter(id => M[id]).map(id => ({ id, pos: M[id].pos, v: +(pp[id] || 0) }));
  const used = new Set(); let tot = fixed.reduce((a, b) => a + b, 0);
  open.filter(sl => F.SLOT_OK[sl]).sort((a, b) => F.SLOT_OK[a].length - F.SLOT_OK[b].length).forEach(sl => {
    const b = pool.filter(x => !used.has(x.id) && F.SLOT_OK[sl].includes(x.pos)).sort((a, c) => c.v - a.v)[0];
    if (b) { used.add(b.id); tot += b.v; }
  });
  return tot;
}
// The costliest bench call of a week: a benched player who could have filled a starter's slot and outscored him.
function benchCall(m, M, slots) {
  const pp = m.players_points || {}, st = m.starters || [], on = new Set(st);
  let best = null;
  (m.players || []).filter(id => !on.has(id) && M[id]).forEach(b => slots.forEach((sl, i) => {
    const s = st[i]; if (!s || s === '0' || !F.SLOT_OK[sl]?.includes(M[b].pos)) return;
    const sp = +(m.starters_points?.[i] ?? pp[s] ?? 0), gap = +(pp[b] || 0) - sp;
    if (gap > 0 && (!best || gap > best.gap)) best = { b: M[b], bp: +(pp[b] || 0), s: M[s], sp, gap, wk: m.wk };
  }));
  return best;
}

function build(s) {
  const d = PB.data, M = s.M, me = s.mine.roster_id, slots = (F.SL.slots || []).filter(x => !['BN', 'IR', 'TAXI'].includes(x));
  const all = [s.mine, ...s.teams], nameOf = rid => { const r = all.find(x => x.roster_id === rid); return r ? s.name(r) : `Team ${rid}`; };
  const weeks = [], pf = {}, rec = {};
  d.mu.forEach((list, i) => {
    const wk = i + 1, reg = wk < d.start;
    list.forEach(m => { m.wk = wk; });
    if (reg) list.forEach(m => { const o = list.find(x => x !== m && x.matchup_id != null && x.matchup_id === m.matchup_id), p = +(m.points || 0);
      pf[m.roster_id] = (pf[m.roster_id] || 0) + p; const r = rec[m.roster_id] ||= { w: 0, l: 0, t: 0 };
      if (o) { const q = +(o.points || 0); if (p > q) r.w++; else if (p < q) r.l++; else if (p) r.t++; } });
    const m = list.find(x => x.roster_id === me); if (!m || !(m.players || []).length) return;
    const o = m.matchup_id != null ? list.find(x => x !== m && x.matchup_id === m.matchup_id) : null;
    const pts = +(m.points || 0);
    weeks.push({ wk, reg, m, pts, opp: o ? { rid: o.roster_id, name: nameOf(o.roster_id), pts: +(o.points || 0) } : null, opt: optimal(m, M, slots), call: benchCall(m, M, slots) });
  });
  const played = weeks.filter(w => w.pts > 0 || w.opp?.pts > 0);
  const games = played.filter(w => w.opp && w.reg), wins = games.filter(w => w.pts > w.opp.pts), losses = games.filter(w => w.pts < w.opp.pts);
  const r = rec[me] || { w: 0, l: 0, t: 0 };
  const standing = 1 + all.filter(x => x.roster_id !== me && ((rec[x.roster_id]?.w || 0) > r.w || ((rec[x.roster_id]?.w || 0) === r.w && (pf[x.roster_id] || 0) > (pf[me] || 0)))).length;
  const pfRank = 1 + all.filter(x => (pf[x.roster_id] || 0) > (pf[me] || 0)).length;
  // MVP: points scored while in your starting lineup
  const sp = {}; played.forEach(w => (w.m.starters || []).forEach((id, i) => { if (M[id]) sp[id] = (sp[id] || 0) + +(w.m.starters_points?.[i] ?? w.m.players_points?.[id] ?? 0); }));
  const lineup = Object.entries(sp).map(([id, v]) => ({ p: M[id], v })).sort((a, b) => b.v - a.v);
  const by = (a, f) => a.slice().sort((x, y) => f(y) - f(x))[0];
  const best = by(played, w => w.pts), worst = by(played, w => -w.pts);
  const bigWin = by(wins, w => w.pts - w.opp.pts), clutch = by(wins, w => -(w.pts - w.opp.pts)), heart = by(losses, w => w.pts - w.opp.pts), blown = by(losses, w => w.opp.pts - w.pts);
  const fumble = by(played.filter(w => w.call), w => w.call.gap);
  const act = F.sum(played, 'pts'), opt = F.sum(played, 'opt'), iq = opt ? act / opt : 1;
  // front office: pickups (points as your starter after the add) and trades (points each side got after the deal)
  const startPts = (id, from, rid) => d.mu.slice(from - 1).flat().filter(m => (rid == null ? true : m.roster_id === rid) && (rid != null || m.roster_id !== me)).reduce((a, m) => { const i = (m.starters || []).indexOf(id); return a + (i >= 0 ? +(m.starters_points?.[i] ?? m.players_points?.[id] ?? 0) : 0); }, 0);
  const txWk = t => +(t.leg || t.week || 1);
  const adds = d.tx.filter(t => (t.type === 'waiver' || t.type === 'free_agent') && t.adds && Object.values(t.adds).includes(me));
  const pickups = adds.flatMap(t => Object.entries(t.adds).filter(([, rid]) => rid === me).map(([id]) => ({ p: M[id], wk: txWk(t), v: startPts(id, txWk(t), me), faab: t.settings?.waiver_bid }))).filter(x => x.p).sort((a, b) => b.v - a.v);
  const trades = d.tx.filter(t => t.type === 'trade' && (t.roster_ids || []).includes(me)).map(t => {
    const got = Object.entries(t.adds || {}).filter(([, rid]) => rid === me).map(([id]) => id), gave = Object.entries(t.drops || {}).filter(([, rid]) => rid === me).map(([id]) => id);
    const wk = txWk(t), other = (t.roster_ids || []).find(x => x !== me);
    return { wk, other: nameOf(other), got: got.map(id => M[id]).filter(Boolean), gave: gave.map(id => M[id]).filter(Boolean), gotV: F.sum(got, id => startPts(id, wk, me)), gaveV: F.sum(gave, id => startPts(id, wk, null)), picks: (t.draft_picks || []).length };
  });
  const riv = {}; games.forEach(w => { const x = riv[w.opp.rid] ||= { name: w.opp.name, w: 0, l: 0, t: 0, m: 0 }; if (w.pts > w.opp.pts) x.w++; else if (w.pts < w.opp.pts) x.l++; else x.t++; x.m += w.pts - w.opp.pts; });
  // playoffs, from the winners bracket
  const mine = d.br.filter(x => x.t1 === me || x.t2 === me), fin = mine.find(x => x.p && (x.w === me || x.l === me));
  const out = mine.find(x => x.l === me && !x.p);
  const place = fin ? (fin.w === me ? fin.p : fin.p + 1) : null;
  const finish = place === 1 ? 'Champion' : place === 2 ? 'Runner-up' : place ? `${F.ord(place)} place` : out ? `Out in round ${out.r}` : mine.length ? 'Still alive' : (F.D.meta.lastWeek >= d.start ? 'Missed playoffs' : F.ord(standing));
  const done = F.D.meta.lastWeek >= d.end;
  return { weeks: played, r, pf: pf[me] || 0, pa: F.sum(games, w => w.opp.pts), pfRank, standing, n: all.length, lineup, best, worst, bigWin, clutch, heart, blown, fumble, iq, act, opt, pickups, trades, riv: Object.values(riv).sort((a, b) => (b.w + b.l + b.t) - (a.w + a.l + a.t) || a.m - b.m), finish, place, done, moves: adds.length };
}

const mineInBracket = b => !/^\d/.test(b.finish);
const recTxt = r => `${r.w}-${r.l}${r.t ? '-' + r.t : ''}`;
const vsTxt = w => w.opp ? `${F.f1(w.pts)} to ${F.f1(w.opp.pts)} vs ${esc(w.opp.name)}` : `${F.f1(w.pts)} points`;
function view() {
  const D = F.D, season = D.meta.season;
  const hero = (h1, sub, extra = '') => `<section class="hero ink yir-h"><div class="wrap"><a class="crumb" href="#fantasy">← Fantasy hub</a><p class="kicker">Fumbull ${season} Season Playbook</p><h1>${h1}</h1><p>${sub}</p>${extra}</div></section>`;
  if (!F.SL) return hero('Your fantasy season on tape', 'Your record and finish, your MVP, the highlight reel, the costliest bench call, your best pickups and trades, and your rivalries, from your Sleeper league.') +
    `<section class="sec"><div class="wrap">${F.empty('Link your Sleeper league first', 'It takes your Sleeper username, nothing else. Once it\'s linked, come back here.', '<button class="btn" data-sblink>Link a Sleeper league</button>')}<p class="note">Want a player's or an NFL team's season instead? Try the <a href="#yir">Year in review</a>.</p></div></section>`;
  F.slEnsure(); load();
  const s = F.slState();
  if (!s || (!PB.data && !PB.err)) return hero(esc(F.SL.lname), 'Pulling your season from Sleeper…') + F.loadingHTML('Loading every week of your league from Sleeper…');
  if (PB.err) return hero(esc(F.SL.lname), '') + `<section class="sec"><div class="wrap">${F.empty('Couldn\'t load your season', esc(PB.err), '<button class="btn" data-pbre="1">Try again</button>')}</div></section>`;
  if (!s.mine) return hero(esc(F.SL.lname), '') + `<section class="sec"><div class="wrap">${F.empty('No team found', `We couldn't find a team for ${esc(F.SL.user)} in this league.`, '<a class="btn" href="#fantasy">Open the Fantasy hub</a>')}</div></section>`;
  const b = build(s), team = s.name(s.mine);
  if (!b.weeks.length) return hero(esc(team), `${esc(F.SL.lname)}. No scored weeks yet: the Playbook fills in once your league has played a week.`);
  const tiles = [[recTxt(b.r), 'Regular season record'], [b.finish, b.done ? 'Final finish' : mineInBracket(b) ? 'Playoffs' : `In the standings, of ${b.n}`], [F.f1(b.pf), `Points for, ${F.ord(b.pfRank)} of ${b.n}`], [Math.round(b.iq * 100) + '%', 'Lineup IQ']];
  const li = (t, x) => x ? `<li><b>${t}</b> ${x}</li>` : '';
  const mvp = b.lineup[0];
  const highlight = [li('Best week:', b.best && `week ${b.best.wk}, ${vsTxt(b.best)}`), li('Biggest win:', b.bigWin && `week ${b.bigWin.wk}, by ${F.f1(b.bigWin.pts - b.bigWin.opp.pts)} (${vsTxt(b.bigWin)})`), li('Two-minute drill:', b.clutch && b.clutch !== b.bigWin && `week ${b.clutch.wk}, won by just ${F.f1(b.clutch.pts - b.clutch.opp.pts)} (${vsTxt(b.clutch)})`)].join('');
  const fumbles = [li('Fumbull of the year:', b.fumble && `week ${b.fumble.wk}, ${F.pLink(b.fumble.call.b)} scored ${F.f1(b.fumble.call.bp)} on your bench while ${F.pLink(b.fumble.call.s)} started and scored ${F.f1(b.fumble.call.sp)}. That's ${F.f1(b.fumble.call.gap)} points left on the sideline.`),
    li('Points left on the bench:', `${F.f1(Math.max(0, b.opt - b.act))} across the season (your lineups scored ${Math.round(b.iq * 100)}% of the best possible)`),
    li('Heartbreaker:', b.heart && `week ${b.heart.wk}, lost by ${F.f1(b.heart.opp.pts - b.heart.pts)} (${vsTxt(b.heart)})`), li('Lowest week:', b.worst && b.worst !== b.best && `week ${b.worst.wk}, ${vsTxt(b.worst)}`)].join('');
  const office = [...b.pickups.slice(0, 3).map(x => `<li><b>Waiver find:</b> ${F.pLink(x.p)} <span class="mute small">${esc(x.p.pos)}</span>, added in week ${x.wk}${x.faab != null ? ` for $${x.faab}` : ''}, scored ${F.f1(x.v)} in your lineup</li>`),
    ...b.trades.map(t => { const net = t.gotV - t.gaveV; return `<li><b>Trade, week ${t.wk}, with ${esc(t.other)}:</b> got ${t.got.map(F.pLink).join(', ') || 'nothing Fumbull tracks'}, gave ${t.gave.map(F.pLink).join(', ') || 'nothing Fumbull tracks'}${t.picks ? ` (plus ${t.picks} draft pick${t.picks > 1 ? 's' : ''})` : ''}. Since then: ${F.f1(t.gotV)} points in your lineup, ${F.f1(t.gaveV)} in theirs. ${Math.abs(net) < 0.05 ? 'Dead even so far.' : `<span class="${net > 0 ? 'good' : 'bad'}">${net > 0 ? 'You won it' : 'They won it'} by ${F.f1(Math.abs(net))}.</span>`}</li>`; })].join('');
  const W = b.weeks.map(w => w.wk);
  return hero(esc(team), `${esc(F.SL.lname)}, ${b.done ? `the ${season} season in one page` : `the season so far, through week ${b.weeks[b.weeks.length - 1].wk}. The final Playbook lands after your championship week`}.`,
    `<div class="figs">${tiles.map(([v, l]) => `<div class="fig"><b>${esc(v)}</b><span>${esc(l)}</span></div>`).join('')}</div><div class="acts"><button class="btn on" data-pbshare="1">Share card</button> <button class="btn" data-pbre="1">Refresh from Sleeper</button></div>`) +
  `<section class="sec"><div class="wrap stack">
    <div class="grid2"><div class="card"><h2>Season MVP</h2>${mvp ? `<p class="verdict">${F.pLink(mvp.p)} <span class="mute small">${esc(mvp.p.pos)}, ${esc(mvp.p.team)}</span> put up ${F.f1(mvp.v)} points in your starting lineup.</p>` : '<p class="mute">No tracked starters yet.</p>'}
      ${b.lineup.length > 1 ? `<h3 class="mt">The rest of the starting unit</h3><ol class="seeds">${b.lineup.slice(1, 6).map((x, i) => `<li><b>${i + 2}</b> ${F.pLink(x.p)} <span class="mute small">${esc(x.p.pos)}, ${F.f1(x.v)} as a starter</span></li>`).join('')}</ol>` : ''}</div>
    <div class="card"><h2>Highlight reel</h2><ul class="yir-l">${highlight || '<li class="mute">No wins on tape yet.</li>'}</ul></div></div>
    <div class="grid2"><div class="card"><h2>Fumbles and bloopers</h2><ul class="yir-l">${fumbles}</ul></div>
    <div class="card"><h2>Front office</h2><ul class="yir-l">${office || '<li class="mute">No pickups or trades that Fumbull can track.</li>'}</ul><p class="note">${b.moves} waiver or free agent add${b.moves === 1 ? '' : 's'} this season. Trade points count only games in a starting lineup after the deal.</p></div></div>
    ${b.riv.length ? `<div class="card flush scroll"><h2>Rivalries</h2><table><thead><tr><th class="l">Opponent</th><th>Your record</th><th>Point margin</th></tr></thead><tbody>${b.riv.map(x => `<tr><td class="l">${esc(x.name)}</td><td>${x.w}-${x.l}${x.t ? '-' + x.t : ''}</td><td class="${x.m >= 0 ? 'good' : 'bad'}">${F.sgn(x.m, 1)}</td></tr>`).join('')}</tbody></table></div>` : ''}
    <div class="card"><h2>Week by week</h2>${F.lineChart({ aria: `${team} points by week against each opponent`, x: W.map(String), tipX: i => `Week ${W[i]}${b.weeks[i].opp ? ` vs ${b.weeks[i].opp.name}` : ''}`, yMin: 0, fmt: F.f1, series: [{ name: 'You', vals: b.weeks.map(w => w.pts) }, { name: 'Opponent', vals: b.weeks.map(w => w.opp ? w.opp.pts : null) }, { name: 'Best possible', vals: b.weeks.map(w => w.opt) }] })}
      <p class="note">Points straight from Sleeper, so your league's scoring applies. Best possible is the lineup you could have started from your roster that week. Lineup IQ is your points divided by that. Regular season record and standings come from your league's matchups; the finish comes from its playoff bracket.</p></div>
  </div></section>`;
}

function card() {
  const s = F.slState(); if (!s?.mine || !PB.data) return null;
  const b = build(s), K = F.cardKit, SC = K.SC, team = s.name(s.mine), season = F.D.meta.season, mvp = b.lineup[0];
  return { file: `fumbull-playbook-${season}.png`, title: `${team}: Fumbull ${season} Season Playbook`, draw(ctx, logo) {
    K.frame(ctx, logo, `${season} Season Playbook`);
    K.fit(ctx, team, 800, 72, K.RUB, 1080, 40); ctx.fillStyle = SC.cream; ctx.fillText(team, 60, 196);
    ctx.font = `500 26px ${K.INT}`; ctx.fillStyle = SC.mute; ctx.fillText(`${F.SL.lname}${b.done ? '' : ' · season so far'}`, 60, 238);
    const tiles = [[recTxt(b.r), 'Record'], [b.finish, 'Finish'], [Math.round(b.iq * 100) + '%', 'Lineup IQ']];
    tiles.forEach(([v, l], i) => { const x = 60 + i * 360; ctx.fillStyle = SC.card; ctx.beginPath(); ctx.roundRect(x, 270, 340, 130, 18); ctx.fill();
      K.fit(ctx, v, 800, 56, K.RUB, 300, 28); ctx.fillStyle = i ? SC.cream : SC.amber; ctx.fillText(v, x + 24, 345); ctx.font = `600 21px ${K.INT}`; ctx.fillStyle = SC.mute; ctx.fillText(l, x + 24, 380); });
    const lines = [mvp ? `MVP: ${mvp.p.name}, ${F.f1(mvp.v)} points as a starter` : '', b.best ? `Best week: ${F.f1(b.best.pts)} in week ${b.best.wk}` : '', b.fumble ? `Fumbull of the year: ${b.fumble.call.b.name} (${F.f1(b.fumble.call.bp)}) on the bench` : ''].filter(Boolean);
    ctx.font = `600 24px ${K.INT}`; ctx.fillStyle = SC.cream; lines.forEach((l, i) => ctx.fillText('• ' + l, 60, 448 + i * 34));
  } };
}
document.addEventListener('click', e => {
  if (e.target.closest('[data-pbshare]')) { const c = card(); if (c) F.share(c); }
  else if (e.target.closest('[data-pbre]')) { PB.data = null; PB.err = ''; F.slReload(); load(true); F.route(true); }
});
F.pages.push({ id: 'playbook', match: h => h === 'playbook', nav: 'fantasy', view });
F.search.push(q => /playbook|season playbook|wrapped|my season|fantasy recap|year end|end of year|eoy/.test(q) ? [{ href: '#playbook', l: `Fumbull ${F.D.meta.season} Season Playbook`, s: 'Your own fantasy season from your Sleeper league' }] : []);
}
