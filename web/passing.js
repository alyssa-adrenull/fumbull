/* Passing by distance (#passing): put a quarterback (or the league average) anywhere on the field and see the chance of each kind of throw,
   then his completions, on target rate, and throw length by distance, down, and opponent, and every quarterback side by side.
   ?qb=<id> the quarterback, ?y=<year|all> the season, ?o=<team> one opponent, ?yl= yards from the end zone, ?x= yards from the left sideline,
   ?d= down, ?t= yards to go, ?m= what the field shows, ?z= the open zone, and ?c= what the last table shows.
   Also a card on quarterback pages. Data: data/passing/ from scripts/build_passing.py, where the model is explained. */
{
const F = window.Fumbull, { esc, f1 } = F, q = F.hashQ;
const B = ['Behind the line', '0 to 10 yards', '11 to 20 yards', '21 to 30 yards', '31 to 40 yards', '41 or more yards'], SHORT = ['Behind', '0–10', '11–20', '21–30', '31–40', '41+'];
const SIDE = ['left', 'middle', 'right'], EDGE = [[-5, 0], [0, 10.5], [10.5, 20.5], [20.5, 30.5], [30.5, 40.5], [40.5, 60]]; // where each distance is drawn, from the line of scrimmage
const WIDE = 160 / 3, BACK = 7, CHARTED = 2022, DOWN = ['1st down', '2nd down', '3rd down', '4th down'];
const Y = {}, Q = {}, busy = {};
let L = null, cache = {}, sort = 'n', dir = -1, osort = 'n', odir = -1, placing = false;

// ---------- data ----------
const once = (k, f) => busy[k] ||= f();
const loadL = () => once('league', () => F.getJSON('passing/league.json').then(d => { L = d || { s: {} }; }));
const named = (keys, row) => Object.fromEntries(keys.map((k, i) => [k, row[i]]));
const loadY = y => once('y' + y, () => F.getJSON(`passing/${y}.json`).then(d => { Y[y] = d ? d.q.map(r => { const o = named(d.row, r); o.b = o.b.map(b => named(d.band, b)); return o; }) : []; }));
const unpack = (s, y) => { // the 14 characters of each throw: see pack() in build_passing.py
  const out = [], n = (i, k = 2) => parseInt(s.p.substr(i, k), 36);
  for (let i = 0; i < s.p.length; i += 14) {
    const [wk, tm, opp] = s.g[n(i, 1)], fl = +s.p[i + 12], air = n(i + 6) - 40;
    out.push({ y, wk, tm, opp, dn: +s.p[i + 1], tg: n(i + 2), yl: n(i + 4), air, b: L.m.tops.filter(t => air > t).length, sd: +s.p[i + 8], r: s.p[i + 9], yds: n(i + 10) - 40, s: fl & 1, td: fl >> 1 & 1, ch: fl >> 2, h: s.p[i + 13] });
  }
  return out;
};
const loadQ = id => once('q' + id, () => F.getJSON(`passing/q/${id}.json`).then(d => { Q[id] = d ? { id, name: d.name, page: d.page, years: Object.keys(d.s).map(Number), t: Object.entries(d.s).flatMap(([y, s]) => unpack(s, +y)) } : null; }));
const total = a => a.reduce((s, x) => s + x, 0);
const years = () => Object.keys(L.s).map(Number).sort((a, b) => b - a);

const add = (a, b) => Object.fromEntries(Object.keys(b).map(k => [k, (a[k] || 0) + b[k]]));
const tally = ts => { // the same counts as BAND in build_passing.py, and the length of all throws and of completions
  const o = { n: ts.length, c: 0, ch: 0, ot: 0, s: 0, y: 0, td: 0, i: 0, miss: 0, air: 0, cair: 0 };
  for (const t of ts) {
    o.air += t.air; o.s += t.s; o.td += t.td;
    if (t.r === 'C') { o.c++; o.y += t.yds; o.cair += t.air; } else if (t.r === 'I') o.i++;
    if (t.ch && t.r !== 'A') { o.ch++; if (t.r === 'C' || t.r === 'D') o.ot++; else if (t.r === 'M') o.miss++; }
  }
  return o;
};
const pc = (a, b) => b ? Math.round(a / b * 100) + '%' : '–', of = (a, b) => `${F.n0(a)} of ${F.n0(b)}`;

// What the page is about: the quarterback or the league, the seasons, and the opponent.
function pick() {
  const p = q(), id = p.get('qb') && Q[p.get('qb')] ? p.get('qb') : '', me = id ? Q[id] : null, all = p.get('y') === 'all';
  const have = me ? me.years.slice().sort((a, b) => b - a) : years(), y = have.includes(+p.get('y')) ? +p.get('y') : have[0], ys = all ? have : [y];
  const season = me ? me.t.filter(t => all || t.y === y) : [], opp = me && season.some(t => t.opp === p.get('o')) ? p.get('o') : '';
  return { id, me, all, y, ys, have, season, opp, ts: opp ? season.filter(t => t.opp === opp) : season, who: me ? me.name : 'League average', when: all ? (me ? `${ys[ys.length - 1]} to ${ys[0]}` : `${years().slice(-1)[0]} to ${years()[0]}`) : `${y}` };
}
const leagueBands = ys => B.map((_, b) => ys.map(y => named(L.band, L.s[y].b[b])).reduce(add, {}));
const leagueDowns = ys => [0, 1, 2, 3].map(d => ys.map(y => { const [air, ...r] = L.s[y].d[d], o = named(L.band, r); return { ...o, air: air * o.n }; }).reduce(add, {}));

// ---------- the model: the league's rates at a spot, moved toward what this quarterback has done ----------
const logit = p => { p = Math.min(0.995, Math.max(0.005, p)); return Math.log(p / (1 - p)); }, expit = x => 1 / (1 + Math.exp(-x));
const at = (row, yl) => { // a value between two of the model's yard lines
  const N = L.m.nodes;
  for (let i = 1; i < N.length; i++) if (yl <= N[i]) { const t = (yl - N[i - 1]) / (N[i] - N[i - 1]), a = row[i - 1], b = row[i]; return a == null ? b : b == null ? a : a * (1 - t) + b * t; }
  return row[row.length - 1];
};
const sit = (d, t) => Math.min(d, 3) * 3 - 3 + (t <= 3 ? 0 : t <= 7 ? 1 : 2);
const rel = (h, s) => h === 'M' ? (s === 1 ? 4 : 3) : s === 1 ? 1 : (h === 'L') === (s === 0) ? 0 : 2;
const open = (b, yl) => EDGE[b][0] + 3 <= yl + 10; // enough room before the back of the end zone
const drift = {}; // how much easier or harder each distance was that season than in the model's seasons
const driftOf = y => drift[y] ||= B.map((_, b) => { const o = named(L.band, L.s[y].b[b]); return logit(o.c / o.n) - logit(L.m.rate[b]); });
const odds = (z, yl, d, t, h) => at(L.m.c[z], yl) + L.m.cs[z / 3 | 0][sit(d, t)] + (h === '-' ? 0 : L.m.ch[z / 3 | 0][rel(h, z % 3)]);
function shares(yl, d, t, h) {
  const k = sit(d, t), v = L.m.u.map((r, z) => open(z / 3 | 0, yl) ? at(r, yl) * L.m.us[z][k] * (h === '-' ? 1 : L.m.uh[rel(h, z % 3)]) : 0), s = total(v);
  return v.map(x => x / s);
}
// His completions on the throws most like this one, whatever the season: the same zone and yard line first, then nearby yard lines, zones, and
// seasons, until there are 200 (pull.c[0]). 1 step is one distance over, two sides over, 4 seasons away, or about 20 yards of field near midfield.
// Returns how far he's above or below the league on them, in log-odds, with pull.c[1] average throws mixed in.
const STEP = 0.05;
function near(P, G, z) {
  const me = P.me, b = z / 3 | 0, sd = z % 3, [K, lam] = L.m.pull.c, r = Math.sqrt(G.yl), bins = [];
  if (!me.p) me.p = me.t.map(t => expit(odds(t.b * 3 + t.sd, t.yl, t.dn, t.tg, t.h) + driftOf(t.y)[t.b])); // what an average quarterback would do on each
  me.t.forEach((t, i) => {
    const d = Math.abs(Math.sqrt(t.yl) - r) / 2 + Math.abs(t.b - b) + Math.abs(t.sd - sd) / 2 + (P.all ? 0 : Math.abs(t.y - P.y) / 4) + (P.opp && t.opp !== P.opp ? 1 : 0);
    const o = bins[d / STEP | 0] ||= [0, 0, 0, 0, 0], p = me.p[i]; o[0]++; o[1] += t.r === 'C'; o[2] += p; o[3] += p * (1 - p); o[4] += t.b === b && t.sd === sd;
  });
  let n = 0, c = 0, x = 0, h = 0, same = 0;
  for (const o of bins) { if (!o) continue; const w = Math.min(1, (K - n) / o[0]); n += o[0] * w; c += o[1] * w; x += o[2] * w; h += o[3] * w; same += o[4] * w; if (n >= K) break; }
  return { n, c, x, same, s: (c - x) / (h + lam / 4), own: h / (h + lam / 4) };
}
function learn(P) { // what this quarterback does differently, from the throws picked
  const key = [P.id, P.all ? 'all' : P.y, P.opp].join();
  if (cache.key === key) return cache;
  const pull = L.m.pull;
  const got = Array(18).fill(0), want = Array(18).fill(0), rest = B.map(() => [0, 0, 0, 0]), W = P.me ? P.ts.map(t => t.y) : P.ys;
  let ints = 0, xi = 0;
  for (const t of P.ts) {
    const z = t.b * 3 + t.sd; got[z]++; shares(t.yl, t.dn, t.tg, t.h).forEach((v, i) => { want[i] += v; });
    if (t.r === 'I') ints++; xi += at(L.m.i[z], t.yl);
    const o = 'DBMA'.indexOf(t.r); if (o >= 0) rest[t.b][o]++;
  }
  const dr = B.map((_, k) => W.length ? F.avg(W.map(y => driftOf(y)[k])) : 0);
  // how passes that fall incomplete split up: the model's shares, with the on target part from the seasons picked, since FTN's standard moves a little
  const cs = P.ys.filter(y => y >= CHARTED), lb = cs.length ? leagueBands(cs) : null;
  const split = L.m.o.map((o, k) => { if (!lb) return o; const d = (lb[k].ot - lb[k].c) / Math.max(1, lb[k].n - lb[k].c - lb[k].i); return o.map((x, i) => i ? x * (1 - d) / (1 - o[0]) : d); });
  return cache = { key, dr, u: got.map((n, z) => (n + pull.u) / (want[z] + pull.u)), i: (ints + pull.i) / (xi + pull.i),
    o: rest.map((r, k) => { const n = total(r); return r.map((x, i) => (x + 30 * split[k][i]) / (n + 30)); }) };
}
function chances(P, G) { // every zone from this spot: completion, on target, first down, touchdown, interception, and how often he goes there
  const K = learn(P), charted = P.ys.some(y => y >= CHARTED), use = shares(G.yl, G.d, G.t, G.h).map((v, z) => v * K.u[z]), tot = total(use), goal = G.t >= G.yl;
  return use.map((v, z) => {
    const b = z / 3 | 0; if (!open(b, G.yl)) return null;
    const own = P.me ? near(P, G, z) : null, c = expit(odds(z, G.yl, G.d, G.t, G.h) + K.dr[b] + (own ? own.s : 0)), i = Math.min(1 - c, at(L.m.i[z], G.yl) * K.i), left = 1 - c - i, [D, Br, M, A] = K.o[b].map(x => x * left);
    const td = c * at(L.m.td[b], G.yl), gain = goal ? 0 : at(L.m.gain[b].map(r => r[Math.min(20, G.t) - 1]), G.yl);
    return { z, b, sd: z % 3, own, c, i, D, Br, M, A, left, ot: charted ? (c + D) / (1 - A) : null, td, fd: goal ? td : Math.max(td, c * gain), y: c * Math.min(G.yl, at(L.m.y[b], G.yl)), u: v / tot };
  });
}

// ---------- the field ----------
const VIEW = [['c', 'Completion chance'], ['ot', 'On target chance'], ['fd', 'First down chance'], ['td', 'Touchdown chance'], ['i', 'Interception chance'], ['u', 'Where he throws']];
const num = (k, lo, hi, d) => { const v = q().get(k); return v !== null && v !== '' && isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(+v))) : d; };
const spot = () => { const yl = num('yl', 1, 99, 65), x = num('x', 2, 51, 27), t = Math.min(yl, num('t', 1, 20, 10)); return { yl, x, d: num('d', 1, 4, 1), t, h: x < 24 ? 'L' : x > 29 ? 'R' : 'M' }; };
const lineAt = yl => yl === 50 ? 'the 50' : yl > 50 ? `his own ${100 - yl}` : `the opponent's ${yl}`;
const zname = (b, s) => `${B[b]}, ${SIDE[s]}`;
const P1 = v => v == null ? '–' : v > 0 && v < 0.095 ? (v * 100).toFixed(1) + '%' : Math.round(v * 100) + '%';
const viewOf = P => { const m = q().get('m'); return VIEW.some(v => v[0] === m) && !(m === 'ot' && !P.ys.some(y => y >= CHARTED)) ? m : 'c'; };
const small = () => innerWidth < 640;
// field position (yards from his own goal line, yards from the left sideline) -> the drawing. He attacks right, or up on phones.
const geo = () => small() ? { W: 360, H: 564, up: true, k: 4.7, kx: 360 / WIDE } : { W: 960, H: 420, up: false, k: 8, kx: 420 / WIDE };
const put = (g, s, x) => g.up ? [x * g.kx, (110 - s) * g.k] : [(s + 10) * g.k, x * g.kx];
const box = (g, s0, s1, x0, x1) => { const [a, b] = put(g, s0, x0), [c, d] = put(g, s1, x1); return `x="${Math.min(a, c).toFixed(1)}" y="${Math.min(b, d).toFixed(1)}" width="${Math.abs(a - c).toFixed(1)}" height="${Math.abs(b - d).toFixed(1)}"`; };

