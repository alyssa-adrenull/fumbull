/* Optional Fumbull accounts (#account, #signin, #pickem). Nothing else on the site needs one.
   Sign-in is an emailed one-time link; the session lives in an HttpOnly cookie for /api/ only, so scripts here
   never see it. The server is accounts/fumbull_accounts.py, served at /api/ on fumbull.com.
   - #account: sign in, display name, private leagues (join codes), sign out, delete account.
   - #profile: where the header button goes when you're signed in; opens your own #u-<name> page (profile.js).
   - #signin?t=...: the link from the email. The token goes to the server by POST and is wiped from the address bar.
   - #pickem: pick the winner of every game, locked at kickoff by the server; season and week leaderboards,
     for everyone or one of your leagues. Fumbull's own model pick is shown as a hint.
   - Mini games (minigames.js) post finished daily games to /api/games/ and draw their own leaderboards with F.account.
   - Daily trivia: a finished daily puzzle is sent to the server (trivia.js fires "fumbull:trivia"), and the
     trivia page gets a leaderboard and streak board through F.slots.trivia.
   Until the server is set up (/api/ answers 404), the pages say accounts are coming and nothing else changes. */
{
const F = window.Fumbull, { esc } = F;
const A = { me: undefined, up: undefined, busy: null, msg: '', err: '', sent: '', delAsk: false, pk: null, pkKey: '', pkBusy: null, pkErr: '',
  board: null, boardKey: '', tv: null, tvKey: '', tvBusy: null, verify: null, joinBusy: false };
const ui = { wk: 0, lg: '', tvlg: '' }; // week and board picked on #pickem; board on the trivia page
const LG = F.store.get('acctLg', ''); ui.lg = LG; ui.tvlg = LG;

async function api(path, body) {
  const r = await fetch('/api/' + path, body ? { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : { credentials: 'same-origin', cache: 'no-store' });
  if (r.status === 404 && !body && path === 'me') { A.up = false; return { user: null }; }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.error || `The server answered ${r.status}.`); e.code = r.status; throw e; }
  A.up = true;
  return j;
}
const setMe = j => { A.me = j.user ? j : null; if (!A.me) { MP.picks = {}; MP.at = {}; } F.store.set('acct', !!j.user); hdr(); dispatchEvent(new Event('fumbull:account')); if (A.me && !A.me.leagues.some(l => String(l.id) === ui.lg)) { ui.lg = ''; ui.tvlg = ''; } };
const redraw = () => F.route(true);
// Your pick'em picks for the Games page, by game id. Each week is read when you open it, and again if it's over 5 minutes old.
const MP = { picks: {}, at: {} };
F.myPick = gid => MP.picks[gid];
// for the pick'em reminder (push.js): remembers a week once every game still open has a pick
const markPicks = w => { const id = w?.games[0] && `${w.games[0].gid.slice(0, 4)}-${w.wk}`; if (id && signedIn()) F.store.set('pkDone', w.games.every(g => g.locked || g.mine) ? id : F.store.get('pkDone', '') === id ? '' : F.store.get('pkDone', '')); };
async function myPicksLoad(wk) {
  if (wk > 18 || !F.store.get('acct', false) || Date.now() - (MP.at[wk] || 0) < 3e5) return; // pick'em is regular season only
  MP.at[wk] = Date.now();
  if (A.me === undefined) await loadMe();
  if (!signedIn()) return;
  const w = await api(`pickem/week?wk=${wk}`).catch(() => null); if (!w || !signedIn()) return;
  markPicks(w);
  let changed = false;
  w.games.forEach(g => { const t = g.mine || undefined; if (MP.picks[g.gid] !== t) { MP.picks[g.gid] = t; changed = true; } });
  if (changed && page() === 'games') redraw();
}
// The header's Log in button (static in every page's header) shows your name once you're signed in,
// and opens your profile. Settings are one tap away there; with no display name yet, it opens #account to pick one.
function hdr() {
  const b = document.getElementById('loginbtn'); if (!b) return;
  const u = A.me?.user, l = b.querySelector('.lbl'), t = u ? (u.name || 'Account') : 'Log in';
  if (l) l.textContent = t.length > 14 ? t.slice(0, 13) + '…' : t;
  b.setAttribute('aria-label', u ? u.name ? `Your profile (${u.name})` : 'Your account (signed in)' : 'Log in or create an account');
  b.href = named() ? F.profileHref(u.name) : '#account';
  b.classList.toggle('on', !!u);
}

