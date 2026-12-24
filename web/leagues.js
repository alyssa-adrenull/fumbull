/* Full fantasy leagues (#leagues, and #league-<code> with -chat, -sunday, -team, -matchups, -tape, -awards, -power, -odds, -players, -watch, -trades, -schedule, -rivals, -wrap, -history, -draft, -grades, -settings, and -log;
     -sheet is the draft cheat sheet, before the draft).
   - The chat page is leaguechat.js, through F.leagueChat. It works in the lobby and during the draft too.
   - In testing: the server only lets a few accounts start one (M.can), and anyone with a league's link can join it.
   - The lobby and the draft room are bestball.js's, through F.draftRoom. Once the draft is over this file draws the season.
   - The accounts server (/api/full, accounts/full_leagues.py) has the rules and everything about the season. H is what it sends:
     teams (by place in the draft order, which is how everything else points at them), table, games, and every team's lineup for
     week H.at. A lineup row is [id, name, position, NFL team, spot or null, points, stat line, state, projection, opponent, kickoff].
     State: next (replay, not played yet), later, live, played, out, or off (no game this week).
   - The page asks again every 30 seconds with the key it has, so most answers are tiny.
   - Keeper and dynasty leagues: leaguekeep.js (K) draws their offseason, when H.off is true, and everything about draft picks.
   - Team looks, rivalry week, and the season wrap-up are in leaguefun.js, which this file calls FUN.
   - Draft grades, power rankings, and playoff odds are in leaguerank.js, which this file calls RANK.
   - The commissioner log and fixes to past weeks are in leagueboss.js, which this file calls BOSS.
   - The trade helper and pickup picks are in leaguehelp.js, which this file calls HELP.
   - Cheat sheets are in leaguelists.js, which this file calls LISTS.
   - Practice leagues replay last season: the commissioner moves the weeks along with Play and Run waivers. */
{
const F = window.Fumbull, { esc } = F, A = F.account, R = F.draftRoom, { lab, SPOTS } = R, CH = F.leagueChat, LISTS = F.leagueLists;
const FITS = { FLEX: ['RB', 'WR', 'TE'], SFLEX: ['QB', 'RB', 'WR', 'TE'] }, HURT = ['IR', 'Out'];
const TABS = [['', 'League home'], ['chat', 'League chat'], ['sunday', 'Sunday screen'], ['team', 'Your team'], ['matchups', 'Matchups'], ['tape', 'Watch the tape'], ['awards', 'Awards'], ['power', 'Power rankings'], ['odds', 'Playoff odds'], ['players', 'Players'], ['watch', 'Watchlist'], ['trades', 'Trades'], ['sheet', 'Draft cheat sheet'], ['schedule', 'Schedule and playoffs'], ['rivals', 'Rivalry week'], ['wrap', 'Season wrap-up'], ['history', 'League history'], ['draft', 'Draft results'], ['grades', 'Draft grades'], ['settings', 'Settings'], ['log', 'Commissioner log']];
const S = { H: null, chk: false, by: 'pos', code: '', who: null, wk: 0, err: '', msg: '', busy: null, sending: false, see: null, mv: null, game: null, P: null, pV: '', pT: '', W: null, wV: '', aw: 0, tw: 0, tape: null, past: null, riv: '', pos: 'ALL', q: '', own: 'free', sort: 'proj', show: 25, add: null, out: '', bid: '', to: null, give: [], get: [], cut: [], yes: null, as: null, sure: '', kp: null };
const f2 = n => (n ?? 0).toFixed(2), f1 = n => (n ?? 0).toFixed(1);
const PAGE = /^league-([A-Z0-9]{6,12})(?:-(chat|sunday|team|matchups|tape|awards|power|odds|players|watch|sheet|trades|schedule|rivals|wrap|history|draft|grades|settings|log|co[A-Z0-9]{12}))?$/i;
const at = () => { const m = PAGE.exec(F.page()); return m ? { code: m[1].toUpperCase(), tab: (m[2] || '').toLowerCase() } : { code: '', tab: '' }; };
const me = () => A.me?.user?.name || '';
const link = tab => `#league-${S.code}${tab ? '-' + tab : ''}`;
const when = t => F.dtf(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(t * 1000));
const day = t => F.dtf(undefined, { month: 'short', day: 'numeric' }).format(new Date(t * 1000));
const here = () => /^leagues$|^league-/.test(F.page());

/* ---------- loading ---------- */
async function load(code) {
  try { S.H = await A.api(`full/home?code=${code}${S.wk ? '&wk=' + S.wk : ''}`); S.err = ''; }
  catch (e) { S.err = e.message; if (S.code !== code) S.H = null; }
  S.code = code; S.who = me();
}
async function loadPlayers() {
  const v = S.code + S.H.key;
  try { S.P = (await A.api('full/players?code=' + S.code)).players; } catch (e) { S.P = null; S.msg = e.message; }
  S.pV = v; S.pT = S.code + S.H.v;
}
async function loadAwards() {
  const v = S.code + S.H.v;
  try { S.W = (await A.api('full/awards?code=' + S.code)).weeks; } catch { S.W = null; }
  S.wV = v;
}
const ready = L => L?.kind === 'full' && (L.st === 'done' || R.offseason(L)); // whether there's a season, or an offseason, to show
const once = f => S.busy ||= f().finally(() => { S.busy = null; });
function clear() { Object.assign(S, { H: null, chk: false, wk: 0, see: null, mv: null, game: null, P: null, pV: '', pT: '', W: null, wV: '', aw: 0, tw: 0, tape: null, past: null, riv: '', add: null, to: null, give: [], get: [], cut: [], yes: null, as: null, sure: '', msg: '', err: '', kp: null }); }
function needHub() {
  const w = A.me === undefined ? A.ensure() : null;
  return w ? w.then(needHub) : R.mineStale() ? once(R.loadMine) : null;
}
function need() {
  const { code, tab } = at(); if (!code) return needHub();
  const first = R.need(); if (first) return first.then(need);
  const L = R.S.L; if (L?.kind === 'full' && tab === 'chat') { const w = CH.need(code); if (w) return w.then(need); }
  if (tab.startsWith('co')) return F.leaguePlan.needInvite(code, tab.slice(2));
  if (!ready(L)) return null;
  if (S.H && S.code === code && S.H.off !== R.offseason(L)) clear(), S.code = ''; // the draft is over, or it's the offseason now
  if (S.code !== code) { clear(); return once(() => load(code)).then(need); }
  if (S.who !== me()) return once(() => load(code)).then(need);
  if ((tab === 'players' || tab === 'trades') && S.H && !F.mvReady()) return F.mvLoad().then(need);
  if (tab === 'trades' && S.H && !S.H.off && !S.H.over && S.pT !== S.code + S.H.v) return once(loadPlayers); // for the trade helper
  if ((tab === 'players' || tab === 'watch') && S.H && !S.H.off && S.pV !== S.code + S.H.key) return once(loadPlayers);
  if ((tab === 'awards' || tab === 'chat' || !tab) && S.H && !S.H.off && S.wV !== S.code + S.H.v) return once(loadAwards);
  if (S.H && !S.H.off && RANK.need(tab)) return once(RANK.need(tab)).then(need);
  if (S.H && BOSS.need(tab)) return once(BOSS.need(tab)).then(need);
  if (tab === 'wrap' && S.H && !S.H.off && FUN.needWrap()) return once(FUN.needWrap());
  if (tab === 'history' && S.H && S.past?.k !== S.code + S.H.v) return once(loadPast);
  if (tab === 'tape' && S.H && tapeWeek() && S.tape?.k !== tapeKey()) return once(loadTape);
  return null;
}
// Redraw without losing what's being typed or picked
function redraw() {
  if (!here()) return;
  const v = document.getElementById('view'), a = document.activeElement, id = a?.id && v.contains(a) ? a.id : '', sel = id && a.matches('input, textarea') && a.type !== 'number' ? [a.selectionStart, a.selectionEnd] : null;
  const kept = [...v.querySelectorAll('form[id^="fl-"] [name], #bb-plan [name]')].map(x => [x.form.id, x.name, x.value]), ids = [...v.querySelectorAll('.scroll')].map(x => x.scrollLeft);
  F.route(true);
  kept.forEach(([f, n, val]) => { const x = document.getElementById(f)?.elements[n]; if (x) x.value = val; });
  v.querySelectorAll('.scroll').forEach((x, i) => { if (ids[i]) x.scrollLeft = ids[i]; });
  const b = id && document.getElementById(id); if (b) { b.focus({ preventScroll: true }); if (sel) try { b.setSelectionRange(...sel); } catch { /* not a text box */ } }
}
async function send(path, body, ok = '') {
  if (S.sending) return false;
  S.sending = true; S.sure = '';
  let good = false;
  try { const r = await A.api('full/' + path, { code: S.code, ...body }); if (S.wk && S.wk !== r.wk) await load(S.code); else S.H = r; S.msg = ok; good = true; }
  catch (e) { S.msg = e.message; if (e.code === 409) await load(S.code); }
  S.sending = false; redraw();
  document.getElementById('fl-msg')?.scrollIntoView({ block: 'nearest' });
  return good;
}
const sure = k => { if (S.sure === k) return true; S.sure = k; redraw(); return false; };

/* ---------- shared pieces ---------- */
const H = () => S.H, T = i => S.H.teams[i], myTeam = () => S.as ?? S.H.mine;
const nm = i => i == null ? 'Bye' : esc(T(i).name);
const pl = (id, name) => F.D.P[id] ? F.pLink(F.D.P[id]) : esc(name);
const brief = r => { const t = esc(r[2] === 'DEF' ? r[1].split(' ').at(-2) + ' D/ST' : F.shortName(r[1])); return F.D.P[r[0]] ? `<a href="#p-${esc(r[0])}">${t}</a>` : t; };
const inj = id => { const s = S.H.inj[id]; return s ? ` <span class="pill ${HURT.includes(s) ? 'bad' : 'q'}">${s === 'Questionable' ? 'Q' : s === 'Doubtful' ? 'D' : s}</span>` : ''; };
const rec = r => `${r.w}-${r.l}${r.t ? `-${r.t}` : ''}`;
const row = i => S.H.table.find(r => r.i === i);
const msg = () => `<p class="${S.msg ? 'ac-ok' : 'mute small'}" id="fl-msg" role="status">${esc(S.msg)}</p>`;
const locked = r => ['live', 'played', 'out'].includes(r[7]);
const slots = () => R.S.L.cfg.slots;
const lines = i => S.H.lines[i];
const size = i => lines(i).filter(r => r[4] !== 'IR').length;
const active = () => !S.H.over;
// Share of a live player's game still to play: from the live scoreboard's clock, or else from how long ago it kicked off
const gameLeft = r => {
  const g = Object.entries(F.LIVE || {}).find(([k, g]) => g.st === 'live' && g.el != null && k.split('_').slice(2).includes(r[3]))?.[1];
  return Math.min(1, Math.max(.02, g ? 1 - g.el / 3600 : 1 - (Date.now() / 1000 - (r[10] || 0)) / 11400));
};
const projOf = i => lines(i).filter(r => r[4] && r[4] !== 'IR').reduce((t, r) => t + (r[7] === 'played' || r[7] === 'out' ? r[5] || 0 : r[7] === 'live' ? (r[5] || 0) + (r[8] || 0) * gameLeft(r) : r[8] || 0), 0) + (S.H.adj[i] || 0);
const K = F.leagueKeep({ S, R, H, T, nm, pl, lab, f1, link, size, sure, send, active, lines, myTeam, inj, here, redraw, takeCard, activity: n => activity(n), fun: () => FUN, unread: () => unread(), reload: () => load(S.code).then(redraw) });
const kindOf = w => w < S.H.pstart ? '' : w === 17 ? 'Championship week' : w === 16 ? 'Semifinals' : 'First playoff round';
const closed = () => S.H.at !== S.H.wk || S.H.over;
const scoreOf = i => S.H.score[i];
const showing = () => closed() || S.H.live; // whether the week on screen has points to show
const place = (g, k) => (g[3] === 'reg' ? rec(row(g[k])) : `${F.ord(T(g[k]).seed)} seed`);
const statusLine = () => { const h = S.H; return h.off ? 'Offseason, waiting for the draft' : h.over ? h.champ == null ? 'Drafted too late for a season' : `Season over. ${nm(h.champ)} won it all` : `Week ${h.wk}${kindOf(h.wk) ? `, ${kindOf(h.wk).toLowerCase()}` : ''}`; };

/* ---------- league home ---------- */
function gameCard(g, open) {
  const [wk, a, b, kind, ap, bp, done] = g, now = wk === S.H.at, pts = (i, p) => done ? p : now && showing() ? scoreOf(i) : null;
  if (b == null) return `<div class="fl-g"><div class="fl-gt"><b>${FUN.tn(a)}</b><small>${place(g, 1)}</small><em class="mute">Bye</em></div></div>`;
  const [x, y] = [pts(a, ap), pts(b, bp)];
  const side = (i, k, p, q) => `<div class="fl-gt${done && p > q ? ' won' : ''}${i === S.H.mine ? ' mine' : ''}"><b>${FUN.tn(i)}</b><small>${place(g, k)}</small><em>${p == null ? (now && active() ? `<span class="mute" title="Projected">${f1(projOf(i))} proj</span>` : '–') : f2(p)}</em></div>`;
  return `<button type="button" class="fl-g${open ? ' on' : ''}" data-flgame="${a}" aria-pressed="${!!open}">${kind === 'low' ? `<small class="fl-k">🥄 ${wk === 17 ? 'Last place game' : 'Loser\'s bracket'}</small>` : kind === 'third' ? '<small class="fl-k">Third place</small>' : wk === 17 && kind === 'po' ? '<small class="fl-k">Championship</small>' : FUN.isRivalry(g) ? '<small class="fl-k">⚔️ Rivalry week</small>' : ''}${side(a, 1, x, y)}${side(b, 2, y, x)}</button>`;
}
const weekGames = w => S.H.games.filter(g => g[0] === w);
function replayCard() {
  const h = S.H; if (!R.S.L.practice || h.over) return '';
  if (h.live) return `<div class="card"><h2>Week ${h.wk} is being played for real</h2><p>This practice league has caught up with the NFL. Players lock at kickoff, points come in live, and the week closes by itself the Wednesday after its last game.${h.hold && h.run ? ` Waivers run ${when(h.run)}.` : ''}</p></div>`;
  const weeks = Array.from({ length: Math.max(0, h.can - h.wk + 1) }, (_, k) => h.wk + k), faab = h.rules.waivers !== 'none';
  return `<div class="card fl-replay"><h2>Practice: replaying ${h.season}</h2><p>${h.hold ? `Week ${h.wk - 1} is scored, and players are on waivers. Put in claims, then ${h.owner ? 'run waivers' : 'the commissioner runs waivers'}.` : `Set your lineup for week ${h.wk}. ${h.owner ? 'When everyone is ready, play the week' : 'The commissioner plays the week when everyone is ready'}, and it's scored with ${h.season}'s real stats.`}</p>
    ${h.owner ? `<div class="controls bb-acts nofilt">${h.hold && faab ? '<button class="btn on" data-flboss="waivers">Run waivers</button>' : ''}<button class="btn${h.hold && faab ? '' : ' on'}" data-flboss="play">${S.sure === 'play' ? `Yes, play week ${h.wk}` : `Play week ${h.wk}`}</button>${weeks.length > 1 ? `<label class="small">Or play through <select id="fl-to">${weeks.slice(1).map(w => `<option value="${w}">week ${w}</option>`).join('')}</select></label><button class="btn" data-flboss="to">${S.sure === 'to' ? 'Yes, play them all' : 'Go'}</button>` : ''}</div><p class="note">Playing a week runs any waiver claims first, and can't be undone.</p>` : ''}</div>`;
}
function takeCard() {
  const h = S.H; if (h.mine != null || h.over) return '';
  const gate = A.gate('Sign in to take over a team in this league. It\'s free, and there\'s no password.'), open = h.teams.filter(t => t.bot);
  if (!open.length) return '<p class="mute">You\'re looking at this league as a visitor.</p>';
  return gate || `<div class="card"><h2>Take over a team</h2><p>${open.length === 1 ? 'One team has' : `${open.length} teams have`} no manager. Pick one and it's yours, with its roster and record.</p><form id="fl-take" class="ac-form" autocomplete="off">${F.select('id="fl-tid" name="tid"', 'Team', open.map(t => [t.id, `${t.name} (${rec(row(h.teams.indexOf(t)))})`]), open[0].id)}<label class="grow">New team name <input id="fl-tname" name="name" minlength="3" maxlength="30" required value="${esc(me())}"></label><button class="btn on" type="submit">Take over</button></form></div>`;
}
function standings() {
  const h = S.H, po = h.rules.po, faab = h.rules.waivers === 'faab', ord = h.rules.waivers === 'order';
  return `<div class="card flush scroll"><h2>Standings</h2><table class="nocut"><thead><tr><th>#</th><th class="l">Team</th><th class="l ph-x">Manager</th><th>Record</th><th>Points for</th><th class="ph-x">Against</th><th class="ph-x">Streak</th>${faab ? '<th class="ph-x">Budget</th>' : ord ? '<th class="ph-x">Waiver order</th>' : ''}</tr></thead><tbody>${h.table.map((r, k) => { const t = T(r.i);
    return `<tr class="${r.i === h.mine ? 'me' : ''}${k === po - 1 && po < h.teams.length ? ' fl-cut' : ''}"><td>${k + 1}</td><td class="l"><a href="${link('team')}" data-flsee="${r.i}">${FUN.mark(r.i)} <b>${esc(t.name)}</b></a>${h.champ === r.i ? ' 🏆' : ''}</td><td class="l ph-x">${t.bot ? '<span class="mute">No manager</span>' : R.who(t)}</td><td><b>${rec(r)}</b></td><td>${f2(r.pf)}</td><td class="ph-x">${f2(r.pa)}</td><td class="ph-x">${r.run || '–'}</td>${faab ? `<td class="ph-x">$${t.budget}</td>` : ord ? `<td class="ph-x">${t.prio}</td>` : ''}</tr>`; }).join('')}</tbody></table><p class="note">The top ${po} make the playoffs, which start in week ${h.pstart}. Equal records are split by points for.</p></div>`;
}
const list = xs => xs.map(x => `<b>${esc(x)}</b>`).join(', ').replace(/, ([^,]*)$/, xs.length > 2 ? ', and $1' : ' and $1');
function said([, , , kind, i, d]) {
  const t = i == null ? '' : `<b>${nm(i)}</b>`, by = d.boss ? ' <span class="mute small">(by the commissioner)</span>' : '', out = d.out ? ` and dropped <b>${esc(d.out)}</b>` : '';
  const why = d.boss && d.why ? `. <span class="mute">Reason: ${esc(d.why)}</span>` : '';
  const swap = () => `${t} gets ${list(d.get)}, and <b>${nm(d.to)}</b> gets ${list(d.give)}`;
  return ({
    add: () => `${t} added <b>${esc(d.name)}</b>${out}${by}`, drop: () => `${t} dropped <b>${esc(d.name)}</b>${by}`,
    claim: () => `${t} claimed <b>${esc(d.name)}</b>${d.bid != null ? ` for $${d.bid}` : ''}${out}${d.lost.length ? `, over ${d.lost.map(([j, b]) => `${nm(j)}${d.bid != null ? ` ($${b})` : ''}`).join(', ')}` : ''}`,
    miss: () => `Your claim for <b>${esc(d.name)}</b> didn't go through. ${esc(d.why)}`,
    trade: () => `Trade: ${swap()}${d.cut.length ? `. Dropped to make room: ${list(d.cut)}` : ''}`, agreed: () => `Trade agreed, under review until ${when(d.due)}: ${swap()}`,
    no: () => `<b>${nm(d.to)}</b> declined your trade offer`, off: () => `A trade between ${t} and <b>${nm(d.to)}</b> fell through. ${esc(d.why)}`, veto: () => `The commissioner blocked a trade between ${t} and <b>${nm(d.to)}</b>`,
    champ: () => `${t} won the league 🏆`, last: () => `${t} finished last 🥄`, mate: () => `<b>${esc(d.who)}</b> joined ${t} as a co-manager`, join: () => `${t} has a new manager <span class="mute small">(was ${esc(d.was)})</span>`, removed: () => `The commissioner removed ${esc(d.was || 'a manager')} from ${t}`,
    score: () => `The commissioner set ${t}'s week ${d.at} correction to ${d.pts > 0 ? '+' : ''}${d.pts} points${d.was ? `, from ${d.was > 0 ? '+' : ''}${d.was}` : ''}`, budget: () => `The commissioner set ${t}'s waiver budget to $${d.n}${d.was == null ? '' : `, from $${d.was}`}`,
    rules: () => BOSS.rules(d) || `The commissioner changed the rules: ${d.waivers ? `${{ faab: 'waiver bidding on', order: 'waiver bidding off', none: 'waivers off' }[d.waivers]}, ` : ''}trade review ${d.review ? `${d.review} hours` : 'off'}, ${d.deadline ? `deadline week ${d.deadline}` : 'no trade deadline'}${d.rivalry == null ? '' : d.rivalry ? `, rivalry week in week ${d.rivalry}` : ', no rivalry week'}${d.losers == null ? '' : d.losers ? ', loser\'s bracket on' : ', no loser\'s bracket'}`,
    cut: () => `<b>${esc(d.name)}</b> was cut, because ${t} had too many players`, keeps: () => `The commissioner picked keepers for ${t}`, kind: () => `The commissioner changed what carries over: ${esc(K.kindText(d).replace(/^./, x => x.toLowerCase()))}` }[kind] || (() => BOSS.line(kind, i, d) || FUN.logLine(kind, i, d)))() + why;
}
const activity = n => `<div class="card"><h2>Activity</h2>${S.H.log.length ? `<ul class="fl-log">${S.H.log.slice(0, n).map(x => `<li><span>${said(x)}</span><small class="mute">${x[1] ? `Week ${x[1]}` : 'Offseason'}, ${day(x[2])}</small></li>`).join('')}</ul>` : '<p class="mute">Nothing yet. Adds, drops, waiver claims, trades, and anything the commissioner changes show up here.</p>'}</div>`;
const unread = () => S.H.chat ? `<div class="card fl-note fl-row"><p><b>${S.H.chat} new ${S.H.chat === 1 ? 'message' : 'messages'}</b> in the league chat.</p><a class="btn" href="${link('chat')}">Read ${S.H.chat === 1 ? 'it' : 'them'}</a></div>` : '';
function home() {
  const h = S.H, w = h.over ? 17 : h.wk, gs = weekGames(h.at), waiting = h.trades.filter(x => x.st === 'offered' && x.b === h.mine).length;
  return `${h.champ != null ? `<div class="card fl-champ">${F.cupSVG || ''}<div><h2>${nm(h.champ)} won the league</h2><p>${R.S.L.practice ? `This was practice, so it doesn't count.${h.owner ? ' You can restart the season with the same draft from Settings.' : ''}` : h.champ === h.mine ? 'Congratulations! The trophy is in the trophy case on your profile.' : `Congratulations${T(h.champ).user ? `, ${R.who(T(h.champ))}` : ''}!`}${h.last == null ? '' : ` ${h.last === h.mine ? 'You' : nm(h.last)} finished last 🥄`}</p></div></div>` : h.over ? `<div class="card"><h2>No season to play</h2><p>This draft finished after the ${h.season} fantasy season was too far along.</p></div>` : ''}
    ${waiting ? `<div class="card fl-note"><p><b>You have ${waiting === 1 ? 'a trade offer' : `${waiting} trade offers`}.</b> <a href="${link('trades')}">See ${waiting === 1 ? 'it' : 'them'}</a></p></div>` : ''}${unread()}${FUN.wrapCard()}${nextSeason()}${K.tooMany()}${newbie() ? '' : gameDay()}${FUN.rivalCard()}${lastResult()}${RANK.homeCard()}${replayCard()}${takeCard()}
    ${gs.length ? `<div class="card"><div class="head"><h2>Week ${h.at}${kindOf(w) ? `: ${kindOf(w).toLowerCase()}` : ''}${h.on ? ' <span class="pill good">Live</span>' : ''}</h2></div><div class="fl-gs">${gs.map(g => gameCard(g)).join('')}</div><p class="note">Pick a matchup to see both lineups.</p></div>` : ''}
    ${recap(awardWeeks()[0])}${lastAwards()}${standings()}${activity(12)}`;
}

/* ---------- weekly awards and ratings ---------- */
const its = n => `${f2(n)} points`;
const AWARDS = { // icon, name, and what it was for, from [kind, teams, number, extra]
  best: ['🏆', 'Best starting lineup', its], worst: ['🥶', 'Worst starting lineup', its], star: ['⭐', 'Top starter', (n, x) => `${esc(x)}, ${its(n)}`],
  sharp: ['🧠', 'Sharpest manager', n => `Got ${n}% of the points their best possible lineup would have scored`], bench: ['🪑', 'Most points left on the bench', n => `${its(n)} more with their best possible lineup`],
  close: ['😅', 'Closest win', (n, x) => `Beat ${nm(x)} by ${f2(n)}`], rout: ['💥', 'Biggest win', (n, x) => `Beat ${nm(x)} by ${f2(n)}`], tough: ['💔', 'Toughest loss', n => `Scored ${f2(n)} and still lost`],
};
const awardCards = xs => `<ul class="fl-aws">${xs.map(([k, ts, n, x]) => `<li class="fl-aw${ts.includes(S.H.mine) ? ' mine' : ''}"><i aria-hidden="true">${AWARDS[k][0]}</i><div><small>${AWARDS[k][1]}</small><b>${ts.map(nm).join(', ').replace(/, ([^,]*)$/, ts.length > 2 ? ', and $1' : ' and $1')}</b><span>${AWARDS[k][2](n, x)}</span></div></li>`).join('')}</ul>`;
const awardWeeks = () => Object.keys(S.W || {}).map(Number).sort((a, b) => b - a);
const awardWeek = () => { const ws = awardWeeks(); return ws.includes(S.aw) ? S.aw : ws[0]; };
function lastAwards() {
  const w = awardWeeks()[0]; if (!w) return '';
  return `<div class="card"><h2>Week ${w} awards</h2>${awardCards(S.W[w].awards.filter(([k]) => ['best', 'worst', 'star'].includes(k)))}<p class="note"><a href="${link('awards')}">See every award and team rating</a></p></div>`;
}
function awards() {
  const h = S.H, ws = awardWeeks(), w = awardWeek();
  if (!w) return S.W ? F.empty('No awards yet', 'They come out each time a week closes.') : F.empty('The awards didn\'t load', 'Check your connection and reload the page.');
  const sum = h.teams.map((t, i) => { const r = { i, avg: 0, n: 0 }; for (const x of ws) { const y = S.W[x].rate.find(z => z[0] === i); if (y) { r.avg += y[1]; r.n++; } for (const [k, ts] of S.W[x].awards) if (ts.includes(i)) r[k] = (r[k] || 0) + 1; } r.avg = r.n ? r.avg / r.n : 0; return r; }).sort((a, b) => b.avg - a.avg);
  const team = i => `<td class="l"><a href="${link('team')}" data-flsee="${i}">${FUN.mark(i)} <b>${nm(i)}</b></a></td>`, mine = i => i === h.mine ? ' class="me"' : '', cols = Object.keys(AWARDS);
  return `${recap(w)}<div class="card"><h2>Week ${w} awards</h2>${awardCards(S.W[w].awards)}</div>
    <div class="card flush scroll"><h2>Week ${w} team ratings</h2><table class="nocut"><thead><tr><th>#</th><th class="l">Team</th><th>Rating</th><th>Points</th><th class="ph-x">Best possible</th><th class="ph-x">Lineup</th></tr></thead><tbody>${S.W[w].rate.map(([i, n, p, most, share], k) => `<tr${mine(i)}><td>${k + 1}</td>${team(i)}<td><b>${n}</b></td><td>${f2(p)}</td><td class="ph-x">${f2(most)}</td><td class="ph-x">${share}%</td></tr>`).join('')}</tbody></table><p class="note">Out of 100. Half is a team's points next to the week's top score, and half is how close its starters came to its best possible lineup.</p></div>
    <div class="card flush scroll"><h2>Season so far</h2><table class="nocut"><thead><tr><th class="l stk">Team</th><th>Average rating</th>${cols.map(k => `<th title="${AWARDS[k][1]}"><span aria-hidden="true">${AWARDS[k][0]}</span><span class="vh">${AWARDS[k][1]}</span></th>`).join('')}</tr></thead><tbody>${sum.map(r => `<tr${mine(r.i)}>${team(r.i).replace('"l"', '"l stk"')}<td><b>${r.n ? f1(r.avg) : '–'}</b></td>${cols.map(k => `<td>${r[k] || '<span class="mute">–</span>'}</td>`).join('')}</tr>`).join('')}</tbody></table><p class="note">${cols.map(k => `${AWARDS[k][0]} ${AWARDS[k][1]}`).join(', ')}.</p></div>`;
}

/* ---------- watch the tape: why a matchup went the way it did ---------- */
const doneWeeks = () => [...new Set(S.H.games.filter(g => g[6] && g[2] != null).map(g => g[0]))].sort((a, b) => b - a);
const tapeWeek = () => { const ws = doneWeeks(); return ws.includes(S.tw) ? S.tw : ws[0]; };
const tapeKey = () => `${S.code}-${tapeWeek()}-${S.H.v}`;
async function loadTape() {
  const k = tapeKey(), w = tapeWeek();
  const [t, plays] = await Promise.all([A.api(`full/home?code=${S.code}&wk=${w}`).catch(() => null), fetch(`data/bigplays/${S.H.season}-${String(w).padStart(2, '0')}.json`).then(r => r.ok ? r.json() : null).catch(() => null)]);
  S.tape = { k, w, plays, lines: t?.lines };
}
const points = r => r?.[5] || 0, short = r => `<b>${esc(r[2] === 'DEF' ? r[1].split(' ').at(-2) + ' D/ST' : F.shortName(r[1]))}</b>`;
// The most a lineup could have scored, hindsight included. Fills spots the way the server's bb_lineup does.
function hindsight(rows) {
  const room = { ...slots() }, used = new Set(), free = rows.filter(r => r[4] !== 'IR').sort((a, b) => points(b) - points(a)); let sum = 0;
  for (const fit of [p => p, p => FITS.FLEX.includes(p) && 'FLEX', p => FITS.SFLEX.includes(p) && 'SFLEX']) for (const r of free) { const s = fit(r[2]); if (s && !used.has(r) && room[s] > 0 && (points(r) > 0 || r[4])) { room[s]--; used.add(r); sum += points(r); } }
  return { sum, fresh: [...used].filter(r => !r[4]).length };
}
// Each starting spot with who was in it, for one team's rows
function spotsOf(rows) {
  const left = rows.filter(r => r[4] && r[4] !== 'IR');
  return SPOTS.flatMap(s => Array.from({ length: slots()[s] }, () => { const k = left.findIndex(r => r[4] === s); return [s, k < 0 ? null : left.splice(k, 1)[0]]; }));
}
// The one bench player who would have added the most, and who they should have started over
function oneSwap(rows) {
  let best = null;
  for (const [s, r] of spotsOf(rows)) for (const b of rows.filter(x => !x[4])) if ((FITS[s] || [s]).includes(b[2])) { const n = points(b) - points(r); if (n > 0 && n > (best?.n || 0)) best = { n, s, r, b }; }
  return best;
}
// The week's big plays by either team's starters: [{q, t, said, a, b}], a and b being what each side got from it in this league's scoring
function tapePlays(A_, B_) {
  const P = R.S.L.cfg.pts, on = rows => new Map(rows.filter(r => r[4] && r[4] !== 'IR').map(r => [r[0], r[2]])), [x, y] = [on(A_), on(B_)];
  const got = (side, who) => Object.entries(who).reduce((t, [id, s]) => side.has(id) ? t + Object.entries(s).reduce((n, [k, v]) => n + v * (P[k] || 0), 0) + (side.get(id) === 'TE' ? (s.rec || 0) * (P.recte || 0) : 0) : t, 0);
  return Object.values(S.tape.plays || {}).flatMap(g => g.map(([q, t, said, who]) => ({ q, t, said, a: got(x, who), b: got(y, who) }))).filter(p => p.a || p.b);
}
function tape() {
  const h = S.H, w = tapeWeek(), t = S.tape;
  if (!w) return F.empty('No tape yet', 'Once a week closes, this page shows what decided each matchup.');
  if (!t?.lines) return F.empty('The tape didn\'t load', 'Check your connection and reload the page.');
  const gs = weekGames(w).filter(g => g[2] != null), g = gs.find(x => S.game != null && (x[1] === S.game || x[2] === S.game)) || gs.find(x => x[1] === h.mine || x[2] === h.mine) || gs[0];
  const flip = g[2] === h.mine, [a, b, p, q] = flip ? [g[2], g[1], g[5], g[4]] : [g[1], g[2], g[4], g[5]], yours = a === h.mine;
  const [X, Y] = [t.lines[a], t.lines[b]], gap = Math.round(Math.abs(p - q) * 100) / 100, won = p > q, tie = !gap, [win, lose, WR, LR, wp, lp] = won ? [a, b, X, Y, p, q] : [b, a, Y, X, q, p];
  const you = i => i === h.mine, name = i => you(i) ? 'you' : `<b>${nm(i)}</b>`, Name = i => you(i) ? 'You' : `<b>${nm(i)}</b>`, whose = i => you(i) ? 'your' : `<b>${nm(i)}</b>'s`, Whose = i => you(i) ? 'Your' : `<b>${nm(i)}</b>'s`;
  const plays = tapePlays(X, Y), swing = z => won ? z.a - z.b : z.b - z.a, big = plays.reduce((m, z) => !m || swing(z) > swing(m) ? z : m, null);
  // Points by position, and where the winner gained the most
  const sums = SPOTS.filter(s => slots()[s]).map(s => [s, ...[X, Y].map(rs => rs.filter(r => r[4] === s).reduce((n, r) => n + points(r), 0))]), edge = z => won ? z[1] - z[2] : z[2] - z[1], top = sums.reduce((m, z) => edge(z) > edge(m) ? z : m);
  const swap = oneSwap(LR), most = hindsight(LR), most2 = most.sum + (lp - LR.filter(r => r[4] && r[4] !== 'IR').reduce((n, r) => n + points(r), 0));
  const why = []; // [weight, icon, title, what happened]
  if (!tie) {
    const over = z => z.r ? `${short(z.b)} (${f2(points(z.b))}) over ${short(z.r)} (${f2(points(z.r))})` : `${short(z.b)} (${f2(points(z.b))}) in the empty ${lab(z.s)} spot`;
    if (swap && swap.n > gap) why.push([3, '🪑', 'One lineup call', `Starting ${over(swap)} would have won it for ${name(lose)} by ${f2(swap.n - gap)}.`]);
    else if (most2 > wp) why.push([most.fresh > 2 ? .9 : 2.5, '🪑', 'The win was on the bench', `${Whose(lose)} best possible lineup scored ${f2(most2)}, enough to win. It would have taken ${most.fresh} ${most.fresh === 1 ? 'player' : 'players'} from the bench.`]);
    else why.push([0, '🪑', 'The bench couldn\'t have saved it', swap ? `Even ${whose(lose)} best possible lineup scored ${f2(most2)}, still ${f2(wp - most2)} short.` : `${Name(lose)} started ${you(lose) ? 'your' : 'their'} best possible lineup.`]);
    if (big && swing(big) > 0) why.push([swing(big) > gap ? 2 : .5, '🎬', swing(big) > gap ? 'One play was the difference' : 'The biggest play', `${esc(big.said)}: ${/^(8|11\.|18\.)/.test(f2(swing(big))) ? 'an' : 'a'} ${f2(swing(big))}-point swing to ${name(win)}${swing(big) > gap ? `, and the final margin was ${f2(gap)}` : ''}.`]);
    if (edge(top) > 0) why.push([edge(top) > gap ? 1.5 : 1, '📋', `${lab(top[0])} decided it`.replace('decided it', edge(top) > gap ? 'decided it' : 'was the biggest edge'), `${Name(win)} got ${f2(won ? top[1] : top[2])} points there, and ${name(lose)} got ${f2(won ? top[2] : top[1])}.`]);
    const star = WR.filter(r => r[4] && r[4] !== 'IR').sort((m, n) => points(n) - points(m))[0]; if (star) why.push([.2, '⭐', 'The star', `${short(star)} scored ${f2(points(star))} for ${name(win)}${star[6] ? ` (${esc(star[6])})` : ''}.`]);
    why.sort((m, n) => n[0] - m[0]);
  }
  const cut = k => plays.filter(z => z[k] > 0).sort((m, n) => n[k] - m[k]).slice(0, 4), clock = z => `${z.q > 4 ? 'OT' : `Q${z.q}`} ${z.t.replace(/^0/, '')}`;
  const reel = (k, i) => `<div><h3${you(i) ? ' class="fl-me"' : ''}>${nm(i)}</h3><ul class="fl-reel">${cut(k).map(z => `<li><div>${esc(z.said)}<small>${clock(z)}</small></div><em>+${f2(z[k])}</em></li>`).join('') || '<li class="mute small">No big plays</li>'}</ul></div>`;
  const head = tie ? `${yours ? 'You' : `<b>${nm(a)}</b>`} and ${nm(b)} tied` : yours ? won ? 'Why you won' : 'Why you lost' : `Why ${nm(lose)} lost`;
  return `<div class="card fl-tape"><div class="fl-vs"><div class="${yours ? 'mine' : ''}"><small class="fl-side">${rec(row(a))}</small><b>${FUN.tn(a)}</b><em>${f2(p)}</em></div><div><small class="fl-side">${rec(row(b))}</small><b>${FUN.tn(b)}</b><em>${f2(q)}</em></div></div>
      <h2>${head}</h2>${tie ? '<p>Not a single play, sit, or start separated them.</p>' : `<ol class="fl-why">${why.map(([, ic, ti, tx], k) => `<li class="${k ? '' : 'lead'}"><i aria-hidden="true">${ic}</i><div>${k ? '' : '<small>What swung it</small>'}<h3>${ti}</h3><p>${tx}</p></div></li>`).join('')}</ol>`}</div>
    ${t.plays ? `<div class="card"><h2>The biggest plays</h2><div class="fl-two fl-reels">${reel('a', a)}${reel('b', b)}</div><p class="note">What each play was worth to that team's starters, by this league's scoring. A quarterback and receiver on the same team both count.</p></div>` : ''}
    <div class="card flush scroll"><h2>Spot by spot</h2><table class="nocut fl-names"><thead><tr><th class="l">Spot</th><th${yours ? ' class="fl-me"' : ''}>${nm(a)}</th><th>${nm(b)}</th><th>Edge</th></tr></thead><tbody>${sums.map(([s, m, n]) => `<tr><td class="l">${lab(s)}</td><td>${f2(m)}</td><td>${f2(n)}</td><td><b class="${m >= n ? 'fl-up' : 'fl-dn'}">${m > n ? '+' : m < n ? '−' : ''}${f2(Math.abs(m - n))}</b></td></tr>`).join('')}</tbody></table></div>
    ${gs.length > 1 ? `<div class="card"><h2>Week ${w} matchups</h2><div class="fl-gs">${gs.map(z => gameCard(z, z === g)).join('')}</div><p class="note">Pick any matchup to watch its tape.</p></div>` : ''}`;
}

/* ---------- the Bull's weekly recap ---------- */
// Written ahead of time and filled in from the week's awards. Everyone in a league reads the same one, and a line doesn't come
// back until the others in its set have had a turn. T: teams, n: a number, x: another team or a player.
const BULL = {
  open: [w => `Snort. Stomp. Week ${w} is in the books, and I've watched the tape.`, w => `I charged through every box score in week ${w} so you don't have to.`, w => `The dust has settled on week ${w}. Most of it was mine.`,
    w => `Gather round the pasture. We need to talk about week ${w}.`, w => `I chewed on week ${w} all night, and I have notes.`, w => `Week ${w} is over. Some of you managed a team. Some of you just managed.`],
  best: [(T, n) => `${T} put up ${n}, the most in the league, and will be mentioning it at every meal until Sunday.`, (T, n) => `${T} led the herd with ${n}. Take a lap. Not in the good pasture.`, (T, n) => `Nobody touched ${T} this week. ${n} points, and I felt every hoof.`,
    (T, n) => `${n} points for ${T}. I'd clap, but, you know. Hooves.`, (T, n) => `${T} scored ${n} and made it look like grazing.`, (T, n) => `Top of the field: ${T}, with ${n}. Somebody ring a cowbell.`],
  star: [(T, n, x) => `${x} did the heavy lifting, with ${n} for ${T}.`, (T, n, x) => `${x} dropped ${n} for ${T}. Get that player some fresh hay.`, (T, n, x) => `The best starter anywhere was ${x}: ${n} points for ${T}.`,
    (T, n, x) => `${x} saw red and scored ${n} for ${T}.`, (T, n, x) => `Tip your horns to ${x}, who gave ${T} ${n} points.`, (T, n, x) => `${x} went for ${n}. ${T} mostly had to watch, which is the dream.`],
  close: [(T, n, x) => `${T} got past ${x} by ${n}. I've had sneezes bigger than that.`, (T, n, x) => `Only ${n} separated ${T} and ${x}. ${x} will be thinking about that in the shower.`, (T, n, x) => `${T} beat ${x} by ${n}, a win by a whisker, and I know whiskers.`,
    (T, n, x) => `${n}. That's how close ${x} came to beating ${T}. Be nice to ${x} today.`, (T, n, x) => `${T} squeezed through the gate ahead of ${x} by ${n}.`, (T, n, x) => `If you heard a scream, that was ${x}, losing to ${T} by ${n}.`],
  rout: [(T, n, x) => `${T} trampled ${x} by ${n}. I looked away, and I'm a bull.`, (T, n, x) => `${T} beat ${x} by ${n}. That's not a matchup, that's a stampede.`, (T, n, x) => `Somebody check on ${x}, who lost to ${T} by ${n}.`,
    (T, n, x) => `${T} over ${x} by ${n}. The china shop had a better week.`, (T, n, x) => `${x} showed up. ${T} showed up ${n} points more.`, (T, n, x) => `${T} ran ${x} clean out of the pasture, by ${n}.`],
  tough: [(T, n) => `${T} scored ${n} and still lost. The schedule has no heart.`, (T, n) => `Pour one out at the trough for ${T}: ${n} points, and nothing to show for it.`, (T, n) => `${n} points should win you something. All ${T} won is my sympathy.`,
    (T, n) => `Wrong week to run into the wrong team: ${T} lost with ${n}.`, (T, n) => `${T} did almost everything right, scored ${n}, and lost anyway. That's football.`, (T, n) => `${T} lost with ${n}. I'd file a complaint, but I ate the form.`],
  worst: [(T, n) => `${T} scored ${n}. We'll speak of it once, here, and then never again.`, (T, n) => `Down at the muddy end of the field, ${T} finished with ${n}.`, (T, n) => `${T} managed ${n}. I've seen livelier fence posts.`,
    (T, n) => `And then there's ${T}, with ${n}. It's a long season. Usually that's a comfort.`, (T, n) => `${n} points for ${T}. The lineup was set. That's the nicest thing I can say.`, (T, n) => `${T} scored ${n}, and the cows have stopped making eye contact.`],
  bench: [(T, n) => `${T} left ${n} points on the bench. That bench deserves a raise.`, (T, n) => `${T} had ${n} more points sitting down. There's a button for that. It's called Startabull.`, (T, n) => `The best team in week-long naps: ${T}'s bench, hiding ${n} extra points.`,
    (T, n) => `${n} points stayed in the barn for ${T}.`, (T, n) => `${T} benched ${n} points. Unstartabull behavior.`, (T, n) => `Hindsight says ${T} could have had ${n} more. Hindsight never sets its lineup on time, either.`],
  rival: [(T, n, x) => `Rivalry week belongs to ${T}, who beat ${x} by ${n}. Frame it.`, (T, n, x) => `${T} and ${x} locked horns for the rivalry trophy, and ${T} walked off with it by ${n}.`, (T, n, x) => `${x} can hear ${T} polishing that rivalry trophy from here. It took ${n} points.`],
  sharp: [(T, n) => `Sharpest horns of the week: ${T}, with ${n}% of the points they could have scored.`, (T, n) => `${T} pushed nearly every right button, getting ${n}% out of the roster.`, (T, n) => `Manager of the week is ${T}. ${n}% of the best possible lineup is no accident.`,
    (T, n) => `${T} got ${n}% of what was there to get. That's how you set a lineup.`, (T, n) => `Lineup of the week goes to ${T}, at ${n}% of perfect.`, (T, n) => `Take notes from ${T}: ${n}% of their best possible score.`],
  perfect: [T => `${T} set a perfect lineup. Not one point left behind. I'm a little scared.`, T => `Every call ${T} made was right. Every single one. Suspicious.`, T => `${T} couldn't have set a better lineup with a time machine.`],
  bye: ['That\'s all I\'ve got. Set your lineups.', 'Now get off my grass.', 'See you next week. Wipe your hooves.', 'Until next week, keep your horns up.', 'I\'ll be in the pasture if anyone wants to argue.', 'Back to chewing.'],
  champ: [T => `And that's the season. ${T} won it all. I'd bow, but the horns get stuck.`],
};
const seed = s => [...s].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 99991, 7);
function bullLines(w) {
  const aw = S.W[w].awards, first = k => aw.find(x => x[0] === k), line = (k, ...v) => { const xs = BULL[k], z = xs[(seed(S.code + k) + w) % xs.length]; return typeof z === 'string' ? z : z(...v); };
  const T_ = ts => ts.map(i => `<b>${nm(i)}</b>`).join(', ').replace(/, ([^,]*)$/, ts.length > 2 ? ', and $1' : ' and $1'), say = (k, x) => { const r = first(k); return r ? line(k, T_(r[1]), k === 'sharp' ? r[2] : f2(r[2]), x ? x(r[3]) : '') : ''; };
  const foe = i => `<b>${nm(i)}</b>`, [close, rout, tough, sharp, best] = ['close', 'rout', 'tough', 'sharp', 'best'].map(first);
  const same = close && close[2] < 12 && rout && close[1][0] === rout[1][0] && close[3] === rout[3], final = w === 17 && S.H.champ != null, rivalry = bestRivalry();
  return [[line('open', w), say('best'), say('star', n => `<b>${esc(n)}</b>`)],
    [close && close[2] < 12 ? say('close', foe) : '', same ? '' : say('rout', foe), tough && tough[2] > best[2] * .75 ? say('tough') : ''],
    [rivalry && w === FUN.riv().wk ? line('rival', foe(rivalry[0]), f2(rivalry[2]), foe(rivalry[1])) : ''],
    [say('worst'), say('bench'), sharp ? sharp[2] >= 100 ? line('perfect', T_(sharp[1])) : say('sharp') : ''],
    [final ? line('champ', foe(S.H.champ)) : line('bye')]].map(p => p.filter(Boolean).join(' ')).filter(Boolean);
}
// Rivalry week's closest finish between two teams where at least one picked the other: [winner, loser, by how much]
function bestRivalry() {
  return (FUN.riv().pairs || []).filter(p => p[2]).map(p => { const g = FUN.gameOf(p), won = FUN.wonBy(g); return won == null ? null : [won, won === p[0] ? p[1] : p[0], Math.abs(g[4] - g[5])]; }).filter(Boolean).sort((a, b) => a[2] - b[2])[0];
}
function recap(w) {
  if (!w || !S.W?.[w]) return '';
  return `<div class="card fl-recap"><img src="/bull-still.svg" width="76" height="50" alt=""><div><h2>The Bull's week ${w} recap</h2><div id="fl-said">${bullLines(w).map(p => `<p>${p}</p>`).join('')}</div><div class="controls bb-acts nofilt"><button class="btn sm" data-flcopy="${w}">Copy for the group chat</button><a class="btn sm" href="${link('tape')}">Watch the tape</a></div></div></div>`;
}
CH.recap = w => S.W?.[w] ? bullLines(w) : null; // the chat shows the same recaps
// On league home: your last result, with the reason one tap away
function lastResult() {
  const h = S.H, w = doneWeeks()[0], g = w && weekGames(w).find(x => x[2] != null && (x[1] === h.mine || x[2] === h.mine)); if (!g || h.mine == null) return '';
  const [p, q, foe] = g[1] === h.mine ? [g[4], g[5], g[2]] : [g[5], g[4], g[1]];
  return `<div class="card fl-note fl-row"><p>${p === q ? `You tied ${nm(foe)}` : `You ${p > q ? 'beat' : 'lost to'} <b>${nm(foe)}</b> by ${f2(Math.abs(p - q))}`} in week ${w}.</p><a class="btn" href="${link('tape')}" data-fltape="1">See why</a></div>`;
}

