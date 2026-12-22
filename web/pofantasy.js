/* Playoff fantasy (#playoff-fantasy): a nine-player lineup for each NFL playoff round, using every player only once.
   - Rounds and games come from the bracket challenge's field; the accounts server (/api/pofantasy) saves lineups, locks each
     player at their own kickoff, hides everyone else's players until then, and works out the points (scripts/playoff_fantasy.py).
   - Before all 14 teams are set it's a practice wild card lineup on today's projected seeds, kept in this browser only.
   - Signed out, real lineups are kept in this browser too, and saved to the account on signing in.
   Scoring is always PPR here, whatever the top bar says, so everyone is scored the same way. */
{
const F = window.Fumbull, { esc, f1 } = F, A = F.account;
const RDS = ['WC', 'DIV', 'CON', 'SB'], WK = { WC: 19, DIV: 20, CON: 21, SB: 22 };
const NAME = { WC: 'Wild card', DIV: 'Divisional', CON: 'Conference titles', SB: 'Super Bowl' };
const SLOTS = { QB: ['QB'], RB1: ['RB'], RB2: ['RB'], WR1: ['WR'], WR2: ['WR'], TE: ['TE'], FLEX: ['RB', 'WR', 'TE'], K: ['K'], DEF: ['DEF'] }; // same as PF_SLOTS on the server
const KEYS = Object.keys(SLOTS), N = KEYS.length, MAX = 60;
const label = s => s === 'DEF' ? 'D/ST' : s.replace(/\d/, '');
const S = { loaded: false, busy: null, api: false, real: false, season: 0, rounds: {}, L: {}, srv: {}, pts: {}, rd: '', slot: '', q: '', pos: '', team: '', msg: '', save: '', savP: {}, dirty: {}, board: null, view: null, lg: F.store.get('acctLg', ''), who: '' };
const here = () => location.hash.slice(1).split('?')[0] === 'playoff-fantasy';
const redraw = () => { if (here()) F.route(true); };
const nick = id => (F.D.T[id]?.name || id).split(' ').pop();
const P = id => F.D.P[id];

/* ---------- rounds and players ---------- */
const koOf = g => new Date(g.ko || `${g.day}T18:00:00Z`); // no time yet: 1 PM ET that day, as on the server
const gameLocked = g => !!g.locked || (S.real && koOf(g) <= new Date());
const gameOf = (rd, team) => (S.rounds[rd] || []).find(g => g.a === team || g.h === team);
const lockedP = (rd, id) => { const g = gameOf(rd, P(id)?.team); return S.real && (!g || gameLocked(g)); };
const usedIn = (id, but) => RDS.find(r => r !== but && Object.values(S.L[r] || {}).includes(id));
const openRds = () => RDS.filter(r => S.rounds[r]);
const curRd = () => openRds().find(r => S.rounds[r].some(g => g.st !== 'final')) || openRds().pop() || 'WC';
const fits = (p, slot) => SLOTS[slot].includes(p.pos);
// Fumbull's usual projection (half last 4 games, half season, scaled by the opponent), always in PPR
function proj(p, g) {
  const w = p.wk.map(x => x.ppr || 0); if (!w.length || !g || F.D.meta.lastWeek - p.wk.at(-1).wk > 2) return 0; // hasn't played in three weeks
  const opp = F.D.T[g.a === p.team ? g.h : g.a], m = Math.min(1.15, Math.max(0.85, opp.allowed[p.pos] / F.D.lg[p.pos] || 1));
  return F.injState(p)?.cls === 'out' ? 0 : (0.5 * F.avg(w.slice(-4)) + 0.5 * F.avg(w)) * m;
}
const practice = () => { const n = F.poRun().now; return { WC: ['AFC', 'NFC'].flatMap(c => [[1, 6], [2, 5], [3, 4]].map(([h, a]) => ({ a: n[c][a], h: n[c][h], ko: null, day: null, st: 'scheduled', locked: false }))) }; };
const lockTxt = g => g.ko ? F.koTxt({ ko: g.ko }) : g.day ? F.dateTxt(g.day) : 'Projected matchup';

/* ---------- loading and saving ---------- */
const key = () => `${S.season}-${S.real ? 'real' : 'practice'}`;
const store = () => F.store.set('pofant', { k: key(), L: S.L });
async function load() {
  await Promise.all(Object.values(S.savP)); // never read the server's copy while a change is on its way
  await A.ensure();
  let r = null;
  if (A.up !== false) try { r = await A.api('pofantasy'); } catch { r = null; }
  S.api = !!r; S.who = A.me?.user?.name || '';
  if (r) { S.season = r.season; S.real = r.set; S.rounds = r.rounds; S.lock = r.lock; }
  else { // no server: the rounds still come from the bracket's field
    const f = await F.brField(true); S.season = f?.season || F.D.meta.season; S.real = !!f?.set; S.lock = f?.lock; S.rounds = {};
    for (const g of S.real ? f.games : []) (S.rounds[g.rd] ||= []).push({ ...g, st: g.st, locked: g.st !== 'scheduled' });
  }
  if (!S.real) S.rounds = practice();
  const d = F.store.get('pofant', null), mine = d?.k === key() ? d.L : {};
  S.srv = S.real && r?.mine || {}; S.pts = r?.pts || {};
  const L = {};
  for (const rd of openRds()) { // drop anyone who no longer has a game (projected seeds move) or isn't on the site
    const from = S.srv[rd] || mine[rd] || {}, keep = Object.entries(from).filter(([s, id]) => SLOTS[s] && P(id) && gameOf(rd, P(id).team) && (S.srv[rd] || !S.real || !A.named() || !lockedP(rd, id)));
    L[rd] = Object.fromEntries(keep);
  }
  S.L = L; S.save = '';
  if (!S.rounds[S.rd]) S.rd = curRd();
  S.loaded = true; S.at = Date.now();
  if (S.real && S.api && A.named()) for (const rd of openRds()) if (!S.srv[rd] && Object.keys(L[rd]).length) save(rd); // set while signed out: save it now
  await loadBoard();
}
async function loadBoard() {
  if (!S.api || !S.real) { S.board = null; return; }
  if (!A.me?.leagues?.some(l => String(l.id) === S.lg)) S.lg = '';
  try { S.board = await A.api('pofantasy/board' + (S.lg ? `?league=${S.lg}` : '')); } catch { S.board = null; }
}
const status = t => { S.save = t; const el = document.getElementById('pf-save'); if (el) el.textContent = t; };
// One save at a time per round; a change made while one is on its way goes out right after it.
function save(rd) {
  store();
  if (!S.real || !S.api || !A.named()) return;
  if (S.savP[rd]) S.dirty[rd] = true; else S.savP[rd] = send(rd);
}
async function send(rd) {
  let bad = null;
  do { S.dirty[rd] = false; status('Saving…');
    try { await A.api('pofantasy/save', { rd, lineup: S.L[rd] }); bad = null; } catch (e) { bad = e; }
  } while (S.dirty[rd]);
  delete S.savP[rd];
  if (!bad) { S.srv[rd] = { ...S.L[rd] }; status('Saved'); await loadBoard(); redraw(); return; }
  if (bad.code === 409 || bad.code === 400) { await load(); S.msg = bad.message; redraw(); return; } // show what the server has
  status(`Not saved: ${bad.message === 'Failed to fetch' ? 'couldn\'t reach Fumbull. Check your connection and change the lineup again.' : bad.message}`);
}
function need() {
  const q = new URLSearchParams(location.hash.split('?')[1] || '');
  if (q.get('join')) F.store.set('acctJoin', q.get('join'));
  const waits = [];
  if (!F.PR) waits.push(F.prLoad()); // ratings, for the projected seeds
  if (S.loaded && S.who === (A.me?.user?.name || '')) {
    if (waits.length) return Promise.all(waits);
    return F.store.get('acctJoin', '') && A.named() ? A.join().then(lg => { if (lg) S.lg = lg; return loadBoard(); }) : null;
  }
  return S.busy ||= Promise.all(waits).then(load).finally(() => { S.busy = null; }); // load() needs the ratings
}

/* ---------- the lineup ---------- */
function result(rd, id, pts) { // [points or null, text]
  const g = gameOf(rd, P(id)?.team), x = pts?.[rd]?.[id];
  if (x) return [x[0], x[1]];
  return g && g.st === 'final' ? [0, 'No stats'] : g && g.st === 'live' ? [0, 'No stats yet'] : [null, ''];
}
function tile(rd, slot, L, pts, own) {
  const id = L[slot], p = id && P(id);
  if (id === null) return `<div class="pf-s"><span class="pf-k">${label(slot)}</span><b>Hidden</b><small>Shows at kickoff</small></div>`;
  if (!p) return own ? `<button type="button" class="pf-s none${S.slot === slot ? ' sel' : ''}" data-pfslot="${slot}" aria-pressed="${S.slot === slot}"><span class="pf-k">${label(slot)}</span><b>${lineupOver(rd) ? 'Empty' : `Pick ${{ RB: 'an RB', FLEX: 'an RB, WR, or TE', K: 'a kicker', DEF: 'a defense' }[label(slot) === 'RB' ? 'RB' : slot] || `a ${label(slot)}`}`}</b></button>`
    : `<div class="pf-s none"><span class="pf-k">${label(slot)}</span><b>Empty</b></div>`;
  const g = gameOf(rd, p.team), lk = lockedP(rd, id), [v, line] = result(rd, id, pts);
  const opp = g ? `${g.h === p.team ? (rd === 'SB' ? 'vs.' : 'vs') : rd === 'SB' ? 'vs.' : '@'} ${g.h === p.team ? g.a : g.h}` : '';
  return `<div class="pf-s${lk ? ' lk' : ''}"><span class="pf-k">${label(slot)}</span><b>${F.tmb(p.team)}${F.pLink(p)}${lk ? '' : F.injPill(p)}</b>
    <small>${esc(opp)}${line ? `, ${esc(line)}` : lk ? '' : `, ${esc(g ? lockTxt(g) : '')}`}</small>
    <em>${v != null ? f1(v) : `<span class="mute" title="Fumbull's projection">${f1(proj(p, g))} proj</span>`}</em>
    ${own && !lk ? `<button type="button" class="pf-x" data-pfout="${slot}" aria-label="Remove ${esc(p.name)}">✕</button>` : g?.st === 'live' ? '<span class="live pf-lv">● Live</span>' : ''}</div>`;
}
const total = (rd, L, pts) => Object.values(L).reduce((n, id) => n + (id ? result(rd, id, pts)[0] || 0 : 0), 0);
const lineupOver = rd => S.real && S.rounds[rd].every(gameLocked);
const grid = (rd, L, pts, own) => `<div class="pf-grid">${KEYS.map(s => tile(rd, s, L, pts, own)).join('')}</div>`;

/* ---------- the player list ---------- */
function pool() {
  const rd = S.rd, L = S.L[rd] || {}, q = S.q.trim().toLowerCase();
  const slotPos = S.slot && !S.pos ? SLOTS[S.slot] : S.pos ? [S.pos] : null;
  const all = F.D.players.filter(p => { const g = gameOf(rd, p.team); return g && !(S.real && gameLocked(g)) && (!slotPos || slotPos.includes(p.pos)) && (!S.team || p.team === S.team) && (!q || p.name.toLowerCase().includes(q)); })
    .map(p => ({ p, g: gameOf(rd, p.team), used: usedIn(p.id, rd) })).map(x => ({ ...x, v: proj(x.p, x.g) })).sort((a, b) => b.v - a.v);
  if (!all.length) return `<p class="mute">${q ? 'No players match. Check the spelling, position, and team.' : 'No players left to pick in this round.'}</p>`;
  const rows = all.slice(0, MAX).map(({ p, g, used, v }) => {
    const inn = Object.values(L).includes(p.id), opp = g.a === p.team ? g.h : g.a;
    const act = used ? `<span class="mute small">Used: ${NAME[used]}</span>` : inn ? '<span class="good">✓ In your lineup</span>' : `<button type="button" class="btn sm" data-pfadd="${esc(p.id)}" aria-label="Add ${esc(p.name)}">Add</button>`;
    return `<tr class="${inn ? 'me' : ''}"><td class="l stk">${F.pLink(p)} <span class="mute small">${p.pos === 'DEF' ? 'D/ST' : p.pos}</span>${F.injPill(p)}</td><td class="l">${act}</td><td><b>${v ? f1(v) : '–'}</b></td><td class="l">${F.tmb(p.team, 1)} <span class="mute">${rd === 'SB' ? 'vs.' : g.h === p.team ? 'vs' : '@'}</span> ${F.tmb(opp, 1)}</td><td>${f1(F.avg(p.wk.map(w => w.ppr || 0)))}</td></tr>`; }).join('');
  return `<table><thead><tr><th class="l stk">Player</th><th class="l"><span class="vh">Add</span></th><th title="Fumbull's projection for this game, in PPR points">Proj</th><th class="l">Game</th><th title="PPR points per game this season">Per game</th></tr></thead><tbody>${rows}</tbody></table>
    ${all.length > MAX ? `<p class="note">The top ${MAX} of ${all.length} by projection. Search, or pick a position or team, to see the rest.</p>` : ''}`;
}
const poolDraw = () => { const el = document.getElementById('pf-pool'); if (el) el.innerHTML = pool(); };

/* ---------- leaderboard ---------- */
function board() {
  if (!S.real) return '';
  const B = S.board; if (!B) return `<div class="card"><h2>Leaderboard</h2><p class="mute">${S.api ? 'The leaderboard didn\'t load. Reload the page to try again.' : 'The leaderboard isn\'t on yet.'}</p></div>`;
  const lg = S.lg && A.me?.leagues.find(l => String(l.id) === S.lg), rds = openRds();
  const rows = B.rows.map(r => `<tr class="${r.me ? 'me' : ''}"><td>${B.started ? r.rank : '–'}</td><td class="l">${A.who(r)}${r.me ? ' <span class="mute small">(you)</span>' : ''}</td><td><b>${f1(r.pts)}</b></td>${rds.map(k => `<td>${k in r.rds ? f1(r.rds[k]) : '–'}</td>`).join('')}<td>${r.left}</td><td class="l">${Object.keys(r.rds).length ? `<button class="btn sm ghost" data-pfview="${esc(r.name)}" aria-label="See ${esc(r.name)}'s lineups">See lineups</button>` : ''}</td></tr>`).join('');
  return `<div class="stack"><div class="head"><h2>${lg ? esc(lg.name) : 'Leaderboard'}</h2><span class="mute small">${B.players} player${B.players === 1 ? '' : 's'}</span></div>
    <div class="bc-acts">${lg ? `<button class="btn sm" data-pfinvite="${esc(lg.code)}">Copy invite link</button>` : ''}<a class="btn sm" href="#account">${A.me?.leagues?.length ? 'Your leagues' : 'Start a private league'}</a></div>
    ${rows ? `<div class="card flush scroll"><table><thead><tr><th>Rank</th><th class="l">Player</th><th>Total</th>${rds.map(k => `<th>${NAME[k]}</th>`).join('')}<th title="Players in this lineup whose games aren't over">Left to play</th><th class="l"><span class="vh">Lineups</span></th></tr></thead><tbody>${rows}</tbody></table></div>` : '<p class="mute">No lineups yet. Be the first.</p>'}
    ${B.you && !B.rows.some(r => r.me) ? `<p class="mute small">You: ${B.you.rank} of ${B.players}, ${f1(B.you.pts)} points</p>` : ''}
    <p class="note">Ranked by total points over all four rounds; equal totals share a rank. Nobody can see a player you picked until that player's game kicks off.</p></div>`;
}

/* ---------- share card ---------- */
function shareCard(rd) {
  const K = F.cardKit, L = S.L[rd], any = KEYS.some(s => L[s] && result(rd, L[s], S.pts)[0] != null);
  return { title: 'My playoff fantasy lineup', file: `fumbull-playoff-fantasy-${rd.toLowerCase()}.png`, draw(ctx, logo) {
    K.frame(ctx, logo, `${S.real ? '' : 'Practice: '}${NAME[rd]} lineup`);
    ctx.textAlign = 'left';
    KEYS.forEach((s, i) => { const x = 60 + (i % 3) * 366, y = 150 + Math.floor(i / 3) * 116, p = L[s] && P(L[s]), v = p ? result(rd, p.id, S.pts)[0] : null;
      ctx.fillStyle = K.SC.card; ctx.beginPath(); ctx.roundRect(x, y, 348, 102, 16); ctx.fill();
      ctx.font = `700 20px ${K.INT}`; ctx.fillStyle = K.SC.mute; ctx.fillText(label(s), x + 20, y + 34);
      if (v != null) { ctx.textAlign = 'right'; ctx.fillStyle = K.SC.amberT; ctx.fillText(f1(v), x + 328, y + 34); ctx.textAlign = 'left'; }
      const w = p ? K.badge(ctx, p.team, x + 20, y + 50, 34) : 0, t = p ? p.pos === 'DEF' ? `${nick(p.team)} D/ST` : F.shortName(p.name) : 'Empty';
      K.fit(ctx, t, 700, 28, K.INT, 300 - w, 16); ctx.fillStyle = p ? K.SC.cream : K.SC.mute; ctx.fillText(t, x + 20 + (w ? w + 12 : 0), y + 77); });
    ctx.font = `700 28px ${K.INT}`; ctx.fillStyle = K.SC.amberT; ctx.fillText(`${any ? `${f1(total(rd, L, S.pts))} points. ` : ''}Play: fumbull.com/#playoff-fantasy`, 60, 540);
  } };
}

/* ---------- page ---------- */
function view() {
  const hero = '<section class="hero ink"><div class="wrap"><a class="crumb" href="#playoffs">← Playoff picture</a><h1>Playoff fantasy</h1><p>Set a lineup for each playoff round, but use every player only once. Save a star for the Super Bowl, or play them now in case their team goes home? Free, with private leagues for friends.</p></div></section>';
  if (!S.loaded) return hero + F.loadingHTML('Loading playoff fantasy…');
  if (S.view) { const v = S.view, all = RDS.filter(r => v.lineups[r]);
    return `${hero}<section class="sec"><div class="wrap stack"><div class="head"><h2>${esc(v.name)}'s lineups</h2><button class="btn sm" data-pfback="1">Back to the leaderboard</button></div>
      ${all.reverse().map(r => `<div class="card"><div class="head"><h2>${NAME[r]}</h2><b>${f1(total(r, v.lineups[r], v.pts))} points</b></div>${grid(r, v.lineups[r], v.pts, false)}</div>`).join('')}</div></section>`; }
  const rd = S.rd, L = S.L[rd] ||= {}, n = Object.keys(L).length, games = S.rounds[rd], over = lineupOver(rd), you = S.board?.you;
  const teams = [...new Set(games.filter(g => !(S.real && gameLocked(g))).flatMap(g => [g.a, g.h]))].sort((a, b) => nick(a).localeCompare(nick(b)));
  if (S.team && !teams.includes(S.team)) S.team = '';
  const rest = openRds().length < 4 && S.real && games.every(g => g.st === 'final') && rd === openRds().at(-1);
  const controls = `<div class="controls">${over ? '' : `<label class="tfsearch"><span class="vh">Find a player</span><input id="pf-q" type="search" value="${esc(S.q)}" placeholder="Find a player by name" autocomplete="off"></label>`}
    ${openRds().length > 1 ? `<label class="small">Round <select id="pf-rd">${openRds().map(r => `<option value="${r}"${r === rd ? ' selected' : ''}>${NAME[r]}</option>`).join('')}</select></label>` : ''}
    ${over ? '' : `<label class="small">Position <select id="pf-pos"><option value="">${S.slot ? `Fits ${label(S.slot)}` : 'All'}</option>${F.POS.map(p => `<option value="${p}"${p === S.pos ? ' selected' : ''}>${p === 'DEF' ? 'D/ST' : p}</option>`).join('')}</select></label>
    <label class="small">Team <select id="pf-team"><option value="">All</option>${teams.map(t => `<option value="${t}"${t === S.team ? ' selected' : ''}>${esc(F.D.T[t].name)}</option>`).join('')}</select></label>`}
    ${S.real && A.named() ? `<label class="small">Leaderboard <select id="pf-lg">${A.leagueOpts(S.lg)}</select></label>` : ''}</div>`;
  const lockD = S.lock && F.dtf(undefined, { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date(S.lock));
  const intro = !S.real ? `<div class="card"><h2>Practice for now</h2><p>The 14 playoff teams aren't set yet, so this wild card lineup uses today's projected seeds and stays in this browser. Real lineups open once the regular season ends${lockD ? `, and the first players lock at kickoff on ${esc(lockD)}` : ''}.</p></div>`
    : rest ? '<div class="card"><h2>This round is over</h2><p>The next round opens here as soon as its matchups are set.</p></div>' : '';
  const gate = S.real && (S.api ? A.named() ? '' : A.gate('Sign in to enter your lineup and join the leaderboard. A lineup you set before signing in stays in this browser and is saved to your account once you do.')
    : '<div class="card"><h2>Saving isn\'t on yet</h2><p>Your lineup stays in this browser for now. Check back soon to enter it.</p></div>');
  const stat = S.real && you ? `<div class="kv pk-sum"><div><span>${NAME[rd]}</span><b>${f1(total(rd, L, S.pts))}</b></div><div><span>All rounds</span><b>${f1(you.pts)}</b></div>${S.board.started ? `<div><span>Rank</span><b>${you.rank} of ${S.board.players}</b></div>` : ''}<div><span>Left to play</span><b>${you.left}</b></div></div>` : '';
  const byes = rd === 'WC' ? S.real ? 'The two 1 seeds have a bye, so their players can\'t be picked until the divisional round.' : 'The two 1 seeds have a bye, so their players aren\'t listed.' : '';
  const used = RDS.filter(r => r !== rd && S.L[r] && Object.keys(S.L[r]).length);
  const msg = S.msg || (/^Saved|^$/.test(A.msg) ? '' : A.msg);
  return `${hero}<section class="sec"><div class="wrap">${controls}<div class="stack">${msg ? `<p class="ac-ok" role="status">${esc(msg)}</p>` : ''}${intro}${gate || ''}
    <div class="card" id="pf-lineup"><div class="head"><h2>Your ${NAME[rd].toLowerCase().replace('super bowl', 'Super Bowl')} lineup</h2></div>${stat}
      <p class="bc-stat"><b>${n} of ${N} spots filled</b> <span class="mute small" id="pf-save" role="status">${esc(S.real ? S.save : 'Practice, kept in this browser')}</span></p>
      ${grid(rd, L, S.pts, true)}
      <div class="bc-acts">${n ? '<button class="btn" data-pfshare="1">Share lineup</button>' : ''}${KEYS.some(s => L[s] && !lockedP(rd, L[s])) ? '<button class="btn ghost" data-pfclear="1">Clear lineup</button>' : ''}</div>
      ${used.length ? `<p class="small"><b>Already used:</b> ${used.map(r => `${NAME[r]}: ${Object.values(S.L[r]).map(id => esc(P(id).pos === 'DEF' ? `${nick(P(id).team)} D/ST` : F.shortName(P(id).name))).join(', ')}`).join('. ')}.</p>` : ''}
      <p class="note">Players lock at the kickoff of their own game, and until then you can swap them as often as you like. A locked player counts as used, even without playing a snap. ${byes}</p></div>
    ${over ? '' : `<div class="card flush scroll" id="pf-poolc"><h2>${S.slot ? `Pick your ${label(S.slot)}` : 'Players'}</h2><div id="pf-pool">${pool()}</div></div>`}
    ${board()}
    <div class="card"><h2>Scoring</h2><p>PPR for everyone, whatever scoring you use on the rest of Fumbull. Passing: 1 point per 25 yards, 4 per touchdown, and -2 per interception. Rushing and receiving: 1 point per 10 yards, 6 per touchdown, and 1 per catch. Return touchdowns are 6, 2-point conversions 2, and lost fumbles -2.</p>
      <p>Kickers: 3 points for a field goal under 40 yards, 4 from 40 to 49, and 5 from 50 or more, 1 per extra point, and -1 per miss. D/ST: 1 per sack, 2 per interception, fumble recovery, safety, or blocked kick, 6 per touchdown, and 10, 7, 4, 1, 0, -1, or -4 for allowing 0, 1 to 6, 7 to 13, 14 to 20, 21 to 27, 28 to 34, or 35 or more points.</p>
      <p class="note">Points during games are unofficial, from ESPN's public box scores. nflverse's official stats replace them the next morning, so a total can still move a little.</p></div></div></div></section>`;
}

/* ---------- events ---------- */
function add(id) {
  const rd = S.rd, p = P(id), L = S.L[rd] ||= {}; if (!p || usedIn(id, rd) || Object.values(L).includes(id)) return;
  const free = s => !L[s] && fits(p, s), canSwap = s => fits(p, s) && L[s] && !lockedP(rd, L[s]);
  const s = S.slot && fits(p, S.slot) && !(L[S.slot] && lockedP(rd, L[S.slot])) ? S.slot : KEYS.find(free) || null;
  if (!s) { const swaps = KEYS.filter(canSwap); S.msg = swaps.length ? `No open spot fits ${p.name}. Remove someone first.` : `Every spot that fits ${p.name} is locked.`; redraw(); document.getElementById('pf-lineup')?.scrollIntoView({ block: 'start' }); return; }
  L[s] = id; S.slot = ''; S.q = ''; save(rd); redraw();
}
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-pfslot],[data-pfout],[data-pfadd],[data-pfclear],[data-pfshare],[data-pfview],[data-pfback],[data-pfinvite]'); if (!b) return;
  const d = b.dataset; S.msg = '';
  if (d.pfslot) { S.slot = S.slot === d.pfslot ? '' : d.pfslot; S.pos = ''; redraw(); if (S.slot) document.getElementById('pf-poolc')?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }
  else if (d.pfout) { delete S.L[S.rd][d.pfout]; save(S.rd); redraw(); document.querySelector(`[data-pfslot="${d.pfout}"]`)?.focus({ preventScroll: true }); }
  else if (d.pfadd) add(d.pfadd);
  else if (d.pfclear) { const L = S.L[S.rd]; for (const s of KEYS) if (L[s] && !lockedP(S.rd, L[s])) delete L[s]; save(S.rd); redraw(); }
  else if (d.pfshare) F.share(shareCard(S.rd));
  else if (d.pfback) { S.view = null; redraw(); }
  else if (d.pfinvite) { const link = `https://fumbull.com/#playoff-fantasy?join=${d.pfinvite}`; await navigator.clipboard?.writeText(link).then(() => { S.msg = 'Invite link copied.'; }, () => { S.msg = link; }); redraw(); }
  else if (d.pfview) { try { S.view = await A.api('pofantasy/view?name=' + encodeURIComponent(d.pfview)); } catch (err) { S.msg = err.message; } redraw(); scrollTo(0, 0); }
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'pf-lg') { S.lg = t.value; F.store.set('acctLg', S.lg); loadBoard().then(redraw); }
  else if (t.id === 'pf-rd') { S.rd = t.value; S.slot = ''; S.msg = ''; redraw(); }
  else if (t.id === 'pf-pos') { S.pos = t.value; if (S.pos) S.slot = ''; redraw(); }
  else if (t.id === 'pf-team') { S.team = t.value; poolDraw(); }
});
document.addEventListener('input', e => { if (e.target.id === 'pf-q') { S.q = e.target.value; poolDraw(); } });
addEventListener('hashchange', () => { S.view = null; S.msg = ''; if (!here()) S.loaded = false; }); // fresh numbers on the next visit
// While games are on, new points every minute; also catches kickoffs, which lock players
setInterval(() => { if (here() && !document.hidden && S.loaded && S.real && !S.view && !S.q && Date.now() - S.at > 55000 && Object.values(S.rounds).flat().some(g => g.st !== 'final' && koOf(g) <= new Date())) load().then(redraw); }, 60000);

