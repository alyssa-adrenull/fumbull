/* Jersey numbers (#numbers, #number-<n>?team=KC, a card on player and career pages, and the header search): everyone who
   wore each number since 1999, ranked, and every number a player wore. Data: data/numbers/ from scripts/build_numbers.py
   (daily refresh). Also shared with the mini games and trivia: F.jersey draws a jersey, F.numbersOf reads a player's numbers. */
{
const F = window.Fumbull, { esc, n0 } = F;
const X = { index: null, now: null, n: {}, p: {}, old: {} };
const OLD = { OAK: 'Oakland Raiders', SD: 'San Diego Chargers', STL: 'St. Louis Rams' };
const fr = t => F.FR[t] || t;
const tName = t => OLD[t] || F.D?.T?.[t]?.name || t;
const S = { n: null, team: 'ALL', pos: 'ALL', sort: 'best', now: false, all: false };
const loadIndex = () => X.index ? null : F.getJSON('numbers/index.json').then(d => { X.index = d || { n: {} }; });
const loadN = n => X.n[n] ? null : F.getJSON(`numbers/${n}.json`).then(d => { X.n[n] = d?.p || []; X.old[n] = d?.old || []; });
const { shardKey } = F;
const loadP = id => { const k = shardKey(id); return X.p[k] ? null : F.getJSON(`numbers/p/${k}.json`).then(d => { X.p[k] = d || {}; }); };
const wornBy = id => X.p[shardKey(id)]?.[id] || [];
// a player's numbers as text ("#84, #18"), for one team and years if given ('' when unknown)
F.numbersOf = { load: loadP, text: (id, team, from, to = from) => [...new Set(wornBy(id).filter(s => !team || s[1] === team && s[2] <= to && s[3] >= from).map(s => `#${s[0]}`))].join(', ') };

// a jersey in the team's colors (the badge colors, app.css), plain gray without a team; name goes on the nameplate.
// team is an NFL id, or { name, style } for a college team (style sets --c, --d, and --i; see cfbnumbers.js)
F.jersey = (num, team, name = '') => {
  const col = team && typeof team === 'object';
  const nm = String(name).toUpperCase(), plate = !nm ? '' : nm === '?' ? '<rect class="jy-p" x="31" y="25" width="38" height="9" rx="1.5"/>'
    : `<text class="jy-n" x="50" y="33"${nm.length > 7 ? ' textLength="42" lengthAdjust="spacingAndGlyphs"' : ''}>${esc(nm)}</text>`;
  return `<svg class="jy${team && !col ? ` tmb-${esc(fr(team))}` : ''}"${col ? ` data-s="${esc(team.style)}"` : ''} viewBox="0 0 100 100" role="img" aria-label="Number ${num}${team ? `, ${esc(col ? team.name : tName(team))}` : ''}"><path class="jy-b" d="M34 8 L8 21 L2 46 L20 51 L23 42 V94 H77 V42 L80 51 L98 46 L92 21 L66 8 Q50 19 34 8 Z"/><path class="jy-s" d="M4.4 36 L22.5 41 L21.4 46 L3.2 41 Z M95.6 36 L77.5 41 L78.6 46 L96.8 41 Z M34 8 Q50 19 66 8 L62.5 6.5 Q50 14 37.5 6.5 Z"/>${plate}<text class="jy-t" x="50" y="${nm ? 70 : 65}">${num}</text></svg>`;
};
const yrs = (a, b) => a === b ? `${a}` : b === X.index?.last ? `${a}-now` : `${a}-${b}`;
const who = (id, name, page) => page ? `<a href="#${F.D?.P?.[id] || F.SX?.byId?.[id] ? 'p' : 'c'}-${esc(id)}">${esc(name)}</a>` : esc(name);

/* ---------- every number ---------- */
function hub() {
  const N = X.index.n;
  const cards = Object.entries(N).map(([n, [all, now, top]]) => `<a class="card nm-card" href="#number-${n}">${F.jersey(n, null)}<span><b>${esc(top[0]?.[1] || '')}</b><small>${top.slice(1).map(t => esc(t[1])).join(', ')}</small><small class="mute">${n0(all)} players, ${now} on rosters now</small></span></a>`).join('');
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#players">← Players</a><h1>Jersey numbers</h1><p>Every number from 0 to 99, with the best three players to wear it since ${X.index.first}. Open one for everyone who's had it on. In the search box, a team and a number, like “KC 15”, finds who wears it.</p>
    <p class="mt"><a class="btn" href="#play-nameplate"><span class="bi" aria-hidden="true">🎽</span>Play Nameplate: guess the player from their numbers</a></p></div></section>
    <section class="sec"><div class="wrap stack"><div class="nm-hub">${cards}</div>${how()}</div></section>`;
}
const how = () => `<p class="note">From nflverse's rosters, ${X.index.first} on; earlier careers only count from ${X.index.first}, and each number's page lists legends from before then. The ranking adds up each season worn in the number, measured against that year's top players at the position, plus Hall of Fame, All-Pro, and Pro Bowl honors. <a href="/how-it-works/">How it works</a></p>`;

/* ---------- one number ---------- */
const POSG = [['ALL', 'All'], ['QB', 'QB'], ['RB', 'RB'], ['WR', 'WR'], ['TE', 'TE'], ['OL', 'O-line'], ['DL', 'D-line'], ['LB', 'LB'], ['CB', 'CB'], ['S', 'Safety'], ['DB', 'All DBs'], ['ST', 'Kicking']];
const GRP = { FB: 'RB', HB: 'RB', C: 'OL', G: 'OL', T: 'OL', OT: 'OL', OG: 'OL', OL: 'OL', DE: 'DL', DT: 'DL', NT: 'DL', DL: 'DL', EDGE: 'DL', ILB: 'LB', OLB: 'LB', MLB: 'LB', CB: 'DB', S: 'DB', SS: 'DB', FS: 'DB', SAF: 'DB', DB: 'DB', K: 'ST', PK: 'ST', P: 'ST', LS: 'ST' };
const lastName = nm => { const s = nm.replace(/,? (Jr\.?|Sr\.?|II|III|IV|V)$/, ''); return s.split(' ').slice(1).join(' ') || s; }; // for the nameplate
// CB and Safety are picks of their own; All DBs has both, plus the players the sources only call a DB
const inPos = (p, pick) => pick === 'ALL' || p === pick || GRP[p] === pick;
F.numKit = { POSG, GRP, inPos, lastName };
const honors = h => [h[0] && 'Hall of Fame', h[1] && `${h[1]}× All-Pro`, h[2] && `${h[2]}× Pro Bowl`].filter(Boolean).join(', ');
const isNow = r => r[3].some(s => s[2] === X.index.last);
function view(h) {
  const n = +h.slice(7), P = X.n[n], team = F.hashQ().get('team');
  if (S.n !== n || S.q !== team) Object.assign(S, { n, q: team, team: team && F.D.T[fr(team)] ? fr(team) : 'ALL', pos: 'ALL', sort: 'best', now: false, all: false });
  const rank = new Map(P.map((r, i) => [r[0], i + 1])), mine = r => r[3].filter(s => S.team === 'ALL' || fr(s[0]) === S.team);
  let rs = P.filter(r => mine(r).length && inPos(r[2], S.pos) && (!S.now || mine(r).some(s => s[2] === X.index.last)));
  const key = { best: (a, b) => rank.get(a[0]) - rank.get(b[0]), new: (a, b) => mine(b).at(-1)[2] - mine(a).at(-1)[2] || rank.get(a[0]) - rank.get(b[0]), old: (a, b) => mine(a)[0][1] - mine(b)[0][1] || rank.get(a[0]) - rank.get(b[0]), long: (a, b) => b[5] - a[5] || rank.get(a[0]) - rank.get(b[0]), name: (a, b) => a[1].localeCompare(b[1]) }[S.sort];
  rs = rs.sort(key);
  const total = rs.length, shown = S.all ? rs : rs.slice(0, 100), t = S.team === 'ALL' ? '' : F.D.T[S.team].name;
  const opts = (list, cur) => list.map(([v, l]) => `<option value="${v}"${v === cur ? ' selected' : ''}>${esc(l)}</option>`).join('');
  const teams = [['ALL', 'Every team'], ...F.D.teams.map(x => [x.id, x.name]).sort((a, b) => a[1].localeCompare(b[1]))];
  const best = P.slice(0, 3).map((r, i) => `<div class="card nm-top">${F.jersey(n, r[3].reduce((a, s) => s[2] - s[1] > a[2] - a[1] ? s : a)[0], lastName(r[1]))}<div><small class="mute">${['Best', 'Second', 'Third'][i]} since ${X.index.first}</small><b>${who(r[0], r[1], r[7])}</b><span>${esc(r[2])}, ${r[3].map(s => `${esc(s[0])} ${yrs(s[1], s[2])}`).join(', ')}</span>${honors(r[6]) ? `<span class="mute">${honors(r[6])}</span>` : ''}</div></div>`).join('');
  const body = shown.map(r => `<tr><td>${rank.get(r[0])}</td><td class="l stk">${who(r[0], r[1], r[7])} <span class="mute small">${esc(r[2])}</span></td><td class="l">${r[3].map(s => `<span class="nm-st">${F.tmb(s[0], 1)} ${yrs(s[1], s[2])}</span>`).join(' ')}</td><td>${r[5]}</td><td class="l">${honors(r[6]) || '<span class="mute">–</span>'}</td><td>${F.f1(r[4])}</td></tr>`).join('');
  const nav = `<p class="mt">${n > 0 ? `<a class="btn" href="#number-${n - 1}">‹ #${n - 1}</a> ` : ''}${n < 99 ? `<a class="btn" href="#number-${n + 1}">#${n + 1} ›</a> ` : ''}<a class="btn" href="#numbers">All numbers</a></p>`;
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#numbers">← Jersey numbers</a><h1>Number ${n}</h1><p>${n0(P.length)} players have worn #${n} since ${X.index.first}${n === 0 ? ' (the NFL brought 0 back in 2021, and Fumbull has it from 2023 on)' : ''}, and ${P.filter(isNow).length} of them this season.</p>${nav}</div></section>
    <section class="sec"><div class="wrap stack"><div class="nm-best">${best}</div>${legends(n)}</div>
    <div class="wrap stack mt">
      <div class="controls"><label class="small">Team <select id="nm-team">${opts(teams, S.team)}</select></label></div>
      <div class="controls">${F.seg('nmpos', POSG, S.pos, 'Position')}</div>
      <div class="controls"><label class="small">Sort by <select id="nm-sort">${opts([['best', 'Best'], ['new', 'Most recent'], ['old', 'Earliest'], ['long', 'Most seasons'], ['name', 'Name']], S.sort)}</select></label></div>
      <div class="controls"><label class="small"><input type="checkbox" id="nm-now"${S.now ? ' checked' : ''}> Wearing it this season</label></div>
      <div class="card flush scroll"><h2>${t ? `Everyone who wore #${n} for the ${esc(t)}` : `Everyone who wore #${n}`}</h2>${total ? `<table><thead><tr><th>#</th><th class="l stk">Player</th><th class="l">Worn for</th><th>Seasons</th><th class="l">Career honors</th><th>Score</th></tr></thead><tbody>${body}</tbody></table>` : '<p class="mute">Nobody matches those filters.</p>'}</div>
      ${total > shown.length ? `<p><button class="btn" data-nmall="1">Show all ${total}</button></p>` : ''}
      ${how()}</div></section>`;
}

// Hall of Famers from before the rosters start, and every team that has retired the number
function legends(n) {
  const L = X.old[n]; if (!L.length) return '';
  const rows = L.map(([id, name, pos, teams, years, ret, hof]) => `<li>${F.jersey(n, ret || (hof === 2 ? null : teams[0]), lastName(name))}<div><b>${id ? `<a href="#c-${esc(id)}">${esc(name)}</a>` : esc(name)}</b><small>${[pos, teams.map(tName).join(', '), years].filter(Boolean).map(esc).join(', ')}</small>${ret ? `<small class="good">Retired by the ${esc(tName(ret).split(' ').pop())}</small>` : ''}${hof ? `<small class="mute">Hall of Fame${hof === 2 ? '. One of several numbers worn' : ''}</small>` : ''}</div></li>`).join('');
  return `<div class="card"><h2>Legends and retired numbers</h2><ul class="nm-old">${rows}</ul><p class="note">Hall of Famers who wore #${n} before ${X.index.first}, and everyone a team retired it for. A gray jersey is one of several numbers a player wore. Numbers, and years with the team that retired one, are from Wikipedia (CC BY-SA). This list isn't part of the ranking.</p></div>`;
}

/* ---------- a player's numbers ---------- */
function card(id, name) {
  const k = shardKey(id);
  if (!X.p[k] || !X.index) { Promise.all([loadP(id), loadIndex()]).then(() => { if (F.onPlayer(id)) F.reroute(); }); return ''; }
  const w = wornBy(id); if (!w.length) return '';
  const last = lastName(name);
  return `<div class="card"><h2>Jersey numbers</h2><ol class="np-shirts sm">${w.map(s => `<li><a href="#number-${s[0]}">${F.jersey(s[0], s[1], last)}<b>#${s[0]}, ${esc(tName(s[1]).split(' ').pop())}</b></a><span>${yrs(s[2], s[3])}</span></li>`).join('')}</ol>
    <p class="note">Every number worn since ${X.index.first}, in order, from nflverse's rosters. Tap one to see who else wore it. <a href="#numbers">All numbers</a></p></div>`;
}
(F.slots.player ||= []).push(p => p.pos === 'DEF' ? '' : card(p.id, p.name));
(F.slots.career ||= []).push((id, name) => F.D?.P?.[id] ? '' : card(id, name)); // players on this season's page already have it there

document.addEventListener('click', e => {
  const b = e.target.closest('[data-nmpos],[data-nmall]'); if (!b || !location.hash.startsWith('#number-')) return;
  if (b.dataset.nmpos) { S.pos = b.dataset.nmpos; S.all = false; } else S.all = true;
  F.route(true);
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'nm-team') { S.team = t.value; S.all = false; } else if (t.id === 'nm-sort') S.sort = t.value; else if (t.id === 'nm-now') S.now = t.checked; else return;
  F.route(true);
});

F.pages.push({ id: 'numbers', match: h => h === 'numbers', nav: 'players', need: loadIndex, view: hub });
F.pages.push({ id: 'number', match: h => /^number-\d{1,2}$/.test(h), nav: 'players', need: h => { const w = [loadIndex(), loadN(+h.slice(7))].filter(Boolean); return w.length ? Promise.all(w) : null; }, view });

// header search: "KC 15", "15 Chiefs", "Kansas City #15", or just "15"
const loadNow = () => X.busy ||= Promise.all([loadIndex(), F.getJSON('numbers/now.json').then(d => { X.now = d || {}; })]);
document.querySelector('#search')?.addEventListener('focus', () => loadNow().then(() => { const i = document.querySelector('#search'); if (/\d/.test(i.value)) i.dispatchEvent(new Event('input')); }));
const ALIAS = { niners: 'SF', pats: 'NE', bucs: 'TB', jags: 'JAX', cards: 'ARI', oak: 'LV', oakland: 'LV', sd: 'LAC', 'san diego': 'LAC', stl: 'LA', 'st louis': 'LA', lar: 'LA', jac: 'JAX', wsh: 'WAS' };
function teamsFor(q) {
  if (ALIAS[q]) return [ALIAS[q]];
  const T = F.D.teams, is = f => T.filter(f).map(t => t.id), id = is(t => t.id.toLowerCase() === q);
  if (id.length) return id;
  return q.length < 3 ? [] : is(t => { const nm = t.name.toLowerCase(); return nm.startsWith(q) || nm.split(' ').pop().startsWith(q); });
}
F.search.push(raw => {
  const m = /^(?:(.+?)\s+)?(?:#|no\.?\s*|number\s+)?(\d{1,2})$/.exec(raw) || (x => x && [x[0], x[2], x[1]])(/^#?(\d{1,2})\s+(.+)$/.exec(raw));
  if (!m) return /jersey|number|uniform/.test(raw) ? [{ href: '#numbers', l: 'Jersey numbers', s: 'Everyone who wore each number since 1999' }] : [];
  const n = +m[2], q = (m[1] || '').replace(/^#|[.]/g, '').trim(), page = { href: `#number-${n}`, l: `Number ${n}`, s: 'Everyone who wore it since 1999', score: 104 };
  if (!q || /^(jersey|number|no|uniform)$/.test(q)) return [page, ...(X.index?.n[n]?.[2] || []).filter(t => t[3]).map((t, i) => ({ href: `#${F.D.P[t[0]] || F.SX?.byId?.[t[0]] ? 'p' : 'c'}-${t[0]}`, l: t[1], s: `${t[2]} · one of the best to wear #${n}`, score: 90 - i }))];
  return teamsFor(q).slice(0, 2).flatMap(t => [
    ...(X.now?.[t]?.[n] || []).map(([id, name, pos, pg]) => ({ href: pg ? `#${F.D.P[id] || F.SX?.byId?.[id] ? 'p' : 'c'}-${id}` : `#number-${n}?team=${t}&p=${id}`, l: name, s: `#${n} · ${pos} · ${t}`, score: 120 })),
    { href: `#number-${n}?team=${t}`, l: `Every ${F.D.T[t].name.split(' ').pop()} #${n}`, s: `Who wore ${n} for ${t} since 1999`, score: 110 }]).concat(page);
});
}
