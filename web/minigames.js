/* Mini games (#minigames, #play-<game>?n=<puzzle>): ten daily football games, the same puzzles for everyone.
   - #play-cointoss    Coin toss: which of two players had more of a stat in a season? Keep the streak going.
   - #play-lineup      Lineup matchup: one season's stat line, blurred; every miss clears more of it.
   - #play-rollout     Roster rollout: name as many players from one team season as you can in two minutes.
   - #play-journeyman  Journeyman: only the teams a player played for, in order. Who is it?
   - #play-boxscore    Box score: guess a past playoff game's final score from its box score.
   - #play-gridiron    Gridiron: a 3x3 grid where each square needs a player who fits its row and its column.
   - #play-routes      Routes: draw one line through every square of the field, hitting the numbers in order.
   - #play-scramble    Scramble: player and team names wind through a letter grid; find them all.
   - #play-laundry  Laundry: name five teams (NFL and college) from their Fumbull badges, drawn one part at a time.
   - #play-nameplate  Nameplate: name the player from every number they wore, one jersey per number and team.
   - #minigames-week   Your week, Monday to Sunday: gold days, best results, and streaks, with a share card.
   Puzzles come from data/minigames/days/<n>.json (scripts/build_minigames.py; #1 is 17 Dec 2026, like daily
   trivia) and player facts from data/minigames/players.json (history 1999 on). Progress and stats are saved in this
   browser (fumbull.mg). Signed-in players (account.js, optional) send each finished daily game to the accounts
   server, which scores it again from the same files, for the leaderboards and streaks. Earlier puzzles can be
   played any time but don't count. */
{
const F = window.Fumbull, { esc, n0 } = F;
const START = Date.UTC(2026, 11, 17);
const today = () => { const d = new Date(); return Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - START) / 864e5) + 1; };
const GAMES = [
  { id: 'cointoss', t: 'Coin toss', i: '🪙', b: 'Which player had more? Call it right to keep your streak going.' },
  { id: 'lineup', t: 'Lineup matchup', i: '🕵️', b: 'One season\'s stat line, blurred. Every miss clears up more of it.', solve: 1 },
  { id: 'rollout', t: 'Roster rollout', i: '⏱️', b: 'Name as many players from one team\'s season as you can in two minutes.' },
  { id: 'journeyman', t: 'Journeyman', i: '🧳', b: 'Only the teams a player played for, in order. Who is it?', solve: 1 },
  { id: 'boxscore', t: 'Box score', i: '🎯', b: 'Guess the final score of a past playoff game from its box score.' },
  { id: 'gridiron', t: 'Gridiron', i: '#️⃣', b: 'Fill a 3x3 grid with players who fit both their row and their column.' },
  { id: 'routes', t: 'Routes', i: '↪️', b: 'Draw one route through every square of the field, hitting the numbers in order.', timed: 1 },
  { id: 'scramble', t: 'Scramble', i: '🔤', b: 'Player and team names wind through a grid of letters. Find them all.', timed: 1, solve: 1 },
  { id: 'laundry', t: 'Laundry', i: '🧺', b: 'Name the team from its badge: the background color, then the slant and stripes, then the letters.' },
  { id: 'nameplate', t: 'Nameplate', i: '🎽', b: 'Every number a player wore, with the name missing. Who is it?', solve: 1 }];
const SINCE = { laundry: 6, nameplate: 7 }; // games added later: a full slate before a game's first day doesn't need it
const GBY = Object.fromEntries(GAMES.map(g => [g.id, g]));
F.mgGames = GAMES; // names and icons for profiles
// badges: worked out from each game's best streak, best score, and days played, plus days with every game played.
// The same rules run on your own numbers (Mini games page) and on a profile's numbers from the server.
const BADGES = [
  ['streak3', '🔥', 'Hot streak', 'A 3-day streak in any game', x => maxOf(x, 'best') >= 3],
  ['streak7', '📅', 'Week warrior', 'A 7-day streak in any game', x => maxOf(x, 'best') >= 7],
  ['streak30', '🏋️', 'Iron man', 'A 30-day streak in any game', x => maxOf(x, 'best') >= 30],
  ['hothand', '🪙', 'Hot hand', '15 in a row in Coin toss', x => topOf(x, 'cointoss') >= 15],
  ['perfect', '💯', 'Perfect toss', 'All 40 right in Coin toss', x => topOf(x, 'cointoss') >= 40],
  ['oneread', '🕵️', 'First read', 'Lineup matchup in one guess', x => topOf(x, 'lineup') >= 6],
  ['scout', '🧳', 'Scout\'s eye', 'Journeyman in one guess', x => topOf(x, 'journeyman') >= 6],
  ['rollcall', '⏱️', 'Roll call', '25 names in Roster rollout', x => topOf(x, 'rollout') >= 25],
  ['calledit', '🎯', 'Called it', 'The exact final score in Box score', x => topOf(x, 'boxscore') >= 100],
  ['fullgrid', '#️⃣', 'Full grid', 'All 9 squares in Gridiron', x => topOf(x, 'gridiron') >= 9],
  ['quickroute', '↪️', 'Quick route', 'Routes in under a minute', x => topOf(x, 'routes') >= 3540],
  ['fastbreak', '🔤', 'Fast break', 'Scramble in under two minutes', x => topOf(x, 'scramble') >= 3480],
  ['colorfast', '🧺', 'Colorfast', '12 of 15 points in Laundry', x => topOf(x, 'laundry') >= 12],
  ['jerseyknow', '🎽', 'By the numbers', 'Nameplate in one guess', x => topOf(x, 'nameplate') >= 6],
  ['utility', '🧩', 'Utility player', 'Played eight different games', x => GAMES.filter(G => x.games[G.id]?.days).length >= 8],
  ['fullslate', '🗓️', 'Full slate', 'Every game on one day', x => (x.slate || 0) >= 1],
];
const maxOf = (x, k) => Math.max(0, ...Object.values(x.games).map(v => v[k] || 0));
const topOf = (x, g) => x.games[g]?.top || 0;
const badgesOf = x => BADGES.filter(b => b[4](x));
const badgeList = (list, all) => `<ul class="mg-badges">${(all ? BADGES : list).map(b => { const got = !all || list.includes(b);
  return `<li class="${got ? '' : 'locked'}" title="${esc(b[3])}"><span aria-hidden="true">${b[1]}</span><b>${esc(b[2])}</b><small>${esc(b[3])}</small></li>`; }).join('')}</ul>`;
F.mgBadges = x => badgesOf(x); F.mgBadgeList = badgeList;
// your own numbers, from this browser
function localStats() {
  const games = {}; for (const G of GAMES) { const r = rec(G.id); games[G.id] = { best: r.best, top: r.top, days: Object.values(r.s).filter(v => v.done).length }; }
  const ns = new Set(GAMES.flatMap(G => Object.keys(rec(G.id).s)));
  return { games, slate: [...ns].filter(n => dayCount(+n).full).length };
}
// one day's games: how many are finished, out of how many count toward a full slate (the calendar and the badge share this)
function dayCount(n) {
  const need = GAMES.filter(G => n >= (SINCE[G.id] || 1)), done = need.filter(G => rec(G.id).s[n]?.done).length;
  const full = done === need.length;
  return { done, of: need.length, full, late: full && need.some(G => rec(G.id).s[n].d > n) }; // late: at least one was finished after its own day
}
const HL_STAT = { pyd: 'passing yards', ptd: 'passing touchdowns', ryd: 'rushing yards', rtd: 'rushing touchdowns', yd: 'receiving yards', rec: 'catches', sk: 'sacks', int: 'interceptions' };
const ACH = { p4k: '4,000-yard passing season', r1k: '1,000-yard rushing season', c1k: '1,000-yard receiving season', td10: '10+ touchdown season (rushing and receiving)', s10: '10+ sack season', i5: '5+ interception season', sb: 'Won a Super Bowl', r1: 'First-round pick' };
const OLD = { OAK: 'Oakland Raiders', SD: 'San Diego Chargers', STL: 'St. Louis Rams' };
const FRN = { STL: 'LA', SD: 'LAC', OAK: 'LV' };
const tName = id => OLD[id] || F.D?.T?.[id]?.name || id;
const ROSTER_SECS = 120, MAXG = 6;
const GUESS = { lineup: d => d.gp[0], journeyman: d => d.cp[0], nameplate: d => d.np[0] }; // games with one mystery player: who it is

/* ---------- data ---------- */
const M = { P: null, last: 0, days: {}, box: {}, list: null, sh: undefined, cg: {} };
const loadP = () => M.P ? null : F.getJSON('minigames/players.json').then(d => { M.P = d?.P || {}; M.last = d?.last || 0; });
const loadSh = () => M.sh !== undefined ? null : F.getJSON('minigames/schints.json').then(h => { M.sh = h || null; }); // Scramble hints
const loadDay = n => n in M.days ? null : F.getJSON(`minigames/days/${n}.json`).then(d => { M.days[n] = d || null; });
const boxKey = f => `${f[0].slice(0, 4)}-${String(f[1]).padStart(2, '0')}`;
const loadBox = f => M.box[boxKey(f)] !== undefined ? null : F.getJSON(`history/box/${boxKey(f)}.json`).then(d => { M.box[boxKey(f)] = d || null; });
const span = p => `${p[2][0][1]}-${p[2].at(-1)[2]}`;
const label = id => { const p = M.P[id]; return p ? `${p[0]} (${p[1]}, ${span(p)})` : id; };
const fold = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, '');
const list = () => M.list ||= Object.entries(M.P).map(([id, p]) => [id, fold(p[0]), p[2].reduce((a, s) => a + s[2] - s[1] + 1, 0)]);
function suggest(q) {
  q = fold(q).trim(); if (q.length < 2) return [];
  return list().filter(r => r[1].includes(q)).sort((a, b) => (b[1].startsWith(q) - a[1].startsWith(q)) || b[2] - a[2] || a[1].localeCompare(b[1])).slice(0, 8).map(r => r[0]);
}
const fits = (id, crit) => { const p = M.P[id], [k, v] = crit.split(':'); return !!p && (k === 't' ? p[2].some(s => (FRN[s[0]] || s[0]) === v) : p[3].includes(v)); };
// a team's badge and nickname on phones, where the full name would break mid-word
const critHead = c => c.startsWith('t:') ? `<span class="ph-x">${esc(critLabel(c))}</span><span class="ph-o">${F.tmb(c.slice(2))}<small>${esc(F.nick(c.slice(2)))}</small></span>` : esc(critLabel(c));
const critLabel = c => { const [k, v] = c.split(':'); return k === 't' ? tName(v) : ACH[v] || v; };
const onRoster = (id, team, yr) => !!M.P[id]?.[2].some(s => s[0] === team && s[1] <= yr && yr <= s[2]);
const finalPoints = (ga, gh, a, h) => { let p = Math.max(0, 100 - 2 * (Math.abs(ga - a) + Math.abs(gh - h))); if ((ga > gh) !== (a > h) || (ga === gh) !== (a === h)) p = Math.floor(p / 2); return p; };

/* ---------- saved progress: fumbull.mg = { <game>: { s: { <n>: state }, played, wins, streak, best, last, top } } ---------- */
const S = F.store.get('mg', {});
const rec = g => S[g] ||= { s: {}, played: 0, wins: 0, streak: 0, best: 0, last: 0, top: 0 };
const save = () => { for (const g of Object.keys(S)) { const ks = Object.keys(S[g].s).map(Number).sort((a, b) => b - a); for (const k of ks.slice(30)) delete S[g].s[k]; } F.store.set('mg', S); };
// A finished game keeps d, the day (as a puzzle number) it was finished on. Results saved before 22 Dec 2026 don't have it, so
// work it out once from what they do have: r.played counts only games finished on their own day.
const FIRST_LIVE = 4; // the mini games opened on puzzle 4's day, so 1 to 3 can only have been finished later
for (const g of Object.keys(S)) {
  const r = rec(g), done = Object.keys(r.s).map(Number).filter(n => r.s[n].done), old = done.filter(n => r.s[n].d == null); if (!old.length) continue;
  const dayOf = ms => { const d = new Date(ms); return Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - START) / 864e5) + 1; };
  const late = n => n < FIRST_LIVE || (r.s[n].t0 && dayOf(r.s[n].t0) > n), sure = n => r.s[n].sent || (n <= r.last && n > r.last - r.streak);
  const known = done.filter(n => r.s[n].d === n || (r.s[n].d == null && !late(n) && sure(n))).length;
  for (const n of old) r.s[n].d = late(n) || (!sure(n) && known >= r.played) ? n + 1 : n; // can't tell: give the day the benefit of the doubt
}
// Every open tab holds its own copy of S, so take in what another tab saved. Otherwise this tab keeps showing "Play" for a
// game finished there, and its next save would erase that result. A finished game always beats an unfinished one.
function syncTabs() {
  const kept = F.store.get('mg', {}), before = JSON.stringify(S);
  for (const G of GAMES) {
    const k = kept[G.id]; if (!k) continue;
    const r = rec(G.id);
    for (const n of Object.keys(k.s)) { const a = r.s[n], b = k.s[n]; if (!a?.done) r.s[n] = b; else if (b.sent) { a.sent = b.sent; if (b.why) a.why = b.why; } }
    if (k.played >= r.played) for (const f of ['played', 'wins', 'streak', 'best', 'last', 'top']) r[f] = k[f];
  }
  if (JSON.stringify(S) !== before && /^(minigames|play-)/.test(location.hash.slice(1))) F.route(true);
}
addEventListener('storage', e => { if (e.key === 'fumbull.mg') syncTabs(); });
addEventListener('pageshow', e => { if (e.persisted) syncTabs(); }); // back button: a page kept in memory misses storage events
const stateOf = (g, n) => rec(g).s[n] ||= ({ cointoss: { a: [], show: false }, lineup: { g: [] }, journeyman: { g: [] }, rollout: { named: [], miss: 0, t0: 0 }, boxscore: {}, gridiron: { a: Array(9).fill(''), sel: 0 }, routes: { p: [], t0: 0 }, scramble: { f: [], t0: 0 }, laundry: { a: [[]], show: false }, nameplate: { g: [] } }[g]);
const streakNow = r => r.last >= today() - 1 ? r.streak : 0;
const q = F.hashQ;
const pageGame = () => { const m = /^play-([a-z]+)/.exec(location.hash.slice(1)); return m && GBY[m[1]] ? m[1] : null; };
const pageN = () => { const n = +q().get('n'); return n >= 1 && n <= today() ? n : today(); };

