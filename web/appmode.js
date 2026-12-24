/* Store app mode: what the Android app (android/) leaves out. The app shows fumbull.com itself, so this file, loaded by
   prefs.js only when the page is open inside the app, takes out:
   - Ko-fi links (Google and Apple limit payment links in apps)
   - everything from ESPN and OverTheCap, whose terms don't cover use in an app: their data files never reach the
     page, and the pages built on them aren't offered.
   The website itself is unchanged. A new page or data file that uses those sources has to be added to OFF or GONE. */
(() => {
  // pages the app doesn't have (hash routes)
  const OFF = /^(support|offseason(-.+)?|contracts(-.+)?|redzone|college-redzone|bingo(-.+)?|squares(-.+)?|props|bracket|playoff-fantasy)$/;
  // data files the app never loads
  const GONE = /\/data\/(offseason|contracts|bracket|bracket-live|tv|squares|superbowl-[a-z]+|pofantasy|pofantasy-live|bingo-bank)\.json$|\/data\/(drives|bingo|cfb\/box)\//;
  const off = href => { const m = /#([^?]*)/.exec(href || ''); return !!m && OFF.test(m[1]); };
  window.FumbullApp = { off };

  /* ---------- data ---------- */
  const strip = {
    // live scores and stats are BALLDONTLIE's; the ball, TV channel, weather, and crew are ESPN's, as is a playoff score marked "src"
    live(d) { for (const [k, g] of Object.entries(d.games || {})) { if (g.src === 'espn') { delete d.games[k]; continue; } for (const x of ['sit', 'tv', 'wx', 'off']) delete g[x]; } return d; },
    // seasons before 1999 that came from ESPN: the page shows nflverse's career totals instead
    legacy(d) { for (const p of Object.values(d.players || {})) if (p.src === 'espn') { p.s = []; p.p = []; p.src = null; } return d; }
  };
  const real = window.fetch.bind(window);
  window.fetch = async (req, opt) => {
    const path = new URL(typeof req === 'string' ? req : req.url || String(req), location.href).pathname;
    if (path === '/data/cfb/live.json') return new Response('{"games":{}}', { status: 200 }); // empty, not missing: the college pages wait for it on game days
    if (GONE.test(path)) return new Response('', { status: 404 });
    const fix = path === '/data/live.json' ? strip.live : /\/data\/history\/legacy\/\d+\.json$/.test(path) ? strip.legacy : null;
    const r = await real(req, opt);
    return fix && r.ok ? new Response(JSON.stringify(fix(await r.json())), { status: 200, headers: { 'Content-Type': 'application/json' } }) : r;
  };

  /* ---------- links and leftovers on the page ---------- */
  const gone = el => { el.hidden = true; el.dataset.offapp = ''; };
  function tidy(root) {
    for (const a of root.querySelectorAll('a[href]:not([data-offapp])')) {
      const h = a.getAttribute('href');
      if (/ko-fi\.com/.test(h) || a.dataset.support !== undefined) { gone(a.closest('.foot-support') || a); continue; }
      if (!off(h)) continue;
      const li = a.closest('li');
      if (li && li.textContent.trim() === a.textContent.trim()) gone(li);
      else if (a.matches('.btn, .card, .more, .tabbar a, .tb-grid a')) gone(a);
      else a.replaceWith(...a.childNodes); // a link in a sentence: the words stay
    }
    // pre-rendered pages: TV channels, and the credits for sources the app doesn't use
    for (const t of root.querySelectorAll('table:not([data-tvchk])')) {
      t.dataset.tvchk = '';
      const i = [...t.querySelectorAll('thead th')].findIndex(x => x.textContent.trim() === 'TV');
      if (i >= 0) for (const r of t.rows) if (r.cells.length > i) gone(r.cells[i]);
    }
    for (const k of root.querySelectorAll('.kv > div > span:first-child')) if (k.textContent.trim() === 'TV') gone(k.parentElement);
    for (const el of root.querySelectorAll('.tvch, #espn.cr-card, #overthecap-com.cr-card, .gl-toc a[href="#espn"], .gl-toc a[href="#overthecap-com"]')) gone(el);
  }
  const start = () => {
    tidy(document.body);
    // new content only: the page redraws whole sections, so look inside what was added
    new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1 && n.isConnected) tidy(n.parentElement); }).observe(document.body, { childList: true, subtree: true });
    const F = window.Fumbull; if (!F) return;
    // an old link or a saved pin to a page the app doesn't have
    F.pages.unshift({ id: 'offapp', match: h => OFF.test(h), nav: '', view: () => `<section class="hero ink"><div class="wrap"><h1>This page isn't in the app</h1><p>A few Fumbull pages aren't part of the app. Everything else is a tap away.</p><p class="mt"><a class="btn on" href="#home">Go to Home</a></p></div></section>` });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start();
})();
