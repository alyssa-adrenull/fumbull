/* Phones (700px and narrower): keeps pages short and easy to use with a thumb. Works on any page, with no per-page code:
   - long button rows (stat categories, weeks, positions) become dropdowns (the same ones as the side panel, sidepanel.js)
   - three or more filters fold into one Filters button that says what's picked; name boxes stay out in the open
   - tables and lists over 15 rows show the first 10 and a "Show all" button
   - a banner with a lot of buttons shows the first two and a More button
   - on the Games pages the Week and Filters dropdowns stay under the header, and hide and come back with it, and so do a
     league's page menu and its On this page menu, side by side
   - the bottom menu steps aside while the keyboard is up
   Folding cards on phones is foldPhone in app.js. The pre-rendered pages load this too (static.js), where only the
   table and list part applies. What a visitor opens stays open while they use the page. */
{
const F = window.Fumbull, view = document.getElementById('view'), PH = matchMedia('(max-width:700px)');
const page = () => location.hash.slice(1).split('?')[0] || 'home';
const kept = new Map(); // `${page}|${what}` -> true while open; forgotten when you leave the page
let keptFor = page();
const isOpen = k => kept.get(k) === true;

/* ---------- long tables and lists ---------- */
const CUT = 10, OVER = 15;
const LISTS = '.nwl,.gg-l,.cf-top,.cf-teams,.plist,.bd-list,.mt-list,.yir-l,.nm-old,.otd-list,.rv-classic,.ot-l';
const KEEP = '.me,.hl,.on,.tot'; // your own row, a picked row, and totals always show
const headOf = el => (el.closest('.card')?.querySelector('h2,h3')?.textContent || '').trim();
function cut(el, items, what, seen) {
  const n = `${page()}|${what}|${headOf(el)}`, i = seen.get(n) || 0; seen.set(n, i + 1);
  if (el.dataset.ph || items.length <= OVER) return;
  el.dataset.ph = '1';
  const key = `${n}|${i}`, extra = items.slice(CUT).filter(x => !x.matches(KEEP));
  const box = what === 'rows' ? el.closest('.scroll') || el : el, inside = box.matches('.card'); // a card that scrolls sideways itself keeps the button in it
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'btn ph-all';
  inside ? el.after(b) : box.after(b);
  // a page's own "Show all 372" button only makes sense once every row here is out
  const own = [...(el.closest('.card') || box.parentElement).querySelectorAll('button')].filter(x => x !== b && /^Show (all|more)\b/.test(x.textContent.trim()) && !x.matches('.ph-all') && !x.closest('.cp'));
  const draw = () => {
    const open = isOpen(key);
    extra.forEach(x => x.classList.toggle('ph-cut', !open)); own.forEach(x => x.classList.toggle('ph-cut', !open));
    b.textContent = open ? 'Show fewer' : `Show all ${items.length}`; b.setAttribute('aria-expanded', String(open));
    b.classList.toggle('open', open);
  };
  b.addEventListener('click', () => {
    kept.set(key, !isOpen(key)); draw();
    if (!isOpen(key)) (el.closest('.card') || el).scrollIntoView({ block: 'start' });
    dispatchEvent(new Event('scroll')); // the pinned table header measures again
  });
  draw();
}
function cuts() {
  const seen = new Map();
  for (const t of view.querySelectorAll('table')) if (!t.closest('.nocut,.sth') && !t.querySelector('select,input')) cut(t, [...t.tBodies].flatMap(b => [...b.rows]), 'rows', seen);
  for (const l of view.querySelectorAll(LISTS)) cut(l, [...l.children], 'list', seen);
}

/* ---------- filters ---------- */
const FILT = '.controls,.tf,.sv,.tfsearch', TYPED = 'input[type=search],input[type=text],input:not([type])';
const shown = el => !el.closest('[hidden]');
const fields = el => [...el.querySelectorAll('select,.seg,input')].filter(shown);
const canFold = el => el.matches('.sv') || !el.matches('.fl-pick') && (el.matches('.controls,.tf') && !el.querySelector('table,.btn.on,button[type=submit]') && fields(el).length > 0); // .fl-pick: a league's page menu, which stays out in the open
// what's picked, leaving out dropdowns and switches still on their first choice
function picked(els) {
  const out = [];
  for (const f of els.flatMap(fields)) {
    if (f.matches('select')) { if (f.selectedIndex > 0) out.push(f.selectedOptions[0].textContent.trim()); }
    else if (f.matches('.seg')) { const bs = [...f.children], on = bs.findIndex(b => b.classList.contains('on')); if (on > 0) out.push(bs[on].textContent.trim()); }
    else if (f.type === 'checkbox') { if (f.checked) out.push(f.closest('label')?.textContent.trim()); }
    else if (f.type !== 'radio' && f.value) out.push(f.value);
  }
  return out.filter(Boolean).join(' · ');
}
// before anything is picked, the button names what's inside
const names = els => els.flatMap(el => [...el.querySelectorAll('label')]).filter(l => shown(l) && !l.querySelector('input[type=checkbox],input[type=radio]')).map(l => (l.matches('.sidesel') ? l.firstChild.textContent : [...l.childNodes].filter(c => c.nodeType === 3).map(c => c.textContent).join('')).trim()).filter(Boolean).join(', ');
function filters() {
  const parents = new Set([...view.querySelectorAll(FILT)].map(el => el.parentElement));
  let n = 0;
  for (const p of parents) {
    if (p.closest('.hero,.ph-f,.sidef,table,form,.nofilt')) continue;
    // a run of filter blocks next to each other folds together
    let run = [];
    const flush = () => {
      const els = run.filter(canFold), last = run.at(-1); run = [];
      const id = n++;
      if (els.reduce((a, el) => a + fields(el).length, 0) < 3) return;
      // boxes you type a name in and the main dropdown (the week, the stat category) stay out in the open
      const typed = els.filter(el => !el.matches('.fd-controls')).flatMap(el => [...el.children].filter(c => c.matches(TYPED) || c.querySelector(TYPED) || c.matches('.weeks,.tabs,.weeks+.sidesel,.tabs+.sidesel')));
      const d = document.createElement('details'), key = `${page()}|filters|${id}`;
      d.className = 'ph-f'; d.open = isOpen(key);
      d.innerHTML = '<summary><b>Filters</b><span></span></summary><div class="ph-fb"></div>';
      last.after(d); // after the name box and the main dropdown
      if (typed.length) { const q = document.createElement('div'); q.className = 'controls ph-q'; q.append(...typed); d.before(q); }
      d.lastChild.append(...els);
      const say = () => { d.querySelector('summary span').textContent = picked(els) || names(els); };
      say(); d.addEventListener('change', say);
      d.addEventListener('toggle', () => { if (d.isConnected) kept.set(key, d.open); });
    };
    for (const c of [...p.children]) { if (c.matches(FILT) || c.matches('.sidesel,.tabs,.weeks,datalist')) run.push(c); else flush(); }
    flush();
  }
}

/* ---------- Games and league pages: the main dropdowns stay under the header ---------- */
// The bar is sticky, so it only moves once you scroll past it. It hides and comes back with the site header
// (.hdr-up, tabbar.js). Opened filters drop down over the games, so opening them never moves the page.
const STICK = ['games', 'college-scores'];
let bar = null;
// A league's page menu, with On this page (jumpnav.js) beside it when the page has one. Buttons for what's new stay where they are.
function leagueBar(nav) {
  if (!bar?.isConnected) {
    const pages = nav.querySelector('label'); if (!pages) return;
    bar = document.createElement('div'); bar.className = 'ph-stick ph-lg';
    nav.before(bar); bar.append(pages); nav.hidden = !nav.children.length;
    pinned();
  }
  const sec = view.querySelector('.jn-sec'), jump = sec?.querySelector('.jn-sel');
  if (jump || !sec) bar.querySelector('.jn-sel')?.remove();
  if (jump) { bar.append(jump); sec.classList.add('in-bar'); }
}
function stick() {
  const nav = view.querySelector('.fl-pick'); if (nav) return leagueBar(nav);
  if (!STICK.includes(page())) { bar = null; return; }
  if (bar?.isConnected) return;
  const first = view.querySelector('.ph-q') || view.querySelector('.controls:has(>.weeks)'), d = first?.nextElementSibling;
  if (!first) { bar = null; return; }
  bar = document.createElement('div'); bar.className = 'ph-stick';
  first.before(bar); bar.append(first); if (d?.matches('.ph-f')) bar.append(d);
  bar.addEventListener('transitionend', e => { if (e.target === bar && e.propertyName === 'top') dispatchEvent(new Event('scroll')); }); // pinned table headers follow it
  pinned();
}
const headEnd = () => Math.max(0, document.querySelector('.top')?.getBoundingClientRect().bottom || 0);
function pinned() {
  if (!bar?.isConnected || !PH.matches) return;
  const r = bar.getBoundingClientRect(), on = getComputedStyle(bar).position === 'sticky' && r.top <= headEnd() + 1 && scrollY > 0;
  bar.classList.toggle('pinned', on);
  if (on && r.bottom <= 0) bar.querySelector('.ph-f[open]')?.removeAttribute('open'); // scrolled away: shut, so it doesn't come back covering the games
}
addEventListener('scroll', pinned, { passive: true });
// A new week or filter picked from the pinned bar starts at the top of its games
const fromTop = e => {
  if (bar?.matches('.ph-lg')) return; // these go to another page or section
  if (!bar?.classList.contains('pinned') || !bar.contains(e.target) || !e.target.closest('select,input,button')) return;
  setTimeout(() => {
    const next = bar?.isConnected && bar.nextElementSibling; if (!next) return;
    document.documentElement.classList.remove('hdr-up');
    const head = document.querySelector('.top')?.offsetHeight || 0;
    scrollTo({ top: next.getBoundingClientRect().top + scrollY - head - bar.offsetHeight - 4 });
  });
};
for (const ev of ['change', 'click']) view?.addEventListener(ev, e => { if (ev === 'change' || e.target.closest('button')) fromTop(e); }, true);

/* ---------- banners with a lot of buttons ---------- */
function banner() {
  for (const box of new Set([...view.querySelectorAll('.hero .btn')].map(b => b.parentElement))) {
    if (box.dataset.ph) continue;
    const bs = [...box.children].filter(b => b.matches('.btn') && !b.hidden && !window.FumbullApp?.off(b.getAttribute('href'))); // the apps hide links to pages they don't have (appmode.js), so "14 more" skips those
    if (bs.length < 4) continue;
    box.dataset.ph = '1';
    const key = `${page()}|banner`, on = bs.filter(b => b.matches('.on')), first = [...on, ...bs.filter(b => !on.includes(b))].slice(0, 2), rest = bs.filter(b => !first.includes(b));
    const m = document.createElement('button'); m.type = 'button'; m.className = 'btn ph-more';
    box.append(m);
    const draw = () => { const open = isOpen(key); rest.forEach(b => b.classList.toggle('ph-cut', !open)); m.textContent = open ? 'Less' : `${rest.length} more`; m.classList.toggle('open', open); m.setAttribute('aria-expanded', String(open)); };
    m.addEventListener('click', () => { kept.set(key, !isOpen(key)); draw(); });
    draw();
  }
}

function run() {
  if (!PH.matches || !view) return;
  const a = document.activeElement, sel = a && 'selectionStart' in a ? [a.selectionStart, a.selectionEnd] : null;
  if (keptFor !== page()) { kept.clear(); keptFor = page(); }
  if (F && !view.querySelector('.sidelay')) { F.dropify(view, true); filters(); stick(); banner(); }
  cuts();
  // moving a name box into the open drops the cursor out of it, so put it back
  if (a && a !== document.activeElement && view.contains(a)) { a.focus({ preventScroll: true }); if (sel) try { a.setSelectionRange(...sel); } catch { /* not a text box */ } }
}
// Runs before the browser paints the new page, so nothing jumps.
if (view) { new MutationObserver(run).observe(view, { childList: true, subtree: true }); run(); }
PH.addEventListener('change', () => F?.route(true));

/* ---------- typing ---------- */
const types = el => el?.matches?.('input:not([type=checkbox]):not([type=radio]):not([type=range]),textarea');
document.addEventListener('focusin', e => document.documentElement.classList.toggle('typing', PH.matches && types(e.target)));
document.addEventListener('focusout', () => document.documentElement.classList.remove('typing'));
}