function field(P, G, C, view, sel) { // far: the farthest distance he has room for, drawn all the way through the end zone
  const g = geo(), los = 100 - G.yl, far = B.findLastIndex((_, b) => open(b, G.yl)), max = view === 'c' || view === 'ot' ? 0.9 : Math.max(...C.filter(Boolean).map(o => o[view])) || 1;
  const ln = (s, c) => { const [a, b] = put(g, s, 0), [x, y] = put(g, s, WIDE); return `<line class="${c}" x1="${a}" y1="${b}" x2="${x}" y2="${y}"/>`; };
  const nums = [10, 20, 30, 40, 50, 60, 70, 80, 90].map(s => { const [a, b] = g.up ? [g.W - 4, put(g, s, 0)[1] - 3] : [put(g, s, 0)[0] + 3, g.H - 5]; return `<text class="yn" x="${a}" y="${b}"${g.up ? ' text-anchor="end"' : ''}>${s > 50 ? 100 - s : s}</text>`; }).join('');
  const ends = [[-10, 0], [100, 110]].map(([a, b]) => `<rect class="ez" ${box(g, a, b, 0, WIDE)}/>`).join('');
  const zones = [...C].sort((a, b) => (a?.z === sel) - (b?.z === sel)).map(o => { // the open zone last, so its outline is on top
    if (!o) return '';
    const [a, b] = EDGE[o.b], s0 = los + a, s1 = o.b === far ? 110 : los + b, x0 = o.sd * WIDE / 3, [tx, ty] = put(g, (s0 + s1) / 2, x0 + WIDE / 6), v = o[view], thin = (s1 - s0) * g.k < (g.up ? 15 : 30);
    const tip = `${zname(o.b, o.sd)}: ${P1(o.c)} complete, ${P1(o.i)} intercepted. ${P1(o.u)} of throws from here.`;
    return `<g class="pz${o.z === sel ? ' on' : ''}" data-pz="${o.z}" data-tip="${esc(tip)}"><rect ${box(g, s0, s1, x0, x0 + WIDE / 3)} fill="color-mix(in srgb, var(--bar) ${Math.round(5 + 45 * Math.min(1, v / max))}%, var(--card))"/>${thin ? '' : `<text x="${tx.toFixed(1)}" y="${(ty + 5).toFixed(1)}" text-anchor="middle">${P1(v)}</text>`}</g>`;
  }).join('');
  const [qx, qy] = put(g, los - BACK, G.x), last = P.me ? P.who.replace(/ (Jr\.|Sr\.|I{2,3}|IV|V)$/, '').split(' ').pop() : 'QB', right = g.up ? qx > g.W - 90 : false;
  return `<svg class="pf${placing ? ' placing' : ''}" id="pf" viewBox="0 0 ${g.W} ${g.H}" tabindex="0" role="application" aria-label="${esc(`Football field with ${P.me ? P.who : 'an average quarterback'} at ${lineAt(G.yl)}. Arrow keys move the quarterback, and the table under the field has every number.`)}">
    <rect class="turf" width="${g.W}" height="${g.H}"/>${ends}${[...Array(21)].map((_, i) => ln(i * 5, i % 2 ? 'y5' : 'y10')).join('')}${zones}${nums}${ln(100, 'goal')}${ln(los, 'los')}${G.t < G.yl ? ln(los + G.t, 'fd') : ''}
    <g class="pq" data-pq="1"><circle cx="${qx.toFixed(1)}" cy="${qy.toFixed(1)}" r="24" fill="transparent"/><circle class="dot" cx="${qx.toFixed(1)}" cy="${qy.toFixed(1)}" r="10"/><text x="${(g.up ? qx + (right ? -14 : 14) : qx).toFixed(1)}" y="${(g.up ? qy + 5 : qy > g.H - 34 ? qy - 15 : qy + 25).toFixed(1)}" text-anchor="${g.up ? right ? 'end' : 'start' : qx < 30 ? 'start' : 'middle'}">${esc(last)}</text></g></svg>`;
}