F.pages.push({ id: 'playoff-fantasy', match: h => h === 'playoff-fantasy', nav: 'games', need, view });
// The bracket field says when it's time to promote it: on the Playoff picture page now, and at home between rounds
let field = null;
const nextOpen = () => field?.set && field.games.some(g => g.st === 'scheduled' && koOf(g) > new Date());
const done = () => field?.set && field.games.some(g => g.rd === 'SB' && g.st === 'final');
const promo = () => `<a class="card tv-home" href="#playoff-fantasy"><b>🏟️ Playoff fantasy</b><span>${nextOpen() ? 'Set your lineup before kickoff.' : field?.set ? 'See how your lineup did.' : 'Practice a wild card lineup on today\'s projected seeds.'} Nine spots a round, and every player only once. Free, with private leagues for friends.</span><span class="tv-go">${nextOpen() ? 'Set your lineup' : field?.set ? 'See the leaderboard' : 'Practice'}</span></a>`;
(F.slots.gamesTop ||= []).push(() => done() ? '' : promo());
(F.slots.playoffsTop ||= []).unshift(() => `<section class="sec"><div class="wrap">${promo()}</div></section>`);
if (F.brSeason()) {
  const w = F.brField().then(f => { field = f; }); if (!location.hash || location.hash === '#home') F.homeWait.push(w);
  (F.slots.home ||= []).push(() => nextOpen() ? `<section class="sec"><div class="wrap">${promo()}</div></section>` : '');
}
F.search.push(q => /playoff fantasy|fantasy playoff|one and done|lineup|daily fantasy|\bdfs\b/.test(q) ? [{ href: '#playoff-fantasy', l: 'Playoff fantasy', s: 'A lineup for each playoff round, using every player only once' }] : []);
}
