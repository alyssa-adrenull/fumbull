/* The records book and the bench of shame in full fantasy leagues (leagues.js draws the rest, and passes its helpers to F.leagueRecords).
   - Records book (#league-<code>-records): from the same /api/full/history as the league history page, so it covers every season. Most of it is worked
     out here from the closed games. The server sends each season's best games by a starter, on the bench, and points left behind.
   - Bench of shame (#league-<code>-bench): this season, from /api/full/bench (accounts/league_records.py). A row is [team, points left behind, starters'
     points, best possible, [bench player, points, starter, points, difference] or null, whether the best lineup would have won a game it lost]. */
{
const F = window.Fumbull, { esc } = F;
const SHAME = { // the Bull's words for the top of the list. T: the team or teams, n: points
  lead: [(T, n) => `${T} left ${n} points on the bench. I hope the bench had a nice view.`, (T, n) => `Step forward, ${T}. ${n} points watched the whole week in warmups.`, (T, n) => `${n} points sat in the barn while ${T} went out and played without them.`,
    (T, n) => `This week's bench of shame belongs to ${T}, with ${n} points nobody asked to play.`, (T, n) => `${T} built a fine team, then sat ${n} points of it down.`, (T, n) => `Somewhere in ${T}'s barn, ${n} points are still waiting for the gate to open.`,
    (T, n) => `${n} points on the bench for ${T}. I've sat on fences with better judgment.`, (T, n) => `Ring the bell of shame for ${T}: ${n} points, all of them sitting down.`],
  none: ['Nobody left a single point behind. I came here to be mean, and I have nothing.', 'Every team started its best possible lineup. I don\'t believe it, and I counted.'],
};

/* K is leagues.js's side of things: S (its state), T, nm, link, f1, f2, redraw, list (names in a sentence), fun (team looks), bull (the Bull's card), yearOf, idOf, and bothSides */
F.leagueRecords = K => {
const { S, T, nm, link, f1, f2, yearOf, idOf } = K, X = { v: '', d: null, code: '', wk: 0, yr: '', open: new Set() };
const mark = (i, px) => K.fun().mark(i, px), key = () => S.code + S.H.v;
const fresh = () => { if (X.code !== S.code) { Object.assign(X, { code: S.code, wk: 0, yr: '' }); X.open.clear(); } };
async function load() { const v = key(); X.d = await F.account.api('full/bench?code=' + S.code).catch(() => null); X.v = v; }
const need = tab => tab === 'bench' && X.v !== key() ? load : null;

/* ---------- the records book ---------- */
const same = (a, b) => Math.abs(a - b) < .005;
/* Every record as {id, icon, name, bad, rows: [{k: season, me: team, v: what it's ranked by, n: how that reads, txt: the rest, w: week}]}, best first.
   Season records wait for the regular season to end, so a hot start doesn't count. */
function book(d, only) {
  const on = k => only === '' || only === String(k), all = K.bothSides(d).filter(x => on(x.k)), tm = (k, i) => `<b class="${d.me != null && d.seasons[k].teams[i].who === d.me ? 'fl-me' : ''}">${esc(d.seasons[k].teams[i].name)}</b>`;
  const many = d.seasons.length > 1, year = k => many ? `${yearOf(d, k)}, ` : '', wk = x => `${many ? `${yearOf(d, x.k)}, w` : 'W'}eek ${x.w}`, out = [];
  const add = (id, icon, name, bad, rows) => { if (rows.length) out.push({ id, icon, name, bad, rows: rows.sort((a, b) => b.v - a.v || a.k - b.k || (a.w || 0) - (b.w || 0)) }); };
  const game = (xs, v, n, txt) => xs.map(x => ({ k: x.k, me: x.me, w: x.w, v: v(x), n: n(x), txt: `${txt(x)}. ${wk(x)}` })), vs = x => `${tm(x.k, x.me)} over ${tm(x.k, x.foe)}`;
  const from = (part, n, txt) => d.seasons.flatMap((s, k) => on(k) ? (s[part] || []).map(([v, me, w, ...r]) => ({ k, me, w, v, n: n(v), txt: `${txt(k, me, r)}. ${wk({ k, w })}` })) : []);
  const wins = all.filter(x => x.p > x.q), lost = all.filter(x => x.p < x.q);
  // Runs of wins or losses. They carry over from one season to the next for the same manager
  const runs = win => {
    const by = new Map(), out = []; for (const x of all) { const id = String(idOf(d.seasons[x.k], x.k, x.me)); by.set(id, [...by.get(id) || [], x]); }
    for (const xs of by.values()) {
      let on = []; const end = now => { if (on.length > 1) { const a = on[0], z = on.at(-1); out.push({ k: z.k, me: z.me, w: z.w, v: on.length, n: `${on.length} in a row`, txt: `${tm(z.k, z.me)}. ${a.k === z.k ? `${year(z.k)}${year(z.k) ? 'weeks' : 'Weeks'} ${a.w} to ${z.w}` : `${yearOf(d, a.k)}, week ${a.w}, to ${yearOf(d, z.k)}, week ${z.w}`}${now ? ', and still going' : ''}` }); } on = []; };
      for (const x of xs.sort((a, b) => a.k - b.k || a.w - b.w)) win(x) ? on.push(x) : end();
      const z = on.at(-1); end(z && z.k === d.seasons.length - 1 && !d.seasons[z.k].over);
    }
    return out;
  };
  // Each team's regular season, once it's over
  const years = d.seasons.flatMap((s, k) => {
    const reg = s.games.filter(g => g[3] === 'reg'); if (!on(k) || !reg.some(g => g[0] === s.pstart - 1)) return [];
    return s.teams.map((t, me) => { const r = { k, me, w: 0, l: 0, t: 0, pf: 0, pa: 0 }; for (const [, a, b, , p, q] of reg) if (a === me || b === me) { const [x, y] = a === me ? [p, q] : [q, p]; r[x > y ? 'w' : x < y ? 'l' : 't']++; r.pf += x; r.pa += y; } return { ...r, g: r.w + r.l + r.t }; }).filter(r => r.g);
  });
  const season = (v, n, txt) => years.map(r => ({ k: r.k, me: r.me, v: v(r), n: n(r), txt: `${tm(r.k, r.me)}, ${txt(r)}${many ? `. ${yearOf(d, r.k)}` : ''}` })), rate = r => (r.w + r.t / 2) / r.g, wl = r => `${r.w}-${r.l}${r.t ? `-${r.t}` : ''}`, comma = n => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }), star = (k, me, [who, line]) => `${esc(who)} for ${tm(k, me)}${line ? ` (${esc(line)})` : ''}`;
  add('high', '🔥', 'Highest score', 0, game(all, x => x.p, x => f2(x.p), x => tm(x.k, x.me)));
  add('star', '⭐', 'Best game by a starter', 0, from('stars', f2, star));
  add('rout', '💥', 'Worst beating', 0, game(wins, x => x.p - x.q, x => `By ${f2(x.p - x.q)}`, vs));
  add('close', '😅', 'Closest win', 0, game(wins, x => x.q - x.p, x => `By ${f2(x.p - x.q)}`, vs));
  add('both', '🎆', 'Most points in a matchup', 0, game(all.filter(x => x.p > x.q || x.p === x.q && x.me < x.foe), x => x.p + x.q, x => f2(x.p + x.q), x => `${tm(x.k, x.me)} (${f2(x.p)}) and ${tm(x.k, x.foe)} (${f2(x.q)})`));
  add('streak', '📈', 'Longest winning streak', 0, runs(x => x.p > x.q));
  add('year', '👑', 'Best regular season', 0, season(r => rate(r) + r.pf / 1e7, wl, r => `${f1(r.pf / r.g)} points a game`));
  add('points', '🚀', 'Most points in a regular season', 0, season(r => r.pf, r => comma(r.pf), wl));
  add('low', '🥶', 'Lowest score', 1, game(all, x => -x.p, x => f2(x.p), x => tm(x.k, x.me)));
  add('tough', '💔', 'Most points in a loss', 1, game(lost, x => x.p, x => f2(x.p), x => `${tm(x.k, x.me)}, against ${tm(x.k, x.foe)}`));
  add('skid', '📉', 'Longest losing streak', 1, runs(x => x.p < x.q));
  add('left', '🪑', 'Most points left on the bench', 1, from('left', f2, tm));
  add('sat', '😴', 'Best game nobody started', 1, from('sat', f2, (k, me, [who, line]) => `${esc(who)}, on ${tm(k, me)}'s bench${line ? ` (${esc(line)})` : ''}`));
  add('bad', '🥄', 'Worst regular season', 1, season(r => -rate(r) - r.pf / 1e7, wl, r => `${f1(r.pf / r.g)} points a game`));
  add('against', '🎯', 'Most points against in a regular season', 1, season(r => r.pa, r => comma(r.pa), wl));
  return out;
}
const chosen = d => d.seasons.length > 1 && d.seasons[+X.yr] && X.yr !== '' ? X.yr : '';
function records() {
  fresh(); const d = S.past?.d; if (!d) return F.empty('The records book didn\'t load', 'Check your connection and reload the page.');
  const yr = chosen(d), B = book(d, yr); if (!B.length) return F.empty('No records yet', 'The first ones are set when the first week closes.');
  // Something is new when it was set in the last week to close, once there's enough behind it to call it a record
  const n = d.seasons.length - 1, last = Math.max(0, ...d.seasons[n].games.map(g => g[0])), old = new Set(d.seasons.flatMap((s, k) => s.games.map(g => `${k}-${g[0]}`))).size > 3, isNew = r => old && !yr && last && !d.seasons[n].over && r.k === n && r.w === last;
  const tied = b => b.rows.filter(r => same(r.v, b.rows[0].v)), yours = r => d.me != null && d.seasons[r.k].teams[r.me].who === d.me, held = B.filter(b => tied(b).some(yours));
  const item = b => {
    const r = b.rows[0], ts = tied(b), top = b.rows.slice(0, 5); let place = 0;
    return `<li class="fl-aw${ts.some(yours) ? ' mine' : ''}"><i aria-hidden="true">${b.icon}</i><div><small>${b.name}${ts.some(isNew) ? ' <span class="pill good">New</span>' : ''}</small><b>${r.n}</b><span>${r.txt}</span>${ts.length > 1 ? `<span>Matched ${ts.length === 2 ? 'once' : ts.length === 3 ? 'twice' : `${ts.length - 1} times`} since</span>` : ''}
      ${top.length > 1 ? `<details class="lb-top" data-lbtop="${b.id}" ${X.open.has(b.id) ? 'open' : ''}><summary>${top.length > 4 ? 'Top five' : 'See the rest'}<span class="vh">: ${b.name}</span></summary><ol>${top.map((r, k) => { if (!k || !same(r.v, top[k - 1].v)) place = k + 1; return `<li><em>${place}</em><div><b>${r.n}</b><span>${r.txt}</span></div></li>`; }).join('')}</ol></details>` : ''}</div></li>`;
  };
  const card = (title, xs) => xs.length ? `<div class="card"><h2>${title}</h2><ul class="fl-aws lb-book">${xs.map(item).join('')}</ul></div>` : '', wait = !B.some(b => b.id === 'year');
  return `${d.me == null ? '' : `<div class="card fl-note"><p>${held.length ? `<b>You hold ${held.length} of ${B.length} records:</b> ${K.list(held.map(b => b.name.toLowerCase()))}.` : '<b>None of these are yours yet.</b> There\'s always next week.'}</p></div>`}
    ${card('Records to brag about', B.filter(b => !b.bad))}${card('Records nobody wants', B.filter(b => b.bad))}
    <p class="note">${yr ? `Only ${yearOf(d, +yr)}.` : `Every closed week${d.seasons.length > 1 ? ` of ${d.seasons.length} seasons` : ''}, playoffs included.`} ${wait ? 'Season records join the book when a regular season ends. ' : ''}${d.seasons.length > 1 && !yr ? 'Streaks carry over from one season to the next. ' : ''}${d.practice ? 'Practice seasons stay out of a real league\'s book. ' : ''}See champions and rivalries in <a href="${link('history')}">league history</a>.</p>`;
}