const stat = (l, v, s = '') => `<div class="tdsplit"><span>${l}</span><b>${v}</b><small class="mute">${s}</small></div>`;
function detail(P, G, C, o) {
  const charted = o.ot != null, parts = charted ? [['Complete', o.c, 'p1'], ['On target, not caught', o.D, 'p2'], ['Broken up', o.Br, 'p3'], ['Missed', o.M, 'p4'], ['Thrown away', o.A, 'p5'], ['Intercepted', o.i, 'p6']] : [['Complete', o.c, 'p1'], ['Incomplete', o.left, 'p4'], ['Intercepted', o.i, 'p6']];
  const mine = P.ts.filter(t => t.b === o.b && t.sd === o.sd), near = mine.filter(t => Math.abs(t.yl - G.yl) <= 10), done = a => a.filter(t => t.r === 'C').length;
  return `<h3>${zname(o.b, o.sd)}</h3>
    <div class="pbar" role="img" aria-label="${esc(parts.map(p => `${p[0]} ${P1(p[1])}`).join(', '))}">${parts.map(p => `<i class="${p[2]}" data-s="flex:${p[1].toFixed(4)}" data-tip="${esc(`${p[0]}: ${P1(p[1])}`)}"></i>`).join('')}</div>
    <ul class="pkey">${parts.map(p => `<li><i class="${p[2]}"></i>${p[0]} <b>${P1(p[1])}</b></li>`).join('')}</ul>
    <div class="tdsplits">${charted ? stat('On target', P1(o.ot), 'not counting throwaways') : ''}${stat(G.t >= G.yl ? 'Touchdown needed' : 'First down', P1(o.fd), `${DOWN[G.d - 1].split(' ')[0]} and ${G.t >= G.yl ? 'goal' : G.t}`)}${stat('Touchdown', P1(o.td))}${stat('Average gain', f1(o.y), 'yards a throw, misses included')}${stat(P.me ? 'He throws here' : 'Thrown here', P1(o.u), 'of passes from this spot')}</div>
    ${o.own ? `<p class="small"><b>${Math.round(o.own.own * 100)}% his own results.</b> The completion chance comes from his ${Math.round(o.own.n)} nearest throws, ${Math.round(o.own.same)} of them to this zone. He completed ${Math.round(o.own.c)}, and an average quarterback would have completed about ${Math.round(o.own.x)}. The rest is the league average.</p>` : ''}
    ${P.me ? `<p class="small mute">What really happened: ${mine.length ? `${done(mine)} of ${mine.length} completed to this zone from anywhere on the field${P.opp ? ` against ${esc(F.teamName(P.opp))}` : ''} (${P.when})${near.length ? `, and ${done(near)} of ${near.length} from within 10 yards of here` : ', none of them from within 10 yards of here'}.` : `he hasn't thrown to this zone${P.opp ? ` against ${esc(F.teamName(P.opp))}` : ''} (${P.when}), so this comes from his throws to the zones around it.`}</p>` : ''}`;
}
function fieldBody(P) {
  const G = spot(), C = chances(P, G), ok = C.filter(Boolean), view = viewOf(P), top = (k, l = ok) => l.reduce((a, o) => o[k] > a[k] ? o : a), used = ok.filter(o => o.u >= 0.02), pickd = C[num('z', 0, 17, -1)] || top('u');
  const go = (o, l, v) => `<button class="pgo${o.z === pickd.z ? ' on' : ''}" data-pz="${o.z}"><span>${l}</span><b>${zname(o.b, o.sd)}</b><small>${v}</small></button>`, goal = G.t >= G.yl;
  return `<p class="pnow"><b>${DOWN[G.d - 1].split(' ')[0]} and ${goal ? 'goal' : G.t}</b> at ${lineAt(G.yl)}, ball ${G.h === 'M' ? 'in the middle' : `on the ${G.h === 'L' ? 'left' : 'right'} hash`} <button class="btn sm" data-pplace="1" aria-pressed="${placing}">${placing ? 'Now tap a spot on the field' : 'Move the quarterback'}</button></p>
    ${field(P, G, C, view, pickd.z)}
    <p class="small mute">Showing: ${VIEW.find(v => v[0] === view)[1].toLowerCase()}. Drag the quarterback, or use the button and tap anywhere. Tap a zone for its full odds.${goal ? '' : ' The dashed line is the first down.'}</p>
    <div class="pgos">${go(top('u'), 'Most likely throw', `${P1(top('u').u)} of passes`)}${go(top('fd', used), goal ? 'Best chance to score' : 'Best chance at a first down', P1(top('fd', used).fd))}${go(top('y', used), 'Most yards on average', `${f1(top('y', used).y)} yards a throw`)}</div>
    <div class="pdet" aria-live="polite">${detail(P, G, C, pickd)}</div>
    <details class="pall"><summary>Every zone as a table</summary><div class="scroll nocp"><table><thead><tr><th class="l">Zone</th><th>Complete</th>${pickd.ot == null ? '' : '<th>On target</th>'}<th>${goal ? 'Score' : 'First down'}</th><th>Touchdown</th><th>Intercepted</th><th>Yards a throw</th><th>Share of throws</th></tr></thead><tbody>${ok.map(o => `<tr><td class="l">${zname(o.b, o.sd)}</td><td>${P1(o.c)}</td>${o.ot == null ? '' : `<td>${P1(o.ot)}</td>`}<td>${P1(o.fd)}</td><td>${P1(o.td)}</td><td>${P1(o.i)}</td><td>${f1(o.y)}</td><td>${P1(o.u)}</td></tr>`).join('')}</tbody></table></div></details>`;
}

