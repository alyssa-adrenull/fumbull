/* Receiver target map (#targetmap): put a receiver on the field and tap a zone to see how often he's thrown to there, what he catches, and who finds him.
   ?p=<id> the receiver, ?y=<year|all> the season, ?o=<team> one opponent, ?qb=<id> one passer, ?a= part of the field, ?z= the open zone,
   and ?m= what the field and the last table show. Also a card on receiver pages. Data: data/targetmap/ from scripts/build_onfield.py. */
{
const F = window.Fumbull, { esc, f1 } = F, q = F.hashQ, K = F.field, { total, named, add, pc, of, P1, small, stat, tint, WIDE } = K;
const B = ['Behind the line', '0 to 10 yards', '11 to 20 yards', '21 to 30 yards', '31 to 40 yards', '41 or more yards'], SHORT = ['Behind', '0–10', '11–20', '21–30', '31–40', '41+'], SIDE = ['left', 'middle', 'right'];
const EDGE = [[-5, 0], [0, 10.5], [10.5, 20.5], [20.5, 30.5], [30.5, 40.5], [40.5, 55]], TOPS = [-1, 10, 20, 30, 40], BACK = 12, LONG = 68; // where each distance is drawn, and the yards of field shown
const CHARTED = 2022, AREA = [['', 'Whole field'], [1, 'Their own half'], [2, 'Midfield to the 20'], [3, 'Inside the 20']], POS = { WR: 'wide receivers', TE: 'tight ends', RB: 'running backs' };
const VIEW = [['u', 'Share of targets', (o, all) => all ? o.n / all : null, P1, 0.08], ['c', 'Catch rate', o => o.n ? o.c / o.n : null, P1, 0.2], ['y', 'Yards a target', o => o.n ? o.y / o.n : null, f1, 5],
  ['s', 'Success rate', o => o.n ? o.s / o.n : null, P1, 0.2], ['h', 'Catches when on target', o => o.ot ? o.c / o.ot : null, P1, 0.15]];
const zero = () => ({ n: 0, c: 0, y: 0, s: 0, td: 0, i: 0, fd: 0, ch: 0, ot: 0, dr: 0, cc: 0 }), zname = z => `${B[z / 3 | 0]}, ${SIDE[z % 3]}`;
const unpack = (s, y, d) => K.unpack(s, 14, (n, c) => { const fl = n(11), air = n(5, 2) - 40; return { y, dn: +c[1], tg: n(2), yl: n(3, 2), air, z: TOPS.filter(t => air > t).length * 3 + +c[7], r: c[8], yds: n(9, 2) - 40, s: fl & 1, td: fl >> 1 & 1, fd: fl >> 2 & 1, ch: fl >> 3 & 1, qb: d.q[n(12, 2)] }; });
const page = K.page({ id: 'targetmap', dir: 'targetmap', title: 'Target map', first: 'n', pos: ['WR', 'TE', 'RB', 'FB', 'HB'], since: 2009, unpack, view, reset: { p: ['o', 'qb', 'z'], y: ['o', 'qb'] },
  need: () => { const p = pick(); return page.Y[p.y] === undefined ? page.loadY(p.y) : null; } });

const years = () => [...Array(F.D.meta.season - 2008)].map((_, i) => F.D.meta.season - i), area = yl => yl > 50 ? 1 : yl > 20 ? 2 : 3;
const tally = ts => { const o = zero(); o.n = ts.length; for (const t of ts) { const c = t.r === 'C'; o.c += c; o.y += t.yds; o.s += t.s; o.td += t.td; o.i += t.r === 'I'; o.fd += t.fd; o.ch += t.ch; if (t.ch) { o.ot += /[CDO]/.test(t.r); o.dr += t.r === 'D'; o.cc += c; } } return o; };
function pick() {
  const p = q(), me = page.ME[p.get('p')] || null, y = page.season(me ? me.years : years()), all = y === 'all', a = +p.get('a') || '', season = me ? me.t.filter(t => all || t.y === y) : [];
  const opp = season.some(t => t.opp === p.get('o')) ? p.get('o') : '', qb = season.some(t => t.qb[0] === p.get('qb')) ? p.get('qb') : '', ch = all || y >= CHARTED, v = VIEW.find(x => x[0] === p.get('m') && (x[0] !== 'h' || ch && me)) || VIEW[0];
  return { me, y, all, a, season, opp, qb, v, ch, ts: season.filter(t => (!opp || t.opp === opp) && (!qb || t.qb[0] === qb) && (!a || area(t.yl) === a)), have: me ? me.years : years(), when: all ? (me ? `${me.years[me.years.length - 1]} to ${me.years[0]}` : `2009 to ${F.D.meta.season}`) : `${y}` };
}
// the league's counts in each zone, for one position (or everyone) and part of the field. cc: catches on charted passes, which the league's totals fold into c.
function league(d, pos, a) {
  const out = [...Array(18)].map(zero);
  for (const [c, r] of Object.entries(d.lg)) { const m = c.match(/^([A-Z]*)(\d+)$/), k = +m[2]; if (pos && m[1] !== pos || a && k % 3 + 1 !== a) continue; out[k / 3 | 0] = add(out[k / 3 | 0], { ...named(d.target, r), cc: 0 }); }
  return out;
}
const mine = P => [...Array(18)].map((_, z) => tally(P.ts.filter(t => t.z === z)));
const zoneOf = me => { const z = q().get('z'); return z !== null && z !== '' && +z >= 0 && +z < 18 ? +z : me.reduce((a, o, i) => o.n > me[a].n ? i : a, 0); };
const catches = (P, o) => P.v[0] === 'h' ? { ...o, c: o.cc } : o; // catches when on target only count charted passes

// ---------- the field ----------
const geo = () => small() ? { W: 360, H: 480, up: true, k: 480 / LONG, kx: 360 / WIDE } : { W: 960, H: 420, up: false, k: 960 / LONG, kx: 420 / WIDE };
const put = (g, s, x) => g.up ? [x * g.kx, (LONG - BACK - s) * g.k] : [(s + BACK) * g.k, x * g.kx];
const box = (g, s0, s1, x0, x1) => { const [a, b] = put(g, s0, x0), [c, d] = put(g, s1, x1); return `x="${Math.min(a, c).toFixed(1)}" y="${Math.min(b, d).toFixed(1)}" width="${Math.abs(a - c).toFixed(1)}" height="${Math.abs(b - d).toFixed(1)}"`; };
function field(P, me, lg, sel) {
  const g = geo(), [key, , val, show] = P.v, n = total(me.map(o => o.n)), ln = total(lg.map(o => o.n)), v = me.map(o => val(catches(P, o), n)), top = Math.max(...v.map((x, i) => me[i].n >= 5 || key === 'u' ? x || 0 : 0)) || 1;
  const line = (s, c) => { const [a, b] = put(g, s, 0), [x, y] = put(g, s, WIDE); return `<line class="${c}" x1="${a}" y1="${b}" x2="${x}" y2="${y}"/>`; };
  const texts = [], zones = me.map((_, z) => z).sort((a, b) => (a === sel) - (b === sel)).map(z => {
    const o = me[z], [s0, s1] = EDGE[z / 3 | 0], x0 = z % 3 * WIDE / 3, [tx, ty] = put(g, (s0 + s1) / 2, x0 + WIDE / 6), lv = val(lg[z], ln), thin = z < 3 && g.up;
    texts.push(`<text x="${tx.toFixed(1)}" y="${(ty + (thin || !P.me ? 5 : 0)).toFixed(1)}" text-anchor="middle">${v[z] == null || !o.n && key !== 'u' ? '–' : show(v[z])}</text>${P.me && lv != null && !thin && key !== 'h' ? `<text class="yn" x="${tx.toFixed(1)}" y="${(ty + 16).toFixed(1)}" text-anchor="middle">${g.up || z < 3 ? 'lg' : 'league'} ${show(lv)}</text>` : ''}`);
    return `<g class="pz${z === sel ? ' on' : ''}" data-tz="${z}" data-tip="${esc(`${zname(z)}: ${o.n ? `${of(o.c, o.n)} caught for ${F.n0(o.y)} yards` : 'no targets'}`)}"><rect ${box(g, s0, s1, x0, x0 + WIDE / 3)} fill="color-mix(in srgb, var(--bar) ${v[z] == null || !o.n ? 0 : Math.round(5 + 50 * Math.min(1, v[z] / top))}%, var(--card))"/></g>`;
  }).join('');
  const nums = [10, 20, 30, 40, 50].map(s => { const [a, b] = put(g, s, 0); return `<text class="yn" x="${g.up ? g.W - 4 : a + 4}" y="${g.up ? b - 3 : g.H - 5}"${g.up ? ' text-anchor="end"' : ''}>+${s}</text>`; }).join('');
  const at = [9, WIDE / 2, WIDE - 9][sel % 3], [px, py] = put(g, -7, at), [zx, zy] = put(g, EDGE[sel / 3 | 0][0] + 2, (sel % 3 + 0.5) * WIDE / 3), name = P.me ? K.last(P.me.name) : 'Receiver';
  return `<svg class="pf" id="ff" viewBox="0 0 ${g.W} ${g.H}" tabindex="0" role="application" aria-label="${esc(`Target zones for ${P.me ? P.me.name : 'an average receiver'}. ${zname(sel)} is open. Arrow keys change the zone, and the table below has every number.`)}"><rect class="turf" width="${g.W}" height="${g.H}"/>${[10, 20, 30, 40, 50].map(s => line(s, 'y10')).join('')}${zones}${nums}${line(0, 'los')}
    <path class="rt" d="M${px.toFixed(1)},${py.toFixed(1)} L${zx.toFixed(1)},${zy.toFixed(1)}"/><g class="pq rn"><circle class="dot" cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="9"/><text x="${(g.up ? px : 52).toFixed(1)}" y="${(py + (g.up ? 23 : 25)).toFixed(1)}" text-anchor="middle">${esc(name)}</text></g>${texts.join('')}</svg>`;
}
const passers = ts => { const m = new Map(); ts.forEach(t => m.has(t.qb) ? m.get(t.qb).push(t) : m.set(t.qb, [t])); return [...m].map(([k, v]) => ({ id: k[0], name: k[1], ts: v, ...tally(v) })).sort((a, b) => b.n - a.n); };
const qlink = o => `<a href="#passing?qb=${esc(o.id)}">${esc(o.name)}</a>`;
function detail(P, me, lg, z) {
  const o = me[z], l = lg[z], n = total(me.map(x => x.n)), ln = total(lg.map(x => x.n)), vs = (a, b) => P.me ? `league ${b}` : a, who = P.me ? passers(P.ts.filter(t => t.z === z)) : [];
  if (!o.n) return `<h3>${zname(z)}</h3><p>No targets here (${P.when})${P.a || P.qb || P.opp ? ' with these filters' : ''}. ${P.me && l.n ? `The league throws ${P1(l.n / ln)} of passes to ${POS[P.me.pos] || 'receivers'} here and completes ${pc(l.c, l.n)}.` : ''}</p>`;
  return `<h3>${zname(z)}</h3><div class="tdsplits">${stat(P.me ? 'Thrown to him here' : 'Thrown here', P1(o.n / n), P.me ? `${of(o.n, n)}, league ${P1(l.n / ln)}` : 'of targets')}${stat('Caught', pc(o.c, o.n), P.me ? `${of(o.c, o.n)}, league ${pc(l.c, l.n)}` : of(o.c, o.n))}${stat('Yards a target', f1(o.y / o.n), vs(`${F.n0(o.y)} yards`, f1(l.y / l.n)))}${stat('Success rate', pc(o.s, o.n), vs(of(o.s, o.n), pc(l.s, l.n)))}${stat('Touchdowns', F.n0(o.td), `${F.n0(o.i)} intercepted`)}${P.me && o.ch ? stat('When on target', pc(o.cc, o.ot), `caught ${of(o.cc, o.ot)}, ${o.dr} dropped${P.ts.some(t => !t.ch) ? ', since 2022' : ''}`) : ''}</div>
    ${who.length ? `<h4>Who finds him here</h4><div class="scroll nocp"><table><thead><tr><th class="l">Quarterback</th><th>Targets</th><th>Caught</th><th>Yards</th><th>TD</th><th>INT</th></tr></thead><tbody>${who.slice(0, 8).map(w => `<tr><td class="l">${qlink(w)}</td><td>${w.n}</td><td>${w.c} (${pc(w.c, w.n)})</td><td>${F.n0(w.y)}</td><td>${w.td}</td><td>${w.i}</td></tr>`).join('')}</tbody></table></div>` : ''}
    ${P.me && o.n < 10 ? `<p class="small mute">Only ${o.n} ${o.n === 1 ? 'target' : 'targets'} here, so one catch changes these a lot.</p>` : ''}`;
}
function body() {
  const P = pick(), d = page.Y[P.y], lg = league(d, P.me?.pos, P.a), me = P.me ? mine(P) : lg, z = zoneOf(me), n = total(me.map(o => o.n)), used = me.map((o, i) => ({ ...o, i })).filter(o => o.n >= Math.max(5, n * 0.04));
  const best = f => used.reduce((a, o) => f(o) > f(a) ? o : a, used[0]), go = (o, l, v) => `<button class="pgo${o.i === z ? ' on' : ''}" data-tz="${o.i}"><span>${l}</span><b>${zname(o.i)}</b><small>${v}</small></button>`, u = used.length > 0;
  const a = u && best(o => o.n), b = u && best(o => o.c / o.n), c = u && best(o => o.y / o.n);
  return `${n ? '' : '<p>No targets match these filters. Pick a wider situation.</p>'}${field(P, me, lg, z)}
    <p class="small mute">Showing: ${P.v[1].toLowerCase()}${P.me ? `, with the league's ${POS[P.me.pos] || 'receivers'} under it` : ''}. Distance is from the line of scrimmage to where the ball was thrown. Tap a zone for more.${P.me ? ' The route is only a sketch: he can line up anywhere.' : ''}</p>
    ${u ? `<div class="pgos">${go(a, 'Thrown to most', `${P1(a.n / n)} of ${P.me ? 'his ' : ''}targets`)}${go(b, 'Best catch rate', `${pc(b.c, b.n)} caught`)}${go(c, 'Most yards a target', `${f1(c.y / c.n)} yards`)}</div>` : ''}
    <div class="pdet" aria-live="polite">${detail(P, me, lg, z)}</div>`;
}

// ---------- tables ----------
const bands = a => B.map((_, b) => a.slice(b * 3, b * 3 + 3).reduce(add));
function byDistance(P, me, lg) {
  const m = bands(me), l = bands(lg), sum = a => a.reduce(add), n = sum(m).n, ln = sum(l).n, two = (a, b) => `<td>${a}</td>${P.me ? `<td class="mute">${b}</td>` : ''}`, L = P.me ? '<th>League</th>' : '', ch = P.me && m.some(o => o.ch), y = o => o.n ? f1(o.y / o.n) : '–';
  const row = (t, o, g, b) => `<tr${b ? ' class="tdlg"' : ''}><td class="l stk">${b ? `<b>${t}</b>` : t}</td><td>${F.n0(o.n)}</td>${two(n ? P1(o.n / n) : '–', P1(g.n / ln))}<td>${F.n0(o.c)}</td>${two(pc(o.c, o.n), pc(g.c, g.n))}${two(y(o), y(g))}${ch ? `<td>${pc(o.cc, o.ot)}</td><td>${o.dr}</td>` : ''}<td>${F.n0(o.y)}</td><td>${F.n0(o.td)}</td><td>${F.n0(o.i)}</td></tr>`;
  return `<div class="card flush scroll"><h2>By distance</h2><table class="tdt"><thead><tr><th class="l stk">Distance</th><th>Targets</th><th>Share</th>${L}<th>Catches</th><th>Catch rate</th>${L}<th>Yards a target</th>${L}${ch ? '<th data-tip="How often he caught passes that were catchable">When on target</th><th>Drops</th>' : ''}<th>Yards</th><th>TD</th><th data-tip="Passes to him that were intercepted">INT</th></tr></thead><tbody>${B.map((t, b) => row(t, m[b], l[b])).join('')}${row('All targets', sum(m), sum(l), 1)}</tbody></table>
    <p class="note">${P.me ? `League is ${POS[P.me.pos] ? `every one of the league's ${POS[P.me.pos]}` : 'every receiver'}. ` : ''}Yards count the run after the catch.${ch ? ` Drops and on target passes are from FTN's charting, which starts in 2022.${P.ts.some(t => !t.ch) ? ' Earlier passes are left out of them.' : ''}` : ''}</p></div>`;
}
function byPasser(P) {
  const list = passers(P.ts); if (!P.me || !list.length) return '';
  return `<div class="card flush scroll"><h2>Which quarterbacks find him</h2><table class="tdt"><thead><tr><th class="l stk">Quarterback</th><th>Targets</th><th>Caught</th><th>Yards</th><th>Yards a target</th><th>Average length</th><th>TD</th><th>INT</th><th class="l">Favorite zone</th></tr></thead><tbody>${list.map(o => { const by = [...Array(18)].map((_, z) => o.ts.filter(t => t.z === z).length), z = by.indexOf(Math.max(...by)); return `<tr><td class="l stk">${qlink(o)}</td><td>${o.n}</td><td>${o.c} (${pc(o.c, o.n)})</td><td>${F.n0(o.y)}</td><td>${f1(o.y / o.n)}</td><td>${f1(F.avg(o.ts.map(t => t.air)))}</td><td>${o.td}</td><td>${o.i}</td><td class="l">${o.n < 5 ? '–' : `<button class="linkbtn" data-tz="${z}">${zname(z)}</button>`}</td></tr>`; }).join('')}</tbody></table><p class="note">Pick one under Quarterback to see the whole page for his passes only.</p></div>`;
}
function everyone(P) {
  const d = page.Y[P.y], [key, label, val, show, full] = P.v, lg = bands(league(d, P.me?.pos, '')), lt = lg.reduce(add), min = P.all ? 300 : Math.ceil((d.wk || 18) * 3), pos = P.me?.pos, least = 5, share = key === 'u';
  const rows = d.r.map(r => named(d.row, r)).filter(o => (o.n >= min && (!pos || o.pos === pos)) || o.id === P.me?.id).map(o => { const l = bands(o.z.map(x => named(d.target, x))), t = l.reduce(add); return { ...o, t, all: val(t, o.n), v: l.map(x => share || x.n >= least ? val(x, o.n) : null), l }; });
  page.sorted(rows, (o, k) => /^b\d$/.test(k) ? o.v[+k[1]] : o[k]);
  const h = page.head;
  if (key === 'h' && P.all) return '<div class="card"><h2>Every receiver</h2><p>On target passes start in 2022. Pick a season, or something else under Show, to see everyone side by side.</p></div>';
  return `<div class="card flush scroll"><h2>Every ${pos ? POS[pos].slice(0, -1) : 'receiver'}, ${P.all ? 'every season since 2009' : P.y}: ${label.toLowerCase()}</h2><table class="tdt"><thead><tr><th>#</th>${h('name', 'Receiver', '', ' class="l stk"')}${h('n', 'Targets')}${h('air', 'Average length', 'How far downfield he was thrown to, caught or not')}${share ? '' : h('all', 'All')}${SHORT.map((s, i) => h('b' + i, s)).join('')}</tr></thead><tbody>${rows.map((o, i) => `<tr${o.id === P.me?.id ? ' class="me"' : ''}><td>${i + 1}</td><td class="l stk"><button class="linkbtn" data-fid="${esc(o.id)}">${F.tmb(o.team, 1)} ${esc(o.name)}</button></td><td>${F.n0(o.n)}</td><td>${f1(o.air)}</td>${share ? '' : `<td><b>${o.all == null ? '–' : show(o.all)}</b></td>`}${o.v.map((v, b) => `<td${v == null ? '' : tint(v - val(lg[b], lt.n), full * (share ? 2 : 1))} data-tip="${of(o.l[b].c, o.l[b].n)} caught">${v == null ? '–' : show(v)}</td>`).join('')}</tr>`).join('')}
    <tr class="tdlg"><td></td><td class="l stk"><b>League</b></td><td></td><td></td>${share ? '' : `<td><b>${show(val(lt, lt.n))}</b></td>`}${lg.map(o => `<td><b>${show(val(o, lt.n))}</b></td>`).join('')}</tr></tbody></table>
    <p class="note">${pos ? `${POS[pos][0].toUpperCase() + POS[pos].slice(1)}` : 'Players'} with at least ${min} targets, anywhere on the field. Color shows how far each one is from the league at that distance, and a dash means fewer than ${least} targets. Tap a name to put him on the field.</p></div>`;
}
function view() {
  const P = pick(), d = page.Y[P.y], lost = q().get('p') && !P.me;
  if (!d) return `<section class="sec"><div class="wrap">${F.empty('No target maps yet', 'They appear after the next data refresh.')}</div></section>`;
  const lg = league(d, P.me?.pos, P.a), me = P.me ? mine(P) : lg, T = me.reduce(add), fig = (v, l, s) => `<div class="fig"><b>${v}</b><span>${l}</span><small>${s}</small></div>`, sel = page.select, span = `${P.when}${P.opp ? `, against ${F.teamName(P.opp)}` : ''}`;
  const opps = [...new Set(P.season.map(t => t.opp))].map(o => [o, F.teamName(o)]).sort((a, b) => a[1].localeCompare(b[1])), qbs = passers(P.season).map(o => [o.id, `${o.name} (${o.n})`]), deep = total(bands(me).slice(3).map(o => o.n));
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#stats">← Stats</a><h1>${P.me ? `${esc(P.me.name)}, target by target` : 'Receiver target map'}</h1><p>${P.me ? 'Where he\'s thrown to, what he catches there, and which quarterbacks find him. Tap a zone to see it all.' : 'Where receivers are thrown to and what they catch there. Pick a receiver, tap a zone on the field, and see how often he\'s targeted there, what he catches, and which quarterbacks find him.'}</p>
    ${K.links('targetmap', P.me?.id, P.me?.page)}<div class="figs">${fig(F.n0(T.n), 'Targets', esc(span))}${fig(pc(T.c, T.n), 'Caught', of(T.c, T.n))}${fig(T.n ? f1(T.y / T.n) : '–', 'Yards a target', `${F.n0(T.y)} yards, ${F.n0(T.td)} touchdowns`)}${fig(pc(deep, T.n), 'Thrown more than 20 yards', of(deep, T.n))}</div></div></section>
  <section class="sec"><div class="wrap"><div class="controls">${page.who('Receiver', d.r.slice(0, 150).map(r => [r[0], r[1]]), P.me)}${sel('y', 'Season', [...P.have.map(y => [y, y]), ['all', P.me ? 'Career' : 'Every season']], P.y)}${P.me ? sel('qb', 'Quarterback', [['', 'Everyone'], ...qbs], P.qb) + sel('o', 'Opponent', [['', 'Every team'], ...opps], P.opp) : ''}</div>
    <div class="controls">${sel('m', 'Show', VIEW.filter(v => v[0] !== 'h' || P.ch && P.me).map(v => [v[0], v[1]]), P.v[0])}${sel('a', 'Ball on', AREA, P.a)}</div><div class="stack">
    ${lost ? '<div class="card"><p>That player doesn\'t have enough targets since 2009 to show, so this is the league average.</p></div>' : ''}
    <div class="card"><h2>${P.me ? `Put ${esc(P.me.name)} on the field` : 'Put a receiver on the field'}</h2><div id="fb">${body()}</div></div>
    ${byDistance(P, me, lg)}${byPasser(P)}${everyone(P)}
    <p class="note">Regular season passes from nflverse play by play since 2009, the first season that names the receiver on every incomplete pass. No spikes, two-point tries, or plays wiped out by a penalty. Drops and on target passes since 2022: FTN Data via nflverse, <a href="https://creativecommons.org/licenses/by-sa/4.0/" rel="noopener">CC BY-SA 4.0</a>. <a href="/how-it-works/#team-and-game-charts">How it works</a>.</p></div></div></section>`;
}
document.addEventListener('click', e => { const z = page.here() && e.target.closest('[data-tz]'); if (z) { page.repaint({ z: z.dataset.tz }, body); if (!z.closest('#fb')) document.getElementById('ff').scrollIntoView({ block: 'center', behavior: 'smooth' }); } });
document.addEventListener('keydown', e => {
  if (e.target.id !== 'ff' || !page.here()) return;
  const up = geo().up, m = { ArrowRight: up ? [0, 1] : [1, 0], ArrowLeft: up ? [0, -1] : [-1, 0], ArrowUp: up ? [1, 0] : [0, -1], ArrowDown: up ? [-1, 0] : [0, 1] }[e.key]; if (!m) return;
  e.preventDefault(); const P = pick(), z = zoneOf(P.me ? mine(P) : league(page.Y[P.y], '', P.a)), b = Math.max(0, Math.min(5, (z / 3 | 0) + m[0])), s = Math.max(0, Math.min(2, z % 3 + m[1]));
  page.repaint({ z: b * 3 + s }, body);
});
K.cards(['WR', 'TE'], id => page.card(id, (ts, when) => { const b = bands([...Array(18)].map((_, z) => tally(ts.filter(t => t.z === z)))), top = passers(ts)[0];
  return `<div class="tdsplits">${b.map((o, i) => stat(B[i], pc(o.n, ts.length), o.n ? `caught ${of(o.c, o.n)}` : 'no targets')).join('')}</div><p class="note">Share of his targets by distance downfield, ${when}.${top ? ` Most came from ${esc(top.name)} (${top.n}).` : ''}</p>`; }));
F.search.push(x => /target|receiv(er|ing) (map|zone|chart|route)|route (tree|chart)|catch (rate|zone|map)|\bdrops?\b|who throws to/.test(x) ? [{ href: '#targetmap', l: 'Receiver target map', s: 'Tap a zone to see how often a receiver is thrown to there and who finds him' }] : []);
}
