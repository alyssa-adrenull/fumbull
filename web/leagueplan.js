/* Co-managers and the draft day planner in full fantasy leagues. The server's side is accounts/league_plan.py, which has the rules.
   - R.S.L.invite is your team's open invite, and #league-<code>-co<key> is the page its link opens (leagues.js sends it here).
   - R.S.L.plan is draft day, until the draft starts: {set: when it is, times: [[id, when, teams that can, teams that can't], ...]}.
     bestball.js puts it in the lobby, and leaguekeep.js on an offseason's home page. Everyone sees times in their own time zone.
   - Everything is sent through the draft room's send(), because both work before there's a season. */
{
const F = window.Fumbull, { esc } = F, A = F.account, R = F.draftRoom, X = { inv: null };
const when = t => F.dtf(undefined, { weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(new Date(t * 1000));
const short = t => F.dtf(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(t * 1000));
const names = (L, is) => is.map(i => esc(L.teams[i].name)).join(', ').replace(/, ([^,]*)$/, is.length > 2 ? ', and $1' : ' and $1');
const linkOf = L => `${F.fantasy ? location.origin : 'https://fumbull.com'}/#league-${L.code}-co${L.invite}`;

/* ---------- co-managers ---------- */
function mateCard(L) {
  const t = L.teams[L.mine], boss = t.user === A.me?.user?.name;
  const body = !boss ? `<p>You run this team with <b>${esc(t.user || '')}</b>. You can each do everything for it, but only they can change who the co-manager is.</p>`
    : t.co ? `<p><b>${esc(t.co)}</b> runs this team with you.</p><div class="controls bb-acts nofilt"><button class="btn" data-lpmate="remove">${R.S.sure === 'comate' ? 'Yes, remove them' : 'Remove co-manager'}</button></div>`
    : L.invite ? `<p>Send this link to one friend. Whoever accepts it first is your co-manager. It works for a week.</p><p class="lp-link">${esc(linkOf(L))}</p><div class="controls bb-acts nofilt"><button class="btn on" data-lpmate="share">Share the link</button><button class="btn" data-lpmate="cancel">Cancel the invite</button></div>`
    : `<p>Run your team with a friend. They can set lineups, make claims and trades, and draft, the same as you. If you ever leave, the team is theirs.</p><div class="controls bb-acts nofilt"><button class="btn" data-lpmate="invite">Invite a co-manager</button></div>`;
  return `<div class="card" id="lp-mate"><h2>Co-manager</h2>${body}</div>`;
}
async function loadInvite(code, key) {
  const k = code + key + (A.me?.user?.name || '');
  try { X.inv = { k, ...await A.api(`bestball/mate?code=${code}&key=${key}`) }; } catch (e) { X.inv = { k, err: e.message }; }
}
const needInvite = (code, key) => X.inv?.k === code + key + (A.me?.user?.name || '') ? null : loadInvite(code, key);
function inviteView(code) {
  const L = R.S.L, v = X.inv || {}, home = `<p><a class="btn" href="#league-${code}">Go to the league</a></p>`;
  const gate = A.gate('Sign in to run this team together. It\'s free, and there\'s no password.');
  const body = !L ? F.empty('This league didn\'t load', esc(R.S.err || 'Check the link and try again.')) : v.err ? `<div class="card"><h2>This invite doesn't work</h2><p>${esc(v.err)}</p>${home}</div>`
    : L.mine != null ? `<div class="card"><h2>${L.teams[L.mine].name === v.team ? 'This is your own invite' : 'You already have a team here'}</h2><p>${L.teams[L.mine].name === v.team ? 'Send the link to the friend you want to run your team with.' : 'Each person can run one team in a league.'}</p>${home}</div>`
    : `<div class="card"><h2>Run ${esc(v.team)} with ${esc(v.user)}</h2><p>You'd be co-managers. Either of you can set the lineup, make claims and trades, and draft, and you'll both get the team's alerts.</p>${gate || '<div class="controls bb-acts nofilt"><button class="btn on" data-lpmate="accept">Join the team</button></div>'}</div>`;
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#leagues">← Leagues</a><h1>${L ? esc(L.name) : 'Fantasy league'}</h1><p>Co-manager invite</p></div></section><section class="sec"><div class="wrap"><div class="stack"><p class="${R.S.msg ? 'ac-ok' : 'mute small'}" id="bb-msg" role="status">${esc(R.S.msg)}</p>${body}</div></div></section>`;
}

/* ---------- draft day ---------- */
const until = t => { const m = Math.round((t - Date.now() / 1000) / 60), n = (k, w) => `in ${k} ${w}${k === 1 ? '' : 's'}`; return m <= 0 ? 'now' : m < 90 ? n(m, 'minute') : m < 2160 ? n(Math.round(m / 60), 'hour') : n(Math.round((new Date(t * 1000).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 864e5), 'day'); };
const alerts = () => (F.turnAlerts?.() === 'off' ? ' <a href="#notifications">Turn on notifications</a> to get the reminders.' : '');
const form = (vote, set) => `<form id="bb-plan" class="ac-form"><label>${vote ? 'Day and time' : 'Another time'} <input id="bb-plan-at" name="at" type="datetime-local" required></label><button class="btn${vote ? ' on' : ''}" type="submit" value="add">${vote || 'Add to the vote'}</button><button class="btn" type="submit" value="set">${set}</button></form>`;
function planCard(L) {
  const P = L.plan; if (!P) return '';
  if (P.set) return `<div class="card fl-note" id="lp-plan"><h2>Draft day: ${when(P.set)}</h2><p>${P.set * 1000 > Date.now() ? `That's ${until(P.set)}. Everyone gets a reminder the day before, an hour before, and when it's time.${alerts()}` : `It's draft time.${L.owner ? ' Start the draft when everyone is here.' : ' The commissioner starts it.'}`}</p>${L.owner ? `<div class="controls bb-acts nofilt"><button class="btn" data-lpplan="clear">${R.S.sure === 'planclear' ? 'Yes, pick a new time' : 'Change the time'}</button></div>` : ''}</div>`;
  if (!P.times.length) return L.owner ? `<div class="card" id="lp-plan"><h2>Plan draft day</h2><p>Suggest a few times, and everyone says which ones work. Or set the time yourself. Either way, the league gets reminders.</p>${form('Put it to a vote', 'Set it now')}</div>` : '';
  const people = L.teams.map((t, i) => i).filter(i => !L.teams[i].bot), best = Math.max(...P.times.map(x => x[2].length)), few = Math.min(...P.times.filter(x => x[2].length === best).map(x => x[3].length));
  const row = ([id, t, yes, no]) => {
    const wait = people.filter(i => !yes.includes(i) && !no.includes(i)), mine = yes.includes(L.mine) ? 1 : no.includes(L.mine) ? 0 : null, gone = t * 1000 < Date.now();
    const vote = (v, label) => `<button class="btn sm${mine === v ? ' on' : ''}" data-lpvote="${v}" data-id="${id}" aria-pressed="${mine === v}">${label}</button>`;
    return `<li><div><b>${short(t)}</b>${best > 1 && yes.length === best && no.length === few ? ' <span class="pill good">Best so far</span>' : ''}<small>${yes.length ? `Works for ${names(L, yes)}` : 'Works for nobody yet'}${no.length ? `. Not for ${names(L, no)}` : ''}${wait.length ? `. Waiting on ${wait.length > 4 ? `${wait.length} teams` : names(L, wait)}` : ''}</small></div><div class="lp-acts">${gone ? '<span class="mute small">Already passed</span>' : L.mine != null ? vote(1, 'Works') + vote(0, 'Doesn\'t work') : ''}${L.owner ? `${gone ? '' : `<button class="btn sm" data-lpplan="set" data-id="${id}">${R.S.sure === 'planset' + id ? 'Yes, draft then' : 'Pick this one'}</button>`}<button class="btn sm ghost" data-lpplan="drop" data-id="${id}" aria-label="Take ${short(t)} off the list">✕</button>` : ''}</div></li>`;
  };
  return `<div class="card" id="lp-plan"><h2>When should we draft?</h2><ul class="lp-times">${P.times.map(row).join('')}</ul><p class="note">Times are in your own time zone. Each team gets one vote on every time, and the commissioner picks.${alerts()}</p>${L.owner ? `${form('', 'Set it without a vote')}` : ''}</div>`;
}

/* ---------- events ---------- */
const plan = (body, ok) => R.send('plan', body, ok).then(r => { F.leaguePlan.sync(r); return r; });
document.addEventListener('click', async e => {
  const b = e.target.closest?.('[data-lpmate],[data-lpplan],[data-lpvote]'), L = R.S.L; if (!b || !L) return;
  const d = b.dataset, id = +d.id, mine = d.lpvote && L.plan.times.find(x => x[0] === id)?.[+d.lpvote ? 2 : 3].includes(L.mine);
  if (d.lpvote) return plan({ do: 'vote', id, yes: mine ? null : d.lpvote === '1' });
  if (d.lpplan === 'set') { if (R.sure('planset' + id)) plan({ do: 'set', id }, 'Draft day is set, and everyone has been told.'); return; }
  if (d.lpplan === 'clear') { if (R.sure('planclear')) plan({ do: 'clear' }); return; }
  if (d.lpplan) return plan({ do: d.lpplan, id });
  if (d.lpmate === 'share') {
    const url = linkOf(L);
    if (navigator.share) { navigator.share({ title: L.name, text: `Run ${L.teams[L.mine].name} with me in ${L.name}`, url }).catch(() => {}); return; }
    b.textContent = await (navigator.clipboard?.writeText(url) || Promise.reject()).then(() => 'Link copied', () => 'Copy it from above'); return;
  }
  if (d.lpmate === 'remove' && !R.sure('comate')) return;
  const key = d.lpmate === 'accept' ? /-co([a-z0-9]{12})$/i.exec(F.page())?.[1] : undefined;
  const r = await R.send('mate', { do: d.lpmate, key }, { accept: 'You\'re on the team.', remove: 'They\'re off your team.', cancel: 'Invite canceled.' }[d.lpmate] || '');
  F.leaguePlan.sync(r, d.lpmate === 'accept');
  if (r && key) { X.inv = null; location.hash = 'league-' + r.code; }
});
document.addEventListener('submit', e => {
  if (e.target.id !== 'bb-plan') return;
  e.preventDefault();
  const x = e.target.elements.at, at = Math.floor(new Date(x.value).getTime() / 1000), how = e.submitter?.value || 'add'; if (!at) return;
  x.value = ''; document.activeElement?.blur();
  plan({ do: how, at }, how === 'set' ? 'Draft day is set, and everyone has been told.' : 'Added. Everyone can vote on it now.');
});
F.leaguePlan = { mateCard, planCard, needInvite, inviteView, short, sync() {} }; // leagues.js sets sync, which keeps a season's pages in step
}