/* ---------- a team and its lineup ---------- */
// Each starting spot in order, filled or empty, then the bench and injured reserve
function sheet(i) {
  const left = [...lines(i)], out = [];
  const pull = s => { const k = left.findIndex(r => r[4] === s); return k < 0 ? null : left.splice(k, 1)[0]; };
  for (const s of SPOTS) for (let k = 0; k < slots()[s]; k++) out.push([s, pull(s)]);
  const ir = Array.from({ length: S.H.rules.ir }, () => ['IR', pull('IR')]);
  left.sort((a, b) => SPOTS.indexOf(a[2]) - SPOTS.indexOf(b[2]) || (closed() ? (b[5] || 0) - (a[5] || 0) : (b[8] || 0) - (a[8] || 0)));
  return [...out, ...left.map(r => ['BN', r]), ...ir];
}
const fits = (r, s) => !r || s === 'BN' || (s === 'IR' ? r[4] === 'IR' || HURT.includes(S.H.inj[r[0]]) : (FITS[s] || [s]).includes(r[2]));
const canGo = (a, b) => a !== b && !(a[1] && locked(a[1])) && !(b[1] && locked(b[1])) && (a[1] || b[1]) && !(a[0] === b[0]) && fits(a[1], b[0]) && fits(b[1], a[0]);
const info = r => { const st = { live: '<b class="live">Playing now</b>', out: 'Didn\'t play', off: 'No game this week' }[r[7]] || ''; return [lab(r[2]), r[3] && esc(r[3]), r[9] && esc(r[9]), r[10] && r[7] === 'later' ? when(r[10]) : '', st, r[6] && esc(r[6])].filter(Boolean).join(' · '); };
function lineupCard(i, edit) {
  const rows = sheet(i), sel = edit && S.mv != null ? rows[S.mv] : null, pts = showing(), t = T(i), tot = pts ? scoreOf(i) : null;
  const line = ([s, r], k) => {
    const dim = s === 'BN' || s === 'IR', target = sel && canGo(sel, rows[k]);
    const act = !edit ? '' : sel === rows[k] ? `<button class="btn sm on" data-flmv="${k}">Cancel</button>` : target ? `<button class="btn sm fl-here" data-flto="${k}">${r ? 'Swap' : 'Move here'}</button>` : sel ? '' : r && locked(r) ? '<span class="mute small">Locked</span>' : r ? `<button class="btn sm" data-flmv="${k}" aria-label="Move ${esc(r[1])}">Move</button>` : `<button class="btn sm" data-flmv="${k}" aria-label="Fill the ${lab(s)} spot">Fill</button>`;
    return `<tr class="${dim ? 'fl-dim' : ''}${sel === rows[k] ? ' me' : ''}${sel && !target && sel !== rows[k] ? ' fl-no' : ''}"><th scope="row"><span class="fl-spot bbd-${s === 'BN' || s === 'IR' ? 'BN' : s}">${lab(s)}</span></th><td class="l">${r ? `${pl(r[0], r[1])}${closed() ? '' : inj(r[0])}<small class="bb-line">${info(r)}</small>` : '<span class="mute">Empty</span>'}</td>${closed() ? '' : `<td>${r ? f1(r[8]) : ''}</td>`}${pts ? `<td><b>${r && r[5] != null ? f2(r[5]) : '–'}</b></td>` : ''}${edit ? `<td class="fl-act">${act}</td>` : ''}</tr>`;
  };
  const extra = S.H.adj[i];
  return `<div class="card"><div class="head"><h2>${i === S.H.mine ? 'Your team' : esc(t.name)}, week ${S.H.at}</h2><b class="bb-sum">${tot != null ? f2(tot) : `${f1(projOf(i))} <small class="mute">proj</small>`}</b></div>
    ${edit ? `<p class="small mute">${sel ? sel[1] ? `Pick a new spot for ${esc(sel[1][1])}.` : `Pick a player for the ${lab(sel[0])} spot.` : S.H.live ? 'Players lock at their own kickoff.' : 'Press Move to change a spot.'}</p><div class="controls bb-acts nofilt"><button class="btn on" data-flbest="1">Set my best lineup</button>${S.as == null ? `<button class="btn${t.auto ? ' on' : ''}" data-flauto="${t.auto ? 0 : 1}" aria-pressed="${t.auto}">${t.auto ? 'Auto lineup is on: turn it off' : 'Set it for me every week'}</button>` : ''}</div>` : ''}
    <table class="md-lu nocut fl-lu"><thead><tr><th>Spot</th><th class="l">Player</th>${closed() ? '' : '<th>Proj</th>'}${pts ? '<th>Points</th>' : ''}${edit ? '<th></th>' : ''}</tr></thead><tbody>${rows.map(line).join('')}</tbody></table>
    ${extra ? `<p class="small">Commissioner's correction: <b>${extra > 0 ? '+' : ''}${extra}</b> points</p>` : ''}<p class="note">${closed() ? 'This week is final.' : `Projections mix Fumbull's per-game number with what a player has averaged so far.${S.H.live ? ' Points during games are unofficial until the week closes.' : ''}${S.H.rules.ir ? ' Injured reserve takes players listed as out or on IR, and they don\'t count toward your roster limit.' : ''}`}</p></div>`;
}
const mineNow = i => active() && !closed() && (S.as != null ? i === S.as : i === S.H.mine);
function team() {
  const h = S.H, i = S.as ?? S.see ?? h.mine ?? h.table[0].i, t = T(i), r = row(i), edit = mineNow(i), rs = lines(i), games = h.games.filter(g => g[1] === i || g[2] === i);
  const boss = h.owner && active() && S.as == null && i !== h.mine;
  return `<div class="card fl-head" data-s="--lk:${FUN.color(i)}">${FUN.mark(i, 64)}<div><h2>${esc(t.name)}</h2><p class="mute">${t.bot ? 'No manager, so its lineup sets itself' : R.who(t)} · ${rec(r)} · ${F.ord(r.rank)} of ${h.teams.length}${h.rules.waivers === 'faab' ? ` · $${t.budget} to spend` : h.rules.waivers === 'order' ? ` · ${F.ord(t.prio)} in the waiver order` : ''}</p></div><div class="controls bb-acts nofilt">${FUN.lookButton(i)}${!edit && h.mine != null && i !== h.mine && active() && !h.shut ? `<button class="btn" data-fltrade="${i}">Offer a trade</button>` : ''}${boss ? `<button class="btn" data-flas="${i}">Manage as commissioner</button>` : ''}</div></div>
    ${i === h.mine && S.as == null ? FUN.lookCard() : ''}${edit && rs.length ? bullCard(i) : ''}${BOSS.fixCard(i)}${rs.length && !BOSS.fixing(i) ? lineupCard(i, edit) : ''}
    ${edit && rs.length ? `<div class="card"><h2>Drop a player</h2><form id="fl-drop" class="ac-form">${F.select('id="fl-dp" name="pid"', 'Player', [['', 'Pick someone'], ...rs.filter(x => !locked(x)).map(x => [x[0], `${x[1]} (${lab(x[2])})`])], '')}<button class="btn" type="submit">${S.sure === 'drop' ? 'Yes, drop them' : 'Drop'}</button></form><p class="note">You have ${size(i)} of ${h.size} roster spots filled. To add someone, go to <a href="${link('players')}">Players</a>.</p></div>` : ''}
    ${K.picksCard(i)}<div class="card flush scroll"><h2>Schedule</h2><table class="nocut"><thead><tr><th>Week</th><th class="l">Opponent</th><th class="l">Result</th></tr></thead><tbody>${games.map(g => { const me = g[1] === i, o = me ? g[2] : g[1], [p, q] = me ? [g[4], g[5]] : [g[5], g[4]]; return `<tr><td>${g[0]}</td><td class="l">${nm(o)}${g[3] === 'reg' ? '' : ` <span class="mute small">${g[3] === 'low' ? 'loser\'s bracket' : 'playoffs'}</span>`}${FUN.isRivalry(g) ? ' <span class="mute small">⚔️ rivalry week</span>' : ''}</td><td class="l">${g[6] ? o == null ? 'Bye' : `<b class="${p > q ? 'good' : p < q ? 'bad' : ''}">${p > q ? 'W' : p < q ? 'L' : 'T'}</b> ${f2(p)} to ${f2(q)}` : g[0] === h.wk ? 'This week' : '–'}</td></tr>`; }).join('')}</tbody></table></div>`;
}

