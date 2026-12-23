/* Daily trivia (#trivia): guess the player from clues, one new puzzle a day, same for everyone.
   Players come from the history data (data/history/index.json + careers/<shard>.json, 1999 on): the
   300 skill players with the most career PPR points who played in 2005 or later. Six guesses; each
   miss reveals another clue and shows how the guess compares (position, debut, last season, team,
   career points). Progress, streak, and stats are saved in this browser (fumbull.trivia).
   The history files stop at the last finished season, so players with games this season (players.json) get
   this season added: their last season, last team, career totals, and labels run to now. The daily pool still
   picks from the plain history numbers, so every puzzle stays the same for everyone. */
{
const F = window.Fumbull, { esc, n0 } = F;
const T = { index: null, shard: {}, busy: null };
const MAX = 6, POOL = 300, START = Date.UTC(2026, 11, 17); // puzzle #1 is 17 Dec 2026
const { shardOf } = F;
const get = p => F.histGet(p); // shares history.js's cache, so index.json and career files load once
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
// take in progress from another open tab, so this one doesn't show an old puzzle state or save over a finished game
function syncTabs() {
  const k = F.store.get('trivia', null); if (!k || k.day < S.day || (k.day === S.day && S.done && !k.done)) return;
  const before = JSON.stringify(S); Object.assign(S, k);
  if (JSON.stringify(S) !== before && /^(trivia|minigames)/.test(location.hash.slice(1))) F.route(true);
}
addEventListener('storage', e => { if (e.key === 'fumbull.trivia') syncTabs(); });
addEventListener('pageshow', e => { if (e.persisted) syncTabs(); });
let practice = null; // { n, g, done, won } for extra puzzles; not counted in stats
let chal = null; // a friend's challenge from the link #trivia?c=<puzzle>.<guesses or x>: { n, k }
function readChallenge() {
  const m = /[?&]c=(\d{1,5})\.(\d|x)\b/i.exec(location.hash); if (!m) return;
  const n = +m[1], k = m[2].toLowerCase() === 'x' ? 0 : +m[2];
  if (chal && chal.n === n && chal.k === k) return;
  chal = { n, k: k > MAX ? 0 : k };
  practice = n === today() ? null : { n, g: [], done: false, won: false, chal: true };
}

const load = async () => {
  T.index ||= await get('index.json');
  const st = cur(), k = String(shardOf(st.target[0])).padStart(2, '0');
  [T.shard[k]] = await Promise.all([T.shard[k] || get(`careers/${k}.json`), F.numbersOf?.load(cur().target[0])]); // and the numbers they wore, for the last hint
};
const need = () => { readChallenge(); if (T.index) { const k = String(shardOf(cur().target[0])).padStart(2, '0'); if (T.shard[k]) return null; } return T.busy ||= load().finally(() => { T.busy = null; }); };

function cur() {
  const n = practice ? practice.n : today(), ps = T.index ? poolOf() : null;
  if (!practice && S.day !== n) { if (S.day && !(S.done && S.won) && S.last === S.day) S.streak = 0; S.day = n; S.g = []; S.done = false; S.won = false; save(); }
  const st = practice || S;
  return { n, st, target: ps ? ps[((n - 1) % ps.length + ps.length) % ps.length] : [''] };
}

// This season so far, for players who have played in it (history covers finished seasons only).
const SEASON_COLS = { completions: 'cmp', attempts: 'att', passing_yards: 'pyd', passing_tds: 'ptd', passing_interceptions: 'int', carries: 'car', rushing_yards: 'ryd', rushing_tds: 'rtd', targets: 'tgt', receptions: 'rec', receiving_yards: 'yd', receiving_tds: 'td', fantasy_points_ppr: 'ppr' };
const thisSeason = id => {
  const D = F.D, p = D?.P?.[id], yr = D?.meta?.season;
  if (!p || !yr || !p.wk?.length) return null;
  const sum = k => Math.round(p.wk.reduce((a, w) => a + (w[k] || 0), 0) * 10) / 10;
  return { yr, team: p.team, ppr: sum('ppr'), games: p.wk.length, sum };
};
const nowCache = new Map();
// An index row [id, name, pos, first, last, team, career PPR] brought up to date with this season.
const now = r => {
  if (nowCache.has(r)) return nowCache.get(r);
  const c = thisSeason(r[0]), out = c && c.yr > r[4] ? [r[0], r[1], r[2], r[3], c.yr, c.team, Math.round((r[6] + c.ppr) * 10) / 10, true] : r;
  if (F.D?.P) nowCache.set(r, out);
  return out;
};
function career(id) {
  const k = String(shardOf(id)).padStart(2, '0'), sh = T.shard[k], H = sh?.players[id];
  if (!H) return null;
  const ix = Object.fromEntries(sh.cols.map((c, i) => [c, i + 2]));
  let P = H; const c = thisSeason(id);
  if (c && !H.s.some(r => r[0] >= c.yr)) {
    const row = [c.yr, c.team, ...sh.cols.map(() => 0)];
    row[ix.games] = c.games;
    for (const [col, k] of Object.entries(SEASON_COLS)) if (ix[col] != null) row[ix[col]] = c.sum(k);
    P = { ...H, s: [...H.s, row], active: true };
  }
  const tot = c => P.s.reduce((a, r) => a + (r[ix[c]] || 0), 0);
  const best = P.s.reduce((a, r) => (r[ix.fantasy_points_ppr] || 0) > (a?.[ix.fantasy_points_ppr] || 0) ? r : a, null);
  return { P, ix, tot, best };
}
function line(pos, get) {
  if (pos === 'QB') return `${n0(get('passing_yards'))} passing yards, ${n0(get('passing_tds'))} TD, ${n0(get('passing_interceptions'))} INT, ${n0(get('rushing_yards'))} rushing yards`;
  if (pos === 'RB') return `${n0(get('rushing_yards'))} rushing yards, ${n0(get('rushing_tds'))} rushing TD, ${n0(get('receptions'))} catches for ${n0(get('receiving_yards'))} yards`;
  return `${n0(get('receptions'))} catches, ${n0(get('receiving_yards'))} yards, ${n0(get('receiving_tds'))} TD`;
}
function clues(t, c) {
  const P = c.P, yrs = P.s.map(r => r[0]), first = Math.min(...yrs), last = Math.max(...yrs);
  const teams = [...new Set(P.s.map(r => r[1]))], b = c.best, initials = P.name.split(/\s+/).map(w => w[0]).join('. ') + '.';
  const worn = F.numbersOf?.text(t[0]) || '';
  const ht = P.ht ? `${Math.floor(P.ht / 12)}'${P.ht % 12}"` : '';
  return [
    ['Position and era', `${P.pos}, ${P.active ? `playing since ${first}` : `played ${first === last ? first : `${first} to ${last}`}`} (${new Set(yrs).size} season${new Set(yrs).size === 1 ? '' : 's'}${first === 1999 ? ', counting from 1999' : ''}${P.active ? ', still active' : ''})`],
    ['Career, 1999 on', `${line(P.pos, c.tot)} in ${n0(c.tot('games'))} games`],
    ['Best season', `${b[0]} with ${esc(b[1])}: ${line(P.pos, k => b[c.ix[k]] || 0)}, ${F.f1(b[c.ix.fantasy_points_ppr])} PPR points`],
    ['Teams', teams.map(esc).join(', ')],
    ['College and draft', `${esc(P.college || 'Unknown college')}${P.draft ? `, drafted ${esc(P.draft)}` : ', undrafted'}`],
    ['Last hint', `${ht}${ht && P.wt ? ', ' : ''}${P.wt ? P.wt + ' lb' : ''}${worn ? `, wore ${worn}` : ''}. Initials ${esc(initials)}`]
  ];
}
const span = r => r[7] ? `${r[3]}-now` : `${r[3]}-${r[4]}`;
const label = r => (r = now(r), `${r[1]} (${r[2]}, ${span(r)})`);
let byLabelMap = null;
const opts = () => byLabelMap ||= new Map(T.index.players.filter(r => ['QB', 'RB', 'WR', 'TE', 'FB'].includes(r[2])).map(r => [label(r), r]));
function cmp(g, t) {
  g = now(g); t = now(t);
  const arrow = (a, b, unit) => a === b ? '<span class="good">✓</span>' : `<span class="bad">${a < b ? '↑' : '↓'}</span> <span class="mute small">${a < b ? 'later' : 'earlier'}${unit || ''}</span>`;
  const more = (a, b) => Math.abs(a - b) < 1 ? '<span class="good">✓</span>' : `<span class="bad">${a < b ? '↑ more' : '↓ fewer'}</span>`;
  return `<tr class="${g[0] === t[0] ? 'me' : ''}"><td class="l"><b>${F.nm(g[1])}</b></td><td>${g[2] === t[2] ? '<span class="good">✓</span>' : `<span class="bad">✗</span> ${esc(g[2])}`}</td><td>${g[3]} ${arrow(g[3], t[3])}</td><td>${g[4]} ${arrow(g[4], t[4])}</td><td>${esc(g[5])} ${g[5] === t[5] ? '<span class="good">✓</span>' : '<span class="bad">✗</span>'}</td><td>${n0(g[6])} ${more(g[6], t[6])}</td></tr>`;
}
const squares = (st, t) => st.g.map(id => id === t[0] ? '🟩' : '⬛').join('');

const challengeLink = (n, st) => `https://fumbull.com/#trivia?c=${n}.${st.won ? st.g.length : 'x'}`;
// Share image: the result as coloured squares, without giving the answer away.
function resultCard(n, st) {
  const K = F.cardKit;
  return { title: `Fumbull trivia #${n}`, file: `fumbull-trivia-${n}.png`, draw(ctx, logo) {
    K.frame(ctx, logo, `Daily trivia #${n}`);
    ctx.textAlign = 'left';
    ctx.font = `800 64px ${K.RUB}`; ctx.fillStyle = K.SC.cream; ctx.fillText(st.won ? `Got it in ${st.g.length}!` : 'Stumped this time', 60, 220);
    ctx.font = `600 28px ${K.INT}`; ctx.fillStyle = K.SC.mute; ctx.fillText(st.won ? `${st.g.length} of ${MAX} guesses to name the mystery player` : `All ${MAX} guesses used on the mystery player`, 60, 270);
    const sz = 96, gap = 18;
    for (let i = 0; i < MAX; i++) {
      const id = st.g[i], x = 60 + i * (sz + gap), y = 320;
      ctx.fillStyle = id == null ? K.SC.card : st.won && i === st.g.length - 1 ? '#2E9E5B' : K.SC.line;
      ctx.beginPath(); ctx.roundRect(x, y, sz, sz, 16); ctx.fill();
      if (id != null && !(st.won && i === st.g.length - 1)) { ctx.strokeStyle = K.SC.mute; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(x + 30, y + 30); ctx.lineTo(x + sz - 30, y + sz - 30); ctx.moveTo(x + sz - 30, y + 30); ctx.lineTo(x + 30, y + sz - 30); ctx.stroke(); }
      if (st.won && i === st.g.length - 1) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(x + 26, y + 50); ctx.lineTo(x + 42, y + 68); ctx.lineTo(x + 72, y + 30); ctx.stroke(); }
    }
    ctx.font = `700 30px ${K.INT}`; ctx.fillStyle = K.SC.amberT; ctx.fillText('Can you beat me? fumbull.com/#trivia', 60, 520);
  } };
}
function view() {
  readChallenge();
  const { n, st, target: t } = cur(), c = career(t[0]);
  const friend = chal && chal.n === n ? chal : null;
  const vs = friend && st.done ? (!st.won ? 'Your friend takes this one.' : !friend.k ? 'You beat your friend, who didn\'t get it.' : st.g.length < friend.k ? `You win: ${st.g.length} guesses to your friend's ${friend.k}.` : st.g.length === friend.k ? `A tie: you both took ${friend.k}.` : `Your friend wins: ${friend.k} guesses to your ${st.g.length}.`) : '';
  const banner = friend ? `<div class="card tv-chal"><b>🏈 You've been challenged!</b> ${friend.k ? `A friend solved puzzle #${n} in ${friend.k} of ${MAX} guesses. Can you beat that?` : `A friend couldn't crack puzzle #${n}. Can you?`}${vs ? ` <b>${esc(vs)}</b>` : ''}${practice ? ' <span class="mute small">This one doesn\'t count toward your streak.</span>' : ''}</div>` : '';
  if (!c) return F.notFound();
  const cl = clues(t, c), shown = st.done ? MAX : Math.min(MAX, st.g.length + 1);
  const guesses = st.g.map(id => T.index.players.find(r => r[0] === id)).filter(Boolean);
  const hero = `<section class="hero ink"><div class="wrap"><a class="crumb" href="#players">← Players</a><h1>${practice ? 'Practice puzzle' : `Daily trivia #${n}`}</h1><p>Guess the player in ${MAX} tries. Every miss reveals another clue and shows how your guess compares. ${practice ? 'Practice puzzles don\'t count toward your streak.' : 'A new player every day at midnight, the same puzzle for everyone.'}</p></div></section>`;
  const clueHTML = `<div class="card"><h2>Clues</h2><ol class="tv-clues">${cl.map(([h, v], i) => `<li class="${i < shown ? '' : 'locked'}"><b>${h}</b><span>${i < shown ? v : 'Unlocks after ' + (i === 1 ? 'a miss' : `${i} misses`)}</span></li>`).join('')}</ol></div>`;
  const form = st.done ? '' : `<form class="tv-form" id="tv-form" autocomplete="off"><label class="grow">Your guess (${st.g.length + 1} of ${MAX}) <input id="tv-in" list="tv-list" placeholder="Start typing a name" required></label><button class="btn on" type="submit">Guess</button><button class="btn ghost" type="button" data-tvgive="1">Give up</button></form><p class="mute small" id="tv-msg" aria-live="polite"></p>`;
  const result = st.done ? `<div class="card tv-done"><h2>${st.won ? `Got it in ${st.g.length}!` : 'Not this time.'}</h2><p>It was <a href="#c-${esc(t[0])}"><b>${esc(c.P.name)}</b></a> (${esc(t[2])}, ${span(now(t))}).</p>
    <p class="tv-sq" aria-label="${st.g.length} guesses">${squares(st, t) || '⬛'}</p>
    <div class="controls"><button class="btn on" data-tvcard="1"><span class="bi" aria-hidden="true">📣</span>Share result card</button><button class="btn" data-tvchal="1"><span class="bi" aria-hidden="true">⚔️</span>Challenge a friend</button><button class="btn" data-tvshare="1">Copy result</button><button class="btn" data-tvpractice="1">Play a practice puzzle</button>${practice ? '<button class="btn ghost" data-tvdaily="1">Back to today\'s puzzle</button>' : ''}</div><p class="mute small" id="tv-msg" aria-live="polite"></p></div>` : '';
  const table = guesses.length ? `<div class="card flush scroll"><h2>Your guesses</h2><table><thead><tr><th class="l">Player</th><th>Position</th><th>Debut</th><th>Last season</th><th>Last team</th><th>Career PPR pts</th></tr></thead><tbody>${guesses.map(g => cmp(g, t)).join('')}</tbody></table>
    <p class="note">Arrows point toward the answer: ↑ later means the answer debuted or retired later than your guess. Players still in the league show this season as their last. Career points count from 1999.</p></div>` : '';
  const stats = `<div class="card" data-phshut><h2>Your stats</h2><div class="kv tv-stats"><div><span>Played</span><b>${S.played}</b></div><div><span>Win rate</span><b>${S.played ? Math.round(S.wins / S.played * 100) : 0}%</b></div><div><span>Streak</span><b>${S.streak}</b></div><div><span>Best streak</span><b>${S.best}</b></div></div>
    <div class="tv-dist">${S.dist.map((v, i) => `<div><span>${i + 1}</span><i data-s="width:${Math.max(4, v / Math.max(1, ...S.dist) * 100)}%">${v}</i></div>`).join('')}</div><p class="note">Saved in this browser. ${F.account?.named() ? 'Your leaderboard streak is saved to your account too.' : '<a href="#account">Sign in</a> (optional) to keep your streak on the leaderboard.'}</p></div>`;
  return `${hero}<section class="sec"><div class="wrap stack">${banner}${result}${form}<datalist id="tv-list">${[...opts().keys()].map(l => `<option value="${esc(l)}">`).join('')}</datalist>
    <div class="grid2">${clueHTML}${stats}</div>${table}${practice ? '' : (F.slots.trivia || []).map(f => f()).join('')}</div></section>`;
}

