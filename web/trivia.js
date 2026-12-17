/* Daily trivia (#trivia): guess the player from clues, one new puzzle a day, same for everyone.
   Players come from the history data (data/history/index.json + careers/<shard>.json, 1999 on): the
   300 skill players with the most career PPR points who played in 2005 or later. Six guesses; each
   miss reveals another clue and shows how the guess compares (position, debut, last season, team,
   career points). Progress, streak and stats are saved in this browser (fumbull.trivia). */
{
const F = window.Fumbull, esc = (...a) => F.esc(...a);
const T = { index: null, shard: {}, busy: null };
const MAX = 6, POOL = 300, START = Date.UTC(2026, 11, 17); // puzzle #1 is 17 Dec 2026
const shardOf = id => { let h = 2166136261; for (const c of id) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; } return h % 64; }; // same as history.js
const get = p => fetch('data/history/' + p).then(r => { if (!r.ok) throw new Error(p); return r.json(); });
const today = () => { const d = new Date(); return Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - START) / 864e5) + 1; };
const rng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
let pool = null;
const poolOf = () => pool ||= (() => {
  const ps = T.index.players.filter(r => ['QB', 'RB', 'WR', 'TE'].includes(r[2]) && r[4] >= 2005).sort((a, b) => b[6] - a[6]).slice(0, POOL);
  const r = rng(20261217); for (let i = ps.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [ps[i], ps[j]] = [ps[j], ps[i]]; }
  return ps;
})();
const S = Object.assign({ day: 0, g: [], done: false, won: false, played: 0, wins: 0, streak: 0, best: 0, last: 0, dist: [0, 0, 0, 0, 0, 0] }, F.store.get('trivia', {}));
const save = () => F.store.set('trivia', S);
let practice = null; // { n, g, done, won } for extra puzzles; not counted in stats

const load = async () => {
  T.index ||= await get('index.json');
  const st = cur(), k = String(shardOf(st.target[0])).padStart(2, '0');
  T.shard[k] ||= await get(`careers/${k}.json`);
};
const need = () => { if (T.index) { const k = String(shardOf(cur().target[0])).padStart(2, '0'); if (T.shard[k]) return null; } return T.busy ||= load().finally(() => { T.busy = null; }); };

function cur() {
  const n = practice ? practice.n : today(), ps = T.index ? poolOf() : null;
  if (!practice && S.day !== n) { if (S.day && !(S.done && S.won) && S.last === S.day) S.streak = 0; S.day = n; S.g = []; S.done = false; S.won = false; save(); }
  const st = practice || S;
  return { n, st, target: ps ? ps[((n - 1) % ps.length + ps.length) % ps.length] : [''] };
}

