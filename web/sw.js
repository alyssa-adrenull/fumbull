/* Fumbull service worker: shows phone push alerts for followed players (see web/push.js and push/fumbull_push.py).
   It doesn't cache anything, so the site always loads fresh. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('push', e => {
  let m = {};
  try { m = e.data ? e.data.json() : {}; } catch { m = { body: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(m.title || 'Fumbull', {
    body: m.body || '', tag: m.tag, icon: '/icon-192.png', badge: '/favicon-32.png', data: { url: m.url || '/#home' },
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || '/#home', self.location.origin);
  if (url.origin !== self.location.origin) return;
  e.waitUntil((async () => {
    const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const tab = tabs.find(t => new URL(t.url).origin === url.origin);
    if (tab) { await tab.focus(); return tab.navigate(url.href); }
    return self.clients.openWindow(url.href);
  })());
});
