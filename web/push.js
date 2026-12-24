/* Fumbull notifications (#notifications): Web Push, with a switch for each kind of alert.
   The browser subscribes with the site's public key and sends the server its followed player ids, My teams, scoring,
   and switches (fumbull.alertKinds, and fumbull.digest for the weekly digest); push/fumbull_push.py on the server
   sends the alerts. Home's Alerts card and the account page link here. A new kind goes in GROUPS here and KINDS there. */
{
const F = window.Fumbull, { esc } = F;
const ok = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
// [group, heading, [[kind, name, what it sends]]]
const ALL = [
  ['players', 'Players you follow', [
    ['inj', 'Injury changes', 'A new game status, a missed practice, or a return to health.'],
    ['big', 'Big games', 'Well above their average, during the game or after it.'],
    ['news', 'Player news', 'Depth chart and roster moves, after the morning update.']]],
  ['team', 'Your NFL team', [
    ['ko', 'Kickoff reminder', 'About 15 minutes before each game.'],
    ['score', 'Every score', 'Touchdowns, field goals, and safeties, by either team.'],
    ['final', 'Final score', 'When the game ends.']]],
  ['college', 'Your college team', [
    ['cko', 'Kickoff reminder', 'About 15 minutes before each game.'],
    ['cfinal', 'Final score', 'When the game ends.']]],
  ['drafts', 'Your fantasy leagues', [
    ['turn', 'Your turn to pick', 'In a best ball or fantasy league draft, when you\'re on the clock and don\'t have the draft open.'],
    ['lineup', 'Unstartabull lineup', 'Up to two hours before kickoff, if a starter is out or on a bye, or a spot is empty. Also if the commissioner corrects your score from a past week.'],
    ['matchup', 'Close matchup', 'When your week is coming down to the last few players.'],
    ['trade', 'Trades', 'A new offer, an answer to yours, and when a trade goes through or gets blocked.'],
    ['waiver', 'Waiver results', 'Who you got and who you missed. Results from overnight wait until 8 AM ET.'],
    ['chat', 'League chat', 'New messages and the Bull\'s weekly recap. One alert per league until you read them.'],
    ['draftday', 'Draft day', 'Times to vote on, reminders before your league drafts, and when a co-manager joins your team.'],
    ['watch', 'Watchlist', 'When a player on a league\'s watchlist gets a worse injury status, or a team drops them.']]],
  ['league', 'Around the NFL', [
    ['close', 'Close finishes', 'Any game within one score in the last five minutes.'],
    ['scorigami', 'Scorigami', 'A final score that has never happened before.']]],
  ['you', 'Games and digest', [
    ['pickem', 'Pick\'em reminder', 'Three hours before the week\'s first game, unless you\'ve made all your picks on this device.'],
    ['daily', 'Daily game reminder', 'At 6 PM ET, unless you\'ve finished daily trivia or a mini game on this device.'],
    ['digest', 'Weekly digest', 'How your players and team did, after Monday night\'s game.']]],
];
const GROUPS = F.fantasy ? ALL.filter(g => g[0] === 'drafts' || g[0] === 'players').reverse() : F.inApp ? ALL.filter(g => g[0] !== 'drafts') : ALL; // Fumbull Fantasy: only what helps with a league. The Fumbull app: no leagues, since they're in Fumbull Fantasy
const DEF = { inj: true, big: true, turn: true, lineup: true, matchup: true, trade: true, waiver: true, chat: true, draftday: true, watch: true }; // injuries and big games came before the page existed, and leagues are ones you joined; everything else starts off
const isOn = k => k === 'digest' ? !!F.store.get('digest', false) : F.store.get('alertKinds', {})[k] ?? DEF[k] ?? false;
const st = { kinds: [], key: undefined, on: !!F.store.get('push', null), busy: false, msg: '' };
const post = (path, body) => fetch('/push/' + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  .then(r => r.ok ? r.json() : r.json().catch(() => ({})).then(j => { throw new Error(j.error || r.status); }));
const b64 = s => { const p = '='.repeat((4 - s.length % 4) % 4), raw = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(raw, c => c.charCodeAt(0)); };
const redraw = () => { if (/^#?(home|notifications)?$/.test(location.hash)) F.route(true); };
const say = t => { st.msg = t; const m = document.getElementById('nt-msg'); if (m) m.textContent = t; };

async function key() {
  if (st.key !== undefined) return st.key;
  try { const r = await fetch('/push/key'); const j = r.ok ? await r.json() : {}; st.key = j.key || null; st.kinds = j.kinds || ['inj', 'big']; } catch { st.key = null; }
  return st.key;
}
async function reg() { return navigator.serviceWorker.register('/sw.js'); }
async function current() { if (!ok) return null; const r = await navigator.serviceWorker.getRegistration('/'); return r ? r.pushManager.getSubscription() : null; }
// Marks that make a reminder pointless: "p2026-17" once this week's picks are in (account.js), "d8" once a daily game is finished.
function doneMarks() {
  const n = Math.floor((new Date().setHours(12, 0, 0, 0) - new Date(2026, 11, 17, 12)) / 864e5 + 1.5), pk = F.store.get('pkDone', ''); // the puzzle number, as in minigames.js
  const played = F.triviaDaily?.().done || Object.values(F.store.get('mg', {})).some(g => g?.s?.[n]?.done);
  return [...(pk ? ['p' + pk] : []), ...(played ? ['d' + n] : [])];
}
const allKinds = () => GROUPS.flatMap(g => g[2].map(k => k[0])).filter(k => k !== 'digest');
// the alert server knows PPR, half, and standard; custom scoring is sent as the closest of those
const payload = sub => ({ sub: sub.toJSON(), kinds: allKinds().filter(isOn), app: !!F.inApp, cfteam: +F.store.get('cfmyteam', 0) || 0, done: doneMarks(), players: [...F.follow], digest: !!F.store.get('digest', false), team: F.myTeam?.() || '', fmt: F.fmt === 'custom' ? (F.SCU.rec >= 0.75 ? 'ppr' : F.SCU.rec >= 0.25 ? 'half' : 'std') : F.fmt });

// Alerts about your own leagues need to know whose device this is: tell the accounts server while you're signed in.
// Signing out unlinks it there.
let linked = '';
async function link(sub) {
  const A = F.account; if (!A) return;
  try {
    if (F.store.get('acct', false)) await A.ensure();
    if (!A.signedIn()) { linked = ''; return; }
    sub ||= await current(); const id = sub && `${A.me.user.id} ${sub.endpoint}`;
    if (!id || id === linked) return;
    await A.api('me/device', { endpoint: sub.endpoint }); linked = id;
  } catch { /* tried again on the next visit */ }
}
addEventListener('fumbull:account', () => { if (st.on) link(); if (location.hash === '#notifications') redraw(); });

async function turnOn() {
  st.busy = true; st.msg = ''; redraw();
  try {
    const k = await key(); if (!k) throw new Error('Notifications aren\'t set up on the server yet.');
    if (await Notification.requestPermission() !== 'granted') throw new Error(`Notifications are blocked. Allow them for ${location.hostname} in your browser settings, then try again.`);
    const r = await reg(); await navigator.serviceWorker.ready;
    const sub = await r.pushManager.getSubscription() || await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(k) });
    await post('subscribe', payload(sub));
    F.store.set('push', sub.endpoint); st.on = true; link(sub); st.msg = 'Notifications are on. A welcome alert is on its way.';
  } catch (e) { st.msg = e.message || String(e); }
  st.busy = false; redraw();
}
async function turnOff() {
  st.busy = true; redraw();
  try { const sub = await current(); if (sub) { if (F.account?.signedIn()) await F.account.api('me/device', { endpoint: sub.endpoint, off: true }).catch(() => {}); linked = ''; await post('unsubscribe', { endpoint: sub.endpoint }).catch(() => {}); await sub.unsubscribe(); } } catch {}
  F.store.set('push', null); st.on = false; st.busy = false; st.msg = 'Notifications are off for this device.'; redraw();
}
async function test() {
  try { const sub = await current(); if (!sub) throw new Error('Not subscribed in this browser.'); await post('test', { endpoint: sub.endpoint }); st.msg = 'Test alert sent.'; }
  catch (e) { st.msg = 'Couldn\'t send a test: ' + (e.message || e); }
  redraw();
}
// keep the server's copy of the follow list and scoring in step
let t, sentMarks = '';
const sync = () => {
  if (!st.on) return;
  clearTimeout(t);
  t = setTimeout(async () => {
    try {
      const sub = await current();
      if (!sub) { st.on = false; F.store.set('push', null); redraw(); return; }
      const p = payload(sub); await post('subscribe', p); sentMarks = p.done.join(); link(sub);
      if (st.msg === 'Saving…') say('Saved.');
    } catch { if (st.msg === 'Saving…') say('Couldn\'t save that just now. Check your connection, then tap the switch again.'); }
  }, 800);
};
// picks made or a daily game finished since the last sync
const recheck = () => { if (st.on && doneMarks().join() !== sentMarks) sync(); };
addEventListener('hashchange', recheck);
document.addEventListener('visibilitychange', recheck);
addEventListener('fumbull:follow', sync);
document.querySelector('#fmt')?.addEventListener('change', sync);
if (st.on) sync(); // also refreshes a subscription the browser renewed

key().then(k => { if (k) redraw(); });

const howTo = () => !ok && ios && !standalone ? '<p>On iPhone and iPad, notifications need this app on your Home Screen: tap Share, then <b>Add to Home Screen</b>, open it from there, and turn them on.</p>'
  : !ok ? '<p class="mute">This browser can\'t show notifications. Chrome, Edge, Firefox, and Safari can.</p>' : '';
const buttons = () => st.on ? `<div class="acts"><button class="btn sm" data-push="test" ${st.busy ? 'disabled' : ''}>Send a test</button><button class="btn sm" data-push="off" ${st.busy ? 'disabled' : ''}>Turn all off</button></div>`
  : `<div class="acts"><button class="btn on" data-push="on" ${st.busy ? 'disabled' : ''}>${st.busy ? 'Turning on…' : '🔔 Turn on notifications'}</button></div>`;
const status = () => `<p class="small mute" id="nt-msg" role="status">${esc(st.msg)}</p>`;

// Home's Alerts card: a short version that leads to the page
F.slots.alerts = [...(F.slots.alerts || []), () => {
  if (!st.key) return ''; // hidden until the server side is set up (deploy/setup-push.sh)
  const body = howTo() || (st.on ? '<p class="small">On for this device.</p>' : '<p class="small">Get a phone or desktop notification for injuries, big games, kickoffs, scores, and more, even with Fumbull closed.</p>');
  return `<div class="pushbox"><h3>Notifications</h3>${body}<div class="acts"><a class="btn sm${st.on ? '' : ' on'}" href="#notifications">${st.on ? 'Choose your notifications' : '🔔 Set up notifications'}</a></div></div>`;
}];

/* ---------- #notifications ---------- */
let CT = null; // college teams for the picker, loaded with the page
const row = k => {
  const [id, name, txt] = k, ready = id === 'digest' || st.kinds.includes(id);
  return `<label class="nt-row"><span><b>${name}</b><small>${txt}${ready ? '' : ' Coming soon.'}</small></span><input type="checkbox" role="switch" data-kind="${id}" ${isOn(id) && ready ? 'checked' : ''} ${ready ? '' : 'disabled'}></label>`;
};
function view() {
  const hero = '<section class="hero ink"><div class="wrap"><a class="crumb" href="#account">← Account and settings</a><h1>Notifications</h1><p>Choose what ' + (F.fantasy ? 'Fumbull Fantasy' : 'Fumbull') + ' sends to this device. Free' + (F.inApp && !F.fantasy ? ', with no account needed' : ', and only league alerts need an account') + '.</p></div></section>';
  if (!st.key) return `${hero}<section class="sec"><div class="wrap"><div class="card"><h2>Notifications can't be reached right now</h2><p>Check your connection and try again in a few minutes.</p></div></div></section>`;
  const my = F.myTeam?.() || '', cf = +F.store.get('cfmyteam', 0) || 0, n = F.follow.size, app = F.inApp;
  const byName = (a, b) => a.name.localeCompare(b.name);
  const nfl = `<label class="small nt-pick">NFL team <select data-ntteam><option value="">Pick a team</option>${F.D.teams.slice().sort(byName).map(t => `<option value="${esc(t.id)}"${t.id === my ? ' selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>`;
  const col = `<label class="small nt-pick">College team <select data-ntcf><option value="0">Pick a team</option>${(CT || []).map(t => `<option value="${+t.id}"${+t.id === cf ? ' selected' : ''}>${esc(t.school)}</option>`).join('')}</select></label>`;
  const intro = {
    players: `<p class="small mute">${n ? `You follow ${n} player${n === 1 ? '' : 's'}.` : 'You don\'t follow anyone yet. Tap ☆ Follow on any player page.'} <a href="#players">Find players</a></p>`,
    team: nfl, college: col, league: '', drafts: F.account?.signedIn() ? '' : '<p class="small mute"><a href="#account">Sign in</a> on this device to get these.</p>', you: '',
  };
  const cards = GROUPS.map(([g, title, ks]) => `<div class="card nt-card"><h2>${title}</h2>${intro[g]}${ks.filter(k => !(app && k[0] === 'cfinal')).map(row).join('')}</div>`).join('');
  return `${hero}<section class="sec"><div class="wrap stack"><div class="card"><h2>${st.on ? 'On for this device' : 'Off for this device'}</h2>${howTo() || `<p>${st.on ? 'Switches save as you tap them.' : 'Turn notifications on first. You can set the switches before or after.'}</p>${buttons()}`}${status()}</div>
    ${cards}
    <p class="note">Game alerts are checked every minute, so they can run a little behind the broadcast. The server keeps this device's push address, the players you follow, your teams, your scoring, which switches are on, and whether you've made this week's picks and finished a game today. It doesn't keep your name or email with them. If you're signed in, your account keeps the push address too, for league alerts. See the <a href="/privacy/#phone-alerts">privacy policy</a>.</p></div></section>`;
}
F.pages.push({ id: 'notifications', match: h => h === 'notifications', nav: '', view,
  need: () => !F.account && document.readyState === 'loading' ? new Promise(r => addEventListener('DOMContentLoaded', r, { once: true })) // account.js comes later in the page: asking again right away would never let it load
    : st.key === undefined || !CT || F.account?.me === undefined ? Promise.all([key(), F.account?.ensure(), CT || F.getJSON('cfb/teams.json').then(d => { CT = (d || []).slice().sort((a, b) => a.school.localeCompare(b.school)); }, () => { CT = []; })]) : null });
F.search.push(q => /notif|alert|push|remind/.test(q) ? [{ href: '#notifications', l: 'Notifications', s: 'Choose alerts for players, your teams, close games, and more' }] : []);
// For the draft room and league pages: 'on' when this device gets "your turn" alerts, or another kind, 'off' when it could, and '' when it can't
F.turnAlerts = (kind = 'turn') => !st.key || !st.kinds.includes(kind) || !ok && !ios ? '' : st.on && isOn(kind) ? 'on' : 'off';
F.notifCard = () => '<div class="card"><h2>Notifications</h2><p>Choose which alerts this device gets: ' + (F.fantasy ? 'your turn in a draft, trades, waivers, lineup warnings, league chat, injuries, and more' : F.inApp ? 'injuries, big games, kickoffs, scores, and more' : 'injuries, big games, kickoffs, scores, your fantasy leagues, and more') + '.</p><a class="btn" href="#notifications">Notification settings</a></div>';

document.querySelector('#view').addEventListener('click', e => {
  const b = e.target.closest('[data-push]'); if (!b) return;
  ({ on: turnOn, off: turnOff, test })[b.dataset.push]?.();
});
document.querySelector('#view').addEventListener('change', e => {
  const d = e.target.dataset;
  if (d.kind) {
    if (d.kind === 'digest') F.store.set('digest', e.target.checked);
    else F.store.set('alertKinds', { ...F.store.get('alertKinds', {}), [d.kind]: e.target.checked });
    say(st.on ? 'Saving…' : 'Saved. Turn on notifications above to start getting them.'); sync();
  } else if (d.ntteam != null) F.setMyTeam(e.target.value); // tells sync itself, through fumbull:follow
  else if (d.ntcf != null) { F.store.set('cfmyteam', +e.target.value || 0); sync(); }
});
}