const { page, hashQ } = F;
// no answer, or Caddy has no /api/ yet: accounts are off
const loadMe = () => A.busy ||= api('me').then(setMe).catch(e => { A.me = null; if (e.code !== 429) A.up = false; }).finally(() => { A.busy = null; });
const signedIn = () => !!A.me?.user;
const named = () => !!A.me?.user?.name;
F.profileHref = name => `#u-${encodeURIComponent(name)}`; // here, not in profile.js, since the header needs it as soon as the server answers
F.account = { get me() { return A.me; }, signedIn, named, api, set: j => setMe(j), get up() { return A.up; }, ensure: () => A.me === undefined ? loadMe() : null, leagueOpts: sel => leagueOpts(sel), who: r => who(r), gate: why => gate(why), get msg() { return A.msg; }, join: () => joinFromLink() }; // minigames.js, profile.js, challenge.js, survivor.js, and standings.js use these
// a leaderboard name links to its profile when that profile is public
const who = r => r.pub ? `<a href="${F.profileHref(r.name)}"><b>${esc(r.name)}</b></a>` : `<b>${esc(r.name)}</b>`;

/* ---------- small pieces ---------- */
const offCard = () => `<div class="card"><h2>Accounts are almost here</h2><p>Sign-in, pick'em, and the trivia and mini game leaderboards switch on as soon as the server side is set up. Everything else on Fumbull works without an account, as always.</p></div>`;
const signInForm = why => `<div class="card ac-card"><h2>Sign in or create an account</h2>
  <p>${why || (F.fantasy ? 'It\'s free, and it\'s the same account you use on fumbull.com.' : 'Optional, free, and only for pick\'em and leaderboards. Every other part of Fumbull works without one.')}</p>
  ${A.sent ? `<p class="ac-ok" role="status"><b>Check your email.</b> We sent a sign-in link to ${esc(A.sent)}. It works once, for 15 minutes. Not there? Look in spam, or send another below.</p>` : ''}
  <form id="ac-email" class="ac-form" autocomplete="on"><label class="grow">Email <input id="ac-em" type="email" name="email" autocomplete="email" inputmode="email" maxlength="254" required placeholder="you@example.com"></label><button class="btn on" type="submit">Email me a link</button></form>
  <p class="mute small" id="ac-msg" aria-live="polite">${esc(A.msg)}</p>
  <p class="note">No password. We email you a one-time link instead, and we only use your address to sign you in. See the <a href="/privacy/#accounts">privacy policy</a>.</p></div>`;
const nameForm = (first) => `<form id="ac-name" class="ac-form" autocomplete="off"><label class="grow">${first ? 'Pick a display name for the leaderboards' : 'Display name'} <input id="ac-nm" maxlength="20" minlength="3" required value="${esc(A.me?.user?.name || '')}" placeholder="3 to 20 characters"></label><button class="btn on" type="submit">${first ? 'Save name' : 'Change name'}</button></form>`;
const needName = () => `<div class="card ac-card"><h2>One more step</h2><p>Pick the name other players will see on the leaderboards. Your email is never shown.</p>${nameForm(true)}<p class="mute small" id="ac-msg" aria-live="polite">${esc(A.msg)}</p></div>`;
const gate = why => A.up === false ? offCard() : !signedIn() ? signInForm(why) : !named() ? needName() : '';
const leagueOpts = sel => `<option value="">Everyone</option>${(A.me?.leagues || []).map(l => `<option value="${l.id}"${String(l.id) === sel ? ' selected' : ''}>${esc(l.name)}</option>`).join('')}`;
const inviteLink = code => `https://fumbull.com/#pickem?join=${code}`;
const tname = id => F.D?.T?.[id]?.name || id;
const pct = (w, l) => w + l ? (w / (w + l) * 100).toFixed(0) + '%' : '–';

