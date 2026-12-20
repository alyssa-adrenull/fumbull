/* Fumbull College: FBS scores (live during games), leaders, standings, team and player pages.
   Data: web/data/cfb/ from scripts/build_cfb.py (CollegeFootballData.com, a few times a week) and
   web/data/cfb/live.json from scripts/cfb_live.py on the droplet while games are on (ESPN's public scoreboard every
   15 seconds for the score, clock, ball, down and distance, red zone, timeouts, latest play, and TV; CollegeFootballData
   every 2 minutes as the backup).
   Routes: #college (scores), #college-g-<game id> (game page with the live field), #college-leaders,
   #college-standings, #college-teams, #college-t-<team id>, #college-p-<player id>. These pages are Fumbull College:
   league.js gives them their own header menu and phone menu. */
{
const F = window.Fumbull;
const { esc, empty } = F;
const C = { meta: null, teams: null, T: {}, games: null, players: null, P: {}, live: null, busy: null };
const cu = { wk: null, conf: 'top', lcat: 'passing', lconf: '', lpos: 'ALL', lsort: null, lasc: false, tcat: '' };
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
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#college">← College scores</a>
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

/* ---------- #college: scores and the poll ---------- */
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
  return `<section class="hero ink"><div class="wrap"><h1>College football, ${C.meta.season}</h1>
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
const nav = () => '';
const credit = () => `<p class="note">College data provided by <a href="https://collegefootballdata.com" rel="noopener">CollegeFootballData.com</a>, updated ${esc(C.meta.built)}${C.live ? '. Live scores, ball position, down and distance, timeouts, latest play, and TV from ESPN’s public scoreboard every 15 seconds during games, with CollegeFootballData as the backup' : ''}. Not official NCAA data. FBS teams only; FCS opponents are shown by name.</p>`;

/* ---------- #college-teams: every FBS team, by conference ---------- */
function teamsView() {
  const q = (cu.tq || '').trim().toLowerCase();
  const key = t => `${t.school} ${t.mascot || ''} ${t.abbr || ''}`.toLowerCase();
  const list = (cu.lconf ? [cu.lconf] : confs()).map(cf => [cf, C.teams.filter(t => t.conf === cf).sort((a, b) => a.school.localeCompare(b.school))]);
  const confSel = `<label class="tfpick"><select id="cf-lconf" aria-label="Conference"><option value="">Every conference</option>${confs().map(c => `<option ${cu.lconf === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>`;
  const row = t => { const r = apRank(t.id), c = t.color || '#1E6C7B';
    return `<li data-k="${esc(key(t))}"${q && !key(t).includes(q) ? ' hidden' : ''}><a class="cf-team" href="#college-t-${t.id}"><span class="cf-badge" data-s="background:${esc(c)};color:${inkOn(c)}" aria-hidden="true">${esc((t.abbr || t.school.slice(0, 3)).slice(0, 4))}</span><span class="cf-nm"><b>${r ? `<span class="rk">${r}</span>` : ''}${esc(t.school)}</b><small>${esc(t.mascot || '')}</small></span><span class="cf-rec">${recTxt(t)}</span></a></li>`; };
  return `<section class="hero ink"><div class="wrap"><h1>College teams</h1><p>All ${C.teams.length} FBS teams for ${C.meta.season}, by conference. Pick a team for its schedule, results, player stats, and former players now in the NFL.</p></div></section>
  <section class="sec"><div class="wrap stack"><div class="controls"><label class="tfsearch"><input id="cf-tq" type="search" placeholder="Find a team" aria-label="Find a team" value="${esc(cu.tq || '')}" autocomplete="off"></label>${confSel}</div>
    <div><div class="grid4" id="cf-teams">${list.map(([cf, ts]) => `<div class="card"${q && !ts.some(t => key(t).includes(q)) ? ' hidden' : ''}><h2 class="h3">${esc(cf)}</h2><ul class="cf-teams">${ts.map(row).join('')}</ul></div>`).join('')}</div>
    <div id="cf-tnone"${!q || list.some(([, ts]) => ts.some(t => key(t).includes(q))) ? ' hidden' : ''}>${empty('No team by that name', 'Try a school, a mascot, or another conference.')}</div>
    ${credit()}</div>
  </div></section>`;
}
// Team search filters in place, so typing keeps the cursor in the box.
function teamFilter() {
  const box = document.getElementById('cf-teams'); if (!box) return;
  const q = (cu.tq || '').trim().toLowerCase(); let n = 0;
  for (const card of box.children) { let k = 0; for (const li of card.querySelectorAll('li')) { const on = !q || li.dataset.k.includes(q); li.hidden = !on; k += on; } card.hidden = !k; n += k; }
  document.getElementById('cf-tnone').hidden = !!n;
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
  return `<section class="hero ink"><div class="wrap"><h1>College stat leaders</h1><p>The top 100 FBS players in each category for ${C.meta.season}, regular season and bowls. Click a column to sort, and click it again to flip the order; rates need a minimum number of attempts.</p>${nav('college-leaders')}</div></section>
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
  const rank = (cat, k) => { const me = statObj(p, cat)[k]; return 1 + C.players.players.filter(o => o[4][cat] && (statObj(o, cat)[k] || 0) > me).length; };
  return `<section class="hero"><div class="wrap"><a class="crumb" href="${t ? `#college-t-${t.id}` : '#college-leaders'}">← ${t ? esc(t.school) : 'College stat leaders'}</a>
    <div class="ph"><div class="avatar" aria-hidden="true">${esc(p[1].split(' ').map(x => x[0]).slice(0, 2).join(''))}</div><div class="who-t"><h1>${esc(p[1])}</h1><div class="facts"><span>${esc(p[2])}</span>${t ? `<span>${tName(t.id)}</span><span>${esc(t.conf)}</span>` : ''}<span>${C.meta.season} season</span></div></div></div></div></section>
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
  { match: h => h === 'college', nav: 'college', need, view: guard(scoresView) },
  { match: h => /^college-g-\d+$/.test(h), nav: 'college', need, view: guard(h => gamePage(+h.slice(10))) },
  { match: h => h === 'college-playoff', nav: 'college-playoff', need, view: guard(cfpView) },
  { match: h => h === 'college-teams', nav: 'college-teams', need, view: guard(teamsView) },
  { match: h => h === 'college-leaders', nav: 'college-leaders', need, view: guard(leadersView) },
  { match: h => h === 'college-standings', nav: 'college-standings', need, view: guard(standingsView) },
  { match: h => /^college-t-\d+$/.test(h), nav: 'college-teams', need, view: guard(h => teamView(+h.slice(10))) },
  { match: h => h.startsWith('college-p-'), nav: 'college-leaders', need, view: guard(h => playerView(h.slice(10))) },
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
  else return;
  F.route(true);
});
document.querySelector('#view').addEventListener('input', e => { if (e.target.id === 'cf-tq') { cu.tq = e.target.value; teamFilter(); } });
document.querySelector('#view').addEventListener('change', e => {
  if (e.target.id === 'cf-conf') cu.conf = e.target.value;
  else if (e.target.id === 'cf-lconf') cu.lconf = e.target.value;
  else return;
  F.route(true);
});
}
