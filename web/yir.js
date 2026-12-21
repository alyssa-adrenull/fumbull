/* Year in review (#yir, #yir-p-<player id>, #yir-t-<team>): a shareable season wrap for every player and
   team. Before week 18 is done it's "the season so far"; after, it's the final regular-season wrap.
   Players: fantasy finish, key totals, and where they rank at the position, best game, longest hot streak,
   points by week. Teams: record and finish, playoff odds or seed, best win and worst loss, streaks,
   offense and defense ranks, top players, points by week. Each has a share card (app.js cardKit).
   Past seasons since 1999 (#yir-<year>, #yir-<year>-p-<id>, #yir-<year>-t-<team>) are built in the browser from
   the history data (season-<year>.json, weeks-<year>.json) and the game finder's player games (finder/<year>.json)
   for best game, streaks and points by week. A Season dropdown in the side panel switches years. */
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
// Season dropdown (side panel): opts = [[hash, label]], first is the newest
const seasonSel = (opts, on) => opts.length > 1 ? `<div class="controls"><label class="small">Season <select data-yirgo aria-label="Season">${opts.map(([h, l]) => `<option value="${esc(h)}"${h === on ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label></div>` : '';
document.addEventListener('change', e => { const s = e.target.closest('[data-yirgo]'); if (s) location.hash = s.value; });
// the share card layout used by every review: name, a sub line, three tiles and up to two lines
function paint(ctx, logo, o) {
  const K = F.cardKit, SC = K.SC;
  K.frame(ctx, logo, o.kick);
  const bw = K.badge(ctx, o.team, 1140, 138, 64, true);
  K.fit(ctx, o.name, 800, 72, K.RUB, 1080 - (bw && bw + 28), 40); ctx.fillStyle = SC.cream; ctx.fillText(o.name, 60, 196);
  ctx.font = `500 26px ${K.INT}`; ctx.fillStyle = SC.mute; ctx.fillText(o.sub, 60, 238);
  o.tiles.forEach(([v, l], i) => { const x = 60 + i * 360; ctx.fillStyle = SC.card; ctx.beginPath(); ctx.roundRect(x, 270, 340, 130, 18); ctx.fill();
    K.fit(ctx, String(v), 800, 56, K.RUB, 300, 30); ctx.fillStyle = i ? SC.cream : SC.amber; ctx.fillText(v, x + 24, 345); ctx.font = `600 21px ${K.INT}`; ctx.fillStyle = SC.mute; ctx.fillText(l, x + 24, 380); });
  ctx.font = `600 24px ${K.INT}`; ctx.fillStyle = SC.cream; o.lines.filter(Boolean).slice(0, 3).forEach((l, i) => ctx.fillText('• ' + l, 60, 452 + i * 36));
}
// extra cards from yirmore.js (season drive chart, biggest moments, and more)
const xs = (k, c) => (F.slots[k] || []).map(f => { try { return f(c) || ''; } catch (e) { console.error(e); return ''; } }).join('');
const careerOf = id => { const S = H.car[shardKey(id)], P = S?.players[id]; return P ? { cols: S.cols, s: P.s } : null; };
const slug = x => x.toLowerCase().replace(/[^a-z0-9]+/g, '-');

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
    ${seasonSel(playerOpts(id), 'yir-p-' + id)}
    ${facts ? `<div class="card"><h2>Season highlights</h2><ul class="yir-l">${facts}</ul></div>` : ''}
    ${totals ? `<div class="card"><h2>Season totals</h2><div class="kv">${totals}</div></div>` : ''}
    <div class="card"><h2>Points by week</h2>${F.lineChart({ aria: `${p.name} ${fmtN} points by week`, x: d.weeks.map(String), tipX: i => `Week ${d.weeks[i]}`, yMin: 0, fmt: F.f1, series: [{ name: p.name, vals: d.weeks.map(w => d.byWk[w] ?? null) }] })}</div>
    ${xs('yirPlayer', { y: D.meta.season, cur: true, id, pos: p.pos, games: d.g, fpts: d.tot, career: careerOf(id),
      weeks: p.wk.map(w => ({ wk: w.wk, opp: w.opp, pts: F.pts(w), gid: D.T[p.team]?.games.find(g => g.wk === w.wk)?.gid })),
      tot: Object.fromEntries(Object.entries(F.yirKeys || {}).map(([k, v]) => [k, F.sum(p.wk, v)])) })}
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
  return `<section class="hero ink yir-h"><div class="wrap"><a class="crumb" href="${F.tNow(id)}">← ${F.D.meta.season} ${esc(t.name)}</a><p class="kicker">${esc(kick())}</p><h1>${esc(t.name)}</h1><p>${done() ? 'The regular season in one page.' : 'The season so far. The final wrap arrives after week 18.'}</p>
    <div class="figs">${tiles.map(([v, l]) => `<div class="fig"><b>${esc(v)}</b><span>${esc(l)}</span></div>`).join('')}</div>
    <div class="acts"><button class="btn on" data-yir-share="t-${esc(id)}">Share card</button><a class="btn" href="${F.tNow(id)}">Season page</a></div></div></section>
  <section class="sec"><div class="wrap stack">
    ${seasonSel(teamOpts(id), 'yir-t-' + id)}
    <div class="grid2"><div class="card"><h2>Season highlights</h2><ul class="yir-l">${facts}</ul></div>
    <div class="card"><h2>Team leaders</h2><ul class="yir-l">${d.leaders.map(x => `<li><b>${esc(x.l)}:</b> ${F.pLink(x.p)}, ${x.v.toLocaleString()}</li>`).join('')}${d.fant.length ? `<li><b>Top fantasy scorers:</b> ${d.fant.map(p => `${F.pLink(p)} (${F.f1(F.sum(p.wk, F.pts))})`).join(', ')}</li>` : ''}</ul></div></div>
    ${weeks.length >= 2 ? `<div class="card"><h2>Points by week</h2>${F.lineChart({ aria: `${t.name} points scored and allowed by week`, x: weeks.map(String), tipX: i => `Week ${weeks[i]}: ${d.played[i].home ? 'vs' : 'at'} ${d.played[i].opp}`, yMin: 0, fmt: v => String(Math.round(v)), series: [{ name: 'Scored', vals: d.played.map(x => x.pf) }, { name: 'Allowed', vals: d.played.map(x => x.pa) }] })}</div>` : ''}
    ${xs('yirTeam', { y: D.meta.season, cur: true, fr: id, ab: id, name: t.name, games: d.played.map(x => ({ wk: x.wk, opp: x.opp, home: x.home, pf: x.pf, pa: x.pa, res: x.res, gid: x.gid })) })}
  </div></section>`;
}

function indexView() {
  const D = F.D, mine = F.myTeam?.(), fol = [...F.follow].map(id => D.P[id]).filter(p => p?.wk.length);
  const stars = D.players.filter(p => p.wk.length && p.pos !== 'DEF' && p.pos !== 'K').sort((a, b) => F.sum(b.wk, F.pts) - F.sum(a.wk, F.pts)).slice(0, 12);
  const chip = (h, l) => `<a class="btn" href="#yir-${h}">${l}</a>`;
  return `<section class="hero ink"><div class="wrap"><h1>${D.meta.season} year in review</h1><p>A shareable season wrap for every player and team, for this season and every season back to 1999. ${done() ? 'The regular season is done: these are the final numbers.' : `Right now it's the season so far, through week ${D.meta.lastWeek}; the final wraps land after week 18.`}</p></div></section>
  <section class="sec"><div class="wrap stack">
    ${seasonSel(indexOpts(), 'yir')}
    ${mine || fol.length ? `<div class="card"><h2>Yours</h2><div class="acts">${mine ? chip('t-' + mine, esc(D.T[mine].name)) : ''}${fol.map(p => chip('p-' + p.id, esc(p.name))).join('')}</div></div>` : ''}
    <div class="card"><h2>Top fantasy scorers</h2><div class="acts">${stars.map(p => chip('p-' + p.id, `${esc(p.name)} <span class="mute small">${esc(p.pos)}</span>`)).join('')}</div><p class="note">Any other player: open their page and tap Year in review.</p></div>
    <div class="card"><h2>Teams</h2><div class="acts">${[...D.teams].sort((a, b) => a.name.localeCompare(b.name)).map(t => chip('t-' + t.id, esc(t.name))).join('')}</div></div>
  </div></section>`;
}

// ---------- past seasons ----------
const H = { all: null, s: {}, w: {}, f: {}, car: {} };
const DEFP = new Set(['DE', 'DT', 'NT', 'DL', 'LB', 'ILB', 'OLB', 'MLB', 'CB', 'S', 'FS', 'SS', 'DB', 'SAF']);
const grp = pos => DEFP.has(pos) ? 'DEF' : pos === 'FB' ? 'RB' : pos === 'PK' ? 'K' : pos;
const FANT = new Set(['QB', 'RB', 'WR', 'TE']); // the history files have no kicker fantasy points
const shardKey = id => String(F.shardOf(id)).padStart(2, '0');
const tk = r => r.def_tackles_solo + r.def_tackle_assists;
const PSTATS = {
  QB: [['passing_yards', 'passing yards'], ['passing_tds', 'passing touchdowns'], ['rushing_yards', 'rushing yards']],
  RB: [['rushing_yards', 'rushing yards'], ['rushing_tds', 'rushing touchdowns'], ['receptions', 'catches'], ['receiving_yards', 'receiving yards']],
  WR: [['receptions', 'catches'], ['receiving_yards', 'receiving yards'], ['receiving_tds', 'receiving touchdowns'], ['targets', 'targets']],
  TE: [['receptions', 'catches'], ['receiving_yards', 'receiving yards'], ['receiving_tds', 'receiving touchdowns'], ['targets', 'targets']],
  K: [['fg_made', 'field goals'], ['fg_long', 'longest field goal']],
  DEF: [[tk, 'tackles'], ['def_sacks', 'sacks'], ['def_interceptions', 'interceptions'], ['def_pass_defended', 'passes defended'], ['def_fumbles_forced', 'forced fumbles']],
};
const PO = { 'Won Super Bowl': ['Champions', 'won the Super Bowl'], 'Lost Super Bowl': ['Super Bowl', 'lost the Super Bowl'], 'Lost conference title game': ['Conf. title', 'lost the conference title game'], 'Lost divisional round': ['Divisional', 'lost in the divisional round'], 'Lost wild card': ['Wild card', 'lost in the wild card round'] };
const cap = x => x[0].toUpperCase() + x.slice(1);
const RD = { WC: 'Wild card', DIV: 'Divisional round', CON: 'Conference title game', SB: 'Super Bowl' };
const pastKick = y => `${y} year in review`;
const years = () => (H.all?.seasons || []).map(s => s.season).filter(y => y < F.D.meta.season);
const regMax = y => Math.max(0, ...(H.w[y]?.weeks || []).filter(w => w.kind === 'REG').map(w => w.wk)) || (y >= 2021 ? 18 : 17);
const n0 = x => Math.round(x || 0).toLocaleString();
const nT = x => Number.isInteger(x) ? x.toLocaleString() : x.toFixed(1);

// what a page needs loaded; null when it's all here
function pastNeed(y, kind, id) {
  const jobs = [];
  if (!H.all) jobs.push(F.histGet('seasons.json').then(x => { H.all = x; }, () => { H.all = { seasons: [] }; }));
  if (y && !(y in H.s)) jobs.push(F.histGet(`season-${y}.json`).then(x => { H.s[y] = x; }, () => { H.s[y] = null; }));
  if (y && !(y in H.w)) jobs.push(F.histGet(`weeks-${y}.json`).then(x => { H.w[y] = x; }, () => { H.w[y] = null; }));
  if (y && kind === 'p' && !(y in H.f)) jobs.push(F.getJSON(`finder/${y}.json`).then(x => { H.f[y] = x; }, () => { H.f[y] = null; }));
  if (kind === 'p' && !(shardKey(id) in H.car)) { const k = shardKey(id); jobs.push(F.histGet(`careers/${k}.json`).then(x => { H.car[k] = x; }, () => { H.car[k] = null; })); }
  return jobs.length ? Promise.all(jobs) : null;
}
// Season dropdowns
const curOpt = (h, ok) => ok ? [[h, `${F.D.meta.season}${done() ? '' : ' (so far)'}`]] : [];
const playerOpts = id => { const C = H.car[shardKey(id)]?.players[id];
  return [...curOpt('yir-p-' + id, F.D.P[id]?.wk.length), ...[...new Set((C?.s || []).map(r => r[0]))].filter(y => y < F.D.meta.season).sort((a, b) => b - a).map(y => [`yir-${y}-p-${id}`, String(y)])]; };
const teamOpts = fr => [...curOpt('yir-t-' + fr, F.D.T[fr]), ...(H.all?.seasons || []).filter(s => s.season < F.D.meta.season && Object.values(s.teams).some(r => r[0] === fr)).map(s => [`yir-${s.season}-t-${fr}`, String(s.season)])];
const indexOpts = () => [['yir', `${F.D.meta.season}${done() ? '' : ' (so far)'}`], ...years().map(y => [`yir-${y}`, String(y)])];

function seasonTools(y) {
  const S = H.s[y]; if (!S) return null;
  if (S._yir) return S._yir;
  const C = Object.fromEntries(S.cols.map((c, i) => [c, i + 4]));
  const obj = r => { const o = Object.fromEntries(S.cols.map(c => [c, r[C[c]] || 0])); o.id = r[0]; o.name = r[1]; o.pos = r[2]; o.team = r[3]; o.g = grp(r[2]); return o; };
  const rows = S.players.map(obj).filter(r => r.games);
  return S._yir = { rows, byId: Object.fromEntries(rows.map(r => [r.id, r])), team: Object.fromEntries(S.teams.map(t => [t.id, t])) };
}
const fpt = r => F.fpOf(r.fantasy_points, r.fantasy_points_ppr, r.receptions, r, r.g);
const sv = (r, k) => typeof k === 'function' ? k(r) : r[k] || 0;
const rankOf = (peers, k, me) => 1 + peers.filter(x => sv(x, k) > sv(me, k)).length;

// one player's games that season from the game finder
function gamesOf(y, id) {
  const X = H.f[y]; if (!X) return [];
  const pi = X.p.findIndex(p => p[0] === id); if (pi < 0) return [];
  const ix = Object.fromEntries(X.c.map((c, i) => [c, i + 3])), reg = regMax(y), pos = grp(X.p[pi][2]);
  return X.r.filter(r => r[0] === pi).map(r => {
    const g = X.g[r[1]], v = k => r[ix[k]] || 0, home = r[2] === 1, wk = +String(g[g.length - 1]).split('_')[1];
    const w = { wk, post: wk > reg, opp: home ? g[1] : g[2], home, pos, cmp: v('cmp'), att: v('att'), pyd: v('pyd'), ptd: v('ptd'), int: v('int'), car: v('car'), ryd: v('ryd'), rtd: v('rtd'),
      rec: v('rec'), tgt: v('tgt'), yd: v('reyd'), td: v('retd'), fl: v('fl'), sk: v('sk'), dint: v('dint'), tkl: v('tkl'), ff: v('ff'), fgm: v('fgm'), fga: v('fga'), fgl: v('fgl'), ppr: v('ppr') };
    w.std = w.ppr - w.rec; w.half = w.ppr - w.rec / 2;
    return w;
  }).sort((a, b) => a.wk - b.wk);
}
const defScore = w => w.sk * 3 + w.dint * 3 + w.ff * 2 + w.tkl * 0.5;
function gameLine(w) {
  const b = [];
  if (w.att) b.push(`${w.pyd} passing yards, ${w.ptd} TD`);
  if (w.car) b.push(`${w.ryd} rushing yards${w.rtd ? `, ${w.rtd} TD` : ''}`);
  if (w.rec) b.push(`${w.rec} catches, ${w.yd} yards${w.td ? `, ${w.td} TD` : ''}`);
  if (w.fga) b.push(`${w.fgm} of ${w.fga} field goal${w.fga === 1 ? '' : 's'}`);
  const pl = (n, one, many = one + 's') => n ? `${nT(n)} ${n === 1 ? one : many}` : '';
  if (!b.length && (w.tkl || w.sk || w.dint)) b.push([pl(w.tkl, 'solo tackle'), pl(w.sk, 'sack'), pl(w.dint, 'interception'), pl(w.ff, 'forced fumble')].filter(Boolean).join(', '));
  return b.join('; ');
}

function pastPlayerData(y, id) {
  const T = seasonTools(y), me = T?.byId[id]; if (!me) return null;
  const g = me.g, fant = FANT.has(g), peers = T.rows.filter(r => r.g === g);
  const tot = fant ? fpt(me) : 0, ppg = tot / Math.max(1, me.games), frank = fant ? 1 + peers.filter(x => fpt(x) > tot).length : 0;
  const ranks = (PSTATS[g] || []).map(([k, l]) => ({ l, v: sv(me, k), r: rankOf(peers, k, me) })).filter(x => x.v > 0);
  const gl = gamesOf(y, id), reg = gl.filter(w => !w.post), post = gl.filter(w => w.post);
  const score = fant ? w => F.pts(w) : g === 'K' ? w => w.fgm * 3 + w.fgl / 10 : defScore;
  const best = [...reg].sort((a, b) => score(b) - score(a))[0];
  let run = 0, top = 0, end = 0; if (fant) reg.forEach(w => { run = F.pts(w) >= ppg ? run + 1 : 0; if (run > top) { top = run; end = w.wk; } });
  const weeks = Array.from({ length: regMax(y) }, (_, i) => i + 1), byWk = Object.fromEntries(reg.map(w => [w.wk, fant ? F.pts(w) : g === 'K' ? w.fgm : w.tkl]));
  const team = T.team[me.team];
  return { me, g, fant, tot, ppg, frank, ranks, best, streak: top, streakEnd: end, weeks, byWk, post, team, regG: reg, label: g === 'DEF' ? 'defenders' : g + 's' };
}
const otherTiles = ({ g, me }) => g === 'K' ? [[me.fg_made, 'Field goals'], [me.fg_att ? `${Math.round(me.fg_made / me.fg_att * 100)}%` : '–', 'Field goal rate'], [me.fg_long, 'Longest']]
  : g === 'DEF' ? [[n0(tk(me)), 'Tackles'], [nT(me.def_sacks), 'Sacks'], [me.def_interceptions, 'Interceptions']] : [];
function pastPlayerView(y, id) {
  const d = pastPlayerData(y, id); if (!d) return F.notFound();
  const { me } = d, fmtN = F.FMT[F.fmt], tm = d.team;
  const tiles = d.fant ? [[F.f1(d.tot), `${fmtN} points`], [`${d.g}${d.frank}`, 'Fantasy finish'], [F.f1(d.ppg), 'Points a game'], [me.games, 'Games']]
    : otherTiles(d).concat([[me.games, 'Games']]);
  const pp = d.post.length ? (d.fant ? `${d.post.length} playoff game${d.post.length > 1 ? 's' : ''}, ${F.f1(F.sum(d.post, F.pts))} points` : `${d.post.length} playoff game${d.post.length > 1 ? 's' : ''}`) : '';
  const facts = [
    ...d.ranks.filter(x => x.r <= 12).map(x => `<li><b>${F.ord(x.r)}</b> among ${esc(d.label)} in ${esc(x.l)} (${nT(x.v)})</li>`),
    d.best ? `<li><b>Best game:</b> week ${d.best.wk} ${d.best.home ? 'vs' : 'at'} ${esc(d.best.opp)}${d.fant ? `, ${F.f1(F.pts(d.best))} points` : ''}${gameLine(d.best) ? ` (${esc(gameLine(d.best))})` : ''}</li>` : '',
    d.streak >= 3 ? `<li><b>Hot streak:</b> ${d.streak} straight games at or above his average, ending week ${d.streakEnd}</li>` : '',
    tm ? `<li><b>${esc(tm.name)}:</b> ${tm.w}-${tm.l}${tm.t ? '-' + tm.t : ''}, ${tm.po ? esc(PO[tm.po]?.[1] || tm.po) : 'missed the playoffs'}${pp ? `. ${esc(pp)}` : ''}</li>` : '',
  ].join('');
  const totals = d.ranks.map(x => `<div><span>${esc(x.l[0].toUpperCase() + x.l.slice(1))}</span><b>${nT(x.v)}</b><small>${F.ord(x.r)} of ${esc(d.label)}</small></div>`).join('');
  const chartN = d.fant ? `${fmtN} points` : d.g === 'K' ? 'Field goals' : d.g === 'DEF' ? 'Solo tackles' : '';
  return `<section class="hero ink yir-h"><div class="wrap"><a class="crumb" href="#c-${esc(id)}">← ${esc(me.name)}</a><p class="kicker">${esc(pastKick(y))}</p><h1>${esc(me.name)}</h1><p>${esc(me.pos)}, ${esc(tm?.name || me.team)}, ${y}.</p>
    <div class="figs">${tiles.map(([v, l]) => `<div class="fig"><b>${esc(String(v))}</b><span>${esc(l)}</span></div>`).join('')}</div>
    <div class="acts"><button class="btn on" data-yir-share="${y}-p-${esc(id)}">Share card</button><a class="btn" href="#c-${esc(id)}">Career page</a><a class="btn" href="#ts-${esc(me.team)}-${y}">${y} ${esc(tm?.name.split(' ').pop() || me.team)}</a></div></div></section>
  <section class="sec"><div class="wrap stack">
    ${seasonSel(playerOpts(id), `yir-${y}-p-${id}`)}
    ${facts ? `<div class="card"><h2>Season highlights</h2><ul class="yir-l">${facts}</ul></div>` : ''}
    ${totals ? `<div class="card"><h2>Season totals</h2><div class="kv">${totals}</div></div>` : ''}
    ${chartN && Object.keys(d.byWk).length >= 2 ? `<div class="card"><h2>${esc(chartN)} by week</h2>${F.lineChart({ aria: `${me.name} ${chartN} by week, ${y}`, x: d.weeks.map(String), tipX: i => `Week ${d.weeks[i]}`, yMin: 0, fmt: d.fant ? F.f1 : String, series: [{ name: me.name, vals: d.weeks.map(w => d.byWk[w] ?? null) }] })}</div>` : ''}
    <p class="note">Regular season${d.fant ? `, ${esc(fmtN)} scoring (set in the top bar)` : ''}. Ranks are among every ${esc(d.g === 'DEF' ? 'defensive player' : d.g)} who played that season${d.fant ? '' : '. Fantasy points are shown for quarterbacks, running backs, receivers, and tight ends'}.</p>
    ${xs('yirPlayer', { y, cur: false, id, pos: d.g, games: me.games, fpts: d.tot, career: careerOf(id),
      weeks: d.fant ? d.regG.map(w => ({ wk: w.wk, opp: w.opp, home: w.home, pts: F.pts(w) })) : [], tot: me })}
  </div></section>`;
}

function pastTeamData(y, q) {
  const S = H.s[y]; if (!S) return null;
  const t = S.teams.find(x => x.id === q) || S.teams.find(x => x.fr === q); if (!t) return null;
  const id = t.id, reg = regMax(y), T = seasonTools(y);
  const games = (H.w[y]?.weeks || []).filter(w => w.kind === 'REG').flatMap(w => w.games.filter(g => g.a === id || g.h === id).map(g => { const home = g.h === id, pf = home ? g.hs : g.as, pa = home ? g.as : g.hs;
    return { wk: w.wk, home, opp: home ? g.a : g.h, pf, pa, res: pf > pa ? 'W' : pf < pa ? 'L' : 'T' }; }));
  const div = S.teams.filter(x => x.div === t.div).sort((a, b) => (b.w + b.t / 2) - (a.w + a.t / 2) || (b.pf - b.pa) - (a.pf - a.pa));
  const wins = games.filter(g => g.res === 'W').sort((a, b) => (b.pf - b.pa) - (a.pf - a.pa)), losses = games.filter(g => g.res === 'L').sort((a, b) => (a.pf - a.pa) - (b.pf - b.pa));
  let run = 0, top = 0; games.forEach(g => { run = g.res === 'W' ? run + 1 : 0; top = Math.max(top, run); });
  const roster = T.rows.filter(r => r.team === id);
  const leaders = [['passing_yards', 'Passing yards'], ['rushing_yards', 'Rushing yards'], ['receiving_yards', 'Receiving yards'], ['def_sacks', 'Sacks']].map(([k, l]) => { const p = roster.slice().sort((a, b) => b[k] - a[k])[0]; return p && p[k] > 0 ? { l, p, v: p[k] } : null; }).filter(Boolean);
  const fant = roster.filter(r => FANT.has(r.g)).sort((a, b) => fpt(b) - fpt(a)).slice(0, 3);
  const po = S.playoffs.filter(g => g.a === id || g.h === id).map(g => { const home = g.h === id, pf = home ? g.hs : g.as, pa = home ? g.as : g.hs; return { rd: g.rd, opp: home ? g.a : g.h, home, pf, pa, ot: g.ot }; });
  const offR = 1 + S.teams.filter(x => x.pf > t.pf).length, defR = 1 + S.teams.filter(x => x.pa < t.pa).length;
  return { t, games, rank: div.indexOf(t) + 1, best: wins[0], worst: losses[0], streak: top, leaders, fant, po, offR, defR, reg, n: S.teams.length };
}
const poTile = t => t.po ? (t.po === 'Won Super Bowl' ? ['Champions', 'Won the Super Bowl'] : [PO[t.po]?.[0] || 'Playoffs', 'Playoff exit']) : ['Missed', 'Playoffs'];
const ptLink = (opp, y) => `<a href="#ts-${esc(opp)}-${y}">${F.tmb(opp, 1)}</a>`;
function pastTeamView(y, q) {
  const d = pastTeamData(y, q); if (!d) return F.notFound();
  const { t } = d, g = d.games.length || Math.max(1, t.w + t.l + t.t), rec = `${t.w}-${t.l}${t.t ? '-' + t.t : ''}`;
  const tiles = [[rec, 'Record'], [F.ord(d.rank), `in the ${t.div}`], [(t.pf - t.pa > 0 ? '+' : '') + (t.pf - t.pa), 'Point difference'], poTile(t)];
  const facts = [
    d.best ? `<li><b>Best win:</b> week ${d.best.wk} ${d.best.home ? 'vs' : 'at'} ${ptLink(d.best.opp, y)}, ${d.best.pf}-${d.best.pa}</li>` : '',
    d.worst ? `<li><b>Toughest loss:</b> week ${d.worst.wk} ${d.worst.home ? 'vs' : 'at'} ${ptLink(d.worst.opp, y)}, ${d.worst.pf}-${d.worst.pa}</li>` : '',
    d.streak >= 2 ? `<li><b>Longest winning streak:</b> ${d.streak} games</li>` : '',
    `<li><b>Offense:</b> ${F.ord(d.offR)} of ${d.n} in points, ${F.f1(t.pf / g)} a game</li>`,
    `<li><b>Defense:</b> ${F.ord(d.defR)} of ${d.n} in points allowed, ${F.f1(t.pa / g)} a game</li>`,
    d.po.length ? `<li><b>Playoffs:</b> ${d.po.map(p => `${esc(RD[p.rd] || p.rd)} ${p.pf > p.pa ? 'win' : 'loss'} ${p.home || p.rd === 'SB' ? 'vs' : 'at'} ${ptLink(p.opp, y)}, ${p.pf}-${p.pa}${p.ot ? ' (OT)' : ''}`).join('; ')}</li>` : '',
  ].join('');
  const pl = r => `<a href="#yir-${y}-p-${esc(r.id)}">${F.nm(r.name)}</a>`;
  return `<section class="hero ink yir-h"><div class="wrap"><a class="crumb" href="#ts-${esc(t.fr)}-${y}">← ${y} ${esc(t.name)}</a><p class="kicker">${esc(pastKick(y))}</p><h1>${esc(t.name)}</h1><p>The ${y} season in one page. ${t.po ? esc(cap(PO[t.po]?.[1] || t.po)) + '.' : 'Missed the playoffs.'}</p>
    <div class="figs">${tiles.map(([v, l]) => `<div class="fig"><b>${esc(String(v))}</b><span>${esc(l)}</span></div>`).join('')}</div>
    <div class="acts"><button class="btn on" data-yir-share="${y}-t-${esc(t.fr)}">Share card</button><a class="btn" href="#ts-${esc(t.fr)}-${y}">Season page</a>${F.D.T[t.fr] ? `<a class="btn" href="#t-${esc(t.fr)}">${esc(F.D.T[t.fr].name)} today</a>` : ''}</div></div></section>
  <section class="sec"><div class="wrap stack">
    ${seasonSel(teamOpts(t.fr), `yir-${y}-t-${t.fr}`)}
    <div class="grid2"><div class="card"><h2>Season highlights</h2><ul class="yir-l">${facts}</ul></div>
    <div class="card"><h2>Team leaders</h2><ul class="yir-l">${d.leaders.map(x => `<li><b>${esc(x.l)}:</b> ${pl(x.p)}, ${nT(x.v)}</li>`).join('')}${d.fant.length ? `<li><b>Top fantasy scorers:</b> ${d.fant.map(p => `${pl(p)} (${F.f1(fpt(p))})`).join(', ')}</li>` : ''}</ul></div></div>
    ${d.games.length >= 2 ? `<div class="card"><h2>Points by week</h2>${F.lineChart({ aria: `${t.name} points scored and allowed by week, ${y}`, x: d.games.map(x => String(x.wk)), tipX: i => `Week ${d.games[i].wk}: ${d.games[i].home ? 'vs' : 'at'} ${d.games[i].opp}`, yMin: 0, fmt: v => String(Math.round(v)), series: [{ name: 'Scored', vals: d.games.map(x => x.pf) }, { name: 'Allowed', vals: d.games.map(x => x.pa) }] })}</div>` : ''}
    ${xs('yirTeam', { y, cur: false, fr: t.fr, ab: t.id, name: t.name, games: d.games })}
    <p class="note">Regular season unless noted. A player counts for his last team that season.</p>
  </div></section>`;
}

function pastIndex(y) {
  const S = H.s[y], meta = H.all?.seasons.find(s => s.season === y), T = seasonTools(y); if (!S || !T) return F.notFound();
  const mine = F.myTeam?.(), myT = mine && S.teams.find(t => t.fr === mine || t.id === mine);
  const fol = [...F.follow].map(id => T.byId[id]).filter(Boolean);
  const stars = T.rows.filter(r => FANT.has(r.g)).sort((a, b) => fpt(b) - fpt(a)).slice(0, 12);
  const chip = (h, l) => `<a class="btn" href="#yir-${y}-${h}">${l}</a>`;
  const sb = meta?.sb ? `${Math.max(...meta.sb)}-${Math.min(...meta.sb)}` : '';
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#s-${y}">← ${y} season</a><h1>${y} year in review</h1><p>A shareable season wrap for every player and team from ${y}.${meta?.champName ? ` The ${esc(meta.champName)} beat the ${esc(meta.runnerName)}${sb ? ` ${sb}` : ''} in the Super Bowl.` : ''}</p></div></section>
  <section class="sec"><div class="wrap stack">
    ${seasonSel(indexOpts(), `yir-${y}`)}
    ${myT || fol.length ? `<div class="card"><h2>Yours</h2><div class="acts">${myT ? chip('t-' + myT.fr, esc(myT.name)) : ''}${fol.map(p => chip('p-' + p.id, esc(p.name))).join('')}</div></div>` : ''}
    <div class="card"><h2>Top fantasy scorers</h2><div class="acts">${stars.map(p => chip('p-' + p.id, `${esc(p.name)} <span class="mute small">${esc(p.g)}</span>`)).join('')}</div><p class="note">Any other player: open their career page and tap Year in review.</p></div>
    <div class="card"><h2>Teams</h2><div class="acts">${[...S.teams].sort((a, b) => a.name.localeCompare(b.name)).map(t => chip('t-' + t.fr, esc(t.name))).join('')}</div></div>
  </div></section>`;
}

