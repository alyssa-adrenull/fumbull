/* Side panel: on desktop, wide screens and phones or tablets held sideways, the sort and filter controls
   that sit above a table (search, position chips, team filter, saved views, stat tabs) move into a sticky
   column on the left, so they stay in reach while the table scrolls. Works on any page whose list starts with
   those controls; nothing changes in portrait or on desktop. Controls marked data-right (a league's Players page) get
   their own column on the right instead when there's room, where other pages have On this page. */
{
const view = document.getElementById('view');
const MQ = matchMedia('(min-width: 900px), (orientation: landscape) and (min-width: 640px)');
const FILT = '.controls,.tf,.tfsearch,.sv,.tabs,.weeks';
const isFilt = el => el.matches(FILT) && !el.querySelector('.scroll,table');
const ROOM = matchMedia('(min-width: 1260px)');
const plainDiv = el => el?.tagName === 'DIV' && !el.className;

function wrap(c) {
  const kids = [...c.children], h = kids[0]?.matches('.head') && kids[1] && isFilt(kids[1]) ? 1 : 0; let i = h;
  while (i < kids.length && isFilt(kids[i])) i++;
  if (i === h || i >= kids.length) return false;
  // filters that open the next plain block (the Fantasy hub's position chips under its tabs) come along too
  const nest = plainDiv(kids[i]) ? [...kids[i].children] : []; let j = 0;
  while (j < nest.length - 1 && isFilt(nest[j])) j++;
  const a = document.activeElement, sel = a && 'selectionStart' in a ? [a.selectionStart, a.selectionEnd] : null;
  const lay = document.createElement('div'), side = document.createElement('aside'), main = document.createElement('div');
  lay.className = 'sidelay'; side.className = 'sidef'; side.setAttribute('aria-label', 'Sort and filter'); main.className = 'sidem';
  side.innerHTML = '<p class="sidef-h">Sort and filter</p>';
  c.insertBefore(lay, kids[0]);
  kids.slice(h, i).forEach(k => side.appendChild(k));
  nest.slice(0, j).forEach(k => side.appendChild(k));
  [...kids.slice(0, h), ...kids.slice(i)].forEach(k => main.appendChild(k));
  // a filter block that opens a plain block inside the page's stack (Start or sit's position chips) moves too
  if (!j) for (const d of main.querySelectorAll(':scope > .stack > div:not([class])')) {
    const ks = [...d.children]; let m = 0;
    while (m < ks.length - 1 && isFilt(ks[m])) m++;
    if (m) { ks.slice(0, m).forEach(k => side.appendChild(k)); break; }
  }
  lay.append(side, main);
  const far = ROOM.matches && side.querySelector(':scope > [data-right]');
  if (far) {
    const right = document.createElement('aside'); right.className = 'sidef'; right.setAttribute('aria-label', 'Sort and filter');
    right.innerHTML = '<p class="sidef-h">Sort and filter</p>'; right.append(far); lay.append(right); lay.classList.add('two');
    side.setAttribute('aria-label', 'Pages');
  }
  const q = side.querySelector('.tfsearch'); if (q) side.firstChild.after(q); // the name search goes first
  dropify(side);
  if (a && lay.contains(a) && document.activeElement !== a) { a.focus({ preventScroll: true }); if (sel) try { a.setSelectionRange(...sel); } catch {} }
  return true;
}
// Long button rows (stat categories, position chips) become dropdowns in the panel; picking an option
// clicks the hidden button, so each page's own handlers do the work.
// Phones (mobile.js) use the same dropdowns anywhere on the page, for rows with five or more buttons or too wide to fit.
let refocus = null;
const tooWide = bs => bs.reduce((w, b) => w + b.textContent.trim().length * 8.5 + 28, 0) > innerWidth - 48; // a guess from the text, so nothing has to be measured
function dropify(side, phone) {
  side.querySelectorAll('.tabs, .seg, .weeks').forEach((el, n) => {
    const bs = [...el.querySelectorAll(':scope > button, :scope > a')];
    if (phone ? el.hidden || bs.length < 3 || (bs.length < 5 && !tooWide(bs)) || el.closest('.hero') || bs.filter(b => b.classList.contains('on')).length > 1 : bs.length < (el.matches('.seg') ? 5 : 2)) return;
    if (!phone && bs[0].matches('[data-ftab],[data-dyntab]')) return; // Fantasy hub and Dynasty sections stay a list of buttons (Aly's call)
    const name = el.getAttribute('aria-label') || (el.matches('.tfteams') ? 'Team' : '') || (el.matches('.tabs') ? (bs[0].matches('[data-scat]') ? 'Stat category' : 'View') : 'Show');
    const lab = document.createElement('label'); lab.className = 'sidesel';
    lab.innerHTML = `<span></span><select data-sidesel="${n}"></select>`;
    lab.firstChild.textContent = name;
    const sel = lab.lastChild;
    if (!bs.some(b => b.classList.contains('on') || b.getAttribute('aria-current') === 'page')) sel.add(new Option(el.matches('.tfteams') ? 'Any team' : 'Pick one…', '', true, true));
    bs.forEach((b, i) => { const o = new Option(b.matches('.weeks > *') && b.title ? b.title : b.textContent.trim(), i); o.selected = b.classList.contains('on') || b.getAttribute('aria-current') === 'page'; sel.add(o); });
    sel.addEventListener('change', () => { if (sel.value === '') return; refocus = n; bs[+sel.value].click(); });
    el.hidden = true; el.after(lab);
  });
  if (refocus != null) { side.querySelector(`[data-sidesel="${refocus}"]`)?.focus({ preventScroll: true }); refocus = null; }
}
window.Fumbull.dropify = dropify;
function run() {
  if (!MQ.matches || view.querySelector('.sidelay')) return;
  for (const w of view.querySelectorAll('section.sec > .wrap')) {
    if (wrap(w)) break;
    let done = false;
    for (const d of w.querySelectorAll(':scope > div, :scope > div > div')) if (!d.matches(FILT) && wrap(d)) { done = true; break; }
    if (done) break;
  }
}
// The site header stops being sticky on short landscape screens (app.css). Its height is measured only when its
// size changes (ResizeObserver runs after layout), not on every page change, which forced an extra layout.
const hd = document.querySelector('.top');
const hdrh = () => document.documentElement.style.setProperty('--hdrh', (hd && getComputedStyle(hd).position === 'sticky' ? hd.offsetHeight : 0) + 'px');
if (hd) new ResizeObserver(hdrh).observe(hd);
addEventListener('resize', hdrh, { passive: true });
new MutationObserver(run).observe(view, { childList: true });
for (const m of [MQ, ROOM]) m.addEventListener('change', () => (m === MQ || view.querySelector('[data-right]')) && window.Fumbull?.route(true));
run();
}