// score, solved, and label for a finished game: the same as the accounts server works out
function result(g, n, st) {
  const d = M.days[n];
  if (g === 'cointoss') { const s = st.a.filter((x, i) => x === hlRight(d.hl[i])).length; return [s, 1, `${s} in a row`]; }
  if (GUESS[g]) { const ans = GUESS[g](d), won = st.g.at(-1) === ans; return [won ? 7 - st.g.length : 0, +won, `${won ? st.g.length : 'X'}/${MAXG}`]; }
  if (g === 'rollout') { const s = st.named.length; return [s, 1, `${s} of ${d.rs[3]}`]; }
  if (g === 'boxscore') { const p = finalPoints(st.ga, st.gh, d.fs[6], d.fs[7]); return [p, 1, `${p} points`]; }
  if (g === 'laundry') { const s = d.cg.reduce((x, t, i) => x + cgPts(t, st.a[i] || []), 0); return [s, 1, `${s}/${d.cg.length * CG_STEPS}`]; }
  if (GBY[g].timed) { if (st.gave) return [0, 0, 'Revealed']; const t = st.secs || 0; return [Math.max(1, 3600 - t), 1, clock(t)]; }
  if (g === 'gridiron') { const s = gridCells(d).filter((c, i) => st.a[i] && fits(st.a[i], c[0]) && fits(st.a[i], c[1])).length; return [s, 1, `${s}/9`]; }
}
const answerOf = (g, st) => g === 'routes' ? st.p : g === 'scramble' ? st.f.map(i => M.days[pageN()].sc.words[i][0]) : g === 'cointoss' ? st.a : GUESS[g] ? st.g : g === 'rollout' ? st.named : g === 'boxscore' ? { a: st.ga, h: st.gh } : st.a;
function finish(g, n, st) {
  st.done = true; st.d = today(); if (st.t0 && GBY[g].timed) st.secs = Math.round((Date.now() - st.t0) / 1000);
  const [score, won, lab] = result(g, n, st); st.lab = lab;
  if (n === today()) {
    const r = rec(g); r.played++; r.top = Math.max(r.top, score);
    if (won) { r.wins++; r.streak = (r.last === n - 1 ? r.streak : 0) + 1; r.best = Math.max(r.best, r.streak); r.last = n; } else r.streak = 0;
    send(g, n, st);
  }
  save();
}