/* ---------- Startabull, the lineup check ---------- */
// The best lineup by projection, the way the server's best() fills it: locked and injured reserve players stay put
function bestSpots(i) {
  const room = { ...slots() }, out = {}, free = [];
  for (const r of lines(i)) { if (r[4] === 'IR') continue; if (locked(r)) { if (r[4]) { room[r[4]]--; out[r[0]] = r[4]; } } else free.push(r); }
  free.sort((a, b) => (b[8] || 0) - (a[8] || 0));
  for (const fit of [p => p, p => FITS.FLEX.includes(p) && 'FLEX', p => FITS.SFLEX.includes(p) && 'SFLEX']) for (const r of free) { const s = fit(r[2]); if (s && !out[r[0]] && room[s] > 0) { room[s]--; out[r[0]] = s; } }
  return out;
}
// Why someone can't help this week. A replay has today's injury labels, not that week's, so there only a bye counts.
const cant = r => r[7] === 'off' ? 'is on a bye' : S.H.live && HURT.includes(S.H.inj[r[0]]) ? S.H.inj[r[0]] === 'IR' ? 'is on injured reserve' : 'is out' : '';
// Every starting spot: {s: spot, r: player or null, ok, why, to: who should start instead}. Gains under half a point aren't worth a warning.
function checkup(i) {
  const best = bestSpots(i), rows = sheet(i).filter(([s]) => s !== 'BN' && s !== 'IR'), on = new Set(rows.filter(([, r]) => r).map(([, r]) => r[0]));
  const subs = lines(i).filter(r => best[r[0]] && !on.has(r[0]) && !cant(r) && r[8] > 0).sort((a, b) => b[8] - a[8]);
  const out = rows.map(([s, r]) => ({ s, r, ok: true, why: '', to: null, bad: !r || !locked(r) && cant(r), held: r && locked(r) }));
  const take = (x, min) => { // someone from the bench who fits here, or fits once another starter slides over to the flex
    const k = subs.findIndex(b => b[8] - (x.r && !x.bad ? x.r[8] || 0 : 0) >= min && (fits(b, x.s) || out.some(y => y !== x && y.r && !y.held && fits(b, y.s) && fits(y.r, x.s))));
    return k < 0 ? null : subs.splice(k, 1)[0];
  };
  for (const x of out) if (x.bad) { x.ok = false; x.to = take(x, 0); x.why = x.r ? `${F.shortName(x.r[1])} ${x.bad}.` : 'Nobody is in this spot.'; }
  for (const x of out.filter(y => y.ok && !y.held && !best[y.r[0]]).sort((a, b) => a.r[8] - b.r[8])) { x.to = take(x, .5); if (x.to) { x.ok = false; x.why = `${x.to[1]} is projected for ${f1(x.to[8] - x.r[8])} more.`; } }
  for (const x of out) if (x.ok && !x.held && S.H.live && /^[QD]/.test(S.H.inj[x.r[0]] || '')) x.why = `Listed as ${S.H.inj[x.r[0]].toLowerCase()}, so check again before kickoff.`;
  return out;
}
// Nothing left to do about a spot once every game has started, so then it isn't a problem
const problems = i => S.H.lines.flat().some(r => ['later', 'next'].includes(r[7])) ? checkup(i).filter(x => !x.ok) : [];
const count = n => `${n} ${n === 1 ? 'spot needs' : 'spots need'} a look`;
function bullCard(i) {
  const xs = checkup(i), bad = xs.filter(x => !x.ok), fix = bad.filter(x => x.to), hole = bad.filter(x => !x.to), whose = i === S.H.mine ? 'your lineup' : 'this lineup';
  if (!S.chk) return `<div class="card fl-bull" id="fl-bull"><div><h2>Is ${whose} Startabull?</h2><p>One tap checks for byes, injuries, empty spots, and better players on the bench.</p></div><button class="btn on" data-flchk="1">Check ${whose}</button></div>`;
  const done = xs.every(x => x.held);
  return `<div class="card fl-bull open" id="fl-bull"><div class="head"><h2>${done ? 'Every starter is locked in' : bad.length ? count(bad.length) : 'This lineup is Startabull!'}</h2><button class="btn sm ghost" data-flchk="0">Close</button></div>
    <ul class="fl-chk">${xs.map(x => `<li class="${x.ok ? '' : 'no'}"><span class="fl-spot bbd-${x.s}">${lab(x.s)}</span><div><b>${x.r ? esc(x.r[1]) : 'Empty'}</b><small>${x.why ? esc(x.why) : x.held ? 'Game started' : `${f1(x.r[8])} projected${x.r[9] ? `, ${esc(x.r[9])}` : ''}`}${x.to && x.bad ? ` Start ${esc(x.to[1])} (${f1(x.to[8])} projected).` : !x.ok && !x.to ? ' Nobody on the bench can fill in.' : ''}</small></div>${x.held ? '<span class="mute small">Locked</span>' : `<span class="fl-stamp">${x.ok ? 'Startabull' : 'Unstartabull'}</span>`}</li>`).join('')}</ul>
    ${bad.length ? `<div class="controls bb-acts nofilt">${fix.length ? '<button class="btn on" data-flbest="bull">Fix my lineup</button>' : ''}${hole.length ? `<a class="btn" href="${link('players')}" data-flneed="${hole[0].s}">Find ${hole[0].s === 'RB' ? 'an' : 'a'} ${lab(hole[0].s)}</a>` : ''}</div>` : ''}<p class="note">${fix.length ? 'Fix my lineup sets the best one Fumbull projects, around anyone whose game has started. ' : ''}${S.H.live ? 'Injury labels update once a day, so check the latest news before kickoff.' : 'Injuries aren\'t checked in a replay, because the labels are from today.'}</p></div>`;
}

