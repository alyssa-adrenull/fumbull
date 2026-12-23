/* Matchup field (#matchup): a quarterback against a defense. The 18 throwing zones light up where he's better than the league and the defense allows
   more than the league, and turn orange where both go the other way.
   ?p=<id> the quarterback (none is the league average), ?d=<team> the defense, ?y= his season, ?dy= the defense's season (his unless it's set),
   ?m= what's shown, and ?z= the open zone. With neither picked, the week's first game still to play. Also a button on quarterback pages and game previews.
   Data: data/passing/ from scripts/build_passing.py: q/<id>.json for his throws, def/<year>.json for the defenses, and def/league.json. */
{
const F = window.Fumbull, { esc, f1, n0 } = F, q = F.hashQ, K = F.field, { total, named, add, of, P1, stat, tint, WIDE } = K, { DIST, EDGE, geo, put, box, line, marks, bands, arrow, name: zname } = K.zones;
// each view: its column in ZONE, how a throw counts toward it, how it's shown, how far from the league counts as an edge, and the full color
const VIEW = [['c', 'Completion rate', t => +(t.r === 'C'), P1, 0.03, 0.1], ['y', 'Yards a throw', t => t.yds, f1, 0.4, 1.5], ['s', 'Success rate', t => t.s, P1, 0.03, 0.1]];
const TOPS = [-1, 10, 20, 30, 40], Z18 = [...Array(18)].map((_, i) => i), zero = () => ({ n: 0, c: 0, s: 0, y: 0, td: 0, i: 0 });
/* A zone lights up from what happened there: each side's gap to the league with EVEN average throws mixed in, past the view's edge, on at least LEAST throws
   (his, theirs). Tested on 2016 to 2026, week 6 on, using earlier weeks only: passes into lit zones were completed 2 points more often than average (0.4 more yards),
   and into orange ones 3 points less often. So the expected number is steadier. It starts at the league's rate and adds each side's gap over the whole field, then
   by distance, then in the zone, each pulled toward even by that many throws (PULL), with older seasons counting less (FADE a season). That beat every version that
   leaned harder on the zone: a defense's soft zone one week mostly isn't there the next, while how good it is overall carries over. */
const EVEN = 10, LEAST = [8, 10], PULL = { q: [150, 1000, 500], d: [1000, 2000, 2000] }, FADE = { q: 0.7, d: 0.4 }, BACKTO = 2;
const unpack = (s, y) => K.unpack(s, 14, (n, c) => { const air = n(6, 2) - 40, fl = n(12); return { y, z: TOPS.filter(t => air > t).length * 3 + +c[8], r: c[9], yds: n(10, 2) - 40, s: fl & 1, td: fl >> 1 & 1 }; });
const DEF = {}; let LG = null;
const loadLG = () => page.once('lg', () => F.getJSON('passing/def/league.json').then(d => { LG = d ? Object.fromEntries(Object.entries(d.s).map(([y, r]) => [y, r.map(x => named(d.zone, x))])) : {}; }));
const loadD = y => page.once('d' + y, () => F.getJSON(`passing/def/${y}.json`).then(d => { DEF[y] = d ? Object.fromEntries(Object.entries(d.t).map(([t, r]) => [t, r.map(x => named(d.zone, x))])) : {}; }));

// ---------- who's playing ----------
const upcoming = () => { const w = F.curWk(); return F.allGames().filter(g => g.wk === w && g.res == null).sort((a, b) => (a.ko || a.date).localeCompare(b.ko || b.date)); };
const starter = team => F.D.players.filter(p => p.pos === 'QB' && p.team === team && p.wk.length && !F.injState(p)?.cls?.includes('out')) // the last one to start who isn't ruled out
  .map(p => { const w = p.wk.filter(x => x.att >= 10).pop() || p.wk[p.wk.length - 1]; return { p, at: w.wk * 100 + (w.att || 0) }; }).sort((a, b) => b.at - a.at)[0]?.p;
const nextOpp = team => F.D.T[team]?.games.find(g => g.res == null)?.opp;
const href = (id, d) => `#matchup?p=${esc(id)}&d=${esc(d)}`;
const page = K.page({ id: 'matchup', dir: 'passing', sub: 'q', title: 'Matchup field', first: 'e', pos: ['QB'], since: 2006, unpack, view, reset: { p: ['z'], y: ['dy', 'z'] }, need });
function need() {
  if (!LG) return loadLG().then(need);
  const p = q().get('p');
  if (!p && !q().get('d')) { // nobody picked: the next game with a quarterback to show, or the league against its first team in the offseason
    const g = upcoming().flatMap(x => [[x.awayT, x.homeT], [x.homeT, x.awayT]]).find(x => starter(x[0]));
    history.replaceState(null, '', F.hashWith('matchup', g ? { p: starter(g[0]).id, d: g[1] } : { d: F.D.teams[0].id }));
    return need();
  }
  if (p && /^[\w-]+$/.test(p) && page.ME[p] === undefined) return page.loadP(p).then(need);
  const P = who(), want = [...[0, 1, 2].slice(0, BACKTO + 1).map(k => P.dy - k).filter(y => LG[y] && !DEF[y]).map(loadD), ...(page.Y[P.y] === undefined ? [page.loadY(P.y)] : [])];
  return want.length ? Promise.all(want) : null;
}
const years = () => Object.keys(LG).map(Number).sort((a, b) => b - a);
const who = () => { const me = page.ME[q().get('p')] || null, have = me ? me.years : years(), y = have.includes(+q().get('y')) ? +q().get('y') : have[0]; return { me, have, y, dy: LG[q().get('dy')] ? +q().get('dy') : y }; };
function pick() {
  const P = who(), T = DEF[P.dy] || {}, last = P.me?.t.filter(t => t.y === P.y).pop(), want = q().get('d');
  const d = T[want] ? want : [P.me && P.y === F.D.meta.season && nextOpp(last?.tm), last?.opp, Object.keys(T)[0]].find(t => T[t]);
  return { ...P, d, T, v: VIEW.find(v => v[0] === q().get('m')) || VIEW[0], name: P.me ? P.me.name : 'League average', dname: 'the ' + F.nick(d), cross: P.y !== P.dy };
}

// ---------- the numbers ----------
const rate = (o, k) => o.n ? o[k] / o.n : null;
const tally = ts => { const o = Z18.map(zero); for (const t of ts) { const z = o[t.z]; z.n++; z.c += t.r === 'C'; z.s += t.s; z.y += t.yds; z.td += t.td; z.i += t.r === 'I'; } return o; };
function gaps(n, s, [k0, k1, k2]) { // throws and the total above the league in each zone -> how far above it to expect: overall, then by distance, then by zone
  const a = total(s) / (total(n) + k0), sum = (v, z) => { const b = z - z % 3; return v[b] + v[b + 1] + v[b + 2]; }, s1 = s.map((x, z) => x - a * n[z]), b = Z18.map(z => sum(s1, z) / (sum(n, z) + k1));
  return Z18.map(z => a + b[z] + (s1[z] - b[z] * n[z]) / (n[z] + k2));
}
function qbGaps(P, [k, , f]) {
  const n = Array(18).fill(0), s = Array(18).fill(0);
  for (const t of P.me ? P.me.t : []) if (t.y <= P.y) { const w = FADE.q ** (P.y - t.y); n[t.z] += w; s[t.z] += w * (f(t) - rate(LG[t.y][t.z], k)); }
  return gaps(n, s, PULL.q);
}
function defGaps(P, d, [k]) {
  const n = Array(18).fill(0), s = Array(18).fill(0);
  for (let i = 0; i <= BACKTO; i++) (DEF[P.dy - i]?.[d] || []).forEach((o, z) => { const w = FADE.d ** i; n[z] += w * o.n; s[z] += w * (o[k] - o.n * rate(LG[P.dy - i][z], k)); });
  return gaps(n, s, PULL.d);
}
function solve(P) { // everything the page shows, for one view
  const [k, , , , edge] = P.v, la = LG[P.y], lb = LG[P.dy], me = P.me ? tally(P.me.t.filter(t => t.y === P.y)) : la, them = P.T[P.d], N = total(me.map(o => o.n)), LN = total(la.map(o => o.n));
  const use = me.map((o, z) => P.me ? (o.n + 30 * la[z].n / LN) / (N + 30) : o.n / LN), qg = qbGaps(P, P.v), dg = defGaps(P, P.d, P.v), cap = x => k === 'y' ? Math.max(0, x) : Math.min(1, Math.max(0, x));
  const near = (o, l, least) => o.n < least ? 0 : (o[k] - o.n * rate(l, k)) / (o.n + EVEN);
  const zs = Z18.map(z => { const l = (rate(la[z], k) + rate(lb[z], k)) / 2, a = P.me ? near(me[z], la[z], LEAST[0]) : 0, b = near(them[z], lb[z], LEAST[1]), up = (!P.me || a > edge) && b > edge, down = (!P.me || a < -edge) && b < -edge;
    return { z, me: me[z], them: them[z], l, la: rate(la[z], k), lb: rate(lb[z], k), a, b, lit: up ? 1 : down ? -1 : 0, own: cap(l + qg[z]), e: cap(l + qg[z] + dg[z]), u: use[z] }; });
  const over = f => total(zs.map(o => o.u * f(o)));
  return { zs, e: over(o => o.e), own: over(o => o.own), l: over(o => o.l), dg: total(zs.map(o => o.u * dg[o.z])), lit: zs.filter(o => o.lit > 0).sort((a, b) => b.a + b.b - a.a - a.b), dim: zs.filter(o => o.lit < 0).sort((a, b) => a.a + a.b - b.a - b.b) };
}
const zoneOf = S => { const z = q().get('z'); return z !== null && z !== '' && +z >= 0 && +z < 18 ? Math.floor(+z) : (S.lit[0] || S.zs.reduce((a, o) => o.u > a.u ? o : a)).z; };
const show = (P, o) => o.n ? P.v[3](rate(o, P.v[0])) : '–';
const cnt = (P, o) => P.v[0] === 'y' ? `${n0(o.y)} yards on ${n0(o.n)}` : of(o[P.v[0]], o.n);

// ---------- the field ----------
function field(P, S, sel) {
  const g = geo(), [, , , fmt, edge] = P.v, texts = [];
  const zones = [...S.zs].sort((a, b) => (a.z === sel) - (b.z === sel)).map(o => {
    const [s0, s1] = EDGE[o.z / 3 | 0], x0 = o.z % 3 * WIDE / 3, [tx, ty] = put(g, (s0 + s1) / 2, x0 + WIDE / 6), thin = o.z < 3 && g.up, tight = o.z < 3 || g.up, two = !thin, sh = x => x.n < 5 ? '–' : show(P, x);
    texts.push(`<text x="${tx.toFixed(1)}" y="${(ty + (two ? 0 : 5)).toFixed(1)}" text-anchor="middle">${fmt(o.e)}</text>${two ? `<text class="yn${o.lit ? ' in' : ''}" x="${tx.toFixed(1)}" y="${(ty + 16).toFixed(1)}" text-anchor="middle">${P.me ? `${tight ? '' : 'he '}${sh(o.me)} · ${tight ? '' : 'they '}${sh(o.them)}` : `they ${sh(o.them)}`}</text>` : ''}`);
    const tip = `${zname(o.z)}: ${P.me ? `${P.name} ${show(P, o.me)} (${cnt(P, o.me)}), ` : ''}${P.dname} allowed ${show(P, o.them)} (${cnt(P, o.them)}). Expect ${fmt(o.e)}.`;
    const heat = o.lit ? Math.round(24 + 22 * Math.min(1, (Math.abs(o.a) + Math.abs(o.b)) / (edge * 7))) : 0;
    return `<g class="pz${o.lit > 0 ? ' lit' : o.lit < 0 ? ' dim' : ''}${o.z === sel ? ' on' : ''}" data-mz="${o.z}" data-tip="${esc(tip)}"><rect ${box(g, s0, s1, x0, x0 + WIDE / 3)} fill="color-mix(in srgb, var(${o.lit < 0 ? '--c1' : '--c0'}) ${heat}%, var(--card))"${o.lit ? '' : ' fill-opacity=".5"'}/></g>`;
  }).join('');
  const [px, py] = put(g, -7, WIDE / 2), lit = S.lit.length ? `Lit zones: ${S.lit.map(o => zname(o.z)).join('; ')}.` : 'No zone is lit.';
  return `<svg class="pf" id="ff" viewBox="0 0 ${g.W} ${g.H}" tabindex="0" role="application" aria-label="${esc(`Throwing zones for ${P.name} against ${P.dname} defense. ${lit} ${zname(sel)} is open. Arrow keys change the zone, and the table below has every number.`)}"><rect class="turf" width="${g.W}" height="${g.H}"/>${zones}${marks(g)}${line(g, 0, 'los')}
    <g class="pq rn"><circle class="dot" cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="9"/><text x="${(g.up ? px : 52).toFixed(1)}" y="${(py + (g.up ? 23 : 25)).toFixed(1)}" text-anchor="middle">${esc(P.me ? K.last(P.name) : 'QB')}</text></g>${texts.join('')}</svg>`;
}
function detail(P, S, z) {
  const o = S.zs[z], [k, label, , fmt, ed] = P.v, low = label.toLowerCase(), d = esc(P.dname), D = d[0].toUpperCase() + d.slice(1), all = Object.values(P.T).map(t => t[z]).filter(x => x.n >= LEAST[1]).map(x => rate(x, k));
  const rank = o.them.n >= LEAST[1] ? 1 + all.filter(v => v > rate(o.them, k)).length : 0, half = rank > all.length / 2, place = rank ? `${F.ord(half ? all.length + 1 - rank : rank)} ${half ? 'lowest' : 'highest'} of ${all.length}` : '';
  const was = P.me ? P.me.t.filter(t => t.opp === P.d && t.z === z) : [], thin = o.them.n < LEAST[1] || P.me && o.me.n < LEAST[0];
  const say = thin ? 'Too few throws here to call it either way.' : !P.me ? o.lit > 0 ? `A soft spot: ${d} allow more here than most defenses.` : o.lit < 0 ? `A strong spot: ${d} allow less here than most defenses.` : `${D} are close to the league here.`
    : o.lit > 0 ? `Lit: he's better than the league here, and ${d} allow more than most.${o.e <= o.l + P.v[4] / 3 ? ` But the expected number stays close to the league's, because ${S.dg < 0 ? `${d} are good against the pass overall` : 'one side\'s record outside this zone is weaker'}.` : ''}` : o.lit < 0 ? `Stay away: he's below the league here, and ${d} allow less than most.`
    : o.a > ed && o.b < -ed ? `Strength against strength: he's better than the league here, but ${d} are too.` : o.a < -ed && o.b > ed ? `${D} can be thrown on here, but it isn't one of his better spots.`
    : Math.abs(o.a) > ed ? `He's ${o.a > 0 ? 'better than' : 'below'} the league here, and ${d} are about average.` : Math.abs(o.b) > ed ? `He's about average here, and ${d} allow ${o.b > 0 ? 'more' : 'less'} than most.` : 'Both sides are close to the league here.';
  return `<h3>${zname(z)}</h3><p>${say}</p><div class="tdsplits">${stat('Expected here', fmt(o.e), `${low}, league ${fmt(o.l)}`)}${P.me ? stat(esc(K.last(P.name)), show(P, o.me), `${cnt(P, o.me)}, league ${fmt(o.la)}`) : ''}${stat(`${D} allowed`, show(P, o.them), `${cnt(P, o.them)}, league ${fmt(o.lb)}`)}${place ? stat('Among defenses', place.split(' ')[0], place.split(' ').slice(1).join(' ')) : ''}${P.me ? stat('He throws here', P1(rate({ n: total(S.zs.map(x => x.me.n)), x: o.me.n }, 'x')), `of his passes in ${P.y}`) : ''}${stat('Touchdowns and picks', P.me ? `${o.me.td} and ${o.me.i}` : `${o.them.td} and ${o.them.i}`, P.me ? `his. ${D} allowed ${o.them.td} and took ${o.them.i}` : `${d} allowed and took`)}</div>
    ${P.me ? `<p class="small mute">${was.length ? `He's ${was.filter(t => t.r === 'C').length} of ${was.length} for ${n0(total(was.map(t => t.yds)))} yards to this zone against ${d} in his career.` : `He has no throws to this zone against ${d} in his career.`}</p>` : ''}`;
}
function body() {
  const P = pick(), S = solve(P), z = zoneOf(S), [k, label, , fmt] = P.v, low = label.toLowerCase(), used = S.zs.filter(o => o.u >= 0.02), fav = S.zs.reduce((a, o) => o.u > a.u ? o : a), best = S.lit[0] || used.reduce((a, o) => o.e - o.l > a.e - a.l ? o : a);
  const go = (o, l, v) => `<button class="pgo${o.z === z ? ' on' : ''}" data-mz="${o.z}"><span>${l}</span><b>${zname(o.z)}</b><small>${v}</small></button>`;
  const both = o => `${P.me ? `he has ${show(P, o.me)}, ` : ''}they allow ${show(P, o.them)}, league ${fmt(o.l)}`, key = (c, l) => `<li><i class="${c}"></i>${l}</li>`;
  return `${field(P, S, z)}<ul class="pkey mkey">${key('k1', P.me ? 'He\'s strong and they\'re weak' : 'They\'re weak')}${key('k0', 'No clear edge')}${key('k2', P.me ? 'He\'s weak and they\'re strong' : 'They\'re strong')}</ul>
    <p class="small mute">The big number is the ${low} to expect. Under it is ${P.me ? `his ${low} in ${P.y}, then what ${esc(P.dname)} allowed${P.cross ? ` in ${P.dy}` : ''}` : `what ${esc(P.dname)} allowed in ${P.dy}`}. A dash means fewer than 5 throws. Left and right are the quarterback's.${S.lit.length ? '' : ' No zone lights up in this matchup.'} Tap a zone for more.</p>
    <div class="pgos">${go(best, S.lit.length ? 'Best spot to attack' : 'Best chance', S.lit.length ? both(best) : `expect ${fmt(best.e)}, league ${fmt(best.l)}`)}${S.dim.length ? go(S.dim[0], 'Stay away', both(S.dim[0])) : ''}${go(fav, P.me ? 'His favorite spot' : 'Thrown to most', `${P1(fav.u)} of passes, expect ${fmt(fav.e)}`)}</div>
    <div class="pdet" aria-live="polite">${detail(P, S, z)}</div>
    <details class="pall"><summary>Every zone as a table</summary><div class="scroll nocp"><table><thead><tr><th class="l">Zone</th>${P.me ? '<th>His throws</th><th>His rate</th>' : ''}<th>Throws faced</th><th>They allowed</th><th>League</th><th>Expected</th><th class="l">Edge</th></tr></thead><tbody>${S.zs.map(o => `<tr><td class="l">${zname(o.z)}</td>${P.me ? `<td>${o.me.n}</td><td>${show(P, o.me)}</td>` : ''}<td>${o.them.n}</td><td>${show(P, o.them)}</td><td>${fmt(o.l)}</td><td><b>${fmt(o.e)}</b></td><td class="l">${o.lit > 0 ? 'Quarterback' : o.lit < 0 ? 'Defense' : '–'}</td></tr>`).join('')}</tbody></table></div></details>`;
}

