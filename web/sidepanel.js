/* Landscape side panel: on phones and tablets held sideways, the sort and filter controls that sit above a
   table (search, position chips, team filter, saved views, stat tabs) move into a sticky column on the
   left, so the table gets the full height of the short screen. Works on any page whose list starts with
   those controls; nothing changes in portrait or on desktop. */
{
const view = document.getElementById('view');
const MQ = matchMedia('(orientation: landscape) and (min-width: 640px) and (pointer: coarse), (orientation: landscape) and (min-width: 640px) and (max-height: 600px)');
const FILT = '.controls,.tf,.tfsearch,.sv,.tabs';
const isFilt = el => el.matches(FILT) && !el.querySelector('.scroll,table');
const hasTable = el => el.matches('.scroll') || !!el.querySelector('.scroll table');

function wrap(c) {
  const kids = [...c.children]; let i = 0;
  if (kids[0]?.matches('.tabs')) return false; // page-section tabs (like the Fantasy hub's) are navigation, not filters
  while (i < kids.length && isFilt(kids[i])) i++;
  if (!i || i >= kids.length || !kids.slice(i).some(hasTable)) return false;
  const a = document.activeElement, sel = a && 'selectionStart' in a ? [a.selectionStart, a.selectionEnd] : null;
  const lay = document.createElement('div'), side = document.createElement('aside'), main = document.createElement('div');
  lay.className = 'sidelay'; side.className = 'sidef'; side.setAttribute('aria-label', 'Sort and filter'); main.className = 'sidem';
  side.innerHTML = '<p class="sidef-h">Sort and filter</p>';
  c.insertBefore(lay, kids[0]);
  kids.slice(0, i).forEach(k => side.appendChild(k));
  kids.slice(i).forEach(k => main.appendChild(k));
  lay.append(side, main);
  if (a && lay.contains(a) && document.activeElement !== a) { a.focus({ preventScroll: true }); if (sel) try { a.setSelectionRange(...sel); } catch {} }
  return true;
}
function run() {
  const hd = document.querySelector('.top'); // the site header stops being sticky on short landscape screens (app.css)
  document.documentElement.style.setProperty('--hdrh', (hd && getComputedStyle(hd).position === 'sticky' ? hd.offsetHeight : 0) + 'px');
  if (!MQ.matches || view.querySelector('.sidelay')) return;
  for (const w of view.querySelectorAll('section.sec > .wrap')) {
    if (wrap(w)) break;
    let done = false;
    for (const d of w.querySelectorAll(':scope > div, :scope > div > div')) if (!d.matches(FILT) && wrap(d)) { done = true; break; }
    if (done) break;
  }
}
new MutationObserver(run).observe(view, { childList: true });
MQ.addEventListener('change', () => window.Fumbull?.route(true));
run();
}
