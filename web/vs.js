/* Player vs. defense history (#vs?p=<id>): how a player has done against every team and head coach since 1999, with each
   game. Also a card on player and career pages, and a line under each player in Start or sit.
   Data: data/vs/<xx>.json (finished seasons, split by player id) and vs/coaches.json from scripts/build_vs.py; this season's
   games from finder/<season>.json, with each game's head coaches in vs/now.json. "Usual" is the player's average in the
   same season, so a rookie year isn't held against a prime one. */
{
const F = window.Fumbull, { esc, f1 } = F;
const FULL = { cmp: 'completions', att: 'attempts', pyd: 'passing_yards', ptd: 'passing_tds', int: 'passing_interceptions', car: 'carries', ryd: 'rushing_yards', rtd: 'rushing_tds', rec: 'receptions', tgt: 'targets', reyd: 'receiving_yards', retd: 'receiving_tds', fl: 'fumbles_lost_total' };
const RND = { WC: 'Wild card', DIV: 'Divisional', CON: 'Conference title', SB: 'Super Bowl' };
const X = { shard: {}, meta: null, now: null, cur: null, idx: null }, busy = {};
const now = t => F.FR[t] || t;
const team = t => F.D?.T[t]?.name || t;
const key = id => String(F.shardOf(id)).padStart(2, '0');
const once = (k, f) => busy[k] ||= f();
const loadBase = () => once('base', () => Promise.all([F.getJSON('vs/coaches.json'), F.getJSON('vs/now.json')]).then(async ([m, w]) => {
  const d = w && await F.getJSON(`finder/${w.season}.json`);
  X.now = w || { g: {}, t: {} }; X.cur = new Map();
  if (d && w.season > (m?.last || 0)) {
    const ix = m.k.map(k => d.c.indexOf(k));
    for (const r of d.r) {
      const [id, name, pos] = d.p[r[0]], g = d.g[r[1]], gid = g[g.length - 1], home = r[2], co = w.g[gid] || [], st = ix.map(i => r[3 + i] || 0);
      if (!/^(QB|RB|FB|WR|TE|K)$/.test(pos) || !st.some(Boolean)) continue;
      if (!X.cur.has(id)) X.cur.set(id, { name, pos, gs: [] });
      X.cur.get(id).gs.push({ y: w.season, wk: g[5], kind: g[6], tm: now(home ? g[2] : g[1]), opp: now(home ? g[1] : g[2]), coach: co[home ? 0 : 1] || '', home, pf: g[home ? 4 : 3], pa: g[home ? 3 : 4], st });
    }
  }
  X.meta = m || { c: [], k: [], last: 0 };
}));
const loadShard = k => once('s' + k, () => F.getJSON(`vs/${k}.json`).then(d => { X.shard[k] = d || {}; }));
const load = id => X.meta && X.shard[key(id)] ? null : Promise.all([loadBase(), loadShard(key(id))]);
const loadIdx = () => once('idx', () => F.careerIndex().then(d => { X.idx = d.players; }).catch(() => { X.idx = []; }));

// every game of a player, oldest first, with points in the scoring set in the top bar and the player's average that season
function gamesOf(id, kind = '') {
  const old = X.shard[key(id)]?.[id], cur = X.cur?.get(id), k = X.meta.k;
  if (!old && !cur) return null;
  const pos = cur?.pos || old[1], gs = [...(old?.[2] || []).map(r => ({ y: r[0], wk: r[1], kind: r[2], tm: r[3], opp: r[4], coach: X.meta.c[r[5]], home: r[6], pf: r[7], pa: r[8], st: k.map((_, i) => r[9 + i] || 0) })), ...(cur?.gs || [])]
    .filter(g => !kind || (kind === 'REG') === !g.kind).map(g => ({ ...g }));
  gs.sort((a, b) => a.y - b.y || a.wk - b.wk);
  const by = {};
  for (const g of gs) {
    g.v = Object.fromEntries(k.map((c, i) => [c, g.st[i]]));
    const full = Object.fromEntries(Object.entries(FULL).map(([a, b]) => [b, g.v[a]])), std = g.v.ppr - g.v.rec;
    full.fantasy_points = std; full.fantasy_points_ppr = g.v.ppr;
    g.pts = pos === 'K' ? g.v.fgm : F.fpOf(std, g.v.ppr, g.v.rec, full, pos === 'FB' ? 'RB' : pos);
    (by[g.y] ||= []).push(g.pts);
  }
  for (const g of gs) g.usual = F.avg(by[g.y]);
  return { id, name: cur?.name || old[0], pos, gs };
}
const sumUp = gs => ({ n: gs.length, w: gs.filter(g => g.pf > g.pa).length, l: gs.filter(g => g.pf < g.pa).length, t: gs.filter(g => g.pf === g.pa).length,
  pts: F.avg(gs.map(g => g.pts)), up: F.avg(gs.map(g => g.pts - g.usual)), best: gs.reduce((a, g) => g.pts > a.pts ? g : a, gs[0]), per: k => F.avg(gs.map(g => g.v[k])) });
function groups(P, by) {
  const m = new Map();
  for (const g of P.gs) { const k = by === 'coach' ? g.coach : g.opp; if (k) m.has(k) ? m.get(k).push(g) : m.set(k, [g]); }
  return [...m].map(([k, gs]) => ({ k, gs, ...sumUp(gs) }));
}
const COLS = { QB: [['pyd', 'Pass yds'], ['ptd', 'Pass TD'], ['int', 'INT'], ['ryd', 'Rush yds']], RB: [['car', 'Car'], ['ryd', 'Rush yds'], ['rec', 'Rec'], ['reyd', 'Rec yds'], ['td', 'TD']], WR: [['tgt', 'Tgt'], ['rec', 'Rec'], ['reyd', 'Rec yds'], ['retd', 'TD']], K: [['fgm', 'FGM'], ['fga', 'FGA']] };
const colsOf = pos => COLS[pos === 'FB' ? 'RB' : pos === 'TE' ? 'WR' : pos];
const get = (g, k) => k === 'td' ? g.v.rtd + g.v.retd : g.v[k];
const mean = (gs, k) => F.avg(gs.map(g => get(g, k)));
const unit = pos => pos === 'K' ? 'field goals' : `${F.FMT[F.fmt]} points`;
const cls = x => Math.abs(x) < 0.05 ? '' : x > 0 ? 'good' : 'bad';
const up = x => `<span class="${cls(x)}">${F.sgn(x, 1)}</span>`;
const wl = r => `${r.w}-${r.l}${r.t ? '-' + r.t : ''}`;
const gid = g => `${g.y}_${String(g.wk).padStart(2, '0')}`;

/* ---------- #vs ---------- */
const q = () => new URLSearchParams(location.hash.split('?')[1] || '');
const setQ = (o, jump) => { const p = q(); for (const [k, v] of Object.entries(o)) v ? p.set(k, v) : p.delete(k); const h = '#vs' + (p.toString() ? '?' + p : ''); if (jump) location.hash = h; else { history.replaceState(null, '', h); F.route(true); } };
let sort = 'n', dir = -1;
const nextOf = id => { const p = F.D?.P?.[id]; return p && F.D.T[p.team]?.games.find(g => !g.res && !g.bye && g.opp) || null; };
const hero = (h1, text) => `<section class="hero ink"><div class="wrap"><a class="crumb" href="#players">← Players</a><h1>${h1}</h1><p>${text}</p></div></section>`;
const FAMOUS = ['Patrick Mahomes', 'Josh Allen', 'Derrick Henry', 'Justin Jefferson', 'Travis Kelce', 'Tom Brady', 'Randy Moss', 'LaDainian Tomlinson'];
const picker = name => `<label class="small">Player <input list="vs-names" id="vs-in" placeholder="Type a name" value="${esc(name)}" autocomplete="off"></label><datalist id="vs-names"></datalist>`;
function landing() {
  const mine = [...F.follow].map(id => F.D.P[id]).filter(p => p && p.pos !== 'DST').slice(0, 12).map(p => [p.id, p.name, p.pos]);
  const known = FAMOUS.map(x => X.idx.find(r => r[1] === x)).filter(Boolean);
  const grid = l => `<div class="rv-grid">${l.map(r => `<a class="rv-card" href="#vs?p=${esc(r[0])}"><b>${esc(r[1])}</b><span>${esc(r[2])}${nextOf(r[0]) ? `, next: ${esc(nextOf(r[0]).opp)}` : ''}</span></a>`).join('')}</div>`;
  return hero('Player vs. defense history', 'How any quarterback, running back, receiver, tight end, or kicker has done against each team and head coach since 1999, set against how they were playing that season.')
    + `<section class="sec"><div class="wrap"><div class="controls">${picker('')}</div><div class="stack">${mine.length ? `<div class="card"><h2>Players you follow</h2>${grid(mine)}</div>` : ''}<div class="card"><h2>${mine.length ? 'Or try' : 'Try'} one of these</h2>${grid(known)}</div></div></div></section>`;
}
function view() {
  const p = q(), id = p.get('p');
  if (!id) return landing();
  const kind = p.get('k') || '', all = gamesOf(id), P = gamesOf(id, kind);
  if (!all) return hero('Player vs. defense history', 'Pick a player.') + `<section class="sec"><div class="wrap"><div class="controls">${picker('')}</div>${F.empty('No game history for this player', 'This page covers quarterbacks, running backs, receivers, tight ends, and kickers with games since 1999.')}</div></section>`;
  const by = p.get('by') === 'coach' ? 'coach' : 'team', next = nextOf(id), nk = next && (by === 'coach' ? X.now.t[next.opp] : next.opp);
  const list = groups(P, by), cols = colsOf(P.pos), kick = P.pos === 'K', name = k => by === 'coach' ? k : team(k);
  const v = r => sort === 'k' ? name(r.k) : sort === 'n' ? r.n : sort === 'pts' ? r.pts : sort === 'up' ? r.up : sort === 'win' ? (r.w + r.t / 2) / r.n : sort === 'best' ? r.best.pts : mean(r.gs, sort);
  list.sort((a, b) => (sort === 'k' ? v(b).localeCompare(v(a)) : v(a) - v(b)) * dir || b.n - a.n || name(a.k).localeCompare(name(b.k)));
  const open = list.find(r => r.k === p.get('o')) || list.find(r => r.k === nk) || [...list].sort((a, b) => b.n - a.n)[0];
  const th = (k, l, tip = '') => `<th${k === 'k' ? ' class="l stk"' : ''}><button class="tdsort${sort === k ? ' on' + (dir > 0 ? ' up' : '') : ''}" data-vssort="${k}"${tip ? ` data-tip="${esc(tip)}"` : ''}>${l}</button></th>`;
  const label = k => by === 'coach' ? esc(k) : `${F.tmb(k)}${esc(team(k))}`;
  const some = list.filter(r => r.n >= 3), hot = [...some].sort((a, b) => b.up - a.up), first = P.gs[0]?.y;
  const box = (l, r) => `<div class="fig"><b>${F.sgn(r.up, 1)}</b><span>${l}</span><small>${esc(name(r.k))}, ${r.n} games</small></div>`;
  return hero(`${esc(P.name)} vs. ${by === 'coach' ? 'every head coach' : 'every team'}`, `${P.gs.length} games since ${first || 1999}${kind === 'POST' ? ', playoffs only' : ''}, by ${by === 'coach' ? "the opponent's head coach" : 'opponent'}. ${kick ? 'Field goals made a game' : `${esc(F.FMT[F.fmt])} points a game`}, next to what ${esc(P.name)} averaged in those same seasons.`).replace('</p></div></section>', `</p><div class="acts mt"><a class="btn" href="#${F.D.P[id] ? 'p' : 'c'}-${esc(id)}">Player page</a></div>
    ${hot.length > 1 ? `<div class="figs">${box('Best matchup, against usual', hot[0])}${box('Toughest matchup, against usual', hot[hot.length - 1])}</div>` : ''}</div></section>`)
  + `<section class="sec"><div class="wrap">
    <div class="controls">${picker(P.name)}</div>
    <div class="controls">${F.seg('vsby', [['team', 'By team'], ['coach', 'By head coach']], by, 'Group by')}</div>
    <div class="controls">${F.seg('vsk', [['', 'All games'], ['REG', 'Regular season'], ['POST', 'Playoffs']], kind, 'Games')}</div>
    <div class="stack">
    ${open ? `<div class="card flush scroll" id="vs-games"><h2>Against ${label(open.k)}${open.k === nk ? ` <span class="pill">Week ${next.wk} opponent</span>` : ''}</h2>
      <p class="sub">${open.n} game${open.n === 1 ? '' : 's'}, ${f1(open.pts)} ${unit(P.pos)} a game, ${up(open.up)} against usual. Team record ${wl(open)}.</p>
      <table><thead><tr><th class="l">Game</th><th class="l">${by === 'coach' ? 'Opponent' : 'Head coach'}</th><th class="l">Result</th><th>${kick ? 'FG' : 'Pts'}</th><th>vs usual</th>${cols.map(c => `<th>${c[1]}</th>`).join('')}</tr></thead><tbody>
      ${[...open.gs].reverse().map(g => `<tr><td class="l nw">${gameLink(g)}</td><td class="l">${by === 'coach' ? F.tmb(g.opp, 1) : esc(g.coach)}</td><td class="l nw"><span class="${g.pf > g.pa ? 'good' : g.pf < g.pa ? 'bad' : 'tie'}">${g.pf > g.pa ? 'W' : g.pf < g.pa ? 'L' : 'T'}</span> ${g.pf}-${g.pa}</td><td><b>${kick ? g.pts : f1(g.pts)}</b></td><td>${up(g.pts - g.usual)}</td>${cols.map(c => `<td>${get(g, c[0])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : ''}
    <div class="card flush scroll"><h2>${by === 'coach' ? 'Every head coach' : 'Every team'}</h2><table class="tdt"><thead><tr>${th('k', by === 'coach' ? 'Head coach' : 'Opponent')}${th('n', 'Games')}${th('pts', kick ? 'FG a game' : 'Pts a game')}${th('up', 'vs usual', "Against the player's own average in the same seasons")}${th('win', 'Team record')}${cols.map(c => th(c[0], c[1])).join('')}${th('best', 'Best')}</tr></thead>
    <tbody>${list.map(r => `<tr class="${r === open ? 'me' : ''}"><td class="l stk"><button class="linkbtn" data-vso="${esc(r.k)}">${label(r.k)}</button></td><td>${r.n}</td><td><b>${f1(r.pts)}</b></td><td>${up(r.up)}</td><td>${wl(r)}</td>${cols.map(c => `<td>${f1(mean(r.gs, c[0]))}</td>`).join('')}<td>${kick ? r.best.pts : f1(r.best.pts)}</td></tr>`).join('') || `<tr><td colspan="${6 + cols.length}" class="empty">No games of this kind.</td></tr>`}</tbody></table>
    <p class="note">Stats are averages per game. Tap an opponent to see the games. Best and toughest matchups need 3 games. Teams that moved count as today's team. A few games is a small sample and rosters change every year, so read this as background: Fumbull's projections don't use it. ${by === 'coach' ? 'Coaches are head coaches only; free data has no history of defensive coordinators. ' : ''}<a href="/how-it-works/#player-charts">How it works</a>.</p></div>
    </div></div></section>`;
}
function gameLink(g) {
  const txt = `${g.y}, ${g.kind ? RND[g.kind] : 'week ' + g.wk}`;
  const OLD = { LAC: ['SD', 2017], LV: ['OAK', 2020], LA: ['STL', 2016] }, was = t => OLD[t] && g.y < OLD[t][1] ? OLD[t][0] : t; // game ids keep that season's abbreviations
  // a Super Bowl or London game lists either team first, which the home flag already covers
  const [a, h] = g.home ? [g.opp, g.tm] : [g.tm, g.opp];
  return `<a href="${F.gHash(`${gid(g)}_${was(a)}_${was(h)}`)}">${txt}</a>`;
}
F.pages.push({ id: 'vs', match: h => h === 'vs' || h.startsWith('vs?'), nav: 'players', need: () => { const id = q().get('p'); return id ? load(id) : X.idx ? null : loadIdx(); }, view });

/* ---------- player and career pages ---------- */
const line = r => `${r.n} game${r.n === 1 ? '' : 's'}, ${wl(r)}`;
function card(id) {
  const L = load(id); if (L) { L.then(() => { if (/^#[pc]-/.test(location.hash) && location.hash.slice(3).split('?')[0] === id) F.reroute(); }); return ''; }
  const P = gamesOf(id); if (!P || P.gs.length < 8) return '';
  const next = nextOf(id), T = groups(P, 'team'), out = [], coach = next && X.now.t[next.opp];
  const box = (l, r, sub) => `<div><span>${l}</span><b>${f1(r.pts)}</b><small>${up(r.up)} vs usual<br>${sub}</small></div>`;
  if (next) {
    const t = T.find(r => r.k === next.opp), c = coach && groups(P, 'coach').find(r => r.k === coach);
    out.push(t ? box(`Against ${esc(next.opp)}, week ${next.wk}`, t, line(t)) : `<div><span>Against ${esc(next.opp)}, week ${next.wk}</span><b>–</b><small>Never faced them</small></div>`);
    if (coach) out.push(c ? box(`Against ${esc(coach)}`, c, line(c)) : `<div><span>Against ${esc(coach)}</span><b>–</b><small>Never faced</small></div>`);
  }
  const s = T.filter(r => r.n >= 3).sort((a, b) => b.up - a.up);
  if (s.length > 1) { const lo = s[s.length - 1]; out.push(box(`Best matchup: ${esc(s[0].k)}`, s[0], line(s[0])), box(`Toughest: ${esc(lo.k)}`, lo, line(lo))); }
  return out.length ? `<div class="card"><div class="head"><h2>History against each defense</h2><a class="small" href="#vs?p=${esc(id)}">Every team and coach</a></div><div class="kv">${out.join('')}</div>
    <p class="note">${P.pos === 'K' ? 'Field goals made' : unit(P.pos)[0].toUpperCase() + unit(P.pos).slice(1)} a game since ${P.gs[0].y}, playoffs included. "vs usual" compares with the player's own average in the same seasons. Best and toughest need 3 games.</p></div>` : '';
}
(F.slots.player ||= []).push(p => card(p.id));
(F.slots.career ||= []).push(id => F.D?.P?.[id] ? '' : card(id));
// Start or sit: a line under each of the two players
(F.slots.ssSide ||= []).push(p => {
  const next = nextOf(p.id); if (!next) return '';
  const L = load(p.id); if (L) { L.then(() => F.reroute()); return ''; }
  const P = gamesOf(p.id); if (!P) return '';
  const t = groups(P, 'team').find(r => r.k === next.opp);
  return `<p class="note"><a href="#vs?p=${esc(p.id)}">History against ${esc(next.opp)}</a>: ${t ? `${f1(t.pts)} a game over ${t.n} game${t.n === 1 ? '' : 's'}, ${up(t.up)} against usual.` : 'never faced them.'}</p>`;
});

/* ---------- clicks and the name box ---------- */
const LAB = new Map();
const label = r => `${r[1]} (${r[2]}, ${r[3] === r[4] ? r[3] : r[3] + '–' + r[4]})`;
function fill(inp) {
  const v = inp.value.trim().toLowerCase(), dl = document.getElementById('vs-names');
  if (!dl || v.length < 2 || LAB.has(inp.value.trim())) return;
  if (!X.idx) { loadIdx().then(() => { if (document.contains(inp)) fill(inp); }); return; }
  const y = F.D.meta.season, seen = new Set(), out = [];
  for (const r of X.idx) if (r[1].toLowerCase().includes(v) && /^(QB|RB|FB|WR|TE|K)$/.test(r[2]) && r[4] >= 1999) { seen.add(r[0]); out.push(F.D.P[r[0]] ? [r[0], r[1], r[2], r[3], y, r[5], r[6] + 1e6] : r); }
  for (const p of F.D.players) if (!seen.has(p.id) && p.pos !== 'DST' && p.name.toLowerCase().includes(v)) out.push([p.id, p.name, p.pos, y, y, p.team, 0]);
  out.sort((a, b) => (b[1].toLowerCase().startsWith(v) - a[1].toLowerCase().startsWith(v)) || b[6] - a[6]);
  const top = out.slice(0, 25); top.forEach(r => LAB.set(label(r), r[0]));
  dl.innerHTML = top.map(r => `<option value="${esc(label(r))}"></option>`).join('');
}
document.addEventListener('input', e => { if (e.target.id === 'vs-in') fill(e.target); });
document.addEventListener('change', e => {
  if (e.target.id !== 'vs-in') return;
  const v = e.target.value.trim(), id = LAB.get(v) || [...LAB].find(([k]) => k.toLowerCase().startsWith(v.toLowerCase() + ' ('))?.[1];
  if (id) setQ({ p: id, o: '' }, true);
});
document.addEventListener('click', e => {
  const b = e.target.closest('[data-vsby],[data-vsk],[data-vssort],[data-vso]'); if (!b) return;
  const d = b.dataset;
  if (d.vsby) setQ({ by: d.vsby === 'coach' ? 'coach' : '', o: '' });
  else if (d.vsk !== undefined) setQ({ k: d.vsk });
  else if (d.vso) { setQ({ o: d.vso }); document.getElementById('vs-games')?.scrollIntoView({ block: 'start' }); }
  else { dir = sort === d.vssort ? -dir : -1; sort = d.vssort; F.route(true); }
});
F.search.push(s => /\bvs\b|versus|against|matchup history|defense history/.test(s) ? [{ href: '#vs', l: 'Player vs. defense history', s: 'Any player against every team and head coach since 1999' }] : []);
}
