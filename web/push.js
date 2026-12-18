/* Fumbull phone alerts: Web Push for followed players (injury changes and big games).
   The browser subscribes with the site's public key and sends the server its followed player ids and
   scoring; push/fumbull_push.py on the server sends the alerts. Shown inside the Alerts card on Home. */
{
const F = window.Fumbull, { esc } = F;
const ok = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
const st = { key: undefined, on: !!F.store.get('push', null), busy: false, msg: '' };
const post = (path, body) => fetch('/push/' + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  .then(r => r.ok ? r.json() : r.json().catch(() => ({})).then(j => { throw new Error(j.error || r.status); }));
const b64 = s => { const p = '='.repeat((4 - s.length % 4) % 4), raw = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(raw, c => c.charCodeAt(0)); };
const redraw = () => { if (/^#?(home)?$/.test(location.hash)) F.route(true); };

async function key() {
  if (st.key !== undefined) return st.key;
  try { const r = await fetch('/push/key'); st.key = r.ok ? (await r.json()).key : null; } catch { st.key = null; }
  return st.key;
}
async function reg() { return navigator.serviceWorker.register('/sw.js'); }
async function current() { if (!ok) return null; const r = await navigator.serviceWorker.getRegistration('/'); return r ? r.pushManager.getSubscription() : null; }
// the alert server knows PPR, half, and standard; custom scoring is sent as the closest of those
const payload = sub => ({ sub: sub.toJSON(), players: [...F.follow], digest: !!F.store.get('digest', false), team: F.myTeam?.() || '', fmt: F.fmt === 'custom' ? (F.SCU.rec >= 0.75 ? 'ppr' : F.SCU.rec >= 0.25 ? 'half' : 'std') : F.fmt });

async function turnOn() {
  st.busy = true; st.msg = ''; redraw();
  try {
    const k = await key(); if (!k) throw new Error('Phone alerts aren\'t set up on the server yet.');
    if (await Notification.requestPermission() !== 'granted') throw new Error('Notifications are blocked. Allow them for fumbull.com in your browser settings, then try again.');
    const r = await reg(); await navigator.serviceWorker.ready;
    const sub = await r.pushManager.getSubscription() || await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(k) });
    await post('subscribe', payload(sub));
    F.store.set('push', sub.endpoint); st.on = true; st.msg = 'Phone alerts are on. A welcome alert is on its way.';
  } catch (e) { st.msg = e.message || String(e); }
  st.busy = false; redraw();
}
async function turnOff() {
  st.busy = true; redraw();
  try { const sub = await current(); if (sub) { await post('unsubscribe', { endpoint: sub.endpoint }).catch(() => {}); await sub.unsubscribe(); } } catch {}
  F.store.set('push', null); st.on = false; st.busy = false; st.msg = 'Phone alerts are off.'; redraw();
}
async function test() {
  try { const sub = await current(); if (!sub) throw new Error('Not subscribed in this browser.'); await post('test', { endpoint: sub.endpoint }); st.msg = 'Test alert sent.'; }
  catch (e) { st.msg = 'Couldn\'t send a test: ' + (e.message || e); }
  redraw();
}
// keep the server's copy of the follow list and scoring in step
let t;
const sync = () => { if (!st.on) return; clearTimeout(t); t = setTimeout(async () => { const sub = await current(); if (sub) post('subscribe', payload(sub)).catch(() => {}); else { st.on = false; F.store.set('push', null); } }, 800); };
addEventListener('fumbull:follow', sync);
document.querySelector('#fmt')?.addEventListener('change', sync);
if (st.on) sync(); // also refreshes a subscription the browser renewed

key().then(k => { if (k) redraw(); });
F.slots.alerts = [...(F.slots.alerts || []), () => {
  if (!st.key) return ''; // hidden until the server side is set up (deploy/setup-push.sh)
  let body;
  if (!ok && ios && !standalone) body = `<p class="small">On iPhone and iPad, alerts need Fumbull on your Home Screen: tap Share, then <b>Add to Home Screen</b>, open Fumbull from there and turn them on.</p>`;
  else if (!ok) body = `<p class="small mute">This browser can't show push alerts. Chrome, Edge, Firefox, and Safari can.</p>`;
  else if (st.on) body = `<p class="small">On for this device. You'll get injury changes and big games for your ${F.follow.size} followed player${F.follow.size === 1 ? '' : 's'}.</p>
    <label class="chk"><input type="checkbox" data-digest ${F.store.get('digest', false) ? 'checked' : ''}> Also send a <a href="#digest">weekly digest</a> after Monday night's game</label>
    <div class="acts"><button class="btn sm" data-push="test" ${st.busy ? 'disabled' : ''}>Send a test</button><button class="btn sm" data-push="off" ${st.busy ? 'disabled' : ''}>Turn off</button></div>`;
  else body = `<p class="small">Get a phone or desktop notification when a player you follow changes injury status or has a big game, even with Fumbull closed.</p>
    <div class="acts"><button class="btn sm on" data-push="on" ${st.busy ? 'disabled' : ''}>${st.busy ? 'Turning on…' : '🔔 Turn on phone alerts'}</button></div>`;
  return `<div class="pushbox"><h3>Phone alerts</h3>${body}${st.msg ? `<p class="small mute" role="status">${esc(st.msg)}</p>` : ''}
    <p class="note">Free, no account. The server keeps only this device's push address, your followed players, and scoring.</p></div>`;
}];

document.querySelector('#view').addEventListener('click', e => {
  const b = e.target.closest('[data-push]'); if (!b) return;
  ({ on: turnOn, off: turnOff, test })[b.dataset.push]?.();
});
}