/* ---------- the Sunday screen ---------- */
const starters = i => lines(i).filter(r => r[4] && r[4] !== 'IR');
const toGo = r => r[7] === 'live' ? (r[8] || 0) * gameLeft(r) : ['later', 'next'].includes(r[7]) ? r[8] || 0 : 0; // points still expected
const alive = i => starters(i).filter(r => r[7] === 'live' || ['later', 'next'].includes(r[7]) && !cant(r));
// What team a needs against team b, in a sentence or two
function need2win(a, b) {
  const [p, q, x, y] = [scoreOf(a), scoreOf(b), alive(a), alive(b)], gap = Math.round((q - p) * 100) / 100, sum = rs => rs.reduce((t, r) => t + toGo(r), 0), you = a === S.H.mine, [me, my, need] = you ? ['You', 'your', 'need'] : [`<b>${nm(a)}</b>`, 'their', 'needs'], them = `<b>${nm(b)}</b>`;
  const who = rs => rs.length === 1 ? `<b>${esc(F.shortName(rs[0][1]))}</b>` : rs.length <= 3 ? list(rs.map(r => F.shortName(r[1]))) : `${rs.length} players`;
  const was = you ? 'You\'re' : `${me} is`, tail = ' It\'s official when the week closes.';
  if (!x.length && !y.length) return gap < 0 ? [`${me} won by ${f2(-gap)}.`, `Everyone has played.${tail}`] : gap > 0 ? [`${them} won by ${f2(gap)}.`, `Everyone has played.${tail}`] : ['It\'s a tie.', `Everyone has played.${tail}`];
  if (!y.length) return gap < 0 ? [`${me} ${you ? 'have' : 'has'} it won, up ${f2(-gap)}.`, `${them} has nobody left, and ${my} side still has ${who(x)} to play.${tail}`] : [`${me} ${need} more than ${f2(gap)} points.`, `They'd come from ${who(x)}, projected for ${f1(sum(x))} more. ${them} has nobody left.`];
  if (!x.length) return gap >= 0 ? [`${them} has it won, up ${f2(gap)}.`, `${you ? 'You have' : `${me} has`} nobody left.${tail}`] : [`${was} up ${f2(-gap)} with nobody left.`, `${them} needs more than that from ${who(y)}, projected for ${f1(sum(y))} more.`];
  const target = gap + sum(y), edge = sum(x) - target;
  return [target > 0 ? `${me} ${need} about ${f1(target)} more points.` : `${was} ahead even if ${them} hits every projection.`,
    `${gap > 0 ? `Down ${f2(gap)}` : gap < 0 ? `Up ${f2(-gap)}` : 'Even'}, with ${who(x)} left against ${y.length > 3 ? y.length : who(y)}. ${you ? 'Your' : 'Their'} side is projected for ${f1(sum(x))} more, and ${them} for ${f1(sum(y))}. ${Math.abs(edge) < 3 ? 'It\'s a toss-up.' : edge > 0 ? `That's enough to win by about ${f1(edge)}.` : `That's about ${f1(-edge)} short.`}`];
}
// The first team's chance to win, or null once everyone has played. The final margin lands around the projected one, with a
// spread that grows with every player still to come. 10 + 3.5 x projection is how far real players land from their
// projections (win_odds.py in the project's files checks it against this season: of teams given 75%, about 75% win).
function winOdds(a, b) {
  const x = alive(a), y = alive(b); if (!x.length && !y.length) return null;
  const v = [...x, ...y].reduce((t, r) => t + (10 + 3.5 * (r[8] || 0)) * (r[7] === 'live' ? gameLeft(r) : 1), 0), z = Math.abs(projOf(a) - projOf(b)) / Math.sqrt(v), t = 1 / (1 + .2316419 * z);
  const up = 1 - Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI) * t * (.31938153 + t * (-.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return projOf(a) >= projOf(b) ? up : 1 - up;
}
// Your team goes on the left, whichever way the schedule has it
const sides = g => g[2] != null && g[2] === S.H.mine ? [g[2], g[1]] : [g[1], g[2]];
const myGame = () => { const h = S.H, gs = weekGames(h.at); return gs.find(x => S.game != null && (x[1] === S.game || x[2] === S.game)) || gs.find(x => x[1] === h.mine || x[2] === h.mine) || gs[0]; };
// Is a player's game on, still to come, or over? Said in words and a shape, so it never rests on color alone
const phase = r => ({ live: 'live', played: 'done', out: 'done', off: 'none' }[r[7]] || 'soon');
const chip = (k, t) => `<span class="fl-st ${k}">${t || { live: 'Playing now', done: 'Done', soon: 'Not yet', none: 'No game' }[k]}</span>`;
const chipOf = r => chip(phase(r), r[7] === 'out' ? 'Didn\'t play' : '');
function sunday() {
  const h = S.H, g = myGame(); if (h.over || !g) return F.empty('No games this week', h.over ? 'The season is over.' : 'Check back when the next week opens.');
  const [a, b] = sides(g), rest = weekGames(h.at).filter(x => x !== g), yours = a === h.mine;
  const others = rest.length ? `<div class="card"><h2>Around the league</h2><div class="fl-gs">${rest.map(x => gameCard(x)).join('')}</div><p class="note">Pick a matchup to put it on the screen.${!yours && h.mine != null ? ` <button class="btn sm" data-flgame="${h.mine}">Back to yours</button>` : ''}</p></div>` : '';
  if (b == null) return `<div class="card"><h2>${yours ? 'You have a bye' : `${nm(a)} has a bye`}</h2><p>${yours ? 'Rest up. You play again next week.' : 'They play again next week.'}</p></div>${others}`;
  const going = h.live && [a, b].some(i => starters(i).some(locked)), [head, sub] = going ? need2win(a, b) : [], bad = yours ? problems(a) : [];
  const side = i => { const ks = starters(i).map(phase), tally = ['live', 'soon', 'done'].map(k => [k, ks.filter(z => z === k).length]).filter(z => z[1]); return `<div class="${i === h.mine ? 'mine' : ''}"><small class="fl-side">${rec(row(i))}</small><b>${FUN.tn(i)}</b><em>${going ? f2(scoreOf(i)) : f1(projOf(i))}</em><small>${going ? `${f1(projOf(i))} projected` : 'projected'}</small>${going ? `<div class="fl-sts">${tally.map(([k, n]) => chip(k, `${n} ${{ live: 'playing now', soon: 'not yet', done: 'done' }[k]}`)).join('')}</div>` : ''}</div>`; };
  const odds = winOdds(a, b), pct = odds == null ? null : Math.min(99, Math.max(1, Math.round(100 * odds))), said = odds < .01 ? 'under 1%' : odds > .99 ? 'over 99%' : `${pct}%`;
  // Both teams' starters, by when they play
  const rs = [a, b].flatMap(i => starters(i).map(r => ({ i, r }))), groups = new Map();
  const put = (k, x) => groups.set(k, [...(groups.get(k) || []), x]);
  rs.filter(x => x.r[7] === 'live').forEach(x => put('Playing now', x));
  rs.filter(x => ['later', 'next'].includes(x.r[7])).sort((x, y) => (x.r[10] || 9e9) - (y.r[10] || 9e9)).forEach(x => put(x.r[10] ? when(x.r[10]) : 'Still to play', x));
  rs.filter(x => ['played', 'out'].includes(x.r[7])).sort((x, y) => (y.r[5] || 0) - (x.r[5] || 0)).forEach(x => put('Done', x));
  rs.filter(x => x.r[7] === 'off').forEach(x => put('No game this week', x));
  const one = ({ r }) => `<li><span class="fl-spot bbd-${r[4]}">${lab(r[4])}</span><div>${brief(r)}${inj(r[0])}<small>${esc([r[3], r[9]].filter(Boolean).join(' '))}${r[6] && going ? `<br>${esc(r[6])}` : ''}</small></div><em>${going && ['live', 'played'].includes(r[7]) ? f2(r[5]) : r[7] === 'out' ? '0.00' : `<span class="mute">${f1(r[8])}</span>`}</em></li>`;
  const col = (xs, i) => `<ul class="fl-run" aria-label="${esc(T(i).name)}">${xs.filter(x => x.i === i).map(one).join('') || '<li class="mute small">Nobody</li>'}</ul>`;
  const byTime = `<div class="fl-two fl-cols"><b${yours ? ' class="live"' : ''}>${nm(a)}</b><b>${nm(b)}</b></div>${[...groups].map(([k, xs]) => `<section class="fl-when"><h3>${k === 'Playing now' ? chip('live') : k === 'Done' ? chip('done') : k === 'No game this week' ? chip('none', k) : `${chip('soon')} ${k === 'Still to play' ? '' : k}`}</h3><div class="fl-two">${col(xs, a)}${col(xs, b)}</div></section>`).join('')}`;
  // Spot against spot, with when each player's game is
  const [x, y] = [a, b].map(i => sheet(i).filter(([s]) => s !== 'BN' && s !== 'IR')), num = r => !r ? '' : going && ['live', 'played', 'out'].includes(r[7]) ? `<b>${f2(r[5])}</b>` : `<span class="mute">${f1(r[8])}</span>`;
  const cell = r => r ? `${brief(r)}${inj(r[0])}<div>${chipOf(r)}</div><small class="bb-line">${[esc([r[3], r[9]].filter(Boolean).join(' ')), phase(r) === 'soon' && r[10] ? when(r[10]) : '', going && r[6] ? esc(r[6]) : ''].filter(Boolean).join('<br>')}</small>` : '<span class="mute">Empty</span>';
  const byPos = `<table class="nocut fl-h2h fl-pos"><colgroup><col><col class="n"><col class="s"><col class="n"><col></colgroup><thead><tr><th class="l${yours ? ' fl-me' : ''}" colspan="2" scope="col">${nm(a)}</th><th scope="col"><span class="vh">Spot</span></th><th class="r" colspan="2" scope="col">${nm(b)}</th></tr></thead><tbody>${x.map(([s, r], k) => { const q = y[k][1], c = z => z ? 'is-' + phase(z) : ''; return `<tr><td class="l ${c(r)}">${cell(r)}</td><td class="${c(r)}">${num(r)}</td><th scope="row">${lab(s)}</th><td class="${c(q)}">${num(q)}</td><td class="r ${c(q)}">${cell(q)}</td></tr>`; }).join('')}</tbody></table>`;
  return `<div class="card fl-sun"><div class="head"><h2>Week ${h.at}${kindOf(h.at) ? `: ${kindOf(h.at).toLowerCase()}` : ''}${h.on ? ' <span class="pill good">Live</span>' : ''}</h2></div><div class="fl-vs">${side(a)}${side(b)}</div>
      ${pct == null ? '' : `<p class="fl-odds"><b>${said[0].toUpperCase() + said.slice(1)}</b> ${yours ? 'chance you win' : `chance ${nm(a)} wins`}</p><svg class="fl-bar" width="100%" height="10" aria-hidden="true"><rect class="b" width="100%" height="10"/><rect class="a" width="${pct}%" height="10"/></svg>`}
      <div class="fl-need">${going ? `<h3>${head}</h3><p>${sub}</p>` : `<h3>${projOf(a) === projOf(b) ? 'It\'s projected as a tie.' : `${projOf(a) > projOf(b) ? yours ? 'You\'re' : `${nm(a)} is` : `${nm(b)} is`} projected to win by ${f1(Math.abs(projOf(a) - projOf(b)))}.`}</h3><p>${h.live ? 'What you need to win shows up here once the first of these players kicks off.' : 'A practice replay scores the whole week at once, so this screen comes alive when the league plays a real week.'}</p>`}</div></div>
    ${bad.length ? `<div class="card fl-note fl-row"><p><b>${count(bad.length)}</b> before kickoff.</p><button class="btn on" data-flchk="1">Check my lineup</button></div>` : ''}
    <div class="card"><h2>Starters by ${S.by === 'time' ? 'kickoff' : 'position'}</h2>${S.by === 'time' ? byTime : byPos}<p class="note">Gray numbers are projections. The win chance is an estimate from the score, the projections, and how much is left to play.${h.live ? ' Points are unofficial until the week closes, and this screen updates by itself about every 30 seconds.' : ''}</p></div>${others}`;
}
// On league home: how the week is going, and whether your lineup needs you
function gameDay() {
  const h = S.H, i = h.mine; if (i == null || h.over || !lines(i).length) return '';
  const n = problems(i).length, g = weekGames(h.wk).find(x => x[1] === i || x[2] === i); if (!g && !n) return '';
  return `<div class="card fl-note fl-row"><p>${n ? `<b>${count(n)}</b> in your week ${h.wk} lineup.` : `Your week ${h.wk} lineup is <b>Startabull</b>.`}</p><div class="controls bb-acts nofilt">${n ? '<button class="btn on" data-flchk="1">Check my lineup</button>' : ''}${g ? `<a class="btn${n ? '' : ' on'}" href="${link('sunday')}">Open the Sunday screen</a>` : ''}</div></div>`;
}

/* ---------- matchups ---------- */
function matchups() {
  const h = S.H, gs = weekGames(h.at); if (!gs.length) return F.empty('No matchups this week', 'Pick another week.');
  const g = myGame(), [a, b] = sides(g), got = lines(a).length;
  const half = i => sheet(i).filter(([s]) => s !== 'IR'), [x, y] = [half(a), b == null ? [] : half(b)], cell = r => r ? `${brief(r)}${h.live && !closed() ? `<div>${chipOf(r)}</div>` : ''}<small class="bb-line">${esc([r[3], r[9]].filter(Boolean).join(' '))}</small>` : '<span class="mute">–</span>', num = r => !r ? '' : showing() && !['later', 'next', 'off'].includes(r[7]) ? `<b>${r[5] != null ? f2(r[5]) : '0.00'}</b>` : closed() ? '–' : `<span class="mute">${f1(r[8])}</span>`;
  const n = SPOTS.reduce((t, s) => t + slots()[s], 0), rows = (from, to) => Array.from({ length: to - from }, (_, k) => k + from).map(k => `<tr><td class="l">${cell(x[k]?.[1])}</td><td>${num(x[k]?.[1])}</td><th scope="row">${lab(x[k]?.[0] || y[k]?.[0] || 'BN')}</th><td>${num(y[k]?.[1])}</td><td class="r">${cell(y[k]?.[1])}</td></tr>`).join('');
  const head = i => `<div class="${i === h.mine ? 'mine' : ''}"><b>${FUN.tn(i)}</b><small>${rec(row(i))}</small><em>${showing() ? f2(scoreOf(i)) : f1(projOf(i))}</em>${showing() && !closed() ? `<small>${f1(projOf(i))} projected</small>` : showing() ? '' : '<small>projected</small>'}</div>`;
  return `<div class="card"><h2>Week ${h.at}${kindOf(h.at) ? `: ${kindOf(h.at).toLowerCase()}` : ''}</h2><div class="fl-gs">${gs.map(z => gameCard(z, z === g)).join('')}</div></div>
    ${b == null ? `<div class="card"><p>${nm(a)} has a bye this week.</p></div>` : got ? `<div class="card"><div class="fl-vs">${head(a)}${head(b)}</div><table class="nocut fl-h2h"><tbody>${rows(0, n)}<tr class="fl-bn"><td colspan="5">Bench</td></tr>${rows(n, Math.max(x.length, y.length))}</tbody></table><p class="note">${closed() ? 'Final. Later stat corrections don\'t change a week once it closes.' : 'Gray numbers are projections, and bold ones are points.'}</p></div>` : `<div class="card"><p class="mute">Lineups show up here once week ${h.at} is next.</p></div>`}`;
}

/* ---------- players, adds, and claims ---------- */
const canAdd = () => active() && myTeam() != null;
function addCard() {
  const p = R.S.P[S.add], x = S.P?.find(r => r[0] === S.add); if (!p || !x || !canAdd()) return '';
  const i = myTeam(), h = S.H, boss = S.as != null && S.as !== h.mine, wire = !boss && x[2] === 'wire', full = size(i) >= h.size, faab = wire && h.rules.waivers === 'faab';
  const drops = lines(i).filter(r => boss || wire || !locked(r)).sort((a, b) => (a[8] || 0) - (b[8] || 0));
  return `<div class="card fl-add" id="fl-addc"><h2>${wire ? 'Claim' : 'Add'} ${esc(p.name)}</h2><p>${wire ? h.live || h.hold ? `${esc(p.name)} is on waivers${x[9] ? ` until ${when(x[9])}` : h.hold ? '' : ' until the week closes'}. ${faab ? 'The highest bid gets them, and other teams can\'t see yours until then.' : 'The team first in the waiver order gets them.'}` : `${esc(p.name)} was just dropped, so they're on waivers until the next waiver run.` : `${esc(p.name)} is free, so they join ${boss ? esc(T(i).name) : 'your team'} right away.`}</p>
    <form id="fl-addf" class="ac-form">${F.select('id="fl-out" name="out"', `Drop${full ? '' : ' (optional)'}`, [['', full ? 'Pick someone' : 'No one'], ...drops.map(r => [r[0], `${r[1]} (${lab(r[2])}, ${f1(r[8])} proj)`])], S.out)}${faab ? `<label class="small">Bid, up to $${T(i).budget} <input id="fl-bid" name="bid" type="number" min="0" max="${T(i).budget}" step="1" required value="${S.bid || 0}"></label>` : ''}<button class="btn on" type="submit">${wire ? 'Put in claim' : 'Add'}</button><button class="btn ghost" type="button" data-flpick="">Cancel</button></form></div>`;
}
function claimsCard() {
  const h = S.H; if (h.mine == null || h.rules.waivers === 'none' || S.as != null || !active()) return '';
  if (!h.claims.length) return '';
  return `<div class="card"><h2>Your waiver claims</h2><ol class="bb-q">${h.claims.map((x, k) => `<li><span><b>${esc(x.name)}</b> <span class="mute small">${lab(x.pos)}${h.rules.waivers === 'faab' ? ` · $${x.bid} bid` : ''}${x.drop ? ` · dropping ${esc(x.drop)}` : ''}</span></span><span class="bb-qa"><button class="btn sm" data-flup="${k}" ${k ? '' : 'disabled'} aria-label="Move the claim for ${esc(x.name)} up">↑</button><button class="btn sm ghost" data-flunclaim="${x.id}" aria-label="Cancel the claim for ${esc(x.name)}">✕</button></span></li>`).join('')}</ol><p class="note">${h.run ? `Waivers run every day at 5 AM Eastern, next on ${when(h.run)}. A player whose game has started waits until the week closes.` : 'Claims go through when the commissioner runs waivers or plays the week.'} ${h.rules.waivers === 'faab' ? 'With equal bids, the team first in the waiver order wins, and your own go in this order.' : 'Yours are tried in this order.'}</p></div>`;
}
const HOW = { free: '<span class="good">Free</span>', wire: 'Waivers', locked: '<span class="mute">Locked</span>' };
const BY = { proj: ['Projected points', r => r[6]], avg: ['Average', r => r[4] ? r[3] / r[4] : null], total: ['Total points', r => r[4] ? r[3] : null], last: ['Last week', r => r[5]] }; // ways to sort the list
function players() { return listed(false); }
// The Players page, and the watchlist: the same table with only the players you've starred
function watching() {
  const h = S.H, on = F.turnAlerts?.('watch');
  if (h.mine == null) return F.empty('Watchlists are for teams in this league', `<a href="${link('')}">Go to league home</a>`);
  return `<div class="card"><h2>Your watchlist</h2><p>Star a player on the <a href="${link('players')}">Players page</a> to keep an eye on them. You'll hear when a team drops them${h.live ? ' or their injury status gets worse' : ''}, and nobody else can see who you're watching.</p>${!active() ? '' : on === 'on' ? '<p class="note">Watchlist alerts are on for this device.</p>' : on === 'off' ? '<p class="note"><a href="#notifications">Turn on notifications</a> to get the alerts, even with Fumbull closed.</p>' : ''}</div>${h.watch.length ? listed(true) : ''}`;
}
async function star(id) {
  const h = S.H, on = !h.watch.includes(id); if (S.sending) return;
  S.sending = true; S.msg = '';
  try { const r = await A.api('full/watch', { code: S.code, pid: id, on }); if (r.v === h.v && S.pV === S.code + h.key) S.pV = S.code + r.key; S.H = r; }
  catch (e) { S.msg = e.message; }
  S.sending = false; redraw(); document.querySelector(`[data-flstar="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
  if (S.msg) document.getElementById('fl-msg')?.scrollIntoView({ block: 'nearest' });
}
function listed(only) {
  const h = S.H, q = S.q.trim().toLowerCase(), claimed = new Set(h.claims.map(x => x.pid));
  if (!S.P) return F.empty('The players didn\'t load', 'Check your connection and reload the page.');
  const all = only ? h.watch.map(id => S.P.find(r => r[0] === id)).filter(r => r && R.S.P[r[0]]) : S.P.filter(r => { const p = R.S.P[r[0]]; return p && (S.pos === 'ALL' || p.pos === S.pos) && (S.own === 'all' || (S.own === 'free' ? r[1] == null : r[1] === myTeam())) && (!q || p.name.toLowerCase().includes(q) || p.team.toLowerCase() === q); }).sort((a, b) => (BY[S.sort][1](b) ?? -99) - (BY[S.sort][1](a) ?? -99)), rows = only ? all : all.slice(0, S.show), more = k => S.sort === k ? '' : 'ph-x'; // phones leave out the last columns, but not the one the list is sorted by
  return `${addCard()}${only ? '' : claimsCard() + HELP.pickups()}<div class="card flush scroll bb-av"><h2 data-jnno>${only ? 'Players you\'re watching' : S.own === 'free' ? 'Available players' : S.own === 'all' ? 'All players' : 'Your players'}</h2><table class="nocut"><thead><tr><th class="l stk">Player</th><th class="l ph-x">Team</th><th>Proj</th><th>Avg</th><th class="${more('total')}">Total</th><th class="${more('last')}">Last week</th><th class="l ph-x">Week ${h.wk}</th><th></th></tr></thead><tbody>${rows.map(r => { const p = R.S.P[r[0]], st = r[8] ? ` <span class="pill ${HURT.includes(r[8]) ? 'bad' : 'q'}">${r[8]}</span>` : '';
    const act = r[1] != null ? r[1] === h.mine || h.mine == null || h.shut || !active() || S.as != null ? '' : `<button class="btn sm" data-fltrade="${r[1]}" data-pid="${esc(r[0])}">Trade</button>` : !canAdd() || r[2] === 'locked' && S.as == null ? '' : claimed.has(r[0]) ? '<span class="good small">Claimed</span>' : `<button class="btn sm on" data-flpick="${esc(r[0])}">${r[2] === 'wire' && S.as == null ? 'Claim' : 'Add'}</button>`;
    return `<tr><td class="l stk">${h.mine != null && active() ? LISTS.star(p.id, p.name, h.watch.includes(p.id)) : ''}${pl(p.id, p.name)}${st}<small class="bb-line">${lab(p.pos)} · ${esc(p.team)}<span class="ph-o"> · ${r[1] == null ? HOW[r[2]] : nm(r[1])}</span></small></td><td class="l ph-x">${r[1] == null ? HOW[r[2]] : nm(r[1])}</td><td><b>${r[6] ? f1(r[6]) : '–'}</b></td><td>${r[4] ? f1(r[3] / r[4]) : '–'}</td><td class="${more('total')}">${r[4] ? f1(r[3]) : '–'}</td><td class="${more('last')}">${r[5] != null ? f1(r[5]) : '–'}</td><td class="l ph-x">${esc(r[7] || 'Off')}</td><td class="bb-btns">${act}</td></tr>`; }).join('') || '<tr><td colspan="8" class="mute">No one matches.</td></tr>'}</tbody></table>${all.length > S.show && !only ? '<p class="note"><button class="btn sm" data-flmore="1">Show 25 more</button></p>' : ''}<p class="note">Points are by this league's scoring, over the weeks played so far.</p></div>`;
}

/* ---------- trades ---------- */
const names = ps => ps.map(([id, n, pos]) => K.isPick(id) ? `<b>${esc(n)}</b>` : `${pl(id, n)} <span class="mute small">${lab(pos)}</span>`).join('<br>');
function offer(x) {
  const h = S.H, mine = x.b === h.mine, theirs = mine || h.owner && T(x.b).bot, sent = x.a === h.mine, n = x.b, over = mine || theirs ? K.excess(n, x.give.map(p => p[0]), x.get.map(p => p[0])) : 0;
  const drops = theirs && over > 0 && x.st === 'offered' ? `<p class="small">${mine ? 'You' : nm(n)} would have too many players. Pick ${over} to drop:</p><div class="fl-picks">${lines(n).filter(r => !x.get.some(g => g[0] === r[0]) && r[4] !== 'IR').map(r => box('yes', r, S.yes?.id === x.id && S.yes.cut.includes(r[0]), x.id)).join('')}</div>` : '';
  return `<div class="card"><div class="head"><h2>${x.st === 'accepted' ? 'Accepted trade' : sent ? `Your offer to ${nm(x.b)}` : `Offer from ${nm(x.a)}`}</h2>${x.st === 'accepted' ? `<span class="mute small">${x.due * 1000 > Date.now() ? `Goes through ${when(x.due)}` : 'Goes through when nobody in it is playing'}</span>` : ''}</div>
    <div class="fl-two"><div><h3>${nm(x.a)} gets</h3><p>${names(x.get)}</p></div><div><h3>${nm(x.b)} gets</h3><p>${names(x.give)}</p></div></div>${x.adrop.length + x.bdrop.length ? `<p class="small mute">Dropped to make room: ${[...x.adrop, ...x.bdrop].map(r => esc(r[1])).join(', ')}</p>` : ''}${HELP.offer(x)}${drops}
    <div class="controls bb-acts nofilt">${x.st === 'offered' ? `${theirs ? `<button class="btn on" data-flans="accept" data-id="${x.id}">${S.sure === 'accept' + x.id ? 'Yes, accept' : 'Accept'}</button><button class="btn" data-flans="decline" data-id="${x.id}">Decline</button>` : ''}${sent ? `<button class="btn" data-flans="cancel" data-id="${x.id}">Take it back</button>` : ''}` : h.owner ? `<button class="btn on" data-flans="approve" data-id="${x.id}">Approve now</button><button class="btn" data-flans="veto" data-id="${x.id}">${S.sure === 'veto' + x.id ? 'Yes, block it' : 'Block it'}</button>` : ''}</div></div>`;
}
const box = (set, r, on, id = '') => `<label class="fl-box${on ? ' on' : ''}"><input type="checkbox" data-flbox="${set}" data-id="${id}" value="${esc(r[0])}" ${on ? 'checked' : ''}><span>${esc(r[1])}${inj(r[0])}<small class="bb-line">${K.label(r)}</small></span></label>`;
function trades() {
  const h = S.H, open = h.trades, i = h.mine;
  let make = '';
  if (i != null && active() && !closed()) {
    if (h.shut) make = `<div class="card"><h2>Trading is closed</h2><p>The trade deadline was week ${h.rules.deadline}.</p></div>`;
    else {
      const to = S.to != null && S.to !== i ? S.to : null, over = to == null ? 0 : K.excess(i, S.get, S.give), by = (a, b) => SPOTS.indexOf(a[2]) - SPOTS.indexOf(b[2]) || (b[8] || 0) - (a[8] || 0);
      const all = k => [...[...lines(k)].sort(by), ...K.pickRows(k)];
      make = `<div class="card"><h2>Offer a trade</h2>${F.select('id="fl-with"', 'Trade with', [['', 'Pick a team'], ...h.teams.map((t, k) => [k, `${t.name}${t.user ? ` (${t.user})` : ''}`]).filter(([k]) => k !== i)], to ?? '')}
        ${to == null ? `<p class="note">Pick a team to see both rosters${K.isKeep() ? ', and the draft picks each side can trade' : ''}.</p>` : `<div class="fl-two"><div><h3>You give</h3><div class="fl-picks">${all(i).map(r => box('give', r, S.give.includes(r[0]))).join('')}</div></div><div><h3>You get</h3><div class="fl-picks">${all(to).map(r => box('get', r, S.get.includes(r[0]))).join('')}</div></div></div>
        ${over > 0 ? `<h3>You'd have too many players. Pick ${over} to drop</h3><div class="fl-picks">${lines(i).filter(r => !S.give.includes(r[0]) && r[4] !== 'IR').sort(by).map(r => box('cut', r, S.cut.includes(r[0]))).join('')}</div>` : ''}
        ${HELP.trade(i, to, S.give, S.get, { cutA: S.cut, make: true })}<div class="controls bb-acts nofilt"><button class="btn on" data-floffer="1" ${S.give.length && S.get.length && (over <= 0 || S.cut.length === over) ? '' : 'disabled'}>Send offer</button></div>`}
        <p class="note">${h.rules.review ? `Once a trade is accepted, the commissioner has ${h.rules.review} hours to block it.` : 'An accepted trade goes through right away.'} ${h.off ? '' : 'Players whose games have started move once the week closes.'}${h.rules.deadline && !h.off ? ` The trade deadline is the end of week ${h.rules.deadline}.` : ''}${K.isDyn() ? ` ${R.CREDIT}` : ''}${R.S.L.practice ? ' Bots answer right away.' : ''}</p></div>`;
    }
  }
  return `${open.length ? open.map(offer).join('') : i == null ? '<p class="mute">No trades are waiting.</p>' : ''}${make}`;
}

/* ---------- schedule and playoffs ---------- */
function schedule() {
  const h = S.H, po = h.games.filter(g => ['po', 'third', 'bye'].includes(g[3])), rounds = Array.from({ length: 18 - h.pstart }, (_, k) => h.pstart + k), reg = [...new Set(h.games.filter(g => g[3] === 'reg').map(g => g[0]))];
  const cell = (g, i, k) => i == null ? '' : `<div class="fl-gt${g[6] && (g[2] == null || g[3 + k] > g[k === 1 ? 5 : 4] || g[4] === g[5] && T(i).seed < T(g[3 - k]).seed) ? ' won' : ''}${i === h.mine ? ' mine' : ''}"><b>${FUN.tn(i)}</b><small>${F.ord(T(i).seed)} seed</small><em>${g[2] == null ? '<span class="mute">Bye</span>' : g[6] ? f2(g[3 + k]) : g[0] === h.at && showing() ? f2(scoreOf(i)) : '–'}</em></div>`;
  const bracket = `<div class="card"><h2>Playoffs</h2>${po.length ? `<div class="fl-br">${rounds.map(w => `<div><h3>${kindOf(w)} <span class="mute small">week ${w}</span></h3>${po.filter(g => g[0] === w).map(g => `<div class="fl-g">${g[3] === 'third' ? '<small class="fl-k">Third place</small>' : ''}${cell(g, g[1], 1)}${cell(g, g[2], 2)}</div>`).join('') || '<p class="mute small">Set after the round before</p>'}</div>`).join('')}</div>` : `<p>The top ${h.rules.po} teams after week ${h.pstart - 1} play from week ${h.pstart} to week 17. ${h.rules.po === 6 ? 'The top two seeds skip the first round. ' : ''}If the season ended today: ${h.table.slice(0, h.rules.po).map((r, k) => `${k + 1}. ${nm(r.i)}`).join(', ')}.</p>`}<p class="note">Each round pairs the best seed left with the worst. A tied playoff game goes to the better seed.</p></div>`;
  // The loser's bracket: a win gets you out, a loss means another game, and the last one left finishes last
  const [low, first] = h.low, down = h.games.filter(g => g[3] === 'low'), many = low === h.teams.length - h.rules.po ? `The ${low} teams that miss the playoffs` : `The worst ${low} teams`, last3 = h.table.slice(-low).map(r => nm(r.i));
  const losers = !low || h.wk > first && !down.length ? '' : `<div class="card"><h2>Loser's bracket</h2>${h.last == null ? '' : `<p><b>${nm(h.last)}</b> finished last 🥄</p>`}${down.length ? `<div class="fl-br">${Array.from({ length: 18 - first }, (_, k) => first + k).map(w => `<div><h3>${w === 17 ? 'Last place game' : `Round ${w - first + 1}`} <span class="mute small">week ${w}</span></h3>${down.filter(g => g[0] === w).map(g => `<div class="fl-g">${cell(g, g[1], 1)}${cell(g, g[2], 2)}</div>`).join('') || '<p class="mute small">Set after the round before</p>'}</div>`).join('')}</div>` : `<p>${many} play to stay out of last place, ${first === 17 ? 'in week 17' : `from week ${first} to week 17`}. ${low === 6 ? 'The better two skip the first round. ' : ''}If the season ended today: ${last3.join(', ')}.</p>`}<p class="note">Win once and you're safe. Lose and you play again, and whoever loses in week 17 finishes last. A tie goes to the better seed.${K.isKeep() ? ' It doesn\'t change the draft order.' : ''}</p></div>`;
  return `${bracket}${losers}<div class="card flush scroll"><h2>Regular season</h2><table class="nocut"><thead><tr><th>Week</th><th class="l">Matchups</th></tr></thead><tbody>${reg.map(w => `<tr class="${w === h.wk && active() ? 'me' : ''}"><td><b>${w}</b></td><td class="l"><div class="fl-wk">${weekGames(w).map(g => { const s = (i, p, q) => `<span class="${i === h.mine ? 'dk-you' : ''}">${g[6] && p > q ? `<b>${nm(i)}</b>` : nm(i)}${g[6] ? ` ${f1(p)}` : ''}</span>`; return `<span>${s(g[1], g[4], g[5])} <span class="mute">vs.</span> ${s(g[2], g[5], g[4])}</span>`; }).join('')}</div></td></tr>`).join('')}</tbody></table></div>`;
}

/* ---------- league history: champions, the record book, and rivalries ---------- */
async function loadPast() {
  const k = S.code + S.H.v;
  S.past = { k, d: await A.api('full/history?code=' + S.code).catch(() => null) };
}
const yearOf = (d, k) => d.practice ? `Practice ${k + 1}` : `${d.seasons[k].season}`;
// Every closed game from one team's side: {k: season, w: week, me, foe: places in that season's teams, p, q: points for and against, po}
const TITLE = ['po', 'third'], bothSides = d => d.seasons.flatMap((s, k) => s.games.flatMap(([w, a, b, kind, p, q]) => [{ k, w, me: a, foe: b, p, q, po: TITLE.includes(kind) }, { k, w, me: b, foe: a, p: q, q: p, po: TITLE.includes(kind) }]));
// A manager keeps one identity from season to season. A team nobody runs only has the one season.
const idOf = (s, k, i) => s.teams[i].who ?? `${k}-${i}`;
function history() {
  const d = S.past?.d; if (!d) return F.empty('The history didn\'t load', 'Check your connection and reload the page.');
  const all = bothSides(d); if (!all.length) return F.empty('No history yet', 'It starts when the first week closes. Champions, records, and rivalries all show up here.');
  const many = d.seasons.length > 1, tm = (k, i) => `<b class="${d.me != null && d.seasons[k].teams[i].who === d.me ? 'fl-me' : ''}">${esc(d.seasons[k].teams[i].name)}</b>`, on = x => `${many ? `${yearOf(d, x.k)}, w` : 'W'}eek ${x.w}`;
  // Champions, newest first
  const cups = d.seasons.map((s, k) => { const at = n => s.teams.findIndex(t => t.place === n), [a, b, c] = [1, 2, 3].map(at); return a < 0 ? `<li class="fl-cup"><div><small>${yearOf(d, k)}</small><b>${s.over ? 'No champion' : 'Still being played'}</b></div></li>` : `<li class="fl-cup won">${F.cupSVG || ''}<div><small>${yearOf(d, k)} champion</small>${tm(k, a)}${s.teams[a].user ? `<span>${esc(s.teams[a].user)}</span>` : ''}<span>${b >= 0 ? `Beat ${tm(k, b)} in the final` : ''}${c >= 0 ? `. ${tm(k, c)} took third` : ''}${s.last == null ? '' : `. ${tm(k, s.last)} finished last 🥄`}</span></div></li>`; }).reverse();
  // The record book
  const top = (xs, f) => xs.reduce((m, x) => !m || f(x) > f(m) ? x : m, null), wins = all.filter(x => x.p > x.q), lost = all.filter(x => x.p < x.q), star = top(d.seasons.map((s, k) => s.star && { k, w: s.star[2], me: s.star[1], n: s.star[0], who: s.star[3], line: s.star[4] }).filter(Boolean), x => x.n);
  const run = d.seasons.flatMap((s, k) => s.teams.map((t, i) => { let n = 0, best = { k, me: i, n: 0 }; for (const x of all.filter(x => x.k === k && x.me === i).sort((a, b) => a.w - b.w)) { n = x.p > x.q ? n + 1 : 0; if (n > best.n) best = { k, me: i, n, w: x.w }; } return best; }));
  const [hi, lo, rout, close, sad, streak] = [top(all, x => x.p), top(all, x => -x.p), top(wins, x => x.p - x.q), top(wins, x => x.q - x.p), top(lost, x => x.p), top(run, x => x.n)];
  const rec1 = (icon, name, x, n, txt) => x ? `<li class="fl-aw"><i aria-hidden="true">${icon}</i><div><small>${name}</small><b>${n}</b><span>${txt} ${on(x)}</span></div></li>` : '';
  const book = [rec1('🔥', 'Highest score', hi, f2(hi.p), `${tm(hi.k, hi.me)}.`), star && rec1('⭐', 'Best game by a starter', star, f2(star.n), `${esc(star.who)} for ${tm(star.k, star.me)}${star.line ? ` (${esc(star.line)})` : ''}.`),
    rout && rec1('💥', 'Biggest win', rout, `By ${f2(rout.p - rout.q)}`, `${tm(rout.k, rout.me)} over ${tm(rout.k, rout.foe)}.`), close && rec1('😅', 'Closest win', close, `By ${f2(close.p - close.q)}`, `${tm(close.k, close.me)} over ${tm(close.k, close.foe)}.`),
    streak?.n > 1 ? rec1('📈', 'Longest winning streak', streak, `${streak.n} in a row`, `${tm(streak.k, streak.me)}. The last one:`) : '', sad && rec1('💔', 'Most points in a loss', sad, f2(sad.p), `${tm(sad.k, sad.me)}, against ${tm(sad.k, sad.foe)}.`), rec1('🥶', 'Lowest score', lo, f2(lo.p), `${tm(lo.k, lo.me)}.`)].filter(Boolean).join('');
  return `<div class="card"><h2>Champions</h2><ul class="fl-cups">${cups.join('')}</ul>${d.practice ? '<p class="note">Practice seasons stay out of a real league\'s history.</p>' : ''}</div>
    <div class="card"><h2>Record book</h2><ul class="fl-aws">${book}</ul><p class="note">From every closed week${many ? ` of ${d.seasons.length} seasons` : ''}, playoffs included.</p></div>${rivals(d, all, tm, on)}${many ? allTime(d, all) : ''}`;
}
// Whose rivalries to show: people from any season, and this season's teams nobody runs. The newest team name wins.
function rivalList(d) {
  const out = new Map(); d.seasons.forEach((s, k) => s.teams.forEach((t, i) => { if (t.who != null || k === d.seasons.length - 1) out.set(String(idOf(s, k, i)), t.name); }));
  return out;
}
const rivalOf = d => { const xs = rivalList(d); return xs.has(S.riv) ? S.riv : xs.has(String(d.me)) ? String(d.me) : [...xs.keys()][0]; };
function rivals(d, all, tm, on) {
  const names = rivalList(d), id = rivalOf(d), mine = id === String(d.me), by = new Map();
  for (const x of all) { const s = d.seasons[x.k]; if (String(idOf(s, x.k, x.me)) !== id) continue; const f = String(idOf(s, x.k, x.foe)); if (names.has(f)) by.set(f, [...by.get(f) || [], x]); }
  const rows = [...by].map(([f, xs]) => { const w = xs.filter(x => x.p > x.q).length, l = xs.filter(x => x.p < x.q).length, last = xs.at(-1); return { f, name: names.get(f), n: xs.length, w, l, t: xs.length - w - l, gap: xs.reduce((t, x) => t + x.p - x.q, 0) / xs.length, last, po: xs.filter(x => x.po).length }; }).sort((a, b) => b.n - a.n || Math.abs(a.w - a.l) - Math.abs(b.w - b.l) || Math.abs(a.gap) - Math.abs(b.gap));
  if (!rows.length) return '';
  const r = rows[0], me = mine ? 'You' : `<b>${esc(names.get(id))}</b>`, foe = `<b>${esc(r.name)}</b>`, say = r.w > r.l ? `${me} ${mine ? 'lead' : 'leads'} ${r.w}-${r.l}` : r.w < r.l ? `${foe} leads ${r.l}-${r.w}` : `It's even at ${r.w}-${r.l}`;
  const word = x => x.n < 2 ? '' : x.l === 0 && x.w === x.n ? 'Never lost' : x.w === 0 && x.l === x.n ? 'Never won' : x.w === x.l ? 'Dead even' : '';
  return `<div class="card fl-note"><h2>${mine ? 'Your' : `${esc(names.get(id))}'s`} biggest rival: ${esc(r.name)}</h2><p>${say}${r.t ? `, with ${r.t} ${r.t === 1 ? 'tie' : 'ties'}` : ''}, after ${r.n} ${r.n === 1 ? 'game' : 'games'}${r.po ? ` (${r.po} in the playoffs)` : ''}. ${Math.abs(r.gap) < .005 ? 'They\'ve scored the same.' : `${r.gap > 0 ? me : foe} ${r.gap > 0 && mine ? 'score' : 'scores'} ${f1(Math.abs(r.gap))} more a game.`}</p></div>
    <div class="card flush scroll"><h2>Head to head</h2><table class="nocut"><thead><tr><th class="l">Against</th><th>Record</th><th class="ph-x">Average margin</th><th class="l">Last time</th><th class="l ph-x"></th></tr></thead><tbody>${rows.map(x => `<tr><td class="l"><b>${esc(x.name)}</b></td><td>${rec(x)}</td><td class="ph-x">${x.gap > 0 ? '+' : x.gap < 0 ? '−' : ''}${f1(Math.abs(x.gap))}</td><td class="l">${x.last.p > x.last.q ? 'Won' : x.last.p < x.last.q ? 'Lost' : 'Tied'} ${f2(x.last.p)} to ${f2(x.last.q)}<small class="bb-line">${on(x.last)}</small></td><td class="l ph-x mute">${word(x)}</td></tr>`).join('')}</tbody></table>${d.seasons.length > 1 ? '<p class="note">People from every season, plus this season\'s teams with no manager.</p>' : ''}</div>`;
}
function allTime(d, all) {
  const by = new Map(); d.seasons.forEach((s, k) => s.teams.forEach((t, i) => { if (t.who == null) return; const r = by.get(t.who) || { who: t.who, n: 0, cups: 0, w: 0, l: 0, t: 0, pf: 0, g: 0 }; Object.assign(r, { name: t.name, user: t.user }); r.n++; r.cups += t.place === 1; for (const x of all) if (x.k === k && x.me === i) { r.g++; r.pf += x.p; r[x.p > x.q ? 'w' : x.p < x.q ? 'l' : 't']++; } by.set(t.who, r); }));
  const pct = r => r.g ? (r.w + r.t / 2) / r.g : 0, rows = [...by.values()].sort((a, b) => b.cups - a.cups || pct(b) - pct(a) || b.pf - a.pf);
  return `<div class="card flush scroll"><h2>All-time standings</h2><table class="nocut"><thead><tr><th class="l">Manager</th><th>Titles</th><th>Record</th><th>Win %</th><th class="ph-x">Seasons</th><th class="ph-x">Points a game</th></tr></thead><tbody>${rows.map(r => `<tr class="${r.who === d.me ? 'me' : ''}"><td class="l"><b>${esc(r.name)}</b><small class="bb-line">${esc(r.user || '')}</small></td><td>${r.cups ? `<b>${r.cups}</b>` : '<span class="mute">–</span>'}</td><td>${rec(r)}</td><td>${(100 * pct(r)).toFixed(0)}%</td><td class="ph-x">${r.n}</td><td class="ph-x">${r.g ? f1(r.pf / r.g) : '–'}</td></tr>`).join('')}</tbody></table><p class="note">Everyone who has run a team in this league, playoffs included.</p></div>`;
}
// When a season is over: on to the next one
function nextSeason() {
  const h = S.H, n = h.next; if (!h.over) return '';
  const what = R.S.L.practice ? 'another practice season' : 'next season', kept = K.isKeep();
  if (n) return `<div class="card fl-note fl-row"><p><b>${R.S.L.practice ? 'The next season' : `The ${n.season} season`} is ${n.st === 'open' ? 'open' : 'under way'}.</b> ${n.in ? 'You\'re in.' : n.st === 'open' && !kept ? 'Join to keep your place in the league\'s history.' : ''}</p><a class="btn on" href="#league-${n.code}">${n.in || n.st !== 'open' || kept ? 'Go to it' : 'Join it'}</a></div>`;
  return h.again && kept ? `<div class="card fl-note fl-row"><p><b>Ready for the offseason?</b> Every team carries over with its manager, players, and draft picks, so nobody has to join again. ${K.isDyn() ? 'Trade, make cuts, and hold the yearly draft' : 'Pick keepers, trade, and draft'} when you're ready.</p><button class="btn on" data-flboss="renew">${S.sure === 'renew' ? 'Yes, start the offseason' : 'Start the offseason'}</button></div>` : h.again ? `<div class="card fl-note fl-row"><p><b>Run it back?</b> Start ${what} with the same settings. Everyone gets a link to join here, and the champions, records, and rivalries carry over.</p><button class="btn on" data-flboss="renew">${S.sure === 'renew' ? `Yes, start ${what}` : `Start ${what}`}</button></div>` : h.owner && !R.S.L.practice && kept ? '<div class="card fl-note"><p><b>The offseason is next.</b> Once next season\'s players are in, you can start it from here, and every team carries over.</p></div>' : h.owner && !R.S.L.practice ? '<div class="card fl-note"><p><b>Playing again next year?</b> Once next season\'s players are in, you can start it from here, and the league\'s history carries over. To keep players too, change what carries over in Settings first.</p></div>' : '';
}

/* ---------- beginner mode: what each page is for, in plain words, with this league's own rules ---------- */
const OPEN = new Set(); // explanations someone has open, so a redraw doesn't shut them
document.addEventListener('toggle', e => { const w = e.target.dataset?.flword; if (w) OPEN[e.target.open ? 'add' : 'delete'](w); }, true);
const newbie = () => F.store.get('flnew', null), slotIn = s => R.slotsOf(R.S.L)[s] > 0;
const WORDS = { // [word, what it means], some of them only when the league uses it
  flex: () => slotIn('FLEX') && ['FLEX', 'A starting spot that takes a running back, a wide receiver, or a tight end. Your choice.'], sflex: () => slotIn('SFLEX') && ['Superflex (SF)', 'Like a flex, but a quarterback fits too. Quarterbacks score the most, so it\'s usually best to start one there.'],
  dst: () => slotIn('DEF') && ['D/ST', 'A whole team\'s defense and special teams. It scores for sacks, turnovers, and touchdowns, and loses points when the other team scores a lot.'], bye: () => ['Bye week', 'Every NFL team gets one week off. Its players score nothing that week, so start someone else.'],
  bench: () => ['Bench', 'Players you have but aren\'t starting. Their points don\'t count, so they\'re your backups.'], ir: () => R.S.L.rules.ir > 0 && ['IR', 'Injured reserve: a spot for someone who\'s hurt. They don\'t take up a place on your roster while they\'re there.'],
  proj: () => ['Projection', 'Our best guess at how many points a player will score. Real scores land well above or below it all the time.'], lock: () => ['Locked', 'Once a player\'s own game kicks off, you can\'t move them in or out until next week.'],
  waivers: () => R.S.L.rules.waivers !== 'none' && ['Waivers', `A short wait before a player is free to add, so it isn't just whoever clicks first. You put in a claim, and ${S.H && R.S.L.practice && !S.H.live ? 'the commissioner runs the claims after each week' : 'claims run at 5 AM Eastern'}. ${R.S.L.rules.waivers === 'faab' ? `Here, the highest secret bid wins, and you have $${R.S.L.rules.budget} for the whole season.` : 'Here, teams take turns: the first team in line wins, then goes to the back.'}`],
  free: () => ['Free agent', 'A player nobody has. Add them right away, any time before their game starts.'], drop: () => ['Drop', 'Let a player go to make room. Other teams can pick them up, so be sure.'],
  ppr: () => [{ ppr: 'PPR', half: 'Half PPR', std: 'Standard scoring' }[R.S.L.scoring], { ppr: 'Point per reception: every catch is worth a point, so players who catch a lot of passes are worth more.', half: 'Every catch is worth half a point, on top of the yards.', std: 'Catches aren\'t worth anything by themselves. Yards and touchdowns are.' }[R.S.L.scoring]],
  keeper: () => R.S.L.rules.type === 'keeper' && ['Keeper', `A player you hold on to for next season instead of putting them back in the draft. Each team can keep ${R.S.L.rules.keep}.`], dynasty: () => R.S.L.rules.type === 'dynasty' && ['Dynasty', 'You keep your whole team from year to year, so young players are worth more here than in other leagues.'],
  pick: () => R.S.L.rules.type !== 'redraft' && ['Draft pick', 'Your turn in a round of the next draft. You can trade it now, and whoever has it when the draft comes makes the pick.'],
  snake: () => R.S.L.rules.type !== 'dynasty' && ['Snake draft', 'The order flips every round. Whoever picks last in one round picks first in the next.'], queue: () => ['Queue', 'Your wish list. If your time runs out, the first player on it who\'s still there is picked for you.'],
  seed: () => ['Seed', 'Your place going into the playoffs. Better records get better seeds and easier first games.'], review: () => R.S.L.rules.review > 0 && ['Trade review', `After both sides agree, a trade waits ${R.S.L.rules.review} hours. The commissioner can block it if it isn't fair.`],
};
const GUIDE = { // per page: [what it's for, what to do, words]
  open: () => ['Before the draft', ['This is where the league gathers. When everyone is in, the commissioner starts the draft, and teams take turns picking players until rosters are full.', 'While you wait, look through the players and add some you like to your queue.'], ['snake', 'queue', 'flex', 'sflex', 'dst', 'ppr', 'bye']],
  draft: () => ['Your first draft', ['Pick a player each time it\'s your turn. The list is ranked, so taking someone near the top is always a fine pick.', 'Start with running backs and wide receivers. One quarterback and one tight end are enough for a while, and a kicker and a defense can wait until the last two rounds.', 'Try not to give all your starters the same bye week.'], ['snake', 'queue', 'flex', 'sflex', 'dst', 'ppr', 'bye']],
  off: () => ['Between seasons', [K.isDyn() ? 'Your whole team is still yours. A short draft for rookies and free agents comes next, and the teams that struggled last season pick first.' : 'Everyone picks a few players to keep, and the rest go back into the draft. The best keepers are good players who cost a late round.', 'This is also a good time to trade, for players or for draft picks.'], ['keeper', 'dynasty', 'pick', 'proj']],
  '': () => ['How a week works', ['You play one other team each week. Your starters\' real stats turn into points, and the higher score wins.', `The best ${S.H.rules.po} records make the playoffs, which start in week ${S.H.pstart}. The title game is week 17.`], ['bench', 'waivers', 'bye', 'ppr']],
  chat: () => ['Talking to your league', ['Everyone with a team in this league can read and post here, and nobody else can. A little trash talk is part of the fun.', 'The Bull posts his recap here each time a week closes. Press the smile beside a message to react, or the three dots to report it or block whoever wrote it.', 'Start a poll to settle something. Every team gets one vote, and you see the results once you\'ve voted.'], []],
  sunday: () => ['Watching your week', ['Your team is on the left. Teal means a player is in a game right now, a dashed label means they haven\'t played yet, and gray means they\'re done.', 'The percentage is your chance to win if everyone plays about how we expect. It moves a lot, so don\'t panic.'], ['proj', 'flex', 'sflex']],
  team: () => ['Setting your lineup', ['Only the players in the top spots score for you. Press Check my lineup before the first game, and it finds byes, injuries, and better choices.', 'Not sure? The best projected lineup button is a good place to start. You can also have your lineup set itself.'], ['flex', 'sflex', 'dst', 'bye', 'bench', 'lock', 'ir', 'proj']],
  matchups: () => ['Reading a matchup', ['Both lineups sit side by side, spot against spot. Bold numbers are real points, and gray ones are projections.'], ['proj', 'bench', 'flex', 'sflex', 'dst']],
  tape: () => ['Learning from last week', ['See what decided a game that\'s over. Everyone leaves points on the bench, so don\'t be hard on yourself. It\'s only obvious afterward.'], ['bench']],
  awards: () => ['Awards are just for fun', ['They don\'t change the standings. The rating shows how you did even when the schedule was unkind.'], ['bench']],
  power: () => ['Who\'s really good?', ['The standings only count wins. This list looks at how well everyone is scoring, so a good team with bad luck still gets its due. The arrows show who moved since last week.'], ['seed']],
  odds: () => ['Your chance at the playoffs', ['We play out the rest of the season thousands of times and count how often each team gets in. 50% is a coin flip, so nothing is decided until it says Clinched.', 'Other teams\' games matter too, and this page says who to cheer for.'], ['proj', 'seed']],
  grades: () => ['Grades are just for fun', ['A steal is a player who was picked later than expected, and a reach was picked earlier. A bad grade doesn\'t mean a bad season, because most of a season is what you do after the draft.'], ['proj', 'bench']],
  players: () => ['Finding new players', ['This is how you replace someone who\'s hurt, on a bye, or not scoring. Free players join your team right away.', 'Pickup picks shows who would help your team most. If your roster is full, you\'ll pick someone to drop.'], ['free', 'waivers', 'drop', 'bye']],
  watch: () => ['Keeping an eye on players', ['Star someone you might want later, like a good player on another team or a backup who could take over. If they\'re dropped, you\'ll know before most of your league does.'], ['free', 'waivers', 'drop']],
  sheet: () => ['Planning your draft', ['This is your own ranking. You don\'t have to touch it, but if there\'s someone you really want, move them up. If you can\'t make the draft, autopick follows it for you.'], ['snake', 'queue', 'bye']],
  trades: () => ['Making a trade', ['Offer players you can spare for ones you need. The best offers help both teams, like your extra receiver for their extra running back.', 'Once there\'s a player on each side, the trade helper shows if it\'s fair and what it does to both lineups.', S.H.off ? 'Trading stops while the draft is on.' : S.H.rules.deadline ? `Trades stop after week ${S.H.rules.deadline}.` : 'You can trade all season.'], ['review', 'drop', 'pick']],
  schedule: () => ['The road to the title', [`The regular season runs through week ${S.H.pstart - 1}. Then the best ${S.H.rules.po} teams play until one is left, and a loss ends your run.`, ...S.H.low[0] ? ['Missing out isn\'t the end. The worst teams play a loser\'s bracket, where nobody wants to finish last.'] : []], ['seed']],
  draft_: () => ['Looking back at the draft', ['Every pick, in order, with a column for each team. Colors show positions.'], ['snake']],
  rivals: () => ['Pick someone to beat', ['Once a season, everyone plays a rival. Pick the friend you most want to beat, and if they pick you too, the game is on.', 'It counts in the standings like any other week.'], []],
  wrap: () => ['Your season in one card', ['Your best week, the bench call you\'d like back, and the team you kept running into. Share it wherever you like.'], ['bench']],
  history: () => ['The league\'s memory', ['Champions, the best and worst weeks ever, and how you\'ve done against everyone. It grows every week.'], []],
  log: () => ['What the commissioner changed', ['Whoever runs the league can fix a lineup, a roster, or a score when something goes wrong. Each fix is listed here with what it was before, so nothing happens in secret.'], []],
  settings: () => ['The rules here', ['Every league is a little different. This page shows what counts in yours, including how many of each position start.'], ['ppr', 'waivers', 'review', 'ir', 'flex', 'sflex']],
};
// This week's jobs, checked off as they're done
function todo() {
  const h = S.H, i = h.mine; if (i == null || h.over || !lines(i).length) return '';
  const n = problems(i).length, holes = checkup(i).filter(x => !x.r).length, offers = h.trades.filter(x => x.st === 'offered' && x.b === i).length, first = Math.min(...starters(i).filter(r => ['later', 'next'].includes(r[7]) && r[10]).map(r => r[10]));
  const li = (ok, t) => `<li class="${ok ? 'ok' : ''}"><i aria-hidden="true">${ok ? '✓' : '○'}</i><span>${ok ? '<span class="vh">Done: </span>' : ''}${t}</span></li>`;
  return `<h3>Your week ${h.wk} list</h3><ul class="fl-todo">${li(!holes, holes ? `Fill your ${holes === 1 ? 'empty spot' : `${holes} empty spots`} on <a href="${link('team')}">Your team</a>` : 'Every starting spot is filled')}${li(!n, n ? `${count(n)}. <button class="btn sm" data-flchk="1">Check my lineup</button>` : 'Your lineup is Startabull')}${offers ? li(false, `Answer ${offers === 1 ? 'a trade offer' : `${offers} trade offers`} on <a href="${link('trades')}">Trades</a>`) : ''}</ul>${Number.isFinite(first) ? `<p class="note">Your next player locks ${when(first)}.</p>` : ''}<p>When the games start, watch them on the <a href="${link('sunday')}">Sunday screen</a>.</p>`;
}
const toggle = on => `<button class="btn sm${on ? '' : ' on'}" data-flnew="${on ? 0 : 1}">${on ? 'Turn off beginner mode' : 'Turn on beginner mode'}</button>`;
function guide(tab) {
  const on = newbie();
  if (on == null) return ['', 'open', 'off'].includes(tab) ? `<div class="card fl-note fl-row fl-new"><p><b>New to fantasy football?</b> Beginner mode explains each page and its words as you go.</p><div class="controls bb-acts nofilt">${toggle(false)}<button class="btn sm" data-flnew="0">No thanks</button></div></div>` : '';
  if (!on) return '';
  const g = GUIDE[tab]?.(); if (!g) return '';
  const words = g[2].map(w => WORDS[w]()).filter(Boolean);
  return `<div class="card fl-note fl-new"><h2 data-jnno>${g[0]}</h2>${g[1].map(p => `<p>${p}</p>`).join('')}${tab === '' ? todo() : ''}${words.length ? `<div class="fl-words">${words.map(([w, t]) => `<details data-flword="${esc(w)}" ${OPEN.has(w) ? 'open' : ''}><summary>${w}</summary><p>${t}</p></details>`).join('')}</div>` : ''}<div class="controls bb-acts nofilt">${toggle(true)}</div></div>`;
}

/* ---------- settings and the commissioner's tools ---------- */
const WAIV = { faab: r => `Secret bids, $${r.budget} for the season`, order: () => 'Teams take turns, no bidding', none: () => 'None: first come, first served' };
function settings() {
  const h = S.H, L = R.S.L, r = h.rules, heirs = h.teams.filter((t, i) => t.user && i !== h.mine);
  const kv = (k, v) => `<div><span>${k}</span><b>${v}</b></div>`, tid = h.teams.map(t => [t.id, t.name]);
  const boss = h.owner ? `<div class="card" id="bb-boss"><h2>Commissioner tools</h2><p class="small mute">Everything you change here goes in the <a href="${link('log')}">commissioner log</a>, which the whole league can see. To fix someone's lineup or roster this week, open their team and press Manage as commissioner.</p>
    ${active() && !h.off ? `<h3>Correct a score</h3><form id="fl-score" class="ac-form">${F.select('id="fl-s-team" name="team"', 'Team', tid, tid[0][0])}${F.select('id="fl-s-wk" name="wk"', 'Week', (h.wk < h.pstart ? Array.from({ length: h.wk - h.start + 1 }, (_, k) => h.wk - k) : [h.wk]).map(w => [w, w]), h.wk)}<label class="small">Points to add or take off <input id="fl-s-pts" name="pts" type="number" step="0.01" min="-200" max="200" required value="0"></label>${BOSS.reason()}<button class="btn" type="submit">Save</button></form><p class="note">This replaces any earlier correction for that team and week. 0 removes it.</p>${BOSS.pastForm()}` : ''}
    ${active() ? `<h3>Trades</h3><form id="fl-rules" class="ac-form">${F.select('id="fl-r-rev" name="review"', 'Trade review', [[0, 'None'], [24, '24 hours'], [48, '48 hours']], r.review)}${F.select('id="fl-r-dl" name="deadline"', 'Trade deadline', [[0, 'None'], ...Array.from({ length: 16 }, (_, i) => [i + 1, `Week ${i + 1}`])], r.deadline)}<button class="btn" type="submit">Save</button></form>
    ${h.rivalry.pairs || h.wk + 1 >= h.pstart ? '' : `<h3>Rivalry week</h3><form id="fl-rivalry" class="ac-form">${F.select('id="fl-r-riv" name="rivalry"', 'When', [[0, 'None'], ...Array.from({ length: h.pstart - h.wk - 1 }, (_, k) => [h.wk + 1 + k, `Week ${h.wk + 1 + k}`])], h.rivalry.wk)}<button class="btn" type="submit">Save</button></form><p class="note">That week's matchups are drawn again from everyone's rival picks when it opens.</p>`}
    ${h.wk < h.pstart ? `<h3>Loser's bracket</h3><form id="fl-losers" class="ac-form">${F.select('id="fl-l-on" name="losers"', 'Loser\'s bracket', R.LOSERS, r.losers)}<button class="btn" type="submit">Save</button></form><p class="note">The worst teams that miss the playoffs play each other to stay out of last place.</p>` : ''}
    <h3>Waiver bidding</h3><form id="fl-waivers" class="ac-form">${F.select('id="fl-w-how" name="waivers"', 'Bidding', R.BIDS, r.waivers)}<button class="btn" type="submit">Save</button></form><p class="note">With bidding off, a player goes to the first team in the waiver order, which then moves to the back. The order starts as the opposite of the draft order. Turning waivers off runs any claims that are ready, and after that players are first come, first served.</p>
    ${r.waivers === 'faab' && !h.off ? `<h3>Waiver budget</h3><form id="fl-budget" class="ac-form">${F.select('id="fl-b-team" name="team"', 'Team', h.teams.map(t => [t.id, `${t.name} ($${t.budget})`]), tid[0][0])}<label class="small">New budget <input id="fl-b-n" name="n" type="number" min="0" max="1000" step="1" required value="${r.budget}"></label><button class="btn" type="submit">Save</button></form>` : ''}
    ${heirs.length ? `<h3>Remove a manager</h3><form id="fl-remove" class="ac-form">${F.select('id="fl-x-team" name="team"', 'Manager', heirs.map(t => [t.id, `${t.user} (${t.name})`]), heirs[0].id)}<button class="btn" type="submit">${S.sure === 'remove' ? 'Yes, remove them' : 'Remove'}</button></form><p class="note">Their co-manager takes over, if they have one. If not, the team stays in the league and sets its own lineup until someone takes it over from the league's link.</p>` : ''}` : ''}
    ${K.kindForm()}
    ${heirs.length ? `<h3>Transfer ownership</h3><form id="fl-heir" class="ac-form">${F.select('id="fl-h-team" name="team"', 'New commissioner', heirs.map(t => [t.id, `${t.user} (${t.name})`]), heirs[0].id)}<button class="btn" type="submit">${S.sure === 'heir' ? 'Yes, hand it over' : 'Transfer ownership'}</button></form>` : ''}
    ${L.practice && !h.off ? `<h3>Start the season over</h3><div class="controls bb-acts nofilt"><button class="btn" data-flboss="restart">${S.sure === 'restart' ? 'Yes, go back to week 1' : 'Restart the season'}</button></div><p class="note">Back to week 1 with the drafted rosters. Every score, move, and trade so far is erased.</p>` : ''}
    <h3>Delete league</h3><div class="controls bb-acts nofilt"><button class="btn bb-del" data-fldel="1">${S.sure === 'delete' ? 'Yes, delete it for everyone' : 'Delete league'}</button></div><p class="note">This removes the league, its teams, and its season for everyone, and can't be undone.${h.past || h.next ? ' This season leaves the league\'s history too. The other seasons stay.' : ''}</p></div>` : '';
  return `<div class="card"><h2>League rules</h2><div class="kv ac-kv">${kv('Starters', R.slotText(R.slotsOf(L)))}${kv('Carries over', K.kindText(r))}${kv('Roster size', `${h.size} players${r.ir ? `, plus ${r.ir} on injured reserve` : ''}`)}${kv('Scoring', { ppr: 'PPR', half: 'Half PPR', std: 'Standard' }[L.scoring])}${kv('Waivers', WAIV[r.waivers](r))}${kv('Trade review', r.review ? `${r.review} hours` : 'None')}${kv('Trade deadline', r.deadline ? `Week ${r.deadline}` : 'None')}${kv('Rivalry week', h.rivalry.wk ? `Week ${h.rivalry.wk}` : 'None')}${kv('Playoffs', `${r.po} teams, weeks ${h.pstart} to 17`.replace('weeks 17 to 17', 'week 17'))}${kv('Loser\'s bracket', h.low[0] ? `${h.low[0]} teams, ${h.low[1] === 17 ? 'week 17' : `weeks ${h.low[1]} to 17`}` : 'None')}${kv('Commissioner', esc(L.host || ''))}</div>
    <p class="note">In a real season, waivers run at 5 AM Eastern every day. Each week closes at 5 AM on Wednesday, once the official stats are in, and its scores are final after that, unless the commissioner corrects one.</p><div class="controls bb-acts nofilt"><button class="btn" data-flshare="1">Copy the league's link</button></div></div><div class="card fl-row fl-set"><p><b>Beginner mode is ${newbie() ? 'on' : 'off'}.</b> It explains each page and its words, only for you, on this device.</p>${toggle(newbie())}</div>${h.off ? R.settingsCard(L) : ''}${boss}${h.mine != null ? R.teamCard({ ...L, teams: h.teams, mine: h.mine }).replace('id="bb-team"', 'id="fl-name"').replace(/data-bbleave="1">[^<]*/, `data-flleave="1">${S.sure === 'leave' ? 'Yes, leave' : 'Leave this league'}`) : ''}`;
}

/* ---------- looks, rivalry week, and the wrap-up (leaguefun.js) ---------- */
const HELP = F.leagueHelp({ S, R, K, T, nm, link, lines, size, lab, f1, myTeam });
const FUN = F.leagueFun({ S, T, nm, link, f1, f2, rec, row, league: () => R.S.L, weekGames, redraw, send, here });

const RANK = F.leagueRank({ S, T, nm, link, f1, rec, row, lab, redraw, fun: () => FUN, league: () => R.S.L, who: R.who });

const BOSS = F.leagueBoss({ S, R, T, nm, link, f2, lab, slots, redraw, send, load, said: x => said(x), when });

// Co-managers and draft day go through the draft room's part of the server, so the season's own copy has to catch up
F.leaguePlan.sync = async (r, moved) => {
  R.S.tried = false; if (!S.H) return;
  if (moved) { S.code = ''; S.H = null; return; }
  S.msg = R.S.msg; R.S.msg = ''; await load(S.code); redraw();
};

/* ---------- the page ---------- */
const OFF = ['', 'chat', 'team', 'sheet', 'trades', 'history', 'settings', 'log']; // the pages an offseason has
// The pages: a list of buttons on computers. Phones, tablets, and Fumbull Fantasy get one dropdown, so the list never pushes the page
// down, and a page with something new also gets its own button there.
const TOUCH = matchMedia('(max-width:700px), (pointer:coarse)');
function nav(tab) {
  const fresh = t => t === 'trades' && S.H.trades.some(x => x.st === 'offered' && x.b === S.H.mine) || t === 'chat' && !!S.H.chat && tab !== 'chat';
  const list = TABS.filter(([t]) => (!['chat', 'watch', 'sheet'].includes(t) || S.H.mine != null) && (t !== 'sheet' || S.H.off) && (!S.H.off || OFF.includes(t))).map(([t, l]) => [t, t === 'team' && S.H.mine == null ? 'Teams' : l]);
  if (!F.fantasy && !TOUCH.matches) return `<nav class="controls nofilt fl-nav" aria-label="League pages">${list.map(([t, l]) => `<a class="btn${t === tab ? ' on' : ''}" href="${link(t)}" ${t === tab ? 'aria-current="page"' : ''}>${l}${fresh(t) ? ' <span class="pill good">New</span>' : ''}</a>`).join('')}</nav>`;
  return `<nav class="controls nofilt fl-nav fl-pick" aria-label="League pages">${F.select('id="fl-go"', 'League page', list.map(([t, l]) => [t, l + (fresh(t) ? ' (new)' : '')]), tab)}${list.filter(([t]) => t !== tab && fresh(t)).map(([t, l]) => `<a class="btn" href="${link(t)}">${l} <span class="pill good">New</span></a>`).join('')}</nav>`;
}
function filters(tab) {
  const h = S.H, out = [];
  if (tab === 'team' && S.as == null) out.push(F.select('id="fl-see"', 'Team', h.off ? h.teams.map((t, i) => [i, t.name]) : h.table.map(r => [r.i, `${r.rank}. ${T(r.i).name}`]), S.see ?? h.mine ?? h.table[0].i));
  if (h.off && tab === 'sheet') return h.mine == null ? '' : LISTS.filters(R.S.L);
  if (h.off) return out.length ? `<div class="controls nofilt">${out.join('')}</div>` : '';
  if (tab === 'team' || tab === 'matchups') out.push(F.select('id="fl-wk"', 'Week', Array.from({ length: (tab === 'matchups' ? Math.max(...h.games.map(g => g[0]), h.wk) : h.wk) - h.start + 1 }, (_, k) => h.start + k).map(w => [w, `Week ${w}${w === h.wk && active() ? ' (now)' : ''}`]), h.at));
  if (tab === 'sunday' && !S.H.over) out.push(F.select('id="fl-by"', 'Line up starters by', [['pos', 'Position'], ['time', 'Kickoff time']], S.by));
  if (tab === 'history' && S.past?.d?.seasons.some(s => s.games.length)) out.push(F.select('id="fl-riv"', 'Rivalries for', [...rivalList(S.past.d)], rivalOf(S.past.d)));
  if (tab === 'wrap') out.push(FUN.wrapPick());
  if (RANK.filters(tab)) out.push(RANK.filters(tab));
  if (tab === 'tape' && tapeWeek()) out.push(F.select('id="fl-tw"', 'Week', doneWeeks().map(w => [w, `Week ${w}`]), tapeWeek()));
  if (tab === 'awards' && awardWeek()) out.push(F.select('id="fl-aw"', 'Week', awardWeeks().map(w => [w, `Week ${w}`]), awardWeek()));
  if (tab === 'players') out.push(`<label class="small md-find">Find a player <input type="search" id="fl-q" value="${esc(S.q)}" placeholder="Name or team" autocomplete="off"></label>`, F.select('id="fl-own"', 'Show', [['free', 'Available'], ...myTeam() != null ? [['mine', S.as != null ? 'Their players' : 'Your players']] : [], ['all', 'Everyone']], S.own), F.select('id="fl-pos"', 'Position', [['ALL', 'All'], ...['QB', 'RB', 'WR', 'TE', 'K', 'DEF'].filter(p => R.canStart(slots(), p)).map(p => [p, lab(p)])], S.pos), F.select('id="fl-sort"', 'Sort by', Object.entries(BY).map(([k, x]) => [k, x[0]]), S.sort));
  return out.length ? `<div class="controls nofilt" ${tab === 'players' ? 'data-right' : ''}>${out.join('')}</div>` : '';
}
// The list is taller than some screens, so bring the page you're on into view inside its panel
function showOn() {
  const a = document.querySelector('.fl-nav a.on'); let p = a?.parentElement; while (p && !(p.scrollHeight > p.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(p).overflowY))) p = p.parentElement;
  if (!p || p === document.documentElement || p === document.body) return;
  const x = a.getBoundingClientRect(), y = p.getBoundingClientRect(); if (x.bottom > y.bottom - 8) p.scrollTop += x.bottom - y.bottom + 24;
}
function season(tab) {
  const h = S.H, L = R.S.L, pages = { '': home, chat: CH.body, sunday, team, matchups, tape, awards, players, watch: watching, sheet: () => LISTS.body(L), trades, schedule, rivals: FUN.rivals, wrap: FUN.wrap, history, draft: () => R.board(L), grades: RANK.grades, power: RANK.power, odds: RANK.odds, settings, log: BOSS.log }, off = { '': K.home, chat: CH.body, team: K.team, sheet: () => LISTS.body(L, K.isDyn() ? h.lines.flatMap(x => x.map(r => r[0])) : []), trades, history, settings, log: BOSS.log }, body = (h.off ? off : pages)[tab] || (() => F.empty('This opens after the draft', `It's the offseason. <a href="${link('')}">Go to league home</a>`));
  const as = S.as != null ? `<div class="card fl-note"><p><b>You're managing ${nm(S.as)} as commissioner.</b> Locks and waivers don't apply, and changes go in the <a href="${link('log')}">commissioner log</a>.</p><div class="controls bb-acts nofilt"><button class="btn" data-flas="">Stop</button></div></div>` : '';
  if (tab !== 'team' && tab !== 'matchups' && h.at !== h.wk) { S.wk = 0; once(() => load(S.code)).then(redraw); return F.loadingHTML(); }
  if (tab === 'draft') setTimeout(() => R.trim(), 0);
  setTimeout(showOn, 0);
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#leagues">← Leagues</a><h1>${esc(L.name)}</h1><p>${L.practice ? '<b>Practice league.</b> ' : ''}${statusLine()}.${h.mine != null && !h.off ? ` You're ${rec(row(h.mine))}${rec(row(h.mine)) === '0-0' ? '' : `, ${F.ord(row(h.mine).rank)} of ${h.teams.length}`}.` : ''}</p></div></section>
    <section class="sec"><div class="wrap">${nav(tab)}${filters(tab)}<div class="stack">${msg()}${as}${guide(tab === 'draft' ? 'draft_' : h.off && !tab ? 'off' : tab)}${body()}</div></div></section>`;
}
function view() {
  const { code, tab } = at(); if (!code) return hub();
  const L = R.S.L;
  if (tab.startsWith('co')) return F.leaguePlan.inviteView(code);
  if (L?.kind === 'full' && !ready(L) && tab === 'chat') return `<section class="hero ink"><div class="wrap"><a class="crumb" href="${`#league-${code}`}">← ${L.st === 'open' ? 'Back to the lobby' : 'Back to the draft'}</a><h1>${esc(L.name)}</h1><p>League chat</p></div></section><section class="sec"><div class="wrap"><div class="stack">${CH.body()}</div></div></section>`;
  if (L?.kind === 'full' && !ready(L) && tab === 'sheet') return R.view();
  if (L?.kind === 'full' && !ready(L)) return R.view().replace('<div class="stack">', x => x + (L.mine != null ? `<p class="fl-tochat"><a class="btn" href="#league-${code}-chat">League chat</a></p>` : '') + guide(L.st === 'open' ? 'open' : 'draft'));
  if (!L || L.kind !== 'full') return R.view();
  if (S.code !== code || !S.H) return S.err ? `<section class="hero ink"><div class="wrap"><a class="crumb" href="#leagues">← Leagues</a><h1>${esc(L.name)}</h1></div></section><section class="sec"><div class="wrap">${F.empty('This league didn\'t load', esc(S.err))}</div></section>` : F.loadingHTML();
  return season(tab);
}

/* ---------- the hub ---------- */
function hub() {
  const M = R.S.full, gate = A.gate('Sign in to see your leagues. It\'s free, and there\'s no password.');
  const N = R.NEWFULL, make = gate || (!M ? F.empty('Leagues aren\'t answering', 'Check back soon.') : M.can ? `<div class="card"><h2>Start a ${M.practice ? 'practice ' : ''}league</h2><form id="bb-new" class="ac-form" autocomplete="off"><label class="grow">League name <input id="bb-lname" name="name" maxlength="30" minlength="3" required placeholder="Sunday regulars"></label><label class="grow">Your team's name <input id="bb-nteam" name="team" maxlength="30" minlength="3" required value="${esc(me())}"></label>${R.fields(N)}${R.seasonFields(N)}${R.custom(N)}<button class="btn on" type="submit">Start league</button></form><p id="bb-msg" class="mute small" role="status"></p><p class="note">You'll get a link to send to friends. Settings can change until the draft starts. Superflex adds a starting spot that takes a quarterback, a running back, a wide receiver, or a tight end. With waiver bidding off, teams take turns claiming players, starting in the opposite of the draft order. In a keeper or dynasty league, teams come back every year, and you can trade picks in later drafts.${M.practice ? ' In a practice league, bots fill any empty seats.' : ''}</p></div>` : `<div class="card"><h2>In testing</h2><p>Full leagues are being tested with a small group for now. If a friend sent you a league's link, open it to join. Want a league today? <a href="#bestball">Best ball</a> is open to everyone.</p></div>`);
  R.keepForm();
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#fantasy">← Fantasy hub</a><h1>Leagues</h1><p><b>Full season:</b> draft, set a lineup every week, work the waiver wire, make trades, and play for the title. Free, with no entry fee and no cash prizes.</p></div></section>
    <section class="sec"><div class="wrap">${R.hubNav(true)}<div class="stack" data-jnall>${R.hubMine(R.S.mine, M)}${make}<div class="card"><h2>How it works</h2><ul><li>Draft in turns, then face a different team every week. Your starters' points count, and your bench's don't.</li><li>Players lock at their own game's kickoff. Until then you can swap them as often as you like.</li><li>A player nobody has is free to add. Someone who was just dropped, or whose game has started, goes through waivers: teams take turns, or bid in secret if the league turned bidding on.</li><li>Start over every year, or run a keeper or dynasty league. Teams keep some or all of their players, trade draft picks for years to come, and draft again each season, with the worst finish picking first.</li><li>Offer trades to any team. The commissioner can block one while it's under review.</li><li>The best records make the playoffs, which end with a championship in week 17. The champion gets a trophy on their profile.</li><li>Miss the playoffs? The worst teams play a loser's bracket to stay out of last place.</li><li>Run a team with a friend as co-managers, and put draft day to a vote, with reminders for everyone.</li><li>Give your team its own colors and bull, then pick a rival. Rivalry week puts you against each other, and the winner gets a trophy.</li><li>Every week has awards, from the best and worst starting lineups to the toughest loss, and a rating for each team. When it's all over, share your season wrap-up.</li>${M?.practice ?? true ? '<li>Leagues made before August 1 are for practice. They replay this season\'s real stats a week at a time, whenever the commissioner presses Play, and they don\'t count.</li>' : ''}</ul></div></div></div></section>`;
}

/* ---------- events ---------- */
// The lineup after two rows trade places
function swap(a, b) {
  const rows = sheet(myTeam()), [x, y] = [rows[a], rows[b]], out = Object.fromEntries(lines(myTeam()).filter(r => r[4]).map(r => [r[0], r[4]]));
  for (const [r, s] of [[x[1], y[0]], [y[1], x[0]]]) if (r) { if (s === 'BN') delete out[r[0]]; else out[r[0]] = s; }
  return out;
}
const forTeam = () => S.as != null ? { team: T(S.as).id } : {};
document.addEventListener('click', async e => {
  const b = e.target.closest?.('[data-flchk],[data-flneed],[data-flgame],[data-flsee],[data-flmv],[data-flto],[data-flbest],[data-flauto],[data-flas],[data-fltrade],[data-flpick],[data-fladd],[data-flup],[data-flunclaim],[data-flans],[data-floffer],[data-flboss],[data-fldel],[data-flleave],[data-flshare],[data-flmore],[data-flcopy],[data-fltape],[data-flnew],[data-flstar]'); if (!b || !here()) return;
  if (b.dataset.flnew) { F.store.set('flnew', b.dataset.flnew === '1'); F.route(true); return; } // works before the draft too
  if (!S.H) return;
  const d = b.dataset, h = S.H; S.msg = '';
  if (d.flsee) { S.see = +d.flsee; S.as = null; return; } // the link does the rest
  if (d.flneed) { S.pos = FITS[d.flneed] ? 'ALL' : d.flneed; S.own = 'free'; S.q = ''; S.show = 25; return; } // so does this one
  if (d.flchk) { S.chk = d.flchk === '1'; if (at().tab !== 'team') { S.see = null; location.hash = link('team').slice(1); } else redraw(); if (S.chk) document.getElementById('fl-bull')?.scrollIntoView({ block: 'nearest' }); return; }
  if (d.flgame) { S.game = +d.flgame; if (['matchups', 'sunday', 'tape'].includes(at().tab)) redraw(); else location.hash = link('matchups').slice(1); return; }
  if (d.fltape) { S.game = null; S.tw = 0; return; } // the link opens your last game
  if (d.flcopy) { const t = `${R.S.L.name}, week ${d.flcopy}\n\n${[...document.querySelectorAll('#fl-said p')].map(p => p.textContent).join('\n\n')}\n\nThe Bull, fumbull.com`; await (navigator.clipboard?.writeText(t) || Promise.reject()).then(() => { b.textContent = 'Copied'; }, () => { b.textContent = 'Copying is blocked here'; }); return; }
  if (d.flmv) { S.mv = S.mv === +d.flmv ? null : +d.flmv; redraw(); return; }
  if (d.flto) { const spots = swap(S.mv, +d.flto); S.mv = null; return send('lineup', { wk: h.wk, spots, ...forTeam() }, 'Lineup saved.'); }
  if (d.flbest) { S.mv = null; if (d.flbest === 'bull') S.chk = true; return send('lineup', { wk: h.wk, best: true, ...forTeam() }, 'Your best projected lineup is set.'); }
  if (d.flauto) return send('auto', { on: d.flauto === '1' }, d.flauto === '1' ? 'Your lineup will set itself every week.' : 'You set your own lineup now.');
  if (d.flas != null) { S.as = d.flas === '' ? null : +d.flas; S.kp = null; S.mv = null; S.add = null; S.wk = 0; if (h.at !== h.wk) await load(S.code); redraw(); return; }
  if (d.fltrade) { S.to = +d.fltrade; S.give = []; S.cut = []; S.get = d.pid ? [d.pid] : []; S.as = null; if (at().tab === 'trades') redraw(); else location.hash = link('trades').slice(1); return; }
  if (d.flpick != null) { S.add = d.flpick || null; S.out = d.out || ''; S.bid = ''; redraw(); document.getElementById('fl-addc')?.scrollIntoView({ block: 'center' }); return; }
  if (d.fladd) { if (!S[d.fladd].includes(d.pid)) S[d.fladd].push(d.pid); if (d.fladd === 'give') S.cut = S.cut.filter(p => p !== d.pid); redraw(); return; }
  if (d.flstar) return star(d.flstar);
  if (d.flmore) { S.show += 25; redraw(); return; }
  if (d.flunclaim) return send('unclaim', { id: +d.flunclaim }, 'Claim canceled.');
  if (d.flup) { const ids = h.claims.map(x => x.id), k = +d.flup; [ids[k - 1], ids[k]] = [ids[k], ids[k - 1]]; return send('claims', { ids }); }
  if (d.flans) {
    if (['accept', 'veto'].includes(d.flans) && !sure(d.flans + d.id)) return;
    const cut = S.yes?.id === +d.id ? S.yes.cut : []; S.yes = null;
    return send('answer', { id: +d.id, do: d.flans, drop: cut }, { accept: h.rules.review ? 'Trade accepted. It goes through after the review.' : 'Trade accepted.', decline: 'Offer declined.', cancel: 'Offer taken back.', approve: 'The trade went through.', veto: 'The trade is blocked.' }[d.flans]);
  }
  if (d.floffer) { const bot = T(S.to).bot && R.S.L.practice; if (await send('trade', { to: T(S.to).id, give: S.give, get: S.get, drop: S.cut }, bot ? `${T(S.to).name} said yes.` : 'Offer sent.')) { S.give = []; S.get = []; S.cut = []; redraw(); } return; }
  if (d.flboss) {
    const to = +document.getElementById('fl-to')?.value || h.wk;
    if (d.flboss !== 'waivers' && !sure(d.flboss)) { const x = document.getElementById('fl-to'); if (x) x.value = to; return; }
    S.wk = 0; S.mv = null; S.game = null;
    return send('boss', { wk: h.wk, do: d.flboss === 'to' ? 'play' : d.flboss, ...d.flboss === 'to' ? { to } : {} }, { waivers: 'Waivers are done.', play: `Week ${h.wk} is final.`, to: `Played through week ${to}.`, restart: 'Back to week 1.', renew: '' }[d.flboss]).then(ok => { if (ok && d.flboss === 'renew' && S.H.next) { R.S.tried = false; location.hash = 'league-' + S.H.next.code; } });
  }
  if (d.flshare) { const url = (F.fantasy ? location.origin : 'https://fumbull.com') + '/' + link(''); S.msg = await (navigator.clipboard?.writeText(url) || Promise.reject()).then(() => 'Link copied.', () => url); redraw(); return; }
  if (d.fldel || d.flleave) { // both live with the league itself, in the best ball part of the server
    if (!sure(d.fldel ? 'delete' : 'leave')) return;
    try { await A.api('bestball/' + (d.fldel ? 'run' : 'leave'), { code: S.code, ...d.fldel ? { do: 'delete' } : {} }); S.code = ''; clear(); R.fresh(); location.hash = 'leagues'; } catch (err) { S.msg = err.message; redraw(); }
  }
});
document.addEventListener('submit', async e => {
  const id = e.target.id; if (!/^fl-/.test(id) || !S.H) return;
  e.preventDefault(); S.msg = '';
  const v = k => e.target.elements[k]?.value, num = k => +v(k);
  if (id === 'fl-take') return send('take', { id: num('tid'), name: v('name') }, 'The team is yours.');
  if (id === 'fl-drop') { const pid = v('pid'); if (!pid || !sure('drop')) return; if (await send('drop', { pid, ...forTeam() }, 'Player dropped.')) redraw(); return; }
  if (id === 'fl-addf') { const p = R.S.P[S.add], wire = S.P.find(r => r[0] === S.add)?.[2] === 'wire' && S.as == null; if (await send('add', { pid: S.add, drop: v('out') || undefined, bid: num('bid') || 0, ...forTeam() }, wire ? `Claim in for ${p.name}.` : `${p.name} added.`)) { S.add = null; redraw(); } return; }
  if (id === 'fl-score') return send('boss', { do: 'score', team: num('team'), wk: num('wk'), pts: num('pts'), why: v('why') }, 'Score corrected.');
  if (id === 'fl-rules') return send('boss', { do: 'rules', rules: { review: num('review'), deadline: num('deadline') } }, 'Rules saved.');
  if (id === 'fl-rivalry') return send('boss', { do: 'rules', rules: { rivalry: num('rivalry') } }, num('rivalry') ? `Rivalry week is week ${num('rivalry')}.` : 'Rivalry week is off.');
  if (id === 'fl-losers') return send('boss', { do: 'rules', rules: { losers: num('losers') } }, num('losers') ? 'The loser\'s bracket is on.' : 'The loser\'s bracket is off.');
  if (id === 'fl-waivers') return send('boss', { do: 'rules', rules: { waivers: v('waivers') } }, 'Waivers saved.');
  if (id === 'fl-budget') return send('boss', { do: 'budget', team: num('team'), n: num('n') }, 'Budget saved.');
  if (id === 'fl-remove') { if (sure('remove')) return send('boss', { do: 'remove', team: num('team') }, 'Manager removed.'); return; }
  if (id === 'fl-name' || id === 'fl-heir') {
    if (id === 'fl-heir' && !sure('heir')) return;
    const r = await R.send(id === 'fl-name' ? 'team' : 'transfer', id === 'fl-name' ? { name: v('team') } : { team: num('team') });
    S.msg = r ? id === 'fl-name' ? 'Team renamed.' : 'Ownership transferred.' : R.S.msg; R.S.msg = ''; await load(S.code); redraw();
  }
});
document.addEventListener('change', async e => {
  const x = e.target, v = x.value; if (!S.H || !here()) return;
  if (x.id === 'fl-see') { S.see = +v; S.mv = null; redraw(); }
  else if (x.id === 'fl-wk') { S.wk = +v === S.H.wk ? 0 : +v; S.mv = null; S.game = null; await load(S.code); redraw(); }
  else if (x.id === 'fl-by') { S.by = v; redraw(); }
  else if (x.id === 'fl-riv') { S.riv = v; redraw(); }
  else if (x.id === 'fl-tw') { S.tw = +v; F.route(true); }
  else if (x.id === 'fl-aw') { S.aw = +v; redraw(); }
  else if (x.id === 'fl-go') { x.blur(); location.hash = link(v).slice(1); }
  else if (x.id === 'fl-sort') { S.sort = v; S.show = 25; redraw(); }
  else if (x.id === 'fl-own' || x.id === 'fl-pos') { S[x.id.slice(3)] = v; S.show = 25; redraw(); }
  else if (x.id === 'fl-out') S.out = v;
  else if (x.id === 'fl-bid') S.bid = v;
  else if (x.id === 'fl-with') { S.to = v === '' ? null : +v; S.get = []; S.cut = []; redraw(); }
  else if (/^fl-(dp|x-team|h-team|to)$/.test(x.id) && S.sure) { S.sure = ''; redraw(); }
  else if (x.dataset.flbox) {
    const k = x.dataset.flbox, flip = xs => xs.includes(v) ? xs.filter(p => p !== v) : [...xs, v];
    if (k === 'yes') { const id = +x.dataset.id; S.yes = { id, cut: flip(S.yes?.id === id ? S.yes.cut : []) }; }
    else { S[k] = flip(S[k]); if (k === 'give') S.cut = S.cut.filter(p => p !== v); }
    redraw(); document.querySelector(`[data-flbox="${k}"][value="${CSS.escape(v)}"]`)?.focus({ preventScroll: true });
  }
});
let qt = null;
document.addEventListener('input', e => { if (e.target.id !== 'fl-q') return; clearTimeout(qt); qt = setTimeout(() => { S.q = e.target.value.slice(0, 40); S.show = 25; redraw(); }, 150); });

/* ---------- keeping up ---------- */
let asked = 0, asking = false;
setInterval(async () => {
  const { code } = at(), h = S.H; if (!code || !h || S.code !== code || asking || S.sending || !ready(R.S.L)) return;
  if (performance.now() - asked < (h.off && R.S.L.v !== h.v ? 1000 : document.hidden || h.over ? 300000 : 30000)) return;
  asked = performance.now(); asking = true;
  try {
    const r = await A.api(`full/home?code=${code}${S.wk ? '&wk=' + S.wk : ''}&key=${h.key}`);
    if (r.teams && S.H === h && !S.sending) { if (r.wk !== h.wk) S.mv = null; S.H = r; if (!document.activeElement?.matches?.('#view select')) redraw(); }
    else if (at().tab === 'sunday' && S.H === h && !document.activeElement?.matches?.('#view select') && h.lines.some(x => x.some(r => r[7] === 'live'))) redraw(); // no new points, but the clock moved, and the win chance with it
  } catch (e) { if (e.code === 404) { S.H = null; S.err = 'The commissioner deleted this league.'; redraw(); } } // anything else: try again next time
  finally { asking = false; }
}, 1000);

F.pages.push({ id: 'leagues', match: h => h === 'leagues' || PAGE.test(h), nav: 'fantasy', need, view });
F.myLeagues = { need: needHub, get full() { return R.S.full; }, get best() { return R.S.mine; } }; // Fumbull Fantasy's home page (fantasy.js)
F.search.push(q => /league|draft|fantasy|waiver|lineup/.test(q) && R.S.full?.leagues?.length ? R.S.full.leagues.map(l => ({ href: '#league-' + l.code, l: l.name, s: 'Your fantasy league' })) : []);
}
