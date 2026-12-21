/* Section jump links: pages with four or more card sections get a row of links under the hero, pinned under the
   site header while scrolling (the same look as the glossary's section links, .gl-toc). The current section is
   highlighted. Links scroll in place (the hash is the app's route, so they are buttons, not #anchors). */
{
const view = document.getElementById('view');
const HEAD = 'section.sec .card > h2, section.sec .card > .head > h2, section.sec .card > .sidelay > .sidem > .head > h2, section.sec details.card > summary > h2, section.sec [data-jnh]'; // data-jnh: a heading a page marks for the list (the home page's cards)
let targets = [], subs = [], obs;
// Everything on the page that folds: team page cards (.foldable, app.js foldWide), <details> cards, and the parts
// inside them (box score sections, college history's sub-sections). Collapse all / Expand all folds them together.
const FOLDS = '.foldable, details.card, details[data-jnsub], details.bx-d';
const folds = () => [...view.querySelectorAll(FOLDS)].filter(el => !el.closest('[hidden], .jn-sec'));
const isShut = el => el.matches('details') ? !el.open : el.classList.contains('shut');
function setOpen(el, open) {
  if (isShut(el) !== open) return;
  if (el.matches('details')) el.open = open; else el.querySelector('.fold-b')?.click(); // the click keeps the team page's remembered folds
}
// the Expand all | Collapse all pill lights the side the page is on: everything open, everything folded, or neither when mixed
function syncAll() {
  const g = view.querySelector('.jn-all'); if (!g) return;
  const fs = folds(), open = fs.filter(el => !isShut(el)).length;
  g.querySelectorAll('button').forEach(b => { const on = b.dataset.jnx === 'open' ? open === fs.length : open === 0; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
}
const words = n => n.nodeType === 3 ? n.textContent : n.nodeType !== 1 || n.matches('button, .gq, [aria-hidden="true"], option') ? ''
  : n.matches('select') ? ' ' + (n.selectedOptions[0]?.textContent || '') : [...n.childNodes].map(words).join('');
const label = h => words(h).replace(/\s+/g, ' ').trim();
// Wide screens: a list on the right, beside the page (body.jn-rail makes room for it). Narrower: a bar under the hero.
const WIDE = matchMedia('(min-width: 1100px)');
const rail = () => WIDE.matches && !!view.querySelector('.jn-sec');
const offset = () => (document.querySelector('.top')?.offsetHeight || 64) + (rail() ? 0 : document.querySelector('.jn')?.offsetHeight || 0) + 12;
function place() {
  const sec = view.querySelector('.jn-sec');
  const on = !!sec && WIDE.matches;
  if (document.body.classList.contains('jn-rail') !== on) { document.body.classList.toggle('jn-rail', on); window.Fumbull.redraw(); }
  if (!sec) return;
  // a page's own picker (team pages' Season dropdown, .jn-pick) sits above the list, or above the bar on narrow screens
  const pick = view.querySelector('.jn-pick'), nav = sec.querySelector('.jn');
  if (pick && on !== nav.contains(pick)) on ? nav.prepend(pick) : sec.before(pick);
  const hero = sec.previousElementSibling;
  sec.style.top = WIDE.matches && hero ? hero.offsetTop + hero.offsetHeight + 'px' : '';
}
WIDE.addEventListener('change', place);
addEventListener('resize', place);
function run() {
  obs.disconnect();
  const old = view.querySelector('.jn-sec'), kept = old?.querySelector('.jn-pick');
  if (kept) old.before(kept);
  old?.remove();
  targets = []; subs = [];
  if (!view.querySelector('.gl-toc')) {
    const hs = [...view.querySelectorAll(HEAD)].filter(h => h.offsetParent && label(h));
    if (hs.length >= (view.querySelector('[data-jnall]') ? 2 : 4)) { // a page can ask for the links with fewer sections (data-jnall)
      targets = hs.map(h => h.closest('.card, [data-jnsec]'));
      const hero = view.querySelector(':scope > section.hero') || view.querySelector('section.hero');
      const sec = document.createElement('section');
      sec.className = 'jn-sec';
      const ex = v => v.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
      // parts inside a card ([data-jnsub], like the live box score's Passing and Rushing) list under it in the side list
      subs = targets.map(c => [...c.querySelectorAll('[data-jnsub]')]);
      sec.innerHTML = `<div class="wrap"><nav class="gl-toc jn" aria-label="On this page"><div class="jn-top"><span class="jn-h" aria-hidden="true">On this page</span>${folds().length >= 2 ? '<span class="jn-all" role="group" aria-label="Fold every section"><button type="button" data-jnx="open">Expand</button><button type="button" data-jnx="shut">Collapse</button></span>' : ''}</div>${hs.map((h, i) => `<button type="button" data-jn="${i}">${ex(label(h))}</button>${subs[i].length ? `<span class="jn-subs" data-jnp="${i}">${subs[i].map((s, j) => `<button type="button" data-jns="${i}.${j}">${ex(s.dataset.jnsub)}</button>`).join('')}</span>` : ''}`).join('')}</nav></div>`;
      const pick = view.querySelector(':scope > .jn-pick');
      if (pick) pick.after(sec); else if (hero?.parentElement === view) hero.after(sec); else view.prepend(sec);
    }
  }
  place(); syncAll();
  obs.observe(view, { childList: true });
}
let t = 0;
obs = new MutationObserver(() => { clearTimeout(t); t = setTimeout(run, 60); });
obs.observe(view, { childList: true });
document.addEventListener('click', e => {
  const x = e.target.closest('[data-jnx]');
  if (x) {
    const open = x.dataset.jnx === 'open';
    // outer cards first when opening, inner parts first when folding
    (open ? folds() : folds().reverse()).forEach(el => setOpen(el, open));
    syncAll(); dispatchEvent(new Event('scroll'));
    return;
  }
  if (e.target.closest('.foldable .fold-h')) setTimeout(syncAll);
  const b = e.target.closest('[data-jn],[data-jns]'); if (!b) return;
  const el = b.dataset.jns ? subs[+b.dataset.jns.split('.')[0]]?.[+b.dataset.jns.split('.')[1]] : targets[+b.dataset.jn]; if (!el) return;
  if (el.matches('details') && !el.open) el.open = true;
  el.closest('.foldable.shut')?.querySelector('.fold-b')?.click(); // a folded team page card opens when you jump to it
  scrollTo({ top: el.getBoundingClientRect().top + scrollY - offset(), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
});
// a card folded or opened by hand: the button follows
document.addEventListener('toggle', e => { if (e.target.matches?.(FOLDS)) { clearTimeout(syncAll.t); syncAll.t = setTimeout(syncAll, 30); } }, true);
addEventListener('scroll', () => {
  const nav = view.querySelector('.jn'); if (!nav || !targets.length) return;
  const y = offset() + 4;
  let i = -1; targets.forEach((el, k) => { if (el.isConnected && el.getBoundingClientRect().top <= y) i = k; });
  // cards side by side share a row: highlight every card on the current one's row
  const row = i < 0 ? -1 : targets[i].getBoundingClientRect().top;
  const on = new Set(targets.map((el, k) => i >= 0 && el.isConnected && Math.abs(el.getBoundingClientRect().top - row) < 8 ? k : -1).filter(k => k >= 0));
  const bs = [...nav.querySelectorAll('button[data-jn]')];
  bs.forEach((b, k) => { b.classList.toggle('on', on.has(k)); if (on.has(k)) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
  nav.querySelectorAll('.jn-subs').forEach(s => s.classList.toggle('open', on.has(+s.dataset.jnp)));
  // the part of an open card that's in view
  // parts side by side (the Red Zone page's game cards, four to a row) share a row: highlight every part on it.
  // At the bottom of the page the last row counts, even if it never reaches the top.
  const end = innerHeight + scrollY >= document.documentElement.scrollHeight - 2;
  let top = null; const parts = [];
  for (const k of on) (subs[k] || []).forEach((el, j) => { if (!el.isConnected) return; const t = el.getBoundingClientRect().top; parts.push([`${k}.${j}`, t]); if (t <= y || end) top = t; });
  const sOn = new Set(top == null ? [] : parts.filter(x => Math.abs(x[1] - top) < 8).map(x => x[0]));
  nav.querySelectorAll('[data-jns]').forEach(b => b.classList.toggle('on', sOn.has(b.dataset.jns)));
  if (bs[i] && !rail() && nav.scrollWidth > nav.clientWidth) nav.scrollLeft = bs[i].offsetLeft - 16;
}, { passive: true });
}
