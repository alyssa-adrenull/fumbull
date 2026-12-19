/* Section jump links: pages with four or more card sections get a row of links under the hero, pinned under the
   site header while scrolling (the same look as the glossary's section links, .gl-toc). The current section is
   highlighted. Links scroll in place (the hash is the app's route, so they are buttons, not #anchors). */
{
const view = document.getElementById('view');
const HEAD = 'section.sec .card > h2, section.sec .card > .head > h2, section.sec details.card > summary > h2';
let targets = [], obs;
// a heading's own words: skips buttons and icons, and a dropdown counts as its chosen option only ("Trade with <team>")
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
  const hero = sec.previousElementSibling;
  sec.style.top = WIDE.matches && hero ? hero.offsetTop + hero.offsetHeight + 'px' : '';
}
WIDE.addEventListener('change', place);
addEventListener('resize', place);
function run() {
  obs.disconnect();
  view.querySelector('.jn-sec')?.remove();
  targets = [];
  if (!view.querySelector('.gl-toc')) {
    const hs = [...view.querySelectorAll(HEAD)].filter(h => h.offsetParent && label(h));
    if (hs.length >= 4) {
      targets = hs.map(h => h.closest('.card'));
      const hero = view.querySelector(':scope > section.hero') || view.querySelector('section.hero');
      const sec = document.createElement('section');
      sec.className = 'jn-sec';
      sec.innerHTML = `<div class="wrap"><nav class="gl-toc jn" aria-label="On this page"><span class="jn-h" aria-hidden="true">On this page</span>${hs.map((h, i) => `<button type="button" data-jn="${i}">${label(h).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))}</button>`).join('')}</nav></div>`;
      if (hero?.parentElement === view) hero.after(sec); else view.prepend(sec);
    }
  }
  place();
  obs.observe(view, { childList: true });
}
let t = 0;
obs = new MutationObserver(() => { clearTimeout(t); t = setTimeout(run, 60); });
obs.observe(view, { childList: true });
document.addEventListener('click', e => {
  const b = e.target.closest('[data-jn]'); if (!b) return;
  const el = targets[+b.dataset.jn]; if (!el) return;
  scrollTo({ top: el.getBoundingClientRect().top + scrollY - offset(), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
});
addEventListener('scroll', () => {
  const nav = view.querySelector('.jn'); if (!nav || !targets.length) return;
  const y = offset() + 4;
  let i = -1; targets.forEach((el, k) => { if (el.isConnected && el.getBoundingClientRect().top <= y) i = k; });
  const bs = [...nav.querySelectorAll('button')];
  bs.forEach((b, k) => { b.classList.toggle('on', k === i); if (k === i) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
  if (bs[i] && !rail() && nav.scrollWidth > nav.clientWidth) nav.scrollLeft = bs[i].offsetLeft - 16;
}, { passive: true });
}
