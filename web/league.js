/* NFL / College switch. Fumbull has two versions that share one header: the NFL site (every page) and Fumbull
   College (the #college… pages from cfb.js). The pill beside the logo switches between them; the main menu, the phone
   bottom menu, and the fantasy scoring picker change with it. Each side remembers the last page you were on (for this
   visit), and the app opens on the side you used last. Loaded before app.js so the menu is swapped before the router
   marks the current page. Works on the pre-rendered pages too (loaded by static.js), where it is always NFL. */
(() => {
  const bar = document.querySelector('.top .bar'), navEl = document.querySelector('.top .nav');
  if (!bar || !navEl || bar.querySelector('.league')) return;
  const inApp = !document.body.classList.contains('static');
  const pre = inApp ? '' : '/';
  const KEY = 'fumbull.league', LAST = 'fumbull.leagueLast.';
  const ss = { get: k => { try { return sessionStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { sessionStorage.setItem(k, v); } catch {} } };
  const ls = { get: () => { try { return localStorage.getItem(KEY); } catch { return null; } }, set: v => { try { localStorage.setItem(KEY, v); } catch {} } };
  const isCfb = h => /^college(-|$)/.test(h);
  const hash = () => location.hash.slice(1).split('?')[0];

  // Fumbull College menu. data-nav keys match the nav field of the college routes in cfb.js.
  const CFB = [['college', 'Home'], ['college-scores', 'Games'], ['college-players', 'Players'], ['college-teams', 'Teams'], ['college-leaders', 'Stats'], ['college-compare', 'Compare'], ['college-picks', 'Picks'], ['college-history', 'History'], ['college-recruiting', 'Recruiting']];
  // The NFL links are moved out and back (not rebuilt), so the alerts badge on Home keeps its count.
  const nflNav = [...navEl.childNodes], tpl = document.createElement('template');
  tpl.innerHTML = CFB.map(([k, t]) => `<a href="${pre}#${k}" data-nav="${k}">${t}</a>`).join('');
  const cfbNav = [...tpl.content.childNodes];

  const sw = document.createElement('div');
  sw.className = 'league'; sw.setAttribute('role', 'group'); sw.setAttribute('aria-label', 'Which Fumbull');
  sw.innerHTML = `<a href="${pre}#home" data-lg="nfl">NFL</a><a href="${pre}#college" data-lg="cfb">College</a>`;
  bar.querySelector('.mark').after(sw);

  let cur = null;
  function set(lg) {
    if (lg === cur) return;
    cur = lg;
    document.documentElement.dataset.league = lg;
    sw.querySelectorAll('a').forEach(a => { const on = a.dataset.lg === lg; a.classList.toggle('on', on); on ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'); });
    navEl.replaceChildren(...(lg === 'cfb' ? cfbNav : nflNav));
    navEl.setAttribute('aria-label', lg === 'cfb' ? 'College' : 'Main');
    if (inApp) bar.querySelector('.mark').href = lg === 'cfb' ? '#college' : '#home';
    const s = document.querySelector('#search');
    if (s) s.placeholder = lg === 'cfb' ? 'Search college teams' : 'Search players, teams, stats';
    dispatchEvent(new CustomEvent('fumbull:league', { detail: lg }));
  }
  // Each side's button goes back to the last page you looked at on that side.
  function links() {
    const nfl = ss.get(LAST + 'nfl'), cfb = ss.get(LAST + 'cfb');
    sw.querySelector('[data-lg="nfl"]').href = pre + '#' + (inApp && nfl ? nfl : 'home');
    sw.querySelector('[data-lg="cfb"]').href = pre + '#' + (inApp && cfb ? cfb : 'college');
  }
  function sync() {
    if (!inApp) { set('nfl'); links(); return; }
    const h = hash(), lg = isCfb(h) ? 'cfb' : 'nfl';
    if (h && h !== 'support') ss.set(LAST + lg, h);
    ls.set(lg); set(lg); links();
  }
  // The app opens on the side you used last: a bare fumbull.com visit after browsing college goes to college scores.
  if (inApp && !location.hash && !new URLSearchParams(location.search).has('q') && ls.get() === 'cfb') history.replaceState(null, '', '#college');
  sync();
  addEventListener('hashchange', sync);
  // Pre-rendered pages: a College tap there should still open college even though the page itself is NFL.
  if (!inApp) sw.querySelector('[data-lg="cfb"]').addEventListener('click', () => ls.set('cfb'));
})();
