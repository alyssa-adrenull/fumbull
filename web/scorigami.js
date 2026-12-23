/* Scorigami (#scorigami?t=<team>&s=<winner>-<loser>&g=<reg|post>&y=<from>&c=when): a grid of every final score in pro football
   history, for the league and each team. Also a card on team pages, on live game pages (the chance the game ends on a score
   that has never happened), and on finished game pages. Data: data/scorigami/ from scripts/build_scorigami.py, where the
   row format is explained. */
{
const F = window.Fumbull, { esc, n0 } = F;
let SC = null, busy = null, BY = {};
const G = {}, gBusy = {}, CUR = new Set();
const load = () => busy ||= F.getJSON('scorigami/scores.json').then(d => { if (!d) busy = null; SC = d || { n: 0, s: [], cur: [], names: {}, t: {} }; BY = Object.fromEntries(SC.s.map(r => [r[0] + '-' + r[1], r])); CUR.clear(); SC.cur.forEach(g => CUR.add(g)); });
const loadG = t => gBusy[t] ||= F.getJSON(`scorigami/${t || 'games'}.json`).then(d => { if (!d) delete gBusy[t]; G[t] = d || []; });
const q = F.hashQ, setQ = o => { history.replaceState(null, '', F.hashWith('scorigami', o)); F.route(true); };
const teamQ = () => { const t = (q().get('t') || '').toUpperCase(); return F.D.T[t] ? t : ''; };
const href = o => { const p = new URLSearchParams(Object.entries(o).filter(x => x[1])); return '#scorigami' + (`${p}` ? '?' + p : ''); };

const year = r => Math.floor(r[0] / 1e4), season = r => r[0] % 1e4 < 700 ? year(r) - 1 : year(r); // January and February games belong to the season before
const date = r => F.dtf(undefined, { year: 'numeric', month: 'short', day: 'numeric' }).format(new Date(year(r), Math.floor(r[0] / 100) % 100 - 1, r[0] % 100));
const today = c => F.FR[c] || c;
const nameOf = (c, y) => { const l = SC.names[today(c)] || [[0, c]]; return l.reduce((n, e) => e[0] <= y ? e[1] : n, l[0][1]); };
const gid = r => r[6] ? `${season(r)}_${String(r[6]).padStart(2, '0')}_${r[1]}_${r[2]}` : null;
const hi = r => Math.max(r[3], r[4]), lo = r => Math.min(r[3], r[4]), key = r => hi(r) + '-' + lo(r);
const times = n => n === 1 ? 'once' : n === 2 ? 'twice' : `${n0(n)} times`;
// 1 point without a touchdown can't happen: it takes a safety on the other team's extra point or two-point try
const never = (w, l) => w === 1 || (l === 1 && (w < 6 || w === 7));
const teams = r => { const y = season(r), aw = r[3] > r[4], t = c => { const n = esc(nameOf(c, y)); return F.D.T[today(c)] ? `<a href="#t-${today(c)}">${F.tmb(today(c))}${n}</a>` : n; };
  return r[3] === r[4] ? `${t(r[1])} and ${t(r[2])} tied` : `${t(r[aw ? 1 : 2])} beat ${t(r[aw ? 2 : 1])}`; };
const plain = r => { const y = season(r), aw = r[3] > r[4]; return `${nameOf(r[aw ? 1 : 2], y)} ${r[3] === r[4] ? 'and' : 'over'} ${nameOf(r[aw ? 2 : 1], y)}`; };
const dateLink = r => gid(r) ? `<a href="${F.gHash(gid(r))}">${date(r)}</a>` : date(r);

/* ---------- the chance of a new score ----------
   Each team gets about 11 more drives over a full game, fewer as the clock runs, and each drive ends in a touchdown, a field
   goal, a safety, or nothing, at rates set by the points the betting line expects from that team. Every combination of the two
   teams' extra points gives the chance of every final score; a tie goes to overtime. LEFT is the share of a game's points that
   are still to come with 0, 1, 2... 60 minutes left. All of it comes from the games of 2015 to 2025. A score nobody has seen
   is usually rarer than the drives suggest, so chances that need another score are cut by a fifth (TRIM), which matched 2010
   to 2025: about 40 were expected in 2020 to 2025 at kickoff, halftime, or the start of the 4th quarter, and 41 happened. */
const LEFT = [0, .027, .049, .077, .099, .118, .134, .15, .168, .184, .2, .216, .232, .25, .265, .278, .301, .317, .333, .349, .365, .381, .396, .414, .429, .447, .462, .476, .484, .489, .492, .562, .591, .612, .627, .643, .658, .673, .69, .704, .721, .737, .752, .769, .782, .796, .819, .836, .849, .864, .878, .892, .908, .924, .939, .956, .973, .985, .993, .997, 1];
const share = s => { const m = Math.max(0, Math.min(60, s / 60)), i = Math.min(59, Math.floor(m)); return LEFT[i] + (LEFT[i + 1] - LEFT[i]) * (m - i); };
const TD = [[7, .87], [6, .095], [8, .035]], OT = [[0, .06], [3, .62], [6, .26], [1, .03], [7, .03]], MAX = 80;
const DRIVES = 11;
function more(mu, sh) {
  const fg = 1.625 * Math.pow(mu / 22.8, .3), td = Math.max(.4, (mu - 3 * fg - .06) / 6.94), rate = [[3, fg / DRIVES], [2, .031 / DRIVES], ...TD.map(([p, w]) => [p, td * w / DRIVES])], none = 1 - rate.reduce((s, r) => s + r[1], 0);
  const n = DRIVES * sh, lo = Math.floor(n), f = n - lo;
  let d = new Array(MAX + 1).fill(0); d[0] = 1;
  const step = x => x.map((v, i) => rate.reduce((s, [p, l]) => s + (p <= i ? l * x[i - p] : 0), v * none));
  for (let i = 0; i < lo; i++) d = step(d);
  const e = step(d); return d.map((v, i) => v * (1 - f) + e[i] * f);
}
function finals(hs, as, muH, muA, left, ot) {
  const m = new Map(), add = (a, b, p) => { const k = Math.max(a, b) * 100 + Math.min(a, b); m.set(k, (m.get(k) || 0) + p); };
  const over = (n, p) => OT.forEach(([x, w]) => add(n + x, n, p * w));
  if (ot) { if (hs === as) over(hs, 1); else add(hs, as, 1); return m; }
  const dh = more(muH, share(left)), da = more(muA, share(left));
  for (let i = 0; i <= MAX; i++) if (dh[i] > 1e-5) for (let j = 0; j <= MAX; j++) { const p = dh[i] * da[j]; if (p < 1e-7) continue; hs + i === as + j ? over(hs + i, p) : add(hs + i, as + j, p); }
  return m;
}
const TRIM = 0.8;
// scores from this season's finals that the daily data doesn't have yet
const fresh = not => { const m = new Map(); for (const g of F.allGames()) { if (g.gid === not || CUR.has(g.gid)) continue; const L = F.liveOf(g), a = g.res != null ? [g.pf, g.pa] : L?.st === 'final' ? [L.hs, L.as] : null; if (a) { const k = Math.max(...a) + '-' + Math.min(...a); m.set(k, (m.get(k) || 0) + 1); } } return m; };
const seenN = (k, fr) => (BY[k]?.[2] || 0) + (fr.get(k) || 0);
const memo = {};
// { p: chance of a new score, top: [[score, chance], ...] the likeliest new ones } for a game that isn't over
function chance(g, L = F.liveOf(g)) {
  const h = L?.hs || 0, a = L?.as || 0, el = L ? Math.min(3600, L.el ?? 0) : 0, ot = !!L && ((L.q || 0) > 4 || (L.el || 0) > 3600), left = Math.round((3600 - el) / 30) * 30;
  const mk = [g.gid, h, a, left, ot, SC.n].join(); if (memo[g.gid]?.mk === mk) return memo[g.gid];
  const tot = g.total || 45.6, sp = g.spread || 0, fr = fresh(g.gid), now = Math.max(h, a) * 100 + Math.min(h, a), out = [];
  let p = 0;
  for (const [k, w] of finals(h, a, (tot + sp) / 2, (tot - sp) / 2, left, ot)) { const s = Math.floor(k / 100) + '-' + k % 100; if (seenN(s, fr)) continue; const v = k === now ? w : w * TRIM; p += v; out.push([s, v]); }
  return memo[g.gid] = { mk, p, top: out.sort((x, y) => y[1] - x[1]).slice(0, 5) };
}
const pc = p => p >= 0.995 ? '99%+' : p < 0.001 ? 'under 0.1%' : (p * 100).toFixed(p < 0.0995 ? 1 : 0) + '%';

/* ---------- the grid ---------- */
const STEPS = [[1, 'Once'], [2, '2 to 4'], [5, '5 to 19'], [20, '20 to 99'], [100, '100 or more']], TSTEPS = [[1, 'Once'], [2, 'Twice'], [3, '3 or 4'], [5, '5 or more']], AGES = [[0, 'Before 1950'], [1950, '1950 to 1969'], [1970, '1970 to 1989'], [1990, '1990 to 2009'], [2010, '2010 on']];
const stepOf = (S, v) => S.reduce((n, s, i) => v >= s[0] ? i : n, 0);
const U = 14, PAD = 30;
// cells: Map of "x-y" to { n, first, last }. x is the winner's points (or the team's own), y the loser's (or the opponent's)
function grid(cells, { t, sel, when, small }) {
  let mx = 0, my = 0; for (const k of cells.keys()) { const [x, y] = k.split('-').map(Number); mx = Math.max(mx, x); my = Math.max(my, y); }
  if (sel) { const [x, y] = sel.split('-').map(Number); mx = Math.max(mx, Math.min(99, x)); my = Math.max(my, Math.min(99, y)); }
  const nm = t && F.nick(t), W = PAD + (mx + 1) * U + 2, H = PAD + (my + 1) * U + 2, now = F.D.meta.season, out = [];
  for (let y = 0; y <= my; y++) for (let x = t ? 0 : y; x <= mx; x++) {
    const k = x + '-' + y, c = cells.get(k), no = !c && never(Math.max(x, y), Math.min(x, y));
    const cls = no ? 'no' : !c ? 'z' : (t ? (x > y ? 'w' : x < y ? 'l' : 't') : 'w') + (when ? stepOf(AGES, season(c.first)) : t ? stepOf(TSTEPS, c.n) + 1 : stepOf(STEPS, c.n));
    const say = no ? "can't happen" : !c ? 'never' : `${times(c.n)}, ${c.n > 1 ? 'first ' : ''}${date(c.first)}`;
    out.push(`<rect class="sg-${cls}${c && season(c.first) === now ? ' sg-new' : ''}${k === sel ? ' sg-sel' : ''}" x="${PAD + x * U + 1}" y="${PAD + y * U + 1}" width="${U - 2}" height="${U - 2}" rx="2"${small ? '' : ` data-sgc="${k}"`} data-tip="${t ? `${esc(nm)} ${x}, opponent ${y}` : k}: ${say}"/>`);
  }
  // a new or picked cell's outline sits on top of its neighbors
  out.sort((a, b) => /sg-(sel|new)/.test(a) - /sg-(sel|new)/.test(b));
  const ax = (n, f) => Array.from({ length: Math.floor(n / 5) + 1 }, (_, i) => f(i * 5)).join('');
  return `<div class="scroll sg-scroll"><svg class="sg" viewBox="0 0 ${W} ${H}" data-s="min-width:${Math.round(W * (innerWidth < 900 ? 0.9 : 0.6))}px" role="img" aria-label="${t ? `Every final score in ${esc(nm)} history, their points across and the opponent's down` : "Every final score, the winner's points across and the loser's down"}. ${cells.size} different scores.${small ? '' : ' Use the score boxes to look one up.'}">
    ${ax(mx, v => `<text x="${PAD + v * U + U / 2}" y="${PAD - 6}" text-anchor="middle">${v}</text>`)}${ax(my, v => `<text x="${(t ? PAD : PAD + v * U) - 5}" y="${PAD + v * U + U / 2 + 4}" text-anchor="end">${v}</text>`)}
    <text class="sg-ax" x="${PAD}" y="10">${t ? `${esc(nm)} points` : 'Winner'} across, ${t ? 'opponent points' : 'loser'} down</text>${out.join('')}</svg></div>`;
}
const chip = (c, l) => `<span><i class="sg-k sg-b${c}"></i>${l}</span>`;
const legend = (t, when) => `<div class="sg-leg">${when ? AGES.map((s, i) => chip('w' + i, s[1])).join('') : t ? `<span>Wins:</span>${TSTEPS.map((s, i) => chip('w' + (i + 1), s[1])).join('')}<span>Losses:</span>${TSTEPS.map((s, i) => chip('l' + (i + 1), s[1])).join('')}${chip('t3', 'Tie')}` : STEPS.map((s, i) => chip('w' + i, s[1])).join('')}${chip('z', 'Never')}${chip('no', "Can't happen")}${chip('new', `New in ${F.D.meta.season}`)}</div>`;
// which side of a row a team is on; the merged wartime teams count for both of theirs
const mine = (r, t) => today(r[2]) === t ? [r[4], r[3]] : today(r[1]) === t ? [r[3], r[4]] : r[2] === 'STG' || r[2] === 'CRP' ? [r[4], r[3]] : [r[3], r[4]];
function tally(rows, t) {
  const m = new Map();
  for (const r of rows) { const k = t ? mine(r, t).join('-') : key(r), c = m.get(k); if (c) { c.n++; c.last = r; c.rows.push(r); } else m.set(k, { n: 1, first: r, last: r, rows: [r] }); }
  return m;
}

/* ---------- the page ---------- */
const KINDS = [['', 'All games'], ['reg', 'Regular season'], ['post', 'Playoffs']], SINCE = [['', 'All of history'], ['1970', '1970 (the merger)'], ['1999', '1999'], ['2010', '2010']];
const opt = (l, cur) => l.map(([v, n]) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(n)}</option>`).join('');
const pick = (k, label, l, cur) => `<label class="small">${label} <select data-sgsel="${k}">${opt(l, cur)}</select></label>`;
const { fig } = F;
const gameRow = (r, more = '') => `<tr><td class="l nw">${dateLink(r)}</td><td class="l"><b>${key(r)}</b></td><td class="l">${teams(r)}${r[5] ? ' <span class="mute small">playoffs</span>' : ''}</td>${more}</tr>`;

function detail(cells, sel, t, scope) {
  if (!sel) return '';
  const [x, y] = sel.split('-').map(Number), c = cells.get(sel), no = never(Math.max(x, y), Math.min(x, y)), lg = t && BY[Math.max(x, y) + '-' + Math.min(x, y)];
  const list = c ? [...c.rows].reverse() : [];
  return `<div class="card${c ? ' flush' : ''}" id="sg-pick"><h2>${t ? `${esc(F.nick(t))} ${x}, opponent ${y}` : sel}: ${c ? times(c.n) : no ? "can't happen" : 'never'}</h2>${c ? `<div class="scroll"><table><thead><tr><th class="l">Date</th><th class="l">Score</th><th class="l">Game</th></tr></thead><tbody>${list.slice(0, 50).map(r => gameRow(r)).join('')}</tbody></table></div>${list.length > 50 ? `<p class="note">The newest 50 of ${n0(list.length)} games. The first was ${esc(plain(c.first))} on ${date(c.first)}.</p>` : ''}`
    : `<p>${no ? 'A team can only finish with 1 point through a safety on the other team\'s extra point or two-point try, so the winner needs a touchdown first, and no mix of scores gets to this one.' : t ? `The ${esc(F.teamName(t))} have never had this result${scope}.` : `No game has ended ${sel}${scope}.`}</p>`}
    ${t ? `<p class="note">${lg ? `Across the league, <a href="${href({ s: lg[0] + '-' + lg[1] })}">${lg[0]}-${lg[1]}</a> has happened ${times(lg[2])}.` : no ? '' : 'It has never happened in the league either.'}</p>` : ''}</div>`;
}
function week() {
  const gs = F.allGames().filter(g => g.res == null), wk = Math.min(...gs.map(g => g.wk)), fr = fresh();
  const rows = gs.filter(g => g.wk === wk).map(g => { const L = F.liveOf(g), fin = L?.st === 'final'; return { g, L, fin, c: fin ? null : chance(g, L) }; });
  if (!rows.length) return '';
  rows.sort((a, b) => a.fin - b.fin || (b.c?.p || 0) - (a.c?.p || 0));
  const any = 1 - rows.reduce((p, r) => p * (r.fin ? 1 : 1 - r.c.p), 1), open = rows.some(r => !r.fin);
  return `<div class="card flush scroll"><h2>${esc(F.wkName(wk))}: chance of a new score</h2><table><thead><tr><th class="l">Game</th><th class="l">Status</th><th>Chance</th><th class="l">Likeliest new scores</th></tr></thead><tbody>${rows.map(({ g, L, fin, c }) => {
    const k = L && Math.max(L.hs, L.as) + '-' + Math.min(L.hs, L.as), n = fin && seenN(k, fr) - 1;
    return `<tr${fin && !n ? ' class="me"' : ''}><td class="l nw"><a href="${F.gHash(g.gid)}">${F.tmb(g.awayT, 1)} @ ${F.tmb(g.homeT, 1)}</a></td><td class="l nw">${L ? `${L.as}-${L.hs}, ${esc(F.liveTxt(L))}` : F.koTxt(g)}</td><td><b>${fin ? (n ? '–' : 'Scorigami!') : pc(c.p)}</b></td><td class="l">${fin ? (n ? `${k} had happened ${times(n)} before` : `First ${k} ever`) : c.top.slice(0, 3).map(x => x[0]).join(', ') || '–'}</td></tr>`; }).join('')}</tbody></table>
    <p class="note">${open ? `The chance that at least one of the games left is a scorigami: <b>${pc(any)}</b>. ` : ''}From the betting line before kickoff, then the score and the clock while a game is on. <a href="/how-it-works/#team-and-game-charts">How it works</a>.</p></div>`;
}
function view() {
  if (!SC.s.length || !G[teamQ()]?.length) return `<section class="hero ink"><div class="wrap"><h1>Scorigami</h1></div></section><section class="sec"><div class="wrap">${F.empty("Couldn't load the scores", 'Check your connection and try again.')}</div></section>`;
  const t = teamQ(), p = q(), kind = p.get('g') || '', from = p.get('y') || '', when = p.get('c') === 'when', nm = t && F.teamName(t), now = F.D.meta.season;
  const m = /^(\d{1,2})-(\d{1,2})$/.exec(p.get('s') || ''), sel = m ? (t || +m[1] >= +m[2] ? `${+m[1]}-${+m[2]}` : `${+m[2]}-${+m[1]}`) : '';
  const all = G[t], rows = all.filter(r => (!kind || (kind === 'post') === !!r[5]) && (!from || season(r) >= +from)), cells = tally(rows, t), filt = !!(kind || from);
  const L = [...cells.values()], firsts = [...L].sort((a, b) => b.first[0] - a.first[0]), top = [...L].sort((a, b) => b.n - a.n || b.last[0] - a.last[0]);
  const scope = `${kind === 'post' ? ' in the playoffs' : kind === 'reg' ? ' in the regular season' : ''}${from ? ` since ${from}` : ''}`, thisY = firsts.filter(c => season(c.first) === now).length, once = L.filter(c => c.n === 1).length;
  const lab = c => t ? mine(c.first, t).join('-') : key(c.first), rs = SC.t[t];
  const y0 = all.length ? season(all[0]) : 1920;
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="${t ? '#scorigami' : '#history'}">← ${t ? 'Every team' : 'History'}</a><h1>${t ? `${esc(nm)} scorigami` : 'Scorigami'}</h1>
    <p>${t ? `Every final score in ${esc(nm)} history since ${y0}: their points across, the opponent's down.` : `A scorigami is a final score that has never happened before. Here is every score in pro football history since ${y0}, how often each one has happened, and the ones still waiting.`}</p>
    ${t ? `<div class="acts mt"><a class="btn" href="#t-${t}">Team page</a></div>` : ''}
    <div class="figs">${fig(n0(cells.size), t ? 'Different results' : 'Different final scores', `in ${n0(rows.length)} games${scope}`)}${fig(n0(thisY), `New in ${now}`, firsts[0] ? `latest: ${lab(firsts[0])}, ${date(firsts[0].first)}` : 'none yet')}${top[0] ? fig(lab(top[0]), 'Most common', times(top[0].n)) : ''}${t && rs ? fig(n0(rs[2]), 'NFL firsts', rs[3] ? `games that were a scorigami for the whole league, last ${key(rs[3])} in ${season(rs[3])}` : 'no scorigami for the whole league yet') : fig(n0(once), 'Happened only once', `${Math.round(once / Math.max(1, cells.size) * 100)}% of all scores`)}</div></div></section>
  <section class="sec"><div class="wrap"><div class="controls">${pick('t', 'Team', [['', 'Whole league'], ...F.D.teams.map(x => [x.id, x.name]).sort((a, b) => a[1].localeCompare(b[1]))], t)}</div>
    <div class="controls">${pick('g', 'Games', KINDS, kind)}${pick('y', 'Since', SINCE, from)}${pick('c', 'Color by', [['', t ? 'Result and how often' : 'How often'], ['when', 'When it first happened']], when ? 'when' : '')}</div>
    <div class="controls"><label class="small">${t ? `${esc(F.nick(t))} points` : "Winner's points"} <input type="number" id="sg-w" min="0" max="99" inputmode="numeric" value="${sel.split('-')[0]}"></label><label class="small">${t ? 'Opponent points' : "Loser's points"} <input type="number" id="sg-l" min="0" max="99" inputmode="numeric" value="${sel.split('-')[1] || ''}"></label></div>
    <div class="stack">
    <div class="card"><h2>${t ? `Every ${esc(F.nick(t))} result` : 'Every final score'}${scope}</h2>${legend(t, when)}${grid(cells, { t, sel, when })}<p class="note">Pick a square, or type a score, to see its games.${filt ? ' New means new for these games only.' : ''}</p></div>
    ${detail(cells, sel, t, scope)}
    ${t || filt ? '' : week()}
    <div class="grid2"><div class="card flush scroll"><h2>${t ? 'Newest results' : filt ? 'Newest scores' : 'Latest scorigamis'}</h2><table><thead><tr><th class="l">Date</th><th class="l">Score</th><th class="l">Game</th></tr></thead><tbody>${firsts.slice(0, 20).map(c => gameRow(c.first)).join('')}</tbody></table>${t ? `<p class="note">The first time the ${esc(F.nick(t))} won or lost by that exact score.</p>` : ''}</div>
      <div class="card flush scroll"><h2>Most common</h2><table><thead><tr><th>#</th><th class="l">${t ? 'Result' : 'Score'}</th><th>Games</th><th class="l">Last time</th></tr></thead><tbody>${top.slice(0, 20).map((c, i) => `<tr><td>${i + 1}</td><td class="l nw"><a href="${F.hashWith('scorigami', { s: lab(c) })}"><b>${lab(c)}</b></a>${t ? ` <span class="mute small">${(([a, b]) => a > b ? 'win' : a < b ? 'loss' : 'tie')(mine(c.first, t))}</span>` : ''}</td><td>${n0(c.n)}</td><td class="l nw">${dateLink(c.last)}</td></tr>`).join('')}</tbody></table></div></div>
    ${t ? '' : `<div class="card flush scroll"><h2>By team</h2><table><thead><tr><th class="l stk">Team</th><th>Games</th><th>Different scores</th><th>NFL firsts</th><th class="l">Last NFL first</th></tr></thead><tbody>${Object.entries(SC.t).sort((a, b) => b[1][2] - a[1][2]).map(([id, r]) => `<tr><td class="l stk"><a href="${href({ t: id })}">${F.tmb(id)}${esc(F.teamName(id))}</a></td><td>${n0(r[0])}</td><td>${n0(r[1])}</td><td><b>${n0(r[2])}</b></td><td class="l nw">${r[3] ? `${key(r[3])}, ${dateLink(r[3])}` : '–'}</td></tr>`).join('')}</tbody></table><p class="note">NFL firsts are the games a team won, lost, or tied by a score nobody had seen before. Older teams have more, because most scores were still new then. This table counts every game, whatever the filters say.</p></div>`}
    <p class="note">Every NFL game since 1920, playoffs included, plus the AFL (1960 to 1969) and the AAFC (1946 to 1949). Games against teams outside the league in the early 1920s count too. Scores before 1999 come from <a href="https://github.com/fivethirtyeight/nfl-elo-game">FiveThirtyEight</a> (CC BY 4.0), and 1999 on from <a href="https://github.com/nflverse/nfldata">nfldata</a>. Jon Bois came up with the word and the idea.</p>
  </div></div></section>`;
}
// a load that fails shows the error once, and the next visit tries again
let failed = false;
const need = () => {
  if (failed) { failed = false; return null; }
  const t = teamQ(), w = [SC?.s.length ? null : load(), G[t]?.length ? null : loadG(t)].filter(Boolean);
  return w.length ? Promise.all(w).then(() => { failed = !SC.s.length || !G[t].length; }) : null;
};
F.pages.push({ id: 'scorigami', match: h => h === 'scorigami' || h.startsWith('scorigami?'), nav: 'history', need, view });

/* ---------- team pages and game pages ---------- */
(F.slots.teamAll ||= []).push(tm => {
  const t = tm.id;
  if (!SC || !G[t]) { Promise.all([SC || load(), G[t] || loadG(t)]).then(() => { if (F.onTeam(t)) F.reroute(); }); return ''; }
  if (!G[t].length || !SC.s.length) return '';
  const cells = tally(G[t], t), last = [...cells.values()].sort((a, b) => b.first[0] - a.first[0])[0], r = SC.t[t];
  return `<div class="card"><div class="head"><h2>Scorigami</h2><a class="small" href="${href({ t })}">Look up a score</a></div><p>${n0(cells.size)} different results in ${n0(G[t].length)} games since ${season(G[t][0])}. The newest is ${mine(last.first, t).join('-')} on ${dateLink(last.first)}. ${r[2] ? `${n0(r[2])} of their games ended on a score the whole league had never seen, last ${key(r[3])} on ${dateLink(r[3])}.` : ''}</p>${legend(t)}${grid(cells, { t, small: 1 })}</div>`;
});
const sec = html => `<section class="sec"><div class="wrap"><div class="card"><div class="head"><h2>Scorigami</h2><a class="small" href="#scorigami">Every final score</a></div>${html}</div></div></section>`;
const wait = g => { if (!SC) load().then(() => { if (F.page().replace(/^h?g-/, '') === g.replace(/_/g, '-')) F.reroute(); }); return !SC?.s.length; };
const verdict = (k, n, r) => n ? `<p><a href="${href({ s: k })}"><b>${k}</b></a> had happened ${times(n)} before this game${r ? `, last on ${date(r)}` : ''}.</p>` : `<p><b>Scorigami!</b> No game had ever ended <a href="${href({ s: k })}">${k}</a> before.</p>`;
(F.slots.gameLive ||= []).push((id, L) => {
  if (wait(id)) return '';
  const g = F.allGames().find(x => x.gid === id); if (!g) return '';
  const k = Math.max(L.hs, L.as) + '-' + Math.min(L.hs, L.as), fr = fresh(id), n = seenN(k, fr) - (CUR.has(id) ? 1 : 0);
  if (L.st === 'final') return sec(verdict(k, n));
  const c = chance(g, L);
  return sec(`<div class="kv"><div><span>Chance of a new score</span><b>${pc(c.p)}</b><small>that no game has ever ended on</small></div><div><span>If it ended now</span><b>${k}</b><small>${n ? `has happened ${times(n)}` : 'would be a scorigami'}</small></div></div>${c.top.length ? `<p>Likeliest new scores: ${c.top.map(x => `<b>${x[0]}</b> (${pc(x[1])})`).join(', ')}.</p>` : ''}
    <p class="note">From the betting line, the score, and the clock. It doesn't know who has the ball. <a href="/how-it-works/#team-and-game-charts">How it works</a>.</p>`);
});
(F.slots.gameReplay ||= []).push(g => {
  if (!g.id || wait(g.id)) return '';
  const k = Math.max(g.hs, g.as) + '-' + Math.min(g.hs, g.as), s = BY[k]; if (!s) return '';
  if (gid(s[3]) === g.id) return sec(verdict(k, 0) + (s[2] > 1 ? `<p class="note">It has happened ${times(s[2] - 1)} since, last on ${date(s[4])}.</p>` : '<p class="note">It hasn\'t happened since.</p>'));
  return sec(`<p><a href="${href({ s: k })}"><b>${k}</b></a> has happened ${times(s[2])} in pro football history. The first was ${esc(plain(s[3]))} on ${date(s[3])}.</p>`);
});

