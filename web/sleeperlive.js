/* Live fantasy scoreboard (#scoreboard): your Sleeper matchup this week with both lineups, each
   starter's points (Sleeper's own live scoring, so league rules are already applied), whether their
   NFL game is final, live or still to come, and a projected final that adds Fumbull projections for
   players yet to play. Also every other matchup in the league. Refreshes every 30 seconds while games
   are on and the tab is visible. Calls Sleeper's public API from the browser, like the league sync. */
{
const F = window.Fumbull, esc = (...a) => F.esc(...a);
const API = 'https://api.sleeper.app/v1';
const SB = { wk: null, mu: null, at: 0, err: '', busy: false };
const get = path => fetch(API + path).then(r => { if (!r.ok) throw new Error(`Sleeper answered ${r.status}`); return r.json(); });
async function load(force) {
  const L = F.SL; if (!L || SB.busy) return;
  if (!force && SB.mu && Date.now() - SB.at < 25000) return;
  SB.busy = true;
  try {
    const st = await get('/state/nfl');
    SB.wk = +(st?.display_week || st?.week || F.D.meta.nextWeek);
    SB.mu = await get(`/league/${L.lid}/matchups/${SB.wk}`) || [];
    SB.at = Date.now(); SB.err = '';
  } catch (e) { SB.err = e.message === 'Failed to fetch' ? 'Couldn\'t reach Sleeper. Check your connection and try again.' : e.message; }
  SB.busy = false;
  if (location.hash.startsWith('#scoreboard')) F.route(true);
}
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
// Where a player's NFL game stands this week: final, live, today, later, or bye.
function gameState(team, wk) {
  const g = F.D.T[team]?.games.find(x => x.wk === wk);
  if (!g) return { k: 'bye', t: 'Bye' };
  const L = F.LIVE[g.gid], opp = `${g.home ? 'vs' : '@'} ${g.opp}`;
  if (g.res != null || L?.st === 'final') return { k: 'final', t: `Final ${opp}` };
  if (L?.st === 'in_progress') return { k: 'live', t: `${F.liveTxt ? F.liveTxt(L) : 'Live'} ${opp}` };
  if (g.date < today()) return { k: 'final', t: `Played ${opp}` };
  return { k: 'later', t: `${g.date === today() ? 'Today' : F.dateTxt(g.date)} ${opp}` };
}
function side(m, s) {
  const M = s.M, slots = (F.SL.slots || []).filter(x => !['BN', 'IR', 'TAXI'].includes(x));
  const rows = (m.starters || []).map((sid, i) => {
    const p = M[sid] || F.D.P['DEF-' + sid], pts = m.starters_points?.[i] ?? m.players_points?.[sid] ?? 0;
    if (!p || sid === '0') return { slot: slots[i] || '', p: null, pts, gs: { k: 'empty', t: sid === '0' ? 'Empty slot' : 'Not in Fumbull\'s player list' }, proj: 0 };
    const gs = gameState(p.team, SB.wk), pr = gs.k === 'later' ? F.project(p, SB.wk).pts || 0 : 0;
    return { slot: slots[i] || p.pos, p, pts, gs, proj: pr };
  });
  const r = s.all.find(x => x.roster_id === m.roster_id);
  return { name: r ? s.name(r) : `Team ${m.roster_id}`, pts: m.custom_points ?? m.points ?? 0, rows,
    left: rows.filter(x => x.gs.k === 'later').length, live: rows.filter(x => x.gs.k === 'live').length,
    proj: (m.custom_points ?? m.points ?? 0) + rows.reduce((a, x) => a + x.proj, 0) };
}
const status = x => `<span class="sbst ${x.gs.k}">${esc(x.gs.t)}</span>`;
function table(a, b) {
  const n = Math.max(a.rows.length, b.rows.length), cell = x => x ? (x.p ? `${F.pLink(x.p)}<br>${status(x)}` : `<span class="mute">${esc(x.gs.t)}</span>`) : '';
  return `<table class="sbt"><thead><tr><th class="l">${esc(a.name)}</th><th>Pts</th><th class="sbslot">Slot</th><th>Pts</th><th class="r">${esc(b.name)}</th></tr></thead><tbody>
    ${Array.from({ length: n }, (_, i) => { const x = a.rows[i], y = b.rows[i];
      return `<tr><td class="l">${cell(x)}</td><td><b>${x ? F.f1(x.pts) : ''}</b>${x?.proj ? `<br><small class="mute">proj ${F.f1(x.proj)}</small>` : ''}</td><td class="sbslot">${esc((x || y)?.slot || '')}</td><td><b>${y ? F.f1(y.pts) : ''}</b>${y?.proj ? `<br><small class="mute">proj ${F.f1(y.proj)}</small>` : ''}</td><td class="r">${cell(y)}</td></tr>`; }).join('')}
    <tr class="tdlg"><td class="l"><b>Total</b></td><td><b>${F.f1(a.pts)}</b></td><td class="sbslot"></td><td><b>${F.f1(b.pts)}</b></td><td class="r"></td></tr></tbody></table>`;
}
function view() {
  const hero = sub => `<section class="hero ink"><div class="wrap"><a class="crumb" href="#fantasy">← Fantasy hub</a><h1>Live league scoreboard</h1><p>${sub}</p></div></section>`;
  if (!F.SL) return hero('See your Sleeper matchup update live: both lineups, points so far, who is still to play and a projected final.') +
    `<section class="sec"><div class="wrap">${F.empty('Link your Sleeper league first', 'It takes your Sleeper username, nothing else. Once it\'s linked, come back here.', '<button class="btn" data-sblink>Link a Sleeper league</button>')}</div></section>`;
  F.slEnsure();
  const s = F.slState();
  if (!SB.mu || !s) { load(); return hero(`${esc(F.SL.lname)}`) + `<section class="sec"><div class="wrap">${SB.err ? F.empty('Couldn\'t load the scoreboard', esc(SB.err), '<button class="btn" data-sbre>Try again</button>') : '<p class="mute">Loading your league from Sleeper…</p>'}</div></section>`; }
  s.all = [s.mine, ...s.teams].filter(Boolean);
  const mine = SB.mu.find(m => m.roster_id === s.mine?.roster_id), opp = mine && SB.mu.find(m => m.matchup_id === mine.matchup_id && m !== mine);
  const groups = {}; for (const m of SB.mu) if (m.matchup_id != null) (groups[m.matchup_id] ||= []).push(m);
  const others = Object.values(groups).filter(g => g.length === 2 && !g.includes(mine)).map(([a, b]) => [side(a, s), side(b, s)]);
  let main = '';
  if (mine && opp) {
    const a = side(mine, s), b = side(opp, s), lead = a.pts - b.pts, pl = a.proj - b.proj;
    main = `<div class="card sbhead"><div class="sbscore"><div><span>${esc(a.name)}</span><b class="${lead >= 0 ? '' : 'lose'}">${F.f1(a.pts)}</b><small>${a.live} playing · ${a.left} to play · proj ${F.f1(a.proj)}</small></div><em>vs</em><div><span>${esc(b.name)}</span><b class="${lead <= 0 ? '' : 'lose'}">${F.f1(b.pts)}</b><small>${b.live} playing · ${b.left} to play · proj ${F.f1(b.proj)}</small></div></div>
      <p class="verdict small">${lead === 0 && !a.left && !b.left && !a.live && !b.live ? 'All square.' : `You're ${lead >= 0 ? 'up' : 'down'} ${F.f1(Math.abs(lead))}. ${a.left + b.left + a.live + b.live ? `Projected to ${pl >= 0 ? 'win' : 'lose'} by ${F.f1(Math.abs(pl))}.` : lead >= 0 ? 'Final: you won.' : 'Final: you lost.'}`}</p></div>
      <div class="card flush scroll">${table(a, b)}</div>`;
  } else main = F.empty('No matchup this week', `Sleeper shows no head-to-head matchup for your team in week ${SB.wk}. It may be a bye or the end of your league's season.`);
  const rest = others.length ? `<div class="card"><h2>Around the league</h2><div class="sbrest">${others.map(([a, b]) => `<div><span>${esc(a.name)}</span><b>${F.f1(a.pts)}</b><b>${F.f1(b.pts)}</b><span>${esc(b.name)}</span><small class="mute">${a.left + b.left} still to play</small></div>`).join('')}</div></div>` : '';
  const ago = Math.round((Date.now() - SB.at) / 1000);
  return hero(`${esc(F.SL.lname)}, week ${SB.wk}. Points come straight from Sleeper, so your league's scoring rules apply.`) +
    `<section class="sec"><div class="wrap stack">${main}${rest}<p class="note">Updated ${ago < 5 ? 'just now' : ago + ' seconds ago'}; refreshes every 30 seconds while this page is open. <button class="btn ghost" data-sbre>Refresh now</button> "Proj" adds Fumbull's projection (${esc(F.FMT[F.fmt] || 'PPR')}) for starters whose game hasn't started; players already playing count only what they've scored. Projections are for fun, not betting advice.</p></div></section>`;
}
document.addEventListener('click', e => {
  if (e.target.closest('[data-sbre]')) load(true);
  if (e.target.closest('[data-sblink]')) { location.hash = 'fantasy'; setTimeout(() => document.querySelector('#view [data-ftab="league"]')?.click(), 300); } // open the Sleeper league tab
});
setInterval(() => { if (!document.hidden && location.hash.startsWith('#scoreboard') && F.SL) load(); }, 30000);
F.pages.push({ id: 'scoreboard', match: h => h === 'scoreboard', nav: 'fantasy', need: () => null, view });
F.search.push(q => /scoreboard|live score|my matchup|sleeper/.test(q) ? [{ href: '#scoreboard', l: 'Live league scoreboard', s: 'Your Sleeper matchup, updating live' }] : []);
}
