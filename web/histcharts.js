/* History charts:
   - #agecurves: when QBs, RBs, WRs, and TEs typically peak and fade (points per game by age since 1999, from arcs.json),
     with up to three current players' own paths drawn over it.
   - #drafthits: how often each round's QBs, RBs, WRs, and TEs became fantasy starters in their first four seasons.
   - #consistency: weekly boom/bust spread this season: floor, ceiling, boom, and bust rates, not just the average.
   - #rookieclasses: this rookie class against every class since 1999 at the same week of the season. */
{
const F = window.Fumbull, FP = ['QB', 'RB', 'WR', 'TE'];
const S = { acpos: 'RB', dhpos: 'ALL', cspos: 'WR', rcpos: 'ALL' };
const C = {};
const getJ = n => C[n] !== undefined ? C[n] : (C[n] = null, F.getJSON(n).then(j => { C[n] = j || false; F.route(true); }), null);
const fi = () => ({ ppr: 0, half: 1, std: 2 }[F.fmt] ?? 0);
const fmtName = () => F.FMT[['ppr', 'half', 'std'].includes(F.fmt) ? F.fmt : 'ppr'];
const pct = (n, d) => d ? Math.round(n / d * 100) : null;
const loading = t => `<section class="hero ink"><div class="wrap"><h1>${t}</h1></div></section><section class="sec"><div class="wrap"><p class="mute">Loading…</p></div></section>`;
const missing = t => `<section class="hero ink"><div class="wrap"><h1>${t}</h1></div></section><section class="sec"><div class="wrap">${F.empty('Not available yet', 'This data is built with the next daily refresh.')}</div></section>`;
const q = k => new URLSearchParams(location.hash.split('?')[1] || '').get(k);
const bar = (v, max, cls = '') => `<span class="tv-bar${cls}"><i data-s="--w:${max ? Math.max(0, v / max * 100).toFixed(1) : 0}%"></i></span>`;

/* ---------- age curves ---------- */
function acView() {
  const A = getJ('arcs.json'); if (A === null) return loading('Age curves'); if (!A) return missing('Age curves');
  const pos = S.acpos, cur = A.curve[pos] || {}, ages = Object.keys(cur).map(Number).sort((a, b) => a - b), k = fi();
  const sel = (q('p') || '').split(',').filter(id => A.players[id] && F.D.P[id]?.pos === pos).slice(0, 2);
  const series = [{ name: `Typical ${pos}`, vals: ages.map(a => cur[a][k]) }, ...sel.map(id => {
    const m = {}; for (const [, age, g, ...pts] of A.players[id]) if (g) m[age] = pts[k] / g;
    return { name: F.D.P[id].name, vals: ages.map(a => m[a] ?? null) };
  })];
  const opts = Object.keys(A.players).map(id => F.D.P[id]).filter(p => p && p.pos === pos).sort((a, b) => a.name.localeCompare(b.name));
  const peaks = FP.map(p => [p, A.peak[p]]);
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#players">← Players</a><h1>Age curves</h1><p>When players at each position typically peak and fade: fantasy points per game by age for every ${A.min_g}+ game season since 1999. Add a current player to see how their career is tracking.</p></div></section>
  <section class="sec"><div class="wrap"><div class="controls">${F.seg('acpos', FP, pos, 'Position')}<label class="vc-add">Add a ${pos}<input list="ac-names" id="ac-in" placeholder="Type a name" ${sel.length >= 2 ? 'disabled' : ''}></label><datalist id="ac-names">${opts.map(p => `<option value="${F.esc(p.name)} (${F.esc(p.team)})"></option>`).join('')}</datalist></div>
  <div class="card"><h2>Typical peak age</h2><div class="kv">${peaks.map(([p, a]) => `<div><span>${p}</span><b>${a}</b><small>years old</small></div>`).join('')}</div></div>
  <div class="card"><h2>${pos} points per game by age</h2>${sel.length ? `<p class="vc-chips">${sel.map(id => `<span class="pill">${F.esc(F.D.P[id].name)} <button type="button" data-acrm="${F.esc(id)}" aria-label="Remove ${F.esc(F.D.P[id].name)}">×</button></span>`).join(' ')}</p>` : ''}
  ${F.lineChart({ aria: `${pos} fantasy points per game by age`, xName: 'Age', x: ages.map(String), tipX: i => `Age ${ages[i]}`, yMin: 0, none: '–', fmt: F.f1, series })}
  <p class="note">"Typical" is the average ${fmtName()} points per game of starters at each age (seasons of ${A.min_g}+ games; age on September 1). Peak is the age with the highest typical output. Players' dots are their own seasons.</p></div></div></section>`;
}
const acSet = ids => { location.hash = '#agecurves' + (ids.length ? '?p=' + ids.join(',') : ''); };
const acIds = () => (q('p') || '').split(',').filter(Boolean);

/* ---------- draft pick hit rates ---------- */
function dhView() {
  const H = getJ('drafthits.json'); if (H === null) return loading('Draft pick hit rates'); if (!H) return missing('Draft pick hit rates');
  const pos = S.dhpos, sum = cells => cells.reduce((a, c) => [a[0] + c[0], a[1] + c[1], a[2] + c[2]], [0, 0, 0]);
  const rows = [...Array(7)].map((_, i) => pos === 'ALL' ? sum(FP.map(p => H.rounds[p][i])) : H.rounds[pos][i]);
  const r1 = [...Array(3)].map((_, i) => pos === 'ALL' ? sum(FP.map(p => H.r1[p][i])) : H.r1[pos][i]);
  const cell = c => { const h = pct(c[1], c[0]); return h == null ? '<td>–</td>' : `<td class="dh b${Math.min(4, Math.floor(h / 20))}"><b>${h}%</b></td>`; };
  const grid = `<div class="card flush scroll"><h2>Hit rate by round and position</h2><table class="dht"><thead><tr><th class="l">Round</th>${FP.map(p => `<th>${p}</th>`).join('')}<th>All four</th></tr></thead><tbody>
    ${[...Array(7)].map((_, i) => `<tr><td class="l">Round ${i + 1}</td>${FP.map(p => cell(H.rounds[p][i])).join('')}${cell(sum(FP.map(p => H.rounds[p][i])))}</tr>`).join('')}</tbody></table>
    <p class="note">Share of picks with at least one starter season in their first ${H.years} years. Darker = more often.</p></div>`;
  const best = (pos === 'ALL' ? FP.flatMap(p => H.best[p].map(b => [...b, p])).sort((a, b) => b[2] - a[2] || b[4] - a[4]).slice(0, 8) : H.best[pos].map(b => [...b, pos]));
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#players">← Players</a><h1>Draft pick hit rates</h1><p>How often a pick in each round turned into a fantasy starter: a top-${H.cut.QB} QB or TE, top-${H.cut.RB} RB or top-${H.cut.WR} WR season in PPR, within the player's first ${H.years} seasons. Every draft class from ${H.first} to ${H.last}.</p></div></section>
  <section class="sec"><div class="wrap"><div class="controls">${F.seg('dhpos', ['ALL', ...FP], pos, 'Position')}</div>
  <div class="card flush scroll"><h2>${pos === 'ALL' ? 'QBs, RBs, WRs, and TEs' : pos + 's'}: hit rate by round</h2><table><thead><tr><th class="l">Round</th><th>Picks</th><th class="l">Became a starter</th><th>2+ starter seasons</th></tr></thead><tbody>
    ${rows.map((c, i) => `<tr><td class="l">Round ${i + 1}</td><td>${c[0]}</td><td class="l">${bar(c[1], c[0])}<b>${pct(c[1], c[0]) ?? '–'}%</b></td><td>${pct(c[2], c[0]) ?? '–'}%</td></tr>`).join('')}
    ${r1.map((c, i) => `<tr class="sub"><td class="l">Round 1, picks ${['1–10', '11–20', '21–32'][i]}</td><td>${c[0]}</td><td class="l">${bar(c[1], c[0])}<b>${pct(c[1], c[0]) ?? '–'}%</b></td><td>${pct(c[2], c[0]) ?? '–'}%</td></tr>`).join('')}</tbody></table></div>
  ${grid}
  <div class="card flush scroll"><h2>Late-round steals</h2><table><thead><tr><th class="l">Player</th><th>Pos</th><th>Drafted</th><th>Starter seasons in first ${H.years}</th></tr></thead><tbody>${best.map(b => `<tr><td class="l">${F.esc(b[0])}</td><td>${b[5]}</td><td>${b[1]}, round ${b[2]} (#${b[3]})</td><td>${b[4]}</td></tr>`).join('')}</tbody></table><p class="note">Players from round 3 or later with two or more starter seasons. Draft data from nflverse.</p></div></div></section>`;
}

/* ---------- weekly consistency ---------- */
const BOOM = { QB: [24, 12], RB: [20, 8], WR: [20, 8], TE: [15, 6] }; // PPR-scale boom and bust lines; scaled for other formats
function qtl(a, p) { const s = [...a].sort((x, y) => x - y), i = (s.length - 1) * p, lo = Math.floor(i); return s[lo] + (s[Math.ceil(i)] - s[lo]) * (i - lo); }
function csView() {
  const pos = S.cspos, [bm, bs] = BOOM[pos];
  const rows = F.D.players.filter(p => p.pos === pos && p.wk.length >= 6).map(p => {
    const w = p.wk.map(F.pts), avg = w.reduce((s, x) => s + x, 0) / w.length;
    return { p, n: w.length, avg, lo: qtl(w, 0.2), hi: qtl(w, 0.8), boom: pct(w.filter(x => x >= bm).length, w.length), bust: pct(w.filter(x => x < bs).length, w.length), sd: Math.sqrt(w.reduce((s, x) => s + (x - avg) ** 2, 0) / w.length) };
  }).sort((a, b) => b.avg - a.avg).slice(0, pos === 'WR' ? 48 : pos === 'QB' || pos === 'TE' ? 24 : 36);
  const max = Math.max(1, ...rows.map(r => r.hi)) * 1.05, X = v => (v / max * 100).toFixed(1);
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#fantasy">← Fantasy hub</a><h1>Weekly consistency</h1><p>The spread of each player's weekly scores this season, not just the average. A narrow bar is a steady floor; a wide one is boom or bust.</p></div></section>
  <section class="sec"><div class="wrap"><div class="controls">${F.seg('cspos', FP, pos, 'Position')}</div>
  <div class="card flush scroll"><h2>${pos}s: weekly range</h2><table class="cst"><thead><tr><th>#</th><th class="l stk">Player</th><th class="l">Typical week (20th to 80th percentile)</th><th>Avg</th><th>Floor</th><th>Ceiling</th><th>Boom</th><th>Bust</th></tr></thead><tbody>
  ${rows.map((r, i) => `<tr><td>${i + 1}</td><td class="l stk">${F.pLink(r.p)}</td><td class="l"><span class="cs-track" aria-hidden="true"><i class="cs-rng" data-s="left:${X(r.lo)}%;width:${(X(r.hi) - X(r.lo)).toFixed(1)}%"></i><i class="cs-avg" data-s="left:${X(r.avg)}%"></i></span></td><td><b>${F.f1(r.avg)}</b></td><td>${F.f1(r.lo)}</td><td>${F.f1(r.hi)}</td><td>${r.boom}%</td><td>${r.bust}%</td></tr>`).join('')}</tbody></table>
  <p class="note">${fmtName()} points, players with 6+ games, ranked by average. Floor and ceiling are the 20th and 80th percentile weeks. Boom = ${bm}+ points, bust = under ${bs} (PPR-scale lines).</p></div></div></section>`;
}

/* ---------- rookie class comparisons ---------- */
function rcView() {
  const R = getJ('rookies-past.json'), N = getJ('rookies.json');
  if (R === null || N === null) return loading('Rookie class comparisons'); if (!R || !N) return missing('Rookie class comparisons');
  const pos = S.rcpos, wk = Math.min(R.weeks, F.D.meta.lastWeek || 18), top = pos === 'ALL' ? 10 : pos === 'WR' || pos === 'RB' ? 5 : 3;
  const classes = {};
  for (const r of R.rows) if (pos === 'ALL' || r[2] === pos) (classes[r[3]] ||= []).push({ name: r[1], pos: r[2], pts: r[6][wk - 1] || 0 });
  const now = Object.keys(N.ids).map(id => F.D.P[id]).filter(p => p && FP.includes(p.pos) && (pos === 'ALL' || p.pos === pos));
  classes[N.season] = now.map(p => ({ name: p.name, pos: p.pos, pts: p.wk.filter(w => w.wk <= wk).reduce((s, w) => s + (w.ppr || 0), 0), p }));
  const list = Object.entries(classes).map(([y, a]) => { const b = a.sort((m, n) => n.pts - m.pts).slice(0, top); return { y: +y, total: b.reduce((s, x) => s + x.pts, 0), best: b[0] }; }).filter(c => c.best).sort((a, b) => b.total - a.total);
  const max = list[0]?.total || 1, me = list.findIndex(c => c.y === N.season);
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#players">← Players</a><h1>Rookie class comparisons</h1><p>How the ${N.season} rookie class stacks up against every class since 1999 at the same point: the combined PPR points of each class's top ${top} ${pos === 'ALL' ? 'QBs, RBs, WRs, and TEs' : pos + 's'} through week ${wk}.${me >= 0 ? ` This class ranks <b>${me + 1} of ${list.length}</b>.` : ''}</p></div></section>
  <section class="sec"><div class="wrap"><div class="controls">${F.seg('rcpos', ['ALL', ...FP], pos, 'Position')}</div>
  <div class="card flush scroll"><h2>Classes ranked, through week ${wk}</h2><table><thead><tr><th>#</th><th class="l">Class</th><th class="l">Top ${top} combined PPR points</th><th class="l">Best rookie</th></tr></thead><tbody>
  ${list.map((c, i) => `<tr${c.y === N.season ? ' class="me"' : ''}><td>${i + 1}</td><td class="l"><b>${c.y}</b></td><td class="l">${bar(c.total, max, c.y === N.season ? ' now' : '')}${Math.round(c.total).toLocaleString('en-US')}</td><td class="l">${c.best.p ? F.pLink(c.best.p) : F.esc(c.best.name)} <span class="mute small">${c.best.pos}, ${F.f1(c.best.pts)}</span></td></tr>`).join('')}</tbody></table>
  <p class="note">Rookie seasons only. Past classes use each rookie's running total through the same week. See the <a href="#rookies">rookie tracker</a> for individual players.</p></div></div></section>`;
}

document.addEventListener('click', e => {
  const t = e.target.closest('[data-acpos],[data-dhpos],[data-cspos],[data-rcpos],[data-acrm]'); if (!t) return;
  const d = t.dataset;
  if (d.acrm) return acSet(acIds().filter(x => x !== d.acrm));
  if (d.acpos) { S.acpos = d.acpos; if (acIds().length) return acSet([]); }
  for (const k of ['dhpos', 'cspos', 'rcpos']) if (d[k]) S[k] = d[k];
  F.route(true);
});
document.addEventListener('change', e => {
  if (e.target.id !== 'ac-in') return;
  const v = e.target.value.trim(), p = F.D.players.find(x => x.pos === S.acpos && (`${x.name} (${x.team})` === v || x.name.toLowerCase() === v.toLowerCase()));
  if (p && !acIds().includes(p.id)) acSet([...acIds(), p.id].slice(0, 2));
});
F.pages.push({ id: 'agecurves', match: h => h === 'agecurves', nav: 'players', need: () => null, view: acView });
F.pages.push({ id: 'drafthits', match: h => h === 'drafthits', nav: 'players', need: () => null, view: dhView });
F.pages.push({ id: 'consistency', match: h => h === 'consistency', nav: 'fantasy', need: () => null, view: csView });
F.pages.push({ id: 'rookieclasses', match: h => h === 'rookieclasses', nav: 'players', need: () => null, view: rcView });
F.search.push(q => [
  ...(/age|curve|peak/.test(q) ? [{ href: '#agecurves', l: 'Age curves', s: 'When each position peaks and fades' }] : []),
  ...(/draft|hit rate|bust/.test(q) ? [{ href: '#drafthits', l: 'Draft pick hit rates', s: 'How often each round finds a starter' }] : []),
  ...(/consisten|boom|bust|floor|ceiling/.test(q) ? [{ href: '#consistency', l: 'Weekly consistency', s: 'Boom and bust spread this season' }] : []),
  ...(/rookie|class/.test(q) ? [{ href: '#rookieclasses', l: 'Rookie class comparisons', s: 'This class against every class since 1999' }] : []),
  ...(/feature|everything|sitemap|help|what can/.test(q) ? [{ href: '/features/', l: 'All features', s: 'Everything on Fumbull in one place' }] : []),
  ...(/how|formula|method|calculat|source|work/.test(q) ? [{ href: '/how-it-works/', l: 'How the charts work', s: 'Where every number comes from, and the formulas' }] : []),
]);
}
