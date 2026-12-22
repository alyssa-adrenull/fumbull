/* Greatest games (#greatest) and clutch ratings (#clutch), both from scripts/build_moments.py.
   #greatest ranks every NFL game since 1999 by a drama score: late win probability swings, lead changes, comebacks, and the
   finish, plus a bonus for the playoffs. Also a card on every finished game's page and a top five on team pages.
   #clutch rates players on their plays in the 4th quarter and overtime with the score within 8. Also a card on player pages.
   Data: data/greatest/past.json and now.json, data/clutch/career.json and <season>.json (row formats in build_moments.py).
   Filters live in the hash, so a filtered list can be shared. */
{
const F = window.Fumbull, { esc } = F;
const now = t => F.FR[t] || t; // today's code for an old one (OAK -> LV)
const team = t => F.D?.T[now(t)]?.name || t;
const n = (x, one, many = one + 's') => `${x.toLocaleString()} ${x === 1 ? one : many}`;
const query = page => new URLSearchParams(location.hash.startsWith('#' + page + '?') ? location.hash.split('?')[1] : '');
function setQ(page, o) {
  const p = query(page);
  for (const [k, v] of Object.entries(o)) v === '' || v == null ? p.delete(k) : p.set(k, v);
  history.replaceState(null, '', '#' + page + (p.toString() ? '?' + p : ''));
  F.route(true);
}
const select = (key, label, opts, cur) => `<label class="small">${esc(label)} <select data-${key}>${opts.map(([v, l]) => `<option value="${esc(v)}"${String(cur) === String(v) ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
const teamOpts = () => [['', 'Any team'], ...Object.values(F.D.T).map(t => [t.id, t.name]).sort((a, b) => a[1].localeCompare(b[1]))];
const isPage = (h, p) => h === p || h.startsWith(p + '?');

/* ---------- greatest games ---------- */
let G = null, gBusy = null;
const RND = { WC: 'Wild card round', DIV: 'Divisional round', CON: 'Conference title game', SB: 'Super Bowl' };
const PARTS = [['Late swings', 'How much the win chance moved in the 4th quarter and overtime'], ['Lead changes', 'Every lead change, plus tying and go-ahead scores in the 4th quarter and overtime'],
  ['Comeback', "The biggest deficit the winner erased, and the winner's lowest win chance"], ['Finish', 'The biggest single swing in the last two minutes or overtime']];
const loadG = () => gBusy ||= Promise.all(['past', 'now'].map(x => F.getJSON(`greatest/${x}.json`))).then(ds => {
  const max = Object.values(ds.find(Boolean)?.max || {});
  G = { max, g: ds.flatMap(d => d?.g || []).map(r => {
    const [y, wk, a, h] = r[0].split('_'), parts = r[6], base = parts.reduce((s, x) => s + x, 0);
    return { id: r[0], y: +y, wk: +wk, a, h, as: r[1], hs: r[2], kind: r[3], ot: r[4], bonus: r[5], parts, base, score: base + r[5], ch: r[7], late: r[8], back: r[9], low: r[10], swing: r[11], fin: r[12], play: r[13] };
  }).sort((x, y) => y.score - x.score) };
  G.g.forEach((g, i) => { g.rank = i + 1; });
  G.by = Object.fromEntries(G.g.map(g => [g.id, g]));
});
const when = g => `${g.y}, ${g.kind ? RND[g.kind] : 'week ' + g.wk}`;
const winner = g => g.hs > g.as ? g.h : g.as > g.hs ? g.a : null;
const lowTxt = x => x < 1 ? 'under 1%' : Math.round(x) + '%';
function why(g) {
  const w = winner(g), out = [];
  if (g.back >= 10) out.push(w ? `${team(w)} came back from ${g.back} down` : `Tied after a ${g.back}-point deficit`);
  if (g.ch) out.push(n(g.ch, 'lead change'));
  if (g.late) out.push(`${n(g.late, 'tying or go-ahead score')} in the 4th quarter${g.ot ? ' and overtime' : ''}`);
  if (w && g.low < 25) out.push(`the winner's chances fell to ${lowTxt(g.low)}`);
  const s = out.join(', ');
  return s ? s[0].toUpperCase() + s.slice(1) + '.' : 'Close to the end.';
}
const qtr = q => q > 5 ? q - 4 + 'OT' : q > 4 ? 'OT' : 'Q' + q;
const parts = g => PARTS.map(([l], i) => `${l} ${g.parts[i].toFixed(0)} of ${G.max[i]}`).join(' · ') + (g.bonus ? ` · Playoffs +${g.bonus}` : '');
const side = (t, s, won) => `<span class="${won ? 'win' : ''}">${F.tmb(t, 1)} <b>${s}</b></span>`;
const row = (g, i, val, unit) => `<li class="gg"><span class="gg-n">${i}</span><div class="gg-m">
    <a class="gg-s" href="${F.gHash(g.id)}" aria-label="${esc(`${team(g.a)} ${g.as}, ${team(g.h)} ${g.hs}, ${when(g)}`)}">${side(g.a, g.as, g.as > g.hs)}<span class="mute">at</span>${side(g.h, g.hs, g.hs > g.as)}${g.ot ? '<span class="pill">OT</span>' : ''}</a>
    <p class="mute small">${esc(when(g))}</p><p>${esc(why(g))}</p>
    ${g.play ? `<p class="gg-p small"><b>${qtr(g.play[0])} ${esc(g.play[1])}, ${g.play[2]}% swing in win chance:</b> ${esc(g.play[3].replace(/^\(\d*:\d\d\) /, ''))}</p>` : ''}</div>
    <div class="gg-v" data-tip="${esc(parts(g))}"><b>${val}</b><span>${unit}</span></div></li>`;
const SORT = { drama: ['Drama score', (g, bonus) => bonus ? g.score : g.base, x => x.toFixed(1), 'drama'], back: ['Biggest comeback', g => winner(g) ? g.back : 0, x => x, 'points down'], ch: ['Most lead changes', g => g.ch, x => x, 'lead changes'],
  low: ['Longest odds', g => winner(g) ? 100 - g.low : 0, x => lowTxt(100 - x), 'lowest chance'], swing: ['Wildest 4th quarter', g => g.swing, x => Math.round(x * 100), 'win % moved'], fin: ['Biggest late swing', g => g.fin, x => x, 'win % swing'] };
const KINDS = [['', 'All games'], ['REG', 'Regular season'], ['POST', 'Playoffs'], ['SB', 'Super Bowls']];
let shown = 50;
function greatestView() {
  if (!G.g.length) return F.empty('No games yet', 'The greatest games list appears after the next data refresh.');
  const p = query('greatest'), k = p.get('k') || '', t = p.get('t') || '', y = p.get('y') || '', by = SORT[p.get('by')] ? p.get('by') : 'drama', bonus = p.get('po') !== '0';
  const [label, val, fmt, unit] = SORT[by], ys = [...new Set(G.g.map(g => g.y))].sort((a, b) => b - a);
  const list = G.g.filter(g => (!k || (k === 'REG' ? !g.kind : k === 'POST' ? g.kind : g.kind === k)) && (!t || now(g.a) === t || now(g.h) === t)
    && (!y || (y.length === 5 ? Math.floor(g.y / 10) * 10 === +y.slice(0, 4) : g.y === +y)));
  list.sort((a, b) => val(b, bonus) - val(a, bonus) || b.score - a.score);
  const decades = [...new Set(ys.map(x => Math.floor(x / 10) * 10))].map(d => [d + 's', d === 1990 ? '1999' : d + 's']).filter(d => d[0] !== '1990s');
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#history">← History</a><h1>Greatest games ever</h1>
    <p>All ${G.g.length.toLocaleString()} NFL games since ${ys[ys.length - 1]} with play by play, ranked by drama: how wildly the win chance swung late, how often the lead changed, how big the comeback was, and how it finished. Tap a score to replay the game.</p></div></section>
  <section class="sec"><div class="wrap">
    <div class="controls">${select('ggsel="k"', 'Games', KINDS, k)}${select('ggsel="by"', 'Rank by', Object.entries(SORT).map(([v, s]) => [v, s[0]]), by)}${select('ggsel="t"', 'Team', teamOpts(), t)}${select('ggsel="y"', 'Seasons', [['', 'Since 1999'], ...decades, ...ys.map(x => [x, x])], y)}</div>
    ${by === 'drama' ? `<div class="controls">${F.seg('ggpo', [['1', 'With playoff bonus'], ['0', 'Without']], bonus ? '1' : '0', 'Playoff bonus')}</div>` : ''}
    <div class="stack"><div class="card"><h2>${by === 'drama' ? 'By drama score' : esc(label)}${t ? `, ${esc(team(t))}` : ''}${y ? `, ${esc(y)}` : ''}</h2>
      ${list.length ? `<ol class="gg-l">${list.slice(0, shown).map((g, i) => row(g, i + 1, fmt(val(g, bonus)), unit)).join('')}</ol>` : F.empty('No games match', 'Try another team, season, or kind of game.')}
      ${list.length > shown ? `<p class="mt"><button class="btn" data-ggmore>Show 50 more</button> <span class="mute small">${shown} of ${list.length.toLocaleString()}</span></p>` : ''}</div>
    <div class="card"><h2>How the drama score works</h2><table class="gg-how"><tbody>${PARTS.map(([l, d], i) => `<tr><th class="l">${l}</th><td>${G.max[i]}</td><td class="l wrapc">${d}</td></tr>`).join('')}
      <tr><th class="l">Playoff bonus</th><td>+15</td><td class="l wrapc">Super Bowl 15, conference title game 10, divisional round 8, wild card round 6</td></tr></tbody></table>
      <p class="note">The first four parts add up to 100, and the bonus goes on top. Win chances are from nflverse's win probability model, so the score knows nothing about rivalries, records, or fame. Three games have no play by play and aren't ranked: Ravens at Rams in week 1 of 1999, and Chargers at Chiefs in week 3 and Bills at Dolphins in week 6 of 2000. This season's games join the morning after. <a href="/how-it-works/#history-and-draft-charts">The exact formula</a>.</p></div></div>
  </div></section>`;
}
F.pages.push({ id: 'greatest', match: h => isPage(h, 'greatest'), nav: 'history', need: () => G ? null : loadG(), view: greatestView });

// every finished game's page: its score, its rank, and what made it up
(F.slots.gameReplay ||= []).push(g => {
  if (!G) { loadG().then(() => F.reroute()); return ''; }
  const x = G.by[g.id]; if (!x) return '';
  const top = x.rank / G.g.length, tag = x.rank <= 100 ? 'An all-time classic' : top <= .05 ? 'A classic' : top <= .2 ? 'A thriller' : top <= .5 ? 'A good one' : 'Not much drama';
  return `<section class="sec"><div class="wrap"><div class="card"><div class="head"><h2>Drama score</h2><a class="small" href="#greatest">Greatest games ever</a></div>
    <div class="gg-c"><div class="gg-big"><b>${x.score.toFixed(1)}</b><span>${tag}</span><small class="mute">No. ${x.rank.toLocaleString()} of ${G.g.length.toLocaleString()} games since 1999</small></div>
    <div class="gg-bars">${PARTS.map(([l, d], i) => `<div data-tip="${esc(d)}"><span>${l}</span><i><b data-s="width:${Math.round(x.parts[i] / G.max[i] * 100)}%"></b></i><em>${x.parts[i].toFixed(1)} / ${G.max[i]}</em></div>`).join('')}${x.bonus ? `<p class="small mute">Plus ${x.bonus} for the ${esc(RND[x.kind].toLowerCase().replace('super bowl', 'Super Bowl'))}.</p>` : ''}</div></div>
    <p class="note">${esc(why(x))}</p></div></div></section>`;
});
// team pages (every season): the franchise's five most dramatic games
(F.slots.teamAll ||= []).push(t => {
  if (!G) { loadG().then(() => { if (F.onTeam(t.id)) F.reroute(); }); return ''; }
  const l = G.g.filter(g => now(g.a) === t.id || now(g.h) === t.id).slice(0, 5);
  return l.length ? `<div class="card"><div class="head"><h2>Greatest games</h2><a class="small" href="#greatest?t=${esc(t.id)}">See them all</a></div><ol class="gg-l">${l.map((g, i) => row(g, i + 1, g.score.toFixed(1), 'drama')).join('')}</ol>
    <p class="note">The ${esc(t.name)}' most dramatic games since 1999, wins and losses, by <a href="#greatest">drama score</a>.</p></div>` : '';
});

/* ---------- clutch ratings ---------- */
let C = null, cBusy = null;
const Y = {}, yBusy = {};
const loadC = () => cBusy ||= F.getJSON('clutch/career.json').then(d => { C = d || { base: {}, cols: {}, a: {}, p: {}, first: 1999, last: 1999 }; });
const loadY = y => yBusy[y] ||= F.getJSON(`clutch/${y}.json`).then(d => { Y[y] = d || { a: {}, p: {} }; });
const POS = [['QB', 'Quarterbacks'], ['RB', 'Running backs'], ['WR', 'Receivers'], ['TE', 'Tight ends'], ['K', 'Kickers'], ['DEF', 'Defenders']];
const MIN = { QB: [150, 25], RB: [100, 20], WR: [60, 12], TE: [50, 10], K: [40, 6], DEF: [10, 2] }; // plays to be listed: career, one season
const PLAYS = { QB: [25, 50, 150, 300, 600], RB: [20, 50, 100, 200, 300], WR: [12, 25, 60, 100, 150], TE: [10, 25, 50, 100, 150], K: [6, 15, 40, 80, 120], DEF: [2, 5, 10, 20, 30] };
const HEAD = { cmp: 'Cmp', att: 'Att', pyd: 'Pass yds', ptd: 'Pass TD', int: 'INT', ryd: 'Rush yds', rtd: 'Rush TD', gw: 'Game winners', car: 'Car', rec: 'Rec', reyd: 'Rec yds', retd: 'Rec TD', tgt: 'Tgt', fgm: 'FGM', fga: 'FGA', xpm: 'XPM', xpa: 'XPA', sk: 'Sacks', dint: 'INT', ff: 'FF', pd: 'PD' };
const GW = { QB: 'Drives in the 4th quarter or overtime that put the team ahead for good', K: 'Field goals in the 4th quarter or overtime that put the team ahead for good' };
// Average for the position is 50, and 15 points is one real spread between players there. A player's plays are averaged with
// k league-average ones first, so a short hot streak can't make a rating.
function parse(r, pos) {
  const [id, name, tm, g, w, l, t, plays, wpa, epa, succ, n0, epa0, ...st] = r, b = C.base[pos];
  return { id, name, tm, g, w, l, t, plays, wpa, epa, succ: succ / plays, per: epa / plays, up: n0 >= 50 ? epa / plays - epa0 / n0 : null, st,
    rate: b ? Math.max(1, Math.min(99, 50 + 15 * ((wpa + b[1] * b[0]) / (plays + b[1]) - b[0]) / b[2])) : null };
}
const clutchRows = (d, kind, pos) => (d?.[kind]?.[pos] || []).map(r => parse(r, pos));
const wl = r => `${r.w}-${r.l}${r.t ? '-' + r.t : ''}`;
const pLink = r => `<a href="#${F.D?.P?.[r.id] ? 'p' : 'c'}-${esc(r.id)}">${F.nm(r.name)}</a>`;
let cSort = '', cDir = -1;
function clutchView() {
  const p = query('clutch'), pos = C.base[p.get('pos')] || p.get('pos') === 'DEF' ? p.get('pos') : 'QB', y = p.get('y') || '', kind = p.get('k') === 'p' ? 'p' : 'a', t = p.get('t') || '', q = (p.get('q') || '').toLowerCase();
  const least = +p.get('min') || (kind === 'p' ? PLAYS[pos][y ? 0 : 1] : MIN[pos][y ? 1 : 0]), def = pos === 'DEF';
  const cols = C.cols[pos] || [], sort = cSort || (def ? 'wpa' : 'rate');
  const pool = clutchRows(y ? Y[y] : C, kind, pos).filter(r => r.plays >= least);
  const val = r => sort.startsWith('s:') ? r.st[cols.indexOf(sort.slice(2))] ?? 0 : sort === 'win' ? (r.w + r.t / 2) / Math.max(1, r.g) : r[sort] ?? -1e9;
  pool.sort((a, b) => sort === 'name' ? a.name.localeCompare(b.name) * -cDir : (val(a) - val(b)) * cDir || b.wpa - a.wpa);
  pool.forEach((r, i) => { r.rank = i + 1; });
  const rows = pool.filter(r => (!t || now(r.tm) === t) && (!q || r.name.toLowerCase().includes(q)));
  const th = (k, l, tip = '') => `<th${k === 'name' ? ' class="l stk"' : ''}><button class="tdsort${sort === k ? ' on' + (cDir > 0 ? ' up' : '') : ''}" data-clsort="${k}"${tip ? ` data-tip="${esc(tip)}"` : ''}>${l}</button></th>`;
  const span = y ? `in ${y}` : `since ${C.first}`, ys = Array.from({ length: C.last - C.first + 1 }, (_, i) => C.last - i);
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#players">← Players</a><h1>Clutch ratings</h1>
    <p>Who's best when it matters: every play in the 4th quarter and overtime with the score within 8 points, back to ${C.first}, playoffs included. Ratings come from how much each player moved the team's chance to win.</p></div></section>
  <section class="sec"><div class="wrap">
    <div class="controls">${F.seg('clpos', POS, pos, 'Position')}</div>
    <div class="controls">${F.seg('clk', [['a', 'All games'], ['p', 'Playoffs only']], kind, 'Games')}</div>
    <div class="controls">${select('clsel="y"', 'Seasons', [['', `Since ${C.first}`], ...ys.map(x => [x, x])], y)}${select('clsel="t"', y ? 'Team' : 'Latest team', teamOpts(), t)}${select('clsel="min"', 'At least', [...new Set([...PLAYS[pos], least])].sort((a, b) => a - b).map(x => [x, `${x} plays`]), least)}<label class="small">Find a player <input type="search" id="cl-q" value="${esc(p.get('q') || '')}" placeholder="Name" autocomplete="off"></label></div>
    <div class="stack"><div class="card flush scroll"><h2>${esc(POS.find(x => x[0] === pos)[1])} ${span}${kind === 'p' ? ', playoffs' : ''}</h2>
    <table class="tdt"><thead><tr><th>#</th>${th('name', 'Player')}<th>Team</th>${def ? '' : th('rate', 'Rating', '50 is average for the position')}${th('wpa', 'Wins added', 'Win probability added: 1.0 is one whole win')}${th('plays', def ? 'Plays made' : 'Plays')}${def ? '' : th('per', 'EPA per play') + th('up', 'vs usual', "EPA per play against the player's own average the rest of the time") + th('succ', 'Success')}${th('win', 'Team record', def ? 'In close games where the player made a late play' : 'In games with a clutch play')}${cols.map(c => th('s:' + c, HEAD[c], c === 'gw' ? GW[pos] : '')).join('')}</tr></thead>
    <tbody>${rows.slice(0, 100).map(r => `<tr class="${F.follow.has(r.id) ? 'me' : ''}"><td>${r.rank}</td><td class="l stk">${pLink(r)}</td><td><a href="#t-${esc(now(r.tm))}">${F.tmb(r.tm, 1)}</a></td>${def ? '' : `<td><b>${Math.round(r.rate)}</b></td>`}<td>${F.sgn(r.wpa, 2)}</td><td>${r.plays.toLocaleString()}</td>${def ? '' : `<td>${F.sgn(r.per, 2)}</td><td class="${r.up == null ? '' : r.up > 0 ? 'good' : 'bad'}">${r.up == null ? '–' : F.sgn(r.up, 2)}</td><td>${Math.round(r.succ * 100)}%</td>`}<td>${wl(r)}</td>${cols.map((c, i) => `<td>${(r.st[i] ?? 0).toLocaleString()}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${(def ? 6 : 10) + cols.length}" class="empty">Nobody matches. Try fewer plays or another team.</td></tr>`}</tbody></table>
    <p class="note">${rows.length > 100 ? `Top 100 of ${rows.length.toLocaleString()}. ` : ''}${def ? "Defenders are ranked by wins added on the plays they made: sacks, interceptions, forced fumbles, and passes defended. Play by play doesn't say who was on the field for the rest, so there's no rating."
    : `Team is the ${y ? 'last team that season' : 'latest team'}.`} Click a column to sort.</p></div>
    <div class="card"><h2>How the rating works</h2><p>Each clutch play gets the change in the team's chance to win (nflverse's win probability model). A player's average is compared with the rest of the position: <b>50 is average</b>, and every 15 points is one typical gap between players there, so 65 is excellent and 35 is poor.</p>
    <p>A few lucky plays shouldn't make a legend, so every average is mixed with a set number of league-average plays first (${POS.slice(0, 5).filter(([k]) => k !== 'RB' && C.base[k]).map(([k, l]) => `${C.base[k][1]} for ${l.toLowerCase()}`).join(', ')}). One-season ratings stay closer to 50 for that reason.</p>
    <p class="note">Running backs hardly differ: once luck is taken out, almost nothing separates their late-game results since ${C.first}, so all of them rate close to 50. Passes count for both the passer and the target, and a quarterback's runs count too. Kneel-downs and spikes don't count. <a href="/how-it-works/#player-charts">The exact formula</a>.</p></div></div>
  </div></section>`;
}
const clutchNeed = () => { const y = query('clutch').get('y'), w = [C ? null : loadC(), y && !Y[y] ? loadY(y) : null].filter(Boolean); return w.length ? Promise.all(w) : null; };
F.pages.push({ id: 'clutch', match: h => isPage(h, 'clutch'), nav: 'players', need: clutchNeed, view: clutchView });

function clutchCard(id, name) {
  if (!C) { loadC().then(() => { if (/^#[pc]-/.test(location.hash) && location.hash.slice(3).split('?')[0] === id) F.reroute(); }); return ''; }
  for (const [pos, label] of POS) {
    const raw = (C.a[pos] || []).find(r => r[0] === id); if (!raw) continue;
    const r = parse(raw, pos), def = pos === 'DEF', key = def ? 'wpa' : 'rate', min = MIN[pos][0], list = clutchRows(C, 'a', pos).filter(x => x.plays >= min);
    const rank = r.plays >= min ? 1 + list.filter(x => x[key] > r[key]).length : 0, cols = C.cols[pos], st = k => r.st[cols.indexOf(k)] ?? 0;
    const line = { QB: () => `${st('cmp')} of ${st('att')}, ${st('pyd').toLocaleString()} yards, ${st('ptd')} TD, ${st('int')} INT`, RB: () => `${st('car')} carries, ${st('ryd').toLocaleString()} yards, ${st('rtd') + st('retd')} TD`, K: () => `${st('fgm')} of ${st('fga')} field goals`,
      DEF: () => [[st('sk'), 'sack'], [st('dint'), 'interception'], [st('ff'), 'forced fumble'], [st('pd'), 'pass defended', 'passes defended']].filter(x => x[0]).map(x => n(...x)).join(', ') }[pos] || (() => `${st('rec')} catches on ${st('tgt')} targets, ${st('reyd').toLocaleString()} yards, ${st('retd')} TD`);
    const box = (l, v, s) => `<div><span>${l}</span><b>${v}</b><small>${s}</small></div>`;
    return `<div class="card"><div class="head"><h2>In the clutch</h2><a class="small" href="#clutch?pos=${pos}">Clutch ratings</a></div><div class="kv">
      ${def ? '' : box('Clutch rating', Math.round(r.rate), '50 is average')}${box('Wins added', F.sgn(r.wpa, 2), `on ${n(r.plays, def ? 'play made' : 'play', def ? 'plays made' : 'plays')}`)}
      ${rank ? box('Rank', `${F.ord(rank)}`, `of ${list.length} ${label.toLowerCase()}`) : ''}${def || r.up == null ? '' : box('EPA per play', F.sgn(r.per, 2), `<span class="${r.up > 0 ? 'good' : 'bad'}">${F.sgn(r.up, 2)}</span> vs usual`)}
      ${cols.includes('gw') ? box(pos === 'K' ? 'Game-winning kicks' : 'Game-winning drives', st('gw'), '4th quarter or overtime') : box('Team record', wl(r), 'in those games')}</div>
      <p class="note">${esc(name)} in the 4th quarter and overtime with the score within 8, since ${C.first}: ${line()}. Playoffs included.</p></div>`;
  }
  return '';
}
(F.slots.player ||= []).push(p => clutchCard(p.id, p.name));
(F.slots.career ||= []).push((id, name) => F.D?.P?.[id] ? '' : clutchCard(id, name));

document.addEventListener('click', e => {
  const b = e.target.closest('[data-ggpo],[data-ggmore],[data-clpos],[data-clk],[data-clsort]'); if (!b) return;
  const d = b.dataset;
  if (d.ggmore !== undefined) { shown += 50; F.route(true); }
  else if (d.ggpo) setQ('greatest', { po: d.ggpo === '0' ? '0' : '' });
  else if (d.clpos) { cSort = ''; cDir = -1; setQ('clutch', { pos: d.clpos === 'QB' ? '' : d.clpos, min: '' }); }
  else if (d.clk) setQ('clutch', { k: d.clk === 'p' ? 'p' : '', min: '' });
  else { const cur = cSort || (query('clutch').get('pos') === 'DEF' ? 'wpa' : 'rate'); cDir = cur === d.clsort ? -cDir : -1; cSort = d.clsort; F.route(true); }
});
document.addEventListener('change', e => {
  const d = e.target.dataset || {};
  if (d.ggsel) { shown = 50; setQ('greatest', { [d.ggsel]: d.ggsel === 'by' && e.target.value === 'drama' ? '' : e.target.value }); }
  else if (d.clsel) setQ('clutch', { [d.clsel]: e.target.value, ...(d.clsel === 'y' ? { min: '' } : {}) });
});
document.addEventListener('input', e => {
  if (e.target.id !== 'cl-q') return;
  const at = e.target.selectionStart; setQ('clutch', { q: e.target.value });
  const el = document.getElementById('cl-q'); if (el) { el.focus(); try { el.setSelectionRange(at, at); } catch {} }
});
F.search.push(q => [
  ...(/great|best game|classic|drama|comeback|exciting|lead change/.test(q) ? [{ href: '#greatest', l: 'Greatest games ever', s: 'Every NFL game since 1999 ranked by drama' }] : []),
  ...(/clutch|fourth quarter|4th quarter|close game|game.?winning/.test(q) ? [{ href: '#clutch', l: 'Clutch ratings', s: "Who's best late in close games, since 1999" }] : [])]);
}
