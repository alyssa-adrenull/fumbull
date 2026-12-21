/* Offseason team needs (#needs, #needs-<team>, and a card on team pages): every team's position groups
   ranked 1-32 from this season's play-by-play, weakest first, plus ageing starters at QB, RB, WR and
   TE. Data: data/needs.json from scripts/build_needs.py (daily). Stats only: it knows nothing about
   contracts, free agency, or injuries, and the page says so. */
{
const F = window.Fumbull, { esc } = F;
let N = null, busy = null;
const load = () => busy ||= F.getJSON('needs.json').then(d => { N = d || { units: [], teams: {}, lg: {} }; });
const OLD = { QB: 35, RB: 28, WR: 31, TE: 32 };
const UPOS = { qb: 'QB', rb: 'RB', wr: 'WR', te: 'TE' };
const FMTS = {
  epa: x => x == null ? '–' : (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x).toFixed(2),
  pct: x => x == null ? '–' : (x * 100).toFixed(1) + '%',
  pts: x => x == null ? '–' : (x > 0 ? '+' : '') + x.toFixed(1),
  f1: x => x == null ? '–' : x.toFixed(1)
};
const name = id => F.D.T[id]?.name || id;
const ord = n => F.ord(n);
const tone = r => r >= 25 ? 'bad' : r >= 21 ? 'warn' : r <= 8 ? 'good' : '';
// Needs for one team: groups ranked 21st or worse, worst first, plus ageing starters in groups that are otherwise fine.
function needsOf(id, d = N) {
  const t = d.teams[id]; if (!t) return [];
  const out = d.units.map(u => ({ u, r: t.u[u.id][0], s: t.u[u.id][1] })).filter(x => x.r >= 21).sort((a, b) => b.r - a.r).map(x => ({ ...x, why: 'rank' }));
  for (const [uid, ps] of Object.entries(UPOS)) {
    const l = t.lead?.[ps]; if (!t.u[uid] || !l || l[2] == null || l[2] < OLD[ps]) continue;
    const hit = out.find(x => x.u.id === uid);
    if (hit) hit.old = l; else out.push({ u: d.units.find(u => u.id === uid), r: t.u[uid][0], why: 'age', old: l });
  }
  return out;
}
const chip = x => `<span class="pill ${x.why === 'age' ? 'q' : x.r >= 25 ? 'out' : 'q'}">${esc(x.u.l)}${x.why === 'age' ? ' (age)' : ''}</span>`;
function leagueView() {
  const ids = Object.keys(N.teams).sort((a, b) => name(a).localeCompare(name(b)));
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#teams">← Teams</a><h1>Offseason team needs</h1><p>Where every team was weakest in ${N.season}, from the play-by-play: each position group ranked 1 to 32 (1 is best). Groups ranked 21st or worse are listed as needs, and so are starters at an age when players usually decline. Click a team for the details.</p>
    <p class="mt pl-links"><a class="btn" href="#draft"><span class="bi" aria-hidden="true">📋</span>${N.season + 1} draft kit</a> <a class="btn" href="#defense"><span class="bi" aria-hidden="true">🛡️</span>Defense deep dive</a></p></div></section>
  <section class="sec"><div class="wrap stack"><div class="card flush scroll"><h2>Every team</h2>
    <table class="tdt nd-t"><thead><tr><th class="l stk">Team</th><th class="l">Biggest needs</th>${N.units.map(u => `<th title="${esc(u.m.map(m => m[1]).join(', '))}">${esc(u.l)}</th>`).join('')}</tr></thead><tbody>
    ${ids.map(id => { const t = N.teams[id], ns = needsOf(id);
      return `<tr><td class="l stk"><a href="#needs-${esc(id)}">${F.tmb(id)}${esc(name(id))}</a></td><td class="l nd-chips">${ns.length ? ns.slice(0, 4).map(chip).join(' ') : '<span class="mute small">No glaring holes</span>'}</td>${N.units.map(u => `<td class="${tone(t.u[u.id][0])}">${t.u[u.id][0]}</td>`).join('')}</tr>`; }).join('')}
    </tbody></table>
    <p class="note">Ranks, 1 = best. Red: 25th or worse. Orange: 21st to 24th. Green: top 8. Offense groups use the team's own plays (QB: EPA per dropback and CPOE; RB: EPA and success per RB carry; WR and TE: EPA and yards per target; line: sacks, QB hits, and stuffed RB runs allowed). Defense groups use what opponents did against them. This is stats only: it doesn't know about contracts, free agency, injuries, or who is already on the way.</p></div></div></section>`;
}
function unitCard(id, x) {
  const t = N.teams[id], u = x.u;
  const rows = u.m.map(([k, l, hi, fm]) => { const v = t.m[k], lg = N.lg[k], better = v != null && (hi ? v >= lg : v <= lg);
    return `<div><span>${esc(l)}</span><b class="${v == null ? '' : better ? 'good' : 'bad'}">${FMTS[fm](v)}</b><small class="mute">league ${FMTS[fm](lg)}</small></div>`; }).join('');
  const lead = UPOS[u.id] && t.lead?.[UPOS[u.id]];
  const ld = lead ? `<p class="small">Lead ${UPOS[u.id]}: <a href="#p-${esc(lead[0])}">${esc(lead[1])}</a>${lead[2] != null ? `, age ${lead[2]}` : ''}${lead[2] != null && lead[2] >= OLD[UPOS[u.id]] ? ' <span class="pill q">age</span>' : ''}</p>` : '';
  return `<div class="card nd-u"><div class="head"><h2>${esc(u.l)}</h2><span class="pill ${({ bad: 'out', warn: 'q', good: 'good' })[tone(x.r)] || ''}">${ord(x.r)} of 32</span></div><div class="kv">${rows}</div>${ld}</div>`;
}
function teamView(id) {
  const t = N.teams[id]; if (!t) return F.notFound ? F.notFound() : '';
  const ns = needsOf(id), all = N.units.map(u => ({ u, r: t.u[u.id][0] })).sort((a, b) => b.r - a.r);
  const lineTxt = ns.length ? `Biggest needs: ${ns.map(x => x.u.l.toLowerCase() + (x.why === 'age' ? ` (starter is ${x.old[2]})` : ` (${ord(x.r)})`)).join(', ')}.` : 'No group ranked 21st or worse and no ageing starters: no glaring holes on paper.';
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#needs">← All teams' needs</a><h1>${F.tmb(id)}${esc(name(id))}: offseason needs</h1><p>${esc(lineTxt)}</p>
    <p class="mt pl-links"><a class="btn" href="#t-${esc(id)}">Team page</a> <a class="btn" href="#defense-${esc(id)}"><span class="bi" aria-hidden="true">🛡️</span>Defense deep dive</a></p></div></section>
  <section class="sec"><div class="wrap"><div class="grid2 nd-grid">${all.map(x => unitCard(id, x)).join('')}</div>
    <p class="note">Weakest group first. Ranks are 1 to 32 (1 = best), from ${N.season} play-by-play, regular season and playoffs. Green numbers beat the league average, red ones trail it. Stats only: contracts, free agency, and injuries aren't counted.</p></div></section>`;
}
function view(h) {
  if (!Object.keys(N.teams || {}).length) return `<section class="sec"><div class="wrap">${F.empty('No play-by-play yet', 'Team needs fill in once this season\'s play-by-play is in.')}</div></section>`;
  return h.startsWith('needs-') ? teamView(h.slice(6).toUpperCase()) : leagueView();
}
F.slots.team = [...(F.slots.team || []), tm => {
  if (!N) { load().then(() => { if (F.onTeam(tm.id, 1)) F.route(true); }); return ''; }
  return N.teams[tm.id] ? card(needsOf(tm.id), 32, tm.id) : '';
}];
F.slots.teamPast = [...(F.slots.teamPast || []), p => p.X.needs.teams[p.id] ? card(needsOf(p.id, p.X.needs), p.n, '', p.X.needs.units.some(u => u.id === 'wr') ? '' : 'Receivers and tight ends aren\'t ranked for 2003 to 2008, when the play by play didn\'t say who an incomplete pass was meant for.') : ''];
function card(ns, n, link, note = '') {
  return `<div class="card"><div class="head"><h2>Offseason needs</h2>${link ? `<a class="more" href="#needs-${esc(link)}">All position groups</a>` : ''}</div>
    ${ns.length ? `<p>${ns.map(chip).join(' ')}</p><p class="small mute">${ns.map(x => x.why === 'age' ? `${esc(x.u.l)}: starter ${esc(x.old[1])} is ${x.old[2]}` : `${esc(x.u.l)}: ${ord(x.r)} of ${n}`).join(' · ')}</p>` : '<p class="mute">No group ranked 21st or worse this season.</p>'}${note ? `<p class="note">${note}</p>` : ''}</div>`;
}
F.pages.push({ id: 'needs', match: h => h === 'needs' || h.startsWith('needs-'), nav: 'teams', need: () => N ? null : load(), view });
F.search.push(q => /need|offseason|hole|weakness|draft need/.test(q) ? [{ href: '#needs', l: 'Offseason team needs', s: 'Each team\'s weakest position groups' }] : []);
}
