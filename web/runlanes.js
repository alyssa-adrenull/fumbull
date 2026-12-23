/* Run lanes (#runlanes): put a runner behind the line and tap a gap to see how his runs there end up, next to the league.
   ?p=<id> the runner, ?y=<year|all> the season, ?o=<team> one opponent, ?d= down, ?t= yards to go, ?a= part of the field, ?g= the open gap,
   and ?m= what the field and the last table show. Also a card on running back pages. Data: data/runlanes/ from scripts/build_onfield.py. */
{
const F = window.Fumbull, { esc, f1 } = F, q = F.hashQ, K = F.field, { total, named, add, pc, of, P1, small, stat, tint, DOWN } = K;
const GAP = ['Left end', 'Left tackle', 'Left guard', 'Middle', 'Right guard', 'Right tackle', 'Right end'], LINE = ['', 'LT', 'LG', 'C', 'RG', 'RT', ''], TOP = 20;
const DN = [['', 'Every down'], [1, '1st down'], [2, '2nd down'], [3, '3rd and 4th down']], TG = [['', 'Any distance'], [1, '1 or 2 to go'], [2, '3 to 6 to go'], [3, '7 or more to go']];
const AREA = [['', 'Whole field'], ['own', 'Their own half'], ['mid', 'Midfield to the 20'], ['red', 'Inside the 20'], ['goal', 'Inside the 5']];
// what the field can show: key, name, the value from a gap's counts, how it reads, and how far from the league is full color
const VIEW = [['y', 'Yards a run', o => o.n ? o.y / o.n : null, f1, 2], ['s', 'Success rate', o => o.n ? o.s / o.n : null, P1, 0.15], ['b', 'Runs of 10 or more yards', o => o.n ? o.g10 / o.n : null, P1, 0.1],
  ['lo', 'Stopped for no gain or a loss', o => o.n ? o.lo / o.n : null, P1, -0.12], ['u', 'Share of runs', (o, all) => all ? o.n / all : null, P1, 0.12]];
const unpack = (s, y) => K.unpack(s, 9, (n, c) => { const fl = n(8); return { y, dn: +c[1], tg: n(2), yl: n(3, 2), ln: +c[5], yds: n(6, 2) - 40, s: fl & 1, td: fl >> 1 & 1, fd: fl >> 2 & 1 }; });
const page = K.page({ id: 'runlanes', dir: 'runlanes', title: 'Run lanes', first: 'n', pos: ['RB', 'FB', 'HB', 'QB', 'WR'], since: 1999, unpack, view, reset: { p: ['o', 'g'], y: ['o'] },
  need: () => { const p = pick(); return page.Y[p.y] === undefined ? page.loadY(p.y) : null; } });

const years = () => F.D.meta && [...Array(F.D.meta.season - 1998)].map((_, i) => F.D.meta.season - i);
const areaOk = (yl, a) => !a || (a === 'own' ? yl > 50 : a === 'mid' ? yl <= 50 && yl > 20 : a === 'red' ? yl <= 20 : yl <= 5), CELL = { own: [0], mid: [1], red: [2, 3], goal: [3] };
const togo = t => t <= 2 ? 1 : t <= 6 ? 2 : 3;
const tally = ts => { const o = { n: ts.length, y: 0, s: 0, lo: 0, g4: 0, g10: 0, g20: 0, td: 0, fd: 0 }; for (const t of ts) { o.y += t.yds; o.s += t.s; o.td += t.td; o.fd += t.fd; o.lo += t.yds <= 0; o.g4 += t.yds >= 4; o.g10 += t.yds >= 10; o.g20 += t.yds >= 20; } return o; };
function pick() {
  const p = q(), me = page.ME[p.get('p')] || null, y = page.season(me ? me.years : years()), all = y === 'all', set = { d: +p.get('d') || '', t: +p.get('t') || '', a: CELL[p.get('a')] ? p.get('a') : '' };
  const season = me ? me.t.filter(t => all || t.y === y) : [], opp = season.some(t => t.opp === p.get('o')) ? p.get('o') : '';
  const ts = season.filter(t => (!opp || t.opp === opp) && (!set.d || Math.min(t.dn, 3) === set.d) && (!set.t || togo(t.tg) === set.t) && areaOk(t.yl, set.a));
  const v = VIEW.find(x => x[0] === p.get('m')) || VIEW[0];
  return { me, y, all, set, season, opp, ts, v, when: all ? (me ? `${me.years[me.years.length - 1]} to ${me.years[0]}` : `1999 to ${F.D.meta.season}`) : `${y}`, have: me ? me.years : years() };
}
// the league's counts in each gap, with the same down, distance, and part of the field
function league(P) {
  const d = page.Y[P.y], out = GAP.map(() => ({ n: 0, y: 0, s: 0, lo: 0, g4: 0, g10: 0, g20: 0, td: 0, fd: 0 }));
  for (const [c, r] of Object.entries(d?.lg || {})) {
    const g = c / 36 | 0, k = c % 36; if (P.set.d && (k / 12 | 0) + 1 !== P.set.d || P.set.t && (k % 12 / 4 | 0) + 1 !== P.set.t || P.set.a && !CELL[P.set.a].includes(k % 4)) continue;
    out[g] = add(out[g], named(d.run, r));
  }
  return out;
}

// ---------- the field: seven lanes, attacking up. Each yard of a lane is shaded by how many runs got at least that far. ----------
function field(P, me, lg, sel) {
  const ph = small(), W = ph ? 360 : 960, k = ph ? 15 : 17, H = 28 * k, L = W / 7, Y = yd => (TOP + 2 - yd) * k, [, label, val, show] = P.v, nMe = total(me.map(o => o.n)), nLg = total(lg.map(o => o.n)), mine = GAP.map((_, g) => P.ts.filter(t => t.ln === g));
  const reach = (g, yd) => P.me ? (mine[g].length ? mine[g].filter(t => t.yds >= yd || t.td && t.yds >= t.yl).length / mine[g].length : 0) : null;
  const curve = o => { // the league only keeps a few marks (more than 0, 4, 10, and 20 yards), so its shading runs between them
    const at = [[0, 1], [1, 1 - o.lo / o.n], [4, o.g4 / o.n], [10, o.g10 / o.n], [20, o.g20 / o.n]];
    return yd => { for (let i = 1; i < at.length; i++) if (yd <= at[i][0]) { const [a, p] = at[i - 1], [b, r] = at[i]; return p + (r - p) * (yd - a) / (b - a); } return at[4][1]; };
  };
  const lanes = GAP.map((name, g) => {
    const o = me[g], x = g * L, far = P.me ? yd => reach(g, yd) : o.n ? curve(o) : () => 0, v = val(o, nMe), lv = val(lg[g], nLg), avg = o.n ? o.y / o.n : null, lavg = lg[g].n ? lg[g].y / lg[g].n : null;
    const cells = [...Array(TOP)].map((_, i) => `<rect x="${(x + 2).toFixed(1)}" y="${Y(i + 1)}" width="${(L - 4).toFixed(1)}" height="${k - 1}" fill="var(--bar)" opacity="${(0.75 * far(i + 1)).toFixed(3)}"/>`).join('');
    const mark = (a, c) => a == null ? '' : `<line class="${c}" x1="${(x + 5).toFixed(1)}" x2="${(x + L - 5).toFixed(1)}" y1="${Y(a).toFixed(1)}" y2="${Y(a).toFixed(1)}"/>`;
    return `<g class="rl${g === sel ? ' on' : ''}" data-rl="${g}" data-tip="${esc(`${name}: ${o.n ? `${f1(avg)} yards a run on ${F.n0(o.n)}, ${pc(o.s, o.n)} successful` : 'no runs'}${P.me && lavg != null ? `. League ${f1(lavg)} yards, ${pc(lg[g].s, lg[g].n)}` : ''}`)}"><rect class="hit" x="${x.toFixed(1)}" y="1" width="${L.toFixed(1)}" height="${H - 2}"/>${cells}${P.me ? mark(lavg, 'av lv') : ''}${mark(avg, 'av')}
      <text x="${(x + L / 2).toFixed(1)}" y="${Y(TOP) - k * 0.75}" text-anchor="middle">${v == null ? '–' : show(v)}</text>${P.me && lv != null ? `<text class="yn" x="${(x + L / 2).toFixed(1)}" y="${Y(TOP) + 13}" text-anchor="middle">${ph ? 'lg ' : 'league '}${show(lv)}</text>` : ''}
      ${LINE[g] ? `<circle class="ol" cx="${(x + L / 2).toFixed(1)}" cy="${Y(-0.9)}" r="${ph ? 12 : 14}"/><text class="yn" x="${(x + L / 2).toFixed(1)}" y="${Y(-0.9) + 4}" text-anchor="middle">${LINE[g]}</text>` : ''}</g>`;
  }).join('');
  const ln = (yd, c) => `<line class="${c}" x1="0" x2="${W}" y1="${Y(yd)}" y2="${Y(yd)}"/>`, cx = W / 2, cy = Y(-4), tx = (sel + 0.5) * L, side = tx < cx ? 1 : -1;
  return `<svg class="pf" id="ff" viewBox="0 0 ${W} ${H}" tabindex="0" role="application" aria-label="${esc(`Seven run lanes with ${P.me ? P.me.name : 'an average runner'} behind the line. ${GAP[sel]} is open. Left and right arrow keys change the lane, and the table below has every number.`)}">
    <rect class="turf" width="${W}" height="${H}"/>${[5, 10, 15].map(y => ln(y, 'y10')).join('')}${lanes}${[5, 10, 15].map(y => `<text class="yn" x="3" y="${Y(y) - 3}">+${y}</text>`).join('')}${ln(0, 'los')}
    <path class="rt" d="M${cx},${cy} Q${tx.toFixed(1)},${cy} ${tx.toFixed(1)},${Y(-2.1)}"/><g class="pq rn"><circle class="dot" cx="${cx}" cy="${cy}" r="10"/><text x="${cx + side * 16}" y="${cy + 5}" text-anchor="${side > 0 ? 'start' : 'end'}">${esc(P.me ? K.last(P.me.name) : 'Runner')}</text></g></svg>`;
}
function detail(P, me, lg, g) {
  const o = me[g], l = lg[g], n = total(me.map(x => x.n)), ln = total(lg.map(x => x.n)), vs = (a, b) => P.me ? `league ${b}` : a;
  if (!o.n) return `<h3>${GAP[g]}</h3><p>${P.me ? `No runs here (${P.when})${P.set.d || P.set.t || P.set.a || P.opp ? ' with these filters' : ''}.` : 'No runs here with these filters.'}</p>`;
  const long = P.ts.filter(t => t.ln === g).sort((a, b) => b.yds - a.yds).slice(0, 3);
  return `<h3>${GAP[g]}</h3>${K.bar([['No gain or a loss', o.lo / o.n, 'p6'], ['1 to 3 yards', (o.n - o.lo - o.g4) / o.n, 'p4'], ['4 to 9', (o.g4 - o.g10) / o.n, 'p3'], ['10 to 19', (o.g10 - o.g20) / o.n, 'p2'], ['20 or more', o.g20 / o.n, 'p1']])}
    <div class="tdsplits">${stat('Yards a run', f1(o.y / o.n), vs(`${F.n0(o.n)} runs`, f1(l.y / l.n)))}${stat('Success rate', pc(o.s, o.n), vs(of(o.s, o.n), pc(l.s, l.n)))}${stat('10 or more yards', P1(o.g10 / o.n), vs(of(o.g10, o.n), P1(l.g10 / l.n)))}${stat('No gain or a loss', pc(o.lo, o.n), vs(of(o.lo, o.n), pc(l.lo, l.n)))}${stat(P.me ? 'He runs here' : 'Runs here', pc(o.n, n), P.me ? `${of(o.n, n)}, league ${pc(l.n, ln)}` : 'of all runs')}${stat('First downs', F.n0(o.fd), `${F.n0(o.td)} ${o.td === 1 ? 'touchdown' : 'touchdowns'}`)}</div>
    ${long.length ? `<p class="small"><b>Longest here:</b> ${long.map(t => `${t.yds} ${Math.abs(t.yds) === 1 ? 'yard' : 'yards'}${t.td ? ' for a touchdown' : ''} (${t.y}, week ${t.wk}, against the ${esc(F.nick(t.opp))})`).join('; ')}.</p>` : ''}
    ${P.me && o.n < 20 ? `<p class="small mute">Only ${o.n} ${o.n === 1 ? 'run' : 'runs'} here, so one long gain changes these a lot.</p>` : ''}`;
}
const gapOf = (P, me) => { const g = q().get('g'); return g !== null && GAP[+g] && g !== '' ? +g : me.reduce((a, o, i) => o.n > me[a].n ? i : a, 0); };
function body() {
  const P = pick(), lg = league(P), me = P.me ? GAP.map((_, g) => tally(P.ts.filter(t => t.ln === g))) : lg, g = gapOf(P, me), n = total(me.map(o => o.n)), used = me.map((o, i) => ({ ...o, i })).filter(o => o.n >= Math.max(5, n * 0.05));
  const best = f => used.reduce((a, o) => f(o) > f(a) ? o : a, used[0]), go = (o, l, v) => `<button class="pgo${o.i === g ? ' on' : ''}" data-rl="${o.i}"><span>${l}</span><b>${GAP[o.i]}</b><small>${v}</small></button>`;
  const a = used.length && best(o => o.n), b = used.length && best(o => o.y / o.n), c = used.length && best(o => o.g10 / o.n);
  return `${n ? '' : `<p>No runs match these filters${P.me ? ` for ${esc(P.me.name)}` : ''}. Pick a wider situation.</p>`}${field(P, me, lg, g)}
    <p class="small mute">The number on top is ${P.v[1].toLowerCase()}. Darker shading means more of ${P.me ? 'his' : 'the'} runs got at least that far, and the solid line is ${P.me ? 'his average. The dashed line is the league average' : 'the average'}. Tap a lane for more.</p>
    ${used.length ? `<div class="pgos">${go(a, 'Most used', `${pc(a.n, n)} of ${P.me ? 'his ' : ''}runs`)}${go(b, 'Most yards a run', `${f1(b.y / b.n)} yards`)}${go(c, 'Most big runs', `${P1(c.g10 / c.n)} go 10 or more`)}</div>` : ''}
    <div class="pdet" aria-live="polite">${detail(P, me, lg, g)}</div>`;
}

// ---------- tables ----------
function byGap(P, me, lg) {
  const sum = a => a.reduce(add), n = sum(me).n, ln = sum(lg).n, two = (a, b) => `<td>${a}</td>${P.me ? `<td class="mute">${b}</td>` : ''}`, L = P.me ? '<th>League</th>' : '', y = o => o.n ? f1(o.y / o.n) : '–', p = (o, k) => o.n ? P1(o[k] / o.n) : '–';
  const row = (l, o, g, b) => `<tr${b ? ' class="tdlg"' : ''}><td class="l stk">${b ? `<b>${l}</b>` : l}</td><td>${F.n0(o.n)}</td>${two(pc(o.n, n), pc(g.n, ln))}${two(`<b>${y(o)}</b>`, y(g))}${two(pc(o.s, o.n), pc(g.s, g.n))}${two(p(o, 'g10'), p(g, 'g10'))}${two(pc(o.lo, o.n), pc(g.lo, g.n))}<td>${F.n0(o.td)}</td></tr>`;
  return `<div class="card flush scroll"><h2>Every gap</h2><table class="tdt"><thead><tr><th class="l stk">Gap</th><th>Runs</th><th>Share</th>${L}<th>Yards a run</th>${L}<th data-tip="Runs that raised the team's expected points">Success</th>${L}<th>10+ yards</th>${L}<th>No gain or loss</th>${L}<th>TD</th></tr></thead><tbody>${GAP.map((l, i) => row(l, me[i], lg[i])).join('')}${row('All runs', sum(me), sum(lg), 1)}</tbody></table>
    <p class="note">Left and right are from the offense's side. A run at the end goes outside the tackle. The scorer picks the gap from where the ball crossed the line, which isn't always where the play was drawn up.</p></div>`;
}
function everyone(P) {
  const d = page.Y[P.y], [, label, val, show, full] = P.v, lg = GAP.map((_, g) => Object.entries(d.lg).filter(([c]) => (c / 36 | 0) === g).map(([, r]) => named(d.run, r)).reduce(add, {})), lt = lg.reduce(add), min = P.all ? 500 : Math.ceil((d.wk || 18) * 4), least = 5;
  const rows = d.r.map(r => named(d.row, r)).filter(o => o.n >= min || o.id === P.me?.id).map(o => { const l = o.l.map(x => named(d.run, x)); return { ...o, all: val(l.reduce(add), o.n), v: l.map(x => x.n >= least ? val(x, o.n) : null) }; });
  page.sorted(rows, (o, k) => /^g\d$/.test(k) ? o.v[+k[1]] : o[k]);
  const share = P.v[0] === 'u', h = page.head;
  return `<div class="card flush scroll"><h2>Every runner, ${P.all ? 'every season since 1999' : P.y}: ${label.toLowerCase()}</h2><table class="tdt"><thead><tr><th>#</th>${h('name', 'Runner', '', ' class="l stk"')}${h('n', 'Runs')}${share ? '' : h('all', 'All')}${GAP.map((g, i) => h('g' + i, g)).join('')}${h('lg', 'Longest')}</tr></thead><tbody>${rows.map((o, i) => `<tr${o.id === P.me?.id ? ' class="me"' : ''}><td>${i + 1}</td><td class="l stk"><button class="linkbtn" data-fid="${esc(o.id)}">${F.tmb(o.team, 1)} ${esc(o.name)}</button></td><td>${F.n0(o.n)}</td>${share ? '' : `<td><b>${show(o.all)}</b></td>`}${o.v.map((v, g) => `<td${v == null ? '' : tint((v - val(lg[g], lt.n)) * Math.sign(full), Math.abs(full))} data-tip="${o.l[g][0]} ${o.l[g][0] === 1 ? 'run' : 'runs'}">${v == null ? '–' : show(v)}</td>`).join('')}<td>${o.lg}</td></tr>`).join('')}
    <tr class="tdlg"><td></td><td class="l stk"><b>League</b></td><td></td>${share ? '' : `<td><b>${show(val(lt, lt.n))}</b></td>`}${lg.map(o => `<td><b>${show(val(o, lt.n))}</b></td>`).join('')}<td></td></tr></tbody></table>
    <p class="note">Runners with at least ${min} runs, in every situation. ${share ? 'Teal means more often than the league, and orange less often' : 'Teal is better than the league in that gap, and orange is worse'}. A dash means fewer than ${least} runs. Tap a name to put him on the field.</p></div>`;
}
function view() {
  const P = pick(), d = page.Y[P.y], lost = q().get('p') && !P.me;
  if (!d) return `<section class="sec"><div class="wrap">${F.empty('No run lanes yet', 'They appear after the next data refresh.')}</div></section>`;
  const lg = league(P), me = P.me ? GAP.map((_, g) => tally(P.ts.filter(t => t.ln === g))) : lg, T = me.reduce(add), fig = (v, l, s) => `<div class="fig"><b>${v}</b><span>${l}</span><small>${s}</small></div>`, sel = page.select;
  const opps = [...new Set(P.season.map(t => t.opp))].map(o => [o, F.teamName(o)]).sort((a, b) => a[1].localeCompare(b[1])), span = `${P.when}${P.opp ? `, against ${F.teamName(P.opp)}` : ''}`;
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#stats">← Stats</a><h1>${P.me ? `${esc(P.me.name)}, gap by gap` : 'Run lanes'}</h1><p>${P.me ? 'Where he runs and what he gets there. Tap any gap along the line to see how his runs end up, next to the league.' : 'Which gaps runners pick and what they get there. Pick a runner, tap a gap along the line, and see his yards, success rate, and big runs next to the league.'}</p>
    ${K.links('runlanes', P.me?.id, P.me?.page)}<div class="figs">${fig(T.n ? f1(T.y / T.n) : '–', 'Yards a run', esc(span))}${fig(pc(T.s, T.n), 'Success rate', of(T.s, T.n))}${fig(T.n ? P1(T.g10 / T.n) : '–', 'Go 10 or more yards', of(T.g10, T.n))}${fig(pc(T.lo, T.n), 'Stopped for no gain or a loss', of(T.lo, T.n))}</div></div></section>
  <section class="sec"><div class="wrap"><div class="controls">${page.who('Runner', d.r.slice(0, 100).map(r => [r[0], r[1]]), P.me)}${sel('y', 'Season', [...P.have.map(y => [y, y]), ['all', P.me ? 'Career' : 'Every season']], P.y)}${P.me ? sel('o', 'Opponent', [['', 'Every team'], ...opps], P.opp) : ''}</div>
    <div class="controls">${sel('m', 'Show', VIEW.map(v => [v[0], v[1]]), P.v[0])}${sel('d', 'Down', DN, P.set.d)}${sel('t', 'Yards to go', TG, P.set.t)}${sel('a', 'Ball on', AREA, P.set.a)}</div><div class="stack">
    ${lost ? '<div class="card"><p>That player doesn\'t have enough runs since 1999 to show, so this is the league average.</p></div>' : ''}
    <div class="card"><h2>${P.me ? `Put ${esc(P.me.name)} on the field` : 'Put a runner on the field'}</h2><div id="fb">${body()}</div></div>
    ${byGap(P, me, lg)}${everyone(P)}
    <p class="note">Regular season runs from nflverse play by play. No kneels, scrambles, two-point tries, or plays wiped out by a penalty, and about 1 run in 100 has no gap listed. <a href="/how-it-works/#team-and-game-charts">How it works</a>.</p></div></div></section>`;
}
document.addEventListener('click', e => { const g = page.here() && e.target.closest('[data-rl]'); if (g) page.repaint({ g: g.dataset.rl }, body); });
document.addEventListener('keydown', e => {
  if (e.target.id !== 'ff' || !page.here()) return;
  const m = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (!m) return;
  e.preventDefault(); const P = pick(), lg = league(P), g = gapOf(P, P.me ? GAP.map((_, i) => tally(P.ts.filter(t => t.ln === i))) : lg);
  page.repaint({ g: Math.max(0, Math.min(6, g + m)) }, body);
});
K.cards(['RB', 'FB', 'HB'], id => page.card(id, (ts, when) => `<div class="tdsplits">${GAP.map((l, g) => { const o = tally(ts.filter(t => t.ln === g)); return stat(l, o.n ? f1(o.y / o.n) : '–', `${F.n0(o.n)} ${o.n === 1 ? 'run' : 'runs'}`); }).join('')}</div><p class="note">Yards a run by the gap he ran through, ${when}.</p>`));
F.search.push(x => /run(ning)? (lane|gap|direction|location|map|chart)|\bgaps?\b|off.?tackle|up the middle|outside run|inside run/.test(x) ? [{ href: '#runlanes', l: 'Run lanes', s: 'Put any runner on the field and tap a gap to see what he gets there' }] : []);
}
