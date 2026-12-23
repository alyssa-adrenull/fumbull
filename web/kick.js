/* Kick from anywhere (#kick): drag the ball, set the wind, temperature, and roof, and see any kicker's chance of making it.
   ?p=<id> the kicker, ?y=<year|all> his form that season or over his career, ?k= the kick's distance, ?w= wind, ?f= temperature, ?r=<in|den> indoors or in Denver,
   ?wet=1 for rain or snow, and ?c=<late|ice> late in a close game, or that and iced. Also a card on kicker pages. Data: data/kicks/ from scripts/build_onfield.py, where the model is explained. */
{
const F = window.Fumbull, { esc, f1 } = F, q = F.hashQ, K = F.field, { total, named, pc, of, small, stat, tint, WIDE } = K, P1 = v => v > 0.99 ? '99%+' : K.P1(v); // no kick is a sure thing
const LO = 18, HI = 78, DIST = [['Under 30', 0, 29], ['30 to 39', 30, 39], ['40 to 49', 40, 49], ['50 to 59', 50, 59], ['60 or more', 60, 99]];
const WHY = { L: 'Wide left', R: 'Wide right', S: 'Short', U: 'Off the post or crossbar', B: 'Blocked' }, COLOR = { L: 'p3', R: 'p2', S: 'p4', U: 'p5', B: 'p6' };
let L = null;
const unpack = (s, y) => K.unpack(s, 8, (n, c) => { const fl = n(6); return { y, d: n(1, 2), wind: c[3] === '-' ? null : n(3), temp: c[4] === '-' ? null : n(4, 2) - 40, ind: fl & 1, wet: fl >> 1 & 1, den: fl >> 2 & 1, xp: fl >> 3 & 1, r: c[7].toUpperCase(), mo: /[a-z]/.test(c[7]) ? 2 : fl >> 4 }; });
const page = K.page({ id: 'kick', dir: 'kicks', title: 'Kicking by distance', first: 'p', pos: ['K', 'P'], since: 1999, unpack, view, reset: {},
  need: () => L ? null : page.once('league', () => F.getJSON('kicks/league.json').then(d => { L = d || { s: {}, r: {} }; })) });

// ---------- the model: the same sum as parts() in build_onfield.py ----------
const expit = v => 1 / (1 + Math.exp(-v));
const logit = o => { const x = (o.d - 40) / 10, wind = o.wind == null ? 8 : Math.min(35, o.wind), temp = o.temp ?? 60; return [1, x, x * x, x ** 3, o.ind, wind / 10, Math.max(0, 60 - temp) / 10, o.wet, o.den, o.xp || 0].reduce((s, v, i) => s + v * L.m.c[i], 0); };
const MOMENT = { late: 1, ice: 2 };
const chance = (G, year, r) => expit(logit(G) + (G.mo ? L.m.mo[G.mo][0] : 0) + L.s[year].v + (r ? r.e + r.k * (G.d - 40) / 10 : 0)); // r: the kicker's row, or nothing for an average one
const misses = d => { // how the misses from here split up, between two of the model's distances
  const N = L.m.nodes, i = Math.max(1, N.findIndex(n => d <= n) < 0 ? N.length - 1 : N.findIndex(n => d <= n)), t = Math.min(1, Math.max(0, (d - N[i - 1]) / (N[i] - N[i - 1])));
  return Object.fromEntries([...L.m.miss].map((c, j) => [c, L.m.split[i - 1][j] * (1 - t) + L.m.split[i][j] * t]));
};

const years = () => Object.keys(L.s).map(Number).sort((a, b) => b - a), rows = y => (L.r[y] || []).map(r => named(L.row, r));
const { num } = K;
// the seasons he has a row in (5 or more kicks), and 'all' when he has enough for a career one
const formOf = id => [...years(), 'all'].filter(y => L.r[y]?.some(r => r[0] === id));
function pick() {
  const p = q(), have = page.ME[p.get('p')] || null, form = have ? formOf(have.id) : [], want = page.season(form.length ? form.filter(y => y !== 'all') : years()), y = want === 'all' && form.length && !form.includes('all') ? form[0] : want ?? 'all', all = y === 'all', r = have ? rows(y).find(o => o.id === have.id) : null, me = r ? have : null;
  const ind = p.get('r') === 'in', den = p.get('r') === 'den';
  const G = { d: num('k', LO, HI, 48), wind: ind ? 0 : num('w', 0, 35, 8), temp: ind ? 70 : num('f', -10, 110, 60), ind: +ind, wet: +(!ind && p.get('wet') === '1'), den: +den, mo: MOMENT[p.get('c')] || 0 };
  return { me, r, y, all, form: me ? form : [...years(), 'all'], at: all ? years()[0] : y, G, ts: me ? me.t.filter(t => all || t.y === y) : [], when: all ? me ? `${me.years[me.years.length - 1]} to ${me.years[0]}` : 'every season' : `${y}` };
}
const spotOf = d => { const yl = d - 18; return yl <= 0 ? 'the goal line' : yl === 50 ? 'the 50' : yl > 50 ? `his own ${100 - yl}` : `the opponent's ${yl}`; };
const reach = (P, want, r) => { for (let d = HI + 6; d >= LO; d--) if (chance({ ...P.G, d }, P.at, r) >= want) return d; return LO; }; // the longest kick with at least this chance

// ---------- the field: the goalposts are on the end line, and the ball is spotted this many yards in front of them ----------
const LEN = 84; // yards of field shown, from the end line back
const geo = () => small() ? { W: 360, H: 560, up: true, k: 560 / LEN, kx: 360 / WIDE } : { W: 960, H: 330, up: false, k: 960 / LEN, kx: 330 / WIDE };
const put = (g, d, x) => g.up ? [x * g.kx, (d + 2) * g.k] : [(LEN - 2 - d) * g.k, x * g.kx]; // d yards from the posts, x yards from the left sideline
function field(P) {
  const g = geo(), { G, r } = P, M = WIDE / 2, line = (d, c, a = 0, b = WIDE) => { const [x1, y1] = put(g, d, a), [x2, y2] = put(g, d, b); return `<line class="${c}" x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"/>`; };
  const strip = (d0, d1, extra) => { const [a, b] = put(g, d0, 0), [c, d] = put(g, d1, WIDE); return `<rect x="${Math.min(a, c).toFixed(1)}" y="${Math.min(b, d).toFixed(1)}" width="${Math.abs(a - c).toFixed(1)}" height="${Math.abs(b - d).toFixed(1)}" ${extra}/>`; };
  const shade = [...Array(LEN - 2 - LO)].map((_, i) => { const d = LO + i, p = chance({ ...G, d: d + 0.5 }, P.at, r); return strip(d, d + 1.05, `fill="var(--bar)" opacity="${(0.6 * p).toFixed(3)}"`); }).join('');
  const marks = [20, 30, 40, 50, 60, 70].map(d => { const p = chance({ ...G, d }, P.at, r), [x, y] = put(g, d, g.up ? 5 : 5); return `<text x="${x.toFixed(1)}" y="${(y + 5).toFixed(1)}" text-anchor="middle">${P1(p)}</text>`; }).join('');
  const nums = [20, 30, 40, 50, 60, 70, 80].map(d => { const yl = d - 10, [x, y] = put(g, d, WIDE); return `<text class="yn" x="${(g.up ? x - 4 : x + 3).toFixed(1)}" y="${(g.up ? y - 3 : y - 5).toFixed(1)}"${g.up ? ' text-anchor="end"' : ''}>${yl > 50 ? 100 - yl : yl}</text>`; }).join('');
  const [bx, by] = put(g, G.d, M), [px, py] = put(g, 0, M), post = [put(g, 0, M - 3.1), put(g, 0, M + 3.1)], p = chance(G, P.at, r), arc = g.up ? `M${bx},${by} Q${bx + 70},${(by + py) / 2} ${px},${py}` : `M${bx},${by} Q${(bx + px) / 2},${by - 110} ${px},${py}`;
  const name = P.me ? K.last(P.me.name) : 'Kicker', flip = g.up ? false : bx < 60;
  return `<svg class="pf kf" id="ff" viewBox="0 0 ${g.W} ${g.H}" tabindex="0" role="slider" aria-label="Kick distance in yards" aria-valuemin="${LO}" aria-valuemax="${HI}" aria-valuenow="${G.d}" aria-valuetext="${esc(`${G.d} yards, ${P1(p)}`)}">
    <rect class="turf" width="${g.W}" height="${g.H}"/>${strip(0, 10, 'class="ez"')}${shade}${[10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80].map(d => line(d, d % 10 ? 'y5' : 'y10')).join('')}${nums}${marks}
    <path class="rt" d="${arc}"/><line class="post" x1="${post[0][0].toFixed(1)}" y1="${post[0][1].toFixed(1)}" x2="${post[1][0].toFixed(1)}" y2="${post[1][1].toFixed(1)}"/>${post.map(([x, y]) => `<circle class="pt" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4.5"/>`).join('')}
    <g class="pq" data-kq="1"><circle cx="${bx.toFixed(1)}" cy="${by.toFixed(1)}" r="26" fill="transparent"/><ellipse class="dot" cx="${bx.toFixed(1)}" cy="${by.toFixed(1)}" rx="${g.up ? 8 : 12}" ry="${g.up ? 12 : 8}"/><text x="${(g.up ? bx + 18 : flip ? 4 : bx).toFixed(1)}" y="${(g.up ? by + 5 : by + 28).toFixed(1)}" text-anchor="${g.up || flip ? 'start' : 'middle'}">${esc(name)}, ${G.d}</text></g></svg>`;
}
const row = (l, v, s) => `<li><span>${l}</span> <b>${v}</b>${s ? ` <small class="mute">${s}</small>` : ''}</li>`;
function body() {
  const P = pick(), { G, r } = P, p = chance(G, P.at, r), lg = chance(G, P.at), who = P.me ? esc(P.me.name) : 'An average kicker', m = misses(G.d), calm = { ...G, wind: 0, temp: Math.max(60, G.temp), wet: 0, den: 0, mo: 0 };
  const near = P.me ? P.me.t.filter(t => !t.xp && Math.abs(t.d - G.d) <= 3) : [], good = near.filter(t => t.r === 'G').length, pts = (a, b) => { const x = Math.round((a - b) * 100); return x ? `${x > 0 ? '+' : ''}${x} ${Math.abs(x) === 1 ? 'point' : 'points'}` : 'no real change'; };
  const steps = []; let last = chance(calm, P.at, r), at = { ...calm }; // each condition's effect, one after another
  for (const [k, l] of [['den', 'Denver\'s thin air'], ['wind', `${G.wind} mph wind`], ['temp', `${G.temp}°F`], ['wet', 'Rain or snow']]) { if (at[k] === G[k] || k === 'temp' && G.temp >= 60) continue; at = { ...at, [k]: G[k] }; const v = chance(at, P.at, r); steps.push([l, pts(v, last)]); last = v; }
  for (const [m, l] of [[1, 'Late in a close game'], [2, 'Iced']]) if (G.mo >= m) { at = { ...at, mo: m }; const v = chance(at, P.at, r); steps.push([l, pts(v, last)]); last = v; }
  const [, n, got, want] = L.m.mo[2], iced = P.me ? P.me.t.filter(t => t.mo === 2) : [];
  return `<p class="pnow"><b>${G.d}-yard kick</b> snapped at ${spotOf(G.d)}, ${G.ind ? 'indoors' : `${G.wind} mph wind, ${G.temp}°F${G.wet ? ', rain or snow' : ''}${G.den ? ', in Denver' : ''}`}${['', ', late in a close game', ', late in a close game, and iced'][G.mo]}</p>
    ${field(P)}
    <p class="small mute">Drag the ball, or tap the field where it's kicked from. The numbers along the edge are the chance from each 10 yards. Side to side doesn't matter here, because the play by play doesn't say which hash a kick came from.</p>
    <div class="kbig" aria-live="polite"><b>${P1(p)}</b><span>${who} makes it${P.me ? `<small class="mute">An average kicker: ${P1(lg)}</small>` : ''}</span></div>
    ${G.d > L.m.far ? `<p class="small"><b>Longer than anyone has made.</b> The longest regular season make since 1999 is ${L.m.far} yards, so this is a guess past the edge of what's been tried.</p>` : r && r.lg && G.d > r.lg ? `<p class="small">That's longer than his longest make${P.all ? '' : ` in ${P.y}`}, ${r.lg} yards.</p>` : ''}
    ${K.bar([['Good', p, 'p1'], ...Object.entries(m).filter(([, v]) => v * (1 - p) >= 0.001).map(([c, v]) => [WHY[c], v * (1 - p), COLOR[c]])])}
    <div class="tdsplits">${P.me ? stat('What he\'s really done', near.length ? `${good} of ${near.length}` : 'None tried', `from ${Math.max(LO, G.d - 3)} to ${G.d + 3} yards, regular seasons since ${P.me.years[P.me.years.length - 1]}`) : ''}${stat('Coin flip distance', `${reach(P, 0.5, r)} yards`, `${P.me ? 'he' : 'an average kicker'} makes half from here`)}${stat('Safe distance', `${reach(P, 0.9, r)} yards`, 'at least 90% from here or closer')}${stat('Points on average', (3 * p).toFixed(1), '3 times the chance')}</div>
    ${G.mo === 2 ? `<p class="small"><b>Does icing work?</b> Maybe a little. Kickers iced late in a close game since 1999 made ${of(got, n)} (${pc(got, n)}), and an average kicker would make ${pc(want, n)} of those with no pressure. That gap could still be partly luck, so the chance here counts only some of it.${P.me ? ` ${iced.length ? `He's ${iced.filter(t => t.r === 'G').length} of ${iced.length} when iced, counting every season.` : 'He hasn\'t been iced late in a close game.'}` : ''}</p>` : ''}
    <ul class="ksteps">${row('Indoors or a calm, warm day', P1(chance(calm, P.at, r)))}${steps.map(([l, v]) => row(l, v)).join('')}</ul>
    ${r ? `<p class="small"><b>${Math.round(r.own * 100)}% his own kicks.</b> ${P.all ? `This uses his whole career, set against today's league.` : `His ${P.y} kicks count most, and each season away counts less.`} The rest is the league average, because even good kickers run hot and cold.</p>` : ''}`;
}

// ---------- tables ----------
function byDistance(P) {
  if (!P.me) return '';
  const fg = P.ts.filter(t => !t.xp), xp = P.ts.filter(t => t.xp), G = a => a.filter(t => t.r === 'G').length, want = a => total(a.map(t => expit(logit(t) + L.s[t.y].v))), miss = c => fg.filter(t => t.r === c).length;
  const row = (l, a, b) => `<tr${b ? ' class="tdlg"' : ''}><td class="l stk">${b ? `<b>${l}</b>` : l}</td><td>${of(G(a), a.length)}</td><td>${pc(G(a), a.length)}</td><td class="mute">${a.length ? pc(want(a), a.length) : '–'}</td><td>${a.length ? F.sgn(+(G(a) - want(a)).toFixed(1), 1) : '–'}</td></tr>`;
  const gone = Object.entries(WHY).map(([c, l]) => [l.toLowerCase(), miss(c)]).filter(x => x[1]);
  return `<div class="card flush scroll"><h2>His kicks by distance, ${P.when}</h2><table class="tdt"><thead><tr><th class="l stk">Distance</th><th>Made</th><th>%</th><th data-tip="What an average kicker would have made on the same kicks, in the same weather">Average kicker</th><th data-tip="Makes above what an average kicker would have had">Extra makes</th></tr></thead><tbody>${DIST.filter(d => fg.some(t => t.d >= d[1] && t.d <= d[2])).map(([l, a, b]) => row(`${l} yards`, fg.filter(t => t.d >= a && t.d <= b))).join('')}${row('All field goals', fg, 1)}${fg.some(t => t.mo) ? row('Late in a close game', fg.filter(t => t.mo)) : ''}${fg.some(t => t.mo === 2) ? row('Iced', fg.filter(t => t.mo === 2)) : ''}${xp.length ? row('Extra points', xp) : ''}</tbody></table>
    <p class="note">${gone.length ? `His misses: ${gone.map(([l, n]) => `${n} ${l}`).join(', ')}. ` : ''}Late in a close game is the last 2 minutes or overtime, tied or behind by 3 or less, and iced means the defense called a timeout right before the kick. Extra points count from 2015, when they moved back to about 33 yards.</p></div>`;
}
function everyone(P) {
  const min = P.all ? 50 : Math.max(5, Math.ceil((L.s[P.y].wk || 18) * 0.6)), now = new Set(rows(years()[0]).map(o => o.id)), lg = chance(P.G, P.at);
  const list = rows(P.y).filter(o => o.a >= min || o.id === P.me?.id).map(o => ({ ...o, p: chance(P.G, P.at, o), pct: o.a ? o.m / o.a : null, up: o.m - o.x, far: reach(P, 0.5, o), now: now.has(o.id) }));
  page.sorted(list, (o, k) => o[k]);
  const h = page.head;
  return `<div class="card flush scroll"><h2>Every kicker from ${P.G.d} yards, ${P.all ? 'over their careers' : P.y}</h2><table class="tdt"><thead><tr><th>#</th>${h('name', 'Kicker', '', ' class="l stk"')}${h('p', 'Chance here', 'From the spot and weather set above')}${h('far', 'Coin flip distance', 'The longest kick he makes at least half the time, in this weather')}${h('m', 'Made')}${h('pct', 'FG %')}${h('up', 'Extra makes', 'Field goals made above what an average kicker would have on the same kicks')}${h('lg', 'Longest')}${h('own', 'His own', 'How much of the chance comes from his kicks, and not the league average')}</tr></thead><tbody>${list.map((o, i) => `<tr${o.id === P.me?.id ? ' class="me"' : ''}><td>${i + 1}</td><td class="l stk"><button class="linkbtn" data-fid="${esc(o.id)}">${F.tmb(o.team, 1)} ${esc(o.name)}</button></td><td${tint(o.p - lg, 0.12)}><b>${P1(o.p)}</b></td><td>${o.far}</td><td>${of(o.m, o.a)}</td><td>${o.pct == null ? '–' : f1(o.pct * 100) + '%'}</td><td>${F.sgn(+o.up.toFixed(1), 1)}</td><td>${o.lg || '–'}</td><td>${Math.round(o.own * 100)}%</td></tr>`).join('')}
    <tr class="tdlg"><td></td><td class="l stk"><b>Average kicker</b></td><td><b>${P1(lg)}</b></td><td>${reach(P, 0.5)}</td>${'<td></td>'.repeat(5)}</tr></tbody></table><p class="note">Kickers with at least ${min} field goal tries. The chance is for the distance, weather, and moment above${P.all ? ', with everyone kicking in today\'s league' : ''}. Tap a name to put him on the field.</p></div>`;
}
function curve(P) {
  const xs = [...Array(12)].map((_, i) => 20 + i * 5), at = r => xs.map(d => chance({ ...P.G, d }, P.at, r) * 100);
  return `<div class="card"><h2>Chance by distance</h2>${F.lineChart({ aria: 'Chance of making a field goal by distance', xName: 'Yards', x: xs.map(String), tipX: i => `${xs[i]} yards`, yMin: 0, yMax: 100, fmt: v => Math.round(v) + '%', series: [...(P.me ? [{ name: K.last(P.me.name), vals: at(P.r) }] : []), { name: 'Average kicker', vals: at() }] })}<p class="note">In the weather and moment set above.</p></div>`;
}
function view() {
  if (!L.m || !years().length) return `<section class="sec"><div class="wrap">${F.empty('No kicks yet', 'They appear after the next data refresh.')}</div></section>`;
  const P = pick(), { G, r } = P, sel = page.select, lost = q().get('p') && !P.me, { fig } = F, s = P.all ? { m: total(Object.values(L.s).map(x => x.m)), a: total(Object.values(L.s).map(x => x.a)) } : L.s[P.y];
  const list = rows(P.y).filter(o => o.a >= (P.all ? 50 : 5)).slice(0, 100).map(o => [o.id, o.name]), step = (a, b, n, cur, f) => [...new Set([...Array(Math.floor((b - a) / n) + 1)].map((_, i) => a + i * n).concat(cur))].sort((x, y) => x - y).map(v => [v, f(v)]);
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#stats">← Stats</a><h1>${P.me ? `${esc(P.me.name)}, from anywhere` : 'Kick from anywhere'}</h1><p>${P.me ? 'Drag the ball anywhere on the field, set the weather, and see his chance of making it.' : 'Pick a kicker, drag the ball anywhere on the field, set the wind, temperature, and roof, and see his chance of making it.'}</p>
    ${K.links('kick', P.me?.id, P.me?.page)}<div class="figs">${P.me ? fig(pc(r.m, r.a), 'Field goals', `${of(r.m, r.a)}, ${P.when}`) + fig(F.sgn(+(r.m - r.x).toFixed(1), 1), 'Makes above average', 'on the same kicks') + fig(r.lg || '–', 'Longest make', 'yards') + (r.xa ? fig(pc(r.xm, r.xa), 'Extra points', of(r.xm, r.xa)) : '') : fig(pc(s.m, s.a), 'Field goals made', `${of(s.m, s.a)}, ${P.when}`) + fig(`${reach(P, 0.5)} yards`, 'Coin flip distance', 'for an average kicker') + fig(L.m.far, 'Longest make since 1999', 'yards, regular season')}</div></div></section>
  <section class="sec"><div class="wrap"><div class="controls">${page.who('Kicker', list, P.me)}${sel('y', 'Form from', P.form.map(y => [y, y === 'all' ? P.me ? 'Career' : 'Every season' : y]), P.y)}</div>
    <div class="controls">${sel('k', 'Distance', step(20, 75, 5, G.d, v => `${v} yards`), G.d)}${sel('r', 'Where', [['', 'Outdoors'], ['in', 'Indoors'], ['den', 'Outdoors in Denver']], G.ind ? 'in' : G.den ? 'den' : '')}${G.ind ? '' : `${sel('w', 'Wind', step(0, 35, 5, G.wind, v => v ? `${v} mph` : 'None'), G.wind)}${sel('f', 'Temperature', step(-10, 100, 10, G.temp, v => `${v}°F`), G.temp)}${sel('wet', 'Weather', [['', 'Dry'], ['1', 'Rain or snow']], G.wet ? '1' : '')}`}${sel('c', 'Moment', [['', 'Any time'], ['late', 'Late in a close game'], ['ice', 'Late, close, and iced']], ['', 'late', 'ice'][G.mo])}</div><div class="stack">
    ${lost ? '<div class="card"><p>That kicker doesn\'t have enough kicks in the regular seasons since 1999 to show, so this is the league average.</p></div>' : ''}
    <div class="card"><h2>${P.me ? `Put ${esc(P.me.name)} on the field` : 'Put a kicker on the field'}</h2><div id="fb">${body()}</div></div>
    ${byDistance(P)}${curve(P)}${everyone(P)}
    <p class="note">Regular season kicks from nflverse play by play since 1999. Wind is only a speed here: reports give a compass direction, but not which way the kick was headed, so a 20 mph wind counts the same at his back or in his face. <a href="/how-it-works/#team-and-game-charts">How it works</a>.</p></div></div></section>`;
}

// ---------- moving the ball ----------
let drag = false, raf = 0, stale = 0;
const drop = e => { const svg = document.getElementById('ff'), g = geo(), b = svg.getBoundingClientRect(), d = g.up ? (e.clientY - b.top) / b.height * LEN - 2 : LEN - 2 - (e.clientX - b.left) / b.width * LEN; return { k: Math.min(HI, Math.max(LO, Math.round(d))) }; };
const settle = () => { clearTimeout(stale); stale = setTimeout(() => { if (page.here()) F.route(true); }, 250); }; // then the dropdown and the tables under the field catch up
document.addEventListener('pointerdown', e => { if (page.here() && e.target.closest('[data-kq]')) { drag = true; e.preventDefault(); } });
document.addEventListener('pointermove', e => { if (!drag || !document.getElementById('ff')) return; const o = drop(e); cancelAnimationFrame(raf); raf = requestAnimationFrame(() => page.repaint(o, body)); });
for (const k of ['pointerup', 'pointercancel']) document.addEventListener(k, () => { if (drag) { settle(); setTimeout(() => { drag = false; }); } });
document.addEventListener('click', e => { if (page.here() && !drag && e.target.closest('#ff')) { page.repaint(drop(e), body); settle(); } });
document.addEventListener('keydown', e => {
  if (e.target.id !== 'ff' || !page.here()) return;
  const m = { ArrowLeft: 1, ArrowDown: 1, ArrowRight: -1, ArrowUp: -1 }[e.key]; if (!m) return;
  e.preventDefault(); page.repaint({ k: Math.min(HI, Math.max(LO, pick().G.d + m * (e.shiftKey ? 5 : 1))) }, body);
});
document.addEventListener('focusout', e => { if (e.target.id === 'ff' && page.here() && e.relatedTarget) settle(); });
K.cards(['K'], id => page.card(id, (ts, when) => { const fg = ts.filter(t => !t.xp), good = fg.filter(t => t.r === 'G');
  return `<div class="tdsplits">${DIST.map(([l, a, b]) => { const x = fg.filter(t => t.d >= a && t.d <= b), m = x.filter(t => t.r === 'G').length; return stat(`${l} yards`, x.length ? pc(m, x.length) : '–', x.length ? of(m, x.length) : 'none tried'); }).join('')}</div><p class="note">Field goals made by distance, ${when}.${good.length ? ` His longest was ${Math.max(...good.map(t => t.d))} yards.` : ''}</p>`; }));
F.search.push(x => /kick|field goal|\bfg\b|extra point/.test(x) ? [{ href: '#kick', l: 'Kick from anywhere', s: 'Drag any kicker to a spot, set the weather, and see his chance' }] : []);
}
