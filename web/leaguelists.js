/* Draft cheat sheets (#league-<code>-sheet and #bestball-<code>-sheet), and what's shared by a league's watchlist. The server's side is
   accounts/league_lists.py, which has the rules.
   - R.S.L.sheet is your team's sheet: {ids: the players you've put in order, skip: who autopick should leave alone}. Past the end of ids it's the
     league's rankings, and R.places(L) works out the whole order.
   - A move shows right away. The server gets each one in turn and answers with the sheet as it stands; X.sure is the last answer.
   - bestball.js draws the page before and during a draft, and leagues.js in a keeper or dynasty league's offseason.
   - The watchlist page is watching() in leagues.js, because it's the Players page's table. */
{
const F = window.Fumbull, { esc } = F, A = F.account, R = F.draftRoom, { lab } = R;
const X = { q: '', pos: 'ALL', all: '', show: 50, from: '', others: null, code: '', sure: null, wait: 0, line: Promise.resolve(), drag: '', held: false };
const DEPTH = 400, L = () => R.S.L, here = () => /-sheet$/i.test(F.page());
const touched = x => x.ids.length || x.skip.length;

/* ---------- changes ---------- */
// The sheet after one player moves, worked out the way the server does it
function moved(l, pid, to) {
  const full = R.places(l).list.filter(id => id !== pid); full.splice(to, 0, pid);
  return { ...l.sheet, ids: full.slice(0, Math.min(DEPTH, Math.max(new Set([...l.sheet.ids, pid]).size, to + 1))) };
}
function send(body, next) {
  const l = L(), code = l.code; R.S.msg = ''; R.S.sure = '';
  if (!X.wait) X.sure = l.sheet;
  if (next) l.sheet = next;
  X.wait++; R.redraw();
  X.line = X.line.then(async () => {
    try { X.sure = await A.api('bestball/sheet', { code, ...body }); } catch (e) { if (L()?.code === code) R.S.msg = e.message; }
    X.wait--;
    if (L()?.code === code && !X.wait) { const was = JSON.stringify(L().sheet); L().sheet = X.sure; if (was !== JSON.stringify(X.sure) || R.S.msg) R.redraw(); }
  });
  return X.line;
}
function move(pid, to, focus) {
  const l = L(), n = R.places(l).list.length; to = Math.max(0, Math.min(to, n - 1, DEPTH - 1));
  if (R.places(l).at.get(pid) === to + 1) return R.redraw();
  send({ move: pid, to }, moved(l, pid, to));
  const el = focus && document.querySelector(`[data-ll="${focus}"][data-id="${CSS.escape(pid)}"]`); if (el && !el.disabled) el.focus({ preventScroll: true });
}

/* ---------- the page ---------- */
const gone = (l, more) => new Set([...R.goneOf(l), ...more || []]);
let extra = null; // players on a team already, in a dynasty league's offseason
function rows(l) {
  const off = gone(l, extra), q = X.q.trim().toLowerCase();
  return R.places(l).list.map(id => R.S.P[id]).filter(p => p && (X.all || !off.has(p.id)) && (X.pos === 'ALL' || p.pos === X.pos) && (!q || p.name.toLowerCase().includes(q) || p.team.toLowerCase() === q));
}
function loadOthers(code) {
  X.code = code; X.others = null; X.from = '';
  A.api('bestball/sheet?code=' + code).then(r => { if (X.code === code) { X.others = r.others; if (r.others.length && here()) R.redraw(); } }, () => {});
}
const filters = l => `<div class="controls nofilt"><label class="small md-find">Find a player <input type="search" id="ll-find" value="${esc(X.q)}" placeholder="Name or team" autocomplete="off"></label>${F.select('id="ll-pos"', 'Position', [['ALL', 'All'], ...R.posOf(l).map(p => [p, lab(p)])], X.pos)}${gone(l, extra).size ? F.select('id="ll-all"', 'Show', [['', 'Still available'], ['1', 'Everyone']], X.all) : ''}</div>`;
// The printout: the first 200 still available, in columns
function paper(l) {
  const n = {}, skip = new Set(l.sheet.skip), off = gone(l, extra);
  const all = R.places(l).list.map(id => R.S.P[id]).filter(p => p && !off.has(p.id) && !skip.has(p.id)).slice(0, 200).map((p, i) => ({ p, i, k: n[p.pos] = (n[p.pos] || 0) + 1 }));
  return `<div class="ll-paper" aria-hidden="true"><h2>${esc(l.name)} cheat sheet</h2><ol>${all.map(({ p, i, k }) => `<li><i></i><b>${i + 1}</b> ${esc(p.name)} <small>${lab(p.pos)}${k} ${esc(p.team)}${R.byeOf(p.team) ? `, bye ${R.byeOf(p.team)}` : ''}</small></li>`).join('')}</ol></div>`;
}
function body(l, more) {
  extra = more || null;
  if (l.st === 'done') return F.empty('This draft is over', `Your cheat sheet did its job. <a href="#${R.pageOf(l)}">Go to the league</a>`);
  if (l.mine == null) return F.empty('Cheat sheets are for teams in this league', `<a href="#${R.pageOf(l)}">Go to the league</a>`);
  if (X.code !== l.code) loadOthers(l.code);
  const { at } = R.places(l), list = rows(l), off = gone(l, extra), skip = new Set(l.sheet.skip), n = {}, nth = {}, dyn = R.isDyn(l) && R.S.pool.dyn;
  R.places(l).list.forEach(id => { const p = R.S.P[id]; if (p) nth[id] = lab(p.pos) + (n[p.pos] = (n[p.pos] || 0) + 1); });
  const tr = (p, k) => {
    const id = esc(p.id), nm = esc(p.name), no = at.get(p.id), out = off.has(p.id), not = skip.has(p.id), rank = R.rankOf(l, p), btn = (what, label, text, dis, on) => `<button class="btn sm${on ? ' on' : ''}" data-ll="${what}" data-id="${id}" aria-label="${label}" ${dis ? 'disabled' : ''}${on == null ? '' : ` aria-pressed="${on}"`}>${text}</button>`;
    return `<tr data-llrow="${id}" class="${out ? 'll-out' : not ? 'll-skip' : ''}"><td class="ll-no"><span class="ll-grip" ${out ? '' : 'draggable="true"'} title="Drag to move" aria-hidden="true">⠿</span><input type="number" id="ll-n-${id}" data-llno="${id}" min="1" max="${DEPTH}" value="${no}" aria-label="${nm}'s place" ${out ? 'disabled' : ''}></td><td class="l stk"><b>${R.pl(p.id, p.name)}</b>${not ? ' <span class="pill bad">Skip</span>' : ''}<small class="bb-line">${nth[p.id]} · ${esc(p.team)}${R.byeOf(p.team) ? ` · bye ${R.byeOf(p.team)}` : ''}${out ? ' · Taken' : ''}</small></td><td class="ph-x">${rank}${rank === no ? '' : ` <small class="${no < rank ? 'good' : 'mute'}">${no < rank ? '▲' : '▼'}${Math.abs(rank - no)}</small>`}</td><td class="ph-x">${dyn ? R.worth(p.id) : Math.round(R.proj(l, p.id)) || '–'}</td><td class="ll-btns">${out ? '' : btn('up', `Move ${nm} up`, '↑', !k) + btn('down', `Move ${nm} down`, '↓', k === list.length - 1) + btn('skip', `Skip ${nm} on autopick`, 'Skip', false, not)}</td></tr>`;
  };
  const copy = X.others?.length ? `<div class="controls bb-acts nofilt">${F.select('id="ll-from"', 'Copy from another league', [['', 'Pick a league'], ...X.others.map(o => [o.code, `${o.name} (${o.season})`])], X.from)}<button class="btn" data-ll="copy" ${X.from ? '' : 'disabled'}>${R.S.sure === 'llcopy' ? 'Yes, replace this one' : 'Copy'}</button></div>` : '';
  const turn = l.st === 'draft' && R.slotOf(l, l.n) === l.mine ? `<div class="card fl-note fl-row"><p><b>You're on the clock.</b></p><a class="btn on" href="#${R.pageOf(l)}">Make your pick</a></div>` : '';
  const oops = R.offseason(l) && R.S.msg ? `<p class="ac-ok" role="status">${esc(R.S.msg)}</p>` : ''; // leagues.js shows its own messages there
  return `${oops}${turn}<div class="card"><h2>Your cheat sheet</h2><p>Put players in the order you'd take them: <span class="ll-mouse">drag them, </span>use the arrows, or type a number. Anyone you haven't moved stays in ${dyn ? 'dynasty value' : 'Fumbull\'s'} order. Press Skip for someone you don't want.</p>
    <p class="note">If your time runs out, or autopick is on, it takes the first free player in your queue, then the top player here your roster has room for. Kickers, defenses, and backup quarterbacks and tight ends still wait until later rounds. Only your team can see this.</p>
    <div class="controls bb-acts nofilt"><button class="btn" data-ll="print">Print</button>${touched(l.sheet) ? `<button class="btn ghost" data-ll="clear">${R.S.sure === 'llclear' ? 'Yes, clear my order' : 'Start over'}</button>` : ''}</div>${copy}</div>
    <div class="card flush scroll bb-av ll-sheet"><h2 data-jnno>${X.pos === 'ALL' ? 'Every position' : lab(X.pos)}</h2><table class="nocut"><thead><tr><th>#</th><th class="l stk">Player</th><th class="ph-x">Ranking</th><th class="ph-x">${dyn ? 'Value' : 'Proj'}</th><th></th></tr></thead><tbody>${list.slice(0, X.show).map(tr).join('') || '<tr><td colspan="5" class="mute">No one matches.</td></tr>'}</tbody></table>${list.length > X.show ? '<p class="note"><button class="btn sm" data-ll="more">Show 50 more</button></p>' : ''}<p class="note">Ranking is ${dyn ? 'the dynasty value order' : 'Fumbull\'s, for this league\'s lineup and scoring'}, with how far you've moved them.${dyn ? ` ${R.CREDIT}` : ''}${R.byeNote(l) ? ` ${R.byeNote(l)}` : ''}</p></div>${paper(l)}`;
}
// A line about the sheet for the lobby and the draft room's queue
const card = l => `<p class="acts"><a class="btn" href="#${R.pageOf(l)}-sheet">${touched(l.sheet) ? 'Your cheat sheet' : 'Make a cheat sheet'}</a></p>`;

/* ---------- events ---------- */
document.addEventListener('click', e => {
  const b = e.target.closest?.('[data-ll]'), l = L(); if (!b || !l || !here()) return;
  const d = b.dataset, id = d.id, place = pid => R.places(l).at.get(pid) - 1;
  if (d.ll === 'more') { X.show += 50; R.redraw(); return; }
  if (d.ll === 'print') { print(); return; }
  if (d.ll === 'up' || d.ll === 'down') { const xs = rows(l), to = xs[xs.findIndex(p => p.id === id) + (d.ll === 'up' ? -1 : 1)]; if (to) move(id, place(to.id), d.ll); return; }
  if (d.ll === 'skip') { const on = !l.sheet.skip.includes(id), skip = l.sheet.skip.filter(p => p !== id); send({ skip: id, on }, { ...l.sheet, skip: on ? [...skip, id] : skip }); document.querySelector(`[data-ll=skip][data-id="${CSS.escape(id)}"]`)?.focus({ preventScroll: true }); return; }
  if (d.ll === 'clear') { if (R.sure('llclear')) send({ clear: true }, { ids: [], skip: [] }); return; }
  if (d.ll === 'copy' && X.from && (!touched(l.sheet) || R.sure('llcopy'))) { const from = X.from; X.from = ''; send({ from }); }
});
document.addEventListener('change', e => {
  const x = e.target, v = x.value; if (!L() || !here()) return;
  if (x.dataset.llno) { const n = Math.round(+v); if (n >= 1) move(x.dataset.llno, n - 1); else R.redraw(); }
  else if (x.id === 'll-pos') { X.pos = v; X.show = 50; R.redraw(); }
  else if (x.id === 'll-all') { X.all = v; R.redraw(); }
  else if (x.id === 'll-from') { X.from = v; R.S.sure = ''; R.redraw(); }
});
let qt = null;
document.addEventListener('input', e => { if (e.target.id !== 'll-find') return; clearTimeout(qt); qt = setTimeout(() => { X.q = e.target.value.slice(0, 40); X.show = 50; if (here()) R.redraw(); }, 150); });
document.addEventListener('focusin', e => { if (e.target.dataset?.llno) e.target.select(); });
// Dragging, with a mouse. The page waits to redraw until the row is let go
const over = t => { document.querySelector('.ll-over')?.classList.remove('ll-over'); t?.classList.add('ll-over'); };
document.addEventListener('dragstart', e => {
  const r = e.target.closest?.('.ll-grip')?.closest('[data-llrow]'); if (!r) return;
  X.drag = r.dataset.llrow; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', X.drag); e.dataTransfer.setDragImage(r, 20, 20);
});
document.addEventListener('dragover', e => { const r = X.drag && e.target.closest?.('[data-llrow]'); if (!r) return; e.preventDefault(); over(r); });
document.addEventListener('drop', e => { const r = X.drag && e.target.closest?.('[data-llrow]'), id = X.drag; if (!r) return; e.preventDefault(); X.drag = ''; X.held = false; over(); if (r.dataset.llrow !== id) move(id, R.places(L()).at.get(r.dataset.llrow) - 1); });
document.addEventListener('dragend', () => { over(); X.drag = ''; if (X.held) { X.held = false; R.redraw(); } });
addEventListener('hashchange', () => { X.q = ''; X.pos = 'ALL'; X.show = 50; X.all = ''; X.from = ''; if (!here()) X.code = ''; });

F.leagueLists = { filters, body, card, hold: () => !!X.drag && (X.held = true),
  star: (id, name, on) => `<button type="button" class="ll-star${on ? ' on' : ''}" data-flstar="${esc(id)}" aria-pressed="${on}" aria-label="Watch ${esc(name)}" title="${on ? 'On your watchlist' : 'Add to your watchlist'}">${on ? '★' : '☆'}</button>` };
}
