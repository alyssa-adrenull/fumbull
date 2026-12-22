/* College jersey numbers (#college-numbers, #college-number-<n>?team=<team id>, a card on college player pages, and the
   header search): the college version of numbers.js, with the same layout. Everyone who wore each number at an FBS
   school since 2006, ranked, and the numbers schools have retired. Complete from 2009; before 2026 a number only counts
   for a player's last school (see scripts/build_cfb_numbers.py). Data: data/cfb/numbers/, after each college data build. */
{
const F = window.Fumbull, { esc, n0 } = F, CF = F.cfb, C = CF.C, { POSG, GRP, lastName } = F.numKit;
const X = { index: null, n: {}, now: {}, p: {}, busy: {} };
const S = { n: null, q: null, team: 'ALL', pos: 'ALL', sort: 'best', now: false, all: false };
const get = (o, k, file, none) => k in o ? null : X.busy[file] ||= F.getJSON(`cfb/numbers/${file}.json`).then(d => { o[k] = d || none; });
const loadIndex = () => get(X, 'idx', 'index', { n: {}, t: {} })?.then(() => { X.index = X.idx; });
const loadN = n => get(X.n, n, n, { p: [], old: [] });
const loadNow = n => get(X.now, n, `now/${n}`, {});
const shardKey = id => String(F.shardOf(id)).padStart(2, '0');
const loadP = id => get(X.p, shardKey(id), `p/${shardKey(id)}`, {});

const gone = id => X.index?.t[id]; // [school, abbr, color] for schools that have left FBS
const school = id => C.T[id]?.school || gone(id)?.[0] || '?';
const jt = id => { const t = C.T[id], c = t?.color || gone(id)?.[2] || '#66747c', ink = CF.bestInk(c); return { name: school(id), style: `--c:${c};--d:${t?.alt || ink};--i:${ink}` }; };
const yrs = (a, b) => a === b ? `${a}` : b === X.index.last ? `${a}-now` : `${a}-${b}`;
const who = (id, name, page) => page ? `<a href="#college-p-${esc(id)}">${esc(name)}</a>` : esc(name);
const AW = { heisman: 'Heisman', maxwell: 'Maxwell', camp: 'Walter Camp', obrien: 'Davey O\'Brien', walker: 'Doak Walker', biletnikoff: 'Biletnikoff', mackey: 'Mackey', outland: 'Outland', rimington: 'Rimington', bednarik: 'Bednarik', nagurski: 'Nagurski', butkus: 'Butkus', thorpe: 'Thorpe', groza: 'Groza', guy: 'Ray Guy' };
const awards = list => { const by = {}; for (const [a, y] of list) (by[a] ||= []).push(y); return Object.entries(by).map(([a, ys]) => `${esc(AW[a] || a)} ${ys.join(' and ')}`).join(', '); };
const how = () => `<p class="note">From CollegeFootballData.com's rosters. They're complete from ${X.index.full} on; for ${X.index.first} to ${X.index.full - 1} only some players have a number listed. The source keeps one number per player, the latest, so before ${X.index.last > 2026 ? 'the 2026 season' : 'this season'} a number only counts at a player's last school, and a change of number along the way doesn't show. The ranking adds up top 60 finishes in the FBS stat leaders and major awards. <a href="/how-it-works/">How it works</a></p>`;

/* ---------- every number ---------- */
function hub() {
  const cards = Object.entries(X.index.n).map(([n, [all, now, top]]) => `<a class="card nm-card" href="#college-number-${n}">${F.jersey(n, null)}<span><b>${esc(top[0]?.[1] || '')}</b><small>${top.slice(1).map(t => esc(t[1])).join(', ')}</small><small class="mute">${n0(all)} players, ${now} on rosters now</small></span></a>`).join('');
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#college-players">← College players</a><h1>College jersey numbers</h1><p>Every number from 0 to 99, with the best three FBS players to wear it since ${X.index.first}. Open one for everyone who's had it on and the schools that have retired it. In the search box, a school and a number, like “Georgia 15”, finds who wears it.</p>
    <p class="mt"><a class="btn" href="#numbers">NFL jersey numbers</a></p></div></section>
    <section class="sec"><div class="wrap stack"><div class="nm-hub">${cards}</div>${how()}${CF.credit()}</div></section>`;
}

/* ---------- one number ---------- */
function view(h) {
  const n = +h.slice(15), P = X.n[n].p, q = new URLSearchParams(location.hash.split('?')[1] || '').get('team'), I = X.index;
  if (S.n !== n || S.q !== q) Object.assign(S, { n, q, team: q && (C.T[q] || gone(q)) ? +q : 'ALL', pos: 'ALL', sort: 'best', now: false, all: false });
  const rank = new Map(P.map((r, i) => [r[0], i + 1])), mine = r => r[3].filter(s => S.team === 'ALL' || s[0] === S.team), best = (a, b) => rank.get(a[0]) - rank.get(b[0]);
  const rs = P.filter(r => mine(r).length && (S.pos === 'ALL' || (GRP[r[2]] || r[2]) === S.pos) && (!S.now || mine(r).some(s => s[2] === I.last)))
    .sort({ best, new: (a, b) => mine(b).at(-1)[2] - mine(a).at(-1)[2] || best(a, b), old: (a, b) => mine(a)[0][1] - mine(b)[0][1] || best(a, b), long: (a, b) => b[5] - a[5] || best(a, b), name: (a, b) => a[1].localeCompare(b[1]) }[S.sort]);
  const shown = S.all ? rs : rs.slice(0, 100);
  const opts = (list, cur) => list.map(([v, l]) => `<option value="${v}"${v === cur ? ' selected' : ''}>${esc(l)}</option>`).join('');
  const teams = [['ALL', 'Every school'], ...[...C.teams.map(t => [t.id, t.school]), ...Object.entries(I.t).map(([id, t]) => [+id, t[0]])].sort((a, b) => a[1].localeCompare(b[1]))];
  const top = P.slice(0, 3).map((r, i) => `<div class="card nm-top">${F.jersey(n, jt(r[3].at(-1)[0]), lastName(r[1]))}<div><small class="mute">${['Best', 'Second', 'Third'][i]} since ${I.first}</small><b>${who(r[0], r[1], r[7])}</b><span>${[r[2], ...r[3].map(s => `${school(s[0])} ${yrs(s[1], s[2])}`)].filter(Boolean).map(esc).join(', ')}</span>${r[6].length ? `<span class="mute">${awards(r[6])}</span>` : ''}</div></div>`).join('');
  const body = shown.map(r => `<tr><td>${rank.get(r[0])}</td><td class="l stk">${who(r[0], r[1], r[7])} <span class="mute small">${esc(r[2])}</span></td><td class="l">${r[3].map(s => `<span class="nm-st">${C.T[s[0]] ? `<a href="#college-t-${s[0]}">${CF.tmb(s[0])}${esc(school(s[0]))}</a>` : esc(school(s[0]))} ${yrs(s[1], s[2])}</span>`).join(' ')}</td><td>${r[5]}</td><td class="l">${awards(r[6]) || '<span class="mute">–</span>'}</td><td>${F.f1(r[4])}</td></tr>`).join('');
  const nav = `<div class="acts mt">${n > 0 ? `<a class="btn" href="#college-number-${n - 1}">‹ #${n - 1}</a> ` : ''}${n < 99 ? `<a class="btn" href="#college-number-${n + 1}">#${n + 1} ›</a> ` : ''}<a class="btn" href="#college-numbers">All numbers</a> <a class="btn" href="#number-${n}">#${n} in the NFL</a></div>`;
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#college-numbers">← College jersey numbers</a><h1>College number ${n}</h1><p>${n0(P.length)} FBS players have worn #${n} since ${I.first}${n === 0 ? ' (college players could first wear 0 in 2020)' : ''}, and ${I.n[n][1]} of them this season.</p>${nav}</div></section>
    <section class="sec"><div class="wrap stack"><div class="nm-best">${top}</div>${retired(n)}</div>
    <div class="wrap stack mt">
      <div class="controls"><label class="small">School <select id="cnm-team">${opts(teams, S.team)}</select></label></div>
      <div class="controls">${F.seg('cnmpos', POSG, S.pos, 'Position')}</div>
      <div class="controls"><label class="small">Sort by <select id="cnm-sort">${opts([['best', 'Best'], ['new', 'Most recent'], ['old', 'Earliest'], ['long', 'Most seasons'], ['name', 'Name']], S.sort)}</select></label></div>
      <div class="controls"><label class="small"><input type="checkbox" id="cnm-now"${S.now ? ' checked' : ''}> Wearing it this season</label></div>
      <div class="card flush scroll"><h2>Everyone who wore #${n}${S.team === 'ALL' ? '' : ` for ${esc(school(S.team))}`}</h2>${rs.length ? `<table><thead><tr><th>#</th><th class="l stk">Player</th><th class="l">School</th><th>Seasons</th><th class="l">Awards</th><th>Score</th></tr></thead><tbody>${body}</tbody></table>` : '<p class="mute">Nobody matches those filters.</p>'}</div>
      ${rs.length > shown.length ? `<p><button class="btn" data-cnmall="1">Show all ${n0(rs.length)}</button></p>` : ''}
      ${how()}${CF.credit()}</div></section>`;
}
// every school that has retired the number, from any era
function retired(n) {
  const L = X.n[n].old; if (!L.length) return '';
  const rows = L.map(([name, id, years, year, hof]) => `<li>${F.jersey(n, jt(id), name === 'Various players' ? '' : lastName(name))}<div><b>${esc(name)}</b><small>${esc(school(id))}${years ? `, ${esc(years)}` : ''}</small><small class="good">Retired${year ? ` in ${esc(year)}` : ''}</small>${hof ? '<small class="mute">College Football Hall of Fame</small>' : ''}</div></li>`).join('');
  return `<div class="card"><h2>Retired by schools</h2><ul class="nm-old">${rows}</ul><p class="note">Schools that have retired #${n}, going back before the rosters start. Some let a player wear it again. From Wikipedia's <a href="https://en.wikipedia.org/wiki/List_of_NCAA_football_retired_numbers" rel="noopener">List of NCAA football retired numbers</a> (CC BY-SA). This list isn't part of the ranking.</p></div>`;
}

/* ---------- a player's number ---------- */
(F.slots.collegePlayer ||= []).push(id => {
  const w = [loadIndex(), loadP(id)].filter(Boolean);
  if (w.length) { Promise.all(w).then(() => { if (location.hash === '#college-p-' + id) F.route(true); }); return ''; }
  const st = X.p[shardKey(id)][id], name = C.P[id]?.[1] || ''; if (!st?.length) return '';
  return `<div class="card"><h2>Jersey number${st.length > 1 ? 's' : ''}</h2><ol class="np-shirts sm">${st.map(s => `<li><a href="#college-number-${s[0]}">${F.jersey(s[0], jt(s[1]), lastName(name))}<b>#${s[0]}, ${esc(school(s[1]))}</b></a><span>${yrs(s[2], s[3])}</span></li>`).join('')}</ol>
    <p class="note">From CollegeFootballData.com's rosters. A number worn at an earlier school before 2026 isn't known. Tap a jersey to see who else wore it. <a href="#college-numbers">All college numbers</a></p></div>`;
});

document.addEventListener('click', e => {
  const b = e.target.closest('[data-cnmpos],[data-cnmall]'); if (!b) return;
  if (b.dataset.cnmpos) { S.pos = b.dataset.cnmpos; S.all = false; } else S.all = true;
  F.route(true);
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'cnm-team') { S.team = t.value === 'ALL' ? 'ALL' : +t.value; S.all = false; } else if (t.id === 'cnm-sort') S.sort = t.value; else if (t.id === 'cnm-now') S.now = t.checked; else return;
  F.route(true);
});

const all = list => { const w = list.filter(Boolean); return w.length ? Promise.all(w) : null; };
const guard = fn => h => C.err || !X.index?.n[0] ? `<section class="sec"><div class="wrap">${F.empty('College numbers aren\'t ready yet', 'Check back soon.')}</div></section>` : fn(h);
F.pages.push({ id: 'college-numbers', match: h => h === 'college-numbers', nav: 'college-players', need: h => all([CF.need(h), loadIndex()]), view: guard(hub) });
F.pages.push({ id: 'college-number', match: h => /^college-number-\d{1,2}$/.test(h), nav: 'college-players', need: h => all([CF.need(h), loadIndex(), loadN(+h.slice(15))]), view: guard(view) });

// header search: "Georgia 15", "15 Bulldogs", "UGA #15", or just "15" on the college side
const box = document.querySelector('#search');
const again = () => { if (/\d/.test(box?.value || '')) box.dispatchEvent(new Event('input')); }; // the names just loaded: draw the list again
function teamsFor(q) {
  const low = s => (s || '').toLowerCase().replace(/[^a-z0-9& ]/g, ''), is = f => C.teams.filter(f), exact = is(t => low(t.abbr) === q || low(t.school) === q || low(`${t.school} ${t.mascot}`) === q);
  if (exact.length || q.length < 3) return exact;
  return is(t => low(t.school).startsWith(q) || low(t.mascot).startsWith(q) || low(t.mascot).split(' ').pop() === q).sort((a, b) => (CF.apRank(a.id) || 99) - (CF.apRank(b.id) || 99) || b.w - a.w);
}
F.search.push(raw => {
  const cfb = document.documentElement.dataset.league === 'cfb';
  const m = /^(?:(.+?)\s+)?(?:#|no\.?\s*|number\s+)?(\d{1,2})$/.exec(raw) || (x => x && [x[0], x[2], x[1]])(/^#?(\d{1,2})\s+(.+)$/.exec(raw));
  if (!m) return /jersey|number|uniform/.test(raw) ? [{ href: '#college-numbers', l: 'College jersey numbers', s: 'Everyone who wore each number at an FBS school since 2006', score: cfb ? 112 : undefined }] : [];
  const n = +m[2], q = (m[1] || '').toLowerCase().replace(/[^a-z0-9& ]/g, '').trim(), page = { href: `#college-number-${n}`, l: `College number ${n}`, s: 'Every FBS player who wore it since 2006', score: cfb ? 108 : 100 };
  if (!q || /^(jersey|number|no|uniform)$/.test(q)) return [page];
  if (!C.teams) { CF.load().then(again); return []; }
  const ts = teamsFor(q).slice(0, 3); if (!ts.length) return [];
  loadNow(n)?.then(again);
  return ts.flatMap(t => [
    ...(X.now[n]?.[t.id] || []).map(([id, name, pos, pg]) => ({ href: pg ? `#college-p-${id}` : `#college-number-${n}?team=${t.id}&p=${id}`, l: name, s: `#${n} · ${pos ? `${pos} · ` : ''}${t.school}`, score: 118 })),
    { href: `#college-number-${n}?team=${t.id}`, l: `Every ${t.school} #${n}`, s: `Who wore ${n} for ${t.school} since 2006`, score: 109 }]).concat(page);
});
}
