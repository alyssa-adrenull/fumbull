/* Fumbull stat glossary helpers, used by the app and the static pages.
   - Adds a small "?" after stat labels (table headers, stat tiles, stat lists, chart and card titles) whose
     text matches a glossary label. Tapping it opens a short explainer with a link to the full entry.
   - In the app, adds the #glossary page (#glossary-<id> jumps to a term) and glossary terms in header search.
   Definitions live in scripts/build_glossary.py, which writes data/glossary.json and /glossary/. */
{
const APP = !!window.Fumbull;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let G = null, byLabel = null, loading = null;
const load = () => loading ||= fetch('/data/glossary.json').then(r => r.json()).then(x => {
  G = x; byLabel = new Map();
  for (const t of x.terms) for (const l of t.labels) byLabel.set(l.toLowerCase(), t);
}).catch(() => { loading = null; });
const href = t => APP ? `#glossary-${t.id}` : `/glossary/#${t.id}`;
const SECS = '.gl-group, .prose > .card[id], .toc-sec'; // sections the .gl-toc links point to (guide pages, privacy, terms)
// Glossary section links stay pinned under the site header (CSS reads --toph), and the current section is highlighted.
// Measured by a ResizeObserver, which runs once the layout is done, instead of reading offsetHeight while the page
// is still loading (that forced an extra layout of the whole page).
const topEl = document.querySelector('.top'), topH = () => document.documentElement.style.setProperty('--toph', (topEl?.offsetHeight || 64) + 'px');
if (topEl && window.ResizeObserver) new ResizeObserver(topH).observe(topEl); else { topH(); addEventListener('resize', topH); }
addEventListener('scroll', () => {
  const toc = document.querySelector('.gl-toc'); if (!toc) return;
  const y = (document.querySelector('.top')?.offsetHeight || 64) + toc.offsetHeight + 8;
  let cur = null; for (const s of document.querySelectorAll(SECS)) if (s.getBoundingClientRect().top <= y + 4) cur = s;
  const links = [...toc.querySelectorAll('a')], i = cur ? [...document.querySelectorAll(SECS)].indexOf(cur) : -1;
  links.forEach((a, k) => a.classList.toggle('on', k === i));
  const on = links[i]; if (on && toc.scrollWidth > toc.clientWidth) toc.scrollLeft = on.offsetLeft - 16;
}, { passive: true });
const SEL = 'th, .fig span, .kv span, .hrow > span:first-child, .card > h2, .card > h3, .head > h2, .rc-pos > h3';

// ---------- "?" marks ----------
function mark(root) {
  if (!byLabel) return;
  for (const el of root.querySelectorAll(SEL)) {
    if (el.dataset.gq || el.closest('.gl-term, .gq-pop, .share-modal')) continue;
    el.dataset.gq = '1';
    const btn = el.querySelector(':scope > button');
    const txt = (btn || el).textContent.replace(/[↑↓▲▼]/g, '').trim().toLowerCase();
    const t = byLabel.get(txt);
    if (!t) continue;
    const a = document.createElement('a');
    a.className = 'gq'; a.href = href(t); a.dataset.gqid = t.id;
    a.setAttribute('aria-label', `What is ${t.t}?`); a.title = t.s; a.textContent = '?';
    el.append(a);
  }
}
let queued = false;
const run = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; mark(document.querySelector('#view') || document.body); }); };
const view = document.querySelector('#view') || document.querySelector('main');
if (view) {
  new MutationObserver(run).observe(view, { childList: true, subtree: true });
  load().then(run);
}

// ---------- popover ----------
let pop = null;
const close = () => { pop?.remove(); pop = null; };
document.addEventListener('click', ev => {
  const a = ev.target.closest('a.gq');
  if (!a) { if (pop && !ev.target.closest('.gq-pop')) close(); return; }
  const t = G?.terms.find(x => x.id === a.dataset.gqid);
  if (!t) return;
  ev.preventDefault(); ev.stopPropagation();
  close();
  pop = document.createElement('div');
  pop.className = 'gq-pop'; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', t.t);
  pop.innerHTML = `<b>${esc(t.t)}</b><p>${esc(t.s)}</p><a href="${href(t)}">Full explainer and example</a>`;
  document.body.append(pop);
  const r = a.getBoundingClientRect(), w = Math.min(300, innerWidth - 24);
  pop.style.width = w + 'px';
  pop.style.left = Math.max(12, Math.min(innerWidth - w - 12, r.left + r.width / 2 - w / 2)) + scrollX + 'px';
  const below = r.bottom + 8 + pop.offsetHeight < innerHeight;
  pop.style.top = (below ? r.bottom + 8 : r.top - 8 - pop.offsetHeight) + scrollY + 'px';
  pop.querySelector('a').focus({ preventScroll: true });
}, true);
addEventListener('keydown', ev => { if (ev.key === 'Escape') close(); });
addEventListener('hashchange', close);
addEventListener('resize', close);

// ---------- in the app: #glossary page and search ----------
if (APP) {
  const F = window.Fumbull;
  const term = t => `<article class="gl-term" id="gl-${t.id}"><h3><a href="#glossary-${t.id}">${esc(t.t)}</a></h3><p class="gl-sum">${esc(t.s)}</p><p>${esc(t.b)}</p><p class="gl-ex"><b>Example.</b> ${esc(t.ex)}</p></article>`;
  const glossaryView = h => {
    if (!G) return F.loadingHTML?.() || '';
    const id = h.startsWith('glossary-') ? h.slice(9) : null;
    if (id) requestAnimationFrame(() => { const el = document.getElementById('gl-' + id); if (el) { el.scrollIntoView({ block: 'start' }); el.classList.add('hl'); } });
    return `<section class="hero ink"><div class="wrap"><h1>Stat glossary</h1><p>Every stat on Fumbull in plain English, with an example. Tap the small <span class="gq" aria-hidden="true">?</span> next to a stat anywhere in the app for a quick explainer.</p></div></section>
    <section class="sec"><div class="wrap"><nav class="gl-toc" aria-label="Glossary sections">${G.groups.map(([g, l]) => `<a href="#glossary-${G.terms.find(t => t.g === g)?.id}">${esc(l)}</a>`).join(' ')}</nav>
    ${G.groups.map(([g, l]) => `<section class="gl-group"><h2>${esc(l)}</h2>${G.terms.filter(t => t.g === g).map(term).join('')}</section>`).join('')}
    <p class="note">Also on the web at <a href="/glossary/">fumbull.com/glossary</a>.</p></div></section>`;
  };
  F.pages.push({ match: h => h === 'glossary' || /^glossary-[a-z0-9-]+$/.test(h), nav: '', need: () => G ? null : load(), view: glossaryView });
  F.search.push(q => G && q.length > 1 ? G.terms.filter(t => t.t.toLowerCase().includes(q) || t.labels.some(l => l.toLowerCase() === q))
    .slice(0, 4).map(t => ({ href: `#glossary-${t.id}`, l: t.t, s: 'Glossary' })) : []);
  document.querySelector('#search')?.addEventListener('focus', () => { load(); });
}
}
