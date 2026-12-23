/* Header behaviour for the pre-rendered pages (players, teams, privacy): theme toggle and nav centring.
   Mirrors setTheme in app.js and uses the same localStorage key, so the choice carries across. */
(() => {
  const ICON = {
    auto: '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/>',
    light: '<circle cx="12" cy="12" r="4.5" fill="currentColor"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    dark: '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z" fill="currentColor"/>'
  };
  const TXT = { auto: 'match system', light: 'light', dark: 'dark' };
  const get = () => { try { return JSON.parse(localStorage.getItem('fumbull.theme')) || 'auto'; } catch { return 'auto'; } };
  function set(t) {
    if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t; else { delete document.documentElement.dataset.theme; t = 'auto'; }
    try { localStorage.setItem('fumbull.theme', JSON.stringify(t === 'auto' ? null : t)); } catch {}
    const b = document.getElementById('theme'); if (!b) return;
    const next = { auto: 'light', light: 'dark', dark: 'auto' }[t];
    b.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">${ICON[t]}</svg>`;
    b.setAttribute('aria-label', `Colour theme: ${TXT[t]}. Switch to ${TXT[next]}`);
    b.title = `Theme: ${TXT[t]}`; b.dataset.next = next;
  }
  set(get());
  document.getElementById('theme')?.addEventListener('click', e => set(e.currentTarget.dataset.next));
  const nv = document.querySelector('.nav'), on = nv?.querySelector('a.on');
  if (nv && on && nv.scrollWidth > nv.clientWidth) nv.scrollLeft = on.offsetLeft - (nv.clientWidth - on.offsetWidth) / 2;
  try { if (JSON.parse(localStorage.getItem('fumbull.acct'))) document.getElementById('loginbtn')?.setAttribute('href', '/#profile'); } catch {} // signed in: your profile (account.js)
  const sb = document.getElementById('sbtn'); // phones: the search box opens from the icon, like in the app
  sb?.addEventListener('click', () => { const open = document.body.classList.toggle('sopen'); sb.setAttribute('aria-expanded', open); if (open) document.getElementById('search')?.focus(); });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {}); // offline copy (web/sw.js)
  if (!window.FumbullPrefs) { const sc = document.createElement('script'); sc.src = '/prefs.js'; document.head.append(sc); } // display settings, for pages built before it was in their <head>
  for (const src of ['/league.js', '/tabbar.js', '/keys.js', '/pins.js', '/mobile.js']) { const sc = document.createElement('script'); sc.src = src; sc.async = false; document.body.append(sc); } // NFL/College switch, phone bottom menu, keyboard shortcuts, pinned pages, long tables on phones
  // kickoff times on the schedule and game pages are printed in Eastern time; show the reader's own zone instead
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (tz && tz !== 'America/New_York') for (const t of document.querySelectorAll('time.ko[datetime]')) {
    const d = new Date(t.getAttribute('datetime')); if (isNaN(d)) continue;
    const tm = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
    t.textContent = t.dataset.f === 'dt' ? d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) + ', ' + tm : tm;
  }
  const bl = document.getElementById('built'); // footer data line, same wording as builtLine in app.js
  if (bl) fetch('/data/meta.json').then(r => r.json()).then(m => {
    const wk = m.nextWeek && m.nextWeek > m.lastWeek ? m.nextWeek : m.lastWeek;
    const d = new Date(String(m.built).replace(' UTC', 'Z').replace(' ', 'T'));
    const at = isNaN(d) ? m.built : d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' }) + ' ET';
    bl.textContent = `${m.season} season, week ${wk}. Data updated ${at}.`;
  }).catch(() => {});
})();