function pastCard(y, h) {
  const kind = h[0], id = h.slice(2);
  if (kind === 'p') {
    const d = pastPlayerData(y, id), { me } = d;
    return { file: `fumbull-${slug(me.name)}-${y}-review.png`, title: `${me.name}: ${pastKick(y)}`, draw: (ctx, logo) => paint(ctx, logo, { kick: pastKick(y), name: me.name, team: me.team,
      sub: `${me.pos} · ${d.team?.name || me.team} · ${me.games} games`,
      tiles: d.fant ? [[F.f1(d.tot), `${F.FMT[F.fmt]} points`], [`${d.g}${d.frank}`, 'Fantasy finish'], [F.f1(d.ppg), 'Points a game']] : [...otherTiles(d), [me.games, 'Games']].slice(0, 3),
      lines: [...d.ranks.filter(x => x.r <= 12).slice(0, 2).map(x => `${F.ord(x.r)} among ${d.label} in ${x.l}`), d.best && d.fant ? `Best game: ${F.f1(F.pts(d.best))} pts ${d.best.home ? 'vs' : 'at'} ${d.best.opp} (week ${d.best.wk})` : ''] }) };
  }
  const d = pastTeamData(y, id), { t } = d;
  return { file: `fumbull-${t.fr.toLowerCase()}-${y}-review.png`, title: `${t.name}: ${pastKick(y)}`, draw: (ctx, logo) => paint(ctx, logo, { kick: pastKick(y), name: t.name, team: t.id,
    sub: `${F.ord(d.rank)} in the ${t.div}`,
    tiles: [[`${t.w}-${t.l}${t.t ? '-' + t.t : ''}`, 'Record'], [(t.pf - t.pa > 0 ? '+' : '') + (t.pf - t.pa), 'Point difference'], poTile(t)],
    lines: [d.best ? `Best win: ${d.best.pf}-${d.best.pa} ${d.best.home ? 'vs' : 'at'} ${d.best.opp} (week ${d.best.wk})` : '', d.leaders[0] ? `${d.leaders[0].l}: ${d.leaders[0].p.name}, ${nT(d.leaders[0].v)}` : '', F.yirTeamLine?.(y, t.id) || ''] }) };
}

