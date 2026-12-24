/* Fumbull service worker: offline copy of the site, plus phone push alerts (see web/push.js and push/fumbull_push.py).

   Offline: every page, script, style, and data file Fumbull loads is fetched from the network first, so the
   site is always fresh when online, and a copy is kept so it still opens with the last stats seen when the
   phone is offline. Install saves the app shell (the home page and every script it loads) and the core data.
   Live scores, the alert server, and the accounts API (/api/) are never cached. Data copies are trimmed to the most recent ones. */
const SHELL = 'fumbull-shell-v1', DATA = 'fumbull-data-v1', KEEP = [SHELL, DATA], DATA_MAX = 120;
const CORE = ['/', '/app.css', '/more.css', '/manifest.webmanifest', '/icon-192.png', '/logo.webp', '/bull-stamp.svg', '/bull-still.svg', '/fonts/inter-latin.woff2', '/fonts/rubik-latin.woff2', '/favicon-32.png', '/data/meta.json', '/data/teams.json', '/data/players.json', '/data/predictions.json'];

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil((async () => {
    const c = await caches.open(SHELL);
    // the scripts the home page loads, read from the page itself so new add-ons are saved too
    let scripts = [];
    try { const html = await (await fetch('/', { cache: 'no-cache' })).text(); scripts = [...html.matchAll(/<script src="([^"]+)"/g)].map(m => '/' + m[1].replace(/^\//, '')); } catch {}
    await Promise.all([...CORE, ...scripts].map(u => c.add(new Request(u, { cache: 'no-cache' })).catch(() => {})));
  })());
});
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (!KEEP.includes(k)) await caches.delete(k);
  await self.clients.claim();
})()));

const skip = url => url.pathname.startsWith('/push/') || url.pathname.startsWith('/api/') || url.pathname === '/data/live.json' || url.pathname.startsWith('/embed/');
async function trim() {
  const c = await caches.open(DATA), keys = await c.keys();
  for (const k of keys.slice(0, Math.max(0, keys.length - DATA_MAX))) await c.delete(k);
}
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin || skip(url)) return;
  const isData = url.pathname.startsWith('/data/');
  e.respondWith((async () => {
    try {
      const res = await fetch(req);
      if (res.ok && res.type === 'basic') {
        const copy = res.clone(), name = isData ? DATA : SHELL;
        e.waitUntil(caches.open(name).then(c => c.delete(req, { ignoreSearch: true }).then(() => c.put(req, copy))).then(() => isData && trim()).catch(() => {}));
      }
      return res;
    } catch (err) {
      const hit = await caches.match(req, { ignoreSearch: req.mode === 'navigate' });
      if (hit) return hit;
      if (req.mode === 'navigate') { const home = await caches.match('/'); if (home) return home; }
      throw err;
    }
  })());
});

// An alert with the same tag replaces the last one quietly, unless it says to buzz again (renotify).
// The badge is the small status bar icon. Android keeps only its outline, in one color, so it has to be a see-through shape.
self.addEventListener('push', e => {
  let m = {};
  try { m = e.data ? e.data.json() : {}; } catch { m = { body: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(m.title || 'Fumbull', {
    body: m.body || '', tag: m.tag, icon: '/icon-192.png', badge: '/badge-96.png', renotify: !!(m.tag && m.renotify), data: { url: m.url || '/#home' },
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  let url = new URL(e.notification.data?.url || '/#home', self.location.origin);
  // alerts link to fumbull.com, and Fumbull Fantasy opens the same page on its own address
  if (url.hostname === 'fumbull.com') url = new URL(url.pathname + url.search + url.hash, self.location.origin);
  if (url.origin !== self.location.origin) return;
  e.waitUntil((async () => {
    const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const tab = tabs.find(t => new URL(t.url).origin === url.origin);
    if (tab) { await tab.focus(); return tab.navigate(url.href); }
    return self.clients.openWindow(url.href);
  })());
});
