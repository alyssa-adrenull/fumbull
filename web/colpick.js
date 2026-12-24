/* Column picker: every table with 6 or more columns gets a "Columns" menu in its card's corner to hide and
   show columns. The choice is saved in this browser (localStorage fumbull.cols) per kind of page and set
   of columns, so hiding "Snap %" on one player's game log hides it on every player's game log. The first
   column (the name) always stays. Works on every page with no per-table code, like stickyhead.js. */
{
const F = window.Fumbull, view = document.getElementById('view');
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const all = () => F.store.get('cols', {});
const labelOf = th => (th.getAttribute('aria-label') || th.textContent || '').replace(/[↑↓?]/g, '').replace(/\s+/g, ' ').trim();
const page = () => (location.hash.slice(1).split('?')[0] || 'home').replace(/-.*$/, '');
let n = 0;

function setup(t) {
  t.dataset.cp = '1';
  const head = t.tHead; if (!head || head.rows.length !== 1 || t.closest('.lctab, .sth, .nocp')) return;
  const ths = [...head.rows[0].cells];
  if (ths.length < 6 || ths.some(c => c.colSpan > 1) || t.tBodies[0]?.rows.length < 3) return;
  if ([...t.tBodies[0].rows].some(r => r.cells.length !== ths.length)) return; // merged cells: leave alone
  const card = t.closest('.card'); if (!card || card.querySelector(':scope > .cp')) return;
  const labels = ths.map(labelOf), key = page() + '|' + labels.join('/');
  const can = ths.map((c, i) => i > 0 && !c.classList.contains('stk') && labels[i]);
  const id = 'cp' + (++n);
  const d = document.createElement('details');
  d.className = 'cp';
  d.innerHTML = `<summary aria-label="Choose columns">Columns</summary><div class="cp-menu" id="${id}"><div class="cp-top"><b>Show columns</b><div class="cp-btns"><button type="button" class="btn sm" data-cp-all>Show all</button><button type="button" class="btn sm" data-cp-none>Clear all</button></div></div>${labels.map((l, i) => can[i] ? `<label><input type="checkbox" data-cpi="${i}"> ${esc(l)}</label>` : '').join('')}</div>`;
  card.classList.add('cp-host');
  if (card.firstElementChild?.contains(t)) card.classList.add('cp-bare'); // no title above the table: app.css gives the button its own row
  card.prepend(d);
  const apply = () => {
    const off = new Set(all()[key] || []);
    ths.forEach((th, i) => {
      const hide = can[i] && off.has(labels[i]);
      for (const r of t.rows) r.cells[i]?.classList.toggle('cp-off', hide);
      const box = d.querySelector(`[data-cpi="${i}"]`); if (box) box.checked = !hide;
    });
    d.querySelector('summary').textContent = off.size && labels.some(l => off.has(l)) ? `Columns (${labels.filter(l => off.has(l)).length} hidden)` : 'Columns';
    dispatchEvent(new Event('resize')); // the pinned header copy re-measures
  };
  d.addEventListener('change', e => {
    const i = +e.target.dataset.cpi, A = all(), off = new Set(A[key] || []);
    e.target.checked ? off.delete(labels[i]) : off.add(labels[i]);
    if (off.size) A[key] = [...off]; else delete A[key];
    F.store.set('cols', A); apply();
  });
  d.querySelector('[data-cp-all]').addEventListener('click', () => { const A = all(); delete A[key]; F.store.set('cols', A); apply(); });
  // Clear all unticks every column but the name, so you can tick back only the few you want
  d.querySelector('[data-cp-none]').addEventListener('click', () => { const A = all(); A[key] = labels.filter((l, i) => can[i]); F.store.set('cols', A); apply(); });
  apply();
}
let tm = 0;
const run = () => { clearTimeout(tm); tm = setTimeout(() => view.querySelectorAll('.card table:not([data-cp])').forEach(setup), 30); };
new MutationObserver(run).observe(view, { childList: true, subtree: true });
document.addEventListener('click', e => { document.querySelectorAll('details.cp[open]').forEach(d => { if (!d.contains(e.target)) d.open = false; }); });
F.search.push(q => /column|hide col|show col/.test(q) ? [{ href: '#stats', l: 'Choose table columns', s: 'Use the Columns menu on any big table' }] : []);
}
