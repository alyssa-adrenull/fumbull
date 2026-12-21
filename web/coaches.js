/* Coach pages (#coaches, #coach-<slug>): every head coach since 1999 with a career record, each season, playoff runs,
   the situations fans argue about (one-score games, favourite or underdog, December, after a loss, after a bye),
   records against other coaches, and links to the same coach's fourth down grades and play-calling tendencies.
   Data: data/coaches.json from scripts/build_coaches.py (nfldata schedules and results). Also a line on team pages. */
{
const F = window.Fumbull, { esc } = F;
let C = null, busy = null;
const S = { sort: 'w', dir: -1, show: 'cur', q: '', team: 'ALL', conf: 'ALL' };
const nowT = t => F.FR[t] || t; // today's code for an old one (OAK -> LV)
const lastTeam = o => nowT(o.s.reduce((a, x) => x[0] >= a[0] ? x : a, o.s[0])[1]);
const re = () => F.route(true);
const load = () => busy ||= F.getJSON('coaches.json').then(d => { C = d || { c: {}, cur: 0, from: 1999 }; re(); });
const slug = F.slug;
const wl = r => r ? `${r[0]}-${r[1]}${r[2] ? '-' + r[2] : ''}` : '–';
const pct = r => r && r[0] + r[1] + r[2] ? (r[0] + r[2] / 2) / (r[0] + r[1] + r[2]) : null;
const pc = r => { const p = pct(r); return p == null ? '–' : p.toFixed(3).replace(/^0/, ''); };
const FIN = { '': '', WC: 'Lost wild card', DIV: 'Lost divisional', CON: 'Lost conference final', SB: 'Lost Super Bowl', 'Won SB': 'Won Super Bowl' };
const tot = o => o.s.reduce((a, s) => { a.w += s[2]; a.l += s[3]; a.t += s[4]; a.pw += s[10]; a.pl += s[11]; a.sb += s[12] === 'Won SB'; a.po += s[10] + s[11] > 0; a.yrs.add(s[0]); a.tm.add(s[1]); return a; }, { w: 0, l: 0, t: 0, pw: 0, pl: 0, sb: 0, po: 0, yrs: new Set(), tm: new Set() });
const find = sl => Object.keys(C.c).find(n => slug(n) === sl);
const has4 = new Set();
F.getJSON('fourth/index.json').then(d => { for (const n of Object.keys(d?.coaches || {})) has4.add(n); });

function listView() {
  const q = S.q.trim().toLowerCase(), confOf = t => F.D?.T[nowT(t)]?.conf;
  const rows = Object.entries(C.c).map(([n, o]) => ({ n, o, t: tot(o) })).filter(r => (S.show === 'all' || r.o.cur) && (!q || r.n.toLowerCase().includes(q))
    && (S.team === 'ALL' || [...r.t.tm].some(t => nowT(t) === S.team)) && (S.conf === 'ALL' || (r.o.cur ? [r.o.cur] : [...r.t.tm]).some(t => confOf(t) === S.conf)));
  rows.forEach(r => { r.w = r.t.w; r.g = r.t.w + r.t.l + r.t.t; r.p = pct([r.t.w, r.t.l, r.t.t]) || 0; r.y = r.t.yrs.size; r.pr = r.t.pw; r.ats = r.o.s.reduce((a, s) => [a[0] + s[7], a[1] + s[8]], [0, 0]); r.atp = r.ats[0] + r.ats[1] ? r.ats[0] / (r.ats[0] + r.ats[1]) : 0; r.one = pct(r.o.sp.one) || 0; });
  const k = S.sort;
  rows.forEach(r => { r.tmN = F.D?.T[r.o.cur || lastTeam(r.o)]?.name || lastTeam(r.o); });
  rows.sort((a, b) => k === 'n' ? a.n.localeCompare(b.n) * S.dir : k === 'tm' ? a.tmN.localeCompare(b.tmN) * S.dir || a.n.localeCompare(b.n) : ((a[k] ?? 0) - (b[k] ?? 0)) * S.dir);
  const th = (key, l, tip = '') => `<th${key === 'n' ? ' class="l stk"' : key === 'tm' ? ' class="l"' : ''}><button class="tdsort${S.sort === key ? ' on' + (S.dir > 0 ? ' up' : '') : ''}" data-chsort="${key}"${tip ? ` title="${esc(tip)}"` : ''}>${l}</button></th>`;
  const cur = Object.values(C.c).filter(o => o.cur).map(tot);
  const best = rows.filter(r => r.g >= 32).sort((a, b) => b.p - a.p)[0];
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#teams">← Teams</a><h1>Head coaches</h1><p>Every head coach's record since ${C.from}: regular season, playoffs, against the spread, and in one-score games. Click a coach for each season, the situations that define them, how they do against other coaches, and their fourth down grades.</p>
    <div class="figs"><div class="fig"><b>${cur.length}</b><span>Head coaches this season</span></div><div class="fig"><b>${cur.reduce((a, t) => a + t.sb, 0)}</b><span>Super Bowl wins among them since ${C.from}</span></div>${best ? `<div class="fig"><b>${pc([best.t.w, best.t.l, best.t.t])}</b><span>Best win rate, 2+ seasons</span><small>${esc(best.n)}</small></div>` : ''}<div class="fig"><b>${Object.keys(C.c).length}</b><span>Head coaches since ${C.from}</span></div></div></div></section>
  <section class="sec"><div class="wrap">
    <div class="controls"><label class="small">Search <input type="search" data-chq placeholder="Coach's name" value="${esc(S.q)}" autocomplete="off"></label>
      ${F.seg('chshow', [['cur', 'This season'], ['all', `Everyone since ${C.from}`]], S.show, 'Which coaches')}
      <label class="small">Team <select data-chsel="team"><option value="ALL">Any team</option>${Object.keys(F.D?.T || {}).sort((a, b) => F.D.T[a].name.localeCompare(F.D.T[b].name)).map(t => `<option value="${esc(t)}"${S.team === t ? ' selected' : ''}>${esc(F.D.T[t].name)}</option>`).join('')}</select></label>
      <label class="small">Conference <select data-chsel="conf">${[['ALL', 'Both conferences'], ['AFC', 'AFC'], ['NFC', 'NFC']].map(([v, l]) => `<option value="${v}"${S.conf === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
      <label class="small">Sort by <select data-chsel="sort">${[['w', 'Most wins'], ['p', 'Win %'], ['y', 'Most seasons'], ['pr', 'Playoff wins'], ['tm', 'Team'], ['n', 'Name'], ['atp', 'Against the spread'], ['one', 'One-score games']].map(([v, l]) => `<option value="${v}"${S.sort === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label></div>
    <div class="card flush scroll"><h2>${S.show === 'cur' ? `Head coaches, ${C.cur}` : `Every head coach since ${C.from}`}</h2><table><thead><tr>${th('n', 'Coach')}${th('tm', 'Teams', 'By current or most recent team')}${th('y', 'Seasons')}${th('w', 'Record')}${th('p', 'Win %')}${th('pr', 'Playoff wins')}<th>Playoff record</th><th>Super Bowls</th>${th('atp', 'Against the spread', 'Regular-season games covered, pushes left out')}${th('one', 'One-score games', 'Win rate in games decided by 8 points or fewer')}</tr></thead>
      <tbody>${rows.length ? '' : `<tr><td colspan="10" class="empty">No coach matches. Try another name, team, or conference${S.show === 'cur' ? `, or show everyone since ${C.from}` : ''}.</td></tr>`}${rows.map(r => `<tr><td class="l stk"><a href="#coach-${slug(r.n)}">${esc(r.n)}</a></td><td class="l">${[...r.t.tm].map(t => F.tLink(t)).join(', ')}</td><td>${r.y}</td><td><b>${wl([r.t.w, r.t.l, r.t.t])}</b></td><td>${pc([r.t.w, r.t.l, r.t.t])}</td><td>${r.t.pw}</td><td>${r.t.pw + r.t.pl ? wl([r.t.pw, r.t.pl, 0]) : '–'}</td><td>${r.t.sb || ''}</td><td>${wl([...r.ats, 0])}</td><td>${wl(r.o.sp.one)}</td></tr>`).join('')}</tbody></table></div>
    <p class="note">The team filter finds every coach who led that franchise; the conference filter uses each coach's current team (or, for past coaches, any team they led). Regular-season records unless it says playoffs. Results from nfldata, which starts in ${C.from}, so careers that began earlier are counted from ${C.from}. Interim coaches get their own games. <a href="/how-it-works/#team-and-game-charts">How it works</a>.</p>
  </div></section>`;
}

const SPL = [['one', 'One-score games', 'Decided by 8 points or fewer'], ['fav', 'As the favourite', 'By the closing spread'], ['dog', 'As the underdog', 'By the closing spread'], ['home', 'At home', ''], ['road', 'On the road', ''], ['div', 'Division games', ''], ['dec', 'December and January', 'Regular season'], ['after', 'After a loss', 'The next game'], ['rest', 'After a bye or long rest', '10 or more days off'], ['ot', 'Overtime', '']];

function coachView(sl) {
  const n = find(sl); if (!n) return F.notFound();
  const o = C.c[n], t = tot(o), all = [t.w, t.l, t.t], base = pct(all) || 0;
  const ats = o.s.reduce((a, s) => [a[0] + s[7], a[1] + s[8], a[2] + s[9]], [0, 0, 0]);
  const pf = o.s.reduce((a, s) => a + s[5], 0), pa = o.s.reduce((a, s) => a + s[6], 0), g = t.w + t.l + t.t;
  const splits = SPL.filter(([k]) => o.sp[k] && o.sp[k][0] + o.sp[k][1] + o.sp[k][2]).map(([k, l, tip]) => { const r = o.sp[k], p = pct(r), d = p - base;
    return `<tr><td class="l">${l}${tip ? ` <span class="mute small">${esc(tip)}</span>` : ''}</td><td><b>${wl(r)}</b></td><td>${pc(r)}</td><td class="${Math.abs(d) < 0.04 ? 'mute' : d > 0 ? 'good' : 'bad'}">${d >= 0 ? '+' : '−'}${Math.abs(Math.round(d * 1000)) / 10} pts</td></tr>`; }).join('');
  const team = o.cur || o.s[o.s.length - 1][1];
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#coaches">← Head coaches</a><h1>${esc(n)}</h1><p>${o.cur ? `Head coach of the ${esc(F.D.T[o.cur]?.name || o.cur)}. ` : ''}${t.yrs.size} season${t.yrs.size === 1 ? '' : 's'} as a head coach since ${C.from}${t.tm.size > 1 ? `, with ${[...t.tm].map(esc).join(', ')}` : ''}: ${wl(all)} in the regular season${t.pw + t.pl ? ` and ${wl([t.pw, t.pl, 0])} in the playoffs` : ''}${t.sb ? `, with ${t.sb} Super Bowl win${t.sb > 1 ? 's' : ''}` : ''}.</p>
    <div class="acts">${has4.has(n) ? `<a class="btn" href="#coach4-${slug(n)}"><span class="bi" aria-hidden="true">4️⃣</span>Fourth down grades</a>` : ''}${o.cur ? `<a class="btn" href="#tendencies-${esc(o.cur)}"><span class="bi" aria-hidden="true">🧭</span>Play-calling tendencies</a>` : ''}<a class="btn" href="#t-${esc(team)}">${esc(team)} team page</a></div>
    <div class="figs"><div class="fig"><b>${pc(all)}</b><span>Regular-season win rate</span><small>${wl(all)}</small></div><div class="fig"><b>${t.po}</b><span>Playoff trips</span><small>${t.pw + t.pl ? wl([t.pw, t.pl, 0]) + ' in the playoffs' : 'none yet'}</small></div><div class="fig"><b>${wl(ats)}</b><span>Against the spread</span><small>regular season</small></div><div class="fig"><b>${g ? F.sgn((pf - pa) / g, 1) : '–'}</b><span>Point margin per game</span></div></div></div></section>
  <section class="sec"><div class="wrap"><div class="stack">
    <div class="card flush scroll"><h2>Season by season</h2><table><thead><tr><th class="l">Season</th><th class="l">Team</th><th>Record</th><th>Points for</th><th>Points against</th><th>Against the spread</th><th class="l">Playoffs</th></tr></thead><tbody>${[...o.s].reverse().map(s => `<tr><td class="l"><a href="#ts-${esc(s[1].toLowerCase())}-${s[0]}">${s[0]}</a></td><td class="l">${F.tLink(s[1])}</td><td><b>${wl([s[2], s[3], s[4]])}</b></td><td>${s[5]}</td><td>${s[6]}</td><td>${wl([s[7], s[8], s[9]])}</td><td class="l">${s[10] + s[11] ? `${esc(FIN[s[12]] || 'Made the playoffs')} <span class="mute small">(${wl([s[10], s[11], 0])})</span>` : ''}</td></tr>`).join('')}</tbody></table></div>
    <div class="card flush scroll"><h2>Situations</h2><table><thead><tr><th class="l">Games</th><th>Record</th><th>Win %</th><th>Against their usual</th></tr></thead><tbody>${splits}</tbody></table><p class="note">Regular season and playoffs together, except December. "Against their usual" is the win rate minus their regular-season win rate, in percentage points.</p></div>
    ${o.vs.length ? `<div class="card flush scroll"><h2>Against other head coaches</h2><table><thead><tr><th class="l">Coach</th><th>Games</th><th>Record</th></tr></thead><tbody>${o.vs.map(v => `<tr><td class="l">${C.c[v[0]] ? `<a href="#coach-${slug(v[0])}">${esc(v[0])}</a>` : esc(v[0])}</td><td>${v[1] + v[2] + v[3]}</td><td><b>${wl(v.slice(1))}</b></td></tr>`).join('')}</tbody></table><p class="note">The coaches they've faced most since ${C.from}, playoffs included.</p></div>` : ''}
  </div><p class="note">From nfldata schedules and results since ${C.from}. Against the spread uses the closing line. <a href="/how-it-works/#team-and-game-charts">How it works</a>.</p></div></section>`;
}

function view(h) {
  if (!C) { load(); return F.loadingHTML('Loading head coaches…'); }
  if (!Object.keys(C.c).length) return F.empty('No coach records yet', 'Coach pages appear after the next data refresh.');
  if (h.startsWith('coach-')) return coachView(h.slice(6));
  return listView();
}
// Team page: the head coach's line, linking to their page.
(F.slots.teamActs ||= []).push((t, on) => {
  if (on === 'past') return ''; // teamseason.js names that season's coaches
  if (!C) { load(); return ''; }
  const n = Object.keys(C.c).find(k => C.c[k].cur === t.id); if (!n) return '';
  return `<a class="btn" href="#coach-${slug(n)}" title="${esc(n)}'s career record">Coach: ${esc(n)}</a>`;
});
F.coachSlug = slug;

document.addEventListener('click', e => {
  const b = e.target.closest('[data-chsort],[data-chshow]'); if (!b) return;
  if (b.dataset.chshow) S.show = b.dataset.chshow;
  else { const k = b.dataset.chsort; if (S.sort === k) S.dir = -S.dir; else { S.sort = k; S.dir = k === 'n' ? 1 : -1; } }
  re();
});
document.addEventListener('change', e => { const k = e.target.dataset?.chsel; if (!k) return; S[k] = e.target.value; if (k === 'sort') S.dir = e.target.value === 'n' || e.target.value === 'tm' ? 1 : -1; if (k === 'team' && e.target.value !== 'ALL') S.show = 'all'; re(); });
document.addEventListener('input', e => { if (e.target.dataset?.chq === undefined) return; const p = e.target.selectionStart; S.q = e.target.value; re(); const el = document.querySelector('[data-chq]'); if (el) { el.focus(); try { el.setSelectionRange(p, p); } catch {} } });
F.pages.push({ id: 'coaches', match: h => h === 'coaches' || h.startsWith('coach-'), nav: 'teams', view });
F.search.push(q => {
  const out = /\bcoach/.test(q) ? [{ href: '#coaches', l: 'Head coaches', s: 'Career records, playoffs, and situations for every coach since 1999' }] : [];
  if (C && q.length >= 3) for (const n of Object.keys(C.c)) if (n.toLowerCase().includes(q) && out.length < 5) out.push({ href: `#coach-${slug(n)}`, l: n, s: 'Head coach' });
  return out;
});
}