/* ---------- #account ---------- */
function accountView() {
  const hero = `<section class="hero ink"><div class="wrap"><h1>Your Fumbull account</h1><p>${F.fantasy ? 'One account for Fumbull Fantasy and fumbull.com. Your leagues, name, and trophies are the same in both.' : 'Optional. Sign in to play pick\'em, get on the daily trivia and mini game leaderboards, and keep your streaks. Everything else works without an account.'}</p></div></section>`;
  if (A.me === undefined) return hero + F.loadingHTML('Checking your account…');
  const g = gate();
  if (g) return `${hero}<section class="sec"><div class="wrap stack">${g}${F.notifCard?.() || ''}</div></section>`;
  const u = A.me.user, L = A.me.leagues;
  const leagues = `<div class="card"><h2>Your leagues</h2>${L.length ? `<div class="card flush scroll"><table><thead><tr><th class="l">League</th><th>Players</th><th class="l">Join code</th><th class="l"></th></tr></thead><tbody>${L.map(l => `<tr><td class="l"><b>${esc(l.name)}</b>${l.owner ? ' <span class="mute small">(yours)</span>' : ''}</td><td>${l.size}</td><td class="l"><code>${esc(l.code)}</code></td>
      <td class="l ac-acts"><button class="btn sm" data-accopy="${esc(l.code)}">Copy invite link</button>${l.owner ? `<button class="btn sm ghost" data-acnewcode="${l.id}" title="Old links and codes stop working">New code</button>` : ''}<button class="btn sm ghost" data-acleave="${l.id}">Leave</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="mute">You\'re not in a league yet. Start one and send friends the invite link, or join one with a code.</p>'}
    <div class="grid2 ac-lg"><form id="ac-create" class="ac-form" autocomplete="off"><label class="grow">Start a league <input id="ac-lgname" maxlength="40" minlength="3" required placeholder="League name"></label><button class="btn on" type="submit">Create</button></form>
    <form id="ac-join" class="ac-form" autocomplete="off"><label class="grow">Join with a code <input id="ac-code" maxlength="12" required placeholder="8 letters and numbers" autocapitalize="characters"></label><button class="btn" type="submit">Join</button></form></div>
    <p class="note">A league is a private leaderboard for pick'em, the survivor pool, predict the standings, the playoff bracket challenge, playoff fantasy, football bingo, the Super Bowl prop sheet, trivia, and the mini games. Everyone in it still plays the same games and puzzles as the whole site.</p></div>`;
  const prof = `<div class="card"><h2>Profile</h2><div class="kv ac-kv"><div><span>Display name</span><b>${esc(u.name)}</b></div><div><span>Email</span><b>${esc(u.email)}</b></div><div><span>Member since</span><b>${new Date(u.since * 1000).toLocaleDateString()}</b></div></div>${nameForm(false)}
    <div class="controls"><a class="btn" href="#pickem">Play pick'em</a><a class="btn" href="#survivor">Survivor pool</a><a class="btn" href="#predict-standings">Predict the standings</a><a class="btn" href="#bracket">Playoff bracket</a><a class="btn" href="#playoff-fantasy">Playoff fantasy</a><a class="btn" href="#trivia">Daily trivia</a><a class="btn" href="#minigames">Mini games</a><a class="btn" href="#bingo">Football bingo</a><a class="btn" href="#squares">Super Bowl squares</a><a class="btn" href="#props">Super Bowl props</a><a class="btn" href="#bestball">Fantasy leagues</a><button class="btn ghost" data-acout="1">Sign out</button></div></div>`;
  const del = `<div class="card"><h2>Delete account</h2><p>Deletes your account, your picks, your survivor pool entry, your standings predictions, your playoff bracket, your playoff fantasy lineups, your bingo cards, your Super Bowl squares and prop sheet, your trivia and mini game results, your league memberships, and your best ball and fantasy league teams right away. Leagues you run pass to another member, squares grids you run pass to another player, and in a best ball or fantasy league that has started drafting, your roster stays without your name.</p>
    ${A.delAsk ? '<div class="controls"><button class="btn on ac-danger" data-acdel="2">Yes, delete everything</button><button class="btn ghost" data-acdel="0">Keep my account</button></div>' : '<button class="btn ghost" data-acdel="1">Delete my account</button>'}</div>`;
  const extra = (F.slots.account || []).map(f => { try { return f(A.me) || ''; } catch (e) { console.error(e); return ''; } }).join('');
  return `${hero}<section class="sec"><div class="wrap stack"><p class="mute small" id="ac-msg" aria-live="polite">${esc(A.msg)}</p>${prof}${F.notifCard?.() || ''}${extra}${F.fantasy ? '' : leagues}${del}</div></section>`;
}

/* ---------- #signin?t=... ---------- */
function signinNeed() {
  const t = hashQ().get('t');
  if (t) {
    history.replaceState(null, '', '#signin'); // the token never stays in the address bar or history
    A.verify = api('auth/verify', { t }).then(j => { setMe(j); A.err = ''; A.sent = ''; }).catch(e => { A.err = e.message; if (e.code === 404) A.up = false; })
      .then(() => { if (signedIn()) { const back = F.store.get('acctBack', ''); F.store.set('acctBack', ''); location.replace('#' + (/^(pickem|survivor|predict-standings|bracket|playoff-fantasy|bingo(-\d{4}-\d{2}-[A-Z]{2,3}-[A-Z]{2,3})?|trivia|squares(-[A-Z0-9]{6,12})?|props|bestball(-[A-Z0-9]{6,12}(-w(eek|\d{1,2}))?)?|leagues|league-[A-Z0-9]{6,12}(-[a-z0-9]+)?|account|minigames(-(cointoss|lineup|rollout|journeyman|boxscore|gridiron|routes|scramble|laundry|nameplate))?|play-(cointoss|lineup|rollout|journeyman|boxscore|gridiron|routes|scramble|laundry|nameplate))(\?join=[A-Z0-9]{4,12})?$/.test(back) ? back : F.fantasy ? 'home' : 'account')); } });
    return A.verify;
  }
  return A.me === undefined ? loadMe() : null;
}
function signinView() {
  const msg = A.err ? `<div class="card ac-card"><h2>That link didn't work</h2><p>${esc(A.err)}</p></div>${signInForm()}` : signedIn() ? '<div class="card"><h2>You\'re signed in</h2><p><a href="#account">Go to your account</a>.</p></div>' : signInForm();
  return `<section class="hero ink"><div class="wrap"><h1>Sign in to ${F.fantasy ? 'Fumbull Fantasy' : 'Fumbull'}</h1></div></section><section class="sec"><div class="wrap stack">${msg}</div></section>`;
}

/* ---------- #pickem ---------- */
const pkKey = () => `${ui.wk || 0}|${ui.lg}`;
function pkLoad(force) {
  const k = pkKey();
  if (!force && A.pk && A.pkKey === k && A.board && A.boardKey === k) return null;
  return A.pkBusy ||= Promise.all([api('pickem/week' + (ui.wk ? `?wk=${ui.wk}` : '')), api(`pickem/board?wk=${ui.wk || ''}${ui.lg ? `&league=${ui.lg}` : ''}`).catch(e => { if (e.code === 403) { ui.lg = ''; F.store.set('acctLg', ''); } throw e; })])
    .then(([w, b]) => { A.pk = w; if (!ui.wk) ui.wk = w.wk; A.pkKey = `${w.wk}|${ui.lg}`; markPicks(w); A.board = b; A.boardKey = A.pkKey; A.pkErr = '';
      if (b.wk !== w.wk) return api(`pickem/board?wk=${w.wk}${ui.lg ? `&league=${ui.lg}` : ''}`).then(b2 => { A.board = b2; }); })
    .catch(e => { A.pkErr = e.message; if (e.code === 404) A.up = false; A.pkKey = k; A.boardKey = k; A.pk ||= null; })
    .finally(() => { A.pkBusy = null; });
}
const JOINS = ['bracket', 'survivor', 'predict-standings', 'playoff-fantasy']; // pages besides pick'em that take ?join= links and join by themselves
async function joinFromLink() {
  const code = (hashQ().get('join') || F.store.get('acctJoin', '') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
  if (!code) return;
  if (!named()) { F.store.set('acctJoin', code); return; }
  F.store.set('acctJoin', ''); A.joinBusy = true;
  try { const j = await api('leagues/join', { code }); setMe(j); const l = j.leagues.find(x => x.code === code); if (l) { ui.lg = String(l.id); F.store.set('acctLg', ui.lg); A.msg = `You're in ${l.name}.`; } }
  catch (e) { A.msg = e.message; }
  A.joinBusy = false; if (hashQ().get('join')) history.replaceState(null, '', JOINS.includes(page()) ? '#' + page() : '#pickem');
  return ui.lg;
}
function pickemNeed() {
  const q = hashQ(), w = +q.get('wk'); if (w && w !== ui.wk) ui.wk = w;
  if (q.get('join')) F.store.set('acctJoin', q.get('join'));
  const waits = [];
  if (A.me === undefined) waits.push(loadMe());
  if (!F.PR) waits.push(F.prLoad());
  if (waits.length) return Promise.all(waits).then(() => joinFromLink()).then(() => pkLoad());
  if (F.store.get('acctJoin', '') && named() && !A.joinBusy) return joinFromLink().then(() => pkLoad(true));
  return A.up === false ? null : pkLoad();
}
function gameCard(g, me) {
  const ko = g.ko ? new Date(g.ko * 1000) : null, open = me && !g.locked && !(ko && ko <= new Date());
  const model = F.pickOf?.(g.gid), split = g.split || {}, tot = Object.values(split).reduce((a, b) => a + b, 0);
  const side = t => {
    const picked = g.mine === t, right = g.win && g.win !== 'TIE' && picked && g.win === t, tie = g.win === 'TIE', wrong = g.win && !tie && picked && g.win !== t;
    const sc = g.hs != null ? (t === g.home ? g.hs : g.as) : null, share = tot ? Math.round((split[t] || 0) / tot * 100) : null;
    return `<button class="pk-team${picked ? ' on' : ''}${right ? ' good' : ''}${wrong ? ' bad' : ''}${tie ? ' tied' : ''}${g.win === t ? ' won' : ''}" ${open ? `data-pkpick="${esc(g.gid)}" data-pkteam="${esc(t)}"` : 'disabled'} aria-pressed="${picked}">
      <b>${esc(t)}</b><span>${esc(tname(t))}</span>${sc != null ? `<em>${sc}</em>` : ''}${share != null ? `<small>${share}% picked</small>` : ''}${picked ? `<i aria-hidden="true">${right ? '✓' : wrong ? '✗' : tie ? '=' : '●'}</i>` : ''}</button>`;
  };
  const status = g.st === 'final' ? 'Final' : g.locked ? (g.st === 'live' ? 'Live, picks locked' : 'Locked') : ko ? `Locks ${F.koTxt({ ko: ko.toISOString() })}` : '';
  return `<div class="card pk-game" data-gid="${esc(g.gid)}"><div class="pk-top"><span class="mute small">${esc(status)}</span>${model?.pick ? `<span class="mute small" title="Fumbull's model pick, from the Picks page">🐂 Model: ${esc(model.pick)}</span>` : ''}</div>
    <div class="pk-teams">${side(g.away)}<span class="pk-at" aria-hidden="true">@</span>${side(g.home)}</div></div>`;
}
function boardTable(rows, week) {
  if (!rows.length) return `<p class="mute">${week ? 'No finished games yet this week.' : 'Nobody has a graded pick yet. Results show once games are final.'}</p>`;
  return `<div class="card flush scroll"><table><thead><tr>${week ? '' : '<th>Rank</th>'}<th class="l">Player</th><th>${week ? 'Week' : 'Season'}</th><th>Win %</th></tr></thead><tbody>${rows.map(r => {
    const w = week ? r.wkw : r.w, l = week ? r.wkl : r.l;
    return `<tr class="${r.me ? 'me' : ''}">${week ? '' : `<td>${r.rank}</td>`}<td class="l">${who(r)}${r.me ? ' <span class="mute small">(you)</span>' : ''}</td><td>${w}-${l}${!week && r.t ? `-${r.t}` : ''}</td><td>${pct(w, l)}</td></tr>`; }).join('')}</tbody></table></div>`;
}
function pickemView() {
  const hero = `<section class="hero ink"><div class="wrap"><a class="crumb" href="#picks">← Fumbull picks</a><h1>Pick'em</h1><p>Pick the winner of every game. Picks lock at kickoff, one point for each right pick, and the leaderboard keeps score all season. Can you beat Fumbull's model?</p></div></section>`;
  if (A.me === undefined || (A.up !== false && !A.pk && !A.pkErr)) return hero + F.loadingHTML();
  if (A.up === false) return `${hero}<section class="sec"><div class="wrap stack">${offCard()}</div></section>`;
  const W = A.pk, B = A.board, me = named();
  if (!W) return `${hero}<section class="sec"><div class="wrap stack"><div class="card"><h2>Pick'em didn't load</h2><p>${esc(A.pkErr)}</p><button class="btn" data-pkretry="1">Try again</button></div></div></section>`;
  const mine = W.games.filter(g => g.mine), right = W.games.filter(g => g.mine && g.win === g.mine).length, graded = W.games.filter(g => g.mine && g.win && g.win !== 'TIE').length;
  const left = W.games.filter(g => !g.locked && !g.mine).length;
  const modelRec = (() => { let w = 0, l = 0; W.games.forEach(g => { const m = F.pickOf?.(g.gid); if (m?.pick && g.win && g.win !== 'TIE') m.pick === g.win ? w++ : l++; }); return w + l ? `${w}-${l}` : ''; })();
  const controls = `<div class="controls"><label class="small">Week <select id="pk-wk">${W.weeks.map(w => `<option value="${w}"${w === W.wk ? ' selected' : ''}>Week ${w}</option>`).join('')}</select></label>
    ${me ? `<label class="small">Leaderboard <select id="pk-lg">${leagueOpts(ui.lg)}</select></label>` : ''}<a class="btn sm" href="#account">${me ? 'Leagues and account' : 'Sign in'}</a></div>`;
  const status = me ? `<div class="kv pk-sum"><div><span>Your week ${W.wk}</span><b>${graded ? `${right}-${graded - right}` : `${mine.length} picked`}</b></div><div><span>Still to pick</span><b>${left}</b></div>${B?.you ? `<div><span>Season</span><b>${B.you.w}-${B.you.l}</b></div><div><span>Rank</span><b>${B.you.rank} of ${B.players}</b></div>` : ''}${modelRec ? `<div><span>Fumbull's model</span><b>${modelRec}</b></div>` : ''}</div>` : '';
  const join = A.msg ? `<p class="mute small" role="status">${esc(A.msg)}</p>` : '';
  const g = me ? '' : gate('Sign in to make picks and join the leaderboard. You can look at the games without an account.');
  const lgName = ui.lg ? A.me.leagues.find(l => String(l.id) === ui.lg)?.name : '';
  const boards = B ? `<div class="grid2"><div><div class="head"><h2>${lgName ? esc(lgName) : 'Season leaderboard'}</h2><span class="mute small">${B.players} player${B.players === 1 ? '' : 's'}</span></div>${boardTable(B.season, false)}${B.you && !B.season.some(r => r.me) ? `<p class="mute small">You: ${B.you.rank}. of ${B.players}, ${B.you.w}-${B.you.l}</p>` : ''}</div>
    <div><div class="head"><h2>Week ${W.wk}</h2></div>${boardTable(B.week, true)}</div></div>` : '';
  return `${hero}<section class="sec"><div class="wrap">${controls}<div class="stack">${join}${g}${status}
    <div class="pk-games">${W.games.map(x => gameCard(x, me)).join('') || F.empty('No games this week', 'Pick another week.')}</div>
    <p class="note">Picks save as you tap and can change until kickoff. Ties score nothing. Results use the final score, live finals first and official numbers once nflverse updates. "% picked" shows after kickoff.</p>
    ${boards}</div></div></section>`;
}

/* ---------- daily trivia ---------- */
const tvKey = () => `${F.triviaDaily?.()?.n || 0}|${ui.tvlg}`;
function tvLoad(force) {
  if (A.up === false || !F.triviaDaily) return null;
  const k = tvKey(); if (!force && A.tv && A.tvKey === k) return null;
  const d = F.triviaDaily();
  return A.tvBusy ||= (async () => {
    try {
      // a daily puzzle finished before signing in (or while offline) still counts, if it's today's
      if (named() && d.done && d.g.length && !F.store.get('tvSent', {})[d.n]) await sendTrivia(d, true);
      A.tv = await api(`trivia/board?n=${d.n}${ui.tvlg ? `&league=${ui.tvlg}` : ''}`); A.tvKey = k;
    } catch (e) { if (e.code === 403) { ui.tvlg = ''; } A.tvKey = k; A.tv = null; }
    A.tvBusy = null;
  })();
}
async function sendTrivia(d, quiet) {
  try {
    await api('trivia/result', { n: d.n, g: d.g });
    const s = F.store.get('tvSent', {}); s[d.n] = 1; for (const k of Object.keys(s)) if (+k < d.n - 7) delete s[k]; F.store.set('tvSent', s);
  } catch (e) { if (!quiet) console.warn('trivia result not saved', e.message); if (e.code === 400) { const s = F.store.get('tvSent', {}); s[d.n] = 1; F.store.set('tvSent', s); } }
}
addEventListener('fumbull:trivia', async e => {
  if (!named()) return;
  await sendTrivia(e.detail);
  A.tvKey = ''; const w = tvLoad(true); if (w) w.then(() => { if (page() === 'trivia') redraw(); });
});
(F.slots.trivia ||= []).push(() => {
  if (A.up === false) return '';
  if (A.me === undefined) { loadMe().then(() => { tvLoad(); return A.tvBusy; }).then(() => page() === 'trivia' && redraw()); return ''; }
  if (!named()) return `<div class="card ac-card"><h2>Leaderboards and streaks</h2><p>${signedIn() ? '<a href="#account">Pick a display name</a>' : `<a href="#account" data-acback="trivia">Sign in</a>`} to put your daily results on the leaderboard and keep your streak across phones and computers. Optional, and the puzzle works the same without it.</p></div>`;
  const w = tvLoad(); if (w) { w.then(() => page() === 'trivia' && redraw()); }
  const T = A.tv, d = F.triviaDaily();
  if (!T) return `<div class="card"><h2>Leaderboards</h2><p class="mute">${A.tvBusy ? 'Loading…' : 'Couldn\'t load the leaderboard just now.'}</p></div>`;
  const sel = A.me.leagues.length ? `<label class="small ac-inline">Board <select id="tv-lg">${leagueOpts(ui.tvlg)}</select></label>` : '';
  const today = d.done ? (T.today.length ? `<div class="card flush scroll"><table><thead><tr><th class="l">Player</th><th>Guesses</th></tr></thead><tbody>${T.today.map(r => `<tr class="${r.me ? 'me' : ''}"><td class="l">${who(r)}</td><td>${r.won ? r.guesses : 'X'}/6</td></tr>`).join('')}</tbody></table></div>` : '<p class="mute">Nobody yet.</p>')
    : `<p class="mute">Finish today's puzzle to see how everyone did. ${T.solvers} of ${T.played} solved it so far.</p>`;
  const st = T.streaks.length ? `<div class="card flush scroll"><table><thead><tr><th class="l">Player</th><th>Streak</th><th>Best</th><th>Wins</th></tr></thead><tbody>${T.streaks.map(r => `<tr class="${r.me ? 'me' : ''}"><td class="l">${who(r)}</td><td>${r.cur}</td><td>${r.best}</td><td>${r.wins}</td></tr>`).join('')}</tbody></table></div>` : '<p class="mute">No streaks yet.</p>';
  const you = T.you ? `<p class="small">You: ${T.you.cur} in a row (best ${T.you.best}), ${T.you.wins} of ${T.you.played} solved since you signed in.</p>` : '';
  return `<div class="card"><div class="head"><h2>Leaderboards, puzzle #${T.n}</h2>${sel}</div>${you}<div class="grid2"><div><h3>Today</h3>${today}</div><div><h3>Streaks</h3>${st}</div></div>
    <p class="note">Ranked by fewest guesses, then who finished first. Streaks count days in a row solved, from results saved while signed in.</p></div>`;
});

/* ---------- events ---------- */
addEventListener('hashchange', () => { A.msg = ''; A.delAsk = false; });
document.addEventListener('submit', async e => {
  const id = e.target.id; if (!/^ac-(email|name|create|join)$/.test(id)) return;
  e.preventDefault();
  const v = s => document.getElementById(s)?.value.trim() || '';
  const say = t => { A.msg = t; const m = document.getElementById('ac-msg'); if (m) m.textContent = t; };
  const btn = e.target.querySelector('button'); if (btn) btn.disabled = true;
  try {
    if (id === 'ac-email') {
      const em = v('ac-em'); say('Sending…');
      const back = page() === 'signin' ? '' : location.hash.slice(1); if (back && back !== 'account') F.store.set('acctBack', back);
      await api('auth/start', { email: em }); A.sent = em; say('');
    } else if (id === 'ac-name') { setMe(await api('me/name', { name: v('ac-nm') })); say('Saved.'); if (F.store.get('acctJoin', '') && !JOINS.includes(page())) { location.hash = 'pickem'; return; } }
    else if (id === 'ac-create') { setMe(await api('leagues/create', { name: v('ac-lgname') })); say('League created. Copy its invite link and send it to friends.'); }
    else if (id === 'ac-join') { setMe(await api('leagues/join', { code: v('ac-code') })); say('You\'re in.'); }
  } catch (err) { say(err.message === 'Failed to fetch' ? 'Couldn\'t reach Fumbull. Check your connection and try again.' : err.message); if (btn) btn.disabled = false; return; }
  A.pk = null; A.board = null; A.tv = null; redraw();
});
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-acout],[data-acdel],[data-accopy],[data-acleave],[data-acnewcode],[data-pkpick],[data-pkretry],[data-acback]'); if (!b) return;
  const d = b.dataset;
  if (d.acback) { F.store.set('acctBack', d.acback); return; } // a link: let it go to #account
  try {
    if (d.pkpick) {
      const g = A.pk?.games.find(x => x.gid === d.pkpick); if (!g) return;
      const team = g.mine === d.pkteam ? '' : d.pkteam, was = g.mine; g.mine = team || null; redraw(); // tap again to clear
      try { await api('pickem/pick', { gid: g.gid, team }); } catch (err) { g.mine = was; A.msg = err.message; if (err.code === 409) A.pk = null; redraw(); return; }
      MP.picks[g.gid] = team || undefined; markPicks(A.pk); A.msg = ''; return;
    }
    if (d.pkretry) { A.pk = null; A.pkErr = ''; A.pkKey = ''; redraw(); return; }
    if (d.accopy) { const link = inviteLink(d.accopy), txt = `Join my Fumbull pick'em league: ${link}`; if (navigator.share) navigator.share({ title: 'Fumbull pick\'em', text: txt }).catch(() => {}); else A.msg = await F.copy(link, 'Invite link copied.'); redraw(); return; }
    if (d.acout) { await api('auth/signout', {}).catch(() => {}); setMe({ user: null }); A.msg = 'Signed out.'; A.pk = null; A.board = null; A.tv = null; }
    else if (d.acdel === '1') A.delAsk = true;
    else if (d.acdel === '0') A.delAsk = false;
    else if (d.acdel === '2') { await api('me/delete', { confirm: true }); setMe({ user: null }); A.delAsk = false; A.msg = 'Your account and everything it saved are deleted.'; A.pk = null; A.board = null; A.tv = null; }
    else if (d.acleave) { setMe(await api('leagues/leave', { id: +d.acleave })); A.msg = 'You left the league.'; }
    else if (d.acnewcode) { setMe(await api('leagues/code', { id: +d.acnewcode })); A.msg = 'New code made. The old code and links no longer work.'; }
  } catch (err) { A.msg = err.message; }
  redraw();
});
document.addEventListener('change', e => {
  if (e.target.id === 'pk-wk') { ui.wk = +e.target.value; history.replaceState(null, '', `#pickem?wk=${ui.wk}`); const w = pkLoad(); w ? w.then(redraw) : redraw(); }
  else if (e.target.id === 'pk-lg') { ui.lg = e.target.value; F.store.set('acctLg', ui.lg); const w = pkLoad(); w ? w.then(redraw) : redraw(); }
  else if (e.target.id === 'tv-lg') { ui.tvlg = e.target.value; const w = tvLoad(); w ? w.then(redraw) : redraw(); }
});

