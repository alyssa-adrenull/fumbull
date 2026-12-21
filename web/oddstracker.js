/* Playoff odds tracker (#oddstracker, #oddstracker?t=KC,BUF&show=po|div|top):
   each team's playoff chances charted week by week through the season. For every point (before week 1, then
   after each week), the season is replayed with only the results known then: the rest is simulated with the
   playoff simulator in app.js (F.poKit: same schedule, rating model, and simplified tiebreakers as #playoffs),
   using each team's rating going into the next week (predictions.json "weekly"; today's ratings if a build
   doesn't have it yet). Results are cached in localStorage per data build, since it takes a second or two. */
{
const F = window.Fumbull, { esc } = F;
const N = 1000; // simulations per week; the #playoffs page uses 5,000 for today's odds
let R = null, key = '', busy = false, prog = 0;
const q = () => new URLSearchParams(location.hash.split('?')[1] || '');
const setQ = o => { const p = q(); for (const [k, v] of Object.entries(o)) v == null || v === '' ? p.delete(k) : p.set(k, v); location.hash = '#oddstracker' + (p.toString() ? '?' + p : ''); };
const SHOW = { po: 'Make the playoffs', div: 'Win the division', top: 'No. 1 seed' };
const phi = x => 0.5 * (1 + Math.sign(x) * Math.sqrt(1 - Math.exp(-2 * x * x / Math.PI))); // close to the normal CDF (within 0.003)
const buildKey = () => { const D = F.D; return D.meta.built + '|' + D.teams.map(t => t.w + t.l + t.t).join(''); };

function compute(done) {
  const K = F.poKit, games = K.games(), S = K.setup(games), ix = S.ix, D = F.D;
  const W = Math.max(0, ...games.filter(g => g.done).map(g => g.wk));
  const partial = games.some(g => g.wk === W && !g.done);
  const weekly = F.PR?.weekly || {}, now = Object.fromEntries((F.PR?.ratings || []).map(r => [r.team, r.r]));
  const out = Object.fromEntries(S.ids.map(id => [id, { po: [], div: [], top: [], rec: [] }]));
  const cuts = [...Array(W + 1).keys()]; // 0 = before week 1
  let i = 0;
  const step = () => {
    const w = cuts[i], rt = weekly[w + 1] || weekly[String(w + 1)] || now;
    let s = 4242 + w; const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
    const known = games.filter(g => g.done && g.wk <= w), left = games.filter(g => !(g.done && g.wk <= w));
    const res = g => g.hs === g.as ? [ix[g.h], ix[g.a], true] : g.hs > g.as ? [ix[g.h], ix[g.a]] : [ix[g.a], ix[g.h]];
    const base = K.records(S, known.map(res));
    const ph = left.map(g => phi(((rt[g.h] || 0) - (rt[g.a] || 0) + 1.5) / 13.5));
    const C = Object.fromEntries(S.ids.map(id => [id, [0, 0, 0]]));
    for (let n = 0; n < N; n++) {
      const r = left.map((g, k) => rnd() < ph[k] ? [ix[g.h], ix[g.a]] : [ix[g.a], ix[g.h]]);
      const seeds = K.seed(S, K.records(S, r, base), rnd);
      for (const list of Object.values(seeds)) list.forEach((id, k) => { if (k < 7) C[id][0]++; if (k < 4) C[id][1]++; if (!k) C[id][2]++; });
    }
    S.ids.forEach((id, j) => { const o = out[id]; o.po.push(C[id][0]); o.div.push(C[id][1]); o.top.push(C[id][2]); o.rec.push([base.R[9 * j], base.R[9 * j + 1], base.R[9 * j + 2]]); });
    prog = ++i / cuts.length;
    const el = document.querySelector('[data-otprog]'); if (el) el.textContent = Math.round(prog * 100) + '%';
    if (i < cuts.length) return setTimeout(step, 0);
    // each team's game in each week, for the swing list
    const wkg = {}; for (const g of games) if (g.done) { (wkg[g.h] ||= {})[g.wk] = [g.a, g.hs, g.as, 'vs']; (wkg[g.a] ||= {})[g.wk] = [g.h, g.as, g.hs, 'at']; }
    R = { W, partial, out, wkg, est: !Object.keys(weekly).length, teams: D.teams.map(t => t.id) };
    done();
  };
  step();
}
// cached result for this data build, or start working it out
function get(onDone) {
  const k = buildKey();
  if (R && key === k) return R;
  if (!busy) { const c = F.store.get('oddstracker', null); if (c?.k === k) { R = c.R; key = k; return R; } }
  if (!busy && onDone) { busy = true; key = k; R = null; prog = 0; setTimeout(() => compute(() => { busy = false; try { F.store.set('oddstracker', { k, R }); } catch {} onDone(); }), 30); }
  return null;
}
const pctTxt = x => { const p = x / N * 100; return x >= N ? '100%' : x <= 0 ? '0%' : p < 1 ? '<1%' : p > 99 ? '>99%' : Math.round(p) + '%'; };
const labels = () => [...Array(R.W + 1).keys()].map(w => w === 0 ? 'Start' : w === R.W && R.partial ? `Wk ${w}*` : `Wk ${w}`);
const recTxt = r => `${r[0]}-${r[1]}${r[2] ? '-' + r[2] : ''}`;

function chosen() {
  const D = F.D, ids = (q().get('t') || '').split(',').filter(id => D.T[id]).slice(0, 3);
  if (ids.length) return ids;
  const my = F.store.get('myteam', ''); if (D.T[my]) return [my];
  return swings().climb.slice(0, 1).map(x => x.id).concat(swings().fall.slice(0, 1).map(x => x.id));
}
function swings() {
  const show = q().get('show') in SHOW ? q().get('show') : 'po';
  const all = R.teams.map(id => { const v = R.out[id][show]; return { id, from: v[0], to: v[v.length - 1], d: v[v.length - 1] - v[0] }; });
  const big = [];
  for (const id of R.teams) { const v = R.out[id][show]; for (let w = 1; w < v.length; w++) big.push({ id, w, from: v[w - 1], to: v[w], d: v[w] - v[w - 1], g: R.wkg[id]?.[w] }); }
  return { climb: all.filter(x => x.d > 0).sort((a, b) => b.d - a.d).slice(0, 5), fall: all.filter(x => x.d < 0).sort((a, b) => a.d - b.d).slice(0, 5),
    big: big.sort((a, b) => Math.abs(b.d) - Math.abs(a.d)).slice(0, 8) };
}

function view() {
  const D = F.D, hero = `<section class="hero ink"><div class="wrap"><a class="crumb" href="#playoffs">← Playoff picture</a><h1>Playoff odds tracker</h1><p>Every team's playoff chances week by week this season: where they stood before week 1, and how each week's results moved them. Each point replays the season with only what was known then.</p></div></section>`;
  if (!get(() => { if (location.hash.startsWith('#oddstracker')) F.route(true); }))
    return `${hero}<div class="wrap loading" role="status"><span class="spin" aria-hidden="true"></span>Replaying the season week by week… <b data-otprog>${Math.round(prog * 100)}%</b></div>`;
  const show = q().get('show') in SHOW ? q().get('show') : 'po', conf = ['AFC', 'NFC'].includes(q().get('conf')) ? q().get('conf') : '';
  const ids = chosen(), X = labels(), sw = swings();
  const teamSel = (k, v) => `<label class="small">Team ${k + 1} <select data-otteam="${k}"><option value="">${k ? 'None' : 'Pick a team'}</option>${[...D.teams].sort((a, b) => a.name.localeCompare(b.name)).map(t => `<option value="${t.id}" ${t.id === v ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>`;
  const controls = `<div class="controls">${F.seg('otshow', Object.entries(SHOW), show, 'Odds of')}${[0, 1, 2].map(k => teamSel(k, ids[k])).join('')}${F.seg('otconf', [['', 'Both'], ['AFC', 'AFC'], ['NFC', 'NFC']], conf, 'Conference')}</div>`;
  const chart = ids.length ? F.lineChart({ aria: `${SHOW[show]} odds by week for ${ids.map(id => D.T[id].name).join(', ')}`, xName: 'Week', x: X, tipX: i => i ? `After week ${i}` : 'Before week 1', yMin: 0, yMax: 100, none: '–', fmt: v => Math.round(v) + '%',
    series: ids.map(id => ({ name: D.T[id].name, vals: R.out[id][show].map(x => x / N * 100) })) }) : '';
  const tName = id => `<a href="#t-${esc(id)}">${F.tmb(id)}${esc(D.T[id]?.name || id)}</a>`;
  const swingRow = x => `<li>${tName(x.id)} <span class="mute small">${pctTxt(x.from)} → ${pctTxt(x.to)}</span> <b class="${x.d > 0 ? 'good' : 'bad'}">${x.d > 0 ? '+' : '−'}${Math.round(Math.abs(x.d) / N * 100)}</b></li>`;
  const bigRow = x => { const g = x.g; return `<li>${tName(x.id)}, week ${x.w}${g ? ` <span class="mute small">(${g[1] > g[2] ? 'won' : g[1] < g[2] ? 'lost' : 'tied'} ${g[1]}-${g[2]} ${g[3]} ${esc(g[0])})</span>` : ' <span class="mute small">(bye)</span>'}: ${pctTxt(x.from)} → ${pctTxt(x.to)} <b class="${x.d > 0 ? 'good' : 'bad'}">${x.d > 0 ? '+' : '−'}${Math.round(Math.abs(x.d) / N * 100)}</b></li>`; };
  // heat table: one row per team, a cell per week shaded by the odds (one hue, light to dark)
  const shade = x => `data-s="--o:${(x / N).toFixed(2)}"`;
  const table = c => { const ts = D.teams.filter(t => t.conf === c).sort((a, b) => R.out[b.id][show].at(-1) - R.out[a.id][show].at(-1) || R.out[b.id][show][0] - R.out[a.id][show][0]);
    return `<div class="card flush scroll"><h2>${c}: ${esc(SHOW[show].toLowerCase())}, week by week</h2><table class="ot-t"><thead><tr><th class="l stk">Team</th>${X.map(x => `<th>${esc(x)}</th>`).join('')}<th>Change</th></tr></thead><tbody>
      ${ts.map(t => { const v = R.out[t.id][show], d = Math.round((v.at(-1) - v[0]) / N * 100);
        return `<tr${ids.includes(t.id) ? ' class="me"' : ''}><td class="l stk"><button class="link" type="button" data-otadd="${esc(t.id)}" title="Add to the chart">${F.tmb(t.id)}${esc(t.name)}</button> <span class="mute small">${recTxt(R.out[t.id].rec.at(-1))}</span></td>${v.map((x, w) => `<td class="ot-c" ${shade(x)} title="${esc(t.name)}, ${w ? `after week ${w}` : 'before week 1'}: ${recTxt(R.out[t.id].rec[w])}">${pctTxt(x)}</td>`).join('')}<td class="${d > 0 ? 'good' : d < 0 ? 'bad' : 'mute'}">${d > 0 ? '+' : d < 0 ? '−' : ''}${Math.abs(d) || '–'}</td></tr>`; }).join('')}</tbody></table></div>`; };
  return `${hero}<section class="sec"><div class="wrap stack">${controls}
    <div class="card"><h2>${esc(SHOW[show])}: odds by week</h2>${chart}<p class="note">Pick up to three teams above, or tap a team name in the tables below.${R.partial ? ` * Week ${R.W} is still being played, so its point counts only the games finished so far.` : ''}</p></div>
    <div class="grid2"><div class="card"><h2>Biggest climbs since week 1</h2><ol class="ot-l">${sw.climb.map(swingRow).join('') || '<li class="mute">None yet</li>'}</ol></div><div class="card"><h2>Biggest falls since week 1</h2><ol class="ot-l">${sw.fall.map(swingRow).join('') || '<li class="mute">None yet</li>'}</ol></div></div>
    <div class="card"><h2>Biggest one-week swings</h2><ol class="ot-l">${sw.big.map(bigRow).join('')}</ol><p class="note">Points of playoff chance gained or lost in a single week, with that week's result. Other teams' results move the odds too, so even a bye week can swing them.</p></div>
    ${conf !== 'NFC' ? table('AFC') : ''}${conf !== 'AFC' ? table('NFC') : ''}
    <p class="note">How it works: for each week, the rest of the regular season is played ${N.toLocaleString()} times with the Fumbull pick model, using each team's rating as it stood going into the next week${R.est ? ' (until the next daily update, today\'s ratings are used for every week, so early weeks lean on hindsight)' : ''}, then seeded with the NFL's format and simplified tiebreakers, the same way as the <a href="#playoffs">Playoff picture</a>. Today's odds there use ${(5000).toLocaleString()} runs, so they can differ by a point or two. Change is the last column minus the first, in percentage points. <a href="/how-it-works/#team-and-game-charts">How it works</a>.</p>
  </div></section>`;
}

F.pages.push({ id: 'oddstracker', match: h => h === 'oddstracker', nav: 'teams', need: () => F.PR ? null : F.prLoad(), view });
// team page: the team's line, once the tracker has been worked out on this device (it takes a moment, so not on every team page)
(F.slots.team ||= []).push(t => {
  const r = R && key === buildKey() ? R : (() => { const c = F.store.get('oddstracker', null); return c?.k === buildKey() ? c.R : null; })();
  if (!r) return `<div class="card"><h2>Playoff odds by week</h2><p class="mute small">How the ${esc(t.name)}' playoff chances rose and fell through the season.</p><p><a class="btn" href="#oddstracker?t=${esc(t.id)}"><span class="bi" aria-hidden="true">📈</span>Open the playoff odds tracker</a></p></div>`;
  R = r; key = buildKey();
  return `<div class="card"><h2>Playoff odds by week</h2>${F.lineChart({ aria: `${t.name} playoff odds by week`, xName: 'Week', x: labels(), tipX: i => i ? `After week ${i}` : 'Before week 1', yMin: 0, yMax: 100, fmt: v => Math.round(v) + '%', series: [{ name: t.name, vals: r.out[t.id].po.map(x => x / N * 100) }] })}<p class="note"><a href="#oddstracker?t=${esc(t.id)}">Compare with other teams</a></p></div>`;
});
// a finished season: worked out once by scripts/past_odds.py
(F.slots.teamPast ||= []).push(p => `<div class="card"><h2>Playoff odds by week</h2>${F.lineChart({ aria: `${p.name} playoff odds by week, ${p.y}`, xName: 'Week', x: p.t.po.map((_, i) => i ? `Wk ${i}` : 'Start'), tipX: i => i ? `After week ${i}` : 'Before week 1', yMin: 0, yMax: 100, fmt: v => (v > 0 && v < 1 ? '<1' : v < 100 && v > 99 ? '>99' : Math.round(v)) + '%', series: [{ name: p.name, vals: p.t.po }] })}
  <p class="note">Each point plays out the rest of the ${p.y} season 1,000 times with only what was known then, under that year's playoff format. The last point is what really happened.${p.y === 1999 ? ' 1999 is the first season of data, so every team starts it level.' : ''}</p></div>`);
(F.slots.playoffsTop ||= []).push(() => `<section class="sec"><div class="wrap"><p><a class="btn" href="#oddstracker"><span class="bi" aria-hidden="true">📈</span>Playoff odds week by week</a></p></div></section>`);
document.addEventListener('click', e => {
  const b = e.target.closest('[data-otshow],[data-otconf],[data-otadd]'); if (!b) return;
  const d = b.dataset;
  if (d.otshow) setQ({ show: d.otshow === 'po' ? null : d.otshow });
  else if (d.otconf !== undefined) setQ({ conf: d.otconf || null });
  else if (d.otadd) { const ids = chosen().filter(x => x !== d.otadd); setQ({ t: [d.otadd, ...ids].slice(0, 3).join(',') }); }
});
document.addEventListener('change', e => {
  const k = e.target.dataset?.otteam; if (k === undefined) return;
  const ids = chosen(); ids[+k] = e.target.value; setQ({ t: [...new Set(ids.filter(Boolean))].join(',') || null });
});
F.search.push(q => /odds|playoff|chance|tracker/.test(q) ? [{ href: '#oddstracker', l: 'Playoff odds tracker', s: 'Every team\'s playoff chances, week by week' }] : []);
}
