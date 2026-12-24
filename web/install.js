/* Install Fumbull as an app (#install): home screen icon, its own window, and an offline copy (web/sw.js).
   Chrome, Edge, and Android offer a one-tap install through the beforeinstallprompt event; iPhone and iPad
   use Share > Add to Home Screen, so those get short steps instead. Also shows an "offline" strip while
   the phone has no connection, so old numbers aren't mistaken for fresh ones. */
{
const F = window.Fumbull;
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const android = /Android/.test(navigator.userAgent);
const NAME = F.fantasy ? 'Fumbull Fantasy' : 'Fumbull';
let prompt = null, done = false;

if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
addEventListener('beforeinstallprompt', e => { e.preventDefault(); prompt = e; redraw(); });
addEventListener('appinstalled', () => { prompt = null; done = true; F.store.set('installed', true); redraw(); });
const redraw = () => { if (/^#(install|home)?$/.test(location.hash) || !location.hash) F.route(true); };

async function install() {
  if (!prompt) { location.hash = '#install'; return; }
  prompt.prompt();
  const { outcome } = await prompt.userChoice.catch(() => ({}));
  prompt = null; if (outcome === 'accepted') { done = true; F.store.set('installed', true); }
  redraw();
}
const btn = (cls = '') => `<button class="btn ${cls}" data-install><span class="bi" aria-hidden="true">📲</span>Install ${NAME}</button>`;

function steps() {
  if (standalone()) return `<p><b>You're using the app.</b> ${NAME} is on your home screen and keeps an offline copy of what you've looked at.</p>`;
  if (done) return `<p><b>Installed.</b> Open ${NAME} from your home screen or app list.</p>`;
  if (prompt) return `<p>Your browser can install ${NAME} in one tap.</p><p class="mt">${btn('on')}</p>`;
  if (ios) return `<ol class="inst"><li>Open ${location.host} in <b>Safari</b>.</li><li>Tap the <b>Share</b> button (the square with an arrow).</li><li>Scroll down and tap <b>Add to Home Screen</b>, then <b>Add</b>.</li></ol><p class="small mute">Phone alerts on iPhone and iPad also need ${NAME} opened from the Home Screen.</p>`;
  if (android) return `<ol class="inst"><li>Open ${location.host} in <b>Chrome</b>.</li><li>Tap the <b>⋮</b> menu.</li><li>Tap <b>Install app</b> (or <b>Add to Home screen</b>).</li></ol>`;
  return `<ol class="inst"><li><b>Chrome or Edge:</b> click the install icon at the right end of the address bar, or open the menu and choose <b>Install ${NAME}</b> (Edge: <b>Apps &gt; Install this site as an app</b>).</li><li><b>Safari on a Mac:</b> <b>File &gt; Add to Dock</b>.</li><li><b>Firefox:</b> it doesn't install sites as apps yet, but bookmarks and the offline copy still work.</li></ol>`;
}
function view() {
  if (F.fantasy) return `<section class="hero ink"><div class="wrap"><h1>Install Fumbull Fantasy</h1><p>Put your leagues on your home screen like any other app, with their own icon and window. Free, with no app store.</p></div></section><section class="sec"><div class="wrap"><div class="card"><h2>How to install</h2>${steps()}</div></div></section>`;
  return `<section class="hero ink"><div class="wrap"><h1>Install Fumbull</h1><p>Put Fumbull on your home screen like any other app: its own icon and window, no app store, nothing to pay, and it still opens when you lose signal at the stadium.</p></div></section>
  <section class="sec"><div class="wrap grid2">
    <div class="card"><h2>How to install</h2>${steps()}</div>
    <div class="card"><h2>What you get</h2><ul class="inst">
      <li><b>Home screen icon</b> that opens straight into Fumbull, full screen.</li>
      <li><b>Works offline.</b> Pages and stats you've opened are saved on your device, so they load with no connection. When you're back online everything refreshes on its own.</li>
      <li><b>Phone alerts and a weekly digest</b> for players you follow (turn them on in the Alerts card on <a href="#home">Home</a>; iPhone needs the installed app for these).</li>
      <li><b>Shortcuts:</b> press and hold the icon to jump to Games, the Fantasy hub, your digest, or the clinch tracker.</li></ul>
      <p class="note">The offline copy stays in your browser's storage on this device. Clearing site data removes it. Live scores always need a connection.</p></div>
  </div></section>`;
}

// a small, dismissible nudge on Home when the browser offers install
(F.slots.home ||= []).push(() => {
  if (standalone() || done || !prompt || F.store.get('installHide', false)) return '';
  return `<div class="card inst-nudge"><div><b>Get the ${NAME} app</b><p class="small mute">Home screen icon, offline stats, and phone alerts. Free, no app store.</p></div><div class="acts">${btn('on sm')}<button class="btn sm" data-install-hide>Not now</button></div></div>`;
});

document.addEventListener('click', e => {
  if (e.target.closest('[data-install]')) { e.preventDefault(); install(); }
  else if (e.target.closest('[data-install-hide]')) { F.store.set('installHide', true); F.route(true); }
});

// offline strip
const strip = document.createElement('div');
strip.className = 'offline'; strip.setAttribute('role', 'status'); strip.hidden = navigator.onLine;
strip.textContent = 'You\'re offline. Showing the stats saved on this device.';
document.body.append(strip);
addEventListener('offline', () => { strip.hidden = false; });
addEventListener('online', () => { strip.hidden = true; });

F.pages.push({ id: 'install', match: h => h === 'install', nav: 'home', view });
F.search.push(q => /install|app|home screen|offline|download app/.test(q) ? [{ href: '#install', l: 'Install Fumbull', s: 'Home screen app that works offline' }] : []);
}