// share cards
function card(h) {
  const D = F.D, past = h.match(/^(\d{4})-(.+)$/);
  if (past) return pastCard(+past[1], past[2]);
  if (h.startsWith('p-')) {
    const p = D.P[h.slice(2)], d = playerData(p);
    return { file: `fumbull-${slug(p.name)}-${D.meta.season}-review.png`, title: `${p.name}: ${kick()}`, draw: (ctx, logo) => paint(ctx, logo, { kick: kick(), name: p.name, team: p.team,
      sub: `${p.pos} · ${D.T[p.team]?.name || p.team} · ${d.g} games`,
      tiles: [[F.f1(d.tot), `${F.FMT[F.fmt]} points`], [`${p.pos}${d.frank}`, 'Fantasy finish'], [F.f1(d.ppg), 'Points a game']],
      lines: [...d.ranks.filter(x => x.r <= 12).slice(0, 2).map(x => `${F.ord(x.r)} among ${p.pos}s in ${x.l}`), d.best ? `Best game: ${F.f1(F.pts(d.best))} pts vs ${d.best.opp} (week ${d.best.wk})` : ''] }) };
  }
  const t = D.T[h.slice(2)], d = teamData(t);
  return { file: `fumbull-${t.id.toLowerCase()}-${D.meta.season}-review.png`, title: `${t.name}: ${kick()}`, draw: (ctx, logo) => paint(ctx, logo, { kick: kick(), name: t.name, team: t.id,
    sub: `${F.ord(d.rank)} in the ${t.conf} ${t.div}`,
    tiles: [[F.rec(t), 'Record'], [(t.pf - t.pa > 0 ? '+' : '') + (t.pf - t.pa), 'Point difference'], [done() ? (d.po?.seed ? `No. ${d.po.seed}` : 'Out') : (d.po?.odds || '–'), done() ? 'Playoff seed' : 'Playoff odds']],
    lines: [d.best ? `Best win: ${d.best.pf}-${d.best.pa} ${d.best.home ? 'vs' : 'at'} ${d.best.opp} (week ${d.best.wk})` : '', d.leaders[0] ? `${d.leaders[0].l}: ${d.leaders[0].p.name}, ${d.leaders[0].v.toLocaleString()}` : '', F.yirTeamLine?.(D.meta.season, t.id) || ''] }) };
}

