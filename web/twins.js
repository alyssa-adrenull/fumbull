/* Season twins (#twins, #twins-<team>): for any team in any season since 1999, the seasons that played most alike, and how
   they ended. ?y=<year> picks the season, ?by=off|def|sty compares only one side, ?with=<year>-<team> picks the twin in the
   side by side. Also a card on team pages (this season and past ones). Data: data/twins.json from scripts/build_twins.py,
   where every number is already set against its own season's average, so 1999 and today can be compared. */
{
const F = window.Fumbull, { esc } = F;
let T = null, busy = null;
const G = { off: 'Offense', def: 'Defense', sty: 'Play style' };
const BY = [['', 'Everything'], ['off', 'Offense'], ['def', 'Defense'], ['sty', 'Play style']];
const load = () => busy ||= F.getJSON('twins.json').then(d => {
  T = { f: (d?.f || []).map(([id, g, l, good]) => ({ id, g, l, good })), now: d?.now, by: {}, half: {} };
  T.t = (d?.t || []).map(r => { const [y, id, code, w, l, t, pf, pa, po, coach, qb, nw, nl, nt, npo, z] = r;
    return { key: `${y}-${id}`, y, id, code, w, l, t, pf, pa, po, coach, qb, next: nw == null ? null : { w: nw, l: nl, t: nt, po: npo }, z, name: d.names[`${y}-${id}`] || F.D.T[id]?.name || id }; });
  for (const x of T.t) T.by[x.key] = x;
  T.years = [...new Set(T.t.map(x => x.y))].sort((a, b) => b - a);
});
// How far apart two seasons are: the average squared gap over each group's numbers (skipping any a season doesn't have),
// then the average of the groups, so offense, defense, and play style count the same.
function dist(a, b, by) {
  const s = { off: 0, def: 0, sty: 0 }, n = { off: 0, def: 0, sty: 0 };
  for (let i = 0; i < T.f.length; i++) { const g = T.f[i].g; if (by && g !== by || a.z[i] == null || b.z[i] == null) continue; const d = (a.z[i] - b.z[i]) / 100; s[g] += d * d; n[g]++; }
  let t = 0, k = 0; for (const g in s) if (n[g]) { t += s[g] / n[g]; k++; }
  return Math.sqrt(t / k);
}
// The gap between two typical seasons picked at random scores 50, no gap at all scores 100.
const half = by => T.half[by] ||= (() => { const ds = [], n = T.t.length; for (let i = 0; i < n; i++) for (let k = 1; k <= 20; k++) ds.push(dist(T.t[i], T.t[(i + k * 41) % n], by)); ds.sort((x, y) => x - y); return ds[ds.length >> 1]; })();
const over = x => x.po != null; // the season has ended
const memo = {};
// every other finished season, closest first
const twins = (me, by = '') => memo[me.key + by] ||= T.t.filter(x => x.y !== me.y && over(x)).map(x => { const d = dist(me, x, by); return { x, m: 100 * 0.5 ** ((d / half(by)) ** 2) }; }).sort((a, b) => b.m - a.m);

const rec = x => `${x.w}-${x.l}${x.t ? '-' + x.t : ''}`;
const wp = x => (x.w + x.t / 2) / (x.w + x.l + x.t);
const end = po => po == null ? 'Still playing' : po || 'Missed the playoffs';
const endCls = po => /^Won/.test(po || '') ? 'good' : po ? '' : 'mute';
const pct = x => Math.round(x) + '%';
const q = () => new URLSearchParams(location.hash.split('?')[1] || '');
const page = () => location.hash.slice(1).split('?')[0];
const yearOf = () => { const y = +q().get('y'); return T.years.includes(y) ? y : T.years[0]; };
const href = (x, by) => { const p = new URLSearchParams(); if (x.y !== T.years[0]) p.set('y', x.y); if (by) p.set('by', by); return `#twins-${x.id}${p.toString() ? '?' + p : ''}`; };
const season = x => `<a href="#ts-${esc(x.id)}-${x.y}">${F.tmb(x.code)}${x.y} ${esc(x.name)}</a>`;
function setQ(o) {
  const p = q();
  for (const [k, v] of Object.entries(o)) v ? p.set(k, v) : p.delete(k);
  history.replaceState(null, '', '#' + page() + (p.toString() ? '?' + p : ''));
  F.route(true);
}
const select = (key, label, opts, cur) => `<label class="small">${label} <select data-twsel="${key}">${opts.map(([v, l]) => `<option value="${esc(v)}"${String(v) === String(cur) ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
const controls = (y, by, t) => `<div class="controls">${select('y', 'Season', T.years.map(x => [x, x]), y)}${select('t', 'Team', [['', 'Every team'], ...T.t.filter(x => x.y === y).map(x => [x.id, x.name]).sort((a, b) => a[1].localeCompare(b[1]))], t)}</div>
  <div class="controls">${F.seg('twby', BY, by, 'Compare')}</div>`;
const soFar = y => T.now?.season === y ? ` through week ${T.now.wk}` : '';
const NOTE = "Each team is compared with the rest of its own season first, so eras with more passing or scoring don't get in the way.";

function leagueView(y, by) {
  const rows = T.t.filter(x => x.y === y).sort((a, b) => wp(b) - wp(a) || (b.pf - b.pa) - (a.pf - a.pa));
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#teams">← Teams</a><h1>Season twins</h1><p>Every team in ${y}${soFar(y)}, matched with the season since 1999 that played most like it, and how that one ended. Click a team for its ten closest twins.</p></div></section>
  <section class="sec"><div class="wrap">${controls(y, by, '')}<div class="stack"><div class="card flush scroll"><h2>Closest twin for every team${by ? `, ${G[by].toLowerCase()} only` : ''}</h2>
    <table><thead><tr><th class="l stk">Team</th><th>Record</th><th class="l">Closest twin</th><th>Match</th><th>Record</th><th class="l">How it ended</th></tr></thead><tbody>${rows.map(me => { const { x, m } = twins(me, by)[0];
      return `<tr><td class="l stk"><a href="${href(me, by)}">${F.tmb(me.code)}${esc(me.name)}</a></td><td>${rec(me)}</td><td class="l">${season(x)}</td><td><b>${pct(m)}</b></td><td>${rec(x)}</td><td class="l ${endCls(x.po)}">${esc(end(x.po))}</td></tr>`; }).join('')}</tbody></table>
    <p class="note">${NOTE}</p></div>${how()}</div></div></section>`;
}
const how = () => `<div class="card"><h2>How twins are found</h2><p>Three things count equally: seven numbers for the offense, the same seven for the defense, and five for play style (how often they pass, how deep they throw, how fast they play, and how often they go for it on fourth down). ${NOTE}</p>
  <p>Two seasons picked at random are about a <b>50% match</b>. Anything over 75% is a close twin, and 100% would be the same season twice.</p>
  <p class="note">Wins, scores, and playoff results aren't part of the match, so a twin can have a very different record. Regular season only, from nflverse. <a href="/how-it-works/#team-and-game-charts">The exact formula</a>.</p></div>`;

// the side by side: one line for each number, with a dot for each team on a scale of standard deviations
function versus(me, x) {
  const at = z => (Math.max(-250, Math.min(250, z)) + 250) / 5, words = z => { const a = Math.abs(z); return a < 25 ? 'about average' : `${a < 75 ? 'a bit' : a < 150 ? 'well' : 'far'} ${z > 0 ? 'above' : 'below'} average`; };
  return Object.entries(G).map(([g, l]) => `<h3>${l}</h3>${g === 'def' ? '<p class="mute small">What their opponents did against them.</p>' : ''}<div class="tw-fp">${T.f.map((f, i) => {
    if (f.g !== g) return ''; const a = me.z[i], b = x.z[i]; if (a == null || b == null) return '';
    // for numbers where lower is better, flip the line so the right side is always the good side
    const s = f.good < 0 ? -1 : 1;
    return `<div data-tip="${esc(`${me.y} ${me.name}: ${words(a)}. ${x.y} ${x.name}: ${words(b)}.`)}"><span>${esc(f.l)}</span><i class="tw-tr"><u></u><b class="a" data-s="left:${at(a * s).toFixed(1)}%"></b><b class="b" data-s="left:${at(b * s).toFixed(1)}%"></b></i><span class="vh">${esc(`${me.name} ${words(a)}, ${x.name} ${words(b)}`)}</span></div>`; }).join('')}</div>
    <p class="tw-ax small mute"><span>${g === 'sty' ? 'Less' : 'Worse'}</span><span>Average</span><span>${g === 'sty' ? 'More' : 'Better'}</span></p>`).join('');
}

function teamView(me, by) {
  const all = twins(me, by), ten = all.slice(0, 10), pick = ten.find(t => t.x.key === q().get('with')) || ten[0], far = all[all.length - 1];
  const made = ten.filter(t => t.x.po), sb = ten.filter(t => /Super Bowl/.test(t.x.po)), won = ten.filter(t => /^Won/.test(t.x.po));
  const w17 = ten.reduce((s, t) => s + wp(t.x), 0) / ten.length, later = ten.filter(t => t.x.next), n17 = later.reduce((s, t) => s + wp(t.x.next), 0) / (later.length || 1);
  const up = later.filter(t => wp(t.x.next) > wp(t.x)).length;
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#twins${me.y !== T.years[0] ? '?y=' + me.y : ''}">← Every team</a><p class="pv-k">Season twins, ${me.y}${soFar(me.y)}</p><h1>${F.tmb(me.code)}${esc(me.name)}</h1>
    <p>The closest match for ${me.y === T.now?.season ? 'this' : 'the ' + me.y} ${esc(me.name)} team (${rec(me)}) is the ${ten[0].x.y} ${esc(ten[0].x.name)}${ten[0].x.coach ? `, coached by ${esc(ten[0].x.coach)}` : ''}${ten[0].x.qb ? `, with ${esc(ten[0].x.qb)} at quarterback` : ''}. They went ${rec(ten[0].x)} and ${ten[0].x.po ? esc(ten[0].x.po[0].toLowerCase() + ten[0].x.po.slice(1)).replace(/(lost|won) /, '$1 the ') : 'missed the playoffs'}.</p>
    <p class="mt pl-links"><a class="btn on" href="#t-${esc(me.id)}">${esc(F.D.T[me.id].name)} team page</a> <a class="btn" href="#ts-${esc(me.id)}-${me.y}">${me.y} season page</a></p>
    <div class="figs"><div class="fig"><b>${made.length} of 10</b><span>Twins that made the playoffs</span></div><div class="fig"><b>${sb.length} of 10</b><span>Reached the Super Bowl</span><small>${won.length} won it</small></div>
      <div class="fig"><b>${F.f1(w17 * 17)}</b><span>Average wins</span><small>over 17 games</small></div><div class="fig"><b>${later.length ? F.f1(n17 * 17) : '–'}</b><span>Average wins a year later</span><small>${later.length ? `${up} of ${later.length} got better` : 'no season after yet'}</small></div></div></div></section>
  <section class="sec"><div class="wrap">${controls(me.y, by, me.id)}<div class="stack">
    <div class="card flush scroll"><h2>The ten closest seasons${by ? `, ${G[by].toLowerCase()} only` : ''}</h2><table><thead><tr><th class="l stk">Season</th><th>Match</th><th><span class="vh">Compare</span></th><th>Record</th><th class="l">How it ended</th><th class="l">Coach</th><th class="l">Quarterback</th><th class="l">A year later</th></tr></thead>
      <tbody>${ten.map(t => `<tr class="${t === pick ? 'me' : ''}"><td class="l stk">${season(t.x)}</td><td><b>${pct(t.m)}</b></td><td><button class="btn" data-twwith="${esc(t.x.key)}" aria-pressed="${t === pick}" aria-label="Compare with the ${t.x.y} ${esc(t.x.name)}">Compare</button></td><td>${rec(t.x)}</td><td class="l ${endCls(t.x.po)}">${esc(end(t.x.po))}</td><td class="l">${esc(t.x.coach)}</td><td class="l">${esc(t.x.qb)}</td><td class="l">${t.x.next ? `${rec(t.x.next)}<span class="mute small">, ${esc(end(t.x.next.po).toLowerCase().replace('super bowl', 'Super Bowl'))}</span>` : '<span class="mute">Still to come</span>'}</td></tr>`).join('')}</tbody></table>
      <p class="note">Quarterback is whoever threw the most passes, and coach is whoever coached the most games. ${over(me) ? '' : "This is a look back, not a prediction: the picks and playoff odds pages use a rating model instead. "}Wins and playoff results aren't used to find twins.</p></div>
    <div class="card" id="tw-vs"><h2>Side by side with the ${pick.x.y} ${esc(pick.x.name)}</h2><p class="tw-key"><span><b class="a"></b>${me.y} ${esc(me.name)}</span><span><b class="b"></b>${pick.x.y} ${esc(pick.x.name)}</span></p>${versus(me, pick.x)}</div>
    <div class="card"><h2>The opposite</h2><p>The season that played least like this one is the ${season(far.x)} (${rec(far.x)}, ${esc(end(far.x.po).toLowerCase().replace('super bowl', 'Super Bowl'))}). Match: ${pct(far.m)}.</p></div>
    ${how()}
  </div></div></section>`;
}
const match = h => h.split('?')[0] === 'twins' || /^twins-[a-z]{2,3}$/i.test(h.split('?')[0]);
F.pages.push({ id: 'twins', match, nav: 'teams', need: () => T ? null : load(), view: h => {
  if (!T.t.length) return `<section class="sec"><div class="wrap">${F.empty('No twins yet', 'They appear after the next data refresh.')}</div></section>`;
  const id = h.split('?')[0].slice(6).toUpperCase(), y = yearOf(), by = G[q().get('by')] ? q().get('by') : '';
  if (!id) return leagueView(y, by);
  if (!F.D.T[id]) return F.notFound();
  const me = T.by[`${y}-${id}`];
  return me ? teamView(me, by) : `<section class="sec"><div class="wrap">${controls(y, by, '')}${F.empty('No team that season', `The ${esc(F.D.T[id].name)} didn't play in ${y}. Pick another season.`)}</div></section>`;
} });

function card(id, y, here) {
  if (!T) { load().then(() => { if (here()) F.reroute(); }); return ''; }
  const me = T.by[`${y}-${id}`]; if (!me) return '';
  const ten = twins(me).slice(0, 10), n = ten.filter(t => t.x.po).length;
  return `<div class="card"><div class="head"><h2>Season twins</h2><a class="more" href="${href(me)}">All ten</a></div><p class="mute small">The seasons since 1999 that played most like this one.</p>
    <ol class="tw-l">${ten.slice(0, 5).map(t => `<li><b>${pct(t.m)}</b><div>${season(t.x)}<small class="mute">${rec(t.x)}, ${esc(end(t.x.po).toLowerCase().replace('super bowl', 'Super Bowl'))}</small></div></li>`).join('')}</ol>
    <p class="note">${n} of the ten closest twins made the playoffs.</p></div>`;
}
(F.slots.team ||= []).push(t => card(t.id, F.D.meta.season, () => F.onTeam(t.id, 1)));
(F.slots.teamPast ||= []).push(p => card(p.id, p.y, () => location.hash.toLowerCase().startsWith('#ts-') && location.hash.endsWith('-' + p.y)));
// a button at the top of every team page, to that season's twins (the all-seasons page goes to this season's)
(F.slots.teamActs ||= []).push((t, on) => { const y = on === 'past' && location.hash.match(/-(\d{4})$/)?.[1];
  return `<a class="btn" href="#twins-${esc(t.id)}${y ? '?y=' + y : ''}"><span class="bi" aria-hidden="true">👯</span>Season twins</a>`; });

document.addEventListener('click', e => {
  const b = e.target.closest('[data-twby],[data-twwith]'); if (!b) return;
  if (b.dataset.twby !== undefined) setQ({ by: b.dataset.twby, with: '' }); else { setQ({ with: b.dataset.twwith }); document.getElementById('tw-vs')?.scrollIntoView({ block: 'start' }); }
});
document.addEventListener('change', e => {
  const k = e.target.dataset?.twsel; if (!k) return;
  const v = e.target.value;
  if (k === 't') { const p = q(); p.delete('with'); location.hash = `#twins${v ? '-' + v : ''}${p.toString() ? '?' + p : ''}`; return; }
  setQ({ y: +v === T.years[0] ? '' : v, with: '' });
});
F.search.push(x => /twin|most like|similar team|season(s)? like|played like/.test(x) ? [{ href: '#twins', l: 'Season twins', s: 'The past seasons each team plays most like, and how they ended' }] : []);
}
