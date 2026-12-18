/* Year in review (#yir, #yir-p-<player id>, #yir-t-<team>): a shareable season wrap for every player and
   team. Before week 18 is done it's "the season so far"; after, it's the final regular-season wrap.
   Players: fantasy finish, key totals, and where they rank at the position, best game, longest hot streak,
   points by week. Teams: record and finish, playoff odds or seed, best win and worst loss, streaks,
   offense and defense ranks, top players, points by week. Each has a share card (app.js cardKit). */
{
const F = window.Fumbull, esc = (...a) => F.esc(...a);
const LAST = 18;
const done = () => F.D.meta.lastWeek >= LAST;
const kick = () => done() ? `${F.D.meta.season} year in review` : `${F.D.meta.season} season so far · through week ${F.D.meta.lastWeek}`;
const STATS = {
  QB: [['pyd', 'passing yards'], ['ptd', 'passing touchdowns'], ['ryd', 'rushing yards']],
  RB: [['ryd', 'rushing yards'], ['rtd', 'rushing touchdowns'], ['rec', 'catches'], ['yd', 'receiving yards']],
  WR: [['rec', 'catches'], ['yd', 'receiving yards'], ['td', 'receiving touchdowns'], ['tgt', 'targets']],
  TE: [['rec', 'catches'], ['yd', 'receiving yards'], ['td', 'receiving touchdowns'], ['tgt', 'targets']],
};
const rankIn = (list, val, id) => list.sort((a, b) => val(b) - val(a)).findIndex(x => x.id === id) + 1;

function playerData(p) {
  const D = F.D, peers = D.players.filter(x => x.pos === p.pos && x.wk.length);
  const tot = F.sum(p.wk, F.pts), g = p.wk.length, ppg = tot / Math.max(1, g);
  const frank = rankIn([...peers], x => F.sum(x.wk, F.pts), p.id);
  const ranks = (STATS[p.pos] || []).map(([k, l]) => ({ k, l, v: F.sum(p.wk, k), r: rankIn([...peers], x => F.sum(x.wk, k), p.id) })).filter(x => x.v > 0);
  const best = [...p.wk].sort((a, b) => F.pts(b) - F.pts(a))[0];
  let run = 0, top = 0, end = 0; p.wk.forEach(w => { run = F.pts(w) >= ppg ? run + 1 : 0; if (run > top) { top = run; end = w.wk; } });
  const byWk = Object.fromEntries(p.wk.map(w => [w.wk, F.pts(w)]));
  const weeks = Array.from({ length: Math.min(LAST, D.meta.lastWeek) }, (_, i) => i + 1);
  return { tot, g, ppg, frank, ranks, best, streak: top, streakEnd: end, byWk, weeks };
}
function bestLine(w) {
  const b = [];
  if (w.att) b.push(`${w.pyd || 0} passing yards, ${w.ptd || 0} TD`);
  if (w.car) b.push(`${w.ryd || 0} rushing yards${w.rtd ? `, ${w.rtd} TD` : ''}`);
  if (w.rec) b.push(`${w.rec} catches, ${w.yd || 0} yards${w.td ? `, ${w.td} TD` : ''}`);
  return b.join('; ');
}
function playerView(id) {
  const D = F.D, p = D.P[id]; if (!p || !p.wk.length) return F.notFound();
  const d = playerData(p), fmtN = F.FMT[F.fmt];
  const tiles = [[F.f1(d.tot), `${fmtN} points`], [`${p.pos}${d.frank}`, 'Fantasy finish'], [F.f1(d.ppg), 'Points a game'], [d.g, 'Games']];
  const facts = [
    ...d.ranks.filter(x => x.r <= 12).map(x => `<li><b>${F.ord(x.r)}</b> among ${esc(p.pos)}s in ${esc(x.l)} (${x.v.toLocaleString()})</li>`),
    d.best ? `<li><b>Best game:</b> week ${d.best.wk} vs ${esc(d.best.opp)}, ${F.f1(F.pts(d.best))} points${bestLine(d.best) ? ` (${esc(bestLine(d.best))})` : ''}</li>` : '',
    d.streak >= 3 ? `<li><b>Hot streak:</b> ${d.streak} straight games at or above his average, ending week ${d.streakEnd}</li>` : '',
  ].join('');
  const totals = d.ranks.map(x => `<div><span>${esc(x.l[0].toUpperCase() + x.l.slice(1))}</span><b>${x.v.toLocaleString()}</b><small>${F.ord(x.r)} of ${esc(p.pos)}s</small></div>`).join('');
  return `<section class="hero ink yir-h"><div class="wrap"><a class="crumb" href="#p-${esc(id)}">← ${esc(p.name)}</a><p class="kicker">${esc(kick())}</p><h1>${esc(p.name)}</h1><p>${esc(p.pos)}, ${esc(D.T[p.team]?.name || p.team)}${done() ? '' : '. The final wrap arrives after week 18'}.</p>
    <div class="figs">${tiles.map(([v, l]) => `<div class="fig"><b>${esc(v)}</b><span>${esc(l)}</span></div>`).join('')}</div>
    <div class="acts"><button class="btn on" data-yir-share="p-${esc(id)}">Share card</button><a class="btn" href="#p-${esc(id)}">Player page</a></div></div></section>
  <section class="sec"><div class="wrap stack">
    ${facts ? `<div class="card"><h2>Season highlights</h2><ul class="yir-l">${facts}</ul></div>` : ''}
    ${totals ? `<div class="card"><h2>Season totals</h2><div class="kv">${totals}</div></div>` : ''}
    <div class="card"><h2>Points by week</h2>${F.lineChart({ aria: `${p.name} ${fmtN} points by week`, x: d.weeks.map(String), tipX: i => `Week ${d.weeks[i]}`, yMin: 0, fmt: F.f1, series: [{ name: p.name, vals: d.weeks.map(w => d.byWk[w] ?? null) }] })}</div>
  </div></section>`;
}

function teamData(t) {
  const D = F.D, played = t.games.filter(g => g.res != null);
  const div = D.teams.filter(x => x.conf === t.conf && x.div === t.div).sort((a, b) => b.w - a.w || a.l - b.l || (b.pf - b.pa) - (a.pf - a.pa));
  const wins = played.filter(g => g.res === 'W').sort((a, b) => (b.pf - b.pa) - (a.pf - a.pa)), losses = played.filter(g => g.res === 'L').sort((a, b) => (a.pf - a.pa) - (b.pf - b.pa));
  let run = 0, top = 0; played.forEach(g => { run = g.res === 'W' ? run + 1 : 0; top = Math.max(top, run); });
  const roster = D.players.filter(p => p.team === t.id && p.wk.length && p.pos !== 'DEF');
  const lead = k => roster.slice().sort((a, b) => F.sum(b.wk, k) - F.sum(a.wk, k))[0];
  const leaders = [['pyd', 'Passing yards'], ['ryd', 'Rushing yards'], ['yd', 'Receiving yards']].map(([k, l]) => { const p = lead(k); return p && F.sum(p.wk, k) > 0 ? { l, p, v: F.sum(p.wk, k) } : null; }).filter(Boolean);
  const fant = roster.slice().sort((a, b) => F.sum(b.wk, F.pts) - F.sum(a.wk, F.pts)).slice(0, 3);
  let po = null; try { const R = F.poRun(), s = R.now[t.conf].indexOf(t.id); po = { odds: F.poPct(R.C[t.id].po, R.n), seed: s >= 0 && s < 7 ? s + 1 : null }; } catch {}
  return { played, rank: div.indexOf(t) + 1, best: wins[0], worst: losses[0], streak: top, leaders, fant, po };
}
function teamView(id) {
  const D = F.D, t = D.T[id]; if (!t) return F.notFound();
  const d = teamData(t), g = d.played.length;
  const tiles = [[F.rec(t), 'Record'], [F.ord(d.rank), `in the ${t.conf} ${t.div}`], [(t.pf - t.pa > 0 ? '+' : '') + (t.pf - t.pa), 'Point difference'], [done() ? (d.po?.seed ? `No. ${d.po.seed}` : 'Out') : (d.po?.odds || '–'), done() ? 'Playoff seed' : 'Playoff odds']];
  const facts = [
    d.best ? `<li><b>Best win:</b> week ${d.best.wk} ${d.best.home ? 'vs' : 'at'} ${esc(d.best.opp)}, ${d.best.pf}-${d.best.pa}</li>` : '',
    d.worst ? `<li><b>Toughest loss:</b> week ${d.worst.wk} ${d.worst.home ? 'vs' : 'at'} ${esc(d.worst.opp)}, ${d.worst.pf}-${d.worst.pa}</li>` : '',
    d.streak >= 2 ? `<li><b>Longest winning streak:</b> ${d.streak} games</li>` : '',
    t.offEpaRank ? `<li><b>Offense:</b> ${F.ord(t.offEpaRank)} in EPA per play, ${F.f1(t.pf / Math.max(1, g))} points a game</li>` : '',
    t.defEpaRank ? `<li><b>Defense:</b> ${F.ord(t.defEpaRank)} in EPA per play allowed, ${F.f1(t.pa / Math.max(1, g))} points a game allowed</li>` : '',
  ].join('');
  const weeks = d.played.map(x => x.wk);
  return `<section class="hero ink yir-h"><div class="wrap"><a class="crumb" href="#t-${esc(id)}">← ${esc(t.name)}</a><p class="kicker">${esc(kick())}</p><h1>${esc(t.name)}</h1><p>${done() ? 'The regular season in one page.' : 'The season so far. The final wrap arrives after week 18.'}</p>
    <div class="figs">${tiles.map(([v, l]) => `<div class="fig"><b>${esc(v)}</b><span>${esc(l)}</span></div>`).join('')}</div>
    <div class="acts"><button class="btn on" data-yir-share="t-${esc(id)}">Share card</button><a class="btn" href="#t-${esc(id)}">Team page</a></div></div></section>
  <section class="sec"><div class="wrap stack">
    <div class="grid2"><div class="card"><h2>Season highlights</h2><ul class="yir-l">${facts}</ul></div>
    <div class="card"><h2>Team leaders</h2><ul class="yir-l">${d.leaders.map(x => `<li><b>${esc(x.l)}:</b> ${F.pLink(x.p)}, ${x.v.toLocaleString()}</li>`).join('')}${d.fant.length ? `<li><b>Top fantasy scorers:</b> ${d.fant.map(p => `${F.pLink(p)} (${F.f1(F.sum(p.wk, F.pts))})`).join(', ')}</li>` : ''}</ul></div></div>
    ${weeks.length >= 2 ? `<div class="card"><h2>Points by week</h2>${F.lineChart({ aria: `${t.name} points scored and allowed by week`, x: weeks.map(String), tipX: i => `Week ${weeks[i]}: ${d.played[i].home ? 'vs' : 'at'} ${d.played[i].opp}`, yMin: 0, fmt: v => String(Math.round(v)), series: [{ name: 'Scored', vals: d.played.map(x => x.pf) }, { name: 'Allowed', vals: d.played.map(x => x.pa) }] })}</div>` : ''}
  </div></section>`;
}

function indexView() {
  const D = F.D, mine = F.myTeam?.(), fol = [...F.follow].map(id => D.P[id]).filter(p => p?.wk.length);
  const stars = D.players.filter(p => p.wk.length && p.pos !== 'DEF' && p.pos !== 'K').sort((a, b) => F.sum(b.wk, F.pts) - F.sum(a.wk, F.pts)).slice(0, 12);
  const chip = (h, l) => `<a class="btn" href="#yir-${h}">${l}</a>`;
  return `<section class="hero ink"><div class="wrap"><h1>${D.meta.season} year in review</h1><p>A shareable season wrap for every player and team. ${done() ? 'The regular season is done: these are the final numbers.' : `Right now it's the season so far, through week ${D.meta.lastWeek}; the final wraps land after week 18.`}</p></div></section>
  <section class="sec"><div class="wrap stack">
    ${mine || fol.length ? `<div class="card"><h2>Yours</h2><div class="acts">${mine ? chip('t-' + mine, esc(D.T[mine].name)) : ''}${fol.map(p => chip('p-' + p.id, esc(p.name))).join('')}</div></div>` : ''}
    <div class="card"><h2>Top fantasy scorers</h2><div class="acts">${stars.map(p => chip('p-' + p.id, `${esc(p.name)} <span class="mute small">${esc(p.pos)}</span>`)).join('')}</div><p class="note">Any other player: open their page and tap Year in review.</p></div>
    <div class="card"><h2>Teams</h2><div class="acts">${[...D.teams].sort((a, b) => a.name.localeCompare(b.name)).map(t => chip('t-' + t.id, esc(t.name))).join('')}</div></div>
  </div></section>`;
}

// share cards
function card(h) {
  const K = F.cardKit, SC = K.SC, D = F.D;
  if (h.startsWith('p-')) {
    const p = D.P[h.slice(2)], d = playerData(p);
    const lines = [...d.ranks.filter(x => x.r <= 12).slice(0, 2).map(x => `${F.ord(x.r)} among ${p.pos}s in ${x.l}`), d.best ? `Best game: ${F.f1(F.pts(d.best))} pts vs ${d.best.opp} (week ${d.best.wk})` : ''].filter(Boolean);
    return { file: `fumbull-${p.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${D.meta.season}-review.png`, title: `${p.name}: ${kick()}`, draw(ctx, logo) {
      K.frame(ctx, logo, kick());
      K.fit(ctx, p.name, 800, 72, K.RUB, 1080, 40); ctx.fillStyle = SC.cream; ctx.fillText(p.name, 60, 196);
      ctx.font = `500 26px ${K.INT}`; ctx.fillStyle = SC.mute; ctx.fillText(`${p.pos} · ${D.T[p.team]?.name || p.team} · ${d.g} games`, 60, 238);
      const tiles = [[F.f1(d.tot), `${F.FMT[F.fmt]} points`], [`${p.pos}${d.frank}`, 'Fantasy finish'], [F.f1(d.ppg), 'Points a game']];
      tiles.forEach(([v, l], i) => { const x = 60 + i * 360; ctx.fillStyle = SC.card; ctx.beginPath(); ctx.roundRect(x, 270, 340, 130, 18); ctx.fill();
        ctx.font = `800 56px ${K.RUB}`; ctx.fillStyle = i ? SC.cream : SC.amber; ctx.fillText(v, x + 24, 345); ctx.font = `600 21px ${K.INT}`; ctx.fillStyle = SC.mute; ctx.fillText(l, x + 24, 380); });
      ctx.font = `600 24px ${K.INT}`; ctx.fillStyle = SC.cream; lines.forEach((l, i) => ctx.fillText('• ' + l, 60, 452 + i * 36));
    } };
  }
  const t = D.T[h.slice(2)], d = teamData(t);
  return { file: `fumbull-${t.id.toLowerCase()}-${D.meta.season}-review.png`, title: `${t.name}: ${kick()}`, draw(ctx, logo) {
    K.frame(ctx, logo, kick());
    K.fit(ctx, t.name, 800, 72, K.RUB, 1080, 40); ctx.fillStyle = SC.cream; ctx.fillText(t.name, 60, 196);
    ctx.font = `500 26px ${K.INT}`; ctx.fillStyle = SC.mute; ctx.fillText(`${F.ord(d.rank)} in the ${t.conf} ${t.div}`, 60, 238);
    const tiles = [[F.rec(t), 'Record'], [(t.pf - t.pa > 0 ? '+' : '') + (t.pf - t.pa), 'Point difference'], [done() ? (d.po?.seed ? `No. ${d.po.seed}` : 'Out') : (d.po?.odds || '–'), done() ? 'Playoff seed' : 'Playoff odds']];
    tiles.forEach(([v, l], i) => { const x = 60 + i * 360; ctx.fillStyle = SC.card; ctx.beginPath(); ctx.roundRect(x, 270, 340, 130, 18); ctx.fill();
      ctx.font = `800 56px ${K.RUB}`; ctx.fillStyle = i ? SC.cream : SC.amber; ctx.fillText(v, x + 24, 345); ctx.font = `600 21px ${K.INT}`; ctx.fillStyle = SC.mute; ctx.fillText(l, x + 24, 380); });
    const lines = [d.best ? `Best win: ${d.best.pf}-${d.best.pa} ${d.best.home ? 'vs' : 'at'} ${d.best.opp} (week ${d.best.wk})` : '', d.leaders[0] ? `${d.leaders[0].l}: ${d.leaders[0].p.name}, ${d.leaders[0].v.toLocaleString()}` : ''].filter(Boolean);
    ctx.font = `600 24px ${K.INT}`; ctx.fillStyle = SC.cream; lines.forEach((l, i) => ctx.fillText('• ' + l, 60, 452 + i * 36));
  } };
}

document.addEventListener('click', e => { const b = e.target.closest('[data-yir-share]'); if (b) F.share(card(b.dataset.yirShare)); });
const btn = h => `<a class="btn" href="#yir-${h}"><span class="bi" aria-hidden="true">🗓️</span>Year in review</a>`;
(F.slots.playerActs ||= []).push(p => F.D.P[p.id]?.wk.length ? btn('p-' + p.id) : '');
(F.slots.teamActs ||= []).push(t => btn('t-' + t.id));
F.pages.push({ id: 'yir', match: h => h === 'yir' || /^yir-[pt]-/.test(h), nav: 'players', need: h => h.startsWith('yir-t-') && !F.PR ? F.prLoad() : null, view: h => h === 'yir' ? indexView() : h.startsWith('yir-p-') ? playerView(h.slice(6)) : teamView(h.slice(6)) });
F.search.push(q => /year in review|wrap|wrapped|season review|recap of the season/.test(q) ? [{ href: '#yir', l: 'Year in review', s: 'Shareable season wraps for players and teams' }] : []);
}