document.addEventListener('click', e => {
  const c = e.target.closest?.('[data-sgc]'); if (!c || F.page() !== 'scorigami') return;
  const at = c.closest('.sg-scroll').scrollLeft; setQ({ s: c.dataset.sgc }); // on phones the grid scrolls sideways: keep its place
  setTimeout(() => { const box = document.querySelector('.sg-scroll'); if (box) box.scrollLeft = at; document.getElementById('sg-pick')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, 60);
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.dataset?.sgsel) setQ({ [t.dataset.sgsel]: t.value, ...(t.dataset.sgsel === 't' ? { s: '' } : {}) });
  else if (t.id === 'sg-w' || t.id === 'sg-l') { const v = i => document.getElementById(i).value.trim(), a = v('sg-w'), b = v('sg-l'); if (/^\d{1,2}$/.test(a) && /^\d{1,2}$/.test(b)) setQ({ s: a + '-' + b }); else if (!a && !b) setQ({ s: '' }); }
});
F.search.push(s => /scorigami|scoragami|final scores?|\b\d{1,2}-\d{1,2}\b/.test(s) ? [{ href: href({ s: (/\b\d{1,2}-\d{1,2}\b/.exec(s) || [''])[0] }), l: 'Scorigami', s: 'Every final score in pro football history' }] : []);
}
