/* League chat (#league-<code>-chat), for everyone with a team in a full fantasy league. leagues.js puts it on the page.
   - The accounts server (accounts/league_chat.py) keeps the messages. A message is [id, who, team, mine, when, kind, text or facts],
     newest first. The Bull's have no "who", and the page writes his words: a recap is leagues.js's bullLines(), through F.leagueChat.recap.
   - The list is drawn newest first in a column that runs upward, so it opens at the bottom and stays there as messages arrive.
   - While the page is in view it asks for news every six seconds with the key it has, so most answers are tiny. Only the list is
     redrawn then, so a half-written message is never lost. */
{
const F = window.Fumbull, { esc } = F, A = F.account;
const C = { code: '', who: null, d: null, err: '', msg: '', n: 50, text: '', open: 0, sure: '', top: 0, busy: null, sending: false, stale: false };
const me = () => A.me?.user?.name || '';
const page = () => (/^league-([A-Z0-9]{6,12})-chat$/i.exec(F.page()) || [])[1]?.toUpperCase() || '';
const time = t => { const d = new Date(t * 1000), now = new Date(); return F.dtf(undefined, { ...d.toDateString() === now.toDateString() ? {} : { month: 'short', day: 'numeric' }, hour: 'numeric', minute: '2-digit' }).format(d); };
const url = () => `full/chat?code=${C.code}&n=${C.n}${document.hidden ? '' : '&look=1'}`;

async function load(code) {
  if (C.code !== code) Object.assign(C, { d: null, n: 50, text: '', open: 0, sure: '', top: 0, msg: '' });
  C.code = code; C.who = me(); C.err = ''; C.stale = false;
  try { C.d = await A.api(url()); } catch (e) { C.d = null; C.err = e.message; }
}
const need = code => C.code === code && C.who === me() && !C.stale ? null : me() ? C.busy ||= load(code).finally(() => { C.busy = null; }) : (Object.assign(C, { code, who: '', d: null, err: '', stale: false }), null);

/* ---------- drawing ---------- */
const ask = (k, yes, no) => C.sure === k ? yes : no;
function menu([id, who, , mine]) {
  const acts = [mine || C.d.boss ? `<button class="btn sm" data-chdo="delete" data-id="${id}">${ask('delete' + id, 'Yes, delete it', 'Delete')}</button>` : '',
    who && !mine ? `<button class="btn sm" data-chdo="report" data-id="${id}">${ask('report' + id, 'Yes, report it', 'Report')}</button><button class="btn sm" data-chdo="block" data-id="${id}">${ask('block' + id, `Yes, block ${esc(who)}`, `Block ${esc(who)}`)}</button>` : ''].join('');
  return acts && `<details class="ch-m" data-chm="${id}" ${C.open === id ? 'open' : ''}><summary aria-label="Options for ${who ? esc(who) + '\'s' : 'the Bull\'s'} message">⋯</summary><div>${acts}</div></details>`;
}
function item(m) {
  const [, who, team, mine, at, kind, x] = m;
  if (kind && !['recap', 'grades'].includes(kind)) return ''; // something newer than this page
  const graded = kind === 'grades', said = graded ? `<p>I graded the draft. One of you made me proud, and one of you made me hungry. <a href="#league-${C.code}-grades">See every grade and roast</a></p>` : kind ? F.leagueChat.recap?.(x.wk)?.map(p => `<p>${p}</p>`).join('') || `<p>Week ${x.wk} is final. My recap is on the <a href="#league-${C.code}-awards">Awards page</a>.</p>` : `<p>${esc(x)}</p>`;
  return `<li class="ch-i${mine ? ' mine' : ''}${kind ? ' bull' : ''}">${kind ? '<img src="/bull-still.svg" width="46" height="30" alt="">' : ''}<div class="ch-b"><div class="ch-h"><b>${graded ? 'The Bull\'s draft grades' : kind ? `The Bull's week ${x.wk} recap` : mine ? 'You' : esc(who || 'Someone')}</b>${team && !mine ? `<span class="mute">${esc(team)}</span>` : ''}<time class="mute">${time(at)}</time>${menu(m)}</div>${said}</div></li>`;
}
const list = () => C.d.msgs.map(item).join('') + (C.d.more ? '<li class="ch-more"><button class="btn sm" data-chdo="more">Show earlier messages</button></li>' : '');
const status = () => `<p class="small ${C.msg ? 'ac-ok' : 'mute'}" id="ch-msg" role="status">${esc(C.msg)}</p>`;
function body() {
  const gate = A.gate('Sign in to read and write in your league\'s chat. It\'s free, and there\'s no password.'); if (gate) return gate;
  if (!C.d) return F.empty('The chat didn\'t load', esc(C.err || 'Check your connection and reload the page.'));
  setTimeout(() => { const b = document.getElementById('ch-list'); if (b && C.top) b.scrollTop = C.top; }, 0);
  const off = C.d.blocked;
  return `<div class="card ch"><h2>League chat</h2>
    <ul class="ch-l" id="ch-list" tabindex="0" aria-label="Messages, newest first">${list() || ''}</ul>${C.d.msgs.length ? '' : '<p class="mute" id="ch-none">Nobody has said anything yet. Go first.</p>'}
    <form id="ch-say" class="ch-f" autocomplete="off"><label class="vh" for="ch-text">Your message</label><textarea id="ch-text" name="text" rows="2" maxlength="500" placeholder="Say something to the league">${esc(C.text)}</textarea><button class="btn on" type="submit">Send</button></form>${status()}
    <p class="note">Everyone with a team in this league can read this, and nobody else can. <a href="#notifications">Choose your alerts</a></p></div>
    ${off.length ? `<div class="card"><h2>People you've blocked</h2><ul class="ch-off">${off.map(n => `<li><span>${esc(n)}</span><button class="btn sm" data-chdo="unblock" data-name="${esc(n)}">Unblock</button></li>`).join('')}</ul><p class="note">You don't see their messages in any league. They aren't told.</p></div>` : ''}`;
}
// Only the messages, around whatever is being typed
function paint() {
  const b = document.getElementById('ch-list'); if (!b || !C.d) return;
  const top = b.scrollTop, id = document.activeElement?.closest?.('.ch-l') && document.activeElement.dataset;
  b.innerHTML = list(); b.scrollTop = top;
  if (C.d.msgs.length) document.getElementById('ch-none')?.remove();
  if (id?.chdo) b.querySelector(`[data-chdo="${id.chdo}"][data-id="${id.id}"]`)?.focus({ preventScroll: true });
}
const say = t => { C.msg = t; const m = document.getElementById('ch-msg'); if (m) { m.textContent = t; m.className = `small ${t ? 'ac-ok' : 'mute'}`; } };

/* ---------- events ---------- */
async function send(path, data, ok) {
  if (C.sending) return false;
  C.sending = true; let good = false; const code = C.code;
  try {
    const d = await A.api('full/chat-' + path, { code, ...data });
    if (C.code === code) { const same = C.d && d.blocked.join() === C.d.blocked.join(); C.d = d; C.n = 50; C.msg = ok; if (page() === code) same ? paint() : F.route(true); }
    good = true;
  } catch (e) { C.msg = e.message; }
  C.sending = false; say(C.msg);
  return good;
}
document.addEventListener('submit', async e => {
  if (e.target.id !== 'ch-say') return;
  e.preventDefault();
  const x = e.target.elements.text, t = x.value; if (!t.trim()) return;
  if (!await send('say', { text: t }, '')) return;
  const now = document.getElementById('ch-text'); C.text = ''; C.top = 0;
  if (now) { now.value = ''; now.focus({ preventScroll: true }); }
  const b = document.getElementById('ch-list'); if (b) b.scrollTop = 0;
});
document.addEventListener('input', e => { if (e.target.id === 'ch-text') C.text = e.target.value; });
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
  if (C.sure !== k + id) { C.sure = k + id; paint(); return; }
  C.sure = ''; C.open = 0;
  send(k, { id }, { delete: 'Message deleted.', report: 'Thanks. We\'ll take a look, and you won\'t see that message again.', block: 'Blocked. You won\'t see their messages in any league.' }[k]);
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