if (F.store.get('acct', false)) { document.getElementById('loginbtn')?.setAttribute('href', '#profile'); loadMe(); } // signed in before: put your name on the header button
F.pages.push({ id: 'account', match: h => h === 'account', nav: '', need: () => A.me === undefined ? loadMe() : null, view: accountView });
// #profile only forwards: to your own profile (which only you can see while it's private), or to #account if you're signed out or have no name yet
F.pages.push({ id: 'profile-own', match: h => h === 'profile', nav: '', need: () => {
  if (A.me === undefined) return loadMe();
  location.replace(named() ? F.profileHref(A.me.user.name) : '#account');
  return new Promise(() => {}); // the new address draws the page
}, view: () => '' });
F.pages.push({ id: 'signin', match: h => h === 'signin', nav: '', need: signinNeed, view: signinView });
// a card at the top of the Games page so pick'em is easy to find (signed in or not)
(F.slots.gamesTop ||= []).push(wk => { myPicksLoad(wk); return `<a class="card tv-home" href="#pickem"><b>🏆 Pick'em</b><span>Pick the winner of every week ${wk} game. Free, with a season leaderboard and private leagues for friends.</span><span class="tv-go">${signedIn() ? 'Make your picks' : 'Play'}</span></a>`; });
F.pages.push({ id: 'pickem', match: h => h === 'pickem', nav: 'play', need: pickemNeed, view: pickemView });
F.search.push(q => [
  ...(/pick.?em|pickem|contest|leaderboard|tipping|confidence/.test(q) ? [{ href: '#pickem', l: 'Pick\'em', s: 'Pick every winner, leaderboards and private leagues' }] : []),
  ...(/account|sign ?in|log ?in|login|profile|league code|join/.test(q) ? [{ href: '#account', l: 'Your account', s: 'Optional sign-in for pick\'em, trivia, and mini game leaderboards' }] : [])
]);
}