function career(id) {
  const k = String(shardOf(id)).padStart(2, '0'), sh = T.shard[k], P = sh?.players[id];
  if (!P) return null;
  const ix = Object.fromEntries(sh.cols.map((c, i) => [c, i + 2]));
  const tot = c => P.s.reduce((a, r) => a + (r[ix[c]] || 0), 0);
  const best = P.s.reduce((a, r) => (r[ix.fantasy_points_ppr] || 0) > (a?.[ix.fantasy_points_ppr] || 0) ? r : a, null);
  return { P, ix, tot, best };
}
const n0 = v => Math.round(v).toLocaleString('en-US');
function line(pos, get) {
  if (pos === 'QB') return `${n0(get('passing_yards'))} passing yards, ${n0(get('passing_tds'))} TD, ${n0(get('passing_interceptions'))} INT, ${n0(get('rushing_yards'))} rushing yards`;
  if (pos === 'RB') return `${n0(get('rushing_yards'))} rushing yards, ${n0(get('rushing_tds'))} rushing TD, ${n0(get('receptions'))} catches for ${n0(get('receiving_yards'))} yards`;
  return `${n0(get('receptions'))} catches, ${n0(get('receiving_yards'))} yards, ${n0(get('receiving_tds'))} TD`;
}
function clues(t, c) {
  const P = c.P, yrs = P.s.map(r => r[0]), first = Math.min(...yrs), last = Math.max(...yrs);
  const teams = [...new Set(P.s.map(r => r[1]))], b = c.best, initials = P.name.split(/\s+/).map(w => w[0]).join('. ') + '.';
  const ht = P.ht ? `${Math.floor(P.ht / 12)}'${P.ht % 12}"` : '';
  return [
    ['Position and era', `${P.pos}, played ${first === last ? first : `${first} to ${last}`} (${new Set(yrs).size} season${new Set(yrs).size === 1 ? '' : 's'}${first === 1999 ? ', counting from 1999' : ''})`],
    ['Career, 1999 on', `${line(P.pos, c.tot)} in ${n0(c.tot('games'))} games`],
    ['Best season', `${b[0]} with ${esc(b[1])}: ${line(P.pos, k => b[c.ix[k]] || 0)}, ${F.f1(b[c.ix.fantasy_points_ppr])} PPR points`],
    ['Teams', teams.map(esc).join(', ')],
    ['College and draft', `${esc(P.college || 'Unknown college')}${P.draft ? `, drafted ${esc(P.draft)}` : ', undrafted'}`],
    ['Last hint', `${ht}${ht && P.wt ? ', ' : ''}${P.wt ? P.wt + ' lb' : ''}. Initials ${esc(initials)}`]
  ];
}
const label = r => `${r[1]} (${r[2]}, ${r[3]}-${r[4]})`;
let byLabelMap = null;
const opts = () => byLabelMap ||= new Map(T.index.players.filter(r => ['QB', 'RB', 'WR', 'TE', 'FB'].includes(r[2])).map(r => [label(r), r]));
function cmp(g, t) {
  const arrow = (a, b, unit) => a === b ? '<span class="good">✓</span>' : `<span class="bad">${a < b ? '↑' : '↓'}</span> <span class="mute small">${a < b ? 'later' : 'earlier'}${unit || ''}</span>`;
  const more = (a, b) => Math.abs(a - b) < 1 ? '<span class="good">✓</span>' : `<span class="bad">${a < b ? '↑ more' : '↓ fewer'}</span>`;
  return `<tr class="${g[0] === t[0] ? 'me' : ''}"><td class="l"><b>${F.nm(g[1])}</b></td><td>${g[2] === t[2] ? '<span class="good">✓</span>' : `<span class="bad">✗</span> ${esc(g[2])}`}</td><td>${g[3]} ${arrow(g[3], t[3])}</td><td>${g[4]} ${arrow(g[4], t[4])}</td><td>${esc(g[5])} ${g[5] === t[5] ? '<span class="good">✓</span>' : '<span class="bad">✗</span>'}</td><td>${n0(g[6])} ${more(g[6], t[6])}</td></tr>`;
}
const squares = (st, t) => st.g.map(id => id === t[0] ? '🟩' : '⬛').join('');

function view() {
  const { n, st, target: t } = cur(), c = career(t[0]);
  if (!c) return F.notFound();
  const cl = clues(t, c), shown = st.done ? MAX : Math.min(MAX, st.g.length + 1);
  const guesses = st.g.map(id => T.index.players.find(r => r[0] === id)).filter(Boolean);
  const hero = `<section class="hero ink"><div class="wrap"><h1>${practice ? 'Practice puzzle' : `Daily trivia #${n}`}</h1><p>Guess the player in ${MAX} tries. Every miss reveals another clue and shows how your guess compares. ${practice ? 'Practice puzzles don\'t count toward your streak.' : 'A new player every day at midnight, the same puzzle for everyone.'}</p></div></section>`;
  const clueHTML = `<div class="card"><h2>Clues</h2><ol class="tv-clues">${cl.map(([h, v], i) => `<li class="${i < shown ? '' : 'locked'}"><b>${h}</b><span>${i < shown ? v : 'Unlocks after ' + (i === 1 ? 'a miss' : `${i} misses`)}</span></li>`).join('')}</ol></div>`;
  const form = st.done ? '' : `<form class="tv-form" id="tv-form" autocomplete="off"><label class="grow">Your guess (${st.g.length + 1} of ${MAX}) <input id="tv-in" list="tv-list" placeholder="Start typing a name" required></label><button class="btn on" type="submit">Guess</button><button class="btn ghost" type="button" data-tvgive="1">Give up</button></form><p class="mute small" id="tv-msg" aria-live="polite"></p>`;
  const result = st.done ? `<div class="card tv-done"><h2>${st.won ? `Got it in ${st.g.length}!` : 'Not this time.'}</h2><p>It was <a href="#c-${esc(t[0])}"><b>${esc(c.P.name)}</b></a> (${esc(t[2])}, ${t[3]}-${t[4]}).</p>
    <p class="tv-sq" aria-label="${st.g.length} guesses">${squares(st, t) || '⬛'}</p>
    <div class="controls">${practice ? '' : '<button class="btn on" data-tvshare="1">Copy result</button>'}<button class="btn" data-tvpractice="1">Play a practice puzzle</button>${practice ? '<button class="btn ghost" data-tvdaily="1">Back to today\'s puzzle</button>' : ''}</div><p class="mute small" id="tv-msg" aria-live="polite"></p></div>` : '';
  const table = guesses.length ? `<div class="card flush scroll"><h2>Your guesses</h2><table><thead><tr><th class="l">Player</th><th>Position</th><th>Debut</th><th>Last season</th><th>Last team</th><th>Career PPR pts</th></tr></thead><tbody>${guesses.map(g => cmp(g, t)).join('')}</tbody></table>
    <p class="note">Arrows point toward the answer: ↑ later means the answer debuted or retired later than your guess. Career points count from 1999.</p></div>` : '';
  const stats = `<div class="card"><h2>Your stats</h2><div class="kv tv-stats"><div><span>Played</span><b>${S.played}</b></div><div><span>Win rate</span><b>${S.played ? Math.round(S.wins / S.played * 100) : 0}%</b></div><div><span>Streak</span><b>${S.streak}</b></div><div><span>Best streak</span><b>${S.best}</b></div></div>
    <div class="tv-dist">${S.dist.map((v, i) => `<div><span>${i + 1}</span><i style="width:${Math.max(4, v / Math.max(1, ...S.dist) * 100)}%">${v}</i></div>`).join('')}</div><p class="note">Saved in this browser only.</p></div>`;
  return `${hero}<section class="sec"><div class="wrap stack">${result}${form}<datalist id="tv-list">${[...opts().keys()].map(l => `<option value="${esc(l)}">`).join('')}</datalist>
    <div class="grid2">${clueHTML}${stats}</div>${table}</div></section>`;
}

