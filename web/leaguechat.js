/* League chat (#league-<code>-chat), for everyone with a team in a full fantasy league. leagues.js puts it on the page.
   - The accounts server (accounts/league_chat.py) keeps the messages. A message is [id, who, team, mine, when, kind, text or facts],
     newest first. The Bull's have no "who", and the page writes his words: a recap is leagues.js's bullLines(), through F.leagueChat.recap.
   - The eighth thing in a row is its reactions: [emoji, how many, mine, names]. A poll's facts are { q, opts, end, done, votes, mine, n }, and
     n, the count for each option, is null until your team votes or the poll closes. C.d.pins has the pinned messages, in the same shape.
     A server from before all this sends no pins, and then extras() hides the lot.
   - The list is drawn newest first in a column that runs upward, so it opens at the bottom and stays there as messages arrive.
   - While the page is in view it asks for news every six seconds with the key it has, so most answers are tiny. Only the list is
     redrawn then, so a half-written message is never lost. */
{
const F = window.Fumbull, { esc } = F, A = F.account;
const FACES = ['👍', '👎', '😂', '🔥', '😬', '💀', '🐂']; // the same ones as REACTS in league_chat.py
const C = { code: '', who: null, d: null, err: '', msg: '', n: 50, text: '', poll: null, face: 0, open: 0, sure: '', top: 0, busy: null, sending: false, stale: false };
const me = () => A.me?.user?.name || '';
const page = () => (/^league-([A-Z0-9]{6,12})-chat$/i.exec(F.page()) || [])[1]?.toUpperCase() || '';
const time = t => { const d = new Date(t * 1000), now = new Date(); return F.dtf(undefined, { ...d.toDateString() === now.toDateString() ? {} : { month: 'short', day: 'numeric' }, hour: 'numeric', minute: '2-digit' }).format(d); };
const url = () => `full/chat?code=${C.code}&n=${C.n}${document.hidden ? '' : '&look=1'}`;

async function load(code) {
  if (C.code !== code) Object.assign(C, { d: null, n: 50, text: '', poll: null, face: 0, open: 0, sure: '', top: 0, msg: '' });
  C.code = code; C.who = me(); C.err = ''; C.stale = false;
  try { C.d = await A.api(url()); } catch (e) { C.d = null; C.err = e.message; }
}
const need = code => C.code === code && C.who === me() && !C.stale ? null : me() ? C.busy ||= load(code).finally(() => { C.busy = null; }) : (Object.assign(C, { code, who: '', d: null, err: '', stale: false }), null);

/* ---------- drawing ---------- */
const extras = () => !!C.d.pins, pinned = id => C.d.pins?.some(p => p[0] === id);
const ask = (k, yes, no) => C.sure === k ? yes : no;
function menu([id, who, , mine, , kind, x]) {
  const acts = [C.d.boss && extras() ? `<button class="btn sm" data-chdo="${pinned(id) ? 'unpin' : 'pin'}" data-id="${id}">${pinned(id) ? 'Unpin' : 'Pin to the top'}</button>` : '',
    kind === 'poll' && !x.done && (mine || C.d.boss) ? `<button class="btn sm" data-chdo="close" data-id="${id}">${ask('close' + id, 'Yes, close it', 'Close the poll')}</button>` : '', mine || C.d.boss ? `<button class="btn sm" data-chdo="delete" data-id="${id}">${ask('delete' + id, 'Yes, delete it', 'Delete')}</button>` : '',
    who && !mine ? `<button class="btn sm" data-chdo="report" data-id="${id}">${ask('report' + id, 'Yes, report it', 'Report')}</button><button class="btn sm" data-chdo="block" data-id="${id}">${ask('block' + id, `Yes, block ${esc(who)}`, `Block ${esc(who)}`)}</button>` : ''].join('');
  return acts && `<details class="ch-m" data-chm="${id}" ${C.open === id ? 'open' : ''}><summary aria-label="Options for ${who ? esc(who) + '\'s' : 'the Bull\'s'} message">⋯</summary><div>${acts}</div></details>`;
}
const votes = n => `${n} ${n === 1 ? 'vote' : 'votes'}`;
function poll(id, x) {
  const most = x.n && Math.max(...x.n), pct = k => x.votes ? Math.round(100 * x.n[k] / x.votes) : 0;
  const opt = (o, k) => { const inside = `${x.n ? `<svg aria-hidden="true"><rect width="${pct(k)}%" height="100%"/></svg>` : ''}<span>${x.mine === k ? '✓ ' : ''}${esc(o)}</span>${x.n ? `<b>${pct(k)}% <small class="mute">${votes(x.n[k])}</small></b>` : ''}`;
    return x.done ? `<li class="ch-o${most && x.n[k] === most ? ' won' : ''}">${inside}</li>` : `<li><button type="button" class="ch-o${x.mine === k ? ' on' : ''}" data-chdo="vote" data-id="${id}" data-k="${k}" aria-pressed="${x.mine === k}">${inside}</button></li>`; };
  return `<p class="ch-q">${esc(x.q)}</p><ul class="ch-os">${x.opts.map(opt).join('')}</ul><p class="small mute">${x.done ? `Final. ${votes(x.votes)}.` : `${votes(x.votes)} so far. ${x.mine == null ? 'Vote to see the results.' : 'You can change yours.'} Closes ${time(x.end)}.`}</p>`;
}
const said = ([id, , , , , kind, x]) => kind === 'poll' ? poll(id, x) : kind === 'grades' ? `<p>I graded the draft. One of you made me proud, and one of you made me hungry. <a href="#league-${C.code}-grades">See every grade and roast</a></p>` : kind ? F.leagueChat.recap?.(x.wk)?.map(p => `<p>${p}</p>`).join('') || `<p>Week ${x.wk} is final. My recap is on the <a href="#league-${C.code}-awards">Awards page</a>.</p>` : `<p>${esc(x)}</p>`;
const BULL = { recap: x => `The Bull's week ${x.wk} recap`, grades: () => 'The Bull\'s draft grades' }; // what he posts, by kind: its heading here, and its words in said()
const by = ([, who, , mine, , kind, x]) => BULL[kind] ? BULL[kind](x) : mine ? 'You' : esc(who || 'Someone');
const known = m => !m[5] || m[5] === 'poll' || !!BULL[m[5]]; // anything else is newer than this page
const face = (id, k, on, inside, tip) => `<button type="button" class="ch-e${on ? ' on' : ''}" data-chdo="react" data-id="${id}" data-k="${k}" aria-pressed="${on}" ${tip}>${inside}</button>`;
const faces = ([id, , , , , , , rx = []], pick = true) => (rx.length ? `<div class="ch-es">${rx.map(([k, n, on, names]) => { const who = `${names.map(x => on && x === me() ? 'You' : esc(x)).join(', ')}${n > names.length ? `, and ${n - names.length} more` : ''}`; return face(id, k, on, `${k} ${n}`, `title="${who}" aria-label="${k} ${n}: ${who}"`); }).join('')}</div>` : '')
  + (pick && C.face === id ? `<div class="ch-es ch-pk" role="group" aria-label="Pick a reaction">${FACES.map(k => face(id, k, rx.some(r => r[0] === k && r[2]), k, `aria-label="React with ${k}"`)).join('')}</div>` : '');
const smile = m => extras() ? `<button type="button" class="ch-r" data-chdo="face" data-id="${m[0]}" aria-expanded="${C.face === m[0]}" aria-label="React to ${m[1] ? m[3] ? 'your' : esc(m[1]) + '\'s' : 'the Bull\'s'} message">🙂</button>` : '';
function item(m) {
  const [, , team, mine, at, kind] = m, bull = !!BULL[kind];
  if (!known(m)) return '';
  return `<li class="ch-i${mine ? ' mine' : ''}${bull ? ' bull' : ''}">${bull ? '<img src="/bull-still.svg" width="46" height="30" alt="">' : ''}<div class="ch-b"><div class="ch-h"><b>${by(m)}</b>${team && !mine ? `<span class="mute">${esc(team)}</span>` : ''}<time class="mute">${time(at)}</time><span class="ch-t">${smile(m)}${menu(m)}</span></div>${said(m)}${faces(m)}</div></li>`;
}
// The commissioner's pinned messages, above the list
const pins = () => { const l = (C.d.pins || []).filter(known); return l.length ? `<h3>📌 Pinned by the commissioner</h3><ul>${l.map(m => `<li><div class="ch-h"><b>${by(m)}</b><time class="mute">${time(m[4])}</time>${C.d.boss ? `<button type="button" class="btn sm" data-chdo="unpin" data-id="${m[0]}">Unpin</button>` : ''}</div>${said(m)}${faces(m, false)}</li>`).join('')}</ul>` : ''; };
function pollForm() {
  if (!extras()) return '';
  const p = C.poll; if (!p) return '<div class="controls bb-acts nofilt"><button type="button" class="btn sm" data-chdo="poll">Start a poll</button></div>';
  return `<form id="ch-poll" class="ch-pf nofilt" autocomplete="off"><h3>Start a poll</h3><label>Question<input type="text" id="ch-q" maxlength="200" value="${esc(p.q)}" placeholder="Move the trade deadline to week 12?"></label>
    ${p.o.map((o, i) => `<label>Option ${i + 1}<input type="text" id="ch-o${i}" data-cho="${i}" maxlength="60" value="${esc(o)}"></label>`).join('')}
    ${p.o.length < 6 ? '<button type="button" class="btn sm" data-chdo="option">Add an option</button>' : ''}<label>Open for<select id="ch-days">${[[1, '1 day'], [3, '3 days'], [7, '1 week']].map(([v, l]) => `<option value="${v}" ${v === p.days ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <p class="small mute">Each team gets one vote. Nobody in the league sees who voted for what.</p><div class="controls bb-acts nofilt"><button class="btn on" type="submit">Post the poll</button><button type="button" class="btn" data-chdo="nopoll">Cancel</button></div></form>`;
}
const list = () => C.d.msgs.map(item).join('') + (C.d.more ? '<li class="ch-more"><button class="btn sm" data-chdo="more">Show earlier messages</button></li>' : '');
const status = () => `<p class="small ${C.msg ? 'ac-ok' : 'mute'}" id="ch-msg" role="status">${esc(C.msg)}</p>`;
function body() {
  const gate = A.gate('Sign in to read and write in your league\'s chat. It\'s free, and there\'s no password.'); if (gate) return gate;
  if (!C.d) return F.empty('The chat didn\'t load', esc(C.err || 'Check your connection and reload the page.'));
  setTimeout(() => { const b = document.getElementById('ch-list'); if (b && C.top) b.scrollTop = C.top; }, 0);
  const off = C.d.blocked;
  return `<div class="card ch"><h2>League chat</h2>
    <div class="ch-pins" id="ch-pins">${pins()}</div>
    <ul class="ch-l" id="ch-list" tabindex="0" aria-label="Messages, newest first">${list() || ''}</ul>${C.d.msgs.length ? '' : '<p class="mute" id="ch-none">Nobody has said anything yet. Go first.</p>'}
    <form id="ch-say" class="ch-f" autocomplete="off"><label class="vh" for="ch-text">Your message</label><textarea id="ch-text" name="text" rows="2" maxlength="500" placeholder="Say something to the league">${esc(C.text)}</textarea><button class="btn on" type="submit">Send</button></form>${status()}${pollForm()}
    <p class="note">Everyone with a team in this league can read this, and nobody else can. <a href="#notifications">Choose your alerts</a></p></div>
    ${off.length ? `<div class="card"><h2>People you've blocked</h2><ul class="ch-off">${off.map(n => `<li><span>${esc(n)}</span><button class="btn sm" data-chdo="unblock" data-name="${esc(n)}">Unblock</button></li>`).join('')}</ul><p class="note">You don't see their messages in any league. They aren't told.</p></div>` : ''}`;
}
// Only the messages, around whatever is being typed
function paint() {
  const b = document.getElementById('ch-list'); if (!b || !C.d) return;
  const top = b.scrollTop, box = document.getElementById('ch-pins'), a = document.activeElement, from = a?.closest?.('#ch-list,#ch-pins'), id = from && a.dataset, down = box?.firstElementChild?.nextElementSibling?.scrollTop;
  b.innerHTML = list(); b.scrollTop = top;
  if (box) { box.innerHTML = pins(); const l = box.querySelector('ul'); if (l && down) l.scrollTop = down; }
  if (C.d.msgs.length) document.getElementById('ch-none')?.remove();
  if (id?.chdo) from.querySelector(`[data-chdo="${id.chdo}"][data-id="${id.id}"]${id.k ? `[data-k="${id.k}"]` : ''}`)?.focus({ preventScroll: true });
}
const say = t => { C.msg = t; const m = document.getElementById('ch-msg'); if (m) { m.textContent = t; m.className = `small ${t ? 'ac-ok' : 'mute'}`; } };

/* ---------- events ---------- */
async function send(path, data, ok) {
  if (C.sending) return false;
  C.sending = true; let good = false; const code = C.code;
  try {
    const d = await A.api('full/chat-' + path, { code, n: C.n, ...data });
    if (C.code === code) { const same = C.d && d.blocked.join() === C.d.blocked.join(); C.d = d; C.msg = ok; if (page() === code) same ? paint() : F.route(true); }
    good = true;
  } catch (e) { C.msg = e.message; }
  C.sending = false; say(C.msg);
  return good;
}
document.addEventListener('submit', async e => {
  if (e.target.id === 'ch-poll') {
    e.preventDefault(); const p = C.poll; if (!p || !await send('poll', { q: p.q, opts: p.o, days: p.days }, 'Your poll is up.')) return;
    C.poll = null; C.top = 0; F.route(true); return;
  }
  if (e.target.id !== 'ch-say') return;
  e.preventDefault();
  const x = e.target.elements.text, t = x.value; if (!t.trim()) return;
  if (!await send('say', { text: t }, '')) return;
  const now = document.getElementById('ch-text'); C.text = ''; C.top = 0;
  if (now) { now.value = ''; now.focus({ preventScroll: true }); }
  const b = document.getElementById('ch-list'); if (b) b.scrollTop = 0;
});
document.addEventListener('input', e => { const t = e.target; if (t.id === 'ch-text') C.text = t.value; else if (C.poll && t.closest?.('#ch-poll')) { if (t.id === 'ch-q') C.poll.q = t.value; else if (t.id === 'ch-days') C.poll.days = +t.value; else if (t.dataset.cho) C.poll.o[t.dataset.cho] = t.value; } });
// Enter sends where there's a real keyboard. On a phone it starts a new line, and Shift+Enter does anywhere.
document.addEventListener('keydown', e => {
  if (e.target.id !== 'ch-text' || e.key !== 'Enter' || e.shiftKey || e.isComposing || !matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  e.preventDefault(); e.target.form.requestSubmit();
});
document.addEventListener('scroll', e => { if (e.target.id === 'ch-list') C.top = e.target.scrollTop; }, true);
document.addEventListener('toggle', e => {
  const id = +e.target.dataset?.chm; if (!id) return;
  if (e.target.open) { C.open = id; document.querySelectorAll('.ch-m[open]').forEach(x => { if (x !== e.target) x.open = false; }); } else if (C.open === id) { C.open = 0; C.sure = ''; }
}, true);
document.addEventListener('click', async e => {
  const b = e.target.closest?.('[data-chdo]'); if (!b || !C.d) return;
  const k = b.dataset.chdo, id = +b.dataset.id;
  if (k === 'more') { C.n += 50; await fresh(true); return; }
  if (k === 'unblock') return send('block', { off: b.dataset.name }, `You'll see messages from ${b.dataset.name} again.`);
  if (k === 'poll' || k === 'nopoll' || k === 'option') {
    if (k === 'option') C.poll.o.push(''); else C.poll = k === 'poll' ? { q: '', o: ['', ''], days: 1 } : null;
    F.route(true); document.getElementById(k === 'option' ? `ch-o${C.poll.o.length - 1}` : 'ch-q')?.focus({ preventScroll: true }); return;
  }
  if (k === 'face') { C.face = C.face === id ? 0 : id; paint(); return; }
  if (k === 'react') { C.face = 0; return send('react', { id, k: b.dataset.k, off: b.getAttribute('aria-pressed') === 'true' }, ''); }
  if (k === 'vote') return send('vote', { id, k: +b.dataset.k }, '');
  if (k === 'pin' || k === 'unpin') { C.open = 0; return send('pin', { id, off: k === 'unpin' }, k === 'pin' ? 'Pinned to the top of the chat.' : 'Unpinned.'); }
  if (C.sure !== k + id) { C.sure = k + id; paint(); return; }
  C.sure = ''; C.open = 0;
  send(k, { id }, { delete: 'Message deleted.', close: 'The poll is closed.', report: 'Thanks. We\'ll take a look, and you won\'t see that message again.', block: 'Blocked. You won\'t see their messages in any league.' }[k]);
});

/* ---------- keeping up ---------- */
let asked = 0, asking = false;
async function fresh(all) {
  const code = C.code; asked = performance.now(); asking = true;
  try {
    const d = await A.api(url() + (all || !C.d ? '' : '&key=' + C.d.key));
    if (d.msgs && C.code === code && !C.sending) { C.d = d; paint(); }
  } catch (e) { if (e.code === 403 || e.code === 404) { C.d = null; C.err = e.message; if (page() === code) F.route(true); } } // anything else: try again next time
  finally { asking = false; }
}
setInterval(() => { if (page() && page() === C.code && C.d && !document.hidden && !asking && !C.sending && performance.now() - asked > 6000) fresh(); }, 1000);
document.addEventListener('visibilitychange', () => { asked = 0; });
addEventListener('hashchange', () => { if (page() !== C.code) C.stale = true; }); // coming back asks again, and marks it read

F.leagueChat = { need, body, recap: null };
}
