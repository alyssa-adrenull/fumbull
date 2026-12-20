/* Fumbull College: FBS scores (live during games), leaders, standings, team and player pages.
   Data: web/data/cfb/ from scripts/build_cfb.py (CollegeFootballData.com, a few times a week) and
   web/data/cfb/live.json from scripts/cfb_live.py on the droplet while games are on (ESPN's public scoreboard every
   15 seconds for the score, clock, ball, down and distance, red zone, timeouts, latest play, and TV; CollegeFootballData
   every 2 minutes as the backup).
   Routes: #college (Fumbull College home), #college-scores, #college-g-<game id> (game page with the live field), #college-leaders,
   #college-standings, #college-teams, #college-players, #college-t-<team id>, #college-p-<player id>. These pages are Fumbull College:
   league.js gives them their own header menu and phone menu. */
{
const F = window.Fumbull;
const { esc, empty } = F;
const C = { meta: null, teams: null, T: {}, games: null, players: null, P: {}, live: null, busy: null };
const cu = { pq: '', pteam: '', psort: 'big', pn: 100, wk: null, conf: 'top', lcat: 'passing', lconf: '', lpos: 'ALL', lsort: null, lasc: false, tcat: '' };
const get = n => fetch('data/cfb/' + n, { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error(n + ' ' + r.status); return r.json(); });
const load = () => C.busy ||= Promise.all([get('meta.json'), get('teams.json'), get('games.json')]).then(([m, t, g]) => {
  C.meta = m; C.teams = t; C.games = g; for (const x of t) C.T[x.id] = x;
}).catch(e => { C.busy = null; C.err = e.message; });
const loadPlayers = () => C.pbusy ||= get('players.json').then(d => { C.players = d; for (const p of d.players) C.P[p[0]] = p; }).catch(() => { C.pbusy = null; });
const ET = { timeZone: 'America/New_York' };
const when = g => { if (!g.date) return 'TBD'; const d = new Date(g.date), zone = g.tbd ? ET : {}; return d.toLocaleDateString(undefined, { ...zone, weekday: 'short', month: 'short', day: 'numeric' }) + (g.tbd ? ', time TBD' : ', ' + d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' })); }; // kickoff in the viewer's timezone; };
const apRank = id => C.meta.ranks.ap?.teams.find(x => x[1] === id)?.[0] ?? null;
const tName = (id, name) => { const t = C.T[id]; const r = t && apRank(id); return t ? `<a href="#college-t-${id}">${r ? `<span class="rk">${r}</span>` : ''}${esc(t.school)}</a>` : esc(name || '?'); };
const recTxt = t => `${t.w}-${t.l}`;
const confs = () => [...new Set(C.teams.map(t => t.conf).filter(Boolean))].sort();

/* ---------- live scores ---------- */
const WIN = 4 * 3600e3;
const liveWindow = () => { const now = Date.now(); return C.games?.some(g => !g.done && g.date && now >= Date.parse(g.date) - 10 * 60e3 && now <= Date.parse(g.date) + WIN); };
async function liveLoad() {
  try { const r = await fetch('data/cfb/live.json', { cache: 'no-store' }); if (!r.ok) return; const d = await r.json();
    const changed = d.updated !== C.live?.updated; C.live = d;
    if (changed && /^college/.test(location.hash.slice(1))) F.route(true);
  } catch (e) { /* not set up yet */ }
}
setInterval(() => { if (C.games && liveWindow()) liveLoad(); }, 15e3);
const liveOf = g => { const L = C.live?.games?.[g.id]; return L && (L.st === 'in_progress' || (L.st === 'completed' && !g.done)) ? L : null; };
const liveTxt = L => L.st === 'completed' ? 'Final' : L.brk?.k === 'half' || L.brk?.k === 'end2' ? 'Halftime' : `${L.q > 4 ? (L.q > 5 ? (L.q - 4) + 'OT' : 'OT') : 'Q' + (L.q || 1)} ${L.clock || ''}`.trim();
// Short label for a team on the field and scoreboard: the school's abbreviation, or the FCS opponent's name.
const abbrOf = (id, name) => { const t = C.T[id]; return (t?.abbr || (t?.school || name || '?').replace(/[^A-Za-z&]/g, '').slice(0, 4)).toUpperCase(); };
const sides = g => { let A = abbrOf(g.a, g.an), H = abbrOf(g.h, g.hn); if (A === H) { A += ' (A)'; H += ' (H)'; } return [A, H]; };
// Team with the ball inside the opponent's 20 (ESPN's red zone flag), skipping kickoffs and extra points (no down and distance).
const rzSide = L => L?.st === 'in_progress' && !L.brk && L.sit?.rz && L.sit.dd ? L.sit.pos : null;
const ballTxt = (g, L) => { const s = L.sit; if (L.st !== 'in_progress' || !s?.pos || L.brk) return '';
  return [s.dd || '', s.spot && !(s.dd || '').includes(s.spot) ? 'ball on ' + s.spot : ''].filter(Boolean).join(' · '); };
// The ball's spot on a strip from the away end zone (left) to the home end zone (right); same look as the NFL ticker.
const strip = (g, L) => { const s = L.sit; if (L.st !== 'in_progress' || L.brk || s?.ytg == null || !s.pos) return '';
  const [A, H] = sides(g), toHome = s.pos === 'a', x = toHome ? 100 - s.ytg : s.ytg;
  return `<div class="tk-field" role="img" aria-label="${esc(s.pos === 'a' ? A : H)} ball${s.spot ? ' at ' + esc(s.spot) : ''}"><span class="tk-ez">${esc(A)}</span><div class="tk-turf"><i data-s="left:${Math.max(0, Math.min(100, x))}%" class="${toHome ? 'r' : 'l'}"></i></div><span class="tk-ez">${esc(H)}</span></div>`; };
const toDots = (L, i) => L.st === 'in_progress' && L.sit?.to ? `<span class="tk-to" title="${L.sit.to[i]} timeout${L.sit.to[i] === 1 ? '' : 's'} left" aria-label="${L.sit.to[i]} timeouts left">${'<i></i>'.repeat(Math.max(0, Math.min(3, L.sit.to[i])))}${'<i class="u"></i>'.repeat(Math.max(0, 3 - L.sit.to[i]))}</span>` : '';

function gameCard(g) {
  const L = liveOf(g), hp = L ? L.hp : g.hp, ap = L ? L.ap : g.ap, fin = g.done || L?.st === 'completed', has = hp != null && (fin || L);
  const T = C.live?.games?.[g.id], tv = !fin && T?.tv, on = L?.st === 'in_progress', rz = on && rzSide(L), [A, H] = sides(g);
  const side = (id, name, pts, won, home) => { const t = C.T[id], k = home ? 'h' : 'a';
    return `<div class="row${fin && !won ? ' lost' : ''}"><span>${home && !g.neutral ? '<i class="at">@</i>' : ''}<b>${tName(id, name)}</b>${on && L.sit?.pos === k && !L.brk ? ' <span class="tk-ball" title="Has the ball">🏈</span>' : ''}${on ? toDots(L, home ? 1 : 0) : ''} <span class="mute small">${t ? recTxt(t) : 'FCS'}</span></span><span class="${has ? 'sc' : 'mute small'}">${has ? pts : ''}</span></div>`; };
  const status = `<a href="#college-g-${g.id}">${L ? `<span class="live">● ${esc(liveTxt(L))}</span>` : g.done ? 'Final' : esc(when(g))}</a>`;
  const bt = on ? ballTxt(g, L) : '';
  return `<div class="game${rz ? ' rz' : ''}"${rz ? ` title="${esc(rz === 'a' ? A : H)} is inside the opponent’s 20"` : ''}><div class="when">${status}${tv ? ` · <span class="tv">${esc(tv)}</span>` : ''}${g.notes ? ` · ${esc(g.notes)}` : ''}</div>
    ${side(g.a, g.an, ap, ap > hp, false)}${side(g.h, g.hn, hp, hp > ap, true)}
    ${on && (bt || rz) ? `<div class="tk-dd">${rz ? `<span class="rz-tag">${esc(rz === 'a' ? A : H)} in the red zone</span>${bt ? ' · ' : ''}` : ''}${esc(bt)}</div>${strip(g, L)}` : ''}
    <div class="gfoot"><span>${esc(g.venue || '')}</span><a href="#college-g-${g.id}">${on ? '<b>Follow live</b>' : fin ? 'Box score' : 'Game page'}</a></div></div>`;
}

/* ---------- #college-g-<id>: game page, with the live field during games ---------- */
// The NFL live field (replay.js, F.liveField) drawn with college colours. It reads team colours through
// F.teamColor/F.teamInk, so those point at this game's two schools while it draws (synchronously), then go back.
const inkOn = hex => { const n = parseInt((hex || '').slice(1), 16); if (isNaN(n)) return '#fff'; const l = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; return l > 0.6 ? '#14181A' : '#fff'; };
function liveField(g, L) {
  if (!F.liveField || L.st !== 'in_progress') return '';
  const [A, H] = sides(g), cols = { [A]: C.T[g.a]?.color || '#5B6770', [H]: C.T[g.h]?.color || '#1E6C7B' };
  // College halftime is 20 minutes, the NFL's about 13: the shared countdown counts 13, so start it 7 minutes later.
  const half = L.brk && (L.brk.k === 'half' || L.brk.k === 'end2') && L.brk.since ? new Date(Date.parse(L.brk.since) + 420e3).toISOString() : null;
  const sit = L.sit && !L.brk ? { ...L.sit, pos: L.sit.pos === 'a' ? A : H } : null;
  const N = { st: 'in_progress', status: liveTxt(L), q: L.q, left: L.left, as: L.ap, hs: L.hp, sit, brk: L.brk ? { ...L.brk, since: half || L.brk.since } : null };
  const c0 = F.teamColor, k0 = F.teamInk;
  F.teamColor = id => cols[id] || '#1E6C7B'; F.teamInk = id => inkOn(cols[id]);
  try { return F.liveField('cfb-' + g.id, N, A, H).replace('halftime usually lasts about 13 minutes', 'college halftime usually lasts about 20 minutes'); } catch (e) { return ''; } finally { F.teamColor = c0; F.teamInk = k0; }
}
function gamePage(id) {
  const g = C.games.find(x => x.id === id); if (!g) return F.notFound();
  const T = C.live?.games?.[g.id], L = liveOf(g), [A, H] = sides(g), fin = g.done || L?.st === 'completed';
  const hp = L ? L.hp : g.hp, ap = L ? L.ap : g.ap, has = hp != null && (fin || L);
  const nm = (tid, name) => C.T[tid]?.school || name || '?';
  const score = has ? `<div class="score"><div><a href="#college-t-${g.a}">${esc(nm(g.a, g.an))}</a><b class="${fin && ap < hp ? 'lose' : ''}">${ap}</b></div><span>${L ? esc(liveTxt(L)) : 'Final'}</span><div><a href="#college-t-${g.h}">${esc(nm(g.h, g.hn))}</a><b class="${fin && hp < ap ? 'lose' : ''}">${hp}</b></div></div>` : '';
  const wp = L?.st === 'in_progress' && T?.hwp != null ? `<p class="note">${esc(nm(g.h, g.hn))} win chance ${Math.round(T.hwp * 100)}% (CollegeFootballData’s model, updated every 2 minutes).</p>` : '';
  const ql = T && (T.hl?.length || T.al?.length) && (L || fin) ? (() => {
    const n = Math.max(4, T.hl?.length || 0, T.al?.length || 0), hd = i => i < 4 ? 'Q' + (i + 1) : n > 5 ? (i - 3) + 'OT' : 'OT';
    const row = (tid, name, ls, tot) => `<tr><td class="l">${tName(tid, name)}</td>${Array.from({ length: n }, (_, i) => `<td>${ls?.[i] ?? '–'}</td>`).join('')}<td class="b">${tot ?? ''}</td></tr>`;
    return `<div class="card flush scroll"><h2>Scoring by quarter</h2><table><thead><tr><th class="l">Team</th>${Array.from({ length: n }, (_, i) => `<th>${hd(i)}</th>`).join('')}<th>Total</th></tr></thead><tbody>${row(g.a, g.an, T.al, ap)}${row(g.h, g.hn, T.hl, hp)}</tbody></table>${wp}</div>`; })() : wp;
  const ldr = T?.ldr?.length && (L || fin) ? `<div class="card flush scroll"><h2>Game leaders</h2><table><thead><tr><th class="l">Leader</th><th class="l">Player</th><th class="l">Team</th><th class="l">Line</th></tr></thead><tbody>${T.ldr.map(r => `<tr><td class="l">${esc(r[0])}</td><td class="l"><b>${esc(r[1])}</b></td><td class="l">${esc(r[2] === 'a' ? A : H)}</td><td class="l">${esc(r[3].toLowerCase().replace(/\b(td|int)\b/g, m => m.toUpperCase()))}</td></tr>`).join('')}</tbody></table></div>` : '';
  const tape = [['Record', g.a, g.h, t => recTxt(t)], ['Conference', g.a, g.h, t => t.conf], ['Points per game', g.a, g.h, t => (t.pf / Math.max(1, t.w + t.l)).toFixed(1)], ['Allowed per game', g.a, g.h, t => (t.pa / Math.max(1, t.w + t.l)).toFixed(1)], ['AP rank', g.a, g.h, t => apRank(t.id) ?? '–']];
  const ta = C.T[g.a], th = C.T[g.h];
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#college-scores">← College scores</a>
    ${score}<h1>${esc(nm(g.a, g.an))} ${g.neutral ? 'vs.' : 'at'} ${esc(nm(g.h, g.hn))}</h1>
    <p>${esc(when(g))}${g.venue ? `, ${esc(g.venue)}` : ''}.${g.notes ? ` ${esc(g.notes)}.` : ''}${!fin && T?.tv ? ` On ${esc(T.tv)}.` : ''}</p></div></section>
  ${L ? liveField(g, L) : ''}
  <section class="sec"><div class="wrap stack">
    ${ql}${ldr}
    ${ta || th ? `<div class="card flush scroll"><h2>Tale of the tape</h2><table><thead><tr><th class="l">Stat</th><th>${C.T[g.a] ? `<a href="#college-t-${g.a}">${esc(A)}</a>` : esc(A)}</th><th>${C.T[g.h] ? `<a href="#college-t-${g.h}">${esc(H)}</a>` : esc(H)}</th></tr></thead><tbody>${tape.map(r => `<tr><td class="l">${esc(r[0])}</td><td>${ta ? esc(String(r[3](ta))) : 'FCS'}</td><td>${th ? esc(String(r[3](th))) : 'FCS'}</td></tr>`).join('')}</tbody></table></div>` : ''}
    ${!L && !fin ? `<p class="note">The live field, score, and game leaders appear here once the game kicks off, and update every 15 seconds.</p>` : ''}
    ${credit()}
  </div></section>`;
}

/* ---------- #college: Fumbull College home ---------- */
function homeView() {
  if (!C.players) loadPlayers().then(() => { if (location.hash.slice(1) === 'college' || !location.hash) F.route(true); });
  const now = Date.now(), G = C.games;
  const live = G.filter(liveOf);
  const upcoming = G.filter(g => !g.done && !liveOf(g) && g.date && Date.parse(g.date) + WIN >= now).sort((a, b) => a.date.localeCompare(b.date));
  const ranked = g => apRank(g.h) || apRank(g.a);
  const recent = G.filter(g => g.done && g.date).sort((a, b) => b.date.localeCompare(a.date));
  const poll = C.meta.ranks.cfp || C.meta.ranks.ap, pollName = C.meta.ranks.cfp ? 'College Football Playoff rankings' : 'AP Top 25';
  const top1 = poll && C.T[poll.teams[0]?.[1]];
  const perG = (t, k) => t[k] / Math.max(1, t.w + t.l);
  const off = [...C.teams].sort((a, b) => perG(b, 'pf') - perG(a, 'pf'))[0], def = [...C.teams].sort((a, b) => perG(a, 'pa') - perG(b, 'pa'))[0];
  const best = [...C.teams].sort((a, b) => (b.w - b.l) - (a.w - a.l) || (b.pf - b.pa) - (a.pf - a.pa))[0];
  const bowls = G.filter(g => g.st === 'postseason'), bowlsDone = bowls.filter(g => g.done).length;
  const crumb = bowls.length ? `bowl season, ${bowlsDone} of ${bowls.length} bowl and playoff games played` : `week ${defaultWeek()}`;
  const cfp = G.filter(g => /playoff|national championship/i.test(g.notes || '') && !g.done && !liveOf(g)).sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  const next = live.length ? null : upcoming.find(ranked) || upcoming[0];
  const nm = (id, name) => C.T[id]?.school || name || '?';
  const lead = live.length ? `${live.length} college game${live.length > 1 ? 's' : ''} live now`
    : top1 ? `${top1.school} ${C.meta.ranks.cfp ? 'tops the College Football Playoff rankings' : 'is No. 1 in the AP poll'} at <span class="nw">${recTxt(top1)}</span>` : `College football, ${C.meta.season}`;
  const sub = next ? `Next up: ${esc(nm(next.a, next.an))} ${next.neutral ? 'vs.' : 'at'} ${esc(nm(next.h, next.hn))}${next.notes ? ` in the ${esc(next.notes.replace(/^The /, ''))}` : ''}, ${esc(when(next))}.` : live.length ? 'Scores, the ball, and down and distance update every 15 seconds.' : '';
  const slate = (live.length ? [...live, ...upcoming] : upcoming).slice(0, 8);
  const results = (recent.filter(ranked).length >= 4 ? recent.filter(ranked) : recent).slice(0, 6);
  // stat leaders (players.json loads in the background; the card fills in when it lands)
  const LEAD = [['passing', 'YDS', 'Passing yards'], ['rushing', 'YDS', 'Rushing yards'], ['receiving', 'YDS', 'Receiving yards'], ['defensive', 'TOT', 'Tackles']];
  const leaders = C.players ? `<div class="grid2 cf-ldrs">${LEAD.map(([c, k, l]) => { const top = C.players.players.filter(p => p[4][c]).map(p => [sv(p, c, k), p]).sort((a, b) => b[0] - a[0]).slice(0, 5);
    return `<div><h3 class="h3">${l}</h3><ol class="cf-top">${top.map(([v, p]) => `<li><a href="#college-p-${esc(p[0])}">${esc(p[1])}</a> <span class="mute small">${esc(C.T[p[3]]?.school || '')}</span><b>${v.toLocaleString()}</b></li>`).join('')}</ol></div>`; }).join('')}</div>`
    : `<p class="mute">Loading the leaders…</p>`;
  return `<section class="hero"><div class="wrap">
    <span class="crumb">${C.meta.season} season · ${esc(crumb)}</span>
    <h1>${lead}</h1>
    <p>${sub} Every FBS game, team, and player, with live scores during games.</p>
    <div class="figs">
      <div class="fig"><b>${live.length || upcoming.filter(g => Date.parse(g.date) < now + 7 * 864e5).length}</b><span>${live.length ? 'Games live now' : 'Games in the next 7 days'}</span><small>${live.length ? 'Updated every 15 seconds' : bowls.length ? 'Bowls and playoff' : 'All FBS'}</small></div>
      <div class="fig"><b>${recTxt(best)}</b><span>Best record</span><small>${esc(best.school)}</small></div>
      <div class="fig"><b>${perG(off, 'pf').toFixed(1)}</b><span>Most points per game</span><small>${esc(off.school)}</small></div>
      <div class="fig"><b>${perG(def, 'pa').toFixed(1)}</b><span>Fewest points allowed per game</span><small>${esc(def.school)}</small></div>
    </div>
  </div></section>
  <section class="sec"><div class="wrap stack">
    ${slate.length ? `<div><div class="head"><h2>${live.length ? 'Live and up next' : 'Up next'}</h2><a class="more" href="#college-scores">All scores</a></div><div class="games rail">${slate.map(gameCard).join('')}</div></div>` : ''}
    ${cfp.length ? `<div><div class="head"><h2>College Football Playoff</h2><a class="more" href="#college-playoff">The bracket</a></div><div class="games rail">${cfp.slice(0, 6).map(gameCard).join('')}</div></div>` : ''}
    <div class="grid2">
      ${poll ? `<div class="card"><div class="head"><h2>${pollName}</h2><a class="more" href="#college-scores">Full poll</a></div><ol class="cf-top">${poll.teams.slice(0, 10).map(r => { const t = C.T[r[1]]; return t ? `<li><span class="rk">${r[0]}</span><a href="#college-t-${t.id}">${esc(t.school)}</a> <span class="mute small">${esc(t.conf)}</span><b>${recTxt(t)}</b></li>` : ''; }).join('')}</ol></div>` : ''}
      <div class="card"><div class="head"><h2>Latest results</h2><a class="more" href="#college-scores">All scores</a></div><ul class="cf-top">${results.map(g => { const aw = g.ap > g.hp; return `<li><a href="#college-g-${g.id}">${aw ? '<b class="w">' : ''}${esc(nm(g.a, g.an))} ${g.ap}${aw ? '</b>' : ''}, ${!aw ? '<b class="w">' : ''}${esc(nm(g.h, g.hn))} ${g.hp}${!aw ? '</b>' : ''}</a> <span class="mute small">${esc(g.notes || when(g))}</span></li>`; }).join('')}</ul></div>
    </div>
    <div class="card"><div class="head"><h2>Stat leaders</h2><a class="more" href="#college-leaders">Every stat</a></div>${leaders}</div>
    <div class="grid2">
      <a class="card cf-go" href="#college-teams"><h2>Teams</h2><p class="mute">All ${C.teams.length} FBS teams by conference.</p></a>
      <a class="card cf-go" href="#college-players"><h2>Players</h2><p class="mute">Every FBS player with a stat this season.</p></a>
    </div>
    ${credit()}
  </div></section>`;
}

/* ---------- #college-scores: scores and the poll ---------- */
const weekKey = g => g.st === 'postseason' ? 'bowls' : String(g.wk);
function defaultWeek() {
  const now = Date.now(), next = C.games.find(g => !g.done && g.date && Date.parse(g.date) + WIN >= now);
  return next ? weekKey(next) : weekKey(C.games[C.games.length - 1]);
}
function scoresView() {
  const wk = cu.wk || defaultWeek();
  const weeks = [...new Set(C.games.map(weekKey))].sort((a, b) => (a === 'bowls') - (b === 'bowls') || a - b);
  const inConf = g => cu.conf === 'all' || (cu.conf === 'top' ? apRank(g.h) || apRank(g.a) : g.hc === cu.conf || g.ac === cu.conf);
  const list = C.games.filter(g => weekKey(g) === wk && inConf(g));
  const live = list.filter(liveOf).length;
  const poll = C.meta.ranks.cfp || C.meta.ranks.ap;
  const pollName = C.meta.ranks.cfp ? 'College Football Playoff rankings' : 'AP Top 25';
  const confSel = `<label class="tfpick"><select id="cf-conf" aria-label="Which games">${[['top', 'Top 25 games'], ['all', 'All FBS games'], ...confs().map(c => [c, c])].map(([v, l]) => `<option value="${esc(v)}" ${cu.conf === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
  return `<section class="hero ink"><div class="wrap"><h1>College games, ${C.meta.season}</h1>
    <p>Every FBS game, ${C.live ? 'with live scores, the ball, and down and distance during games' : 'with final scores'}, plus stat leaders, conference standings, and team pages. ${live ? `<b class="live">● ${live} game${live > 1 ? 's' : ''} live now</b> <span class="mute">Scores, the ball, and down and distance refresh every 15 seconds${C.live.updated ? `, last at ${new Date(C.live.updated).toLocaleTimeString(undefined, { ...ET, hour: 'numeric', minute: '2-digit' })} ET` : ''}.</span>` : ''}</p>
    ${nav('college')}</div></section>
  <section class="sec"><div class="wrap stack">
    <div class="controls"><div class="weeks" role="group" aria-label="Week">${weeks.map(w => `<button data-cfwk="${w}" class="${w === wk ? 'on' : ''}${w === 'bowls' ? ' wide' : ''}" aria-pressed="${w === wk}">${w === 'bowls' ? 'Bowls' : w}</button>`).join('')}</div>${confSel}</div>
    <h2 class="mt0">${wk === 'bowls' ? 'Bowl games and playoff' : 'Week ' + wk}</h2>
    ${list.length ? `<div class="games">${list.map(gameCard).join('')}</div>` : empty('No games here', cu.conf === 'top' ? 'No ranked teams play this week. Pick "All FBS games" to see every game.' : 'Try another week or conference.')}
    ${poll ? `<div class="card"><h2>${pollName}</h2><p class="mute small">${poll.type === 'postseason' ? 'Final poll' : 'Week ' + poll.week}.</p>
      <div class="scroll"><table><thead><tr><th>#</th><th class="l">Team</th><th>Record</th><th class="l">Conference</th>${C.meta.ranks.cfp ? '' : '<th>Points</th>'}</tr></thead><tbody>
      ${poll.teams.map(r => { const t = C.T[r[1]]; return t ? `<tr><td>${r[0]}</td><td class="l"><a href="#college-t-${t.id}">${esc(t.school)}</a></td><td>${recTxt(t)}</td><td class="l">${esc(t.conf)}</td>${C.meta.ranks.cfp ? '' : `<td>${r[2] ?? ''}${r[3] ? ` <span class="mute small">(${r[3]})</span>` : ''}</td>`}</tr>` : ''; }).join('')}</tbody></table></div></div>` : ''}
    ${credit()}
  </div></section>`;
}
// The college pages' menu is the header's own now (league.js swaps it in), so the pages no longer carry their own.
const REL = { college: [['college-playoff', 'Playoff bracket'], ['college-standings', 'Standings']], 'college-standings': [['college-teams', 'All teams'], ['college-playoff', 'Playoff bracket']],
  'college-playoff': [['college-scores', 'All games'], ['college-standings', 'Standings']], 'college-leaders': [['college-players', 'All players'], ['college-compare', 'Compare players']],
  'college-teams': [['college-standings', 'Standings'], ['college-compare', 'Compare teams']] };
const nav = on => REL[on] ? `<p class="mt pl-links">${REL[on].map(([h, l]) => `<a class="btn" href="#${h}">${l}</a>`).join(' ')}</p>` : '';
const credit = () => `<p class="note">College data provided by <a href="https://collegefootballdata.com" rel="noopener">CollegeFootballData.com</a>, updated ${esc(C.meta.built)}${C.live ? '. Live scores, ball position, down and distance, timeouts, latest play, and TV from ESPN’s public scoreboard every 15 seconds during games, with CollegeFootballData as the backup' : ''}. Not official NCAA data. FBS teams only; FCS opponents are shown by name.</p>`;

/* ---------- #college-teams: every FBS team, by conference ---------- */
// Conferences folded shut on the Teams page, kept for the visit (sessionStorage) so they stay shut on the way back.
const shut = new Set((() => { try { return JSON.parse(sessionStorage.getItem('fumbull.cfShut')) || []; } catch { return []; } })());
const saveShut = () => { try { sessionStorage.setItem('fumbull.cfShut', JSON.stringify([...shut])); } catch {} };
function teamsView() {
  const q = (cu.tq || '').trim().toLowerCase();
  const key = t => `${t.school} ${t.mascot || ''} ${t.abbr || ''}`.toLowerCase();
  const list = (cu.lconf ? [cu.lconf] : confs()).map(cf => [cf, C.teams.filter(t => t.conf === cf).sort((a, b) => a.school.localeCompare(b.school))]);
  const confSel = `<label class="tfpick"><select id="cf-lconf" aria-label="Conference"><option value="">Every conference</option>${confs().map(c => `<option ${cu.lconf === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>`;
  const all = list.every(([cf]) => shut.has(cf));
  const row = t => { const r = apRank(t.id), c = t.color || '#1E6C7B';
    return `<li data-k="${esc(key(t))}"${q && !key(t).includes(q) ? ' hidden' : ''}><a class="cf-team" href="#college-t-${t.id}"><span class="cf-badge" data-s="background:${esc(c)};color:${inkOn(c)}" aria-hidden="true">${esc((t.abbr || t.school.slice(0, 3)).slice(0, 4))}</span><span class="cf-nm"><b>${r ? `<span class="rk">${r}</span>` : ''}${esc(t.school)}</b><small>${esc(t.mascot || '')}</small></span><span class="cf-rec">${recTxt(t)}</span></a></li>`; };
  return `<section class="hero ink"><div class="wrap"><h1>College teams</h1><p>All ${C.teams.length} FBS teams for ${C.meta.season}, by conference. Pick a team for its schedule, results, player stats, and former players now in the NFL.</p>${nav('college-teams')}</div></section>
  <section class="sec"><div class="wrap stack"><div class="controls"><label class="tfsearch"><input id="cf-tq" type="search" placeholder="Find a team" aria-label="Find a team" value="${esc(cu.tq || '')}" autocomplete="off"></label>${confSel}${list.length > 1 ? `<button type="button" class="btn ghost sm" data-cffold="${all ? 'open' : 'shut'}">${all ? 'Open every conference' : 'Fold every conference'}</button>` : ''}</div>
    <div><div class="grid4" id="cf-teams">${list.map(([cf, ts]) => `<details class="card cf-conf" data-cf="${esc(cf)}"${q && !ts.some(t => key(t).includes(q)) ? ' hidden' : ''}${shut.has(cf) && !q ? '' : ' open'}><summary><h2 class="h3">${esc(cf)}</h2><span class="mute small">${ts.length} team${ts.length > 1 ? 's' : ''}</span></summary><ul class="cf-teams">${ts.map(row).join('')}</ul></details>`).join('')}</div>
    <div id="cf-tnone"${!q || list.some(([, ts]) => ts.some(t => key(t).includes(q))) ? ' hidden' : ''}>${empty('No team by that name', 'Try a school, a mascot, or another conference.')}</div>
    ${credit()}</div>
  </div></section>`;
}
// Team search filters in place, so typing keeps the cursor in the box.
function teamFilter() {
  const box = document.getElementById('cf-teams'); if (!box) return;
  const q = (cu.tq || '').trim().toLowerCase(); let n = 0;
  for (const card of box.children) { let k = 0; for (const li of card.querySelectorAll('li')) { const on = !q || li.dataset.k.includes(q); li.hidden = !on; k += on; } card.hidden = !k; if (q && k) card.open = true; else if (!q) card.open = !shut.has(card.dataset.cf); n += k; }
  document.getElementById('cf-tnone').hidden = !!n;
}

/* ---------- #college-players: every FBS player with a stat this season ---------- */
const sv = (p, c, k) => { const i = C.players.cats[c]?.indexOf(k) ?? -1; return i < 0 ? 0 : p[4][c]?.[i] || 0; };
// One number to rank seasons across positions: fantasy-style points for offense, tackles, sacks, and picks for defense, kicks for kickers.
const impact = p => sv(p, 'passing', 'YDS') / 25 + sv(p, 'passing', 'TD') * 4 - sv(p, 'passing', 'INT') * 2 + (sv(p, 'rushing', 'YDS') + sv(p, 'receiving', 'YDS')) / 10
  + (sv(p, 'rushing', 'TD') + sv(p, 'receiving', 'TD')) * 6 + sv(p, 'receiving', 'REC') * 0.5 + sv(p, 'defensive', 'TOT') + sv(p, 'defensive', 'SACKS') * 4 + sv(p, 'defensive', 'TFL') * 1.5
  + sv(p, 'interceptions', 'INT') * 5 + sv(p, 'defensive', 'PD') + sv(p, 'kicking', 'FGM') * 3 + sv(p, 'kicking', 'XPM') + sv(p, 'punting', 'NO') * 0.3;
const n0 = v => Number.isInteger(v) ? v.toLocaleString() : v;
function seasonLine(p) {
  const g = posGroup(p[2]), out = [];
  if (p[4].passing && (g === 'QB' || sv(p, 'passing', 'ATT') >= 20)) out.push(`${sv(p, 'passing', 'COMPLETIONS')}/${sv(p, 'passing', 'ATT')}, ${n0(sv(p, 'passing', 'YDS'))} pass yds, ${sv(p, 'passing', 'TD')} TD, ${sv(p, 'passing', 'INT')} INT`);
  const rush = p[4].rushing && sv(p, 'rushing', 'CAR') >= (g === 'RB' ? 1 : g === 'QB' ? 30 : 10) ? `${n0(sv(p, 'rushing', 'YDS'))} rush yds, ${sv(p, 'rushing', 'TD')} TD` : '';
  const rec = p[4].receiving ? `${sv(p, 'receiving', 'REC')} rec, ${n0(sv(p, 'receiving', 'YDS'))} yds, ${sv(p, 'receiving', 'TD')} TD` : '';
  out.push(...(g === 'WR' || g === 'TE' ? [rec, rush] : [rush, rec]).filter(Boolean));
  if (p[4].defensive && !out.length) out.push([`${sv(p, 'defensive', 'TOT')} tackles`, sv(p, 'defensive', 'SACKS') && `${sv(p, 'defensive', 'SACKS')} sacks`, sv(p, 'interceptions', 'INT') && `${sv(p, 'interceptions', 'INT')} INT`].filter(Boolean).join(', '));
  if (p[4].kicking && !out.length) out.push(`${sv(p, 'kicking', 'FGM')}/${sv(p, 'kicking', 'FGA')} FG, ${sv(p, 'kicking', 'XPM')} XP`);
  if (p[4].punting && !out.length) out.push(`${sv(p, 'punting', 'NO')} punts, ${(sv(p, 'punting', 'YDS') / Math.max(1, sv(p, 'punting', 'NO'))).toFixed(1)} avg`);
  return out.slice(0, 2).join(' · ');
}
const PGROUPS = [['ALL', 'All positions'], ['QB', 'Quarterbacks'], ['RB', 'Running backs'], ['WR', 'Wide receivers'], ['TE', 'Tight ends'], ['OL', 'Offensive line'], ['DL', 'Defensive line'], ['LB', 'Linebackers'], ['DB', 'Defensive backs'], ['K', 'Kickers'], ['P', 'Punters']];
function playersView() {
  if (!C.players) { loadPlayers().then(() => F.route(true)); return F.loadingHTML('Loading college players…'); }
  const q = (cu.pq || '').trim().toLowerCase();
  if (cu.pteam && cu.lconf && C.T[cu.pteam]?.conf !== cu.lconf) cu.pteam = '';
  let rows = C.players.players.filter(p => (!cu.lconf || C.T[p[3]]?.conf === cu.lconf) && (!cu.pteam || p[3] === +cu.pteam)
    && (cu.lpos === 'ALL' || posGroup(p[2]) === cu.lpos) && (!q || p[1].toLowerCase().includes(q) || (C.T[p[3]]?.school || '').toLowerCase().includes(q)));
  rows = cu.psort === 'name' ? rows.sort((a, b) => a[1].split(' ').slice(-1)[0].localeCompare(b[1].split(' ').slice(-1)[0]) || a[1].localeCompare(b[1])) : rows.map(p => [impact(p), p]).sort((a, b) => b[0] - a[0]).map(x => x[1]);
  const shown = rows.slice(0, cu.pn), teams = C.teams.filter(t => !cu.lconf || t.conf === cu.lconf).sort((a, b) => a.school.localeCompare(b.school));
  const sel = (id, label, opts, cur) => `<label class="tfpick"><select id="${id}" aria-label="${label}">${opts.map(([v, l]) => `<option value="${esc(v)}" ${String(cur) === String(v) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
  return `<section class="hero ink"><div class="wrap"><h1>College players</h1><p>All ${C.players.players.length.toLocaleString()} FBS players with a stat in ${C.meta.season}. Search by name or school, or narrow by conference, team, and position. Pick a player for their full season.</p></div></section>
  <section class="sec"><div class="wrap stack"><div class="controls"><label class="tfsearch"><input id="cf-pq" type="search" placeholder="Find a player or school" aria-label="Find a player or school" value="${esc(cu.pq || '')}" autocomplete="off"></label>
    ${sel('cf-lconf', 'Conference', [['', 'Every conference'], ...confs().map(c => [c, c])], cu.lconf)}
    ${sel('cf-pteam', 'Team', [['', 'Any team'], ...teams.map(t => [t.id, t.school])], cu.pteam)}
    ${sel('cf-ppos', 'Position', PGROUPS, cu.lpos)}
    ${sel('cf-psort', 'Sort', [['big', 'Biggest seasons first'], ['name', 'Last name, A to Z']], cu.psort)}</div>
    <div>${shown.length ? `<div class="card flush scroll"><h2>${rows.length.toLocaleString()} player${rows.length === 1 ? '' : 's'}</h2><table><thead><tr><th class="l">Player</th><th>Pos</th><th class="l">School</th><th class="l">Season</th></tr></thead><tbody>
      ${shown.map(p => `<tr><td class="l stk"><a href="#college-p-${esc(p[0])}">${esc(p[1])}</a></td><td>${esc(p[2])}</td><td class="l">${C.T[p[3]] ? tName(p[3]) : '–'}</td><td class="l small">${esc(seasonLine(p))}</td></tr>`).join('')}</tbody></table>
      ${rows.length > shown.length ? `<p class="mt"><button type="button" class="btn ghost" data-cfpmore="1">Show ${Math.min(100, rows.length - shown.length)} more</button> <span class="mute small">Showing ${shown.length.toLocaleString()} of ${rows.length.toLocaleString()}</span></p>` : ''}</div>`
      : empty('No players match', 'Try another name, team, or position.')}
    ${credit()}</div></div></section>`;
}

/* ---------- #college-compare: two players or two teams side by side ---------- */
const better = (k, cat) => (cat === 'passing' && k === 'INT') ? -1 : 1;
function pickBox(id, label, opts, cur) {
  return `<label class="cf-pick"><span class="small mute">${label}</span><input id="${id}" list="${id}-dl" type="search" value="${esc(cur)}" placeholder="Type a name" autocomplete="off" aria-label="${label}"><datalist id="${id}-dl">${opts}</datalist></label>`;
}
let PDL = null; // the player datalist is big, so it's built once
const pLabel = p => `${p[1]} · ${C.T[p[3]]?.school || ''} ${p[2]}`;
function compareView() {
  const players = cu.cm !== 'teams';
  if (players && !C.players) { loadPlayers().then(() => F.route(true)); return F.loadingHTML('Loading college players…'); }
  let body = '', pickers = '';
  if (players) {
    if (!cu.ca) { const top = C.players.players.filter(p => posGroup(p[2]) === 'QB').map(p => [impact(p), p]).sort((a, b) => b[0] - a[0]); cu.ca = top[0]?.[1][0]; cu.cb = top[1]?.[1][0]; }
    PDL ||= C.players.players.map(p => `<option value="${esc(pLabel(p))}"></option>`).join('');
    const A = C.P[cu.ca], B = C.P[cu.cb];
    pickers = pickBox('cf-ca', 'First player', PDL, A ? pLabel(A) : '') + pickBox('cf-cb', 'Second player', '', B ? pLabel(B) : '').replace('list="cf-cb-dl"', 'list="cf-ca-dl"');
    if (A && B) {
      const cats = Object.keys(C.players.cats).filter(c => A[4][c] || B[4][c]);
      const cell = (v, o, k, c) => `<td class="${v != null && o != null && v !== o && (v - o) * better(k, c) > 0 ? 'b good' : ''}">${v == null ? '–' : n0(v)}</td>`;
      body = `<div class="card flush scroll"><table class="cf-cmp"><thead><tr><th class="l">Stat</th><th><a href="#college-p-${esc(A[0])}">${esc(A[1])}</a><br><span class="mute small">${esc(C.T[A[3]]?.school || '')} ${esc(A[2])}</span></th><th><a href="#college-p-${esc(B[0])}">${esc(B[1])}</a><br><span class="mute small">${esc(C.T[B[3]]?.school || '')} ${esc(B[2])}</span></th></tr></thead><tbody>
        ${cats.map(c => `<tr class="sub"><th class="l" colspan="3">${esc(CAT_L[c] || c)}</th></tr>` + C.players.cats[c].map(k => { const va = A[4][c] ? sv(A, c, k) : null, vb = B[4][c] ? sv(B, c, k) : null; return `<tr><td class="l">${esc(ST_L[k] || k)}</td>${cell(va, vb, k, c)}${cell(vb, va, k, c)}</tr>`; }).join('')).join('')}
      </tbody></table></div><p class="note">The better number in each row is in bold. Season totals, regular season and bowls.</p>`;
    } else body = empty('Pick two players', 'Start typing a name in each box and choose from the list.');
  } else {
    const poll = C.meta.ranks.cfp || C.meta.ranks.ap;
    if (!cu.ta) { cu.ta = poll?.teams[0]?.[1] || C.teams[0].id; cu.tb = poll?.teams[1]?.[1] || C.teams[1].id; }
    const TDL = C.teams.map(t => `<option value="${esc(t.school)}"></option>`).join('');
    const A = C.T[cu.ta], B = C.T[cu.tb];
    pickers = pickBox('cf-ta', 'First team', TDL, A?.school || '') + pickBox('cf-tb', 'Second team', '', B?.school || '').replace('list="cf-tb-dl"', 'list="cf-ta-dl"');
    if (A && B) {
      const gp = t => Math.max(1, t.w + t.l);
      const R = [['Record', t => recTxt(t), t => t.w / gp(t)], ['Conference', t => t.conf, null], ['Conference record', t => `${t.cw}-${t.cl}`, t => t.cw / Math.max(1, t.cw + t.cl)],
        ['AP rank', t => apRank(t.id) || '–', t => -(apRank(t.id) || 99)], ['Points per game', t => (t.pf / gp(t)).toFixed(1), t => t.pf / gp(t)], ['Allowed per game', t => (t.pa / gp(t)).toFixed(1), t => -t.pa / gp(t)],
        ['Point differential', t => (t.pf - t.pa > 0 ? '+' : '') + (t.pf - t.pa), t => t.pf - t.pa]];
      const met = G => { const g = C.games.find(x => x.done && ((x.h === A.id && x.a === B.id) || (x.h === B.id && x.a === A.id))); return g; };
      const m = met();
      body = `<div class="card flush scroll"><table class="cf-cmp"><thead><tr><th class="l">Stat</th><th><a href="#college-t-${A.id}">${esc(A.school)}</a></th><th><a href="#college-t-${B.id}">${esc(B.school)}</a></th></tr></thead><tbody>
        ${R.map(([l, f, v]) => { const a = v?.(A), b = v?.(B); return `<tr><td class="l">${l}</td><td class="${v && a > b ? 'b good' : ''}">${esc(f(A))}</td><td class="${v && b > a ? 'b good' : ''}">${esc(f(B))}</td></tr>`; }).join('')}
      </tbody></table></div>${m ? `<p class="note">They met this season: <a href="#college-g-${m.id}">${esc(C.T[m.a]?.school || m.an)} ${m.ap}, ${esc(C.T[m.h]?.school || m.hn)} ${m.hp}</a>.</p>` : ''}`;
    } else body = empty('Pick two teams', 'Start typing a school in each box and choose from the list.');
  }
  return `<section class="hero ink"><div class="wrap"><h1>Compare college ${players ? 'players' : 'teams'}</h1><p>Two ${players ? 'players' : 'teams'} side by side for ${C.meta.season}, with the better number in each row in bold.</p></div></section>
  <section class="sec"><div class="wrap stack"><div class="controls"><div class="seg" role="group" aria-label="Compare what"><button type="button" data-cfcm="players" class="${players ? 'on' : ''}" aria-pressed="${players}">Players</button><button type="button" data-cfcm="teams" class="${players ? '' : 'on'}" aria-pressed="${!players}">Teams</button></div>${pickers}</div>
    <div>${body}${credit()}</div></div></section>`;
}

/* ---------- #college-picks: a pick and win chance for every game ----------
   A simple, public margin model, worked out in the browser from this season's finished games: each team gets one
   rating so that rating(home) - rating(away) + home field matches the final margins (capped at 28 points so
   blowouts don't swamp it), pulled a little toward average. FCS opponents share one rating. The pick for a week
   only uses games played before it, so the track record is honest. Win chance: normal curve, 15-point spread. */
const HFA = 2.5, CAP = 28, SD = 15, SHRINK = 2;
const rkey = id => C.T[id] ? id : 'FCS';
const finalOf = g => { if (g.done && g.hp != null) return [g.hp, g.ap]; const L = C.live?.games?.[g.id]; return L?.st === 'completed' && L.hp != null ? [L.hp, L.ap] : null; };
const RCACHE = new Map();
function ratingsBefore(cut) {
  if (RCACHE.has(cut)) return RCACHE.get(cut);
  const games = C.games.filter(g => g.date && g.date < cut && finalOf(g));
  const R = {}, opp = {};
  for (const g of games) { const [hp, ap] = finalOf(g), m = Math.max(-CAP, Math.min(CAP, hp - ap)) - (g.neutral ? 0 : HFA), h = rkey(g.h), a = rkey(g.a);
    (opp[h] ||= []).push([a, m]); (opp[a] ||= []).push([h, -m]); R[h] = 0; R[a] = 0; }
  for (let it = 0; it < 60; it++) for (const t in opp) { let sum = 0; for (const [o, m] of opp[t]) sum += m + R[o]; R[t] = sum / (opp[t].length + SHRINK); }
  RCACHE.set(cut, R); return R;
}
const Phi = x => { const t = 1 / (1 + 0.2316419 * Math.abs(x)), d = 0.3989423 * Math.exp(-x * x / 2), p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return x > 0 ? 1 - p : p; };
const weekStart = wk => C.games.filter(g => weekKey(g) === wk && g.date).map(g => g.date).sort()[0];
const allWeeks = () => [...new Set(C.games.map(weekKey))].sort((a, b) => (a === 'bowls') - (b === 'bowls') || a - b);
const FIRST_PICK_WEEK = 4; // ratings need a few weeks of games first
function pickOf(g) {
  const cut = weekStart(weekKey(g)); if (!cut) return null;
  const R = ratingsBefore(cut), rh = R[rkey(g.h)], ra = R[rkey(g.a)];
  if (rh == null || ra == null) return null;
  const m = rh - ra + (g.neutral ? 0 : HFA), home = m >= 0, F = finalOf(g);
  return { m: Math.abs(m), side: home ? g.h : g.a, name: home ? g.hn : g.an, p: Phi(Math.abs(m) / SD), right: F ? (F[0] > F[1]) === home : null, F };
}
function pickRecord() {
  let w = 0, l = 0;
  for (const g of C.games) { if (g.st !== 'postseason' && g.wk < FIRST_PICK_WEEK) continue; const k = pickOf(g); if (k?.right == null || k.F[0] === k.F[1]) continue; k.right ? w++ : l++; }
  return [w, l];
}
function picksView() {
  const weeks = allWeeks().filter(w => w === 'bowls' || +w >= FIRST_PICK_WEEK), wk = cu.pwk && weeks.includes(cu.pwk) ? cu.pwk : (weeks.includes(defaultWeek()) ? defaultWeek() : weeks[weeks.length - 1]);
  const inConf = g => cu.conf === 'all' || (cu.conf === 'top' ? apRank(g.h) || apRank(g.a) : g.hc === cu.conf || g.ac === cu.conf);
  const list = C.games.filter(g => weekKey(g) === wk && inConf(g)).sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  const [W, L] = pickRecord();
  let ww = 0, wl = 0; const rows = list.map(g => { const k = pickOf(g); if (k?.right != null && k.F[0] !== k.F[1]) k.right ? ww++ : wl++; return [g, k]; });
  const R = ratingsBefore('9999'), top = C.teams.filter(t => R[t.id] != null).sort((a, b) => R[b.id] - R[a.id]).slice(0, 25);
  const nm = (id, name) => C.T[id]?.school || name || '?';
  const sel = (id, label, opts, cur) => `<label class="tfpick"><select id="${id}" aria-label="${label}">${opts.map(([v, l]) => `<option value="${esc(v)}" ${String(cur) === String(v) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
  return `<section class="hero ink"><div class="wrap"><h1>College picks</h1><p>A pick and win chance for every FBS game from Fumbull's simple margin ratings, with an honest track record: each week's picks only use games played before it.</p>
    <div class="figs"><div class="fig"><b>${W}-${L}</b><span>Picks this season</span><small>Week ${FIRST_PICK_WEEK} on, bowls included</small></div><div class="fig"><b>${W + L ? Math.round(100 * W / (W + L)) : 0}%</b><span>Right</span><small>Straight up, no spread</small></div></div></div></section>
  <section class="sec"><div class="wrap stack"><div class="controls">${sel('cf-pwk', 'Week', weeks.map(w => [w, w === 'bowls' ? 'Bowls and playoff' : 'Week ' + w]), wk)}${sel('cf-conf', 'Which games', [['top', 'Top 25 games'], ['all', 'All FBS games'], ...confs().map(c => [c, c])], cu.conf)}</div>
    <div class="stack">${list.length ? `<div class="card flush scroll"><h2>${wk === 'bowls' ? 'Bowls and playoff' : 'Week ' + wk}${ww + wl ? ` <span class="mute small">${ww}-${wl} so far</span>` : ''}</h2><table><thead><tr><th class="l">Game</th><th class="l">Pick</th><th>Win chance</th><th>By</th><th class="l">Result</th></tr></thead><tbody>
      ${rows.map(([g, k]) => `<tr><td class="l"><a href="#college-g-${g.id}">${esc(nm(g.a, g.an))} ${g.neutral ? 'vs.' : 'at'} ${esc(nm(g.h, g.hn))}</a><br><span class="mute small">${esc(g.notes || when(g))}</span></td>
        <td class="l">${k ? `<b>${C.T[k.side] ? tName(k.side) : esc(k.name)}</b>` : '<span class="mute">–</span>'}</td><td>${k ? Math.round(k.p * 100) + '%' : '–'}</td><td>${k ? k.m.toFixed(1) : '–'}</td>
        <td class="l">${k?.F ? `${k.F[1]}-${k.F[0]} ${k.F[0] === k.F[1] ? '' : k.right ? '<span class="pill good">Right</span>' : '<span class="pill bad">Wrong</span>'}` : liveOf(g) ? `<span class="live">● ${esc(liveTxt(liveOf(g)))}</span>` : '<span class="mute">Not played</span>'}</td></tr>`).join('')}
      </tbody></table><p class="note">Result is away-home. "By" is the projected winning margin in points. Picks are for fun, not betting advice.</p></div>` : empty('No games here', 'Try another week, or pick "All FBS games".')}
      <div class="card flush scroll"><h2>Fumbull college ratings</h2><p class="mute small">Points better than an average FBS team on a neutral field, from every game so far.</p><table><thead><tr><th>#</th><th class="l">Team</th><th>Rating</th><th>Record</th></tr></thead><tbody>
        ${top.map((t, i) => `<tr><td>${i + 1}</td><td class="l">${tName(t.id)}</td><td>${R[t.id] > 0 ? '+' : ''}${R[t.id].toFixed(1)}</td><td>${recTxt(t)}</td></tr>`).join('')}</tbody></table></div>
      ${credit()}</div></div></section>`;
}

/* ---------- #college-history and #college-history-<year>: past seasons (scripts/build_cfb_history.py) ---------- */
const H = { index: undefined, Y: {} };
const loadHist = y => y == null
  ? (H.ibusy ||= get('history/index.json').then(d => { H.index = d; }).catch(() => { H.index = null; }))
  : (H.Y[y] ? Promise.resolve() : get(`history/${y}.json`).then(d => { H.Y[y] = d; }).catch(() => { H.Y[y] = null; }));
const hTeam = (d, id, name) => { const t = d.teams.find(x => x[0] === id); const nm = t ? t[1] : name || '?'; return C.T[id] ? `<a href="#college-t-${id}">${esc(nm)}</a>` : esc(nm); };
function historyView() {
  if (H.index === undefined) { loadHist().then(() => F.route(true)); return F.loadingHTML('Loading past seasons…'); }
  const head = `<section class="hero ink"><div class="wrap"><h1>College football history</h1><p>Every FBS season since ${H.index?.length ? H.index[H.index.length - 1].y : 2004}: the national champion, the final AP Top 25, conference title games, bowls, and standings, with stat leaders from 2004 on.</p></div></section>`;
  if (!H.index?.length) return head + `<section class="sec"><div class="wrap">${empty('Past seasons are on the way', 'The first history build hasn\'t run yet. Check back soon.')}</div></section>`;
  return head + `<section class="sec"><div class="wrap stack"><div class="card flush scroll"><h2>Seasons</h2><table><thead><tr><th class="l">Season</th><th class="l">National champion</th><th>Record</th><th class="l">Final AP No. 1</th></tr></thead><tbody>
    ${H.index.map(r => `<tr><td class="l"><a href="#college-history-${r.y}"><b>${r.y}</b></a></td><td class="l">${r.cs ? esc(r.cs) : '<span class="mute">–</span>'}</td><td>${esc(r.crec || '–')}</td><td class="l">${esc(r.ap1s || '–')}</td></tr>`).join('')}</tbody></table></div>${credit()}</div></section>`;
}
function historySeason(y) {
  if (H.index === undefined || H.Y[y] === undefined) { Promise.all([loadHist(), loadHist(y)]).then(() => F.route(true)); return F.loadingHTML(`Loading ${y}…`); }
  const d = H.Y[y]; if (!d) return F.notFound();
  const ch = d.teams.find(t => t[0] === d.champ);
  const years = (H.index || []).map(r => r.y);
  const title = d.games.filter(x => x[9] && /national championship/i.test(x[8]));
  const confG = d.games.filter(x => !x[9]), bowls = d.games.filter(x => x[9] && !/national championship/i.test(x[8]));
  const res = x => { const hw = x[6] > x[7]; return `<li><span>${hw ? '' : '<b>'}${hTeam(d, x[3], x[5])} ${x[7]}${hw ? '' : '</b>'}, ${hw ? '<b>' : ''}${hTeam(d, x[2], x[4])} ${x[6]}${hw ? '</b>' : ''}</span> <span class="mute small">${esc(x[8] || '')}</span></li>`; };
  const confs_ = [...new Set(d.teams.map(t => t[3]).filter(Boolean))].sort();
  const sel = `<label class="tfpick"><select id="cf-hy" aria-label="Season">${years.map(v => `<option value="${v}" ${v === y ? 'selected' : ''}>${v} season</option>`).join('')}</select></label>`;
  return `<section class="hero"><div class="wrap"><a class="crumb" href="#college-history">← College football history</a><h1>${y} college football season</h1>
    <p>${ch ? `${esc(ch[1])} won the national title at ${ch[5]}-${ch[6]}.` : 'No national championship game on record for this season.'} ${d.ap[0] ? `${esc(d.ap[0][2])} finished No. 1 in the AP poll.` : ''}</p>
    ${ch ? `<div class="figs"><div class="fig"><b>${ch[5]}-${ch[6]}</b><span>Champion's record</span><small>${esc(ch[1])}</small></div><div class="fig"><b>${(ch[9] / Math.max(1, ch[5] + ch[6])).toFixed(1)}</b><span>Champion's points per game</span><small>${ch[10]} allowed all season</small></div><div class="fig"><b>${d.teams.length}</b><span>FBS teams</span><small>${confs_.length} conferences</small></div><div class="fig"><b>${bowls.length + title.length}</b><span>Bowl and playoff games</span><small>Postseason</small></div></div>` : ''}</div></section>
  <section class="sec"><div class="wrap stack"><div class="controls">${sel}</div><div class="stack">
    ${title.length ? `<div class="card"><h2>National championship</h2><ul class="cf-top">${title.map(res).join('')}</ul></div>` : ''}
    <div class="grid2">
      ${d.ap.length ? `<div class="card"><h2>Final AP Top 25</h2><ol class="cf-top">${d.ap.map(r => { const t = d.teams.find(x => x[0] === r[1]); return `<li><span class="rk">${r[0]}</span>${hTeam(d, r[1], r[2])}<b>${t ? `${t[5]}-${t[6]}` : ''}</b></li>`; }).join('')}</ol></div>` : ''}
      ${confG.length ? `<div class="card"><h2>Conference championships</h2><ul class="cf-top">${confG.map(res).join('')}</ul></div>` : ''}
    </div>
    ${Object.keys(d.leaders).length ? `<div class="card"><h2>Stat leaders</h2><div class="grid3">${Object.values(d.leaders).map(L => `<div><h3 class="h3">${esc(L.label)}</h3><ol class="cf-top">${L.top.slice(0, 5).map(x => `<li><span>${esc(x[0])} <span class="mute small">${esc(x[2] || '')}</span></span><b>${Number(x[4]).toLocaleString()}</b></li>`).join('')}</ol></div>`).join('')}</div></div>` : ''}
    ${bowls.length ? `<details class="card cf-conf"><summary><h2 class="h3">Bowl games</h2><span class="mute small">${bowls.length}</span></summary><ul class="cf-top">${bowls.map(res).join('')}</ul></details>` : ''}
    <h2>Standings</h2><div class="grid4">${confs_.map(cf => { const ts = d.teams.filter(t => t[3] === cf).sort((a, b) => (b[7] - b[8]) - (a[7] - a[8]) || (b[5] - b[6]) - (a[5] - a[6]));
      return `<details class="card cf-conf" open><summary><h2 class="h3">${esc(cf)}</h2></summary><table class="stand"><thead><tr><th>Team</th><th>Conf</th><th>W-L</th></tr></thead><tbody>${ts.map(t => `<tr><td>${hTeam(d, t[0])}</td><td>${cf === 'FBS Independents' ? '–' : `${t[7]}-${t[8]}`}</td><td>${t[5]}-${t[6]}</td></tr>`).join('')}</tbody></table></details>`; }).join('')}</div>
    ${credit()}</div></div></section>`;
}

/* ---------- leaders ---------- */
const CAT_L = { passing: 'Passing', rushing: 'Rushing', receiving: 'Receiving', defensive: 'Defense', interceptions: 'Interceptions', kicking: 'Kicking', punting: 'Punting', kickReturns: 'Kick returns', puntReturns: 'Punt returns' };
const ST_L = { COMPLETIONS: 'Cmp', ATT: 'Att', YDS: 'Yds', TD: 'TD', INT: 'INT', CAR: 'Car', REC: 'Rec', LONG: 'Long', TOT: 'Tackles', SOLO: 'Solo', TFL: 'TFL', SACKS: 'Sacks', 'QB HUR': 'QB hurries', PD: 'PD', FGM: 'FGM', FGA: 'FGA', XPM: 'XPM', XPA: 'XPA', PTS: 'Pts', NO: 'No.', 'In 20': 'Inside 20' };
const MAIN = { passing: 'YDS', rushing: 'YDS', receiving: 'YDS', defensive: 'TOT', interceptions: 'INT', kicking: 'FGM', punting: 'YDS', kickReturns: 'YDS', puntReturns: 'YDS' };
// extra columns worked out from the totals
const EXTRA = {
  passing: [['Cmp %', v => v.ATT ? 100 * v.COMPLETIONS / v.ATT : null, 1, v => v.ATT >= 100], ['Y/A', v => v.ATT ? v.YDS / v.ATT : null, 1, v => v.ATT >= 100]],
  rushing: [['Y/C', v => v.CAR ? v.YDS / v.CAR : null, 1, v => v.CAR >= 60]],
  receiving: [['Y/R', v => v.REC ? v.YDS / v.REC : null, 1, v => v.REC >= 20]],
  kicking: [['FG %', v => v.FGA ? 100 * v.FGM / v.FGA : null, 1, v => v.FGA >= 8]],
  punting: [['Avg', v => v.NO ? v.YDS / v.NO : null, 1, v => v.NO >= 20]],
};
const statObj = (p, cat) => { const a = p[4][cat]; if (!a) return null; return Object.fromEntries(C.players.cats[cat].map((k, i) => [k, a[i] ?? 0])); };
const posGroup = pos => ({ QB: 'QB', RB: 'RB', FB: 'RB', WR: 'WR', TE: 'TE', OL: 'OL', OT: 'OL', OG: 'OL', C: 'OL', DL: 'DL', DE: 'DL', DT: 'DL', NT: 'DL', EDGE: 'DL', LB: 'LB', ILB: 'LB', OLB: 'LB', MLB: 'LB', DB: 'DB', CB: 'DB', S: 'DB', SAF: 'DB', FS: 'DB', SS: 'DB', PK: 'K', K: 'K', P: 'P' }[pos] || 'Other');
function leadersView() {
  if (!C.players) { loadPlayers().then(() => F.route(true)); return F.loadingHTML('Loading player stats…'); }
  const cat = cu.lcat, keys = C.players.cats[cat], ex = EXTRA[cat] || [];
  const cols = [...keys.map(k => [ST_L[k] || k, v => v[k], k === 'SACKS' ? 1 : 0, null, k]), ...ex.map(e => [e[0], e[1], e[2], e[3], e[0]])];
  const sortKey = cu.lsort && cols.some(c => c[4] === cu.lsort) ? cu.lsort : MAIN[cat];
  const sc = cols.find(c => c[4] === sortKey);
  const groups = ['ALL', 'QB', 'RB', 'WR', 'TE', 'DL', 'LB', 'DB', 'K', 'P'];
  let rows = C.players.players.filter(p => p[4][cat] && (!cu.lconf || C.T[p[3]]?.conf === cu.lconf) && (cu.lpos === 'ALL' || posGroup(p[2]) === cu.lpos))
    .map(p => ({ p, v: statObj(p, cat) })).filter(r => !sc[3] || sc[3](r.v));
  const asc = cu.lasc && sortKey === cu.lsort; // click the same column again to flip; players without a value stay at the bottom
  rows = rows.filter(r => !asc || sc[1](r.v) != null);
  rows.sort((a, b) => asc ? (sc[1](a.v) ?? 1e9) - (sc[1](b.v) ?? 1e9) : (sc[1](b.v) ?? -1e9) - (sc[1](a.v) ?? -1e9));
  rows = rows.slice(0, 100);
  const show = (c, v) => { const x = c[1](v); return x == null ? '–' : c[2] ? (+x).toFixed(c[2]) : Math.round(x).toLocaleString(); };
  const confSel = `<label class="tfpick"><select id="cf-lconf" aria-label="Conference"><option value="">All FBS</option>${confs().map(c => `<option ${cu.lconf === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>`;
  return `<section class="hero ink"><div class="wrap"><h1>College stats</h1><p>The top 100 FBS players in each category for ${C.meta.season}, regular season and bowls. Click a column to sort, and click it again to flip the order; rates need a minimum number of attempts.</p>${nav('college-leaders')}</div></section>
  <section class="sec"><div class="wrap stack">
    <div class="tabs">${Object.keys(C.players.cats).map(c => `<button data-cflcat="${c}" class="${c === cat ? 'on' : ''}">${esc(CAT_L[c] || c)}</button>`).join('')}</div>
    <div class="controls">${confSel}${F.seg('cflpos', groups, cu.lpos, 'Position')}</div>
    <div class="card flush scroll"><table><thead><tr><th>#</th><th class="l stk">Player</th><th class="l">Team</th><th>Pos</th>${cols.map(c => `<th aria-sort="${c[4] === sortKey ? (asc ? 'ascending' : 'descending') : 'none'}"><button data-cflsort="${esc(c[4])}" class="${c[4] === sortKey ? 'on' : ''}" title="Sort by ${esc(c[0])}">${esc(c[0])}${c[4] === sortKey ? (asc ? ' ↑' : ' ↓') : ''}</button></th>`).join('')}</tr></thead>
    <tbody>${rows.map((r, i) => `<tr><td>${i + 1}</td><td class="l stk"><a href="#college-p-${esc(r.p[0])}">${F.nm(r.p[1])}</a></td><td class="l">${tName(r.p[3])}</td><td>${esc(r.p[2])}</td>${cols.map(c => `<td class="${c[4] === sortKey ? 'b' : ''}">${show(c, r.v)}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${cols.length + 4}" class="mute">No players match.</td></tr>`}</tbody></table></div>
    ${credit()}
  </div></section>`;
}

/* ---------- standings ---------- */
function standingsView() {
  const list = cu.lconf ? [cu.lconf] : confs();
  const confSel = `<label class="tfpick"><select id="cf-lconf" aria-label="Conference"><option value="">Every conference</option>${confs().map(c => `<option ${cu.lconf === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>`;
  return `<section class="hero ink"><div class="wrap"><h1>College standings</h1><p>Every FBS conference, ordered by conference record, then overall record. Ranked teams show their AP rank.</p>${nav('college-standings')}</div></section>
  <section class="sec"><div class="wrap stack"><div class="controls">${confSel}</div><div class="grid2">
    ${list.map(cf => { const ts = C.teams.filter(t => t.conf === cf).sort((a, b) => (b.cw - b.cl) - (a.cw - a.cl) || (b.w - b.l) - (a.w - a.l) || (b.pf - b.pa) - (a.pf - a.pa));
      return `<div class="card stand-card"><h2 class="h3">${esc(cf)}</h2><table class="stand"><thead><tr><th>Team</th><th>Conf</th><th>W-L</th><th>Diff</th></tr></thead><tbody>
      ${ts.map(t => `<tr><td>${tName(t.id)}</td><td>${cf === 'FBS Independents' ? '–' : `${t.cw}-${t.cl}`}</td><td>${recTxt(t)}</td><td class="${t.pf - t.pa >= 0 ? 'good' : 'bad'}">${t.pf - t.pa > 0 ? '+' : ''}${t.pf - t.pa}</td></tr>`).join('')}</tbody></table></div>`; }).join('')}
  </div>${credit()}</div></section>`;
}

/* ---------- team page ---------- */
const norm = s => (s || '').toLowerCase().replace(/\(fl\)/, '').replace(/state/g, 'st').replace(/[^a-z]/g, '');
const ALIAS = { olemiss: 'mississippi', lsu: 'louisianast', usc: 'southerncalifornia', ucf: 'centralflorida', byu: 'brighamyoung', tcu: 'texaschristian', smu: 'southernmethodist', uab: 'alabamabirmingham', unlv: 'nevadalasvegas', utsa: 'texassanantonio', utep: 'texaselpaso', ncst: 'northcarolinast', umass: 'massachusetts', uconn: 'connecticut', hawaii: 'hawaii', southernmiss: 'southernmississippi', middletennessee: 'middletennesseest', ulmonroe: 'louisianamonroe', louisiana: 'louisianalafayette', sanjosst: 'sanjosest' };
const sameSchool = (cfbName, nflCollege) => { const a = norm(cfbName), b = (nflCollege || '').split(';').map(norm); return b.includes(a) || b.includes(ALIAS[a]); };
function teamView(id) {
  const t = C.T[id]; if (!t) return F.notFound();
  if (!C.players) { loadPlayers().then(() => F.route(true)); return F.loadingHTML('Loading the team…'); }
  if (!F.SX) { F.loadStats().then(() => F.route(true)).catch(() => {}); }
  const gs = C.games.filter(g => g.h === id || g.a === id);
  const played = gs.filter(g => g.done), r = apRank(id);
  const me = g => g.h === id ? [g.hp, g.ap, g.a, g.an, g.neutral ? 'vs' : 'vs'] : [g.ap, g.hp, g.h, g.hn, g.neutral ? 'vs' : '@'];
  const sched = `<div class="scroll"><table><thead><tr><th class="l">Date</th><th class="l">Opponent</th><th>Result</th><th class="l">Notes</th></tr></thead><tbody>
    ${gs.map(g => { const [pf, pa, o, on, at] = me(g), L = liveOf(g); const res = g.done ? `<b class="${pf > pa ? 'good' : 'bad'}">${pf > pa ? 'W' : pf < pa ? 'L' : 'T'}</b> ${pf}-${pa}` : L ? `<span class="live">● ${g.h === id ? L.hp : L.ap}-${g.h === id ? L.ap : L.hp}, ${esc(liveTxt(L))}</span>` : '<span class="mute">–</span>';
      return `<tr><td class="l">${esc(when(g).split(',').slice(0, 2).join(','))}</td><td class="l">${at === '@' ? '@ ' : ''}${tName(o, on)}${g.conf ? ' <span class="mute small">conf</span>' : ''}</td><td>${res}</td><td class="l mute small">${esc(g.notes || '')}</td></tr>`; }).join('')}</tbody></table></div>`;
  const chart = played.length >= 2 ? F.lineChart({ aria: `${t.school} points scored and allowed by game`, xName: 'Game', x: played.map((g, i) => String(i + 1)), tipX: i => { const [, , o, on] = me(played[i]); return `${(C.T[o]?.school || on)} (${new Date(played[i].date).toLocaleDateString(undefined, { ...ET, month: 'short', day: 'numeric' })})`; },
    yMin: 0, fmt: v => String(Math.round(v)), series: [{ name: 'Scored', vals: played.map(g => me(g)[0]) }, { name: 'Allowed', vals: played.map(g => me(g)[1]) }] }) : '';
  const roster = C.players.players.filter(p => p[3] === id);
  const lead = (cat, k, label) => { const best = roster.filter(p => p[4][cat]).map(p => ({ p, v: statObj(p, cat)[k] })).sort((a, b) => b.v - a.v)[0]; return best && best.v ? `<div class="fig"><b>${Math.round(best.v * 10) / 10}</b><span>${label}</span><small><a href="#college-p-${esc(best.p[0])}">${esc(best.p[1])}</a></small></div>` : ''; };
  const cats = Object.keys(C.players.cats).filter(c => roster.some(p => p[4][c]));
  const cat = cats.includes(cu.tcat) ? cu.tcat : cats[0];
  const keys = cat ? C.players.cats[cat] : [];
  const tbl = cat ? `<div class="tabs">${cats.map(c => `<button data-cftcat="${c}" class="${c === cat ? 'on' : ''}">${esc(CAT_L[c] || c)}</button>`).join('')}</div>
    <div class="scroll"><table><thead><tr><th class="l stk">Player</th><th>Pos</th>${keys.map(k => `<th>${esc(ST_L[k] || k)}</th>`).join('')}</tr></thead><tbody>
    ${roster.filter(p => p[4][cat]).sort((a, b) => (statObj(b, cat)[MAIN[cat]] || 0) - (statObj(a, cat)[MAIN[cat]] || 0)).map(p => `<tr><td class="l stk"><a href="#college-p-${esc(p[0])}">${F.nm(p[1])}</a></td><td>${esc(p[2])}</td>${p[4][cat].map(v => `<td>${v ?? '–'}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : '';
  const alumni = F.SX ? F.SX.players.filter(p => p.college && sameSchool(t.school, p.college) && p.wk.length) : null;
  return `<section class="hero"><div class="wrap"><a class="crumb" href="#college-standings">← College standings</a>
    <div class="ph"><div class="avatar tm" aria-hidden="true" data-s="${t.color ? `background:${esc(t.color)};color:#fff` : ''}">${esc(t.abbr || t.school.slice(0, 3))}</div><div class="who-t"><h1>${r ? `<span class="rk">No. ${r}</span>` : ''}${esc(t.school)} ${esc(t.mascot)}</h1></div></div>
    <p>${recTxt(t)}${t.conf !== 'FBS Independents' ? `, ${t.cw}-${t.cl} in the ${esc(t.conf)}` : ', FBS independent'}. ${t.pf} points scored, ${t.pa} allowed.</p>
    <div class="figs">${lead('passing', 'YDS', 'Passing yards')}${lead('rushing', 'YDS', 'Rushing yards')}${lead('receiving', 'YDS', 'Receiving yards')}${lead('defensive', 'TOT', 'Tackles')}</div></div></section>
  <section class="sec"><div class="wrap stack">
    ${chart ? `<div class="card"><h2>Points by game</h2>${chart}</div>` : ''}
    <div class="card flush"><h2>Schedule and results</h2>${sched}</div>
    ${tbl ? `<div class="card flush"><h2>Player stats</h2>${tbl}</div>` : ''}
    ${alumni == null ? '' : alumni.length ? `<div class="card"><h2>In the NFL this season</h2><p class="mute small">${alumni.length} former ${esc(t.school)} player${alumni.length > 1 ? 's' : ''} with an NFL stat in ${F.D.meta.season}.</p>
      <div class="chips">${alumni.sort((a, b) => b.wk.length - a.wk.length).map(p => `<a class="chip" href="#p-${esc(p.id)}">${esc(p.name)} <span class="mute small">${esc(p.pos)}, ${esc(p.team)}</span></a>`).join('')}</div></div>` : ''}
    ${credit()}
  </div></section>`;
}

/* ---------- player page ---------- */
function playerView(id) {
  if (!C.players) { loadPlayers().then(() => F.route(true)); return F.loadingHTML('Loading the player…'); }
  const p = C.P[id]; if (!p) return F.notFound();
  const t = C.T[p[3]];
  const cats = Object.keys(C.players.cats).filter(c => p[4][c]);
  // Upperclassmen on the incoming rookies board also have a prospect page (NFL comparisons, board rank).
  if (F.rk27 && !F.rk27.ready()) F.rk27.load().then(() => { if (location.hash === '#college-p-' + id) F.route(true); }).catch(() => {});
  const prospect = F.rk27?.ready() && F.rk27.board().rows.some(r => r.id === String(id) && r.team?.id);
  const rank = (cat, k) => { const me = statObj(p, cat)[k]; return 1 + C.players.players.filter(o => o[4][cat] && (statObj(o, cat)[k] || 0) > me).length; };
  return `<section class="hero"><div class="wrap"><a class="crumb" href="${t ? `#college-t-${t.id}` : '#college-players'}">← ${t ? esc(t.school) : 'College players'}</a>
    <div class="ph"><div class="avatar" aria-hidden="true">${esc(p[1].split(' ').map(x => x[0]).slice(0, 2).join(''))}</div><div class="who-t"><h1>${esc(p[1])}</h1><div class="facts"><span>${esc(p[2])}</span>${t ? `<span>${tName(t.id)}</span><span>${esc(t.conf)}</span>` : ''}<span>${C.meta.season} season</span></div>${prospect ? `<p class="mt"><a class="btn" href="#prospect-${esc(id)}">NFL prospect page</a></p>` : ''}</div></div></div></section>
  <section class="sec"><div class="wrap stack">
    ${cats.map(c => { const v = statObj(p, c), keys = C.players.cats[c], ex = (EXTRA[c] || []).filter(e => e[1](v) != null);
      return `<div class="card"><h2>${esc(CAT_L[c] || c)}</h2><div class="figs">${keys.filter(k => v[k]).map(k => `<div class="fig"><b>${Number.isInteger(v[k]) ? v[k].toLocaleString() : v[k]}</b><span>${esc(ST_L[k] || k)}</span>${k === MAIN[c] ? `<small>${rank(c, k)} in FBS</small>` : ''}</div>`).join('')}
        ${ex.map(e => `<div class="fig"><b>${e[1](v).toFixed(e[2])}</b><span>${esc(e[0])}</span></div>`).join('')}</div></div>`; }).join('') || empty('No stats', 'No stats recorded this season.')}
    ${credit()}
  </div></section>`;
}

/* ---------- College Football Playoff bracket (12 teams) ----------
   Seeds: the 12 teams in the playoff (the 8 in first-round games plus the 4 with byes, the top of the CFP
   ranking) ordered by CFP rank, conference champions from outside the rankings last. First round 5-12, 6-11,
   7-10, 8-9 at the higher seed; quarterfinals 1, 2, 3, 4 against those winners; semifinals 1/4 side vs 2/3 side. */
function cfpSeeds() {
  const r1 = C.games.filter(g => /playoff first round/i.test(g.notes || '') && g.h && g.a);
  if (r1.length !== 4) return null;
  const inR1 = new Set(r1.flatMap(g => [g.h, g.a])), cfp = C.meta.ranks.cfp?.teams || [];
  const byes = cfp.filter(x => !inR1.has(x[1])).slice(0, 4).map(x => x[1]);
  const rk = id => cfp.find(x => x[1] === id)?.[0] ?? 99;
  return { start: r1.map(g => g.date).sort()[0], seeds: [...byes, ...inR1].sort((a, b) => rk(a) - rk(b)) };
}
function cfpGame(a, b, start) { return a && b ? C.games.find(g => g.date >= start && ((g.h === a && g.a === b) || (g.h === b && g.a === a))) : null; }
function cfpView() {
  const S = cfpSeeds();
  const head = `<section class="hero ink"><div class="wrap"><h1>College Football Playoff</h1><p>The 12-team bracket with scores, live during games. Seeds follow the committee's final ranking.</p>${nav('college-playoff')}</div></section>`;
  if (!S) return head + `<section class="sec"><div class="wrap">${empty('No bracket yet', 'The bracket appears here once the playoff field is set in early December.')}</div></section>`;
  const sd = S.seeds.map((id, i) => [i + 1, id]);
  const res = (a, b) => { const g = cfpGame(a?.[1], b?.[1], S.start); if (!g) return { g: null, w: null };
    const L = liveOf(g), hp = L ? L.hp : g.hp, ap = L ? L.ap : g.ap, done = g.done;
    return { g, L, sc: hp != null ? { [g.h]: hp, [g.a]: ap } : null, w: done ? (g.hp > g.ap ? g.h : g.a) : null }; };
  const box = (a, b, label) => { const r = res(a, b), g = r.g;
    const row = s => { if (!s) return `<div class="bk-r tbd"><b></b><span>TBD</span><i></i></div>`; const [seed, id] = s, t = C.T[id];
      return `<div class="bk-r${r.w && r.w !== id ? ' lost' : ''}${r.w === id ? ' won' : ''}"><b>${seed}</b><span><a href="#college-t-${id}">${esc(t?.school || '?')}</a> <span class="mute small">${t ? recTxt(t) : ''}</span></span><i>${r.sc ? r.sc[id] ?? '' : ''}</i></div>`; };
    const meta = g ? `<a href="#college-g-${g.id}">${r.L ? `<span class="live">● ${esc(liveTxt(r.L))}</span>` : g.done ? 'Final' : esc(when(g))}</a>${g.notes ? ' · ' + esc(g.notes.replace(/^College Football Playoff /i, '').replace(/ Game$/, '')) : ''}` : esc(label);
    return { html: `<div class="bk-m">${row(a)}${row(b)}<div class="bk-meta">${meta}</div></div>`, w: r.w ? (r.w === a?.[1] ? a : b) : null }; };
  const r1 = [[sd[4], sd[11]], [sd[5], sd[10]], [sd[6], sd[9]], [sd[7], sd[8]]].map(([a, b]) => box(a, b, 'First round'));
  const qf = [[sd[0], r1[3].w], [sd[1], r1[2].w], [sd[2], r1[1].w], [sd[3], r1[0].w]].map(([a, b]) => box(a, b, 'Quarterfinal'));
  const sf = [[qf[0].w, qf[3].w], [qf[1].w, qf[2].w]].map(([a, b]) => box(a, b, 'Semifinal'));
  const fin = box(sf[0].w, sf[1].w, 'National championship');
  const col = (t, list) => `<div class="bk-col"><h4>${t}</h4><div class="bk-body">${list.map(x => x.html).join('')}</div></div>`;
  return head + `<section class="sec"><div class="wrap stack"><div class="card bk"><div class="bk-cols cfp">${col('First round', r1)}${col('Quarterfinals', qf)}${col('Semifinals', sf)}${col('Final', [fin])}</div>
    ${fin.w ? `<p class="bk-champ">🏆 ${esc(C.T[fin.w[1]]?.school || '')}</p>` : ''}
    <p class="note">Seeds 1 to 4 have first-round byes. First-round games are at the higher seed's stadium; later rounds are bowl games. Live scores refresh every 15 seconds during games. ${credit()}</p></div>
    <div class="card flush scroll"><h2>The field</h2><table><thead><tr><th>Seed</th><th class="l">Team</th><th class="l">Conference</th><th>Record</th><th>CFP rank</th></tr></thead><tbody>${sd.map(([s, id]) => { const t = C.T[id]; return `<tr><td>${s}</td><td class="l">${tName(id)}</td><td class="l">${esc(t?.conf || '')}</td><td>${t ? recTxt(t) : ''}</td><td>${(C.meta.ranks.cfp?.teams || []).find(x => x[1] === id)?.[0] ?? '–'}</td></tr>`; }).join('')}</tbody></table></div>
  </div></section>`;
}

/* ---------- routes, clicks, search ---------- */
const need = h => { if (!C.meta) return load().then(() => { if (C.games && liveWindow()) return liveLoad(); }); if (!C.live && liveWindow()) return liveLoad(); return null; };
const guard = fn => h => C.err ? `<section class="sec"><div class="wrap">${empty('College data isn\'t ready yet', 'The first college data build hasn\'t run. Check back soon.')}</div></section>` : fn(h);
F.pages.push(
  { match: h => h === 'college', nav: 'college', need, view: guard(homeView) },
  { match: h => h === 'college-scores', nav: 'college-scores', need, view: guard(scoresView) },
  { match: h => /^college-g-\d+$/.test(h), nav: 'college-scores', need, view: guard(h => gamePage(+h.slice(10))) },
  { match: h => h === 'college-playoff', nav: 'college-scores', need, view: guard(cfpView) },
  { match: h => h === 'college-teams', nav: 'college-teams', need, view: guard(teamsView) },
  { match: h => h === 'college-history', nav: 'college-history', need, view: guard(historyView) },
  { match: h => /^college-history-\d{4}$/.test(h), nav: 'college-history', need, view: guard(h => historySeason(+h.slice(16))) },
  { match: h => h === 'college-picks', nav: 'college-picks', need, view: guard(picksView) },
  { match: h => h === 'college-compare', nav: 'college-compare', need, view: guard(compareView) },
  { match: h => h === 'college-players', nav: 'college-players', need, view: guard(playersView) },
  { match: h => h === 'college-leaders', nav: 'college-leaders', need, view: guard(leadersView) },
  { match: h => h === 'college-standings', nav: 'college-teams', need, view: guard(standingsView) },
  { match: h => /^college-t-\d+$/.test(h), nav: 'college-teams', need, view: guard(h => teamView(+h.slice(10))) },
  { match: h => h.startsWith('college-p-'), nav: 'college-players', need, view: guard(h => playerView(h.slice(10))) },
);
F.search.push((q) => C.teams ? C.teams.filter(t => t.school.toLowerCase().includes(q) || (t.mascot || '').toLowerCase().includes(q)).slice(0, 4).map(t => ({ href: '#college-t-' + t.id, l: `${t.school} ${t.mascot}`, s: `College · ${t.conf}` })) : []);
document.querySelector('#search')?.addEventListener('focus', () => { load(); });
document.querySelector('#view').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if (d.cfwk) cu.wk = d.cfwk;
  else if (d.cflcat) { cu.lcat = d.cflcat; cu.lsort = null; cu.lasc = false; }
  else if (d.cflsort) { const cur = cu.lsort || MAIN[cu.lcat]; cu.lasc = d.cflsort === cur ? !cu.lasc : false; cu.lsort = d.cflsort; }
  else if (d.cflpos) cu.lpos = d.cflpos;
  else if (d.cftcat) cu.tcat = d.cftcat;
  else if (d.cfpmore) cu.pn += 100;
  else if (d.cfcm) cu.cm = d.cfcm;
  else if (d.cffold) { for (const el of document.querySelectorAll('.cf-conf')) d.cffold === 'shut' ? shut.add(el.dataset.cf) : shut.delete(el.dataset.cf); saveShut(); }
  else return;
  F.route(true);
});
document.querySelector('#view').addEventListener('toggle', e => {
  const el = e.target; if (!el.matches?.('.cf-conf') || !el.dataset.cf || (cu.tq || '').trim()) return; // a search opens cards without changing what you folded
  el.open ? shut.delete(el.dataset.cf) : shut.add(el.dataset.cf); saveShut();
  const all = [...document.querySelectorAll('.cf-conf')].every(x => !x.open), b = document.querySelector('[data-cffold]');
  if (b) { b.dataset.cffold = all ? 'open' : 'shut'; b.textContent = all ? 'Open every conference' : 'Fold every conference'; }
}, true);
let pqT;
document.querySelector('#view').addEventListener('input', e => {
  if (e.target.id === 'cf-tq') { cu.tq = e.target.value; teamFilter(); }
  // Player search redraws the list after a short pause, then puts the cursor back where it was.
  else if (e.target.id === 'cf-pq') { cu.pq = e.target.value; cu.pn = 100; clearTimeout(pqT); pqT = setTimeout(() => {
    const at = document.activeElement?.id === 'cf-pq' ? document.activeElement.selectionStart : null; F.route(true);
    const box = document.getElementById('cf-pq'); if (box && at != null) { box.focus(); box.setSelectionRange(at, at); } }, 200); }
});
document.querySelector('#view').addEventListener('change', e => {
  if (e.target.id === 'cf-conf') cu.conf = e.target.value;
  else if (e.target.id === 'cf-lconf') { cu.lconf = e.target.value; cu.pn = 100; }
  else if (/^cf-(c|t)[ab]$/.test(e.target.id)) {
    const v = e.target.value, k = e.target.id.slice(3), hit = k[0] === 'c' ? C.players?.players.find(p => pLabel(p) === v) : C.teams.find(t => t.school === v);
    if (!hit) return; cu[k] = k[0] === 'c' ? hit[0] : hit.id;
  }
  else if (e.target.id === 'cf-pwk') cu.pwk = e.target.value;
  else if (e.target.id === 'cf-hy') { location.hash = '#college-history-' + e.target.value; return; }
  else if (e.target.id === 'cf-pteam') { cu.pteam = e.target.value; cu.pn = 100; }
  else if (e.target.id === 'cf-ppos') { cu.lpos = e.target.value; cu.pn = 100; }
  else if (e.target.id === 'cf-psort') { cu.psort = e.target.value; cu.pn = 100; }
  else return;
  F.route(true);
});
}