function finish(st, won) {
  st.done = true; st.won = won;
  if (st === S) {
    S.played++; S.last = S.day;
    if (won) { S.wins++; S.streak++; S.best = Math.max(S.best, S.streak); S.dist[S.g.length - 1]++; } else S.streak = 0;
  }
}
const msg = t => { const m = document.getElementById('tv-msg'); if (m) m.textContent = t; };
document.addEventListener('submit', e => {
  if (e.target.id !== 'tv-form') return;
  e.preventDefault();
  const { st, target: t } = cur(), v = document.getElementById('tv-in').value.trim();
  let r = opts().get(v);
  if (!r) { const m = [...opts().values()].filter(x => x[1].toLowerCase() === v.toLowerCase()); if (m.length === 1) r = m[0]; }
  if (!r) return msg('Pick a player from the list so we know exactly who you mean.');
  if (st.g.includes(r[0])) return msg('You already guessed that player.');
  st.g.push(r[0]);
  if (r[0] === t[0]) finish(st, true); else if (st.g.length >= MAX) finish(st, false);
  if (st === S) save();
  F.route(true);
  setTimeout(() => document.getElementById('tv-in')?.focus());
});
document.addEventListener('click', e => {
  if (!location.hash.startsWith('#trivia')) return;
  const b = e.target.closest('[data-tvgive],[data-tvshare],[data-tvpractice],[data-tvdaily]'); if (!b) return;
  const d = b.dataset, { n, st, target: t } = cur();
  if (d.tvgive) { finish(st, false); if (st === S) save(); }
  else if (d.tvshare) {
    const txt = `Fumbull trivia #${n} ${S.won ? S.g.length : 'X'}/${MAX}\n${squares(S, t)}\nhttps://fumbull.com/#trivia`;
    navigator.clipboard?.writeText(txt).then(() => msg('Copied! Paste it anywhere.'), () => msg(txt));
    return;
  }
  else if (d.tvpractice) practice = { n: today() + 1000 + Math.floor(Math.random() * POOL), g: [], done: false, won: false };
  else if (d.tvdaily) practice = null;
  const w = need();
  w ? w.then(() => F.route(true)) : F.route(true);
});

// A small card on the home page while today's puzzle is unplayed.
(F.slots.home ||= []).push(() => S.day === today() && S.done ? '' : `<a class="card tv-home" href="#trivia"><b>Daily trivia</b><span>Can you name today's mystery player in ${MAX} guesses?</span><span class="tv-go">Play →</span></a>`);
F.pages.push({ id: 'trivia', match: h => h === 'trivia', nav: 'players', need, view });
F.search.push(q => /trivia|quiz|guess|game of the day|puzzle/.test(q) ? [{ href: '#trivia', l: 'Daily trivia', s: 'Guess the player from clues' }] : []);
}