/* ---------- the bench of shame ---------- */
const weeks = () => Object.keys(X.d?.weeks || {}).map(Number).sort((a, b) => b - a), week = () => { fresh(); const ws = weeks(); return ws.includes(X.wk) ? X.wk : ws[0]; };
const leaders = W => W.filter(r => r[1] > 0 && r[1] === W[0][1]).map(r => r[0]);
function words(w, name) { // the Bull's line for a week. The lines take turns, so one doesn't come back until the others have been used
  const W = X.d.weeks[w], top = leaders(W), xs = top.length ? SHAME.lead : SHAME.none, x = xs[([...S.code].reduce((n, c) => n + c.charCodeAt(0), 0) + w) % xs.length];
  return top.length ? x(name(top), f2(W[0][1])) : x;
}
const sit = ([on, p, off, q], b = '', z = '') => `Sat ${b}${esc(on)}${z} (${f2(p)}) for ${b}${esc(off)}${z} (${f2(q)})`;
function bench() {
  const h = S.H, w = week(); if (!X.d) return F.empty('The bench of shame didn\'t load', 'Check your connection and reload the page.');
  if (!w) return F.empty('Nobody to shame yet', 'The first list comes out when the first week closes.');
  const W = X.d.weeks[w], ws = weeks(), mine = i => i === h.mine;
  const li = ([i, left, used, most, s, cost], k) => `<li class="${mine(i) ? 'mine' : ''}"><b class="lr-n">${W.findIndex(r => r[1] === left) + 1}</b>${mark(i, 38)}<div><a href="${link('team')}" data-flsee="${i}"><b>${nm(i)}</b></a>${cost ? ' <span class="pill bad">Cost a win</span>' : ''}<p>${!left ? 'Started the best possible lineup.' : s ? `${sit(s, '<b>', '</b>')}.` : 'It would have taken more than one swap.'}</p><small class="mute">Scored ${f2(used)} of a possible ${f2(most)}</small></div><b class="lb-n">${f2(left)}</b></li>`;
  const sum = h.teams.map((t, i) => { const rs = ws.flatMap(x => X.d.weeks[x].filter(r => r[0] === i).map(r => ({ x, r }))), n = rs.length; return { i, n, left: rs.reduce((t, { r }) => t + r[1], 0), top: rs.filter(({ x }) => leaders(X.d.weeks[x]).includes(i)).length, cost: rs.filter(({ r }) => r[5]).length, share: n && F.avg(rs.map(({ r }) => r[3] > 0 ? Math.max(0, r[2]) / r[3] : 1)) }; }).filter(r => r.n).sort((a, b) => b.left - a.left);
  const calls = ws.flatMap(x => X.d.weeks[x].filter(r => r[4]).map(r => ({ x, i: r[0], s: r[4] }))).sort((a, b) => b.s[4] - a.s[4]).slice(0, 5);
  return `${K.bull(`<h2>Week ${w} bench of shame</h2><p>${words(w, ts => K.list(ts.map(i => T(i).name)))}</p><div class="controls bb-acts nofilt"><button class="btn sm" data-lbcopy="${w}">Copy for the group chat</button></div>`)}
    <div class="card"><h2>Points left on the bench</h2><ol class="lr-l lb-l">${W.map(li).join('')}</ol><p class="note">The gap between a team's starters and the best lineup its roster could have started, now that we know how it went. Players on injured reserve don't count. "Cost a win" means that lineup would have won a game the team lost.</p></div>
    <div class="card flush scroll"><h2>Season so far</h2><table class="nocut"><thead><tr><th class="l stk">Team</th><th>Left behind</th><th>A week</th><th>Weeks at the top</th><th>Wins it cost</th><th>Lineup</th></tr></thead><tbody>${sum.map(r => `<tr class="${mine(r.i) ? 'me' : ''}"><td class="l stk"><a href="${link('team')}" data-flsee="${r.i}">${mark(r.i)} <b>${nm(r.i)}</b></a></td><td><b>${f2(r.left)}</b></td><td>${f2(r.left / r.n)}</td><td>${r.top || '<span class="mute">–</span>'}</td><td>${r.cost || '<span class="mute">–</span>'}</td><td>${Math.round(100 * r.share)}%</td></tr>`).join('')}</tbody></table><p class="note">Lineup is the average share of the best possible points a team's starters scored. Every closed week counts, playoffs included.</p></div>
    ${calls.length ? `<div class="card"><h2>Worst calls of the season</h2><ol class="lr-l lb-l">${calls.map(({ x, i, s }, k) => `<li class="${mine(i) ? 'mine' : ''}"><b class="lr-n">${k + 1}</b>${mark(i, 38)}<div><b>${nm(i)}</b> <small class="mute">Week ${x}</small><p>${sit(s, '<b>', '</b>')}.</p></div><b class="lb-n">${f2(s[4])}</b></li>`).join('')}</ol></div>` : ''}`;
}