document.addEventListener('click', e => { const b = e.target.closest('[data-yir-share]'); if (b) F.share(card(b.dataset.yirShare)); });
const btn = h => `<a class="btn" href="#yir-${h}"><span class="bi" aria-hidden="true">🗓️</span>Year in review</a>`;
(F.slots.playerActs ||= []).push(p => F.D.P[p.id]?.wk.length ? btn('p-' + p.id) : '');
(F.slots.teamActs ||= []).push((t, on) => on === 'now' ? btn('t-' + t.id) : '');
// #yir-<this season>... is the same page as #yir...
const norm = h => { const m = h.match(/^yir-(\d{4})(?:-([pt])-(.+))?$/); return m && +m[1] >= F.D.meta.season ? (m[2] ? `yir-${m[2]}-${m[3]}` : 'yir') : h; };
const past = h => { const m = h.match(/^yir-(\d{4})(?:-([pt])-(.+))?$/); return m && { y: +m[1], kind: m[2] || '', id: m[3] || '' }; };
F.pages.push({ id: 'yir', match: h => h === 'yir' || /^yir-[pt]-/.test(h) || /^yir-\d{4}(-[pt]-.+)?$/.test(h), nav: 'players',
  need: h => { h = norm(h); const q = past(h); if (q) return pastNeed(q.y, q.kind, q.id);
    const w = [pastNeed(0, h.startsWith('yir-p-') ? 'p' : '', h.slice(6)), h.startsWith('yir-t-') && !F.PR ? F.prLoad() : null].filter(Boolean); return w.length ? Promise.all(w) : null; },
  view: h => { h = norm(h); const q = past(h);
    if (q) return q.kind === 'p' ? pastPlayerView(q.y, q.id) : q.kind === 't' ? pastTeamView(q.y, q.id.toUpperCase()) : pastIndex(q.y);
    return h === 'yir' ? indexView() : h.startsWith('yir-p-') ? playerView(h.slice(6)) : teamView(h.slice(6)); } });
F.search.push(q => { const y = +(q.match(/\b(199\d|20\d\d)\b/) || [])[1];
  return /year in review|wrap|wrapped|season review|recap of the season/.test(q) ? [y && y >= 1999 && y < F.D.meta.season ? { href: `#yir-${y}`, l: `${y} year in review`, s: 'Season wraps for every player and team that year' } : { href: '#yir', l: 'Year in review', s: 'Shareable season wraps for players and teams, back to 1999' }] : []; });
}