// ---------- tables ----------
function byDistance(P, S) {
  const [k, label, , fmt, , full] = P.v, m = bands(S.zs.map(o => o.me)), t = bands(S.zs.map(o => o.them)), l = bands(LG[P.y]), l2 = bands(LG[P.dy]), n = total(m.map(o => o.n)), cell = (o, g) => `<td${o.n >= 10 ? tint(rate(o, k) - rate(g, k), full) : ''}>${show(P, o)}</td><td class="mute">${show(P, g)}</td>`;
  const ex = b => { const r = S.zs.slice(b * 3, b * 3 + 3); return total(r.map(o => o.u * o.e)) / total(r.map(o => o.u)); };
  const row = (h, o, g, a, g2, e, b) => `<tr${b ? ' class="tdlg"' : ''}><td class="l stk">${b ? `<b>${h}</b>` : h}</td>${P.me ? `<td>${n0(o.n)}</td><td>${P1(o.n / n)}</td>${cell(o, g)}` : ''}<td>${n0(a.n)}</td>${cell(a, g2)}<td><b>${fmt(e)}</b></td></tr>`;
  return `<div class="card flush scroll"><h2>${label} by distance</h2><table class="tdt"><thead><tr><th class="l stk">Throw length</th>${P.me ? '<th>Throws</th><th>Share</th><th>He has</th><th>League</th>' : ''}<th>Throws faced</th><th>They allow</th><th>League</th><th>Expected</th></tr></thead><tbody>${DIST.map((h, b) => row(h, m[b], l[b], t[b], l2[b], ex(b))).join('')}${row('All throws', m.reduce(add), l.reduce(add), t.reduce(add), l2.reduce(add), S.e, 1)}</tbody></table>
    <p class="note">${P.me ? `${esc(P.name)} in ${P.y}, and ${esc(P.dname)} on defense in ${P.dy}. ` : ''}Length is how far past the line of scrimmage the ball was thrown. Teal is good for the offense, orange for the defense.</p></div>`;
}
function everyDefense(P, S) {
  const V = VIEW.map(v => [v, qbGaps(P, v)]), rows = Object.keys(P.T).map(d => {
    const o = { d, name: F.teamName(d) }; V.forEach(([v, g]) => { const x = defGaps(P, d, v); o['e' + v[0]] = total(S.zs.map(z => z.u * ((rate(LG[P.y][z.z], v[0]) + rate(LG[P.dy][z.z], v[0])) / 2 + g[z.z] + x[z.z]))); });
    const s = solve({ ...P, d }); return { ...o, e: o['e' + P.v[0]], lit: s.lit.length, dim: s.dim.length, best: s.lit[0]?.z };
  });
  page.sorted(rows, (o, k) => o[k]);
  const h = page.head, avgs = Object.fromEntries(VIEW.map(v => [v[0], F.avg(rows.map(o => o['e' + v[0]]))])), next = P.me && P.y === F.D.meta.season && nextOpp(P.me.t.filter(t => t.y === P.y).pop()?.tm);
  return `<div class="card flush scroll"><h2>${P.me ? `${esc(P.name)} against every defense` : 'Every defense'}, ${P.dy}</h2><table class="tdt"><thead><tr><th>#</th>${h('name', 'Defense', '', ' class="l stk"')}${VIEW.map(v => h(v[0] === P.v[0] ? 'e' : 'e' + v[0], v[1], 'What to expect over all his throws')).join('')}${h('lit', 'Lit zones')}${h('dim', 'Orange zones')}<th class="l">Best spot</th></tr></thead><tbody>${rows.map((o, i) => `<tr${o.d === P.d ? ' class="me"' : ''}><td>${i + 1}</td><td class="l stk"><button class="linkbtn" data-mdef="${esc(o.d)}">${F.tmb(o.d)}${esc(o.name)}</button>${o.d === next ? ' <span class="pill">Next</span>' : ''}</td>${VIEW.map(v => `<td${tint(o['e' + v[0]] - avgs[v[0]], v[5] / 3)}>${v[0] === 'y' ? o.ey.toFixed(2) : (o['e' + v[0]] * 100).toFixed(1) + '%'}</td>`).join('')}<td>${o.lit}</td><td>${o.dim}</td><td class="l">${o.best == null ? '–' : `<button class="linkbtn" data-mdef="${esc(o.d)}" data-mz="${o.best}">${zname(o.best)}</button>`}</td></tr>`).join('')}</tbody></table>
    <p class="note">What to expect if ${P.me ? 'he' : 'an average quarterback'} faced each one and threw to ${P.me ? 'his' : 'the'} usual spots. The gaps are small on purpose: over a few games a defense's numbers are mostly luck. Lit and orange zones are for ${P.v[1].toLowerCase()}. Tap a team to put it on the field.</p></div>`;
}
function gameSelect(P) {
  const gs = upcoming(); if (!gs.length) return '';
  const opt = (t, d) => { const p = starter(t); return p ? `<option value="${esc(p.id)}|${esc(d)}"${p.id === P.me?.id && d === P.d && P.y === F.D.meta.season && !P.cross ? ' selected' : ''}>${esc(p.name)} vs. ${esc(F.nick(d))}</option>` : ''; };
  return `<label class="small">This week's games <select data-mgame><option value="">Pick a matchup</option>${gs.map(g => `<optgroup label="${esc(`${F.nick(g.awayT)} at ${F.nick(g.homeT)}, ${F.dateTxt(g.date)}`)}">${opt(g.awayT, g.homeT)}${opt(g.homeT, g.awayT)}</optgroup>`).join('')}</select></label>`;
}
function view() {
  const P = pick(), lost = q().get('p') && !P.me;
  if (!P.d || !LG[P.y]) return `<section class="sec"><div class="wrap">${F.empty('No matchups yet', 'They appear after the next data refresh.')}</div></section>`;
  const S = solve(P), [, label, , fmt] = P.v, sel = page.select, fig = (v, l, s) => `<div class="fig"><b>${v}</b><span>${l}</span><small>${s}</small></div>`, d = esc(P.dname), diff = S.e - S.own, up = P.v[0] === 'y' ? F.sgn(+diff.toFixed(1), 1) + ' yards' : F.sgn(+(diff * 100).toFixed(1), 1) + ' points';
  const list = (page.Y[P.y]?.q || []).slice(0, 80).map(r => [r[0], r[1]]).sort((a, b) => a[1].localeCompare(b[1])), teams = Object.keys(P.T).map(t => [t, F.teamName(t)]).sort((a, b) => a[1].localeCompare(b[1]));
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#stats">← Stats</a><h1>${P.me ? esc(P.name) : 'Any quarterback'} vs. ${d} defense</h1><p>${P.me ? 'Zones light up where he\'s better than the league and the defense gives up more than most.' : 'Zones light up where this defense gives up more than most. Pick a quarterback to see where he can take advantage.'}</p>
    ${K.links('matchup', P.me?.id, P.me?.page)}<div class="figs">${fig(fmt(S.e), `Expected ${label.toLowerCase()}`, `league average ${fmt(S.l)}`)}${P.me ? fig(fmt(S.own), 'Against an average defense', `this one changes it by ${up}`) : ''}${fig(S.lit.length, S.lit.length === 1 ? 'Zone lit up' : 'Zones lit up', S.lit.length ? zname(S.lit[0].z) + (S.lit.length > 1 ? ' is the brightest' : '') : 'no clear spot to attack')}${fig(S.dim.length, S.dim.length === 1 ? 'Zone to stay away from' : 'Zones to stay away from', S.dim.length ? zname(S.dim[0].z) + (S.dim.length > 1 ? ' is the toughest' : '') : 'nothing clearly closed off')}</div></div></section>
  <section class="sec"><div class="wrap"><div class="controls">${gameSelect(P)}${page.who('Quarterback', list, P.me)}${sel('d', 'Defense', teams, P.d)}</div>
    <div class="controls">${sel('m', 'Show', VIEW.map(v => [v[0], v[1]]), P.v[0])}${sel('y', 'Quarterback\'s season', P.have.map(y => [y, y]), P.y)}${sel('dy', 'Defense\'s season', years().map(y => [y, y]), P.dy)}</div><div class="stack">
    ${lost ? '<div class="card"><p>That player doesn\'t have enough throws since 2006 to show, so this is the league average.</p></div>' : ''}
    <div class="card"><h2>${P.me ? `Where ${esc(P.name)} can attack ${d}` : `Where to attack ${d}`}</h2><div id="fb">${body()}</div></div>
    ${byDistance(P, S)}${everyDefense(P, S)}
    <p class="note">Regular season passes from nflverse play by play since 2006, when throw length starts. No sacks, scrambles, spikes, two-point tries, or plays wiped out by a penalty. A lit zone is a hint, not a promise: in past seasons, passes into lit zones were completed about 2 points more often than average. It doesn't know about injuries, or who's covering whom. <a href="/how-it-works/#team-and-game-charts">How it works</a>.</p></div></div></section>`;
}
document.addEventListener('click', e => {
  if (!page.here()) return;
  const t = e.target.closest('[data-mdef]'), z = e.target.closest('[data-mz]');
  if (t) { page.go({ d: t.dataset.mdef, z: t.dataset.mz || '' }); document.getElementById('ff')?.scrollIntoView({ block: 'center', behavior: 'smooth' }); } else if (z) page.repaint({ z: z.dataset.mz }, body);
});
document.addEventListener('change', e => { if (e.target.dataset?.mgame == null || !e.target.value) return; const [p, d] = e.target.value.split('|'); page.go({ p, d, y: '', dy: '', z: '' }); });
document.addEventListener('keydown', e => { if (e.target.id !== 'ff' || !page.here()) return; const z = arrow(e.key, zoneOf(solve(pick()))); if (z != null) { e.preventDefault(); page.repaint({ z }, body); } });
// the button on quarterback pages, and one for each side of a game preview (preview.js)
(F.slots.playerActs ||= []).push(p => { const d = p.pos === 'QB' && F.D.P[p.id] && nextOpp(p.team); return d ? `<a class="btn" href="${href(p.id, d)}">Matchup field vs. ${esc(F.nick(d))}</a>` : ''; });
F.matchupBtn = (team, d) => { const p = starter(team); return p ? `<a class="btn mt" href="${href(p.id, d)}">${esc(p.name)} on the matchup field</a>` : ''; };
F.search.push(x => /match.?up (field|map|zone)|(qb|quarterback)s? (vs|against|versus)|attack|weak (spot|zone)|soft spot|beat the defense|defense (zone|map|by distance)/.test(x) ? [{ href: '#matchup', l: 'Matchup field', s: 'Pick a quarterback and a defense, and see where he can attack' }] : []);
}
