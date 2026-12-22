/* Survivor pool (#survivor): pick one team to win each week, never the same team twice, and a loss, a tie, or a week
   with no pick ends the run.
   - Accounts, leagues, and join links are the ones pick'em uses (account.js). One entry per person per season, ranked
     against everyone or a private league.
   - The server (/api/survivor in accounts/fumbull_accounts.py) holds the rules, locks each pick at its game's kickoff,
     and keeps everyone's pick private until then. This page only draws what it sends.
   - Until the first season's schedule is out, the page explains the rules and lets people set up a league. */
{
const F = window.Fumbull, { esc } = F, A = F.account;
const S = { w: null, board: null, wk: 0, lg: F.store.get('acctLg', ''), err: '', msg: '', busy: null, who: null, saving: false };
const here = () => location.hash.slice(1).split('?')[0] === 'survivor';
const redraw = () => { if (here()) F.route(true); };
const nick = id => (F.D.T[id]?.name || id).split(' ').pop();
const me = () => A.me?.user?.name || '';
const WHY = { loss: 'lost', tie: 'tied', missed: 'no pick' };
const MARK = { win: '✓', loss: '✗', tie: '=', missed: '✗', void: '–' };
const SAY = { win: 'won', loss: 'lost', tie: 'tied', missed: 'no pick', void: 'called off, safe' };

/* ---------- loading ---------- */
async function load() {
  try {
    const lgs = A.me?.leagues || []; if (S.lg && !lgs.some(l => String(l.id) === S.lg)) S.lg = '';
    [S.w, S.board] = await Promise.all([A.api('survivor/week' + (S.wk ? `?wk=${S.wk}` : '')), A.api('survivor/board' + (S.lg ? `?league=${S.lg}` : ''))]);
    S.wk = S.w.wk || 0; S.err = '';
  } catch (e) { S.err = e.code === 404 ? 'The survivor pool isn\'t switched on yet. Check back soon.' : e.message; }
  S.who = me();
}
const reload = () => S.busy ||= load().finally(() => { S.busy = null; });
function need() {
  const j = new URLSearchParams(location.hash.split('?')[1] || '').get('join'); if (j) F.store.set('acctJoin', j);
  const pre = [A.ensure(), F.PR ? null : F.prLoad()].filter(Boolean);
  if (pre.length) return Promise.all(pre).then(need);
  if (F.store.get('acctJoin', '') && A.named()) return A.join().then(lg => { if (lg) S.lg = lg; S.msg = A.msg; return reload(); });
  return A.up === false || S.who === me() ? null : reload();
}

/* ---------- pieces ---------- */
const youOut = () => S.w.you?.out;
const pickFor = wk => S.w.you?.picks.find(p => p.wk === wk && p.team);
function side(g, t) {
  const p = pickFor(S.w.wk), on = p?.team === t, was = S.w.you?.picks.find(x => x.team === t && x.wk !== S.w.wk), fixed = p?.locked;
  const final = g.st === 'final', res = on && final ? g.win === t ? 'good' : g.win === 'TIE' ? 'tied' : 'bad' : '';
  const T = F.D.T[t], rec = T && F.D.meta.season === S.w.season && T.gp ? `${T.w}-${T.l}${T.t ? `-${T.t}` : ''}` : '';
  const can = A.named() && !youOut() && !g.locked && !fixed && !was?.locked;
  const sub = was ? was.locked ? `Used in week ${was.wk}` : `Planned for week ${was.wk}` : g.split[t] != null ? `${g.split[t]} pick${g.split[t] === 1 ? '' : 's'}` : rec;
  const sc = g.hs == null ? null : t === g.home ? g.hs : g.as;
  return `<button type="button" class="pk-team${on ? ' on' : ''}${res ? ` ${res}` : ''}${g.win === t ? ' won' : ''}${was?.locked ? ' svr-used' : ''}" ${can ? `data-svpick="${esc(t)}"` : 'disabled'} aria-pressed="${on}">
    <b>${esc(t)}</b><span>${esc(T?.name || t)}</span>${sc != null ? `<em>${sc}</em>` : ''}${sub ? `<small>${sub}</small>` : ''}${on ? `<i aria-hidden="true">${{ good: '✓', bad: '✗', tied: '=' }[res] || '●'}</i>` : ''}</button>`;
}
function game(g) {
  const m = F.pickOf?.(g.gid), wp = m?.pick && m.wp != null ? Math.round((m.pick === g.home ? m.wp : 1 - m.wp) * 100) : null;
  const st = g.st === 'final' ? 'Final' : g.st === 'live' ? 'Live, locked' : g.ko == null ? 'Kickoff time not set yet' : g.locked ? 'Locked' : `Locks ${F.koTxt({ ko: new Date(g.ko * 1000).toISOString() })}`;
  return `<div class="card pk-game"><div class="pk-top"><span class="mute small">${esc(st)}</span>${wp ? `<span class="mute small" title="Fumbull's model pick and its chance to win, from the Picks page">🐂 Model: ${esc(m.pick)} ${wp}%</span>` : ''}</div>
    <div class="pk-teams">${side(g, g.away)}<span class="pk-at" aria-hidden="true">@</span>${side(g, g.home)}</div></div>`;
}
// Your season, one box per week; tap one to open that week
function runStrip() {
  const y = S.w.you, by = new Map(y.picks.map(p => [p.wk, p]));
  return `<ol class="svr-run">${S.w.weeks.map(w => { const p = by.get(w), dead = y.out && w > y.out, before = y.start && w < y.start;
    const t = dead ? null : p?.team, res = dead ? null : p?.res;
    const say = res ? `${t ? `${nick(t)}, ` : ''}${SAY[res]}` : t ? `${nick(t)}, ${p.locked ? 'locked in' : 'picked'}` : dead || before ? 'not in' : 'no pick yet';
    return `<li><button type="button" class="svr-wk${w === S.w.wk ? ' on' : ''}${res ? ` ${res}` : ''}${dead || before ? ' off' : ''}" data-svwk="${w}" aria-label="Week ${w}: ${esc(say)}"${w === S.w.wk ? ' aria-current="true"' : ''}>
      <small>Wk ${w}</small>${t ? F.tmb(t) : '<span class="svr-no" aria-hidden="true">–</span>'}<i aria-hidden="true">${res ? MARK[res] : t ? p.locked ? '🔒' : '●' : ''}</i></button></li>`; }).join('')}</ol>`;
}
function mine() {
  const y = S.w.you, b = S.board?.you, p = pickFor(S.w.cur);
  const used = new Set(y.picks.filter(x => x.team).map(x => x.team)), left = Object.keys(F.D.T).filter(t => !used.has(t)).sort();
  const status = !y.start ? 'Not entered yet' : y.out ? `Out in week ${y.out} (${WHY[y.why]})` : S.board?.over ? 'Survived the season' : 'Still in';
  return `<div class="card"><h2>Your run</h2><div class="kv pk-sum"><div><span>Status</span><b class="${y.out ? 'bad' : y.start ? 'good' : ''}">${status}</b></div><div><span>Weeks survived</span><b>${y.n}</b></div>
    ${y.out || S.board?.over ? '' : `<div><span>Week ${S.w.cur} pick</span><b>${p ? esc(nick(p.team)) : 'None yet'}</b></div>`}${b && y.start ? `<div><span>Rank</span><b>${b.rank} of ${S.board.players}</b></div>` : ''}</div>
    ${runStrip()}${y.out || S.board?.over ? '' : `<details class="svr-left"><summary>${left.length} teams left to use</summary><div>${left.map(t => F.tmb(t, 1)).join(' ')}</div></details>`}</div>`;
}
function board() {
  const B = S.board; if (!B) return '';
  const lg = S.lg && A.me?.leagues.find(l => String(l.id) === S.lg);
  const rows = B.rows.map(r => { const cur = r.picks.find(p => p.wk === B.wk) || (r.me && S.w.you?.picks.find(p => p.wk === B.wk && p.team));
    const now = !r.start ? '' : r.out ? '' : cur?.team ? F.tmb(cur.team, 1) : r.in ? 'Hidden until kickoff' : 'No pick yet';
    return `<tr class="${r.me ? 'me' : ''}"><td>${r.start ? r.rank : '–'}</td><td class="l">${A.who(r)}${r.me ? ' <span class="mute small">(you)</span>' : ''}</td>
      <td class="l">${!r.start ? '<span class="mute">Not entered</span>' : r.out ? `<span class="bad">Out, week ${r.out}</span> <span class="mute small">(${WHY[r.why]})</span>` : '<span class="good">Still in</span>'}</td><td><b>${r.n}</b></td>
      ${B.over ? '' : `<td class="l">${now ? /^</.test(now) ? now : `<span class="mute small">${now}</span>` : ''}</td>`}
      <td class="l"><span class="svr-picks">${r.picks.map(p => `<span class="svr-p ${p.res || ''}" title="Week ${p.wk}: ${p.team ? esc(F.D.T[p.team]?.name || p.team) : 'no pick'}${p.res && p.res !== 'missed' ? `, ${SAY[p.res]}` : ''}">${p.team ? F.tmb(p.team, 1) : '<b>–</b>'}<i>${MARK[p.res] || ''}</i>${p.res ? `<span class="vh">${SAY[p.res]}</span>` : ''}</span>`).join('')}</span></td></tr>`; }).join('');
  return `<div class="head"><h2>${lg ? esc(lg.name) : 'Leaderboard'}</h2><span class="mute small">${B.players ? `${B.alive} of ${B.players} still in` : ''}</span></div>
    ${B.rows.length ? `<div class="card flush scroll"><table><thead><tr><th>Rank</th><th class="l">Player</th><th class="l">Status</th><th>Weeks survived</th>${B.over ? '' : `<th class="l">Week ${B.wk}</th>`}<th class="l">Picks so far</th></tr></thead><tbody>${rows}</tbody></table></div>` : '<p class="mute">Nobody has entered yet. Be the first.</p>'}
    ${B.you && !B.rows.some(r => r.me) ? `<p class="mute small">You: ${B.you.rank} of ${B.players}, ${B.you.n} week${B.you.n === 1 ? '' : 's'} survived</p>` : ''}`;
}
const rules = () => `<div class="card"><h2>How it works</h2><ul class="svr-rules">
  <li><b>Pick one team to win each week.</b> If it wins, you're through to the next week.</li>
  <li><b>Never the same team twice.</b> Use a favorite early and it's gone for the rest of the season.</li>
  <li><b>One loss and you're out.</b> A tie or a week without a pick ends your run too.</li>
  <li><b>Picks lock at that game's kickoff.</b> Until then you can change yours, and nobody else can see it. You can also plan later weeks ahead.</li>
  <li><b>Most weeks survived wins.</b> You can start in any week, but week 1 gives you the most to play for. Players level at the top share the win.</li></ul></div>`;

/* ---------- page ---------- */
function view() {
  const hero = `<section class="hero ink"><div class="wrap"><a class="crumb" href="#pickem">← Pick'em</a><h1>Survivor pool</h1><p>Pick one team to win each week, and never the same team twice. One loss and you're out. Free, with private leagues for friends.</p></div></section>`;
  const wrap = x => `${hero}<section class="sec"><div class="wrap">${x}</div></section>`, msg = S.msg ? `<p class="ac-ok" role="status">${esc(S.msg)}</p>` : '';
  if (A.up === false) return wrap(`<div class="stack">${A.gate()}${rules()}</div>`);
  if (!S.w) return S.err ? wrap(`<div class="stack"><div class="card"><h2>The survivor pool didn't load</h2><p>${esc(S.err)}</p><button class="btn" data-svretry="1">Try again</button></div>${rules()}</div>`) : hero + F.loadingHTML('Loading the survivor pool…');
  const lg = S.lg && A.me?.leagues.find(l => String(l.id) === S.lg);
  if (!S.w.open) return wrap(`<div class="stack">${msg}<div class="card"><h2>Opens with the ${S.w.season} schedule</h2><p>The first pool starts in week 1 of the ${S.w.season} season. You can make picks as soon as the NFL's schedule is out, usually in May.</p>
    <p>Playing with friends? ${A.me?.leagues.length ? 'Your private leagues work here too, so everyone in them is ready to go.' : 'Start a private league now, and it will be ready when the pool opens.'}</p><div class="controls"><a class="btn on" href="#account">${A.me?.leagues.length ? 'Your leagues' : 'Start a private league'}</a><a class="btn" href="#pickem">Play pick'em now</a></div></div>${rules()}</div>`);
  const W = S.w, y = W.you;
  const controls = `<div class="controls"><label class="small">Week <select id="sv-wk">${W.weeks.map(w => `<option value="${w}"${w === W.wk ? ' selected' : ''}>Week ${w}</option>`).join('')}</select></label>
    ${A.named() ? `<label class="small">Leaderboard <select id="sv-lg">${A.leagueOpts(S.lg)}</select></label>${lg ? `<button class="btn sm" data-svinvite="${esc(lg.code)}">Copy invite link</button>` : ''}` : ''}<a class="btn sm" href="#account">${A.named() ? 'Leagues and account' : 'Sign in'}</a></div>`;
  const gate = A.named() ? '' : A.gate('Sign in to enter the survivor pool. You can look at the games and the leaderboard without an account.');
  const p = pickFor(W.wk), tip = !y || y.out || !A.named() ? '' : p?.locked ? `Your week ${W.wk} pick is locked in: ${nick(p.team)}.` : p ? `You picked the ${nick(p.team)}. Tap another team to change it, or tap it again to clear it.` : W.games.some(g => !g.locked) ? 'Tap the team you think is the safest bet to win.' : '';
  return wrap(`${controls}<div class="stack">${msg}${S.err ? `<p class="mute" role="status">${esc(S.err)}</p>` : ''}${gate}${y && A.named() ? mine() : ''}
    <div class="head"><h2>Week ${W.wk} games</h2></div>${tip ? `<p class="mute">${esc(tip)}</p>` : ''}<div class="pk-games">${W.games.map(game).join('')}</div>${board()}${rules()}
    <p class="note">One entry per person, the same one in every league you're in. Results use live final scores first, then the official nflverse numbers. If the NFL calls a game off, a pick on it is safe but doesn't add a week. Pick counts show once a game kicks off.</p></div>`);
}

/* ---------- events ---------- */
async function pick(t) {
  if (S.saving) return; S.saving = true;
  const W = S.w, was = W.you?.picks.find(p => p.team === t && p.wk !== W.wk), clear = pickFor(W.wk)?.team === t;
  try { await A.api('survivor/pick', { wk: W.wk, team: clear ? '' : t });
    S.msg = clear ? `Week ${W.wk} pick cleared.` : `Saved: ${nick(t)} in week ${W.wk}.${was ? ` That pick moved from week ${was.wk}, so week ${was.wk} needs a new one.` : ''}`;
  } catch (e) { S.msg = e.message === 'Failed to fetch' ? 'Couldn\'t reach Fumbull, so that pick isn\'t saved. Check your connection and try again.' : e.message; }
  S.saving = false; await reload(); redraw();
  document.querySelector(`[data-svpick="${CSS.escape(t)}"]`)?.focus({ preventScroll: true });
}
const go = wk => { S.wk = wk; S.msg = ''; reload().then(redraw); };
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-svpick],[data-svwk],[data-svretry],[data-svinvite]'); if (!b) return;
  const d = b.dataset;
  if (d.svpick) pick(d.svpick);
  else if (d.svwk) go(+d.svwk);
  else if (d.svretry) reload().then(redraw);
  else if (d.svinvite) { const link = `https://fumbull.com/#survivor?join=${d.svinvite}`; await navigator.clipboard?.writeText(link).then(() => { S.msg = 'Invite link copied.'; }, () => { S.msg = link; }); redraw(); }
});
document.addEventListener('change', e => {
  if (e.target.id === 'sv-wk') go(+e.target.value);
  else if (e.target.id === 'sv-lg') { S.lg = e.target.value; F.store.set('acctLg', S.lg); reload().then(redraw); }
});
addEventListener('hashchange', () => { S.msg = ''; if (!here()) { S.who = null; S.wk = 0; } }); // fresh numbers on the next visit
// While games are on, new results every minute
setInterval(() => { if (here() && !document.hidden && S.w?.open && S.w.games.some(g => g.st === 'live' || (g.st !== 'final' && g.ko && g.ko * 1000 <= Date.now()))) reload().then(redraw); }, 60000);

F.pages.push({ id: 'survivor', match: h => h === 'survivor', nav: 'games', need, view });
(F.slots.gamesTop ||= []).push(() => F.D.meta.season >= 2027 ? '<a class="card tv-home" href="#survivor"><b>🛟 Survivor pool</b><span>Pick one team to win each week, never the same team twice. One loss and you\'re out. Free, with private leagues for friends.</span><span class="tv-go">Make your pick</span></a>' : '');
F.search.push(q => /surviv|knockout|eliminat|last (one|man) standing|\bpool/.test(q) ? [{ href: '#survivor', l: 'Survivor pool', s: 'One team a week, never the same team twice, with private leagues' }] : []);
}