/* ---------- leaderboards (optional accounts, account.js) ---------- */
const LB = { data: {}, busy: {}, lg: F.store.get('acctLg', '') };
const A = () => F.account;
async function send(g, n, st, quiet) {
  if (!A()?.named() || st.sent || st.gave) return;
  if (GUESS[g] && !st.g.length) { st.sent = 1; st.why = 'you gave up before making a guess.'; save(); return; }
  try { await A().api('games/result', { game: g, n, a: answerOf(g, st) }); st.sent = 1; }
  catch (e) { if (e.code === 400 || e.code === 404) { st.sent = 1; st.why = e.message; } else if (!quiet) console.warn('game result not saved', e.message); }
  save(); delete LB.data[g]; topStale(g); if (pageGame() === g) F.route(true);
}
function lbLoad(g, n) {
  const k = `${g}|${n}|${LB.lg}`;
  if (LB.data[g]?.k === k || LB.busy[g]) return;
  LB.busy[g] = (async () => {
    const st = rec(g).s[n];
    if (st?.done && !st.sent && n === today()) await send(g, n, st, true);
    try { LB.data[g] = { k, v: await A().api(`games/board?game=${g}&n=${n}${LB.lg ? `&league=${LB.lg}` : ''}`) }; }
    catch (e) { if (e.code === 403) LB.lg = ''; LB.data[g] = { k, v: null }; }
    LB.busy[g] = null; if (pageGame() === g) F.route(true);
  })();
}
function boardCard(g, n, st) {
  const ac = A(); if (!ac || ac.up === false || n !== today()) return '';
  if (ac.me === undefined) { ac.ensure()?.then(() => pageGame() === g && F.route(true)); return ''; }
  const solve = GBY[g].solve;
  if (!ac.named()) return `<div class="card ac-card"><h2>Leaderboards and streaks</h2><p>${ac.signedIn() ? '<a href="#account">Pick a display name</a>' : `<a href="#account" data-acback="play-${g}">Sign in</a>`} to put your daily results on the leaderboard and keep your streak across phones and computers. Optional, and the game works the same without it.${g === 'rollout' ? ' For Roster rollout, sign in before you start the clock.' : ''}</p></div>`;
  lbLoad(g, n);
  const T = LB.data[g]?.v;
  if (!T) return `<div class="card"><h2>Leaderboards</h2><p class="mute">${LB.busy[g] ? 'Loading…' : 'Couldn\'t load the leaderboard just now.'}</p></div>`;
  const sel = ac.me.leagues.length ? `<label class="small ac-inline">Board <select id="mg-lg">${ac.leagueOpts(LB.lg)}</select></label>` : '';
  const day = st.done ? (T.today.length ? `<div class="card flush scroll"><table><thead><tr><th>#</th><th class="l">Player</th><th>Result</th></tr></thead><tbody>${T.today.map(r => `<tr class="${r.me ? 'me' : ''}"><td>${r.rank}</td><td class="l">${ac.who ? ac.who(r) : `<b>${esc(r.name)}</b>`}</td><td>${esc(r.label)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="mute">Nobody yet.</p>')
    : `<p class="mute">Finish today's game to see how everyone did. ${T.played} played so far.</p>`;
  const sk = T.streaks.length ? `<div class="card flush scroll"><table><thead><tr><th class="l">Player</th><th>Streak</th><th>Best</th><th>Days</th></tr></thead><tbody>${T.streaks.map(r => `<tr class="${r.me ? 'me' : ''}"><td class="l">${ac.who ? ac.who(r) : `<b>${esc(r.name)}</b>`}</td><td>${r.cur}</td><td>${r.best}</td><td>${r.days}</td></tr>`).join('')}</tbody></table></div>` : '<p class="mute">No streaks yet.</p>';
  const you = T.you ? `<p class="small">You: ${T.you.cur} day${T.you.cur === 1 ? '' : 's'} in a row (best ${T.you.best})${T.you.today ? `, today ${esc(T.you.today.label)}` : ''}.</p>` : '';
  const why = st.why ? `<p class="small mute">Today's result isn't on the board: ${esc(st.why)}</p>` : '';
  return `<div class="card"><div class="head"><h2>Leaderboards, #${T.n}</h2>${sel}</div>${you}${why}<div class="grid2"><div><h3>Today</h3>${day}</div><div><h3>Streaks</h3>${sk}</div></div>
    <p class="note">Ranked by result, then who finished first. Streaks count days in a row ${solve ? 'solved' : 'played'}, from results saved while signed in. The server checks every result against the day's puzzle.</p></div>`;
}

/* ---------- shared pieces ---------- */
const acBox = (ph, lab) => `<div class="mg-ac"><label class="grow">${lab} <input id="mg-in" data-mgac autocomplete="off" autocorrect="off" autocapitalize="words" enterkeyhint="done" spellcheck="false" placeholder="${esc(ph)}" aria-autocomplete="list" aria-controls="mg-sug"></label><ul id="mg-sug" class="mg-sug" role="listbox" hidden></ul></div>`;
const msgP = () => '<p class="mute small" id="mg-msg" aria-live="polite"></p>';
const say = t => { const m = document.getElementById('mg-msg'); if (m) m.textContent = t; };
const pLink = id => `<a href="#c-${esc(id)}">${esc(M.P[id]?.[0] || id)}</a>`;
function shareText(g, n, st) {
  const d = M.days[n], head = `Fumbull ${GBY[g].t} #${n}`, link = `fumbull.com/#play-${g}`;
  if (g === 'cointoss') return `${head}\n🔥 ${st.lab}\n${link}`;
  if (GUESS[g]) { const ans = GUESS[g](d); return `${head} ${st.lab}\n${st.g.map(x => x === ans ? '🟩' : '⬛').join('')}\n${link}`; }
  if (g === 'rollout') return `${head}\n${d.rs[1]} ${tName(d.rs[0])}: ${st.lab} in 2:00\n${link}`;
  if (g === 'boxscore') return `${head}\n🎯 ${st.lab}\n${link}`;
  if (g === 'routes') return `${head}\n🏈 Every square in ${st.lab}\n${link}`;
  if (g === 'scramble') return `${head}: ${d.sc.theme}\n🔤 ${st.gave ? `${st.f.length} of ${d.sc.words.length} found` : `All ${d.sc.words.length} names in ${st.lab}`}\n${link}`;
  if (g === 'laundry') return `${head} ${st.lab}\n${d.cg.map((t, i) => ['⬛', '🟧', '🟨', '🟩'][cgPts(t, st.a[i] || [])]).join('')}\n${link}`;
  const cells = gridCells(d).map((c, i) => st.a[i] ? (fits(st.a[i], c[0]) && fits(st.a[i], c[1]) ? '🟩' : '🟥') : '⬜');
  return `${head} ${st.lab}\n${[0, 3, 6].map(i => cells.slice(i, i + 3).join('')).join('\n')}\n${link}`;
}
function statsCard(g) {
  const r = rec(g), solve = GBY[g].solve;
  return `<div class="card" data-phshut><h2>Your stats</h2><div class="kv tv-stats"><div><span>Played</span><b>${r.played}</b></div>${solve ? `<div><span>Solved</span><b>${r.played ? Math.round(r.wins / r.played * 100) : 0}%</b></div>` : `<div><span>Best</span><b>${r.top}</b></div>`}<div><span>Streak</span><b>${streakNow(r)}</b></div><div><span>Best streak</span><b>${r.best}</b></div></div>
    <p class="note">Saved in this browser. The streak counts days in a row ${solve ? 'solved' : 'played'}.</p></div>`;
}
// every game's leaderboard (this week or all time) on a game's main page: that game's is open, the others are folded and
// load when opened. Anyone can look, signing in puts you on them
const TOP = { p: 'week', d: {}, at: {}, busy: {}, open: {} }, TOP_MS = 60000; // a board older than a minute is fetched again, with the old one showing meanwhile
const topStale = g => { for (const k of Object.keys(TOP.at)) if (k.startsWith(`${g}|`)) delete TOP.at[k]; };
async function topLoad(g, k) {
  const n = today(), st = rec(g).s[n];
  if (st?.done && !st.sent && A().named()) { await loadDay(n); if (M.days[n]) await send(g, n, st, true); } // finished before signing in, or the first try didn't get through
  try { TOP.d[k] = await A().api(`games/top?game=${g}&period=${k.split('|')[1]}${LB.lg ? `&league=${LB.lg}` : ''}`); }
  catch (e) { if (e.code === 403) LB.lg = ''; TOP.d[k] ||= null; }
  TOP.at[k] = Date.now();
}
const archGame = () => { const m = /^minigames-([a-z]+)$/.exec(F.page()); return m && GBY[m[1]] ? m[1] : null; };
const topOpen = g => TOP.open[g] ?? g === archGame();
const topKey = g => `${g}|${TOP.p}|${LB.lg}`;
function topFetch(g) {
  const k = topKey(g), lg = LB.lg;
  if (Date.now() - TOP.at[k] < TOP_MS || TOP.busy[k]) return;
  TOP.busy[k] = topLoad(g, k).finally(() => {
    delete TOP.busy[k]; if (!archGame()) return;
    if (LB.lg !== lg) { F.route(true); return; } // no longer in that league: back to everyone
    const el = document.querySelector(`[data-mgfold="${g}"] > div`); if (el && k === topKey(g)) el.innerHTML = topBody(g); // only this board, so focus and scrolling stay put
  });
}
function topBody(g) {
  const ac = A(), T = TOP.d[topKey(g)], timed = GBY[g].timed, solve = GBY[g].solve;
  const name = r => ac.who ? ac.who(r) : `<b>${esc(r.name)}</b>`;
  const cols = timed ? [['Solved', r => r.clocked], ['Average', r => r.avg == null ? '–' : clock(r.avg)], ['Fastest', r => r.fast == null ? '–' : clock(r.fast)]]
    : [['Played', r => r.days], ...(solve ? [['Solved', r => r.won]] : []), ['Total', r => n0(r.total)], ['Best', r => n0(r.best)]];
  const mine = rec(g).s[today()], why = ac.named() && mine?.done && mine.why ? `<p class="small mute">Your result today isn't on the board: ${esc(mine.why)}</p>` : '';
  const start = !ac.named() ? 'Sign in and play to start the board.' : mine?.done ? '' : `You're signed in, so finish <a href="#play-${g}">today's puzzle</a> to start the board.`;
  const body = T === undefined ? '<p class="mute">Loading…</p>' : !T ? '<p class="mute">Couldn\'t load the leaderboard just now.</p>'
    : !T.rows.length ? `<p class="mute">No results ${TOP.p === 'week' ? 'this week' : 'yet'}. ${start}</p>`
    : `<div class="scroll"><table><thead><tr><th>#</th><th class="l">Player</th>${cols.map(c => `<th>${c[0]}</th>`).join('')}</tr></thead><tbody>${T.rows.map(r => `<tr class="${r.me ? 'me' : ''}"><td>${r.rank}</td><td class="l">${name(r)}</td>${cols.map(c => `<td>${c[1](r)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  const how = timed ? 'Ranked by puzzles solved on the clock, then average time.' : `Ranked by total ${g === 'boxscore' ? 'points' : 'score'} across the puzzles, then puzzles played.`;
  return `${body}${why}<p class="note">${how}</p>`;
}
function topCard(g) {
  const ac = A(); if (!ac || ac.up === false) return '';
  if (ac.me === undefined) { ac.ensure()?.then(() => archGame() === g && F.route(true)); return ''; }
  const tabs = `<div class="seg" role="group" aria-label="Period">${[['week', 'This week'], ['all', 'All time']].map(([v, l]) => `<button type="button" class="${TOP.p === v ? 'on' : ''}" aria-pressed="${TOP.p === v}" data-mgtop="${v}">${l}</button>`).join('')}</div>`;
  const sel = ac.me?.leagues?.length ? `<label class="small ac-inline">Board <select id="mg-lg">${ac.leagueOpts(LB.lg)}</select></label>` : '';
  const folds = [GBY[g], ...GAMES.filter(x => x.id !== g)].map(G => {
    const open = topOpen(G.id); if (open) topFetch(G.id);
    return `<details class="cf-hsub" data-mgfold="${G.id}" data-jnsub="${esc(G.t)}"${open ? ' open' : ''}><summary><h3><span aria-hidden="true">${G.i}</span> ${esc(G.t)}</h3></summary><div>${topBody(G.id)}</div></details>`;
  }).join('');
  const t = today(), span2 = TOP.p === 'week' ? `This week means puzzles #${Math.max(1, t - 6)} to #${t}. ` : '';
  const join = ac.named() ? '' : ` <a href="#account" data-acback="minigames-${g}">${ac.signedIn() ? 'Pick a display name' : 'Sign in'}</a> (optional) to get on the boards.`;
  return `<div class="card"><div class="head"><h2>Leaderboards</h2>${tabs}${sel}</div>${folds}<p class="note">${span2}Only results saved while signed in count, and the server checks each one against the day's puzzle.${join}</p></div>`;
}
// each game's own page: today's puzzle up top, then every puzzle so far (newest first) with your result
const dayDate = k => new Date(START + (k - 1) * 864e5).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
// the puzzle calendar: one month at a time, a square per day with your result; pick a day to see every game's puzzle from it
const nDate = k => new Date(START + (k - 1) * 864e5); // puzzle number -> its UTC day
const dateN = (y, m, d) => Math.round((Date.UTC(y, m, d) - START) / 864e5) + 1;
const resTxt = s2 => s2?.done ? `✓ ${esc(s2.lab)}` : s2 && (s2.t0 || s2.g?.length || s2.a?.flat().length || s2.named?.length || s2.f?.length || s2.p?.length) ? 'Started' : '';
function calCard(g, t) {
  const Q = q(), sel = Math.min(t, Math.max(1, +Q.get('d') || t)), r = rec(g);
  const mq = /^(\d{4})-(\d{2})$/.exec(Q.get('m') || ''), sd = nDate(sel);
  let y = mq ? +mq[1] : sd.getUTCFullYear(), m = mq ? +mq[2] - 1 : sd.getUTCMonth();
  const first = nDate(1), last = nDate(t);
  if (Date.UTC(y, m) < Date.UTC(first.getUTCFullYear(), first.getUTCMonth())) { y = first.getUTCFullYear(); m = first.getUTCMonth(); }
  if (Date.UTC(y, m) > Date.UTC(last.getUTCFullYear(), last.getUTCMonth())) { y = last.getUTCFullYear(); m = last.getUTCMonth(); }
  const mk = (yy, mm) => { const d = new Date(Date.UTC(yy, mm)); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`; };
  const link = (d, mm) => `#minigames-${g}?d=${d}${mm ? `&m=${mm}` : ''}`;
  const prevOk = Date.UTC(y, m) > Date.UTC(first.getUTCFullYear(), first.getUTCMonth()), nextOk = Date.UTC(y, m) < Date.UTC(last.getUTCFullYear(), last.getUTCMonth());
  const title = new Date(Date.UTC(y, m)).toLocaleDateString(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const lead = new Date(Date.UTC(y, m, 1)).getUTCDay(), days = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const wd = Array.from({ length: 7 }, (_, i) => new Date(Date.UTC(2026, 10, 1 + i)).toLocaleDateString(undefined, { weekday: 'short', timeZone: 'UTC' })); // Nov 1 2026 is a Sunday
  const cells = Array.from({ length: lead }, () => '<span class="mg-cd blank"></span>').join('') + Array.from({ length: days }, (_, i) => {
    const k = dateN(y, m, i + 1), s2 = r.s[k];
    if (k < 1 || k > t) return `<span class="mg-cd off"><b>${i + 1}</b></span>`;
    const res = resTxt(s2), c = dayCount(k);
    const all = c.full ? `, full slate: all ${c.of} games finished${c.late ? ', some on a later day' : ' that day'}` : c.done ? `, ${c.done} of ${c.of} games finished` : '';
    return `<a class="mg-cd${c.full ? ' full' : ''}${c.late ? ' late' : ''}${k === sel ? ' on' : ''}${s2?.done ? ' done' : ''}${k === t ? ' today' : ''}" href="${link(k, mk(y, m))}" aria-label="${esc(dayDate(k))}, puzzle ${k}${res ? `, ${res.replace('✓ ', 'done: ')}` : ''}${all}"${k === sel ? ' aria-current="date"' : ''}><b>${i + 1}</b><small>${c.full ? '<span class="mg-fs" aria-hidden="true">🗓️</span>' : c.done ? `${c.done} of ${c.of}` : `#${k}`}</small>${s2?.done ? '<i aria-hidden="true">✓</i>' : res ? '<i class="mute" aria-hidden="true">…</i>' : ''}</a>`;
  }).join('');
  const nav = `<div class="mg-calnav">${prevOk ? `<a class="btn ghost small" href="${link(sel, mk(y, m - 1))}" aria-label="Previous month">‹</a>` : '<span></span>'}<b>${esc(title)}</b>${nextOk ? `<a class="btn ghost small" href="${link(sel, mk(y, m + 1))}" aria-label="Next month">›</a>` : '<span></span>'}</div>`;
  // the picked day: this game first, then the others
  const row = G2 => { const s2 = rec(G2.id).s[sel], res = resTxt(s2);
    return `<li class="${G2.id === g ? 'me' : ''}"><a href="#play-${G2.id}?n=${sel}"><span aria-hidden="true">${G2.i}</span> <b>${esc(G2.t)}</b></a><span class="${res ? '' : 'mute'}">${res || 'Not played'}</span><a class="btn ghost small" href="#play-${G2.id}?n=${sel}">${s2?.done ? 'View' : 'Play'}</a></li>`; };
  const sc = dayCount(sel), sum = sc.full ? `<p class="mg-dsum"><span aria-hidden="true">🗓️</span> Full slate: all ${sc.of} games finished${sc.late ? ', some on a later day' : ' that day'}</p>` : sc.done ? `<p class="mg-dsum mute">${sc.done} of ${sc.of} games finished</p>` : '';
  const dayList = `<div class="mg-day"><h3>${esc(dayDate(sel))}: puzzle #${sel}${sel === t ? ' (today)' : ''}</h3>${sum}<ul>${[GBY[g], ...GAMES.filter(x => x.id !== g)].map(row).join('')}</ul>${sel === t ? '' : '<p class="note">Earlier puzzles don\'t count toward your stats, streaks, or leaderboards.</p>'}</div>`;
  const played = Array.from({ length: t }, (_, i) => i + 1).filter(k => r.s[k]?.done).length;
  return `<div class="card"><h2>All puzzles</h2><p class="mute">${t} puzzle${t === 1 ? '' : 's'} so far; you've finished ${played}. Pick a day to play it or see every game from that day.</p>
    <div class="mg-calw"><div class="mg-cal">${nav}<div class="mg-cgrid">${wd.map(x => `<span class="mg-wd">${esc(x)}</span>`).join('')}${cells}</div><p class="note">✓ means you finished that day's ${esc(GBY[g].t)}. Counts like “7 of 9” are all the day's games you've finished. A 🗓️ is a full slate, every one of them: solid gold if you finished them all that day, see-through gold if you came back for some later.</p></div>${dayList}</div></div>`;
}
function archiveView(h) {
  const g = h.slice(10), G = GBY[g], t = today(), st = rec(g).s[t];
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#minigames">← Mini games</a><h1>${G.i} ${esc(G.t)}</h1><p>${esc(G.b)} A new puzzle every day at midnight, the same for everyone.</p>
    <div class="controls"><a class="btn on" href="#play-${g}">${st?.done ? `Today's puzzle: ✓ ${esc(st.lab)}` : `Play today's puzzle (#${t})`}</a></div></div></section>
    <section class="sec"><div class="wrap stack" data-jnall="1">${calCard(g, t)}
    <div class="grid2">${statsCard(g)}${howCard(g)}</div>${topCard(g)}</div></section>`;
}
/* ---------- weekly recap (#minigames-week?w=<puzzle number of its Monday>): a new one every Monday, with a share card.
   Weeks run Monday to Sunday. Days follow the calendar's gold rule; best results and streaks only count puzzles played on
   their own day, like everywhere else. Only scores show, never an answer. ---------- */
const weekMon = n => n - (nDate(n).getUTCDay() + 6) % 7;
const lastMon = () => weekMon(today()) - 7;
const firstMon = () => Math.max(weekMon(1), weekMon(today()) - 21); // finished puzzles are kept for about a month
const weekTxt = mon => { const o = { month: 'short', day: 'numeric', timeZone: 'UTC' }; return `${nDate(mon).toLocaleDateString(undefined, o)} to ${nDate(mon + 6).toLocaleDateString(undefined, o)}`; };
const onDay = (g, k) => { const s = rec(g).s[k]; return s?.done && s.d === k ? s : null; };
const labScore = (g, s) => GBY[g].timed ? (s.gave ? 0 : Math.max(1, 3600 - (s.secs || 0))) : GUESS[g] ? (s.lab[0] === 'X' ? 0 : 7 - parseInt(s.lab, 10)) : parseInt(s.lab, 10) || 0; // result()'s score, from what's saved
// the streak a game stood at on day k: from the running streak if k is part of it, else counted from the saved results
function streakAt(g, k) {
  const r = rec(g), won = j => { const s = onDay(g, j); return s && (!GBY[g].solve || labScore(g, s) > 0); };
  if (k <= r.last && k > r.last - r.streak) return r.streak - (r.last - k);
  let c = 0; while (won(k - c)) c++; return c;
}
function weekStats(mon) {
  const t = today(), days = Array.from({ length: 7 }, (_, i) => mon + i).map(k => k < 1 || k > t ? { k, off: true, done: 0 } : { k, ...dayCount(k) });
  const games = GAMES.map(G => {
    const own = days.filter(d => !d.off).map(d => [d.k, onDay(G.id, d.k)]).filter(x => x[1]);
    const best = own.map(([, s]) => ({ lab: s.lab, sc: labScore(G.id, s) })).sort((a, b) => b.sc - a.sc)[0];
    return { G, played: own.length, best: best?.sc > 0 ? best : null, top: best?.sc > 0 && best.sc >= rec(G.id).top, streak: Math.max(0, ...own.map(([k]) => streakAt(G.id, k))) };
  }).filter(x => x.played);
  const full = days.filter(d => d.full);
  return { mon, days, games, done: days.reduce((a, d) => a + d.done, 0), gold: full.length, late: full.filter(d => d.late).length, streak: [...games].sort((a, b) => b.streak - a.streak)[0] };
}
const goldTxt = w => !w.late ? '' : w.late === w.gold ? 'finished on a later day' : `${w.gold - w.late} solid, ${w.late} finished later`;
function weekCard(w) {
  return { title: 'My mini game week on Fumbull', file: `fumbull-mini-games-${nDate(w.mon).toISOString().slice(0, 10)}.png`, draw(ctx, logo) {
    const K = F.cardKit, SC = K.SC, box = (x, y, bw, h, fill, line) => { ctx.beginPath(); ctx.roundRect(x, y, bw, h, 14); ctx.fillStyle = fill; ctx.fill(); if (line) { ctx.strokeStyle = line; ctx.lineWidth = 3; ctx.stroke(); } };
    K.frame(ctx, logo, 'Mini games recap');
    ctx.textAlign = 'left'; ctx.font = `800 52px ${K.RUB}`; ctx.fillStyle = SC.cream; ctx.fillText('My mini game week', 60, 184);
    ctx.font = `600 24px ${K.INT}`; ctx.fillStyle = SC.mute; ctx.fillText(weekTxt(w.mon), 60, 220);
    w.days.forEach((d, i) => {
      const x = 60 + i * 98, y = 250;
      box(x, y, 86, 86, d.full ? (d.late ? 'rgba(240,192,46,.2)' : '#F0C02E') : SC.card, d.full ? '#F0C02E' : d.done ? SC.teal2 : SC.line);
      ctx.textAlign = 'center'; ctx.font = `800 ${d.done ? 26 : 30}px ${K.RUB}`; ctx.fillStyle = d.full && !d.late ? '#16181D' : d.done ? SC.cream : SC.mute;
      ctx.fillText(d.done ? `${d.done}/${d.of}` : '–', x + 43, y + 53);
      ctx.font = `600 18px ${K.INT}`; ctx.fillStyle = SC.mute; ctx.fillText(nDate(d.k).toLocaleDateString(undefined, { weekday: 'short', timeZone: 'UTC' }), x + 43, y + 112);
    });
    [[w.gold, w.late ? `Gold day${w.gold === 1 ? '' : 's'} (${w.late} late)` : `Gold day${w.gold === 1 ? '' : 's'}`], [w.done, `Game${w.done === 1 ? '' : 's'} finished`], [w.streak?.streak || 0, 'Best streak, in days']].forEach(([v, l], i) => {
      const x = 60 + i * 228; box(x, 392, 218, 118, SC.card); ctx.textAlign = 'left';
      ctx.font = `800 50px ${K.RUB}`; ctx.fillStyle = i ? SC.cream : '#F0C02E'; ctx.fillText(String(v), x + 20, 454);
      K.fit(ctx, l, 600, 19, K.INT, 180, 13); ctx.fillStyle = SC.mute; ctx.fillText(l, x + 20, 488);
    });
    ctx.font = `700 20px ${K.INT}`; ctx.fillStyle = SC.amberT; ctx.fillText('Best results', 800, 220);
    w.games.forEach((x, i) => { // up to all ten games
      const y = 258 + i * 27.5;
      ctx.textAlign = 'left'; ctx.font = `600 19px ${K.INT}`; ctx.fillStyle = SC.cream; ctx.fillText(`${x.G.i} ${x.G.t}`, 800, y);
      ctx.textAlign = 'right'; ctx.font = `800 19px ${K.RUB}`; ctx.fillStyle = x.best ? SC.cream : SC.mute; ctx.fillText(x.best ? x.best.lab : 'Played', 1140, y);
    });
    ctx.textAlign = 'left';
  } };
}
const weekShare = mon => `<button class="btn on" data-mgweek="${mon}"><span class="bi" aria-hidden="true">📣</span>Share card</button>`;
const weekStrip = w => `<div class="mg-cgrid mg-week">${w.days.map(d => { const wd = nDate(d.k).toLocaleDateString(undefined, { weekday: 'short', timeZone: 'UTC' });
  if (d.off) return `<span class="mg-cd off"><small>${wd}</small><b>–</b></span>`;
  const say2 = `${dayDate(d.k)}: ${d.full ? `full slate, all ${d.of} games finished${d.late ? ', some on a later day' : ' that day'}` : `${d.done} of ${d.of} games finished`}`;
  return `<span class="mg-cd${d.full ? ' full' : d.done ? ' done' : ''}${d.late ? ' late' : ''}" role="img" aria-label="${esc(say2)}"><small>${wd}</small><b>${d.done}/${d.of}</b></span>`; }).join('')}</div>`;
function weekView() {
  const cur = weekMon(today()), last = lastMon(), ask = q().get('w'), mon = Math.min(cur, Math.max(firstMon(), weekMon(ask && Number.isInteger(+ask) ? +ask : last))), w = weekStats(mon), now = mon === cur;
  if (mon === last) F.store.set('mgWeekSeen', last);
  const link = (m, l, ok) => ok ? `<a class="btn" href="#minigames-week?w=${m}">${l}</a> ` : '';
  const nav = `${link(mon - 7, '‹ Week before', mon - 7 >= firstMon())}${link(mon + 7, mon + 7 === cur ? 'This week so far ›' : 'Week after ›', mon < cur)}`;
  const body = !w.done ? F.empty('Nothing finished', now ? 'Finish a game this week and it shows up here.' : 'You didn\'t finish any mini games that week in this browser.')
    : `<div class="card"><h2>Your days</h2>${weekStrip(w)}<div class="kv"><div><span>Gold days</span><b>${w.gold}</b>${w.late ? `<small class="mute">${goldTxt(w)}</small>` : ''}</div><div><span>Games finished</span><b>${w.done}</b></div>${w.streak?.streak ? `<div><span>Best streak</span><b>${w.streak.streak} 🔥</b><small class="mute">${esc(w.streak.G.t)}</small></div>` : ''}</div>
      <p class="note">Gold days are the ones with every game finished: solid if you did it that day, see-through if you came back later, the same as on the puzzle calendars.</p></div>
      ${w.games.length ? `<div class="card flush scroll"><h2>Game by game</h2><table><thead><tr><th class="l stk">Game</th><th>Days</th><th>Best result</th><th>Best streak</th></tr></thead><tbody>${w.games.map(x => `<tr><td class="l stk"><a href="#minigames-${x.G.id}"><span aria-hidden="true">${x.G.i}</span> ${esc(x.G.t)}</a></td><td>${x.played}</td><td>${x.best ? `${esc(x.best.lab)}${x.top ? ' <span class="pill">Your best ever</span>' : ''}` : '<span class="mute">–</span>'}</td><td>${x.streak ? `${x.streak} 🔥` : 0}</td></tr>`).join('')}</tbody></table></div>` : ''}`;
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#minigames">← Mini games</a><h1>${now ? 'Your week so far' : 'Your mini game week'}</h1><p>${esc(weekTxt(mon))}. A new recap is ready every Monday.</p><div class="acts mt">${w.done ? weekShare(mon) : ''}${nav}</div></div></section>
    <section class="sec"><div class="wrap stack">${body}<p class="note">From the games saved in this browser. Best results and streaks count puzzles played on their own day. The recap and its card show scores only, so they never give away an answer.</p></div></section>`;
}
// on the hub all week, and on the home page from Monday until you've opened it
const weekTeaser = () => { const w = weekStats(lastMon()); return !w.done ? '' : `<div class="card"><h2>Last week's recap</h2><p class="mute">${esc(weekTxt(w.mon))}: ${w.done} game${w.done === 1 ? '' : 's'} finished${w.gold ? `, ${w.gold} gold day${w.gold === 1 ? '' : 's'}` : ''}${w.streak?.streak > 1 ? `, and a ${w.streak.streak}-day streak in ${esc(w.streak.G.t)}` : ''}.</p>${weekStrip(w)}<div class="controls"><a class="btn" href="#minigames-week">See the recap</a>${weekShare(w.mon)}</div></div>`; };
document.addEventListener('click', e => { const b = e.target.closest?.('[data-mgweek]'); if (b) F.share(weekCard(weekStats(+b.dataset.mgweek))); });
function doneCard(g, n, st, body) {
  return `<div class="card tv-done"><h2>${esc(st.lab)}</h2>${body}<div class="controls"><button class="btn on" data-mgshare="1"><span class="bi" aria-hidden="true">📣</span>Share result</button><button class="btn" data-mgchal="1"><span class="bi" aria-hidden="true">⚔️</span>Challenge a friend</button><a class="btn" href="#minigames">More games</a>${n !== today() ? `<a class="btn ghost" href="#play-${g}">Today's puzzle</a>` : ''}</div>${msgP()}</div>`;
}
// a friend's challenge from the link (?vs=<score>&vl=<their result>&vn=<their name>): shown before you play, compared after
function vsCard(g, st) {
  const Q = q(), vs = Q.get('vs'); if (vs == null || !/^\d{1,6}$/.test(vs)) return '';
  const them = (Q.get('vl') || '').slice(0, 30), who = (Q.get('vn') || '').slice(0, 24) || 'Your friend';
  if (!st.done) return `<div class="card mg-vs"><h2>⚔️ Challenge</h2><p><b>${esc(who)}</b> got <b>${esc(them || vs)}</b> on this puzzle. Can you beat it?</p></div>`;
  const mine = result(g, pageN(), st)[0], v = +vs;
  const verdict = mine > v ? 'You win! 🏆' : mine === v ? 'It\'s a tie.' : `${esc(who)} wins this one.`;
  return `<div class="card mg-vs"><h2>⚔️ ${verdict}</h2><div class="mg-vs2"><div class="${mine >= v ? 'won' : ''}"><small>You</small><b>${esc(st.lab)}</b></div><span>vs</span><div class="${v >= mine ? 'won' : ''}"><small>${esc(who)}</small><b>${esc(them || vs)}</b></div></div></div>`;
}
function page(g, n, inner, st) {
  const G = GBY[g], arch = n !== today();
  const past = `<label class="small ac-inline">Puzzle <select id="mg-n">${Array.from({ length: today() }, (_, i) => today() - i).map(k => `<option value="${k}"${k === n ? ' selected' : ''}>${k === today() ? `Today (#${k})` : `#${k}${rec(g).s[k]?.done ? ' ✓' : ''}`}</option>`).join('')}</select></label>`;
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#minigames-${g}">← All ${esc(G.t)} puzzles</a><h1>${G.i} ${esc(G.t)} #${n}</h1><p>${esc(G.b)} ${arch ? 'An earlier puzzle: it doesn\'t count toward your stats or streak.' : '<span class="ph-x">A new puzzle every day at midnight, the same for everyone.</span>'}</p></div></section>
    <section class="sec mg-page"><div class="wrap stack" data-jnall="1"><div class="controls">${past}<a class="btn ghost" href="#minigames-${g}">All puzzles</a></div>${vsCard(g, st)}${inner}<div class="grid2">${statsCard(g)}${howCard(g)}</div>${boardCard(g, n, st)}</div></section>`;
}
const HOW = {
  cointoss: 'Two players, one stat, each from a single regular season. Tap the one with more. One wrong pick ends the run; 40 right is a perfect day. The pairs get closer as you go. When the run ends, you see every pair you called and which player you picked.',
  lineup: 'The stat line is one regular season since 1999. You start with the position, the season, games played, and the first stat; each miss clears two more, then the jersey number, and the team comes last. Six guesses.',
  rollout: 'Any player with a regular-season game for that team that season counts (from 1999 on, players are listed with the team they finished the season with). Wrong names don\'t cost anything. The clock keeps running if you leave the page.',
  journeyman: 'Teams are listed in order, a team twice if the player came back. Each miss adds a clue: position, years, college, draft with the number worn for each team, then initials. Seasons since 1999 only. Six guesses.',
  boxscore: 'Passing, rushing, and receiving for both teams, without the kicking. 100 points for the exact score, minus 2 for every point you miss by on either side, and halved if you pick the wrong winner.',
  gridiron: 'Pick a square, then name a player who fits its row and its column. One try per square, and each player once. Teams count any season since 1999, this season included (one game counts), and moved teams count as today\'s team. Stat seasons are regular seasons since 1999, this one too.'
};
HOW.routes = 'Press on 1 and drag to the next square (up, down, left, or right), or tap squares one at a time. Drag back to undo a step, or tap a square on your route to cut it back to there. Numbers have to come in order, and the route must cover every square and end on the last number. Fastest time wins.';
HOW.scramble = 'Each day picks a team. Its nickname and some of its best-known players\' last names (since 1999) wind through the grid, each letter touching the next one up, down, left, or right (no diagonals). Drag across a name, or tap its letters and tap the last one again. Every letter is used exactly once. Stuck? Each name has a hint (position, years with the team, stats there, and jersey number), then its initials. Fastest time wins.';
HOW.laundry = 'Five team badges a day: three NFL and two college (from the SEC, Big Ten, Big 12, ACC, and Notre Dame). Each starts as only its background color. A miss, or Show more, adds the slant and stripes, and the next adds the letters. You get one guess at each step: 3 points on the color alone, 2 with the slant and stripes, and 1 with the letters, for 15 in all. Plenty of teams share a color, so naming a look-alike (a team whose badge looks the same with what\'s showing so far) is free: you guess again without losing a point.';
HOW.nameplate = 'One jersey for each number the player wore for each team since 1999, in order, with the name left off. You start with the numbers and the position; each miss adds a clue: the years, the jersey colors, the teams, the college, then the initials. Six guesses.';
const howCard = g => `<div class="card" data-phshut><h2>How it works</h2><p>${HOW[g]}</p></div>`;

/* ---------- Higher or lower ---------- */
const hlV = v => Number.isInteger(v) ? n0(v) : F.f1(v); // half sacks show as 8.5, so close pairs never look tied
const hlRight = r => r[1][3] > r[2][3] ? 'A' : 'B';
// after a run: every round you played, folded, outlined green (right) or red (wrong); open one for both numbers and your pick
function hiloRecap(R, st) {
  const rows = st.a.map((a, j) => {
    const r = R[j], right = hlRight(r), ok = a === right;
    const side = (x, k) => `<div class="${k === right ? 'good' : a === k ? 'bad' : ''}"><b>${pLink(x[0])}</b><small>${x[1]} ${esc(tName(x[2]))}</small><em>${hlV(x[3])}</em>${a === k ? `<span class="mg-pk">${ok ? '✓' : '✗'} Your pick</span>` : ''}</div>`;
    return `<li><details class="mg-rd ${ok ? 'ok' : 'no'}"><summary><i aria-hidden="true">${ok ? '✓' : '✗'}</i><span><small>Round ${j + 1}: ${ok ? 'right' : 'wrong'}</small>Who had more ${esc(HL_STAT[r[0]])}?</span></summary><div class="mg-rc2">${side(r[1], 'A')}${side(r[2], 'B')}</div></details></li>`;
  }).join('');
  return `<div class="card"><h2>Your picks</h2><p class="mute">Green rounds you got right, red you got wrong. Open a round to see both players and your pick.</p><ol class="mg-recap">${rows}</ol></div>`;
}
function hiloView(n, d, st) {
  const R = d.hl, i = st.show ? st.a.length - 1 : st.a.length, r = R[Math.min(i, R.length - 1)];
  const side = (x, k) => { const [id, yr, team, v] = x, picked = st.show && st.a[i] === k, right = st.show && hlRight(r) === k;
    return `<button class="mg-hl${picked ? ' on' : ''}${st.show && right ? ' good' : ''}" data-mghl="${k}"${st.show || st.done ? ' disabled' : ''}><b>${esc(M.P[id]?.[0] || id)}</b><span>${yr} ${esc(tName(team))}</span><em>${st.show || st.done ? hlV(v) : '?'}</em></button>`; };
  const score = st.a.filter((x, j) => x === hlRight(R[j])).length;
  if (st.done) {
    const last = R[st.a.length - 1], miss = st.a.at(-1) !== hlRight(last);
    return doneCard('cointoss', n, st, `<p>${miss ? `The run ended on ${esc(HL_STAT[last[0]])}: ${pLink(last[1][0])} had ${hlV(last[1][3])} in ${last[1][1]}, ${pLink(last[2][0])} had ${hlV(last[2][3])} in ${last[2][1]}.` : 'A perfect day: all 40 right!'}</p>`) + hiloRecap(R, st);
  }
  return `<div class="card"><div class="head"><h2>Round ${i + 1} of ${R.length}</h2><span class="mg-streak">🔥 ${score}</span></div><p class="mg-q">Who had more <b>${esc(HL_STAT[r[0]])}</b> that season?</p>
    <div class="mg-hl2">${side(r[1], 'A')}<span class="mg-or">or</span>${side(r[2], 'B')}</div>
    ${st.show ? '<div class="controls"><button class="btn on" data-mgnext="1">Next pair</button></div>' : ''}</div>`;
}

/* ---------- Guess the player and Career path ---------- */
function guessList(st, ans) {
  return st.g.length ? `<ol class="mg-guesses">${st.g.map(id => `<li class="${id === ans ? 'good' : 'bad'}">${id === ans ? '✓' : '✗'} ${esc(label(id))}</li>`).join('')}</ol>` : '';
}
function guessForm(st, what) {
  return st.done ? '' : `<div class="mg-form">${acBox('Start typing a name', `Your guess (${st.g.length + 1} of ${MAXG})`)}<button class="btn ghost" type="button" data-mggive="1">Give up</button></div>${msgP()}<p class="note">${what}</p>`;
}
function guessView(n, d, st) {
  const [id, yr, team, pos, line0] = d.gp, no = F.numbersOf.text(id, team, yr);
  const line = no ? [...line0.slice(0, -1), ['Jersey number', no], line0.at(-1)] : line0, misses = st.done ? 99 : st.g.length, all = line.length;
  // reveal order: the season, games, and the first stat to start, then two more a miss: stats, PPR points, the jersey number, and the team last
  const vis = new Set(line.map((_, k) => k).slice(0, misses >= 5 ? all : Math.min(all - 1, 3 + 2 * misses)));
  const cells = line.map(([k, v], j) => `<div class="mg-cell"><span>${esc(k)}</span>${vis.has(j) ? `<b>${esc(k === 'Season' ? String(v) : typeof v === 'number' ? (Number.isInteger(v) ? n0(v) : F.f1(v)) : k === 'Team' ? tName(v) : v)}</b>` : '<b class="mg-blur" aria-label="hidden">8888</b>'}</div>`).join('');
  const top = `<div class="card"><h2>Mystery ${esc(pos)}: one season</h2><div class="mg-line">${cells}</div></div>`;
  if (st.done) return top + doneCard('lineup', n, st, `<p>It was ${pLink(id)} in ${yr} with the ${esc(tName(team))}.</p>${guessList(st, id)}`);
  return top + `<div class="card">${guessForm(st, 'Pick a name from the list. Anyone who played since 1999 can be guessed.')}${guessList(st, id)}</div>`;
}
function pathView(n, d, st) {
  const [id, college, draft] = d.cp, p = M.P[id], misses = st.done ? 99 : st.g.length;
  const chips = p[2].map(s => `<li><b>${esc(tName(s[0]))}</b>${misses >= 2 ? `<span>${s[1] === s[2] ? s[1] : `${s[1]}-${s[2]}`}${misses >= 4 && F.numbersOf.text(id, s[0], s[1], s[2]) ? ` · ${F.numbersOf.text(id, s[0], s[1], s[2])}` : ''}</span>` : ''}</li>`).join('');
  const ini = p[0].split(/\s+/).map(w => w[0]).join('. ') + '.';
  const clues = [['Position', p[1]], ['Years', 'Shown on each team'], ['College', college || 'Unknown'], ['Draft and numbers', `${draft || 'Undrafted'}. Jersey numbers are on each team`], ['Initials', ini]];
  const cl = `<ol class="tv-clues">${clues.map(([h, v], j) => `<li class="${misses > j ? '' : 'locked'}"><b>${h}</b><span>${misses > j ? esc(v) : `Unlocks after ${j + 1} miss${j ? 'es' : ''}`}</span></li>`).join('')}</ol>`;
  const top = `<div class="card"><h2>The career path</h2><ol class="mg-path">${chips}</ol></div>`;
  if (st.done) return top + `<div class="grid2">${doneCard('journeyman', n, st, `<p>It was ${pLink(id)} (${esc(p[1])}, ${span(p)}).</p>${guessList(st, id)}`)}<div class="card"><h2>Clues</h2>${cl}</div></div>`;
  return top + `<div class="grid2"><div class="card">${guessForm(st, 'Pick a name from the list.')}${guessList(st, id)}</div><div class="card"><h2>Clues</h2>${cl}</div></div>`;
}

/* ---------- Nameplate: the numbers a player wore, with the name missing ---------- */
function plateView(n, d, st) {
  const [id, worn, college] = d.np, p = M.P[id], misses = st.done ? 99 : st.g.length, last = p[0].replace(/ (Jr\.|Sr\.|II|III|IV|V)$/, '').split(' ').slice(1).join(' ') || p[0];
  const yrs = s => s[2] === s[3] ? s[2] : `${s[2]}-${s[3]}`;
  const shirts = worn.map(s => `<li>${F.jersey(s[0], misses >= 2 ? s[1] : null, st.done ? last : '?')}${misses >= 3 ? `<b>${esc(tName(s[1]))}</b>` : ''}${misses >= 1 ? `<span>${yrs(s)}</span>` : ''}</li>`).join('');
  const ini = p[0].split(/\s+/).map(w => w[0]).join('. ') + '.';
  const clues = [['Years', 'Shown under each jersey'], ['Colors', 'Each jersey is in its team\'s colors'], ['Teams', 'Shown under each jersey'], ['College', college || 'Unknown'], ['Initials', ini]];
  const cl = `<ol class="tv-clues">${clues.map(([h, v], j) => `<li class="${misses > j ? '' : 'locked'}"><b>${h}</b><span>${misses > j ? esc(v) : `Unlocks after ${j + 1} miss${j ? 'es' : ''}`}</span></li>`).join('')}</ol>`;
  const nums = new Set(worn.map(s => s[0])).size;
  const top = `<div class="card"><h2>Mystery ${esc(p[1])}: ${nums === 1 ? 'one number' : `${nums} numbers`}${worn.length > 1 ? `, ${worn.length} jerseys` : ''}</h2><ol class="np-shirts">${shirts}</ol></div>`;
  if (st.done) return top + `<div class="grid2">${doneCard('nameplate', n, st, `<p>It was ${pLink(id)} (${esc(p[1])}, ${span(p)}).</p>${guessList(st, id)}`)}<div class="card"><h2>Clues</h2>${cl}</div></div>`;
  return top + `<div class="grid2"><div class="card">${guessForm(st, 'Pick a name from the list. Numbers count from 1999 on, for players at any position.')}${guessList(st, id)}</div><div class="card"><h2>Clues</h2>${cl}</div></div>`;
}

/* ---------- Roster rollout ---------- */
let tick = 0;
const left = st => Math.max(0, ROSTER_SECS - Math.floor((Date.now() - st.t0) / 1000));
const clock = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
function rosterView(n, d, st) {
  const [team, yr, name, size] = d.rs;
  if (st.t0 && !st.done && !left(st)) finish('rollout', n, st);
  const named = st.named.map(id => `<li>${esc(M.P[id]?.[0] || id)} <span class="mute small">${esc(M.P[id]?.[1] || '')}</span></li>`).join('');
  const head = `<div class="card"><div class="head"><h2>${yr} ${esc(name)}</h2>${st.t0 && !st.done ? `<span class="mg-clock" id="mg-clock">${clock(left(st))}</span>` : ''}</div><p>${size} players played for them that season. How many can you name in two minutes?</p>`;
  if (!st.t0) return `${head}<div class="controls"><button class="btn on" data-mgstart="1">Start the clock</button></div></div>`;
  if (st.done) {
    const all = Object.keys(M.P).filter(id => onRoster(id, team, yr)), got = new Set(st.named);
    const by = {}; for (const id of all) (by[M.P[id][1] || '?'] ||= []).push(id);
    const ord = ['QB', 'RB', 'FB', 'WR', 'TE'];
    const rows = Object.keys(by).sort((a, b) => ((ord.indexOf(a) + 1 || 9) - (ord.indexOf(b) + 1 || 9)) || a.localeCompare(b)).map(pos => `<li><b>${esc(pos)}</b> ${by[pos].sort((a, b) => M.P[a][0].localeCompare(M.P[b][0])).map(id => `<span class="${got.has(id) ? 'good' : 'mute'}">${esc(M.P[id][0])}</span>`).join(', ')}</li>`).join('');
    return `${head}</div>` + doneCard('rollout', n, st, `<p>You named ${st.named.length} of ${size}${st.miss ? `, with ${st.miss} name${st.miss === 1 ? '' : 's'} not on the roster` : ''}. The full roster, yours in green:</p><ul class="mg-roster">${rows}</ul>`);
  }
  return `${head}<div class="mg-form">${acBox('Type a name, then Enter', `Named ${st.named.length} of ${size}`)}<button class="btn ghost" type="button" data-mgstop="1">Stop now</button></div>${msgP()}<ul class="mg-named">${named}</ul></div>`;
}
function startTick() {
  clearInterval(tick);
  tick = setInterval(() => {
    const g = pageGame(), n = pageN(), st = (g === 'rollout' || GBY[g]?.timed) && rec(g).s[n];
    if (!st || !st.t0 || st.done) { clearInterval(tick); return; }
    const el = document.getElementById('mg-clock');
    if (g !== 'rollout') { if (el) el.textContent = clock(Math.round((Date.now() - st.t0) / 1000)); return; }
    const s = left(st);
    if (el) { el.textContent = clock(s); el.classList.toggle('low', s <= 15); }
    if (!s) { clearInterval(tick); finish('rollout', n, st); F.route(true); }
  }, 250);
}

/* ---------- Final score ---------- */
function scoreView(n, d, st) {
  const f = d.fs, [gid, , kind, day, a, h, as, hs, an, hn, ot] = f, B = M.box[boxKey(f)], rows = B?.g?.[gid] || [];
  const RD = { WC: 'Wild card round', DIV: 'Divisional round', CON: 'Conference title game', SB: 'Super Bowl' };
  const when = day ? new Date(day + 'T12:00:00Z').toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : '';
  const vOf = r => { const v = {}; for (let i = 0; i < r[4].length; i += 2) v[B.cols[r[4][i]]] = r[4][i + 1]; return v; };
  const ps = rows.map(r => ({ r, v: vOf(r) }));
  const part = (title, has, cols, sort) => { const L = ps.filter(x => has(x.v)).sort((x, y) => (y.v[sort] || 0) - (x.v[sort] || 0)); return L.length ? `<h3 class="bx">${title}</h3><table><thead><tr><th class="l">Player</th><th class="l">Team</th>${cols.map(c => `<th>${c[0]}</th>`).join('')}</tr></thead><tbody>${L.map(({ r, v }) => `<tr><td class="l">${F.nm ? F.nm(r[1]) : esc(r[1])}</td><td class="l">${esc(r[3])}</td>${cols.map(c => `<td>${esc(String(typeof c[1] === 'function' ? c[1](v) : v[c[1]] || 0))}</td>`).join('')}</tr>`).join('')}</tbody></table>` : ''; };
  const box = ps.length ? part('Passing', v => v.attempts, [['C/Att', v => `${v.completions || 0}/${v.attempts}`], ['Yds', 'passing_yards'], ['TD', 'passing_tds'], ['INT', 'passing_interceptions'], ['Sacked', 'sacks_suffered']], 'passing_yards')
    + part('Rushing', v => v.carries, [['Car', 'carries'], ['Yds', 'rushing_yards'], ['TD', 'rushing_tds']], 'rushing_yards')
    + part('Receiving', v => v.receptions || v.targets, [['Rec', 'receptions'], ['Yds', 'receiving_yards'], ['TD', 'receiving_tds']], 'receiving_yards') : '<p class="mute">No box score for this game.</p>';
  const top = `<div class="card"><h2>${esc(an)} at ${esc(hn)}</h2><p>${esc(RD[kind] || kind)}, ${f[0].slice(0, 4)} season${when ? `, ${esc(when)}` : ''}.</p></div>`;
  const boxCard = `<div class="card flush scroll"><h2>Box score</h2>${box}</div>`;
  if (st.done) return top + doneCard('boxscore', n, st, `<p>Final${ot ? ' (OT)' : ''}: <b>${esc(a)} ${as}, ${esc(h)} ${hs}</b>. You said ${esc(a)} ${st.ga}, ${esc(h)} ${st.gh}.</p><p><a href="#hg-${esc(gid.replace(/_/g, '-'))}">Open the game page</a></p>`) + boxCard;
  return top + `<div class="card"><h2>Your guess</h2><form class="mg-score" id="mg-score" autocomplete="off"><label><span>${esc(an)}</span> <input type="number" id="mg-ga" min="0" max="99" inputmode="numeric" required></label><label><span>${esc(hn)}</span> <input type="number" id="mg-gh" min="0" max="99" inputmode="numeric" required></label><button class="btn on" type="submit">Lock it in</button></form>${msgP()}<p class="note">One guess. Kicking is left out of the box score.</p></div>` + boxCard;
}

/* ---------- Grid game ---------- */
const gridCells = d => d.grid.r.flatMap(r => d.grid.c.map(c => [r, c]));
function gridView(n, d, st) {
  const cells = gridCells(d), tried = st.a.filter(Boolean).length;
  if (!st.done && tried === 9) finish('gridiron', n, st);
  const many = c => Object.keys(M.P).filter(id => fits(id, c[0]) && fits(id, c[1])).length;
  const cell = (c, i) => { const id = st.a[i], ok = id && fits(id, c[0]) && fits(id, c[1]);
    return `<button class="mg-gc${id ? ok ? ' good' : ' bad' : ''}${!st.done && !id && st.sel === i ? ' on' : ''}" data-mgcell="${i}"${id || st.done ? ' disabled' : ''} aria-label="${esc(critLabel(c[0]))} and ${esc(critLabel(c[1]))}">${id ? `<b>${esc(M.P[id]?.[0] || id)}</b>` : st.done ? '<span class="mute">–</span>' : '<span class="mute">+</span>'}${st.done ? `<small>${n0(many(c))} fit</small>` : ''}</button>`; };
  const grid = `<div class="mg-grid" role="gridiron"><div></div>${d.grid.c.map(c => `<div class="mg-gh">${critHead(c)}</div>`).join('')}${d.grid.r.map((r, ri) => `<div class="mg-gh mg-gr">${critHead(r)}</div>${[0, 1, 2].map(ci => cell(cells[ri * 3 + ci], ri * 3 + ci)).join('')}`).join('')}</div>`;
  const sc = cells[st.sel] || cells[0];
  const form = st.done ? '' : `<div class="mg-form">${acBox('Start typing a name', `Square: ${critLabel(sc[0])} and ${critLabel(sc[1])}`)}<button class="btn ghost" type="button" data-mggive="1">Finish</button></div>${msgP()}`;
  const g = `<div class="card"><h2>${tried} of 9 squares tried</h2>${grid}${form}</div>`;
  return st.done ? doneCard('gridiron', n, st, '<p>Each square shows how many players since 1999 fit it.</p>') + g : g;
}

/* ---------- Laundry: name the team from its badge, one part at a time ---------- */
const CG_STEPS = 3, CG_SHOWS = ['Background color', 'Slant and stripes', 'Letters'];
// a badge is [league, team, look-alikes on color alone, look-alikes with the stripes]; naming a look-alike for what's showing is free
const cgFree = (t, a) => { let step = 0; return a.map(x => { const free = !!x && !!t[2 + step]?.includes(x); if (!free && x !== t[1]) step++; return free; }); };
const cgUsed = (t, a) => { const free = cgFree(t, a); return a.filter((x, i) => !free[i] && x !== t[1]).length; }; // steps used up by misses and Show more
const cgPts = (t, a) => a.at(-1) === t[1] ? CG_STEPS - cgUsed(t, a) : 0; // 3 on the color alone, 2, then 1 with the letters
const cgOver = (t, a) => a.at(-1) === t[1] || cgUsed(t, a) >= CG_STEPS;
const cgTeams = lg => M.cg[lg] ||= lg === 'nfl'
  ? Object.values(F.D?.T || {}).filter(t => !OLD[t.id]).map(t => [t.id, t.name, fold(`${t.name} ${t.id}`)])
  : Object.values(F.cfb.C.T).map(t => [String(t.id), `${t.school} ${t.mascot}`, fold(`${t.school} ${t.mascot} ${t.abbr}`)]);
const cgName = t => cgTeams(t[0]).find(x => x[0] === t[1])?.[1] || t[1];
const cgConf = t => { const x = F.cfb.C.T[t[1]]; return !x ? 'College' : /Independent/.test(x.conf) ? 'College, independent' : `College, ${x.conf}`; };
// the site's own team badge (tmb in app.js and cfb.js) with only its first parts showing
const cgBadge = (t, step, lab) => `<span class="cg-b"${lab ? ` role="img" aria-label="${esc(lab)}"` : ''}>${(t[0] === 'nfl' ? F.tmb(t[1]) : F.cfb.tmb(+t[1])).replace('class="tmb', `class="tmb${step < 2 ? ' plain' : ''}${step < 3 ? ' blank' : ''}`)}</span>`;
const cgLink = t => `<a href="#${t[0] === 'nfl' ? 't-' : 'college-t-'}${esc(t[1])}">${esc(cgName(t))}</a>`;
function colorView(n, d, st) {
  const cg = d.cg, i = st.a.length - 1, t = cg[i], a = st.a[i], score = cg.reduce((x, y, j) => x + cgPts(y, st.a[j] || []), 0);
  const dots = `<ol class="cg-dots" aria-label="Badges so far">${cg.map((x, j) => { const y = st.a[j], over = y && (st.done || cgOver(x, y)), p = over ? cgPts(x, y) : 0;
    return `<li class="${over ? `p${p}` : j === i ? 'on' : ''}" aria-label="Badge ${j + 1}: ${over ? `${p} point${p === 1 ? '' : 's'}` : j === i ? 'now playing' : 'not played yet'}">${over ? p : j + 1}</li>`; }).join('')}</ol>`;
  const free = cgFree(t, a), used = cgUsed(t, a), close = free.at(-1) && !cgOver(t, a);
  const misses = a.map((v, j) => !v ? '<li class="bad">Skipped</li>' : free[j] ? `<li class="cg-free">≈ ${esc(cgName([t[0], v]))} <span class="mute">(look-alike, no points lost)</span></li>` : `<li class="bad">✗ ${esc(cgName([t[0], v]))}</li>`).join('');
  if (st.done) {
    const rows = cg.map((x, j) => { const p = cgPts(x, st.a[j] || []);
      return `<li>${cgBadge(x, CG_STEPS)}<span><b>${cgLink(x)}</b><small>${p ? `Named from ${['the letters', 'the slant and stripes', 'the color alone'][p - 1]}` : 'Missed'}</small></span><em class="${p ? 'good' : 'mute'}">${p} point${p === 1 ? '' : 's'}</em></li>`; }).join('');
    return doneCard('laundry', n, st, `<ul class="cg-list">${rows}</ul>`);
  }
  const over = cgOver(t, a), step = over ? CG_STEPS : used + 1, p = cgPts(t, a);
  const parts = `<ol class="cg-parts">${CG_SHOWS.map((x, j) => `<li class="${j < step ? 'on' : ''}">${x}</li>`).join('')}</ol>`;
  const top = `<div class="head"><h2>Badge ${i + 1} of ${cg.length}</h2><span class="mg-streak">${score} point${score === 1 ? '' : 's'}</span></div>${dots}
    <div class="cg-big">${cgBadge(t, step, over ? cgName(t) : `Mystery badge, showing: ${CG_SHOWS.slice(0, step).join(', ').toLowerCase()}`)}</div>${over ? '' : parts}`;
  if (over) return `<div class="card">${top}<p class="mg-q cg-ans" aria-live="polite">${p ? `<b class="good">Yes!</b> It's the ${cgLink(t)}: ${p} point${p === 1 ? '' : 's'}.` : `It was the ${cgLink(t)}.`}</p>
    <div class="controls cg-next"><button class="btn on" id="mg-next" data-mgnext="1">${i + 1 < cg.length ? 'Next badge' : 'See your result'}</button></div></div>`;
  const pts = CG_STEPS - used;
  return `<div class="card">${top}<p class="mg-q cg-ans">${t[0] === 'nfl' ? 'NFL' : esc(cgConf(t))}: which team is it? <span class="mute">Worth ${pts} point${pts === 1 ? '' : 's'} now.</span></p>
    ${close ? `<p class="cg-close" role="status"><b>So close, same ${used ? 'colors' : 'color'}!</b> It's not the ${esc(cgName([t[0], a.at(-1)]))}, but guess again. You didn't lose a point.</p>` : ''}
    <div class="mg-form cg-form">${acBox('Start typing a team', `Your guess (${used + 1} of ${CG_STEPS})`)}<button class="btn ghost" type="button" data-mgskip="1">${pts > 1 ? 'Show more' : 'Skip'}</button></div>${msgP()}${a.length ? `<ol class="mg-guesses cg-form">${misses}</ol>` : ''}</div>`;
}
// a guess ('' = Show more); a badge that's over waits for Next, and the last one ends the game
function cgGuess(id, n, d, st) {
  const a = st.a.at(-1), t = d.cg[st.a.length - 1]; if (cgOver(t, a)) return;
  if (id && a.includes(id)) return say('You already guessed that team.');
  a.push(id); save(); return true;
}
function cgNext(n, d, st) {
  if (!cgOver(d.cg[st.a.length - 1], st.a.at(-1))) return;
  if (st.a.length < d.cg.length) { st.a.push([]); save(); } else finish('laundry', n, st);
}

/* ---------- pages ---------- */
/* ---------- Routes and Scramble: drawn boards you trace with a finger or the mouse ---------- */
const startCard = (g, what) => `<div class="card"><p>${what}</p><div class="controls"><button class="btn on" data-mgstart="1">Start the clock</button></div><p class="note">The clock starts when you press Start and keeps running if you leave the page.</p></div>`;
const clockHead = (t, st) => `<div class="head"><h2>${t}</h2>${st.done ? '' : `<span class="mg-clock" id="mg-clock">${clock(Math.round((Date.now() - st.t0) / 1000))}</span>`}</div>`;
function routesView(n, d, st) {
  const { n: N, cp } = d.rt;
  if (!st.t0) return startCard('routes', `Draw one route through all ${N * N} squares, starting at 1 and hitting every number in order, ending on ${cp.length}.`);
  const num = Object.fromEntries(cp.map((c, i) => [c, i + 1]));
  // the route drawn so far is part of the HTML, so a finished field keeps showing the winning route
  const on = new Set(st.p || []), pts = (st.p || []).map(c => `${c % N + 0.5},${Math.floor(c / N) + 0.5}`).join(' ');
  const cells = Array.from({ length: N * N }, (_, c) => `<div class="mg-rc${on.has(c) ? ' on' : ''}" data-rc="${c}">${num[c] ? `<b>${num[c]}</b>` : ''}</div>`).join('');
  const board = `<div class="mg-rt" id="mg-rt" data-s="--n:${N}">${cells}<svg viewBox="0 0 ${N} ${N}" aria-hidden="true"><polyline id="mg-rl" points="${pts}"/></svg></div>`;
  const body = `<div class="card">${clockHead('Today\'s field', st)}${board}${st.done ? '' : '<div class="controls"><button class="btn ghost" data-mgundo="1">Undo</button><button class="btn ghost" data-mgclear="1">Clear</button></div>'}${msgP()}</div>`;
  return st.done ? doneCard('routes', n, st, `<p>Every square covered in ${clock(st.secs || 0)}.</p>`) + body : body;
}
function drawRoutes() {
  const b = document.getElementById('mg-rt'), n = pageN(), st = rec('routes').s[n], d = M.days[n]; if (!b || !st) return;
  const N = d.rt.n, on = new Set(st.p);
  for (const el of b.querySelectorAll('.mg-rc')) el.classList.toggle('on', on.has(+el.dataset.rc));
  b.querySelector('#mg-rl').setAttribute('points', st.p.map(c => `${c % N + 0.5},${Math.floor(c / N) + 0.5}`).join(' '));
}
const adj4 = (a, b, N) => Math.abs(a % N - b % N) + Math.abs(Math.floor(a / N) - Math.floor(b / N)) === 1;
function routeStep(c, press) {
  const n = pageN(), st = rec('routes').s[n], d = M.days[n]; if (!st || st.done) return;
  const { n: N, cp } = d.rt, p = st.p, k = cp.indexOf(c);
  if (!p.length) { if (c === cp[0]) p.push(c); else if (press) say('Start on square 1.'); }
  else if (c === p.at(-2)) p.pop();
  else if (p.includes(c)) { if (press) p.length = p.indexOf(c) + 1; }
  else if (adj4(c, p.at(-1), N)) {
    if (k >= 0 && cp.slice(0, k).some(x => !p.includes(x))) { say(`Get to ${cp.findIndex(x => !p.includes(x)) + 1} first.`); return; }
    if (k !== cp.length - 1 && p.length === N * N - 1) return;
    if (k === cp.length - 1 && p.length !== N * N - 1) { say(`Save ${cp.length} for the very end.`); return; }
    p.push(c);
  } else return;
  drawRoutes(); save();
  if (p.length === N * N && p.at(-1) === cp.at(-1)) { finish('routes', n, st); F.route(true); }
  else if (p.length === N * N) say(`Finish on ${cp.length}.`);
}
const SCC = 6; // found-word colours
function scrambleView(n, d, st) {
  const S2 = d.sc;
  if (!st.t0) return startCard('scramble', `Today's theme: <b>${esc(S2.theme)}</b>. ${S2.words.length} names, the team's and its players', wind through the letters. Every letter belongs to exactly one name.`);
  // each found name takes the first colour its neighbours aren't using, so two names side by side never match
  const own = {}, col = {}, W = S2.w, nbr = c => [c - W, c + W, c % W ? c - 1 : -1, (c + 1) % W ? c + 1 : -1].filter(x => x >= 0 && x < S2.letters.length);
  for (const i of st.f) { const near = new Set(S2.words[i][1].flatMap(nbr).map(x => own[x]).filter(x => x != null));
    let k = 0; while (near.has(k) && k < SCC - 1) k++; col[i] = k; S2.words[i][1].forEach(c => { own[c] = k; }); }
  if (st.done) S2.words.forEach((w, i) => { if (!st.f.includes(i)) w[1].forEach(c => { own[c] ??= 'x'; }); });
  const cells = [...S2.letters].map((ch, c) => `<button type="button" class="mg-sl${own[c] != null ? ` f${own[c]}` : ''}" data-sl="${c}"${st.done || own[c] != null ? ' disabled' : ''}>${ch}</button>`).join('');
  // board on the left; found names and hints in a column beside it on wide screens (under it on phones)
  const body = `<div class="card">${clockHead(`${esc(S2.theme)}: ${st.f.length} of ${S2.words.length} found`, st)}<div class="mg-scw"><div><div class="mg-sc" id="mg-sc" data-s="--w:${S2.w}">${cells}</div><p class="mg-cur" id="mg-cur" aria-live="polite"></p>${msgP()}
    ${st.done ? '' : '<div class="controls"><button class="btn ghost" data-mggive="1">Reveal the rest</button></div>'}</div><div class="mg-scside">${scrHints(S2, st, col)}</div></div></div>`;
  const used = Object.keys(st.h || {}).length;
  return st.done ? doneCard('scramble', n, st, `<p>${st.gave ? `You found ${st.f.length} of ${S2.words.length}.` : `All ${S2.words.length} names in ${clock(st.secs || 0)}.`}${used ? ` You used ${used} hint${used === 1 ? '' : 's'}.` : ''}</p>`) + body : body;
}
// hints for each name still hidden: tap once for position, years with the team, and stats there, again for the initials
function scrHints(S2, st, col) {
  const H = M.sh?.[S2.team] || {}, lv = st.h || {};
  const rows = S2.words.map((w, i) => {
    const got = st.f.includes(i), open = got || st.done, k = open ? 1 : lv[i] || 0, nick = w[2] === S2.theme, p = H[w[2]];
    const what = nick ? 'The team\'s nickname' : p ? `${esc(p[0])}${p[3] ? ` ${esc(p[3])}` : ''}, ${esc(p[1])}${p[2] ? `: ${esc(p[2])}` : ''}` : 'A player';
    const ini = nick ? `${w[0][0]}.` : w[2].split(/\s+/).map(x => x[0]).join('. ') + '.';
    // a found name shows as its word in the board's colour, with who it is; hidden ones show their length and the hint buttons
    const head = open ? `<b class="mg-chip ${got ? `f${col[i]}` : 'miss'}">${esc(w[0])}</b>` : `<b>${w[0].length} letters</b>`;
    const info = open ? `${nick ? '' : `${esc(w[2])}. `}${what}` : `${k >= 1 ? what : ''}${k >= 2 ? `. Initials ${esc(ini)}` : ''}${k < 2 ? `<button class="btn ghost small" type="button" data-mghint="${i}">${k ? 'Show initials' : 'Hint'}</button>` : ''}`;
    return `<li class="${got ? 'got' : ''}">${head}<span>${info}</span></li>`;
  }).join('');
  return `<h3>Names</h3><ul class="mg-hints">${rows}</ul>${st.done ? '' : '<p class="note">Tap Hint for a hidden name\'s position, years with this team, stats there, and jersey number (regular seasons through last season), then its initials. Hints don\'t change your time, but the clock keeps running.</p>'}`;
}
let sel = [];
function drawScr() {
  const b = document.getElementById('mg-sc'), d = M.days[pageN()]; if (!b) return;
  for (const el of b.querySelectorAll('.mg-sl')) el.classList.toggle('on', sel.includes(+el.dataset.sl));
  const cur = document.getElementById('mg-cur'); if (cur) cur.textContent = sel.map(c => d.sc.letters[c]).join('') || ' ';
}
function scrStep(c) {
  const st = rec('scramble').s[pageN()], W = M.days[pageN()].sc.w; if (!st || st.done) return;
  if (c === sel.at(-2)) sel.pop(); else if (!sel.includes(c) && (!sel.length || adj4(c, sel.at(-1), W))) sel.push(c); else return;
  drawScr();
}
function scrSubmit() {
  const n = pageN(), st = rec('scramble').s[n], S2 = M.days[n].sc, word = sel.map(c => S2.letters[c]).join('');
  if (sel.length < 2) { sel = []; drawScr(); return; }
  const i = S2.words.findIndex(w => w[0] === word && w[1].length === sel.length && w[1].every(c => sel.includes(c)));
  if (i >= 0 && !st.f.includes(i)) { st.f.push(i); sel = []; save(); if (st.f.length === S2.words.length) finish('scramble', n, st); F.route(true); return; }
  say(S2.words.some(w => w[0] === word) ? `${word} is right, but those aren't its letters. Try another path.` : `${word} isn't one of today's names.`);
  sel = []; drawScr();
}
// one pointer handler for both boards: press, drag across squares, release
let drag = null;
const cellAt = (e, attr) => document.elementFromPoint(e.clientX, e.clientY)?.closest(`[data-${attr}]`);
document.addEventListener('pointerdown', e => {
  const el = e.target.closest?.('[data-rc],[data-sl]'); if (!el || el.disabled) return;
  e.preventDefault();
  if (el.dataset.rc != null) { drag = { k: 'rc' }; routeStep(+el.dataset.rc, true); }
  else {
    const c = +el.dataset.sl, W = M.days[pageN()].sc.w;
    if (c === sel.at(-1) && sel.length > 1) { scrSubmit(); return; } // tap the last letter again to send it
    if (sel.length && !adj4(c, sel.at(-1), W) && !sel.includes(c)) sel = [];
    drag = { k: 'sl', moved: false }; scrStep(c);
  }
});
document.addEventListener('pointermove', e => {
  if (!drag) return;
  // a fast finger crosses several squares between two events: go through every point the phone recorded
  const pts = e.getCoalescedEvents?.() || [];
  for (const p of pts.length ? pts : [e]) {
    const el = cellAt(p, drag.k); if (!el || el.disabled) continue;
    if (drag.k === 'rc') routeStep(+el.dataset.rc, false);
    else if (+el.dataset.sl !== sel.at(-1)) { drag.moved = true; scrStep(+el.dataset.sl); }
  }
});
addEventListener('pointerup', () => { if (drag?.k === 'sl' && drag.moved) scrSubmit(); drag = null; });
addEventListener('pointercancel', () => { drag = null; });

const VIEWS = { cointoss: hiloView, lineup: guessView, rollout: rosterView, journeyman: pathView, boxscore: scoreView, gridiron: gridView, routes: routesView, scramble: scrambleView, laundry: colorView, nameplate: plateView };

function gameView(h) {
  const g = h.slice(5), n = pageN(), d = M.days[n];
  if (!M.P || !d || (g === 'laundry' && !d.cg) || (g === 'nameplate' && !d.np)) return page(g, n, F.empty('This puzzle isn\'t ready', 'The game files haven\'t been built yet. Try again later.'), {});
  const st = stateOf(g, n);
  const html = page(g, n, VIEWS[g](n, d, st), st);
  if ((g === 'rollout' || GBY[g].timed) && st.t0 && !st.done) setTimeout(() => { startTick(); if (g === 'routes') drawRoutes(); if (g === 'scramble') drawScr(); });
  return html;
}
function hubView() {
  const n = today(), tv = F.triviaDaily?.();
  const card = (href, i, t, b, st, extra) => `<a class="card mg-card" href="${href}"><span class="mg-i" aria-hidden="true">${i}</span><b>${esc(t)}</b><span>${esc(b)}</span><span class="mg-st">${st}</span>${extra || ''}</a>`;
  const cards = GAMES.map(G => { const s = rec(G.id).s[n], r = rec(G.id), sk = streakNow(r);
    return card(`#play-${G.id}`, G.i, G.t, G.b, s?.done ? `✓ ${esc(s.lab)}` : 'Play', sk ? `<span class="mg-sk">🔥 ${sk}</span>` : ''); }).join('')
    + card('#trivia', '🏈', 'Daily trivia', 'Name the mystery player from clues in six guesses.', tv?.done ? `✓ ${tv.won ? `${tv.g.length}/6` : 'X/6'}` : 'Play')
    + card('#pickem', '🏆', 'Pick\'em', 'Pick the winner of every game this week. Season leaderboard and private leagues (needs a free account).', 'Play')
    + card('#survivor', '🛟', 'Survivor pool', 'Pick one team to win each week, and never the same team twice. One loss and you\'re out. Starts with the 2027 season (needs a free account).', 'See how it works')
    + card('#predict-standings', '🔮', 'Predict the standings', 'Guess every NFL team\'s 2027 record before the season starts, then see who came closest. Leaderboard and private leagues (entering needs a free account).', 'Make your predictions')
    + card('#bracket', '🗂️', 'Playoff bracket challenge', 'Pick the whole NFL playoff bracket, wild card round to Super Bowl. Leaderboard and private leagues (entering needs a free account).', 'Play')
    + card('#playoff-fantasy', '🏟️', 'Playoff fantasy', 'Set a lineup for each NFL playoff round, using every player only once. Leaderboard and private leagues (entering needs a free account).', 'Play')
    + card('#bingo', '🎱', 'Football bingo', 'A random card for any NFL game, with squares that mark themselves as it happens. Party cards need no account.', 'Play')
    + card('#squares', '🔢', 'Super Bowl squares', 'Start a 10 by 10 grid, send friends the link, and see whose square wins each quarter (claiming a square needs a free account).', 'Play')
    + card('#props', '📋', 'Super Bowl prop sheet', 'Twenty-three questions about the Super Bowl, from the coin toss to the MVP. Picks open once both teams are known (entering needs a free account).', 'See the questions');
  const played = GAMES.filter(G => rec(G.id).s[n]?.done).length;
  return `<section class="hero ink"><div class="wrap"><h1>Mini games</h1><p>Ten quick football games and daily trivia, with new puzzles every day at midnight, the same for everyone, plus weekly pick'em. Play without an account; <a href="#account">sign in</a> (optional) for leaderboards, private league boards, and streaks that follow you.</p></div></section>
    <section class="sec"><div class="wrap stack"><p class="mute">Today, puzzle #${n}: you've played ${played} of ${GAMES.length}${tv?.done ? ' plus trivia' : ''}.</p><div class="mg-hub">${cards}</div>${weekTeaser()}
    <p class="note">The stats games use regular seasons since 1999 from nflverse. Laundry uses Fumbull's own team badges. Earlier puzzles are on each game's page.</p>
    ${(() => { const mine = badgesOf(localStats()); return `<div class="card"><h2>Badges</h2><p class="mute">${mine.length} of ${BADGES.length} earned in this browser. Streaks and best scores count puzzles played on their own day. Badges show on your <a href="#account">profile</a> if you make one.</p>${badgeList(mine, true)}</div>`; })()}</div></section>`;
}
function need(h) {
  const g = h.startsWith('play-') ? h.slice(5) : null, n = pageN(), w = [loadP()];
  if (g) w.push(loadDay(n));
  if (g === 'scramble') w.push(loadSh());
  if (g === 'laundry') w.push(F.cfb.C.teams || F.cfb.C.err ? null : F.cfb.load()); // college names and badge colors
  const ws = w.filter(Boolean);
  if ((g === 'lineup' || g === 'journeyman') && M.days[n]) { const b = F.numbersOf.load(GUESS[g](M.days[n])); if (b) ws.push(b); } // the jersey number clue
  if (g === 'boxscore' && M.days[n]?.fs) { const b = loadBox(M.days[n].fs); if (b) ws.push(b); }
  return ws.length ? Promise.all(ws).then(() => g === 'boxscore' && M.days[n]?.fs ? loadBox(M.days[n].fs) : null) : null;
}

/* ---------- after a tap ---------- */
const PHONE = matchMedia('(max-width:700px)');
// Computers: the cursor goes to the name box or the Next button. Phones: the box would bring the keyboard up over the board, so after
// a guess the page goes back to the board to show what changed. Roster rollout keeps the keyboard, since its clock is running.
function next(show) {
  setTimeout(() => {
    if (PHONE.matches && show) { const c = document.querySelector('.mg-page .card'); if (c) scrollTo({ top: Math.max(0, c.getBoundingClientRect().top + scrollY - (document.querySelector('.top')?.offsetHeight || 0) - 8) }); return; }
    (document.getElementById('mg-in') || document.getElementById('mg-next'))?.focus();
  });
}
/* ---------- typing a name ---------- */
let sugs = [], hi = 0;
const cgNow = () => { const n = pageN(); return pageGame() === 'laundry' && M.days[n]?.cg ? M.days[n].cg[stateOf('laundry', n).a.length - 1] : null; }; // the badge being guessed
function suggestTeam(lg, q) {
  q = fold(q).trim(); if (!q) return [];
  return cgTeams(lg).filter(r => r[2].includes(q)).sort((a, b) => (b[2].startsWith(q) - a[2].startsWith(q)) || a[1].localeCompare(b[1])).slice(0, 8).map(r => r[0]);
}
function drawSug() {
  const ul = document.getElementById('mg-sug'); if (!ul) return;
  ul.hidden = !sugs.length;
  const cg = cgNow(), label2 = id => cg ? cgName([cg[0], id]) : label(id);
  ul.innerHTML = sugs.map((id, i) => `<li role="option" aria-selected="${i === hi}"><button type="button" data-mgpick="${esc(id)}" class="${i === hi ? 'on' : ''}">${esc(label2(id))}</button></li>`).join('');
}
document.addEventListener('input', e => { if (!e.target.matches('[data-mgac]')) return; const cg = cgNow(); sugs = cg ? suggestTeam(cg[0], e.target.value) : suggest(e.target.value); hi = 0; drawSug(); });
document.addEventListener('keydown', e => {
  if (!e.target.matches?.('[data-mgac]')) return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { if (!sugs.length) return; e.preventDefault(); hi = (hi + (e.key === 'ArrowDown' ? 1 : sugs.length - 1)) % sugs.length; drawSug(); }
  else if (e.key === 'Escape') { sugs = []; drawSug(); }
  else if (e.key === 'Enter') {
    e.preventDefault();
    if (cgNow()) { if (sugs[hi]) pick(sugs[hi]); else say('Pick a team from the list so we know exactly who you mean.'); return; }
    const v = fold(e.target.value).trim(), exact = list().filter(r => r[1] === v);
    const id = sugs[hi] || (exact.length === 1 ? exact[0][0] : null);
    if (id) pick(id); else say('Pick a player from the list so we know exactly who you mean.');
  }
});
function pick(id) {
  const g = pageGame(), n = pageN(), d = M.days[n], st = g && stateOf(g, n); if (!st || st.done) return;
  sugs = [];
  if (g === 'laundry') { if (!cgGuess(id, n, d, st)) return clearIn(); }
  else if (GUESS[g]) {
    if (st.g.includes(id)) return say('You already guessed that player.');
    st.g.push(id); const ans = GUESS[g](d);
    if (id === ans || st.g.length >= MAXG) finish(g, n, st); else save();
  } else if (g === 'rollout') {
    if (!left(st)) return;
    if (st.named.includes(id)) { say(`You already named ${M.P[id][0]}.`); return clearIn(); }
    if (!onRoster(id, d.rs[0], d.rs[1])) { st.miss++; save(); say(`${M.P[id][0]} didn't play for them that season.`); return clearIn(); }
    st.named.push(id); save();
  } else if (g === 'gridiron') {
    if (st.a.includes(id)) return say('You already used that player.');
    st.a[st.sel] = id; const nx = st.a.findIndex(x => !x); if (nx >= 0) st.sel = nx; else finish(g, n, st);
    save();
  }
  F.route(true);
  next(g !== 'rollout' || st.done);
}
const clearIn = () => { const i = document.getElementById('mg-in'); if (i) i.value = ''; drawSug(); };

// a leaderboard folded or opened by hand or by Expand all (a page being drawn fires this too, with nothing changed)
document.getElementById('view').addEventListener('toggle', e => {
  const g = e.target.dataset?.mgfold; if (!g || !e.target.isConnected || e.target.open === topOpen(g)) return;
  TOP.open[g] = e.target.open; if (e.target.open) topFetch(g);
}, true);
document.addEventListener('click', e => {
  const t = e.target.closest?.('[data-mgtop]'); if (t && archGame()) { TOP.p = t.dataset.mgtop; F.route(true); return; }
  const cl = e.target.closest?.('.mg-cal a'); if (cl && archGame() && !e.ctrlKey && !e.metaKey) { e.preventDefault(); history.replaceState(null, '', cl.getAttribute('href')); F.route(true); return; } // stay in place while browsing days
  const g = pageGame(); if (!g) return;
  const b = e.target.closest('[data-mgpick],[data-mghl],[data-mgnext],[data-mggive],[data-mgstart],[data-mgstop],[data-mgcell],[data-mgshare],[data-mgundo],[data-mgclear],[data-mghint],[data-mgchal],[data-mgskip]'); if (!b) return;
  const d = b.dataset, n = pageN(), st = stateOf(g, n), day = M.days[n];
  if (d.mgpick) return pick(d.mgpick);
  if (d.mgchal) { // a link to this puzzle with your result, so a friend can try to beat it
    const [sc] = result(g, n, st), nm = A()?.named() ? A().me.user.name : '';
    const url = `https://fumbull.com/#play-${g}?n=${n}&vs=${sc}&vl=${encodeURIComponent(st.lab)}${nm ? `&vn=${encodeURIComponent(nm)}` : ''}`;
    const t = `Beat my ${st.lab} on Fumbull ${GBY[g].t} #${n}?`;
    if (navigator.share) navigator.share({ title: `Fumbull ${GBY[g].t}`, text: t, url }).catch(() => {});
    else navigator.clipboard?.writeText(`${t} ${url}`).then(() => say('Challenge link copied! Send it to a friend.'), () => say(url));
    return;
  }
  if (d.mgshare) {
    const t = shareText(g, n, st);
    if (navigator.share) navigator.share({ title: `Fumbull ${GBY[g].t}`, text: t }).catch(() => {});
    else navigator.clipboard?.writeText(t).then(() => say('Copied! Paste it anywhere.'), () => say(t));
    return;
  }
  if (d.mghl && !st.show && !st.done) { st.a.push(d.mghl); const ok = d.mghl === hlRight(day.hl[st.a.length - 1]); if (!ok || st.a.length >= day.hl.length) finish(g, n, st); else { st.show = true; save(); } }
  else if (d.mgnext && g === 'laundry') cgNext(n, day, st);
  else if (d.mgskip && !st.done) { sugs = []; cgGuess('', n, day, st); }
  else if (d.mgnext) { st.show = false; save(); }
  else if (d.mggive && !st.done) { if (g === 'scramble') st.gave = 1; finish(g, n, st); }
  else if (d.mgstart && !st.t0) { st.t0 = Date.now(); save(); if (n === today() && A()?.named()) A().api('games/start', { game: g, n }).catch(() => {}); }
  else if (d.mghint != null && !st.done) { st.h ||= {}; st.h[d.mghint] = Math.min(2, (st.h[d.mghint] || 0) + 1); save(); }
  else if (d.mgundo && st.p?.length) { st.p.pop(); save(); drawRoutes(); return; }
  else if (d.mgclear) { st.p = []; save(); drawRoutes(); return; }
  else if (d.mgstop && !st.done) finish(g, n, st);
  else if (d.mgcell) { st.sel = +d.mgcell; save(); }
  else return;
  F.route(true);
  if (d.mgstart && g !== 'rollout' && PHONE.matches) { document.documentElement.classList.add('hdr-up'); setTimeout(() => { const c = document.querySelector('.mg-page .card'); if (c) scrollTo({ top: c.getBoundingClientRect().top + scrollY - 8 }); }); return; } // the whole board on screen
  next(!(d.mgcell || d.mgstart));
});
document.addEventListener('submit', e => {
  if (e.target.id !== 'mg-score') return;
  e.preventDefault();
  const n = pageN(), st = stateOf('boxscore', n), ga = +document.getElementById('mg-ga').value, gh = +document.getElementById('mg-gh').value;
  if (!Number.isInteger(ga) || !Number.isInteger(gh) || ga < 0 || gh < 0 || ga > 99 || gh > 99) return say('Enter two whole numbers from 0 to 99.');
  if (st.done) return;
  st.ga = ga; st.gh = gh; finish('boxscore', n, st); F.route(true);
});
document.addEventListener('change', e => {
  if (e.target.id === 'mg-n') { const g = pageGame(), k = +e.target.value; location.hash = `play-${g}${k === today() ? '' : `?n=${k}`}`; }
  else if (e.target.id === 'mg-lg') { LB.lg = e.target.value; const g = pageGame(); if (g) { delete LB.data[g]; F.route(true); } else if (archGame()) F.route(true); }
});
// phones: bring the name box to the top when it's tapped, so the list of names under it clears the keyboard
document.addEventListener('focusin', e => {
  if (!e.target.matches?.('[data-mgac]') || !PHONE.matches) return;
  document.documentElement.classList.add('hdr-up');
  setTimeout(() => { const y = e.target.getBoundingClientRect().top; if (document.activeElement === e.target && y > innerHeight * 0.3) scrollTo({ top: y + scrollY - 40 }); }, 250); // once the keyboard is up
});
addEventListener('hashchange', () => { sugs = []; if (pageGame() !== 'rollout') clearInterval(tick); });

F.pages.push({ id: 'minigames', match: h => h === 'minigames', nav: 'play', need, view: hubView });
F.pages.push({ id: 'mgweek', match: h => h === 'minigames-week', nav: 'play', view: weekView });
F.pages.push({ id: 'mgarchive', match: h => /^minigames-(cointoss|lineup|rollout|journeyman|boxscore|gridiron|routes|scramble|laundry|nameplate)$/.test(h), nav: 'play', view: archiveView });
F.pages.push({ id: 'play', match: h => /^play-(cointoss|lineup|rollout|journeyman|boxscore|gridiron|routes|scramble|laundry|nameplate)$/.test(h), nav: 'play', need, view: gameView });
(F.slots.home ||= []).push(() => F.store.get('mgWeekSeen') === lastMon() || !weekStats(lastMon()).done ? '' : `<a class="card tv-home" href="#minigames-week"><b>Your mini game week</b><span>Last week's recap is ready: your streaks, best scores, and gold days, with a card to share.</span><span class="tv-go">Open</span></a>`);
(F.slots.home ||= []).push(() => GAMES.every(G => rec(G.id).s[today()]?.done) ? '' : `<a class="card tv-home" href="#minigames"><b>Mini games</b><span>Coin toss, Lineup matchup, Roster rollout, Journeyman, Box score, Gridiron, Routes, Scramble, Laundry, and Nameplate. New puzzles every day.</span><span class="tv-go">Play</span></a>`);
F.search.push(q => /recap|my week|game week/.test(q) ? [{ href: '#minigames-week', l: 'Mini games weekly recap', s: 'Your streaks, best scores, and gold days' }] : []);
F.search.push(q => /game|play|coin|toss|higher|lower|lineup|guess|roster|rollout|journeyman|career path|box score|final score|grid|route|scramble|laundry|nameplate|jersey|number|color|colour|badge|logo|word|puzzle|quiz/.test(q) ? [{ href: '#minigames', l: 'Mini games', s: 'Ten daily football games, plus trivia' }, ...GAMES.filter(G => fold(G.t).includes(q) || q.length > 3 && G.b.toLowerCase().includes(q)).map(G => ({ href: `#play-${G.id}`, l: G.t, s: G.b }))] : []);
}