function finish(st, won) {
  st.done = true; st.won = won;
  if (st === S) {
    S.played++; S.last = S.day;
    if (won) { S.wins++; S.streak++; S.best = Math.max(S.best, S.streak); S.dist[S.g.length - 1]++; } else S.streak = 0;
    dispatchEvent(new CustomEvent('fumbull:trivia', { detail: { n: S.day, g: S.g.slice(), won } })); // account.js saves it for the leaderboard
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
  const b = e.target.closest('[data-tvgive],[data-tvshare],[data-tvpractice],[data-tvdaily],[data-tvcard],[data-tvchal]'); if (!b) return;
  const d = b.dataset, { n, st, target: t } = cur();
  if (d.tvgive) { finish(st, false); if (st === S) save(); }
  else if (d.tvshare || d.tvchal) {
    const link = challengeLink(n, st), txt = d.tvchal ? `${st.won ? `I got Fumbull trivia #${n} in ${st.g.length}/${MAX}.` : `Fumbull trivia #${n} beat me.`} Think you can do better? ${link}` : `Fumbull trivia #${n} ${st.won ? st.g.length : 'X'}/${MAX}\n${squares(st, t)}\n${link}`;
    if (d.tvchal && navigator.share) navigator.share({ title: `Fumbull trivia #${n}`, text: txt }).catch(() => {});
    else navigator.clipboard?.writeText(txt).then(() => msg(d.tvchal ? 'Challenge link copied! Send it to a friend.' : 'Copied! Paste it anywhere.'), () => msg(txt));
    return;
  }
  else if (d.tvcard) { F.share(resultCard(n, st)); return; }
  else if (d.tvpractice) practice = { n: today() + 1000 + Math.floor(Math.random() * POOL), g: [], done: false, won: false };
  else if (d.tvdaily) { practice = null; chal = null; if (location.hash !== '#trivia') { location.hash = 'trivia'; return; } }
  const w = need();
  w ? w.then(() => F.route(true)) : F.route(true);
});

// A small card on the home page while today's puzzle is unplayed.
(F.slots.home ||= []).push(() => S.day === today() && S.done ? '' : `<a class="card tv-home" href="#trivia"><b>Daily trivia</b><span>Can you name today's mystery player in ${MAX} guesses?</span><span class="tv-go">Play</span></a>`);
// today's daily puzzle as it stands, for account.js (leaderboards)
F.triviaDaily = () => { const n = today(); return S.day === n ? { n, g: S.g.slice(), done: S.done, won: S.won } : { n, g: [], done: false, won: false }; };
F.pages.push({ id: 'trivia', match: h => h === 'trivia', nav: 'play', need, view });
F.search.push(q => /trivia|quiz|guess|game of the day|puzzle/.test(q) ? [{ href: '#trivia', l: 'Daily trivia', s: 'Guess the player from clues' }] : []);
}