/* ---------- filters and events ---------- */
function filters(tab) {
  if (tab === 'bench' && week()) return F.select('id="fl-lb-wk"', 'Week', weeks().map(w => [w, `Week ${w}`]), week());
  const d = tab === 'records' && S.past?.d; if (d) fresh();
  return d && d.seasons.length > 1 ? F.select('id="fl-lb-yr"', 'Season', [['', 'All seasons'], ...d.seasons.map((s, k) => [String(k), yearOf(d, k)]).reverse()], chosen(d)) : '';
}
document.addEventListener('change', e => { const x = e.target; if (!S.H || !/^fl-lb-/.test(x.id)) return; if (x.id === 'fl-lb-wk') X.wk = +x.value; else X.yr = x.value; K.redraw(); });
document.addEventListener('toggle', e => { const k = e.target.dataset?.lbtop; if (k) X.open[e.target.open ? 'add' : 'delete'](k); }, true); // so a redraw doesn't shut a list someone opened
document.addEventListener('click', async e => {
  const b = e.target.closest?.('[data-lbcopy]'); if (!b || !S.H || !X.d) return;
  const w = +b.dataset.lbcopy, W = X.d.weeks[w], names = ts => ts.map(i => T(i).name).join(', ').replace(/, ([^,]*)$/, ts.length > 2 ? ', and $1' : ' and $1');
  const t = `Week ${w} bench of shame\n\n${words(w, names)}\n${W.map(([i, left]) => `\n${W.findIndex(r => r[1] === left) + 1}. ${T(i).name}: ${f2(left)}`).join('')}`;
  b.textContent = await (navigator.clipboard?.writeText(t) || Promise.reject()).then(() => 'Copied', () => 'Couldn\'t copy');
});
return { need, records, bench, filters };
};
}
