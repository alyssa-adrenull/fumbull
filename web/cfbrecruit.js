/* Fumbull College recruiting: incoming freshmen (high school recruiting classes) and signing day.
   Data: web/data/cfb/recruiting/ from scripts/build_cfb_recruiting.py (CollegeFootballData.com, 247Sports Composite
   rankings), daily and every 3 hours on signing days.
   Route: #college-recruiting (signing day calendar and countdown, latest commitments and flips, team class rankings,
   and every ranked recruit with filters). Also adds a card to the college home page, a "Recruiting class" card to
   college team pages, and a recruiting profile card to college player pages. Uses the college data from cfb.js (F.cfb). */
{
const F = window.Fumbull;
const { esc, empty } = F;
const X = F.cfb;
const R = { idx: undefined, Y: {}, ids: {}, busy: {} };
const ru = { year: null, view: 'teams', q: '', tq: '', pos: '', stars: '', st: '', commit: '', conf: '', team: '', n: 100, tn: 50 };
const get = n => fetch('data/cfb/recruiting/' + n, { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error(n + ' ' + r.status); return r.json(); });
const loadIdx = () => R.busy.idx ||= get('index.json').then(d => { R.idx = d; }).catch(() => { R.idx = null; });
const loadYear = y => R.busy[y] ||= get(y + '.json').then(d => { R.Y[y] = d; }).catch(() => { R.Y[y] = null; });
const loadIds = k => R.busy['i' + k] ||= get(`ids/${k}.json`).then(d => { R.ids[k] = d; }).catch(() => { R.ids[k] = null; });

/* ---------- signing days ----------
   The NCAA calendar in use since 2025: the early signing period runs from the first Wednesday of December to that
   Friday (the December before a class enrolls), and National Signing Day is the first Wednesday of February.
   scripts/build_cfb_recruiting.py works them out the same way. */
const firstWed = (y, m) => { const d = new Date(Date.UTC(y, m, 1)); d.setUTCDate(1 + (3 - d.getUTCDay() + 7) % 7); return d; };
const iso = d => d.toISOString().slice(0, 10);
const signing = cls => { const es = firstWed(cls - 1, 11), ee = new Date(es); ee.setUTCDate(es.getUTCDate() + 2); return { cls, es: iso(es), ee: iso(ee), nsd: iso(firstWed(cls, 1)) }; };
const today = () => F.etDay();
const dayDiff = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const fmtDay = (s, o = { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) => new Date(s + 'T12:00:00Z').toLocaleDateString(undefined, { ...o, timeZone: 'UTC' });
const inDays = n => n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n > 0 ? `In ${n} days` : n === -1 ? 'Yesterday' : `${-n} days ago`;
// What's next on the calendar for the class signing now: the early period, National Signing Day, or the next class's early period.
function nextUp() {
  const t = today(), y = +t.slice(0, 4), cls = +t.slice(5, 7) <= 2 ? y : y + 1, S = signing(cls);
  if (t <= S.ee) return { S, k: t >= S.es ? 'early-on' : 'early', d: t >= S.es ? 0 : dayDiff(t, S.es) };
  if (t <= S.nsd) return { S, k: 'nsd', d: dayDiff(t, S.nsd) };
  const N = signing(cls + 1); return { S: N, k: 'early', d: dayDiff(t, N.es), after: S };
}
const nextTxt = n => n.k === 'early-on' ? `The early signing period is on now, through ${fmtDay(n.S.ee, { weekday: 'long', month: 'long', day: 'numeric' })}`
  : n.k === 'early' ? `The early signing period for the class of ${n.S.cls} opens ${fmtDay(n.S.es, { weekday: 'long', month: 'long', day: 'numeric' })}`
  : n.d === 0 ? 'Today is National Signing Day' : `National Signing Day is ${fmtDay(n.S.nsd, { weekday: 'long', month: 'long', day: 'numeric' })}`;

/* ---------- helpers ---------- */
const POS = [['', 'All positions'], ['QB', 'Quarterbacks'], ['RB', 'Running backs'], ['WR', 'Wide receivers'], ['TE', 'Tight ends'], ['OL', 'Offensive line'], ['DL', 'Defensive line and edge'], ['LB', 'Linebackers'], ['DB', 'Cornerbacks and safeties'], ['ATH', 'Athletes'], ['ST', 'Kickers, punters, and snappers']];
const grp = p => ({ PRO: 'QB', DUAL: 'QB', QB: 'QB', RB: 'RB', APB: 'RB', WR: 'WR', TE: 'TE', OT: 'OL', IOL: 'OL', OG: 'OL', OC: 'OL', EDGE: 'DL', DL: 'DL', SDE: 'DL', WDE: 'DL', DT: 'DL', LB: 'LB', ILB: 'LB', OLB: 'LB', CB: 'DB', S: 'DB', ATH: 'ATH', K: 'ST', P: 'ST', LS: 'ST' }[p] || '');
const POS_L = { PRO: 'Pro-style QB', DUAL: 'Dual-threat QB', APB: 'All-purpose back', IOL: 'Interior offensive line', OT: 'Offensive tackle', EDGE: 'Edge rusher', DL: 'Defensive line', ATH: 'Athlete', LS: 'Long snapper', CB: 'Cornerback', S: 'Safety', LB: 'Linebacker' };
const stars = n => n ? `<span class="rc-stars" title="${n}-star recruit" aria-label="${n} stars">${'★'.repeat(n)}</span>` : '<span class="mute small" title="Not rated yet">NR</span>';
const ht = v => { const n = Math.round(v || 0); return n ? `${Math.floor(n / 12)}-${n % 12}` : ''; };
const home = r => [r[6], r[7]].filter(Boolean).join(', ');
const school = (id, name) => id && X.C.T[id] ? `<a href="#college-t-${id}">${X.tmb(id)}${esc(X.C.T[id].school)}</a>` : name ? esc(name) : '<span class="mute">Uncommitted</span>';
const confOf = r => X.C.T[r[8]]?.conf || '';
const pts = v => v == null ? '–' : (+v).toFixed(1);
const avg = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0;
const nm = r => {
  const p = r[12] && X.C.P?.[r[12]];
  return p ? `<a href="#college-p-${esc(r[12])}" title="${esc(p[1])}'s ${X.C.meta.season} college stats">${F.nm(r[1])}</a>` : esc(r[1]);
};
// Every committed recruit by school, for counts, star mix, and average rating.
function classes(d) {
  if (d._cl) return d._cl;
  const by = {};
  for (const r of d.players) if (r[9]) (by[r[9]] ||= []).push(r);
  return d._cl = by;
}
const credit = d => `<p class="note">Recruiting rankings are the 247Sports Composite, provided by <a href="https://collegefootballdata.com" rel="noopener">CollegeFootballData.com</a>${d ? `, updated ${esc(d.built)}` : ''}. Commitments aren't binding until a recruit signs, and the list doesn't say who has signed. Not official NCAA data.</p>`;
const yearLbl = y => { const c = R.idx?.cur; return y === c ? `Class of ${y} (signing now)` : y === c - 1 ? `Class of ${y} (freshmen now)` : `Class of ${y}`; };

/* ---------- #college-recruiting ---------- */
function view() {
  if (R.idx === undefined) { loadIdx().then(() => F.route(true)); return F.loadingHTML('Loading recruiting classes…'); }
  if (!R.idx) return `<section class="sec"><div class="wrap">${empty('Recruiting classes aren\'t ready yet', 'The first recruiting build hasn\'t run. Check back soon.')}</div></section>`;
  const y = R.idx.years.includes(ru.year) ? ru.year : R.idx.cur, d = R.Y[y];
  if (d === undefined) { loadYear(y).then(() => F.route(true)); return F.loadingHTML(`Loading the class of ${y}…`); }
  if (!d) return `<section class="sec"><div class="wrap">${empty('That class didn\'t load', 'Try again in a moment.')}</div></section>`;
  if (!X.C.players) X.loadPlayers().then(() => { if (location.hash === '#college-recruiting') F.route(true); });
  const n = nextUp(), cur = y === R.idx.cur, cl = classes(d), my = X.myTeam();
  const top100 = d.players.filter(r => r[0] && r[0] <= 100), top = d.teams[0];
  const S = signing(y), t = today();
  const st = (a, b) => `<br><span class="small">${t > b ? '<span class="good">Done</span>' : t >= a ? '<span class="live">● On now</span>' : esc(inDays(dayDiff(t, a)))}</span>`;
  const cal = `<div class="card" id="rc-cal"><h2>Signing day calendar, class of ${y}</h2>
    <table class="rc-caltbl"><thead><tr><th class="l">When</th><th class="l">What</th></tr></thead><tbody>
      <tr><td class="l">${esc(fmtDay(S.es, { month: 'short', day: 'numeric' }))} to ${+S.ee.slice(8)}, ${S.ee.slice(0, 4)}${st(S.es, S.ee)}</td><td class="l wrapc"><b>Early signing period</b><br><span class="mute small">Most of the class signs here, three days in December.</span></td></tr>
      <tr><td class="l">${esc(fmtDay(S.nsd))}${st(S.nsd, S.nsd)}</td><td class="l wrapc"><b>National Signing Day</b><br><span class="mute small">The traditional signing day, the first Wednesday of February. The regular signing period opens that day.</span></td></tr>
      <tr><td class="l">Summer ${y}${t.slice(0, 4) > String(y) || (t.slice(0, 4) === String(y) && t.slice(5, 7) >= '08') ? '<br><span class="small good">Done</span>' : ''}</td><td class="l wrapc"><b>Freshmen arrive on campus</b><br><span class="mute small">Early enrollees join in January for spring practice.</span></td></tr>
    </tbody></table>
    <details class="mt"><summary>How signing works</summary><p class="small">A verbal commitment is a promise, not a contract, so recruits can still change their minds (a flip). Signing makes it official: since 2024 a recruit signs a written athletics aid agreement with the school instead of the old National Letter of Intent. Schools can't sign recruits before the early signing period, and anyone who doesn't sign in December can sign from National Signing Day on.</p></details></div>`;
  const recent = cur ? d.players.filter(r => r[13]).sort((a, b) => b[13].localeCompare(a[13]) || (a[0] || 1e4) - (b[0] || 1e4)).slice(0, 12) : [];
  const recentCard = recent.length ? `<div class="card flush scroll" id="rc-new"><h2>Latest commitments and flips</h2><table><thead><tr><th class="l">Date</th><th class="l stk">Recruit</th><th>Rank</th><th>Stars</th><th class="l">Pos</th><th class="l">Committed to</th></tr></thead><tbody>
    ${recent.map(r => `<tr class="${r[8] && r[8] === my ? 'me' : ''}"><td class="l">${esc(fmtDay(r[13], { month: 'short', day: 'numeric' }))}</td><td class="l stk">${nm(r)}</td><td>${r[0] || '–'}</td><td>${stars(r[3])}</td><td class="l">${esc(r[2])}</td><td class="l">${school(r[8], r[9])}${r[14] ? ` <span class="pill small" title="Flipped from ${esc(r[14])}">Flip from ${esc(r[14])}</span>` : ''}</td></tr>`).join('')}</tbody></table>
    <p class="note">New commitments and flips since Fumbull started checking, newest first. Fumbull checks every morning, and every 3 hours on signing days.</p></div>` : '';
  const yearSel = `<label class="tfpick"><select id="rc-year" aria-label="Recruiting class">${R.idx.years.map(v => `<option value="${v}" ${v === y ? 'selected' : ''}>${esc(yearLbl(v))}</option>`).join('')}</select></label>`;
  const viewSeg = F.seg('rcview', [['teams', 'Team classes'], ['players', 'Recruits']], ru.view, 'Show');
  const body = ru.view === 'players' ? playersTable(d, y) : teamsTable(d, y);
  const nfig = cur || n.S.cls === y ? `<div class="fig"><b>${n.k === 'early-on' ? 'Now' : n.d === 0 ? 'Today' : n.d}</b><span>${n.k === 'nsd' ? 'National Signing Day' : 'Early signing period'}</span><small>${n.k === 'early-on' || n.d === 0 ? 'Signing is on' : `days to go, ${esc(fmtDay(n.k === 'nsd' ? n.S.nsd : n.S.es, { month: 'short', day: 'numeric' }))}`}</small></div>` : '';
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#college">← Fumbull College</a><h1>Recruiting and signing day</h1>
    <p>${cur ? `The class of ${y}: high school seniors signing with colleges now, who arrive as freshmen in ${y}. ${esc(nextTxt(n))}.` : `The class of ${y}${y === R.idx.cur - 1 ? `, this season's freshmen` : ''}. Pick a recruit for their college stats when they have them.`} Team class rankings, every ranked recruit, and where each one committed.</p>
    <div class="figs">${nfig}
      ${top ? `<div class="fig rc-nm"><b>${X.C.T[top[1]] ? esc(X.C.T[top[1]].school) : esc(top[2])}</b><span>No. 1 class</span><small>${pts(top[3])} points${d.est ? ' (estimate)' : ''}</small></div>` : ''}
      <div class="fig"><b>${top100.filter(r => r[9]).length} of ${top100.length}</b><span>Top 100 recruits committed</span><small>${d.players.filter(r => r[9]).length.toLocaleString()} of ${d.players.length.toLocaleString()} in the class</small></div>
      ${d.players[0] ? `<div class="fig rc-nm"><b>${esc(d.players[0][1])}</b><span>No. 1 recruit</span><small>${esc(d.players[0][2])}, ${esc(home(d.players[0]))}${d.players[0][9] ? ` · ${esc(d.players[0][9])}` : ''}</small></div>` : ''}
    </div>
    <p class="mt pl-links"><a class="btn" href="#college-teams">College teams</a> <a class="btn" href="#rookies27">NFL incoming rookies</a></p></div></section>
  <section class="sec"><div class="wrap stack">
    <div class="grid2">${cal}${recentCard || `<div class="card"><h2>Who's committed</h2>${commitBars(d)}</div>`}</div>
    <div><div class="controls">${yearSel}${viewSeg}${filters(d)}</div>
    <div>${body}${credit(d)}</div></div>
  </div></section>`;
}
// Star mix of the class: how many of each star level have committed so far.
function commitBars(d) {
  return `<ul class="rc-bars">${[5, 4, 3].map(s => { const all = d.players.filter(r => r[3] === s), c = all.filter(r => r[9]).length, pct = all.length ? Math.round(c / all.length * 100) : 0;
    return `<li><span>${stars(s)}</span><span class="rc-bar" data-s="--w:${pct}%"><i></i></span><b>${c.toLocaleString()} of ${all.length.toLocaleString()}</b></li>`; }).join('')}</ul><p class="note">Committed recruits at each star level.</p>`;
}
function filters(d) {
  const sel = (id, label, opts, cur) => `<label class="tfpick"><select id="${id}" aria-label="${label}">${opts.map(([v, l]) => `<option value="${esc(v)}" ${String(cur) === String(v) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
  const confSel = sel('rc-conf', 'Conference', [['', 'Every conference'], ...X.confs().map(c => [c, c]), ['other', 'Outside FBS']], ru.conf);
  if (ru.view !== 'players') return `<label class="tfsearch"><input id="rc-tq" type="search" placeholder="Find a school" aria-label="Find a school" value="${esc(ru.tq)}" autocomplete="off"></label>${confSel}`;
  const states = [...new Set(d.players.map(r => r[7]).filter(Boolean))].sort();
  const teams = [...new Set(d.players.map(r => r[9]).filter(Boolean))].sort();
  return `<label class="tfsearch"><input id="rc-q" type="search" placeholder="Find a recruit" aria-label="Find a recruit by name, town, high school, or college" value="${esc(ru.q)}" autocomplete="off"></label>
    ${sel('rc-pos', 'Position', POS, ru.pos)}
    ${sel('rc-stars', 'Stars', [['', 'Any stars'], ['5', '5 stars'], ['4', '4 stars'], ['3', '3 stars'], ['45', '4 and 5 stars']], ru.stars)}
    ${sel('rc-commit', 'Commitment', [['', 'Committed or not'], ['yes', 'Committed'], ['no', 'Uncommitted']], ru.commit)}
    ${confSel}
    ${sel('rc-team', 'Committed to', [['', 'Any school'], ...teams.map(t => [t, t])], ru.team)}
    ${sel('rc-st', 'Home state', [['', 'Any state'], ...states.map(s => [s, s])], ru.st)}`;
}
function teamsTable(d, y) {
  const cl = classes(d), my = X.myTeam(), q = ru.tq.trim().toLowerCase();
  const rows = d.teams.filter(t => (!q || t[2].toLowerCase().includes(q)) && (!ru.conf || (ru.conf === 'other' ? !X.C.T[t[1]] : X.C.T[t[1]]?.conf === ru.conf)));
  if (!rows.length) return empty('No classes match', d.teams.length ? 'Try another school or conference.' : `CollegeFootballData hasn't posted any commitments for the class of ${y} yet.`);
  return `<div class="card flush scroll"><h2>Team class rankings, ${y}</h2><table><thead><tr><th>#</th><th class="l stk">School</th><th class="l">Conference</th><th title="Committed or signed recruits">Commits</th><th title="5-star recruits">5★</th><th title="4-star recruits">4★</th><th title="3-star recruits">3★</th><th title="Average 247Sports Composite rating">Avg rating</th><th>Points</th><th class="l">Top recruit</th></tr></thead><tbody>
    ${rows.slice(0, q || ru.conf ? 999 : ru.tn).map(t => { const rs = cl[t[2]] || [], best = rs[0];
      return `<tr class="${t[1] && t[1] === my ? 'me' : ''}"><td>${t[0]}</td><td class="l stk">${school(t[1], t[2])}</td><td class="l small">${esc(X.C.T[t[1]]?.conf || 'Outside FBS')}</td><td>${rs.length}</td><td>${rs.filter(r => r[3] === 5).length || ''}</td><td>${rs.filter(r => r[3] === 4).length || ''}</td><td>${rs.filter(r => r[3] === 3).length || ''}</td><td>${rs.length ? (avg(rs.map(r => r[4] || 0).filter(Boolean)) * 100).toFixed(2) : '–'}</td><td class="b">${pts(t[3])}</td><td class="l small">${best ? `${nm(best)} <span class="mute">${esc(best[2])}${best[0] ? `, No. ${best[0]}` : ''}</span>` : ''}</td></tr>`; }).join('')}</tbody></table>
    <p class="note">${d.est ? `CollegeFootballData hasn't posted official team points for the class of ${y} yet, so these points are Fumbull's estimate: each commit's rating, best first, with the top recruits counting the most (the 247Sports team formula, which lands within about 4 points on past classes). ` : 'Points are the 247Sports Composite team score: every commit counts, and the best recruits count the most. '}Average rating is out of 100 (a 5-star is about 98 or more, a 4-star 89 to 98, and a 3-star 80 to 89).</p>
    ${!q && !ru.conf && rows.length > ru.tn ? `<p class="mt"><button type="button" class="btn ghost" data-rctmore="1">Show all ${rows.length} classes</button></p>` : ''}</div>`;
}
function playersTable(d, y) {
  const q = ru.q.trim().toLowerCase(), my = X.myTeam();
  const rows = d.players.filter(r => (!ru.pos || grp(r[2]) === ru.pos) && (!ru.stars || (ru.stars === '45' ? r[3] >= 4 : r[3] === +ru.stars)) && (!ru.commit || (ru.commit === 'yes') === !!r[9])
    && (!ru.team || r[9] === ru.team) && (!ru.st || r[7] === ru.st) && (!ru.conf || (ru.conf === 'other' ? r[9] && !X.C.T[r[8]] : confOf(r) === ru.conf))
    && (!q || `${r[1]} ${r[5]} ${r[6]} ${r[9]}`.toLowerCase().includes(q)));
  if (!rows.length) return empty('No recruits match', 'Try another name, position, or school.');
  const shown = rows.slice(0, ru.n);
  return `<div class="card flush scroll"><h2>${rows.length.toLocaleString()} recruit${rows.length === 1 ? '' : 's'}, class of ${y}</h2><table><thead><tr><th title="National rank">#</th><th class="l stk">Recruit</th><th class="l">Pos</th><th>Stars</th><th class="l">Committed to</th><th title="247Sports Composite rating, out of 100">Rating</th><th>Ht, wt</th><th class="l">Hometown</th><th class="l">High school</th></tr></thead><tbody>
    ${shown.map(r => `<tr class="${r[8] && r[8] === my ? 'me' : ''}"><td>${r[0] || '–'}</td><td class="l stk">${nm(r)}</td><td class="l" title="${esc(POS_L[r[2]] || r[2])}">${esc(r[2])}</td><td>${stars(r[3])}</td><td class="l">${school(r[8], r[9])}${r[14] ? ` <span class="mute small">(flipped from ${esc(r[14])})</span>` : ''}</td><td>${r[4] ? (r[4] * 100).toFixed(2) : '–'}</td><td class="small">${[ht(r[10]), r[11] ? r[11] + ' lb' : ''].filter(Boolean).join(', ')}</td><td class="l small">${esc(home(r))}</td><td class="l small">${esc(r[5])}</td></tr>`).join('')}</tbody></table>
    ${rows.length > shown.length ? `<p class="mt"><button type="button" class="btn ghost" data-rcmore="1">Show ${Math.min(100, rows.length - shown.length)} more</button> <span class="mute small">Showing ${shown.length.toLocaleString()} of ${rows.length.toLocaleString()}</span></p>` : ''}</div>`;
}

/* ---------- cards on other college pages ---------- */
// College home: the signing day countdown and the top classes, near the bottom, or at the top in signing week.
const soon = () => { const n = nextUp(); return n.k === 'early-on' || (n.d >= 0 && n.d <= 7); };
(F.slots.collegeHome ||= []).push(() => soon() ? homeCard() : '');
(F.slots.collegeHomeEnd ||= []).push(() => soon() ? '' : homeCard());
function homeCard() {
  if (R.idx === undefined) { loadIdx().then(() => { if (R.idx && location.hash.slice(1) === 'college') F.route(true); }); return ''; }
  if (!R.idx) return '';
  const y = R.idx.cur, d = R.Y[y];
  if (d === undefined) { loadYear(y).then(() => { if (R.Y[y] && location.hash.slice(1) === 'college') F.route(true); }); return ''; }
  if (!d) return '';
  const n = nextUp(), cl = classes(d);
  return `<div class="card" data-jnsec><div class="head"><h2 data-jnh>Recruiting, class of ${y}</h2><a class="more" href="#college-recruiting">Every class and recruit</a></div>
    <p><b>${esc(nextTxt(n))}</b>${n.k !== 'early-on' && n.d > 0 ? ` (${esc(inDays(n.d).toLowerCase())})` : ''}.</p>
    <ol class="cf-top">${d.teams.slice(0, 5).map(t => `<li><span class="rk">${t[0]}</span>${school(t[1], t[2])} <span class="mute small">${(cl[t[2]] || []).length} commits</span><b>${pts(t[3])}</b></li>`).join('')}</ol>
    ${d.est ? '<p class="note">Points are Fumbull estimates until CollegeFootballData posts the official ones.</p>' : ''}</div>`;
}
// College team pages: this school's incoming class and last year's.
(F.slots.collegeTeam ||= []).push(id => {
  if (R.idx === undefined) { loadIdx().then(() => { if (R.idx && location.hash === '#college-t-' + id) F.route(true); }); return ''; }
  if (!R.idx) return '';
  const y = R.idx.cur, d = R.Y[y], p = R.Y[y - 1];
  if (d === undefined || (p === undefined && R.idx.years.includes(y - 1))) { Promise.all([loadYear(y), loadYear(y - 1)]).then(() => { if (location.hash === '#college-t-' + id) F.route(true); }); return ''; }
  if (!d) return '';
  const t = X.C.T[id], rs = classes(d)[t.school] || [], rk = d.teams.find(x => x[1] === id), prk = p?.teams.find(x => x[1] === id);
  return `<div class="card flush scroll" id="rc-team"><div class="head"><h2>Recruiting class of ${y}</h2><a class="more" href="#college-recruiting">All classes</a></div>
    <p class="rc-sum">${rk ? `No. ${rk[0]} class in the country${d.est ? ' (estimate)' : ''}, ${pts(rk[3])} points` : 'Not ranked yet'}, with ${rs.length} commit${rs.length === 1 ? '' : 's'}${rs.length ? `: ${[5, 4, 3].map(s => [s, rs.filter(r => r[3] === s).length]).filter(x => x[1]).map(([s, c]) => `${c} ${s}-star`).join(', ')}` : ''}.${prk ? ` Last year's class (${y - 1}, this season's freshmen) ranked No. ${prk[0]}.` : ''}</p>
    ${rs.length ? `<table><thead><tr><th>#</th><th class="l stk">Recruit</th><th class="l">Pos</th><th>Stars</th><th class="l">Hometown</th><th class="l">High school</th></tr></thead><tbody>${rs.map(r => `<tr><td>${r[0] || '–'}</td><td class="l stk">${nm(r)}${r[14] ? ` <span class="mute small">(flipped from ${esc(r[14])})</span>` : ''}</td><td class="l">${esc(r[2])}</td><td>${stars(r[3])}</td><td class="l small">${esc(home(r))}</td><td class="l small">${esc(r[5])}</td></tr>`).join('')}</tbody></table>` : ''}</div>`;
});
// College player pages: the player's recruiting profile, when CollegeFootballData has linked them.
(F.slots.collegePlayer ||= []).push(id => {
  if (!/^\d+$/.test(id)) return '';
  const k = +id % 20;
  if (R.ids[k] === undefined) { loadIds(k).then(() => { if (R.ids[k]?.[id] && location.hash === '#college-p-' + id) F.route(true); }); return ''; }
  const r = R.ids[k]?.[id]; if (!r) return '';
  const [y, rank, st, rating, pos, city, state, hs] = r;
  return `<div class="card" id="rc-profile"><h2>Recruiting profile</h2><div class="figs">
    <div class="fig"><b>${st ? '★'.repeat(st) : 'NR'}</b><span>${st ? `${st}-star recruit` : 'Not rated'}</span><small>Class of ${y}</small></div>
    ${rank ? `<div class="fig"><b>${rank}</b><span>National rank</span><small>${esc(POS_L[pos] || pos)}</small></div>` : ''}
    ${rating ? `<div class="fig"><b>${(rating * 100).toFixed(2)}</b><span>Composite rating</span><small>out of 100</small></div>` : ''}
    <div class="fig rc-nm"><b>${esc([city, state].filter(Boolean).join(', ') || '–')}</b><span>Hometown</span><small>${esc(hs || '')}</small></div></div>
    <p class="note">247Sports Composite, via CollegeFootballData.com. <a href="#college-recruiting" data-rcyear="${y}" data-rcq="${esc(X.C.P?.[id]?.[1] || '')}">See them in the class of ${y}</a></p></div>`;
});

/* ---------- route and controls ---------- */
F.pages.push({ id: 'college-recruiting', match: h => h === 'college-recruiting', nav: 'college-recruiting', need: X.need, view: h => X.C.err ? `<section class="sec"><div class="wrap">${empty('College data isn\'t ready yet', 'Check back soon.')}</div></section>` : view(h) });
F.search.push(q => /recruit|signing|commit|freshm|class of/.test(q) ? [{ href: '#college-recruiting', l: 'College recruiting and signing day', s: 'Recruiting classes, every ranked recruit, and the signing day countdown' }] : []);
const v = document.querySelector('#view');
v.addEventListener('click', e => {
  const a = e.target.closest('a[data-rcyear]'); // from a player page: that class, filtered to the player
  if (a) { Object.assign(ru, { year: +a.dataset.rcyear, view: 'players', q: a.dataset.rcq || '', pos: '', stars: '', st: '', commit: '', conf: '', team: '', n: 100 }); return; }
  const b = e.target.closest('button'); if (!b || location.hash !== '#college-recruiting') return;
  if (b.dataset.rcview) { ru.view = b.dataset.rcview; ru.n = 100; }
  else if (b.dataset.rcmore) ru.n += 100;
  else if (b.dataset.rctmore) ru.tn = 999;
  else return;
  F.route(true);
});
const SEL = { 'rc-pos': 'pos', 'rc-stars': 'stars', 'rc-commit': 'commit', 'rc-conf': 'conf', 'rc-team': 'team', 'rc-st': 'st' };
v.addEventListener('change', e => {
  const id = e.target.id;
  if (id === 'rc-year') { ru.year = +e.target.value; ru.team = ''; ru.n = 100; }
  else if (SEL[id]) { ru[SEL[id]] = e.target.value; ru.n = 100; }
  else return;
  F.route(true);
});
let qT;
v.addEventListener('input', e => {
  const id = e.target.id; if (id !== 'rc-q' && id !== 'rc-tq') return;
  ru[id === 'rc-q' ? 'q' : 'tq'] = e.target.value.slice(0, 60); ru.n = 100;
  clearTimeout(qT); qT = setTimeout(() => { F.route(true); const box = document.getElementById(id); if (box) { box.focus(); box.setSelectionRange(box.value.length, box.value.length); } }, 150);
});
}
