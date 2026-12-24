/* Send feedback: a button at the top of every league page (and all of Fumbull Fantasy) that opens a short form.
   - The accounts server keeps each note and emails it to whoever runs Fumbull (accounts/feedback.py, which has the limits).
   - It goes with the page you're on, what you're using, and the last script error, all listed in the form before you send it.
   - The form is a dialog outside #view, so a league page that redraws itself never touches what's being typed. */
{
const F = window.Fumbull, { esc } = F, A = F.account, view = document.getElementById('view');
const KINDS = [['bug', 'Something isn\'t working'], ['idea', 'I have an idea'], ['other', 'Something else']];
const S = { kind: 'bug', text: '', reply: false, msg: '', sent: false, busy: false, error: '' };
let dlg = null;
// The Fumbull app's league links only open Fumbull Fantasy, so there's nothing to report on there
const here = () => F.fantasy || !window.FumbullApp && /^(leagues$|league-|bestball)/.test(F.page());
const page = () => '#' + (F.page() || 'home').replace(/(-co)[a-z0-9]{12}$/i, '$1'); // never a co-manager invite's key
const details = () => ({ page: page(), app: (F.fantasy ? 'Fumbull Fantasy' : 'fumbull.com') + (matchMedia('(display-mode: standalone)').matches || navigator.standalone ? ', as an app' : ', in a browser'),
  screen: `${innerWidth} by ${innerHeight}`, error: S.error });

const oops = (m, f, n) => { S.error = `${m}${f ? ` (${String(f).split('/').pop().split('?')[0]}:${n})` : ''}`.slice(0, 200); };
addEventListener('error', e => { if (e.message) oops(e.message, e.filename, e.lineno); });
addEventListener('unhandledrejection', e => oops(e.reason?.message || 'A request failed'));

function form() {
  if (!A.signedIn()) return `<p>Sign in first, so we know who to thank. It's free, and there's no password.</p><div class="controls bb-acts nofilt"><a class="btn on" href="#account" data-fbclose>Sign in</a></div>`;
  if (S.sent) return `<p><b>Got it. Thank you!</b> Every note gets read.</p><div class="controls bb-acts nofilt"><button type="button" class="btn on" data-fbclose>Done</button><button type="button" class="btn" data-fbmore>Send another</button></div>`;
  const d = details();
  return `<form id="fb-form" class="fb-f" autocomplete="off"><label>What kind?<select id="fb-kind">${KINDS.map(([k, l]) => `<option value="${k}" ${k === S.kind ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <label>Your feedback<textarea id="fb-text" rows="5" maxlength="1000" required placeholder="What happened, and what did you expect?">${esc(S.text)}</textarea></label>
    <label class="fb-c"><input type="checkbox" id="fb-reply" ${S.reply ? 'checked' : ''}><span>You can email me back about this</span></label>
    <details class="small"><summary>What gets sent with it</summary><ul><li>Your display name${A.me.user.email ? `, and your email (${esc(A.me.user.email)}) only if you tick the box` : ''}</li><li>This page: ${esc(d.page)}</li><li>${esc(d.app)}, on a ${d.screen} screen</li><li>Your browser's name and version</li>${d.error ? `<li>The last error on this page: ${esc(d.error)}</li>` : ''}</ul></details>
    <p class="small ${S.msg ? 'bad' : 'mute'}" id="fb-msg" role="status">${esc(S.msg)}</p><div class="controls bb-acts nofilt"><button class="btn on" type="submit">Send</button><button type="button" class="btn" data-fbclose>Cancel</button></div></form>`;
}
function draw() { dlg.querySelector('.fb-b').innerHTML = form(); }
async function open() {
  if (!dlg) {
    dlg = document.createElement('dialog'); dlg.className = 'a11y-dlg fb-dlg'; dlg.setAttribute('aria-labelledby', 'fb-h');
    dlg.innerHTML = '<div class="a11y-top"><h2 id="fb-h">Send feedback</h2><button type="button" class="linkbtn" data-fbclose aria-label="Close">✕</button></div><div class="fb-b"></div>';
    document.body.append(dlg);
    dlg.addEventListener('click', e => {
      if (e.target.closest('[data-fbclose]')) dlg.close();
      else if (e.target.closest('[data-fbmore]')) { S.sent = false; draw(); document.getElementById('fb-text').focus(); }
    });
    dlg.addEventListener('input', e => { if (e.target.id === 'fb-text') S.text = e.target.value; else if (e.target.id === 'fb-kind') S.kind = e.target.value; else if (e.target.id === 'fb-reply') S.reply = e.target.checked; });
    dlg.addEventListener('submit', e => { e.preventDefault(); send(); });
    dlg.addEventListener('close', () => document.getElementById('fb-open')?.focus({ preventScroll: true })); // the page may have been redrawn since
  }
  S.sent = false; S.msg = '';
  await A.ensure();
  draw(); if (!dlg.open) dlg.showModal();
  document.getElementById('fb-text')?.focus();
}
async function send() {
  if (S.busy || !S.text.trim()) return;
  S.busy = true; S.msg = ''; const b = dlg.querySelector('[type=submit]'); b.disabled = true;
  try { await A.api('feedback', { kind: S.kind, text: S.text, reply: S.reply, ...details() }); Object.assign(S, { sent: true, text: '', kind: 'bug', reply: false }); }
  catch (e) { S.msg = e.code === 404 ? 'Feedback isn\'t switched on yet. Try again soon.' : e.code ? e.message : 'That didn\'t send. Check your connection and try again.'; }
  S.busy = false; draw();
  dlg.querySelector(S.sent ? '[data-fbclose].btn' : '#fb-text')?.focus();
}

// Every page draws its own banner, so the button goes in after each one is drawn
function button() {
  const w = here() && !document.getElementById('fb-open') && view.querySelector(':scope > .hero > .wrap'); if (!w) return;
  const b = document.createElement('button'); b.type = 'button'; b.id = 'fb-open'; b.className = 'btn sm ghost fb-go'; b.textContent = 'Send feedback'; b.setAttribute('aria-haspopup', 'dialog');
  w.prepend(b);
}
new MutationObserver(button).observe(view, { childList: true });
button();
document.addEventListener('click', e => { if (e.target.closest?.('#fb-open')) open(); });
}
