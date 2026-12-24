/* Sticky table headers: while a long table scrolls under the site header, a copy of its header row
   stays pinned just below the site header, follows the table's sideways scroll, and goes away once
   the table has scrolled past. Clicks on the copy (sorting, "?" glossary buttons) go to the real
   header. Works for every table on every page, including add-on pages, with no per-table code. */
{
const box = document.createElement('div');
box.className = 'sth scroll'; box.hidden = true;
document.body.appendChild(box);
// The card's "Columns" menu (colpick.js) rides along too: the real menu moves into this slot while the
// pinned copy shows, and goes back to its card after. It sits outside the box so its list isn't clipped.
const slot = document.createElement('div');
slot.className = 'sth-cp'; slot.hidden = true;
document.body.appendChild(slot);
let parked = null; // { d: the moved details.cp, home: the card it came from }
const unpark = () => { if (!parked) return; const { d, home } = parked; parked = null; slot.hidden = true; if (d.parentNode === slot) home.prepend(d); };
const park = card => {
  if (parked?.home === card) return parked.d;
  unpark();
  const d = card?.querySelector(':scope > details.cp'); if (!d) return null;
  parked = { d, home: card }; slot.appendChild(d); return d;
};
let cur = null, raf = 0;
const top = () => Math.max(0, document.querySelector('.top')?.getBoundingClientRect().bottom || 0, document.querySelector('.ph-stick.pinned, .bb-bar.pinned')?.getBoundingClientRect().bottom || 0); // under the Games pages' pinned filters too (mobile.js)
// Tables long enough to pin, found without measuring anything (measuring right after a page change forces a layout).
const cands = () => [...document.querySelectorAll('#view table')].filter(t => t.tHead && t.rows.length >= 8 && !t.closest('details:not([open])'));
const pick = (t0, ts) => {
  for (const t of ts) {
    const th = t.tHead; if (!t.offsetParent || t.checkVisibility?.() === false) continue;
    const r = t.getBoundingClientRect(), h = th.getBoundingClientRect().height;
    if (r.top < t0 && r.bottom > t0 + h * 2) return t;
  }
  return null;
};
function build(t) {
  const wrap = t.closest('.scroll') || t, c = document.createElement('table');
  c.className = t.className; c.style.width = t.getBoundingClientRect().width + 'px'; c.style.tableLayout = 'fixed';
  const head = t.tHead.cloneNode(true);
  head.querySelectorAll('[id]').forEach(e => e.removeAttribute('id'));
  const src = t.tHead.rows[0].cells, dst = head.rows[0].cells;
  for (let i = 0; i < src.length; i++) dst[i].style.width = src[i].getBoundingClientRect().width + 'px';
  c.appendChild(head); c.setAttribute('aria-hidden', 'true'); // a copy; screen readers use the real header
  // the table's own title (the card's heading) rides along, so you still know which table you're in
  const card = t.closest('.card'), h = card && [...card.querySelectorAll('h2, h3')].find(x => x.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_FOLLOWING && !x.closest('table'));
  const cp = park(card);
  if (h || cp) { const d = document.createElement('div'); d.className = 'sth-t'; d.setAttribute('aria-hidden', 'true'); d.textContent = h ? h.textContent.trim() : ''; box.replaceChildren(d, c); } else box.replaceChildren(c);
  box.classList.toggle('in-card', !!card); box.classList.toggle('has-cp', !!cp);
  return { t, wrap, c };
}
function update() {
  raf = 0;
  const ts = cands();
  if (!ts.length) { box.hidden = true; cur = null; unpark(); return; } // most pages, home included: nothing to pin, so measure nothing
  const t0 = top(), t = pick(t0, ts);
  if (!t) { box.hidden = true; cur = null; unpark(); return; }
  if (!cur || cur.t !== t || !box.contains(cur.c) || cur.sig !== t.tHead.textContent + t.getBoundingClientRect().width) { cur = build(t); cur.sig = t.tHead.textContent + t.getBoundingClientRect().width; }
  const w = cur.wrap.getBoundingClientRect(), tr = t.getBoundingClientRect();
  const b = cur.wrap === t ? 0 : cur.wrap.clientLeft; // stay inside the box's border so its edge stays visible
  cur.c.style.marginLeft = (cur.wrap === t ? 0 : tr.left - w.left - b + cur.wrap.scrollLeft) + 'px';
  box.style.top = t0 + 'px'; box.style.left = w.left + b + 'px';
  box.style.width = (cur.wrap === t ? tr.width : cur.wrap.clientWidth) + 'px';
  box.hidden = false;
  const title = box.querySelector('.sth-t');
  if (parked) { slot.hidden = false; slot.style.top = t0 + 'px'; slot.style.right = Math.max(0, document.documentElement.clientWidth - (w.left + b + box.offsetWidth)) + 'px';
    if (title) title.style.paddingRight = slot.offsetWidth + 6 + 'px'; }
  box.scrollLeft = cur.wrap.scrollLeft || 0;
  if (title) title.style.left = box.scrollLeft + 'px'; // the title stays put when the table scrolls sideways
  box.classList.toggle('scrolled', box.scrollLeft > 0);
  // A pinned name column (.stk) sticks at the card's padding edge in the real table; line the copy up with it.
  const rs = t.tHead.rows[0].cells, cs = cur.c.tHead.rows[0].cells;
  for (let i = 0; i < rs.length; i++) if (rs[i].classList.contains('stk')) {
    cs[i].style.left = '0px';
    const d = rs[i].getBoundingClientRect().left - cs[i].getBoundingClientRect().left;
    if (Math.abs(d) > 0.5) cs[i].style.left = Math.max(0, d) + 'px';
  }
}
const queue = () => { raf ||= requestAnimationFrame(update); };
addEventListener('scroll', e => { // capture also catches sideways scrolls inside .scroll boxes
  const s = e.target;
  if (s.classList?.contains('scroll')) s.classList.toggle('scrolled', s.scrollLeft > 0);
  queue();
}, { passive: true, capture: true });
addEventListener('resize', () => { cur = null; queue(); });
addEventListener('hashchange', () => { cur = null; box.hidden = true; unpark(); });
// Tables that scroll sideways can be scrolled from the keyboard: focusable, named after their card.
let fq = 0;
const focusable = () => { const seen = new Map(); for (const s of document.querySelectorAll('#view .scroll')) {
  const wide = s.scrollWidth > s.clientWidth + 1;
  if (wide && !s.hasAttribute('tabindex')) { const n = (s.closest('.card')?.querySelector('h2, h3, summary')?.textContent.trim() || 'Table'), k = (seen.get(n) || 0) + 1; seen.set(n, k);
    s.tabIndex = 0; s.setAttribute('role', 'region'); s.setAttribute('aria-label', `${n}${k > 1 ? ` (${k})` : ''}, scrolls sideways`); }
  else if (!wide && s.getAttribute('role') === 'region' && s.tabIndex === 0 && !s.matches('details, a, button')) { s.removeAttribute('tabindex'); s.removeAttribute('role'); s.removeAttribute('aria-label'); }
} };
// Measuring widths waits for a quiet moment after the page is drawn, when the layout is already done.
const idle = () => window.requestIdleCallback ? requestIdleCallback(focusable, { timeout: 1000 }) : focusable();
new MutationObserver(() => { cur = null; queue(); clearTimeout(fq); fq = setTimeout(idle, 120); }).observe(document.getElementById('view'), { childList: true, subtree: true });
addEventListener('resize', () => { clearTimeout(fq); fq = setTimeout(idle, 200); });
// Clicks on the pinned copy act on the real header: same cell, same element inside it.
box.addEventListener('click', e => {
  if (!cur) return;
  const cell = e.target.closest('th'); if (!cell) return;
  const i = [...cell.parentElement.cells].indexOf(cell), real = cur.t.tHead.rows[0].cells[i]; if (!real) return;
  const all = [...cell.querySelectorAll('*')], k = all.indexOf(e.target);
  const target = k >= 0 ? real.querySelectorAll('*')[k] : real;
  (target?.closest('button,a') || target?.querySelector?.('button') || real.querySelector('button') || real).click();
});
}
