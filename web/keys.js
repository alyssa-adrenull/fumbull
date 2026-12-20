/* Keyboard shortcuts: "/" jumps to search, "g" then a letter goes to a section, "?" lists them, Esc closes.
   Ignored while typing in a box or with Ctrl, Alt, or Cmd held. */
{
const KEYS = [['h', '#home', 'Home'], ['g', '#games', 'Games'], ['p', '#players', 'Players'], ['t', '#teams', 'Teams'], ['s', '#stats', 'Stats'],
  ['c', '#compare', 'Compare'], ['f', '#fantasy', 'Fantasy'], ['k', '#picks', 'Picks'], ['y', '#history', 'History'], ['o', '#college', 'College'],
  ['l', '#scoreboard', 'Live Sleeper scoreboard'], ['d', '#finder', 'Game finder'], ['r', '#trivia', 'Daily trivia'], ['z', '#redzone', 'Red Zone']];
let gAt = 0, box = null;
const typing = e => e.target.closest?.('input, textarea, select, [contenteditable="true"]');
function help() {
  if (box) { close(); return; }
  box = document.createElement('div');
  box.className = 'kb-help'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'Keyboard shortcuts');
  const row = (k, l) => `<tr><td>${k}</td><td>${l}</td></tr>`;
  box.innerHTML = `<div class="kb-card"><div class="head"><h2>Keyboard shortcuts</h2><button class="btn sm" data-kbclose aria-label="Close">✕</button></div>
    <table><tbody>${row('<kbd>/</kbd>', 'Search')}${row('<kbd>?</kbd>', 'Show or hide this list')}${row('<kbd>Esc</kbd>', 'Close search or this list')}
    ${KEYS.map(([k, , l]) => row(`<kbd>g</kbd> then <kbd>${k}</kbd>`, l)).join('')}</tbody></table></div>`;
  document.body.appendChild(box);
  box.querySelector('[data-kbclose]').focus();
}
function close() { box?.remove(); box = null; }
document.addEventListener('click', e => { if (e.target.closest('[data-kbhelp]')) { help(); return; } if (box && (e.target === box || e.target.closest('[data-kbclose]'))) close(); });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && box) { close(); return; }
  if (e.ctrlKey || e.metaKey || e.altKey || typing(e)) return;
  if (e.key === '/') { const s = document.getElementById('search'); if (s && s.offsetParent !== null) { e.preventDefault(); s.focus(); s.select(); } return; }
  if (e.key === '?') { e.preventDefault(); help(); return; }
  if (Date.now() - gAt < 1200) {
    const hit = KEYS.find(([k]) => k === e.key.toLowerCase()); gAt = 0;
    if (hit) { e.preventDefault(); close(); if (document.body.classList.contains('static')) location.href = '/' + hit[1]; else location.hash = hit[1]; }
    return;
  }
  if (e.key === 'g') gAt = Date.now();
});
}