// ---------- tables ----------
function byDistance(P) {
  const lg = leagueBands(P.ys), me = P.me ? B.map((_, b) => tally(P.ts.filter(t => t.b === b))) : lg, n = total(me.map(o => o.n)), charted = me.some(o => o.ch), vs = (a, b, c, d) => P.me && b ? `<td>${pc(a, b)}</td><td class="mute">${pc(c, d)}</td>` : `<td>${pc(a, b)}</td>${P.me ? `<td class="mute">${pc(c, d)}</td>` : ''}`;
  const L2 = P.me ? '<th>League</th>' : '', row = (l, o, g, b) => `<tr${b ? ' class="tdlg"' : ''}><td class="l stk">${b ? `<b>${l}</b>` : l}</td><td>${F.n0(o.n)}</td><td>${pc(o.n, n)}</td>${vs(o.c, o.n, g.c, g.n)}${charted ? vs(o.ot, o.ch, g.ot, g.ch) + (P.me ? `<td>${pc(o.miss, o.ch)}</td>` : '') : ''}<td>${pc(o.s, o.n)}</td><td>${o.n ? f1(o.y / o.n) : '–'}</td><td>${o.td}</td><td>${o.i}</td></tr>`;
  return `<div class="card flush scroll"><h2>By distance</h2><table class="tdt"><thead><tr><th class="l stk">Throw length</th><th>Throws</th><th>Share</th><th>Completed</th>${L2}${charted ? `<th data-tip="Catchable passes, whether or not they were caught. Throwaways don't count">On target</th>${L2}${P.me ? '<th data-tip="Off target, and not broken up by a defender">Missed</th>' : ''}` : ''}<th data-tip="Throws that raised the team's expected points">Success</th><th>Yards a throw</th><th>TD</th><th>INT</th></tr></thead>
    <tbody>${B.map((l, b) => row(l, me[b], lg[b])).join('')}${row('All throws', me.reduce(add), lg.reduce(add), 1)}</tbody></table>
    <p class="note">Length is how far past the line of scrimmage the ball was thrown, not counting the run after the catch. ${charted ? `On target rates are from FTN's charting, which starts in 2022.${P.ys.some(y => y < CHARTED) ? ' Earlier seasons are left out of them.' : ''}` : 'On target rates start in 2022.'}</p></div>`;
}
function byDown(P) {
  const lg = leagueDowns(P.ys), me = P.me ? [1, 2, 3, 4].map(d => tally(P.ts.filter(t => t.dn === d))) : lg, len = o => o.n ? f1(o.air / o.n) : '–', charted = me.some(o => o.ch);
  return `<div class="card flush scroll"><h2>Average throw length by down</h2><table class="tdt"><thead><tr><th class="l stk">Down</th><th>Throws</th><th>Average length</th>${P.me ? '<th>League</th>' : ''}<th>Completed</th>${charted ? '<th>On target</th>' : ''}<th>Success</th></tr></thead><tbody>${me.map((o, i) => `<tr><td class="l stk">${DOWN[i]}</td><td>${F.n0(o.n)}</td><td><b>${len(o)}</b></td>${P.me ? `<td class="mute">${len(lg[i])}</td>` : ''}<td>${pc(o.c, o.n)}</td>${charted ? `<td>${pc(o.ot, o.ch)}</td>` : ''}<td>${pc(o.s, o.n)}</td></tr>`).join('')}</tbody></table></div>`;
}
const th = (attr, on, d, k, l, tip = '', c = '') => `<th${c}><button class="tdsort${on === k ? ' on' + (d > 0 ? ' up' : '') : ''}" ${attr}="${k}"${tip ? ` data-tip="${esc(tip)}"` : ''}>${l}</button></th>`;
function byOpponent(P) {
  const m = new Map(); P.season.forEach(t => m.has(t.opp) ? m.get(t.opp).push(t) : m.set(t.opp, [t]));
  const all = tally(P.season), use = all.air / all.n, charted = all.ch > 0;
  const rows = [...m].map(([k, ts]) => { const o = tally(ts); return { k, name: F.teamName(k), g: new Set(ts.map(t => t.y + '-' + t.wk)).size, ...o, len: o.air / o.n, up: o.air / o.n - use, cp: o.c / o.n, op: o.ch ? o.ot / o.ch : -1 }; });
  rows.sort((a, b) => (osort === 'name' ? b.name.localeCompare(a.name) : a[osort] - b[osort]) * odir || b.n - a.n);
  const h = (k, l, tip, c) => th('data-posort', osort, odir, k, l, tip, c);
  return `<div class="card flush scroll"><h2>Average throw length by opponent</h2><table class="tdt"><thead><tr>${h('name', 'Opponent', '', ' class="l stk"')}${h('g', 'Games')}${h('n', 'Throws')}${h('len', 'Average length')}${h('up', 'vs usual', `Against his average throw, ${f1(use)} yards`)}${h('cp', 'Completed')}${charted ? h('op', 'On target') : ''}${h('y', 'Yards')}${h('td', 'TD')}${h('i', 'INT')}</tr></thead><tbody>${rows.map(o => `<tr${o.k === P.opp ? ' class="me"' : ''}><td class="l stk"><button class="linkbtn" data-popp="${esc(o.k)}">${F.tmb(o.k)}${esc(o.name)}</button></td><td>${o.g}</td><td>${o.n}</td><td><b>${f1(o.len)}</b></td><td>${F.sgn(+o.up.toFixed(1), 1)}</td><td>${pc(o.c, o.n)}</td>${charted ? `<td>${pc(o.ot, o.ch)}</td>` : ''}<td>${F.n0(o.y)}</td><td>${o.td}</td><td>${o.i}</td></tr>`).join('')}</tbody></table><p class="note">Tap a team to see the whole page for throws against them only. One game is a small sample.</p></div>`;
}
const SHOW = [['c', 'Completion %', 'c', 'n'], ['ot', 'On target %', 'ot', 'ch'], ['s', 'Success rate', 's', 'n'], ['u', 'Share of throws', 'n', '']];
function everyone(P) {
  const key = P.all ? 'all' : P.y, D = Y[key] || [], min = P.all ? 500 : Math.ceil((L.s[P.y]?.wk || 18) * 10), show = SHOW.find(s => s[0] === q().get('c')) || SHOW[0], [, label, a, b] = show, lg = leagueBands(P.all ? years() : P.ys), lt = lg.reduce(add);
  const val = (o, i, tot) => b ? (o.b[i][b] >= 5 ? o.b[i][a] / o.b[i][b] : null) : o.b[i].n / tot;
  const rows = D.filter(o => o.n >= min || o.id === P.id).map(o => { const t = o.b.reduce(add); return { ...o, all: b ? (t[b] ? t[a] / t[b] : null) : null, v: B.map((_, i) => val(o, i, o.n)) }; });
  const get = o => sort === 'name' ? o.name : /^b\d$/.test(sort) ? o.v[+sort[1]] : o[sort];
  rows.sort((x, y) => { const u = get(x), v = get(y); return u == null ? 1 : v == null ? -1 : (sort === 'name' ? v.localeCompare(u) : u - v) * dir || y.n - x.n; });
  const h = (k, l, tip, c) => th('data-psort', sort, dir, k, l, tip, c), lv = i => b ? lg[i][a] / lg[i][b] : lg[i].n / lt.n;
  const tint = (v, i) => { const x = v == null ? 0 : v - lv(i), s = Math.min(1, Math.abs(x) / 0.2) * 42; return s < 4 ? '' : ` data-s="background-color:color-mix(in srgb, var(${x > 0 ? '--c0' : '--c1'}) ${s.toFixed(0)}%, transparent)"`; };
  const none = a === 'ot' && !lt.ch;
  return `<div class="card flush scroll" id="p-all"><h2>Every quarterback, ${P.all ? 'every season since 2006' : P.y}: ${label.toLowerCase()}</h2>${none ? '<p>On target rates start in 2022. Pick a later season, or something else under Last table shows.</p>' : `<table class="tdt"><thead><tr><th>#</th>${h('name', 'Quarterback', '', ' class="l stk"')}${h('n', 'Throws')}${h('air', 'Average length', 'All throws, caught or not')}${h('cair', 'When caught', 'Average length of his completions, before the run after the catch')}${b ? h('all', 'All') : ''}${SHORT.map((s, i) => h('b' + i, s)).join('')}</tr></thead><tbody>${rows.map((o, i) => `<tr${o.id === P.id ? ' class="me"' : ''}><td>${i + 1}</td><td class="l stk"><button class="linkbtn" data-pqb="${esc(o.id)}">${F.tmb(o.team, 1)} ${esc(o.name)}</button></td><td>${F.n0(o.n)}</td><td><b>${f1(o.air)}</b></td><td>${o.cair == null ? '–' : f1(o.cair)}</td>${b ? `<td>${o.all == null ? '–' : pc(o.all, 1)}</td>` : ''}${o.v.map((v, j) => `<td${tint(v, j)} data-tip="${b ? of(o.b[j][a], o.b[j][b]) : `${F.n0(o.b[j].n)} throws`}">${v == null ? '–' : pc(v, 1)}</td>`).join('')}</tr>`).join('')}
    <tr class="tdlg"><td></td><td class="l stk"><b>League</b></td><td></td><td>${P.all ? '' : `<b>${f1(L.s[P.y].air)}</b>`}</td><td>${P.all ? '' : `<b>${f1(L.s[P.y].cair)}</b>`}</td>${b ? `<td><b>${pc(lt[a], lt[b])}</b></td>` : ''}${B.map((_, i) => `<td><b>${pc(lv(i), 1)}</b></td>`).join('')}</tr></tbody></table>`}<p class="note">Quarterbacks with at least ${min} throws. Color shows how far each one is from the league at that distance, and a dash means fewer than 5 throws. Tap a name to put him on the field.</p></div>`;
}

