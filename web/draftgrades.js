/* Draft class report cards (#draftgrades, #draftgrades-<year>, #draftgrades-<team>, #draftclass-<team>-<year>): how
   every team's draft class since 2000 turned out. Each pick is worth its player's career Approximate Value; what the
   slot should have given comes from the same class, so every year is graded on its own curve, and the 32 classes
   get letters from A+ to F. Data: data/draftgrades/ from scripts/build_draftgrades.py (nflverse draft picks with Pro
   Football Reference's AV). Also a button on team pages. */
{
const F = window.Fumbull, { esc } = F;
let I = null, busy = null;
const Y = {}, ybusy = {};
const re = () => F.route(true);
const load = () => busy ||= F.getJSON('draftgrades/index.json').then(d => { I = d || { years: [], t: {}, early: [] }; re(); });
const loadY = y => ybusy[y] ||= F.getJSON(`draftgrades/${y}.json`).then(d => { Y[y] = d || { p: [] }; re(); });
const gc = g => g[0] === 'A' ? 'good' : g[0] === 'B' ? '' : g[0] === 'C' ? 'mute' : 'bad';
const badge = g => `<span class="fd-g fd-${g[0]}" title="Grade ${esc(g)}">${esc(g)}</span>`;
const sg = v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(Math.round(v));
const tName = t => F.D.T[t]?.name || t;
const done = () => I.years.filter(y => !I.early.includes(y));
const vb = v => v ? `<span class="pill${v === 'Bust' ? ' out' : ''}">${v}</span>` : '';
const yearSel = y => `<label>Draft class <select data-dgyear>${[...I.years].reverse().map(x => `<option value="${x}" ${x === y ? 'selected' : ''}>${x}${I.early.includes(x) ? ' (early)' : ''}</option>`).join('')}</select></label>`;
const teamSel = t => `<label>Team <select data-dgteam><option value="">All teams</option>${F.D.teams.map(x => `<option value="${x.id}" ${x.id === t ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>`;
const pickName = p => p[12] ? `<a href="#c-${esc(p[12])}">${esc(p[3])}</a>` : esc(p[3]);
const early = y => I.early.includes(y) ? `<p class="note">Early grade: the ${y} class has only played ${I.years[I.years.length - 1] - y + 1} season${I.years[I.years.length - 1] - y ? 's' : ''}, so this can still swing a lot.</p>` : '';

function yearView(y) {
  const T = I.t[y]; if (!T) return F.notFound();
  if (!Y[y]) { loadY(y); return F.loadingHTML(`Loading the ${y} draft…`); }
  const ps = Y[y].p, top = {};
  for (const p of ps) if (!top[p[0]] || p[6] > top[p[0]][6]) top[p[0]] = p;
  const rows = Object.entries(T).sort((a, b) => a[1][2] - b[1][2]);
  const steals = ps.filter(p => p[13] === 'Steal' || p[13] === 'Star').sort((a, b) => (b[6] - b[7]) - (a[6] - a[7])).slice(0, 8);
  const busts = ps.filter(p => p[13] === 'Bust').slice(0, 8);
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#draftgrades">← Draft report cards</a><h1>${y} draft report cards</h1><p>All 32 draft classes from ${y}, graded on what their players went on to do against what the same picks gave everyone else that year. Click a team for its picks.</p>
    <div class="figs"><div class="fig"><b>${esc(rows[0][0])}</b><span>Best class</span><small>${sg(rows[0][1][0])} AV over expected</small></div><div class="fig"><b>${esc(rows[rows.length - 1][0])}</b><span>Weakest class</span><small>${sg(rows[rows.length - 1][1][0])} AV under expected</small></div><div class="fig"><b>${ps.length}</b><span>Picks</span></div></div></div></section>
  <section class="sec"><div class="wrap">
    <div class="controls">${yearSel(y)}${teamSel('')}</div>
    ${early(y)}
    <div class="stack"><div class="card flush scroll"><h2>Every class, ${y}</h2><table><thead><tr><th class="l stk">Team</th><th>Grade</th><th>Rank</th><th>Picks</th><th>Career AV</th><th>Expected</th><th>Over expected</th><th class="l">Best pick</th></tr></thead>
      <tbody>${rows.map(([t, r]) => `<tr><td class="l stk"><a href="#draftclass-${esc(t.toLowerCase())}-${y}">${esc(tName(t))}</a></td><td>${badge(r[1])}</td><td>${r[2]}</td><td>${r[3]}</td><td>${r[4]}</td><td>${r[5]}</td><td class="${gc(r[1])}"><b>${sg(r[0])}</b></td><td class="l small">${top[t] ? `${pickName(top[t])}, ${esc(top[t][4])} (round ${top[t][1]})` : ''}</td></tr>`).join('')}</tbody></table></div>
    ${steals.length ? `<div class="card flush scroll"><h2>Steals and stars</h2><table><thead><tr><th class="l">Player</th><th>Team</th><th>Pick</th><th>Career AV</th><th>Expected</th><th>Pro Bowls</th></tr></thead><tbody>${steals.map(p => `<tr><td class="l">${pickName(p)} <span class="mute small">${esc(p[4])}</span> ${vb(p[13])}</td><td>${F.tLink(p[0])}</td><td>${p[2]}</td><td><b>${p[6]}</b></td><td>${Math.round(p[7])}</td><td>${p[8] || ''}</td></tr>`).join('')}</tbody></table></div>` : ''}
    ${busts.length ? `<div class="card flush scroll"><h2>Early picks that missed</h2><table><thead><tr><th class="l">Player</th><th>Team</th><th>Pick</th><th>Career AV</th><th>Expected</th><th>Games</th></tr></thead><tbody>${busts.map(p => `<tr><td class="l">${pickName(p)} <span class="mute small">${esc(p[4])}</span></td><td>${F.tLink(p[0])}</td><td>${p[2]}</td><td><b>${p[6]}</b></td><td>${Math.round(p[7])}</td><td>${p[10]}</td></tr>`).join('')}</tbody></table></div>` : ''}</div>
    <p class="note">AV is Approximate Value, from nflverse's draft data, one number for a player's whole career at any position. Expected is what a pick in that slot got in the same class. <a href="/how-it-works/#history-and-draft-charts">How it works</a>.</p>
  </div></section>`;
}

function teamView(t) {
  if (!F.D.T[t]) return F.notFound();
  const rows = I.years.map(y => [y, I.t[y]?.[t]]).filter(x => x[1]).reverse();
  const fin = rows.filter(([y]) => !I.early.includes(y)), avgRank = fin.length ? fin.reduce((a, [, r]) => a + r[2], 0) / fin.length : 0;
  const best = [...fin].sort((a, b) => a[1][2] - b[1][2])[0], worst = [...fin].sort((a, b) => b[1][2] - a[1][2])[0];
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#t-${esc(t)}">← ${esc(tName(t))}</a><h1>${esc(tName(t))} draft report cards</h1><p>Every ${esc(tName(t))} draft class since ${I.years[0]}, graded against the other 31 teams that year. Click a year for the picks.</p>
    <div class="figs">${best ? `<div class="fig"><b>${best[0]}</b><span>Best class</span><small>${best[1][1]}, ${F.ord(best[1][2])} of 32</small></div><div class="fig"><b>${worst[0]}</b><span>Weakest class</span><small>${worst[1][1]}, ${F.ord(worst[1][2])} of 32</small></div>` : ''}<div class="fig"><b>${avgRank ? avgRank.toFixed(1) : '–'}</b><span>Average rank</span><small>graded classes, 1 is best</small></div><div class="fig"><b>${fin.filter(([, r]) => r[1][0] === 'A').length}</b><span>A classes</span></div></div></div></section>
  <section class="sec"><div class="wrap">
    <div class="controls">${yearSel(0).replace(' selected', '')}${teamSel(t)}</div>
    <div class="card flush scroll"><h2>Every class</h2><table><thead><tr><th class="l">Class</th><th>Grade</th><th>Rank</th><th>Picks</th><th>Career AV</th><th>Expected</th><th>Over expected</th></tr></thead>
      <tbody>${rows.map(([y, r]) => `<tr><td class="l"><a href="#draftclass-${esc(t.toLowerCase())}-${y}">${y}</a>${I.early.includes(y) ? ' <span class="mute small">early</span>' : ''}</td><td>${badge(r[1])}</td><td>${r[2]}</td><td>${r[3]}</td><td>${r[4]}</td><td>${r[5]}</td><td class="${gc(r[1])}"><b>${sg(r[0])}</b></td></tr>`).join('')}</tbody></table></div>
    <p class="note">Franchises keep their history through moves (the Rams' St. Louis classes count for the Rams). <a href="/how-it-works/#history-and-draft-charts">How it works</a>.</p>
  </div></section>`;
}

function classView(t, y) {
  const r = I.t[y]?.[t]; if (!r) return F.notFound();
  if (!Y[y]) { loadY(y); return F.loadingHTML(`Loading the ${y} draft…`); }
  const ps = Y[y].p.filter(p => p[0] === t);
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#draftgrades-${esc(t.toLowerCase())}">← ${esc(tName(t))} draft classes</a><h1>${esc(tName(t))}, ${y} draft</h1><p>${badge(r[1])} ${F.ord(r[2])} of 32 teams in ${y}: ${ps.length} pick${ps.length === 1 ? '' : 's'} with ${r[4]} career AV, against ${r[5]} expected from the same slots.</p></div></section>
  <section class="sec"><div class="wrap">
    <div class="controls">${yearSel(y)}${teamSel(t)}</div>
    ${early(y)}
    <div class="card flush scroll"><h2>The picks</h2><table><thead><tr><th class="l stk">Player</th><th>Pos</th><th>Round</th><th>Pick</th><th class="l">College</th><th>Career AV</th><th>Expected</th><th>Games</th><th>Seasons started</th><th>Pro Bowls</th><th>All-Pro</th><th class="l"></th></tr></thead>
      <tbody>${ps.map(p => `<tr><td class="l stk">${pickName(p)}</td><td>${esc(p[4])}</td><td>${p[1]}</td><td>${p[2]}</td><td class="l small">${esc(p[5])}</td><td><b>${p[6]}</b></td><td>${Math.round(p[7])}</td><td>${p[10]}</td><td>${p[11]}</td><td>${p[8] || ''}</td><td>${p[9] || ''}</td><td class="l">${vb(p[13])}</td></tr>`).join('')}</tbody></table></div>
    <p class="note">Star: an All-Pro or three or more Pro Bowls. Steal: in the top tenth of the class for AV over expected. Missed: a first- or second-round pick with under a third of the AV his slot usually gives. <a href="/how-it-works/#history-and-draft-charts">How it works</a>.</p>
  </div></section>`;
}

function homeView() {
  const y = done()[done().length - 1];
  const list = (xs, h) => `<div class="card flush scroll"><h2>${h}</h2><table><thead><tr><th class="l">Class</th><th>Grade</th><th>Over expected</th></tr></thead><tbody>${xs.slice(0, 10).map(c => `<tr><td class="l"><a href="#draftclass-${esc(c[1].toLowerCase())}-${c[0]}">${esc(tName(c[1]))}, ${c[0]}</a></td><td>${badge(c[3])}</td><td class="${c[2] >= 0 ? 'good' : 'bad'}"><b>${sg(c[2])}</b></td></tr>`).join('')}</tbody></table></div>`;
  const avg = F.D.teams.map(t => { const xs = done().map(y => I.t[y]?.[t.id]).filter(Boolean); return [t.id, xs.length ? xs.reduce((a, r) => a + r[2], 0) / xs.length : 99, xs.filter(r => r[1][0] === 'A').length]; }).sort((a, b) => a[1] - b[1]);
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#teams">← Teams</a><h1>Draft class report cards</h1><p>How every team's draft classes since ${I.years[0]} turned out. Each class is graded on its players' careers against what the same picks gave the rest of the league that year, from A+ to F. Pick a year or a team.</p></div></section>
  <section class="sec"><div class="wrap">
    <div class="controls">${yearSel(0).replace(' selected', '')}${teamSel('')}</div>
    <p class="mt0"><a class="btn" href="#draftgrades-${y}">The ${y} classes</a> <a class="btn" href="#draftgrades-${I.years[I.years.length - 1]}">${I.years[I.years.length - 1]} (early grades)</a></p>
    <div class="grid2">${list(I.best, 'The best classes since ' + I.years[0])}${list(I.worst, 'The weakest classes')}</div>
    <div class="card flush scroll"><h2>Best drafting teams</h2><table><thead><tr><th class="l">Team</th><th>Average rank</th><th>A classes</th></tr></thead><tbody>${avg.map(([t, r, a]) => `<tr><td class="l"><a href="#draftgrades-${esc(t.toLowerCase())}">${F.tmb(t)}${esc(tName(t))}</a></td><td><b>${r.toFixed(1)}</b></td><td>${a}</td></tr>`).join('')}</tbody></table></div>
    <p class="note">Graded classes run ${I.years[0]} to ${y}; ${I.early.join(', ')} have early grades. <a href="/how-it-works/#history-and-draft-charts">How it works</a>.</p>
  </div></section>`;
}

function view(h) {
  if (!I) { load(); return F.loadingHTML('Loading draft report cards…'); }
  if (!I.years.length) return F.empty('No report cards yet', 'Draft report cards appear after the next data refresh.');
  let m;
  if ((m = h.match(/^draftclass-([a-z]{2,3})-(\d{4})$/))) return classView(m[1].toUpperCase(), +m[2]);
  if ((m = h.match(/^draftgrades-(\d{4})$/))) return yearView(+m[1]);
  if ((m = h.match(/^draftgrades-([a-z]{2,3})$/))) return teamView(m[1].toUpperCase());
  return homeView();
}
(F.slots.teamActs ||= []).push((t, on) => on === 'now' ? '' : `<a class="btn" href="#draftgrades-${esc(t.id.toLowerCase())}">Draft report cards</a>`);

document.addEventListener('change', e => {
  const el = e.target; if (!el.matches('[data-dgyear],[data-dgteam]')) return;
  const box = el.closest('.controls, .sidef') || document, yv = box.querySelector('[data-dgyear]')?.value, tv = box.querySelector('[data-dgteam]')?.value;
  const y = el.matches('[data-dgyear]') ? yv : (location.hash.match(/(\d{4})$/) || [])[1];
  const t = el.matches('[data-dgteam]') ? tv : (location.hash.match(/^#draft(?:class|grades)-([a-z]{2,3})/) || [])[1];
  location.hash = t && y ? `#draftclass-${t.toLowerCase()}-${y}` : t ? `#draftgrades-${t.toLowerCase()}` : y ? `#draftgrades-${y}` : '#draftgrades';
});
F.pages.push({ id: 'draftgrades', match: h => h === 'draftgrades' || /^draftgrades-([a-z]{2,3}|\d{4})$/.test(h) || /^draftclass-[a-z]{2,3}-\d{4}$/.test(h), nav: 'teams', view });
F.search.push(q => /draft (class|grade|report)|report card|best draft|worst draft/.test(q) ? [{ href: '#draftgrades', l: 'Draft class report cards', s: 'Every team\'s draft classes since 2000, graded' }] : []);
}
