/* Pinned pages: visitors pin any page (NFL or College, app routes and pre-rendered pages) and reach it from the
   pin button in the header, the "Pinned" strip at the top of the NFL and College home pages, or the phone More menu.
   Saved in this browser only (localStorage fumbull.pins: a list of {u: URL, t: name}). Shortcuts (keys.js): b pins or
   unpins the current page, g then 1 to 9 opens a pin. Loaded at the end of index.html, and by static.js on the
   pre-rendered pages. */
(() => {
  if (window.FumbullPins) return;
  const KEY = 'fumbull.pins', MAX = 30;
  const inApp = !!window.Fumbull;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const get = () => { try { const v = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(v) ? v.filter(p => p && typeof p.u === 'string' && p.u.startsWith('/') && !p.u.startsWith('//')) : []; } catch { return []; } };
  const save = l => { try { l.length ? localStorage.setItem(KEY, JSON.stringify(l)) : localStorage.removeItem(KEY); } catch { /* private mode: lasts for this page only */ } changed(); };
  // The address that identifies this page. App routes keep their ?filters; on pre-rendered pages the #section is dropped.
  const route = () => (location.hash.slice(1) || 'home');
  const here = () => inApp ? '/#' + route() : location.pathname;
  const isCfb = u => /^\/#college(-|$|\?)/.test(u);
  function name() {
    if (inApp) {
      const r = route(), h = r.split('?')[0];
      if (h === 'home') return 'Home';
      if (h === 'college') return 'College home';
      // A menu page goes by its menu name ("Teams", not its headline "Who's good, really?").
      const m = !r.includes('?') && [...document.querySelectorAll('.nav a, #tb-sheet [data-more]')].find(a => a.getAttribute('href') === '#' + h);
      if (m && m.textContent.trim()) return m.textContent.trim();
    }
    const h1 = document.querySelector('#view h1, main h1');
    let t = (h1 ? h1.textContent : document.title.replace(/\s*[·|]\s*Fumbull.*$/, '')).replace(/\s+/g, ' ').trim();
    const yr = route().match(/^ts-\w+-(\d{4})$/); if (yr && t) t = `${yr[1]} ${t}`; // a team's season pages share its name
    if (!t || /^loading/i.test(t)) t = route().split('?')[0].replace(/-/g, ' ');
    return t.length > 70 ? t.slice(0, 68) + '…' : t;
  }
  const isPinned = () => get().some(p => p.u === here());
  function toggle() {
    const l = get(), u = here(), i = l.findIndex(p => p.u === u);
    if (i >= 0) l.splice(i, 1); else if (l.length < MAX) l.push({ u, t: name() }); else return false;
    save(l); return true;
  }
  const href = u => inApp && u.startsWith('/#') ? u.slice(1) : u; // in the app, a hash link just switches page
  const tag = u => isCfb(u) ? ' <span class="pin-tag">College</span>' : '';

  /* Header button and its popover. Hidden on phones (the More menu has the same list there). */
  const PIN = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path class="pin-head" d="M8.5 3.5h7l-1.2 5.2 3.2 3.3v1.8h-11V12l3.2-3.3z" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><path d="M12 13.8V21" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>';
  let btn = null, pop = null;
  function addButton() {
    const t = document.getElementById('a11y') || document.getElementById('theme');
    if (!t || document.getElementById('pinbtn')) return;
    btn = document.createElement('button');
    btn.type = 'button'; btn.id = 'pinbtn'; btn.className = 'theme pin-btn';
    btn.setAttribute('aria-haspopup', 'dialog'); btn.setAttribute('aria-expanded', 'false');
    btn.innerHTML = PIN;
    t.parentNode.insertBefore(btn, t);
    mark();
  }
  function mark() {
    if (!btn) return;
    const on = isPinned(), n = get().length;
    btn.classList.toggle('on', on);
    btn.setAttribute('aria-label', `Pinned pages (${n})${on ? ', this page is pinned' : ''}`);
    btn.title = on ? 'Pinned pages (this page is pinned)' : 'Pinned pages';
  }
  function listHTML(l, cls) {
    return `<ol class="${cls}">${l.map((p, i) => `<li><a href="${esc(href(p.u))}"${p.u === here() ? ' aria-current="page"' : ''}>${esc(p.t)}</a>${tag(p.u)}`
      + `<button type="button" class="linkbtn" data-pinup="${i}" aria-label="Move ${esc(p.t)} up"${i ? '' : ' disabled'}>↑</button>`
      + `<button type="button" class="linkbtn" data-pinrm="${i}" aria-label="Unpin ${esc(p.t)}">✕</button></li>`).join('')}</ol>`;
  }
  function toggleBtn(cls) {
    const on = isPinned(), full = !on && get().length >= MAX;
    return `<button type="button" class="btn sm ${cls}" data-pintoggle aria-pressed="${on}"${full ? ' disabled' : ''}>${on ? 'Unpin this page' : 'Pin this page'}</button>`
      + (full ? `<p class="small mute">You can pin up to ${MAX} pages. Unpin one to make room.</p>` : '');
  }
  function renderPop() {
    const l = get();
    pop.innerHTML = `<div class="pin-top"><h2 id="pin-h">Pinned pages</h2><button type="button" class="linkbtn" data-pinclose aria-label="Close pinned pages">✕</button></div>`
      + toggleBtn('pin-this')
      + (l.length ? listHTML(l, 'pin-list') : `<p class="small mute">Pin any page, NFL or College, and it shows up here, on the home page, and in the phone menu, ready to open in one tap.</p>`)
      + `<p class="small mute pin-foot">Saved in this browser only. Press <kbd>b</kbd> to pin or unpin a page, or <kbd>g</kbd> then <kbd>1</kbd> to <kbd>9</kbd> to open a pin.</p>`;
  }
  function place() {
    if (!pop || pop.hidden || !btn) return;
    const r = btn.getBoundingClientRect();
    pop.style.top = Math.round(r.bottom + 8) + 'px';
    pop.style.right = Math.max(8, Math.round(document.documentElement.clientWidth - r.right)) + 'px';
  }
  function open() {
    if (!pop) {
      pop = document.createElement('div');
      pop.className = 'pin-pop'; pop.id = 'pin-pop'; pop.hidden = true;
      pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-labelledby', 'pin-h');
      document.body.appendChild(pop);
      btn.setAttribute('aria-controls', 'pin-pop');
    }
    renderPop(); pop.hidden = false; place();
    btn.setAttribute('aria-expanded', 'true');
    pop.querySelector('[data-pintoggle]').focus();
  }
  function close(focus) {
    if (!pop || pop.hidden) return;
    pop.hidden = true; btn.setAttribute('aria-expanded', 'false');
    if (focus) btn.focus();
  }

  /* Phone More menu (tabbar.js): a Pinned group at the top, filled each time the menu opens. */
  function fillSheet() {
    const sh = document.getElementById('tb-sheet'), head = sh && sh.querySelector('.tb-head');
    if (!head) return;
    let box = sh.querySelector('.tb-pins');
    if (!box) { box = document.createElement('div'); box.className = 'tb-pins'; head.after(box); }
    const l = get();
    box.innerHTML = `<h2>Pinned</h2>${l.length ? `<div class="tb-grid">${l.map(p => `<a href="${esc(href(p.u))}">${esc(p.t)}${tag(p.u)}</a>`).join('')}</div>` : ''}${toggleBtn('tb-pin')}`;
  }

  /* Home page strip (NFL home through the home slot, College home through collegeHome). */
  function strip() {
    const l = get();
    if (!l.length) return '';
    return `<nav class="pin-strip" aria-label="Pinned pages"><span class="pin-strip-h">${PIN}<span>Pinned</span></span>`
      + l.map(p => `<a class="pin-chip" href="${esc(href(p.u))}">${esc(p.t)}${tag(p.u)}</a>`).join('')
      + `<button type="button" class="linkbtn pin-edit" data-pinopen>Edit</button></nav>`;
  }
  if (inApp) {
    const F = window.Fumbull;
    (F.slots.home ||= []).splice(1, 0, strip); // just under the live ticker
    (F.slots.collegeHome ||= []).push(strip);
  }

  function changed() {
    mark();
    if (pop && !pop.hidden) renderPop();
    const sh = document.getElementById('tb-sheet'); if (sh && sh.open) fillSheet();
    if (inApp && /^(home|college)$/.test(route().split('?')[0])) window.Fumbull.reroute();
  }

  document.addEventListener('click', e => {
    const t = e.target;
    if (!t.closest) return;
    if (t.closest('#pinbtn')) { pop && !pop.hidden ? close() : open(); return; }
    if (t.closest('[data-pinopen]')) { e.preventDefault(); if (btn && btn.offsetParent) open(); else document.querySelector('.tb-more')?.click(); return; }
    const tg = t.closest('[data-pintoggle]');
    if (tg) {
      const inPop = !!t.closest('.pin-pop');
      toggle();
      if (inPop) pop.querySelector('[data-pintoggle]')?.focus();
      return;
    }
    const up = t.closest('[data-pinup]'), rm = t.closest('[data-pinrm]');
    if (up || rm) {
      const l = get(), i = +(up || rm).dataset[up ? 'pinup' : 'pinrm'];
      if (rm) l.splice(i, 1); else if (i > 0) [l[i - 1], l[i]] = [l[i], l[i - 1]];
      save(l);
      const nb = pop.querySelector(`[data-pin${up ? 'up' : 'rm'}="${up ? Math.max(0, i - 1) : Math.min(i, l.length - 1)}"]`);
      (nb && !nb.disabled ? nb : pop.querySelector('[data-pintoggle]')).focus();
      return;
    }
    if (pop && !pop.hidden && !t.closest('.pin-pop')) close();
    if (t.closest('.pin-pop a')) close();
    if (t.closest('.tb-more')) fillSheet();
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && pop && !pop.hidden) { close(true); e.stopPropagation(); } });
  addEventListener('hashchange', () => { close(); setTimeout(mark); });
  addEventListener('resize', place);
  addEventListener('storage', e => { if (e.key === KEY) changed(); }); // pinned in another tab
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addButton); else addButton();

  window.FumbullPins = {
    get, toggle: () => { const ok = toggle(); if (btn && btn.offsetParent && ok) { btn.classList.add('flash'); setTimeout(() => btn.classList.remove('flash'), 700); } return ok; },
    go: n => { const p = get()[n - 1]; if (!p) return false; if (inApp && p.u.startsWith('/#')) location.hash = p.u.slice(2); else location.href = p.u; return true; }
  };
})();