// ---------- the page ----------
const select = (k, label, opts, cur) => `<label class="small">${label} <select data-psel="${k}">${opts.map(([v, l]) => `<option value="${esc(v)}"${String(v) === String(cur) ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
const spots = yl => [...new Set([99, 95, 90, 85, 80, 75, 70, 65, 60, 55, 50, 45, 40, 35, 30, 25, 20, 15, 10, 5, 3, 1, yl])].sort((a, b) => b - a).map(v => [v, v === 50 ? 'The 50' : v > 50 ? `Own ${100 - v}` : `Opponent's ${v}`]);
function view() {
  if (!L.m || !years().length) return `<section class="sec"><div class="wrap">${F.empty('No passing numbers yet', 'They appear after the next data refresh.')}</div></section>`;
  const P = pick(), G = spot(), lost = q().get('qb') && !P.id, T = P.me ? tally(P.ts) : leagueBands(P.ys).reduce(add), D = P.me ? null : leagueDowns(P.ys).reduce(add), cair = P.me ? T.cair / T.c : total(P.ys.map(y => L.s[y].cair * total(L.s[y].b.map(b => b[1])))) / T.c;
  const list = (Y[P.all ? 'all' : P.y] || []).slice(0, P.all ? 100 : 70).map(o => [o.id, o.name]); if (P.id && !list.some(o => o[0] === P.id)) list.push([P.id, P.me.name]);
  const fig = (v, l, s) => `<div class="fig"><b>${v}</b><span>${l}</span><small>${s}</small></div>`, opps = [...new Set(P.season.map(t => t.opp))].map(o => [o, F.teamName(o)]).sort((a, b) => a[1].localeCompare(b[1]));
  const span = `${P.when}${P.opp ? `, against ${F.teamName(P.opp)}` : ''}`;
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#stats">← Stats</a><h1>${P.me ? `${esc(P.me.name)}, throw by throw` : 'Passing by distance'}</h1><p>${P.me ? `How far he throws, how often it's caught, and how often it's on target. Put him anywhere on the field to see his chances with every kind of throw.` : 'How often quarterbacks complete short, medium, and deep passes, and how often they\'re on target. Pick a quarterback, put him anywhere on the field, and see his chances with every kind of throw.'}</p>
    ${P.me && (F.D.P[P.id] || P.me.page) ? `<div class="acts mt"><a class="btn" href="#${F.D.P[P.id] ? 'p' : 'c'}-${esc(P.id)}">Player page</a></div>` : ''}
    <div class="figs">${fig(f1((P.me ? T.air : D.air) / T.n), 'Average throw, in yards', esc(span))}${fig(f1(cair), 'Average completion, in the air', 'before the run after the catch')}${fig(pc(T.c, T.n), 'Completed', of(T.c, T.n))}${T.ch ? fig(pc(T.ot, T.ch), 'On target', P.ys.some(y => y < CHARTED) ? 'since 2022' : 'not counting throwaways') : ''}</div></div></section>
  <section class="sec"><div class="wrap"><div class="controls">${select('qb', 'Quarterback', [['', 'League average'], ...list], P.id)}<label class="small">Any since 2006 <input list="pq-names" id="pq-in" placeholder="Type a name" autocomplete="off"></label><datalist id="pq-names"></datalist>${select('y', 'Season', [...P.have.map(y => [y, y]), ['all', P.me ? 'Career' : 'Every season']], P.all ? 'all' : P.y)}${P.me ? select('o', 'Opponent', [['', 'Every team'], ...opps], P.opp) : ''}</div>
    <div class="controls">${select('m', 'Field shows', VIEW.filter(v => v[0] !== 'ot' || P.ys.some(y => y >= CHARTED)), viewOf(P))}${select('yl', 'Ball on', spots(G.yl), G.yl)}${select('d', 'Down', [1, 2, 3, 4].map(d => [d, DOWN[d - 1]]), G.d)}${select('t', 'Yards to go', [...Array(Math.min(20, G.yl))].map((_, i) => [i + 1, i + 1 === G.yl ? 'Goal' : i + 1]), G.t)}</div>
    <div class="controls">${select('c', 'Last table shows', SHOW.map(s => [s[0], s[1]]), (SHOW.find(s => s[0] === q().get('c')) || SHOW[0])[0])}</div><div class="stack">
    ${lost ? `<div class="card"><p>That player doesn't have enough throws since 2006 to show, so this is the league average.</p></div>` : ''}
    <div class="card"><h2>${P.me ? `Put ${esc(P.me.name)} on the field` : 'Put a quarterback on the field'}</h2><div id="p-body">${fieldBody(P)}</div>
      <p class="note">These are estimates. ${P.me ? 'Completion chances lean on his own nearest throws: this zone and yard line first, then the ones around it, and other seasons when he needs more. How far completions go after that uses the league\'s results.' : 'They use the league\'s results at that distance, side, field position, down, and distance to go. Pick a quarterback and they lean on his own throws instead.'} They don't know the receivers or the coverage. <a href="/how-it-works/#team-and-game-charts">How it works</a>.</p></div>
    ${byDistance(P)}${byDown(P)}${P.me ? byOpponent(P) : ''}${everyone(P)}
    <p class="note">Regular season passes from nflverse play by play since 2006, when air yards begin. No spikes, two-point tries, or plays wiped out by a penalty. On target, missed, and thrown away since 2022: FTN Data via nflverse, <a href="https://creativecommons.org/licenses/by-sa/4.0/" rel="noopener">CC BY-SA 4.0</a>.</p></div></div></section>`;
}
function need() {
  if (!L) return loadL().then(() => need());
  if (!L.m || !years().length) return null;
  const id = q().get('qb'), y = q().get('y');
  if (id && /^[\w-]+$/.test(id) && Q[id] === undefined) return loadQ(id).then(() => need());
  const k = y === 'all' ? 'all' : pick().y;
  return Y[k] === undefined ? loadY(k) : null;
}
F.pages.push({ id: 'passing', match: h => h.split('?')[0] === 'passing', nav: 'stats', need, view });

const here = () => F.page() === 'passing';
const go = o => { history.replaceState(null, '', F.hashWith('passing', o)); F.route(true); };
// Field changes redraw the field alone, so a drag stays smooth and the keyboard keeps its place.
function repaint(o) {
  if (o) history.replaceState(null, '', F.hashWith('passing', o));
  const el = document.getElementById('p-body'); if (!el) return;
  const key = document.activeElement?.id === 'pf', more = el.querySelector('details')?.open, G = spot();
  el.innerHTML = fieldBody(pick()); if (more) el.querySelector('details').open = true;
  if (key) document.getElementById('pf').focus({ preventScroll: true });
  const yl = document.querySelector('[data-psel=yl]'), t = document.querySelector('[data-psel=t]');
  if (yl) { yl.innerHTML = spots(G.yl).map(([v, l]) => `<option value="${v}"${v === G.yl ? ' selected' : ''}>${l}</option>`).join(''); }
  if (t) t.innerHTML = [...Array(Math.min(20, G.yl))].map((_, i) => `<option value="${i + 1}"${i + 1 === G.t ? ' selected' : ''}>${i + 1 === G.yl ? 'Goal' : i + 1}</option>`).join('');
}
function drop(e) { // the pointer's place on the field -> where he stands, and the ball 7 yards ahead of him
  const svg = document.getElementById('pf'), g = geo(), r = svg.getBoundingClientRect(), a = (e.clientX - r.left) / r.width * g.W, b = (e.clientY - r.top) / r.height * g.H;
  const s = g.up ? 110 - b / g.k : a / g.k - 10, x = (g.up ? a : b) / g.kx;
  return { yl: Math.min(99, Math.max(1, Math.round(100 - s - BACK))), x: Math.min(51, Math.max(2, Math.round(x))) };
}
let drag = false;
document.addEventListener('pointerdown', e => { if (here() && e.target.closest('[data-pq]')) { drag = true; e.preventDefault(); } });
let raf = 0;
document.addEventListener('pointermove', e => { if (!drag || !document.getElementById('pf')) return; const o = drop(e); cancelAnimationFrame(raf); raf = requestAnimationFrame(() => repaint(o)); });
for (const k of ['pointerup', 'pointercancel']) document.addEventListener(k, () => { if (drag) setTimeout(() => { drag = false; }); });
document.addEventListener('click', e => {
  if (!here()) return;
  const t = e.target, svg = t.closest('#pf');
  if (t.closest('[data-pplace]')) { placing = !placing; repaint(); return; }
  if (svg) {
    const z = t.closest('[data-pz]'); if (drag || t.closest('[data-pq]')) return;
    if (z && !placing) repaint({ z: z.dataset.pz }); else { placing = false; repaint(drop(e)); }
    return;
  }
  const z = t.closest('[data-pz]'), o = t.closest('[data-popp]'), qb = t.closest('[data-pqb]'), s = t.closest('[data-psort]'), os = t.closest('[data-posort]');
  if (z) repaint({ z: z.dataset.pz });
  else if (o) go({ o: q().get('o') === o.dataset.popp ? '' : o.dataset.popp });
  else if (qb) { history.pushState(null, '', F.hashWith('passing', { qb: qb.dataset.pqb, o: '', z: '' })); F.route(); }
  else if (s) { const k = s.dataset.psort; dir = sort === k ? -dir : k === 'name' ? 1 : -1; if (k === 'name' && sort !== k) dir = -1; sort = k; F.route(true); }
  else if (os) { const k = os.dataset.posort; odir = osort === k ? -odir : -1; osort = k; F.route(true); }
});
document.addEventListener('keydown', e => {
  if (e.target.id !== 'pf') return;
  const up = geo().up, m = { ArrowRight: up ? [0, 1] : [-1, 0], ArrowLeft: up ? [0, -1] : [1, 0], ArrowUp: up ? [-1, 0] : [0, -1], ArrowDown: up ? [1, 0] : [0, 1] }[e.key]; if (!m) return;
  e.preventDefault(); const G = spot(), n = e.shiftKey ? 5 : 1;
  repaint({ yl: Math.min(99, Math.max(1, G.yl + m[0] * n)), x: Math.min(51, Math.max(2, G.x + m[1] * n)) });
});
document.addEventListener('change', e => {
  const k = e.target.dataset?.psel; if (!k) return;
  const v = e.target.value;
  go({ [k]: k === 'c' || k === 'm' ? (v === 'c' ? '' : v) : v, ...(k === 'qb' && { o: '', z: '' }), ...(k === 'y' && { o: '' }) });
});
let idx = null;
F.playerPicker({ is: el => el.id === 'pq-in', list: 'pq-names', idx: () => idx, load: () => once('idx', () => F.careerIndex().then(d => { idx = d.players; }).catch(() => { idx = []; })), ok: (pos, y) => pos === 'QB' && y >= 2006, pick: id => { history.pushState(null, '', F.hashWith('passing', { qb: id, y: '', o: '', z: '' })); F.route(); } });

// ---------- card on quarterback pages ----------
function card(id, key) {
  if (!L || !Y[key]) { Promise.all([loadL(), loadY(key)]).then(() => { if (Y[key]?.length && F.onPlayer(id)) F.reroute(); }); return ''; }
  const o = Y[key].find(x => x.id === id); if (!o || (key !== 'all' && !L.s[key])) return '';
  const lg = leagueBands(key === 'all' ? years() : [key]);
  return `<div class="card"><div class="head"><h2>Passing by distance</h2><a class="more" href="#passing?qb=${esc(id)}${key === 'all' ? '&y=all' : ''}">Put him on the field</a></div>
    <div class="tdsplits">${stat('Average throw', f1(o.air), 'yards in the air')}${o.b.map((b, i) => b.n ? stat(B[i], pc(b.c, b.n), `${of(b.c, b.n)}, league ${pc(lg[i].c, lg[i].n)}`) : '').join('')}</div>
    <p class="note">Completion rate by how far past the line of scrimmage the ball was thrown, ${key === 'all' ? 'regular seasons since 2006' : 'this regular season'}.</p></div>`;
}
(F.slots.player ||= []).push(p => p.pos === 'QB' ? card(p.id, F.D.meta.season) : '');
(F.slots.career ||= []).push(id => F.D?.P?.[id] ? '' : card(id, 'all'));
F.search.push(x => /pass(ing)? (distance|depth|length|chart|zone)|deep (ball|pass|throw)|on.?target|throw (length|distance)|air yards|completion (chance|prob)|accura/.test(x) ? [{ href: '#passing', l: 'Passing by distance', s: 'Put any quarterback on the field and see his chances with every throw' }] : []);
}
