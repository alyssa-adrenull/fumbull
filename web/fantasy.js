/* Fumbull Fantasy: fantasy.fumbull.com, the Android app (the "fantasy" flavor in android/), and the iPhone Home Screen app.
   It's Fumbull's own league pages (bestball.js, leagues.js) with a home page, a menu, and a look of their own. Only
   web/fantasy-app/index.html loads this file, and appmode.js keeps every other page out (KEEP).
   - Home lists the leagues you're in, with this week's shortcuts.
   - The phone menu follows one league: the one on screen, the last one you opened, or your first. tabbar.js draws it. */
{
const F = window.Fumbull, { esc } = F, A = F.account, R = F.draftRoom;
if (location.hostname === 'fumbull.com') location.replace('https://fantasy.fumbull.com/' + location.hash);
const FULL = 'https://fumbull.com', mine = () => F.myLeagues.full?.leagues || [], best = () => F.myLeagues.best?.leagues || [];
const inSeason = l => l.st === 'done';

/* ---------- the league the menu follows ---------- */
function current() {
  const L = R.S.L, code = /^league-/i.test(F.page()) ? R.code() : '';
  if (code && L?.code === code) { // the league pages come after the draft, and only for people in the league
    if (L.mine == null || !inSeason(L)) return null;
    const c = { code, name: L.name }; if (L.kind === 'full') { F.store.set('flast', c); return c; }
  }
  if (!F.store.get('acct', false)) return null;
  const last = F.store.get('flast', null), all = F.myLeagues.full ? mine().filter(inSeason) : null;
  if (!all) return last;
  return all.find(l => l.code === last?.code) || all.find(l => !l.done) || all[0] || null;
}
const you = () => ['You', [['account', A.signedIn() ? 'Your account' : 'Log in'], ['notifications', 'Notifications'], ['a11y', 'Display settings'], ['install', 'Install the app']]];
const PLAN = ['Get ready', [['draft', 'Draft kit'], ['mockdraft', 'Mock draft'], ['players', 'NFL players'], ['news', 'Player news']]];
const ABOUT = ['Fumbull', [[FULL + '/', 'Stats and scores on Fumbull'], [FULL + '/privacy/', 'Privacy'], [FULL + '/terms/', 'Terms']]];
F.fantasyTabs = () => {
  const c = current(), at = t => `league-${c.code}${t && '-' + t}`;
  if (!c) return { title: 'Fumbull Fantasy', tabs: [['home', 'Home'], ['leagues', 'Leagues', 'trophy'], ['players', 'Players'], ['account', 'Account', 'user']],
    more: [['Leagues', [['leagues', 'Full season'], ['bestball', 'Best ball']]], PLAN, you(), ABOUT] };
  return { title: esc(c.name), tabs: [['home', 'Home'], [at('team'), 'My team', 'team'], [at('sunday'), 'Sunday', 'sunday'], [at('players'), 'Players', 'players']],
    more: [['This league', [['', 'League home'], ['chat', 'League chat'], ['matchups', 'Matchups'], ['trades', 'Trades'], ['schedule', 'Schedule and playoffs'], ['rivals', 'Rivalry week'], ['wrap', 'Season wrap-up'], ['tape', 'Watch the tape'], ['awards', 'Awards'], ['bench', 'Bench of shame'], ['power', 'Power rankings'], ['odds', 'Playoff odds'], ['records', 'Records book'], ['history', 'League history'], ['draft', 'Draft results'], ['grades', 'Draft grades'], ['settings', 'Settings'], ['log', 'Commissioner log']].map(([t, l]) => [at(t), l])],
      you(), ['Leagues', [['leagues', 'Full season'], ['bestball', 'Best ball']]], PLAN, ABOUT] };
};
let was = '';
const follow = () => { const c = current(), k = (c ? c.code + c.name : '') + A.signedIn(); if (k !== was) { was = k; dispatchEvent(new Event('fumbull:tabs')); } };
new MutationObserver(follow).observe(document.getElementById('view'), { childList: true }); // every page change and redraw
addEventListener('fumbull:account', () => { if (!A.signedIn()) F.store.set('flast', null); follow(); });

/* ---------- home ---------- */
const rec = l => `${l.w}-${l.l}${l.t ? `-${l.t}` : ''}`;
function stand(l, full) {
  if (l.turn) return '<b class="fa-now">You\'re on the clock</b>';
  if (!inSeason(l)) return { open: l.day ? `Drafts ${F.leaguePlan.short(l.day)}` : l.off ? 'Offseason, waiting for the draft' : `Waiting to draft, ${l.in} of ${l.size} teams in`, draft: 'Drafting now', paused: 'Draft paused' }[l.st];
  if (!full) return l.rank ? `${F.ord(l.rank)} of ${l.size}, ${l.pts.toFixed(2)} points` : 'Drafted';
  return l.done ? l.champ ? 'Champion 🏆' : `Season over, finished ${F.ord(l.rank)}` : `Week ${l.wk}, ${rec(l)}, ${F.ord(l.rank)} of ${l.size}`;
}
function card(l, full) {
  const to = `#${full ? 'league' : 'bestball'}-${esc(l.code)}`, go = (t, n) => `<a class="btn sm" href="${to}${t}">${n}</a>`;
  return `<div class="card fa-lg${l.turn ? ' fa-turn' : ''}"><h2 data-jnno><a href="${to}">${esc(l.name)}</a></h2><p class="mute small">${full ? 'Full season' : 'Best ball'}, ${l.season}${l.practice ? ' practice' : ''}${l.owner ? '. You run it' : ''}</p>
    <p><b>${esc(l.team)}</b><br>${stand(l, full)}</p>${l.chat ? `<p class="small"><a href="${to}-chat">${l.chat} new ${l.chat === 1 ? 'message' : 'messages'} in the chat</a></p>` : ''}<div class="acts">${!inSeason(l) ? go('', l.st === 'open' ? 'Open league' : 'Go to the draft') : full ? go('', 'League home') + (l.done ? go('-history', 'League history') : go('-team', 'My team') + go('-sunday', 'Sunday screen')) : go('', 'Standings')}</div></div>`;
}
const joinCard = () => `<div class="card"><h2>Join a league</h2><form id="fa-join" class="ac-form" autocomplete="off"><label class="grow">League code or link <input id="fa-code" name="code" maxlength="90" required placeholder="From whoever runs the league" autocapitalize="characters"></label><button class="btn" type="submit">Go</button></form><p class="mute small" id="fa-msg" role="status"></p></div>`;
function home() {
  const gate = A.me === undefined ? F.loadingHTML() : A.gate('It\'s free, there\'s no password, and it\'s the same account you use on fumbull.com.');
  const hero = (h, p) => `<section class="hero ink"><div class="wrap"><h1>${h}</h1><p>${p}</p></div></section>`;
  if (gate) return `${hero('Fantasy football with your friends', 'Draft together, set your lineup every week, and play for the title. Free, with no entry fees.')}<section class="sec"><div class="wrap stack">${gate}
    <div class="card"><h2>What you get</h2><ul><li><b>Two ways to play:</b> a full season with lineups, waivers, and trades, or best ball, where you just draft.</li><li><b>Startabull</b> checks your lineup for byes, injuries, and better choices.</li><li><b>The Sunday screen</b> puts your whole matchup in one place.</li><li><b>New to this?</b> Beginner mode explains everything as you go.</li></ul></div></div></section>`;
  const cards = [...mine().map(l => [l, true]), ...best().map(l => [l, false])], rank = ([l]) => l.turn ? 0 : l.st === 'draft' ? 1 : l.done ? 4 : inSeason(l) ? 2 : 3;
  cards.sort((a, b) => rank(a) - rank(b));
  const down = !F.myLeagues.full && !F.myLeagues.best;
  return `${hero(`Hi, ${esc(A.me.user.name)}`, cards.length ? 'Here\'s where your leagues stand.' : 'Start a league, or join one with a code from a friend.')}<section class="sec"><div class="wrap stack">
    ${down ? F.empty('Your leagues didn\'t load', 'Check your connection and try again.') : cards.length ? `<div class="fa-grid">${cards.map(c => card(...c)).join('')}</div>` : ''}
    <div class="grid2"><div class="card"><h2>Start a league</h2><p>${F.myLeagues.full?.can ? 'Play a full season, or keep it simple with best ball.' : 'Best ball leagues are open to everyone. Full season leagues are still being tested.'}</p><div class="acts">${F.myLeagues.full?.can ? '<a class="btn on" href="#leagues">Full season</a>' : ''}<a class="btn" href="#bestball">Best ball</a></div></div>${joinCard()}</div>
    <div class="card"><h2>Get ready to draft</h2><p>Look over the rankings, or practice against bots.</p><div class="acts"><a class="btn" href="#draft">Draft kit</a><a class="btn" href="#mockdraft">Mock draft</a></div></div></div></section>`;
}
F.pages.unshift({ id: 'home', match: h => h === 'home', nav: 'home', need: () => A.up === false ? null : F.myLeagues.need(), view: home });
document.addEventListener('submit', e => {
  if (e.target.id !== 'fa-join') return;
  e.preventDefault();
  const v = e.target.elements.code.value.trim(), code = (/#(?:league|bestball)-([a-z0-9]{6,12}(?:-co[a-z0-9]{12})?)/i.exec(v) || /^([a-z0-9]{6,12})$/i.exec(v) || [])[1];
  if (code) location.hash = `league-${code.toUpperCase()}`; else document.getElementById('fa-msg').textContent = 'That doesn\'t look like a league code. Ask for the league\'s link.';
});
}
