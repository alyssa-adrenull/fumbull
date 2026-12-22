/* Predict the standings (#predict-standings): guess every NFL team's record before the season, then see who came closest.
   - One sheet per person per season, a win total for each team. It locks at the season's first kickoff.
   - Scored in games off: the gap between each guess and the team's wins, added up. During the season each team is judged
     on its pace. The rules and everyone's sheets live on the server (/api/standings in accounts/fumbull_accounts.py);
     score() here only draws the per-team numbers and must match st_score there.
   - Signed out, a sheet is kept in this browser and saved to the account on signing in.
   - Accounts, leagues, and join links are the ones pick'em uses (account.js). */
{
const F = window.Fumbull, { esc, nick } = F, A = F.account, PAGE = 'predict-standings';
const S = { d: null, p: {}, board: null, year: 0, lg: F.store.get('acctLg', ''), err: '', msg: '', save: '', who: null, busy: null, timer: 0, savP: null, dirty: false, view: null };
const here = () => F.page() === PAGE;
const redraw = () => { if (here()) F.route(true); };
const me = () => A.me?.user?.name || '';
const f = () => S.d.field;
const locked = () => f().locked || (f().lock && f().lock * 1000 <= Date.now());
const DIVS = ['East', 'North', 'South', 'West'];
const divTeams = (c, d) => F.D.teams.filter(t => t.conf === c && t.div === d).map(t => t.id).sort((a, b) => nick(a).localeCompare(nick(b)));
const total = () => F.D.teams.length;
const count = p => Object.keys(p).length;
const sum = p => Object.values(p).reduce((a, b) => a + b, 0);
const record = w => `${w}-${f().n - w}`;
const games = n => `${n} game${n === 1 ? '' : 's'}`;

/* ---------- rules ---------- */
// How far a guess is from a team's wins, or its pace until the season is over. null before the team has played.
function off(t, guess) {
  const r = f().rec[t]; if (!r) return null;
  const w = r[0] + r[2] / 2, real = f().over ? w : w / (r[0] + r[1] + r[2]) * f().n;
  return Math.abs((guess ?? f().n / 2) - real);
}
const score = p => Math.round(Object.keys(f().rec).reduce((a, t) => a + (off(t, p[t]) || 0), 0) * 10) / 10;
// Last season's records as a full sheet: each team's win rate over a season, rounded so every game has one winner.
function fromLast() {
  const { n, last } = f(), rows = Object.keys(F.D.T).filter(t => last[t]).map(t => { const [w, l, d] = last[t], x = (w + d / 2) / (w + l + d) * n; return { t, w: Math.floor(x), r: x % 1 }; });
  if (rows.length !== total()) return null;
  let left = n * total() / 2 - rows.reduce((a, r) => a + r.w, 0);
  rows.sort((a, b) => b.r - a.r).forEach(r => { if (left > 0 && r.w < n) { r.w++; left--; } });
  return Object.fromEntries(rows.map(r => [r.t, r.w]));
}
// Each team's place in its division from the guesses so far: '1', or 'T1' when level
function places(ts, p) {
  return Object.fromEntries(ts.filter(t => p[t] != null).map(t => [t, `${ts.some(x => x !== t && p[x] === p[t]) ? 'T' : ''}${ts.filter(x => p[x] > p[t]).length + 1}`]));
}

/* ---------- loading and saving ---------- */
const local = () => F.store.get('standings', null);
const store = () => F.store.set('standings', { y: f().season, p: S.p });
async function load() {
  clearTimeout(S.timer); if (S.timer) { S.timer = 0; save(); }
  if (S.savP) await S.savP; // never read the server's copy while a guess is still on its way
  try {
    S.d = await A.api('standings' + (S.year ? `?season=${S.year}` : '')); S.year = f().season; S.err = '';
    const l = local(), kept = l?.y === f().season ? l.p : {};
    S.p = S.d.mine || (locked() && A.named() ? {} : kept); S.save = S.d.mine ? 'Saved' : '';
    if (!S.d.mine && A.named() && !locked() && count(S.p)) { save(); await S.savP; } // guessed while signed out: save it now
    await loadBoard();
  } catch (e) { S.err = e.code === 404 ? 'Predict the standings isn\'t switched on yet. Check back soon.' : e.message; }
  S.who = me();
}
async function loadBoard() {
  if (S.lg && !A.me?.leagues?.some(l => String(l.id) === S.lg)) S.lg = '';
  try { S.board = await A.api(`standings/board?season=${S.year}${S.lg ? `&league=${S.lg}` : ''}`); } catch { S.board = null; }
}
const reload = () => S.busy ||= load().finally(() => { S.busy = null; });
const status = t => { S.save = t; const el = document.getElementById('st-save'); if (el) el.textContent = t; };
// Saves a moment after the last tap. One save at a time; a guess made while one is on its way goes out right after it.
function later() { store(); if (!A.named()) return; status('Saving…'); clearTimeout(S.timer); S.timer = setTimeout(() => { S.timer = 0; save(); }, 600); }
function save() { if (S.savP) S.dirty = true; else S.savP = send(); }
async function send() {
  let bad = null;
  do { S.dirty = false;
    try { await A.api('standings/save', { season: f().season, wins: S.p }); bad = null; } catch (e) { bad = e; }
  } while (S.dirty);
  S.savP = null;
  if (bad?.code === 409) { S.msg = bad.message; S.who = null; redraw(); return; }
  if (!S.timer) status(bad ? `Not saved: ${bad.message === 'Failed to fetch' ? 'couldn\'t reach Fumbull. Check your connection and change a record to try again.' : bad.message}` : 'Saved');
  if (!bad && !S.busy && S.board) { await loadBoard(); const el = document.getElementById('st-board'); if (el && here()) el.innerHTML = board(); }
}
const flush = () => { if (S.timer) { clearTimeout(S.timer); S.timer = 0; save(); } };
function need() {
  const j = F.hashQ().get('join'); if (j) F.store.set('acctJoin', j);
  const w = A.ensure(); if (w) return w.then(need);
  if (F.store.get('acctJoin', '') && A.named()) return A.join().then(lg => { if (lg) S.lg = lg; S.msg = A.msg; return reload(); });
  return A.up === false || S.who === me() ? null : reload();
}

/* ---------- the sheet ---------- */
function pickRow(t, place) {
  const n = f().n, v = S.p[t], name = F.teamName(t), l = f().last[t];
  return `<li class="st-r"><span class="st-p">${place || '<span class="mute">–</span>'}</span>${F.tmb(t)}<span class="st-n"><b>${esc(nick(t))}</b>${l ? `<small>${f().season - 1}: ${F.wlt(...l)}</small>` : ''}</span>
    <span class="st-c"><button type="button" data-stadd="${t}|-1" aria-label="One win fewer for the ${esc(name)}"${v === 0 ? ' disabled' : ''}>−</button><select data-stset="${t}" aria-label="${esc(name)} record"><option value="">–</option>${Array.from({ length: n + 1 }, (_, i) => `<option value="${n - i}"${v === n - i ? ' selected' : ''}>${record(n - i)}</option>`).join('')}</select><button type="button" data-stadd="${t}|1" aria-label="One win more for the ${esc(name)}"${v === n ? ' disabled' : ''}>+</button></span></li>`;
}
const pickDiv = (c, d) => { const ts = divTeams(c, d), pl = places(ts, S.p); return `<h3>${c} ${d}</h3><ul class="st-l">${ts.map(t => pickRow(t, pl[t])).join('')}</ul>`; };
function seenDiv(c, d, p) {
  const ts = divTeams(c, d), pl = places(ts, p), avg = S.d.avg;
  ts.sort((a, b) => (p[b] ?? -1) - (p[a] ?? -1));
  return `<h3>${c} ${d}</h3><table class="st-t"><thead><tr><th class="l">Team</th><th>Guess</th><th class="st-a" title="Wins in the average guess on Fumbull">Everyone</th><th>Actual</th><th title="Games off${f().over ? '' : ', on today\'s pace'}">Off</th></tr></thead><tbody>${ts.map(t => { const r = f().rec[t], o = off(t, p[t]);
    return `<tr><td class="l">${pl[t] ? `<span class="st-p">${pl[t]}</span>` : ''}${F.tmb(t)}<b>${esc(nick(t))}</b></td><td>${p[t] == null ? '–' : record(p[t])}</td><td class="st-a">${avg[t] != null ? avg[t].toFixed(1) : '–'}</td><td>${r ? F.wlt(...r) : '–'}</td><td class="${o == null ? '' : o <= 1 ? 'good' : o >= 5 ? 'bad' : ''}">${o == null ? '–' : o.toFixed(1)}</td></tr>`; }).join('')}</tbody></table>`;
}
const sheet = draw => ['AFC', 'NFC'].map(c => `<h2 class="st-h">${c}</h2><div class="st-g">${DIVS.map(d => `<div class="card st-d" data-stdiv="${c}|${d}">${draw(c, d)}</div>`).join('')}</div>`).join('');
function tally() {
  const n = count(S.p), have = sum(S.p), all = f().n * total() / 2, gap = have - all;
  const say = n < total() ? `${total() - n} team${total() - n === 1 ? '' : 's'} to go` : !gap ? 'Every game has a winner' : gap > 0 ? `${gap} more than there are games` : `${-gap} left over`;
  return `<div><span>Teams picked</span><b>${n} of ${total()}</b></div><div><span>Wins given out</span><b>${have} of ${all}</b><small>${say}</small></div>`;
}
function acts() {
  const n = count(S.p);
  return `${n < total() && fromLast() ? `<button class="btn" data-stfill="1">${n ? 'Fill the rest' : 'Start'} from ${f().season - 1} records</button>` : ''}${n === total() ? '<button class="btn" data-stshare="1">Share my standings</button>' : ''}${n ? '<button class="btn ghost" data-stclear="1">Clear all</button>' : ''}`;
}
function refresh(t) { // after a guess: redraw that division and the totals, and leave the rest of the page alone
  const T = F.D.T[t], q = s => document.querySelector(s), a = document.activeElement?.dataset || {};
  const key = a.stadd ? `[data-stadd="${a.stadd}"]` : a.stset ? `[data-stset="${a.stset}"]` : '';
  const el = q(`[data-stdiv="${T.conf}|${T.div}"]`); if (!el) return redraw();
  el.innerHTML = pickDiv(T.conf, T.div); q('#st-tally').innerHTML = tally(); q('#st-acts').innerHTML = acts();
  if (key) q(key)?.focus({ preventScroll: true });
}

/* ---------- leaderboard ---------- */
function board() {
  const B = S.board; if (!B) return '<p class="mute">The leaderboard didn\'t load. Reload the page to try again.</p>';
  const lg = S.lg && A.me?.leagues.find(l => String(l.id) === S.lg), L = B.locked, none = '<span class="mute">No predictions</span>';
  const rows = B.rows.map(r => `<tr class="${r.me ? 'me' : ''}">${L ? `<td>${r.rank ?? '–'}</td>` : ''}<td class="l">${A.who(r)}${r.me ? ' <span class="mute small">(you)</span>' : ''}</td>${L
    ? r.rank ? `<td><b>${r.off}</b></td>${B.over ? `<td>${r.exact}</td>` : ''}<td class="l"><button class="btn sm ghost" data-stview="${esc(r.name)}" aria-label="See ${esc(r.name)}'s predictions">See predictions</button></td>` : `<td>–</td>${B.over ? '<td>–</td>' : ''}<td class="l">${none}</td>`
    : `<td class="l">${r.done === total() ? '<span class="good">✓ All 32 teams</span>' : r.done ? `${r.done} of ${total()} teams` : none}</td>`}</tr>`).join('');
  const you = B.you && !B.rows.some(r => r.me) && B.you.rank ? `<p class="mute small">You: ${L ? `${B.you.rank} of ${B.players}, ${B.you.off} games off` : `${B.you.done} of ${total()} teams`}</p>` : '';
  return `<div class="head"><h2>${lg ? esc(lg.name) : 'Leaderboard'}</h2><span class="mute small">${B.players} player${B.players === 1 ? '' : 's'}</span></div>
    ${B.rows.length ? `<div class="card flush scroll"><table><thead><tr>${L ? '<th>Rank</th>' : ''}<th class="l">Player</th>${L ? `<th>Games off</th>${B.over ? '<th>Exact records</th>' : ''}<th class="l"><span class="vh">Predictions</span></th>` : '<th class="l">Predictions in</th>'}</tr></thead><tbody>${rows}</tbody></table></div>` : '<p class="mute">Nobody has entered yet. Be the first.</p>'}${you}`;
}
const rules = () => `<div class="card"><h2>How it works</h2><ul class="svr-rules">
  <li><b>Guess every team's record.</b> Set how many of its ${f().n} games each team will win.</li>
  <li><b>Change it as often as you like until the season starts.</b> Everything locks at the first kickoff, and nobody else sees your guesses before then.</li>
  <li><b>Fewest games off wins.</b> Say 11 wins for a team that gets 9 and you're 2 games off. Add up all ${total()} teams for your score.</li>
  <li><b>Exact records break ties.</b> A tie counts as half a win, and a team you leave blank counts as ${f().n / 2} wins.</li>
  <li><b>During the season you're scored on pace.</b> A team that starts 3-1 is on pace for ${(f().n * 0.75).toFixed(1).replace('.0', '')} wins. Scores jump around early and settle as the season goes on.</li></ul></div>`;

/* ---------- share card ---------- */
function shareCard() {
  const y = f().season;
  return { title: `My ${y} NFL standings`, file: `fumbull-standings-${y}.png`, draw(ctx, logo) {
    const K = F.cardKit; K.frame(ctx, logo, `My ${y} standings`);
    ['AFC', 'NFC'].forEach((c, ci) => DIVS.forEach((d, i) => {
      const x = 60 + i * 273, yy = 126 + ci * 222;
      ctx.fillStyle = K.SC.card; ctx.beginPath(); ctx.roundRect(x, yy, 261, 210, 16); ctx.fill();
      ctx.textAlign = 'left'; ctx.font = `700 20px ${K.INT}`; ctx.fillStyle = K.SC.amberT; ctx.fillText(`${c} ${d}`, x + 16, yy + 30);
      divTeams(c, d).sort((a, b) => S.p[b] - S.p[a]).forEach((t, k) => {
        const ty = yy + 44 + k * 40, w = K.badge(ctx, t, x + 16, ty, 28);
        ctx.textAlign = 'left'; ctx.fillStyle = K.SC.cream; K.fit(ctx, nick(t), 600, 20, K.INT, 108, 12); ctx.fillText(nick(t), x + 16 + w + 8, ty + 21);
        ctx.textAlign = 'right'; ctx.font = `800 21px ${K.RUB}`; ctx.fillText(record(S.p[t]), x + 247, ty + 21);
      });
    }));
  } };
}

/* ---------- page ---------- */
const lockTxt = () => f().lock ? F.koTxt({ ko: new Date(f().lock * 1000).toISOString() }) : `the first kickoff of the ${f().season} season`;
function view() {
  const hero = `<section class="hero ink"><div class="wrap"><a class="crumb" href="#pickem">← Pick'em</a><h1>Predict the standings</h1><p>Guess every NFL team's record before the season starts, then see who came closest. Free, with private leagues for friends.</p></div></section>`;
  const wrap = x => `${hero}<section class="sec"><div class="wrap">${x}</div></section>`;
  if (A.up === false) return wrap(`<div class="stack">${A.gate()}</div>`);
  if (!S.d) return S.err ? wrap(`<div class="card"><h2>Predict the standings didn't load</h2><p>${esc(S.err)}</p><button class="btn" data-stretry="1">Try again</button></div>`) : hero + F.loadingHTML('Loading the standings…');
  const { season, seasons } = f(), L = locked(), n = count(S.p), lg = S.lg && A.me?.leagues.find(l => String(l.id) === S.lg), msg = S.msg ? `<p class="ac-ok" role="status">${esc(S.msg)}</p>` : '';
  if (S.view && L) return wrap(`<div class="stack"><div class="head"><h2>${esc(S.view.name)}'s ${season} standings</h2><button class="btn sm" data-stback="1">Back to the leaderboard</button></div>
    <div class="card"><div class="kv pk-sum"><div><span>Games off</span><b>${score(S.view.wins)}</b></div><div><span>Teams picked</span><b>${count(S.view.wins)} of ${total()}</b></div></div></div>${sheet((c, d) => seenDiv(c, d, S.view.wins))}</div>`);
  const controls = `<div class="controls">${seasons.length > 1 ? `<label class="small">Season <select id="st-yr">${seasons.slice().reverse().map(y => `<option${y === season ? ' selected' : ''}>${y}</option>`).join('')}</select></label>` : ''}
    ${A.named() ? `<label class="small">Leaderboard <select id="st-lg">${A.leagueOpts(S.lg)}</select></label>${lg ? `<button class="btn sm" data-stinvite="${esc(lg.code)}">Copy invite link</button>` : ''}` : ''}<a class="btn sm" href="#account">${A.named() ? 'Leagues and account' : 'Sign in'}</a></div>`;
  const gate = A.named() || L ? '' : A.gate('Sign in to enter your predictions and join the leaderboard. Records you set before signing in stay in this browser and are saved to your account once you do.');
  let main;
  if (L) {
    const y = S.board?.you, copy = fromLast(), any = count(f().rec);
    main = S.d.mine ? `<div class="card"><h2>Your ${season} standings</h2><div class="kv pk-sum"><div><span>Games off${f().over ? '' : ', on pace'}</span><b>${any ? score(S.p) : '–'}</b></div>${y?.rank && any ? `<div><span>Rank</span><b>${y.rank} of ${S.board.players}</b></div>` : ''}${f().over && y ? `<div><span>Exact records</span><b>${y.exact}</b></div>` : ''}${copy && any ? `<div><span>Copying ${season - 1}</span><b>${score(copy)}</b><small>games off, if you'd guessed last season again</small></div>` : ''}</div>
      ${n === total() ? '<div class="bc-acts"><button class="btn" data-stshare="1">Share my standings</button></div>' : ''}</div>${sheet((c, d) => seenDiv(c, d, S.p))}`
      : `<div class="card"><h2>Predictions are locked</h2><p>The ${season} season has started, so it's too late to enter. You can still follow the leaderboard.</p></div>`;
  } else main = `<div class="card"><h2>Your ${season} standings</h2><p>Predictions are open. Change them any time before they lock: <b>${esc(lockTxt())}</b>.</p><div class="kv pk-sum" id="st-tally">${tally()}</div>
      <p class="mute small st-save" id="st-save" role="status">${esc(A.named() ? S.save : n ? 'Kept in this browser until you sign in' : '')}</p><div class="bc-acts" id="st-acts">${acts()}</div></div>${sheet(pickDiv)}`;
  const lead = `<div id="st-board" class="stack">${board()}</div>`;
  return wrap(`${controls}<div class="stack">${msg}${S.err ? `<p class="mute" role="status">${esc(S.err)}</p>` : ''}${gate}${main}${lead}${rules()}
    <p class="note">One sheet per person, the same one in every league you're in. Your wins don't have to add up to the number of games, but the real ones will. Results use live final scores first, then the official nflverse numbers.</p></div>`);
}

/* ---------- events ---------- */
function set(t, v) {
  if (locked()) { S.msg = 'The season has started, so predictions are locked.'; S.who = null; redraw(); return; }
  S.msg = ''; S.p = { ...S.p };
  if (v == null) delete S.p[t]; else S.p[t] = Math.max(0, Math.min(f().n, v));
  later(); refresh(t);
}
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-stadd],[data-stfill],[data-stclear],[data-stshare],[data-stview],[data-stback],[data-stretry],[data-stinvite]'); if (!b) return;
  const d = b.dataset;
  if (d.stadd) { const [t, by] = d.stadd.split('|'), v = S.p[t], half = f().n / 2; set(t, v == null ? (+by > 0 ? Math.ceil(half) : Math.floor(half)) : v + +by); }
  else if (d.stfill) { S.p = { ...fromLast(), ...S.p }; later(); redraw(); }
  else if (d.stclear) { S.p = {}; later(); redraw(); }
  else if (d.stshare) F.share(shareCard());
  else if (d.stback) { S.view = null; redraw(); }
  else if (d.stretry) reload().then(redraw);
  else if (d.stinvite) { const link = `https://fumbull.com/#${PAGE}?join=${d.stinvite}`; await navigator.clipboard?.writeText(link).then(() => { S.msg = 'Invite link copied.'; }, () => { S.msg = link; }); redraw(); }
  else if (d.stview) { try { S.view = await A.api(`standings/view?season=${S.year}&name=${encodeURIComponent(d.stview)}`); } catch (err) { S.msg = err.message; } redraw(); scrollTo(0, 0); }
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.dataset.stset) set(t.dataset.stset, t.value === '' ? null : +t.value);
  else if (t.id === 'st-yr') { flush(); S.year = +t.value; S.view = null; S.msg = ''; reload().then(redraw); }
  else if (t.id === 'st-lg') { S.lg = t.value; F.store.set('acctLg', S.lg); loadBoard().then(redraw); }
});
addEventListener('hashchange', () => { S.view = null; S.msg = ''; if (!here()) { flush(); S.who = null; S.year = 0; } }); // fresh numbers on the next visit
document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });

F.pages.push({ id: PAGE, match: h => h === PAGE, nav: 'play', need, view });
F.search.push(q => /predict|standings|win total|over.?under/.test(q) ? [{ href: `#${PAGE}`, l: 'Predict the standings', s: 'Guess every team\'s record before the season and see who came closest' }] : []);
}
