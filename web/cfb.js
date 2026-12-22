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
const cu = { rzconf: 'all', lq: '', pq: '', pteam: '', psort: 'big', pn: 100, wk: null, conf: 'top', lcat: 'passing', lconf: '', lpos: 'ALL', lsort: null, lasc: false, tcat: '' };
const get = n => fetch('data/cfb/' + n, { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error(n + ' ' + r.status); return r.json(); });
const load = () => C.busy ||= Promise.all([get('meta.json'), get('teams.json'), get('games.json')]).then(([m, t, g]) => {
  C.meta = m; C.teams = t; C.games = g; for (const x of t) C.T[x.id] = x;
}).catch(e => { C.busy = null; C.err = e.message; });
const loadPlayers = () => C.pbusy ||= get('players.json').then(d => { C.players = d; for (const p of d.players) C.P[p[0]] = p; }).catch(() => { C.pbusy = null; });
const ET = { timeZone: 'America/New_York' };
const when = g => { if (!g.date) return 'TBD'; const d = new Date(g.date), zone = g.tbd ? ET : {}; return d.toLocaleDateString(undefined, { ...zone, weekday: 'short', month: 'short', day: 'numeric' }) + (g.tbd ? ', time TBD' : ', ' + d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' })); }; // kickoff in the viewer's timezone; };
const apRank = id => C.meta.ranks.ap?.teams.find(x => x[1] === id)?.[0] ?? null;
const tName = (id, name) => { const t = C.T[id]; const r = t && apRank(id); return t ? `<a href="#college-t-${id}">${tmb(id)}${r ? `<span class="rk">${r}</span>` : ''}${esc(t.school)}</a>` : esc(name || '?'); };
// White or near-black, whichever stands out more on a colour (WCAG contrast).
const bestInk = hex => { const n = parseInt(hex.slice(1), 16), [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.188 ? '#16181d' : '#fff'; };
// Team badge (see tmb in app.js): the school's abbreviation in its colours, set on the badge itself since there are 138 of them.
const tmb = id => { const t = C.T[id]; if (!t) return ''; const c = t.color || '#1E6C7B', s = (t.abbr || t.school.slice(0, 3)).slice(0, 4).toUpperCase(); return `<span class="tmb${s.length > 3 ? ' n4' : ''}" aria-hidden="true" data-s="--c:${esc(c)};--d:${esc(t.alt || inkOn(c))};--i:${bestInk(c)}" data-t="${esc(s)}"></span>`; };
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

// Whole card is one link (like the NFL game cards), so nothing inside it is a link of its own.
const tPlain = (id, name) => { const t = C.T[id]; const r = t && apRank(id); return t ? `${tmb(id)}${r ? `<span class="rk">${r}</span>` : ''}${esc(t.school)}` : esc(name || '?'); };
function gameCard(g) {
  const L = liveOf(g), hp = L ? L.hp : g.hp, ap = L ? L.ap : g.ap, fin = g.done || L?.st === 'completed', has = hp != null && (fin || L);
  const T = C.live?.games?.[g.id], tv = !fin && T?.tv, wx = !fin && T?.wx && F.wxTxt ? F.wxTxt(T.wx) : '', on = L?.st === 'in_progress', rz = on && rzSide(L), [A, H] = sides(g), my = myTeam();
  const side = (id, name, pts, won, home) => { const t = C.T[id], k = home ? 'h' : 'a';
    return `<div class="row${fin && has && hp === ap ? ' tied' : fin && !won ? ' lost' : ''}"><span>${home && !g.neutral ? '<i class="at">@</i>' : ''}<b>${tPlain(id, name)}</b>${id === my ? ' <span class="cf-mine" title="My team">★</span>' : ''}${on && L.sit?.pos === k && !L.brk ? ' <span class="tk-ball" title="Has the ball">🏈</span>' : ''}${on ? toDots(L, home ? 1 : 0) : ''} <span class="mute small">${t ? recTxt(t) : 'FCS'}</span></span><span class="${has ? 'sc' : 'mute small'}">${has ? pts : ''}</span></div>`; };
  const status = L ? `<span class="live">● ${esc(liveTxt(L))}</span>` : g.done ? 'Final' : esc(when(g));
  const bt = on ? ballTxt(g, L) : '';
  return `<a class="game glink${rz ? ' rz' : ''}" href="#college-g-${g.id}"${rz ? ` title="${esc(rz === 'a' ? A : H)} is inside the opponent’s 20"` : ''}><div class="when">${status}${tv ? ` · <span class="tv">${esc(tv)}</span>` : ''}${wx ? ' · ' + wx : ''}${g.notes ? ` · ${esc(g.notes)}` : ''}</div>
    ${side(g.a, g.an, ap, ap > hp, false)}${side(g.h, g.hn, hp, hp > ap, true)}
    ${on && (bt || rz) ? `<div class="tk-dd">${rz ? `<span class="rz-tag">${esc(rz === 'a' ? A : H)} in the red zone</span>${bt ? ' · ' : ''}` : ''}${esc(bt)}</div>${strip(g, L)}` : ''}
    <div class="gfoot"><span>${esc(g.venue || '')}</span><span class="cf-go-l">${on ? '<b>Follow live</b>' : fin ? 'Box score' : 'Game page'}</span></div></a>`;
}

/* ---------- #college-g-<id>: game page, laid out like the NFL game page ---------- */
// The NFL live field (replay.js, F.liveField) drawn with college colours. It reads team colours through
// F.teamColor/F.teamInk, so those point at this game's two schools while it draws (synchronously), then go back.
const inkOn = hex => { const n = parseInt((hex || '').slice(1), 16); if (isNaN(n)) return '#fff'; const l = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; return l > 0.6 ? '#14181A' : '#fff'; };
function liveField(g, L, head) {
  if (!F.liveField || L.st !== 'in_progress') return '';
  const [A, H] = sides(g), cols = { [A]: C.T[g.a]?.color || '#5B6770', [H]: C.T[g.h]?.color || '#1E6C7B' };
  // College halftime is 20 minutes, the NFL's about 13: the shared countdown counts 13, so start it 7 minutes later.
  const half = L.brk && (L.brk.k === 'half' || L.brk.k === 'end2') && L.brk.since ? new Date(Date.parse(L.brk.since) + 420e3).toISOString() : null;
  const sit = L.sit && !L.brk ? { ...L.sit, pos: L.sit.pos === 'a' ? A : H } : null;
  const N = { st: 'in_progress', status: liveTxt(L), q: L.q, left: L.left, as: L.ap, hs: L.hp, sit, brk: L.brk ? { ...L.brk, since: half || L.brk.since } : null };
  const c0 = F.teamColor, k0 = F.teamInk;
  F.teamColor = id => cols[id] || '#1E6C7B'; F.teamInk = id => inkOn(cols[id]);
  try { return (head ? F.liveCard('cfb-' + g.id, N, A, H, { head }) : F.liveField('cfb-' + g.id, N, A, H)).replace('halftime usually lasts about 13 minutes', 'college halftime usually lasts about 20 minutes'); } catch (e) { return ''; } finally { F.teamColor = c0; F.teamInk = k0; }
}
// Box scores, drives, and plays from data/cfb/box/<id>.json (scripts/cfb_box.py on the server, from ESPN's
// public game summary). Live games refetch it every minute.
C.box = {};
function loadBox(id) {
  const B = C.box[id] ||= {};
  if (B.p) return B.p;
  return B.p = get(`box/${id}.json`).then(d => { B.d = d; }).catch(() => { B.d = null; }).finally(() => { B.t = Date.now(); B.p = null; });
}
const ordQ = q => q > 4 ? (q > 5 ? (q - 4) + 'OT' : 'OT') : 'Q' + q;
// The NFL charts (app.js drawFlow/drawWP) read a game in nflverse's shape: plays [q, clock, ..., wp(9), text(10), home pts(11), away pts(12), ..., seconds left in the game(16)].
function chartShape(g, d, A, H) {
  const secs = c => { const m = /(\d+):(\d+)/.exec(c || ''); return m ? +m[1] * 60 + +m[2] : 0; };
  const ot = d.pl.filter(x => x[0] > 4).length; let k = 0;
  const plays = d.pl.filter(x => x[7] != null && x[8] != null).map(x => { const r = []; r[0] = x[0]; r[1] = x[1]; r[9] = x[10]; r[10] = x[6]; r[11] = x[8]; r[12] = x[7];
    r[16] = x[0] > 4 ? 600 - Math.round(600 * (k++) / Math.max(1, ot)) : (4 - x[0]) * 900 + secs(x[1]); return r; });
  // ESPN lists plays by drive; a few (kickoffs, penalties) carry clocks out of step, so put them in time order
  const tOf = r => r[0] > 4 ? 3600 + (600 - r[16]) : 3600 - r[16];
  plays.forEach((r, i) => { r.i = i; }); plays.sort((a, b) => tOf(a) - tOf(b) || a.i - b.i);
  const last = plays[plays.length - 1];
  return { home: H, away: A, hs: g.done ? g.hp : last?.[11] ?? 0, as: g.done ? g.ap : last?.[12] ?? 0, plays, otOne: true }; // otOne: every overtime shares one stretch of the chart
}
let chartG = null;
F.chartGame = () => /^#college-(history-\d+-)?g-\d+$/.test(location.hash) ? chartG : null;

function gamePage(id, past) {
  const g = past?.g || C.games.find(x => x.id === id); if (!g) return F.notFound();
  const T = past ? null : C.live?.games?.[g.id], L = past ? null : liveOf(g), [A, H] = sides(g), fin = g.done || L?.st === 'completed', on = L?.st === 'in_progress';
  const B = C.box[id] || {}, d = B.d;
  if ((fin || L) && !B.p && (B.d === undefined || (on && Date.now() - (B.t || 0) > 60e3))) loadBox(id).then(() => { if (location.hash === (past ? past.hash : '#college-g-' + id)) F.route(true); });
  const hp = L ? L.hp : g.hp, ap = L ? L.ap : g.ap, has = hp != null && (fin || L);
  const nm = (tid, name) => C.T[tid]?.school || name || '?';
  const tl = (tid, name) => C.T[tid] ? `<a href="#college-t-${tid}">${tmb(tid)}${esc(nm(tid, name))}</a>` : esc(nm(tid, name));
  const ql = (L && (T?.al?.length || T?.hl?.length)) ? [T.al, T.hl] : [g.al, g.hl];
  const qs = arr => arr?.length ? `<div class="qs" aria-label="Points by quarter">${arr.map((x, i) => x == null ? '' : `<span><small>${ordQ(i + 1)}</small>${x}</span>`).join('')}</div>` : '';
  const winner = fin ? (hp > ap ? 'h' : ap > hp ? 'a' : '') : '';
  const score = has ? `<div class="score"><div>${tl(g.a, g.an)}<b class="${winner === 'h' ? 'lose' : fin && !winner ? 'tie' : ''}">${ap}</b>${qs(ql[0])}</div><span>${L && !fin ? esc(liveTxt(L)) : 'Final' + ((ql[0]?.length || 0) > 4 ? ' (OT)' : '')}</span><div>${tl(g.h, g.hn)}<b class="${winner === 'a' ? 'lose' : fin && !winner ? 'tie' : ''}">${hp}</b>${qs(ql[1])}</div></div>` : '';
  const ta = C.T[g.a], th = C.T[g.h], my = myTeam();
  const mine = my === g.a || my === g.h ? `<p><span class="pill">★ My team plays</span></p>` : '';
  const hero = `<section class="hero ink"><div class="wrap">${past ? `<a class="crumb" href="#college-history-${past.y}">← ${past.y} season</a>` : '<a class="crumb" href="#college-scores">← College games</a>'}
    ${score}<h1${has ? ' class="vh"' : ''}>${esc(nm(g.a, g.an))} ${g.neutral ? 'vs.' : 'at'} ${esc(nm(g.h, g.hn))}${fin ? `: ${ap}-${hp}, final` : ''}</h1>
    <p>${g.st === 'postseason' ? '' : `Week ${g.wk}, `}${esc(past ? past.when : when(g))}${g.venue ? `, ${esc(g.venue)}` : ''}.${g.notes ? ` ${esc(g.notes)}.` : ''}${!fin && T?.tv ? ` On ${esc(T.tv)}.` : ''}${d?.att ? ` Attendance ${d.att.toLocaleString()}.` : ''}</p>${mine}
    ${!fin && T?.wx && F.wxTxt ? `<p class="wx-line">${F.wxTxt({ ...T.wx, g: d?.wx?.g }, true)} <span class="small">${on ? 'at the stadium now' : 'forecast at kickoff'}, from AccuWeather via ESPN</span></p>` : ''}
    <div class="acts">${on ? '<a class="btn sm" href="#college-redzone"><span class="live">●</span> Red Zone</a>' : ''}${ta ? `<a class="btn sm" href="#college-t-${g.a}">${esc(ta.school)}</a>` : ''}${th ? `<a class="btn sm" href="#college-t-${g.h}">${esc(th.school)}</a>` : ''}${ta && th ? `<a class="btn sm" href="#college-compare" data-cfvs="${g.a}|${g.h}">Compare the teams</a>` : ''}</div></div></section>`;
  const tape = [['Record', t => recTxt(t)], ['Conference', t => t.conf], ['Points per game', t => (t.pf / Math.max(1, t.w + t.l)).toFixed(1)], ['Allowed per game', t => (t.pa / Math.max(1, t.w + t.l)).toFixed(1)], ['AP rank', t => apRank(t.id) ?? '–']];
  const tapeCard = past ? `<div class="card flush scroll"><h2>${past.y} season</h2><table><thead><tr><th class="l">Stat</th><th>${esc(A)}</th><th>${esc(H)}</th></tr></thead><tbody>${past.tape.map(r => `<tr><td class="l">${esc(r[0])}</td><td>${esc(String(r[1]))}</td><td>${esc(String(r[2]))}</td></tr>`).join('')}</tbody></table></div>`
    : ta || th ? `<div class="card flush scroll"><h2>Tale of the tape</h2><table><thead><tr><th class="l">Stat</th><th>${esc(A)}</th><th>${esc(H)}</th></tr></thead><tbody>${tape.map(r => `<tr><td class="l">${esc(r[0])}</td><td>${ta ? esc(String(r[1](ta))) : 'FCS'}</td><td>${th ? esc(String(r[1](th))) : 'FCS'}</td></tr>`).join('')}</tbody></table></div>` : '';
  const wp = on && T?.hwp != null ? `<p class="note">${esc(nm(g.h, g.hn))} win chance ${Math.round(T.hwp * 100)}% (CollegeFootballData’s model, updated every 2 minutes).</p>` : '';
  const ldr = T?.ldr?.length && (L || fin) ? `<div class="card flush scroll"><h2>Game leaders</h2><table><thead><tr><th class="l">Leader</th><th class="l">Player</th><th class="l">Team</th><th class="l">Line</th></tr></thead><tbody>${T.ldr.map(r => `<tr><td class="l">${esc(r[0])}</td><td class="l"><b>${esc(r[1])}</b></td><td class="l">${esc(r[2] === 'a' ? A : H)}</td><td class="l">${esc(r[3].toLowerCase().replace(/\b(td|int)\b/g, m => m.toUpperCase()))}</td></tr>`).join('')}</tbody></table>${wp}</div>` : wp;
  const field = L ? liveField(g, L) : '';
  chartG = null;
  // no box score (yet): the upcoming game, or a game the server hasn't fetched
  if (!d || (!d.pl.length && !d.box.length)) {
    const wait = (fin || L) && d === undefined ? `<p class="note">Loading the box score…</p>` : past ? `<p class="note">${past.y >= BOX_FROM ? (d ? 'ESPN has no box score for this game.' : `Fumbull is filling in past seasons' box scores, drive charts, and play by play, newest season first, so this game's will appear here soon.`) : `Box scores and play by play go back to ${BOX_FROM}.`}</p>` : fin ? `<p class="note">The box score, drive chart, and play by play appear here shortly after the game.</p>` : '';
    return `${hero}${field}<section class="sec"><div class="wrap stack">${ldr}${tapeCard}${wait}
      ${!L && !fin ? `<p class="note">The live field, score, box score, and play by play appear here once the game kicks off, and update during the game.</p>` : ''}${credit()}</div></section>`;
  }
  const cg = chartG = chartShape(g, d, A, H), hasWp = d.pl.some(x => x[10] != null);
  const sideAbbr = s => s === 'h' ? H : s === 'a' ? A : '';
  const spotTxt = (s, side) => s == null ? '' : s === 50 ? 'midfield' : s < 50 ? `${sideAbbr(side)} ${s}` : `${sideAbbr(side === 'h' ? 'a' : 'h')} ${100 - s}`;
  const sit = x => x[3] && !/kickoff|extra point|two-point|2pt|PAT/i.test(x[6]) ? `${['', '1st', '2nd', '3rd', '4th'][x[3]] || ''} & ${x[4]}${x[5] != null ? ' at ' + spotTxt(x[5], x[2]) : ''}` : '';
  const wpOf = x => x[10] != null ? Math.round(x[10] * 100) + '%' : '';
  // biggest win probability swings
  const sw = []; let pw = null;
  for (const x of d.pl) { if (x[10] == null) continue; if (pw != null) sw.push([Math.abs(x[10] - pw), x]); pw = x[10]; }
  const big = sw.sort((a, b) => b[0] - a[0]).slice(0, 5).map(r => r[1]);
  const playRow = x => `<tr class="${x[9] ? 'me' : ''}"><td class="l">${ordQ(x[0])} ${esc(x[1])}</td><td class="l">${esc(sideAbbr(x[2]))}</td><td class="l">${esc(sit(x))}</td><td class="l wrapc">${esc(x[6])}</td><td>${x[7] ?? ''}-${x[8] ?? ''}</td>${hasWp ? `<td>${wpOf(x)}</td>` : ''}</tr>`;
  const qsAll = [...new Set(d.pl.map(x => x[0]))], q = qsAll.includes(cu.gq) ? cu.gq : 0;
  const phead = `<thead><tr><th class="l">When</th><th class="l">Team</th><th class="l">Situation</th><th class="l">Play</th><th>Score</th>${hasWp ? `<th>${esc(H)} win %</th>` : ''}</tr></thead>`;
  const flow = hasWp ? `<section class="sec"><div class="wrap"><div class="card"><h2>Game flow</h2>${F.flowSummary ? F.flowSummary(cg) : ''}
    <div class="lcleg flowleg"><span><i class="s0"></i>${esc(nm(g.h, g.hn))}</span><span><i class="s1"></i>${esc(nm(g.a, g.an))}</span></div>
    <h3 class="flowh">Score</h3><svg class="wp flow" id="flowchart" role="img" aria-label="Score of both teams through the game"></svg>
    <h3 class="flowh">Win probability</h3><svg class="wp" id="wpchart" role="img" aria-label="${esc(H)} win probability through the game"></svg>
    <p class="note">Score after every play, and the chance that ${esc(nm(g.h, g.hn))} wins, from ESPN’s win probability model. Hover either chart to see the play.</p></div></div></section>` : '';
  const drives = d.dr.filter(x => x[0]);
  const driveCard = drives.length && F.driveChart ? F.driveChart(d.dr, A, H, { cur: on ? d.cur : null, live: on, as: ap, hs: hp }) : '';
  const statCard = d.ts.length ? `<div class="card"><h2>Team stats</h2><table><thead><tr><th class="l">Stat</th><th>${esc(A)}</th><th>${esc(H)}</th></tr></thead><tbody>${d.ts.map(r => `<tr><td class="l">${esc(r[0])}</td><td>${esc(r[1])}</td><td>${esc(r[2])}</td></tr>`).join('')}</tbody></table></div>` : '';
  const shut = F.store.get('bxshut', []);
  const boxCard = d.box.length ? `<section class="sec"><div class="wrap"><div class="card flush scroll"><h2>${on ? 'Live box score' : 'Box score'}</h2>
    ${d.box.map(c => `<details class="bx-d" data-bx="${esc(c.l)}" data-jnsub="${esc(c.l)}"${shut.includes(c.l) ? '' : ' open'}><summary><h3 class="bx">${esc(c.l)}</h3></summary><table><thead><tr><th class="l">Player</th><th class="l">Team</th>${c.cols.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>
      ${[['a', c.a], ['h', c.h]].flatMap(([s, rows]) => rows.map(r => `<tr><td class="l">${esc(r[0])}</td><td class="l">${esc(sideAbbr(s))}</td>${r.slice(1).map(v => `<td>${esc(v)}</td>`).join('')}</tr>`)).join('')}</tbody></table></details>`).join('')}
    </div></div></section>` : '';
  const scoring = d.pl.filter(x => x[9]);
  const scoreCard = scoring.length ? `<div class="card flush scroll"><h2>Scoring plays</h2><table><thead><tr><th class="l">When</th><th class="l">Team</th><th class="l">Play</th><th>${esc(A)}</th><th>${esc(H)}</th></tr></thead><tbody>${scoring.map(x => `<tr><td class="l">${ordQ(x[0])} ${esc(x[1])}</td><td class="l">${esc(sideAbbr(x[2]))}</td><td class="l wrapc">${esc(x[6])}</td><td>${x[7] ?? ''}</td><td>${x[8] ?? ''}</td></tr>`).join('')}</tbody></table></div>` : '';
  const bigCard = big.length ? `<div class="card flush scroll"><h2>Biggest plays</h2><table>${phead}<tbody>${big.map(playRow).join('')}</tbody></table><p class="note">The five plays that moved win probability the most.</p></div>` : '';
  const off = d.off?.length ? `<div class="card"><h2>Officials</h2><ul class="mt-list">${d.off.map(o => `<li><b>${esc(o[1])}</b> <span class="mute small">${esc(o[0])}</span></li>`).join('')}</ul></div>` : '';
  const pbp = d.pl.length ? `<section class="sec"><div class="wrap"><details class="card flush scroll pbp" id="pbp"${F.ui.pbpOpen ? ' open' : ''}><summary><h2>Play by play</h2><span class="mute small">${d.pl.length} plays</span></summary>
    <div class="tabs">${[0, ...qsAll].map(x => `<button data-cfgq="${x}" class="${q === x ? 'on' : ''}">${x === 0 ? 'All' : ordQ(x)}</button>`).join('')}</div>
    <table>${phead}<tbody>${d.pl.filter(x => !q || x[0] === q).map(playRow).join('')}</tbody></table>
    <p class="note">Highlighted rows are scoring plays.</p></details></div></section>` : '';
  return `${hero}${field}${flow}
  ${driveCard || statCard ? `<section class="sec"><div class="wrap grid2">${driveCard}${statCard}</div></section>` : ''}
  ${boxCard}
  <section class="sec"><div class="wrap stack">${scoreCard}${bigCard}${ldr && on ? ldr : ''}${off}</div></section>
  ${pbp}
  <section class="sec"><div class="wrap stack">${!fin || past ? tapeCard : ''}<p class="note">${on ? 'Box score and plays refresh about every minute during the game. ' : ''}Box score, drives, plays, and win probability from ESPN’s public game summary, read by Fumbull’s server; your browser never contacts ESPN.</p>${credit()}</div></section>`;
}

/* ---------- #college-redzone: every live college game on one page ---------- */
// The college copy of the NFL Red Zone (redzone.js): the live field for every team inside the opponent's 20 (ESPN's
// red zone flag), closest first, or for every live game; below, a card for each of today's games (live first). Pick
// which games in the side panel (Top 25, all FBS, a conference, or My team). Re-drawn whenever cfb/live.json changes,
// about every 15 seconds. A card flashes and says what the score was for a minute when it changes (F.rzTrack).
const etDayOf = iso => new Date(iso).toLocaleDateString('en-CA', ET);
function rzGames() {
  const today = F.etDay ? F.etDay() : etDayOf(new Date().toISOString()), now = Date.now();
  return C.games.filter(g => g.date && (liveOf(g) || (etDayOf(g.date) === today && (!g.done || now - Date.parse(g.date) < WIN * 2))));
}
function redzoneView() {
  const show = F.store.get('cfrzshow', 'rz'), inConf = confFilter('rzconf');
  const all = rzGames(), mine = all.filter(inConf), live = mine.filter(g => liveOf(g)?.st === 'in_progress');
  const ytg = g => liveOf(g)?.sit?.ytg ?? 99;
  const rz = live.filter(g => rzSide(liveOf(g))).sort((a, b) => ytg(a) - ytg(b));
  const fin = mine.filter(g => g.done || liveOf(g)?.st === 'completed').length;
  const shown = show === 'all' ? [...rz, ...live.filter(g => !rz.includes(g))] : rz;
  const head = g => `<h2><a href="#college-g-${g.id}">${esc(C.T[g.a]?.school || g.an || '?')} ${g.neutral ? 'vs.' : 'at'} ${esc(C.T[g.h]?.school || g.hn || '?')}</a></h2>`;
  const fields = shown.map(g => liveField(g, liveOf(g), head(g))).filter(Boolean);
  const rank = g => rzSide(liveOf(g)) ? 0 : liveOf(g)?.st === 'in_progress' ? 1 : !g.done && liveOf(g)?.st !== 'completed' ? 2 : 3;
  const cards = (show === 'rz' && live.length ? live : mine).slice().sort((a, b) => rank(a) - rank(b) || (a.date || '').localeCompare(b.date || ''));
  const card = g => {
    const L = liveOf(g), html = gameCard(g).replace('<a class="game glink', `<a data-jnsub="${esc(C.T[g.a]?.school || g.an || '?')} at ${esc(C.T[g.h]?.school || g.hn || '?')}" class="game glink`);
    const sc = L && F.rzTrack ? F.rzTrack('cfb-' + g.id, L.ap, L.hp) : null;
    if (!sc) return html;
    const fresh = Date.now() - sc.at < 20000, team = sc.who === 'h' ? C.T[g.h]?.school || g.hn : C.T[g.a]?.school || g.an;
    return html.replace('class="game glink', `class="game glink rz-sc${fresh ? ' rz-new' : ''}`)
      .replace('<div class="when">', `<div class="rz-what"><span class="pill good">${esc(team)} ${esc(sc.what.toLowerCase())}</span></div><div class="when">`);
  };
  let later = '';
  if (!mine.length) {
    const next = C.games.filter(g => !g.done && g.date && Date.parse(g.date) > Date.now() && inConf(g)).sort((a, b) => a.date.localeCompare(b.date));
    const day = next[0] && etDayOf(next[0].date), list = next.filter(g => etDayOf(g.date) === day).slice(0, 24);
    later = list.length ? `<h2>Next up, ${esc(when(list[0]).split(',').slice(0, 2).join(','))}</h2><div class="games">${list.map(gameCard).join('')}</div>`
      : empty(all.length ? 'No games here today' : 'No more college games this season', all.length ? 'Pick "All FBS games" in the panel to see every game today.' : 'The college Red Zone comes back with the next kickoff.');
  }
  const confSel = `<label class="small">Games <select id="cf-rzconf">${confOpts().map(([v, l]) => `<option value="${esc(v)}" ${cu.rzconf === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
  const fieldsBox = !live.length ? '' : fields.length ? `<div class="rzf-grid">${fields.join('')}</div>`
    : `<div class="card rzf-none"><h2>In the red zone</h2><p><b>Nobody is in the red zone right now.</b> The field for a game shows up here the moment a team with the ball gets inside the opponent’s 20.</p></div>`;
  return `<section class="hero ink" data-jnall><div class="wrap"><a class="crumb" href="#college-scores">← College games</a><h1>College Red Zone</h1>
    <p>Every college game today on one screen, updating every 15 seconds. When a team gets inside the opponent’s 20, its field pops up at the top.</p>
    ${mine.length ? `<div class="figs"><div class="fig"><b>${live.length}</b><span>Live now</span></div><div class="fig"><b class="${rz.length ? 'rz-tag' : ''}">${rz.length}</b><span>In the red zone</span></div><div class="fig"><b>${fin}</b><span>Final</span></div><div class="fig"><b>${mine.length - live.length - fin}</b><span>Still to come</span></div></div>` : ''}
    <p><a class="btn sm ghost" href="#redzone">NFL Red Zone</a></p>
  </div></section>
  <section class="sec"><div class="wrap">
    <div class="controls">${confSel}${live.length ? F.seg('cfrzshow', [['rz', 'Red zone only'], ['all', 'Every live game']], show, 'Fields') : ''}</div>
    <div>${fieldsBox}
    ${mine.length ? `<div class="card rz-list"><h2 class="rz-h">${show === 'rz' && live.length ? 'Live now' : live.length ? 'All of today’s games' : 'Today’s games'}</h2><div class="rz-cards" aria-live="off">${cards.map(card).join('')}</div>
      <p class="note">Scores, who has the ball, down and distance, the red zone, and timeouts from ESPN’s public scoreboard, read by Fumbull’s server, with CollegeFootballData as the backup. Tap a game for its full live page.</p></div>` : later}
    ${credit()}</div>
  </div></section>`;
}

/* ---------- College My team (saved in this browser as fumbull.cfmyteam) ---------- */
// Leads the college home page with that school's next or live game, last result, conference standing, and
// top players; marks its games with ★; adds "My team" to the Games filter. Set it on any college team page.
const myTeam = () => { const id = F.store.get('cfmyteam', 0); return C.T?.[id] ? id : 0; };
const setMyTeam = id => { F.store.set('cfmyteam', id || 0); if (!id) F.store.set('cfmyteamSkip', false); if (!id && cu.conf === 'mine') cu.conf = 'top'; F.route(true); };
function myCard(id) {
  const t = C.T[id], col = t.color || '#1E6C7B', fg = inkOn(col), r = apRank(id);
  const gs = C.games.filter(g => g.h === id || g.a === id).sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  const live = gs.find(liveOf), next = live || gs.find(g => !g.done), last = [...gs].reverse().find(g => g.done);
  const lastTxt = last ? (() => { const home = last.h === id, us = home ? last.hp : last.ap, them = home ? last.ap : last.hp, o = home ? last.a : last.h, on = home ? last.an : last.hn;
    return `${us > them ? 'Won' : us < them ? 'Lost' : 'Tied'} ${us}-${them} ${home && !last.neutral ? 'vs.' : last.neutral ? 'vs.' : 'at'} ${esc(C.T[o]?.school || on)}${last.notes ? ` in the ${esc(last.notes.replace(/^The /, ''))}` : ''}`; })() : '';
  const conf = C.teams.filter(x => x.conf === t.conf).sort((a, b) => (b.cw - b.cl) - (a.cw - a.cl) || (b.w - b.l) - (a.w - a.l) || (b.pf - b.pa) - (a.pf - a.pa));
  const KEY = [['passing', 'YDS', 'passing yards'], ['rushing', 'YDS', 'rushing yards'], ['receiving', 'YDS', 'receiving yards'], ['defensive', 'TOT', 'tackles']];
  const key = C.players ? KEY.map(([c, k, l]) => { const p = C.players.players.filter(x => x[3] === id && x[4][c]).sort((a, b) => sv(b, c, k) - sv(a, c, k))[0]; return p ? `<li><a href="#college-p-${esc(p[0])}">${esc(p[1])}</a> <span class="mute small">${esc(p[2])} · ${sv(p, c, k).toLocaleString()} ${l}</span></li>` : ''; }).join('') : '<li class="mute">Loading…</li>';
  return `<div class="card myteam" data-s="--tc:${esc(col)};--tf:${fg}">
    <div class="mt-band"><div><span class="mt-k">My team</span><h2 data-jnh><a href="#college-t-${id}">${r ? `No. ${r} ` : ''}${esc(t.school)} ${esc(t.mascot || '')}</a></h2><p>${recTxt(t)}${t.conf !== 'FBS Independents' ? `, ${t.cw}-${t.cl} ${esc(t.conf)}` : ', FBS independent'}${lastTxt ? ` · ${lastTxt}` : ''}</p></div>
      <button class="btn ghost" data-cfmyteam="0" title="Stop showing ${esc(t.school)} first">Change team</button></div>
    <div class="mt-grid">
      <div><h3>${live ? 'Live now' : next ? 'Next up' : last ? 'Last game' : 'Season over'}</h3>${next || last ? `<div class="games">${gameCard(next || last)}</div>` : '<p class="mute">No games on the schedule.</p>'}${!next && last ? '<p class="mute small">Season over. No games left on the schedule.</p>' : ''}</div>
      ${t.conf !== 'FBS Independents' ? `<div><h3>${esc(t.conf)}</h3><table class="mt-div"><thead><tr><th class="l">Team</th><th>Conf</th><th>W-L</th></tr></thead><tbody>${conf.map(x => `<tr class="${x.id === id ? 'me' : ''}"><td class="l"><a href="#college-t-${x.id}">${tmb(x.id)}${esc(x.school)}</a></td><td>${x.cw}-${x.cl}</td><td>${recTxt(x)}</td></tr>`).join('')}</tbody></table></div>` : ''}
      <div><h3>Top players</h3><ul class="mt-list">${key}</ul></div>
    </div></div>`;
}
function myPicker() {
  const teams = [...C.teams].sort((a, b) => a.school.localeCompare(b.school));
  return `<div class="card mt-pick"><div><h2 data-jnh>Pick your college team</h2><p class="mute">College home will lead with their next game, conference standing, and top players, and their games get a ★. Saved in this browser only.</p></div>
    <label><span class="vh">Your college team</span><select id="cfmt-sel"><option value="">Choose a team…</option>${teams.map(t => `<option value="${t.id}">${esc(t.school)}</option>`).join('')}</select></label> <button class="btn" data-cfmtskip>Not now</button></div>`;
}
const myHome = () => myTeam() ? myCard(myTeam()) : F.store.get('cfmyteamSkip', false) ? '' : myPicker();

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
    ${(F.slots.collegeHome || []).map(f => f() || '').join('')}
    ${myHome()}
    ${slate.length ? `<div data-jnsec><div class="head"><h2 data-jnh>${live.length ? 'Live and up next' : 'Up next'}</h2><a class="more" href="#college-scores">All scores</a></div><div class="games rail">${slate.map(gameCard).join('')}</div></div>` : ''}
    ${cfp.length ? `<div data-jnsec><div class="head"><h2 data-jnh>College Football Playoff</h2><a class="more" href="#college-playoff">The bracket</a></div><div class="games rail">${cfp.slice(0, 6).map(gameCard).join('')}</div></div>` : ''}
    <div class="grid2">
      ${poll ? `<div class="card"><div class="head"><h2>${pollName}</h2><a class="more" href="#college-scores">Full poll</a></div><ol class="cf-top">${poll.teams.slice(0, 10).map(r => { const t = C.T[r[1]]; return t ? `<li><span class="rk">${r[0]}</span><a href="#college-t-${t.id}">${tmb(t.id)}${esc(t.school)}</a> <span class="mute small">${esc(t.conf)}</span><b>${recTxt(t)}</b></li>` : ''; }).join('')}</ol></div>` : ''}
      <div class="card"><div class="head"><h2>Latest results</h2><a class="more" href="#college-scores">All scores</a></div><ul class="cf-top">${results.map(g => { const aw = g.ap > g.hp; return `<li><a href="#college-g-${g.id}">${aw ? '<b class="w">' : ''}${esc(nm(g.a, g.an))} ${g.ap}${aw ? '</b>' : ''}, ${!aw ? '<b class="w">' : ''}${esc(nm(g.h, g.hn))} ${g.hp}${!aw ? '</b>' : ''}</a> <span class="mute small">${esc(g.notes || when(g))}</span></li>`; }).join('')}</ul></div>
    </div>
    <div class="card"><div class="head"><h2>Stat leaders</h2><a class="more" href="#college-leaders">Every stat</a></div>${leaders}</div>
    <div class="grid2">
      <a class="card cf-go" href="#college-teams"><h2>Teams</h2><p class="mute">All ${C.teams.length} FBS teams by conference.</p></a>
      <a class="card cf-go" href="#college-players"><h2>Players</h2><p class="mute">Every FBS player with a stat this season.</p></a>
    </div>
    ${(F.slots.collegeHomeEnd || []).map(f => f() || '').join('')}
    ${credit()}
  </div></section>`;
}

/* ---------- #college-scores: scores and the poll ---------- */
// Games and Picks filter: "★ My team", Top 25 games, all FBS games, or one conference.
function confFilter(key = 'conf') {
  const my = myTeam(); if (cu[key] === 'mine' && !my) cu[key] = 'top';
  const v = cu[key];
  return g => v === 'all' || (v === 'mine' ? g.h === my || g.a === my : v === 'top' ? apRank(g.h) || apRank(g.a) : g.hc === v || g.ac === v);
}
const confOpts = () => { const my = myTeam(); return [...(my ? [['mine', `★ My team (${C.T[my].school})`]] : []), ['top', 'Top 25 games'], ['all', 'All FBS games'], ...confs().map(c => [c, c])]; };
const weekKey = g => g.st === 'postseason' ? 'bowls' : String(g.wk);
function defaultWeek() {
  const now = Date.now(), next = C.games.find(g => !g.done && g.date && Date.parse(g.date) + WIN >= now);
  return next ? weekKey(next) : weekKey(C.games[C.games.length - 1]);
}
function scoresView() {
  const wk = cu.wk || defaultWeek();
  const weeks = [...new Set(C.games.map(weekKey))].sort((a, b) => (a === 'bowls') - (b === 'bowls') || a - b);
  const inConf = confFilter();
  const list = C.games.filter(g => weekKey(g) === wk && inConf(g));
  const wi = weeks.indexOf(wk), prevW = weeks[wi - 1], nextW = weeks[wi + 1], wl = w => w === 'bowls' ? 'Bowls' : 'Week ' + w;
  const arrows = `<span class="cf-wkarrows">${prevW ? `<button class="btn sm ghost" data-cfwk="${prevW}" aria-label="Previous: ${wl(prevW)}">← ${wl(prevW)}</button>` : ''}${nextW ? `<button class="btn sm ghost" data-cfwk="${nextW}" aria-label="Next: ${wl(nextW)}">${wl(nextW)} →</button>` : ''}</span>`;
  const pollOpen = !HS.has('college-scores:poll');
  const live = list.filter(liveOf).length;
  const poll = C.meta.ranks.cfp || C.meta.ranks.ap;
  const pollName = C.meta.ranks.cfp ? 'College Football Playoff rankings' : 'AP Top 25';
  const confSel = `<label class="tfpick"><select id="cf-conf" aria-label="Which games">${confOpts().map(([v, l]) => `<option value="${esc(v)}" ${cu.conf === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
  return `<section class="hero ink"><div class="wrap"><h1>College games, ${C.meta.season}</h1>
    <p>Every FBS game, ${C.live ? 'with live scores, the ball, and down and distance during games' : 'with final scores'}, plus stat leaders, conference standings, and team pages. ${live ? `<b class="live">● ${live} game${live > 1 ? 's' : ''} live now</b> <span class="mute">Scores, the ball, and down and distance refresh every 15 seconds${C.live.updated ? `, last at ${new Date(C.live.updated).toLocaleTimeString(undefined, { ...ET, hour: 'numeric', minute: '2-digit' })} ET` : ''}.</span>` : ''}</p>
    ${nav('college')}</div></section>
  <section class="sec"><div class="wrap stack">
    <div class="controls"><div class="weeks" role="group" aria-label="Week">${weeks.map(w => `<button data-cfwk="${w}" class="${w === wk ? 'on' : ''}${w === 'bowls' ? ' wide' : ''}" aria-pressed="${w === wk}">${w === 'bowls' ? 'Bowls' : w}</button>`).join('')}</div>${confSel}</div>
    <div class="head cf-wkhead"><h2 class="mt0">${wk === 'bowls' ? 'Bowl games and playoff' : 'Week ' + wk}</h2>${arrows}</div>
    ${list.length ? `<div class="games">${list.map(gameCard).join('')}</div>` : empty('No games here', cu.conf === 'top' ? 'No ranked teams play this week. Pick "All FBS games" to see every game.' : cu.conf === 'mine' ? 'Your team doesn\'t play this week.' : 'Try another week or conference.')}
    ${poll ? `<details class="card cf-hf" data-hf="poll"${pollOpen ? ' open' : ''}><summary><h2>${pollName}</h2><span class="mute small">${poll.type === 'postseason' ? 'Final poll' : 'Week ' + poll.week}</span></summary>
      <div class="scroll"><table><thead><tr><th>#</th><th class="l">Team</th><th>Record</th><th class="l">Conference</th>${C.meta.ranks.cfp ? '' : '<th>Points</th>'}</tr></thead><tbody>
      ${poll.teams.map(r => { const t = C.T[r[1]]; return t ? `<tr><td>${r[0]}</td><td class="l"><a href="#college-t-${t.id}">${tmb(t.id)}${esc(t.school)}</a></td><td>${recTxt(t)}</td><td class="l">${esc(t.conf)}</td>${C.meta.ranks.cfp ? '' : `<td>${r[2] ?? ''}${r[3] ? ` <span class="mute small">(${r[3]})</span>` : ''}</td>`}</tr>` : ''; }).join('')}</tbody></table></div></details>` : ''}
    ${credit()}
  </div></section>`;
}
// The college pages' menu is the header's own now (league.js swaps it in), so the pages no longer carry their own.
const REL = { college: [['college-redzone', 'Red Zone (live)'], ['college-playoff', 'Playoff bracket'], ['college-standings', 'Standings'], ['college-recruiting', 'Recruiting']], 'college-standings': [['college-teams', 'All teams'], ['college-playoff', 'Playoff bracket']],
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
  const row = t => { const r = apRank(t.id);
    return `<li data-k="${esc(key(t))}"${q && !key(t).includes(q) ? ' hidden' : ''}><a class="cf-team" href="#college-t-${t.id}">${tmb(t.id)}<span class="cf-nm"><b>${r ? `<span class="rk">${r}</span>` : ''}${esc(t.school)}</b><small>${esc(t.mascot || '')}</small></span><span class="cf-rec">${recTxt(t)}</span></a></li>`; };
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
  return `<section class="hero ink"><div class="wrap"><h1>College players</h1><p>All ${C.players.players.length.toLocaleString()} FBS players with a stat in ${C.meta.season}. Search by name or school, or narrow by conference, team, and position. Pick a player for their full season.</p><p class="mt"><a class="btn" href="#college-numbers"><span class="bi" aria-hidden="true">🎽</span>College jersey numbers</a></p></div></section>
  <section class="sec"><div class="wrap stack"><div class="controls"><label class="tfsearch"><input id="cf-pq" type="search" placeholder="Find a player or school" aria-label="Find a player or school" value="${esc(cu.pq || '')}" autocomplete="off"></label>
    ${sel('cf-lconf', 'Conference', [['', 'Every conference'], ...confs().map(c => [c, c])], cu.lconf)}
    ${sel('cf-pteam', 'Team', [['', 'Any team'], ...teams.map(t => [t.id, t.school])], cu.pteam)}
    ${sel('cf-ppos', 'Position', PGROUPS, cu.lpos)}
    ${sel('cf-psort', 'Sort', [['big', 'Biggest seasons first'], ['name', 'Last name, A to Z']], cu.psort)}</div>
    <div>${shown.length ? `<div class="card flush scroll"><h2>${rows.length.toLocaleString()} player${rows.length === 1 ? '' : 's'}</h2><table><thead><tr><th>#</th><th class="l stk">Player</th><th>Pos</th><th class="l">School</th><th class="l">Season</th></tr></thead><tbody>
      ${shown.map((p, i) => `<tr><td>${i + 1}</td><td class="l stk"><a href="#college-p-${esc(p[0])}">${esc(p[1])}</a></td><td>${esc(p[2])}</td><td class="l">${C.T[p[3]] ? tName(p[3]) : '–'}</td><td class="l small">${esc(seasonLine(p))}</td></tr>`).join('')}</tbody></table>
      ${rows.length > shown.length ? `<p class="mt"><button type="button" class="btn ghost" data-cfpmore="1">Show ${Math.min(100, rows.length - shown.length)} more</button> <span class="mute small">Showing ${shown.length.toLocaleString()} of ${rows.length.toLocaleString()}</span></p>` : ''}</div>`
      : empty('No players match', 'Try another name, team, or position.')}
    ${credit()}</div></div></section>`;
}

/* ---------- #college-compare: two players or two teams side by side ---------- */
// Same layout as the NFL Head to head page (app.js compareView): pickers in the banner, two cards with "vs",
// category tabs, and a tug-of-war table with the better number highlighted.
const LOWER_C = new Set(['passing.INT']);
const pLabel = p => `${p[1]} · ${C.T[p[3]]?.school || ''} ${p[2]}`;
let PDL = null; // the player datalist is big, so it's built once
const pickIn = (id, label, val, list) => `<label class="pick"><span>${label}</span><input id="${id}" list="${list}" value="${esc(val)}" placeholder="Type a name" autocomplete="off"></label>`;
function tugRows(rows) {
  return rows.map(([l, a, b, lower, d]) => {
    const fmt = x => x == null ? '–' : d ? (+x).toFixed(d) : Math.round(x).toLocaleString();
    const bt = a == null || b == null || a === b ? 0 : (a > b) !== !!lower ? -1 : 1, mx = Math.max(Math.abs(a || 0), Math.abs(b || 0)) || 1;
    return `<tr><td class="${bt < 0 ? 'win' : ''}">${fmt(a)}</td><td class="mid"><div class="tug"><span><i class="ta" data-s="width:${Math.abs(a || 0) / mx * 100}%"></i></span><span><i class="tb" data-s="width:${Math.abs(b || 0) / mx * 100}%"></i></span></div><span class="lab">${esc(l)}</span></td><td class="${bt > 0 ? 'win' : ''} l">${fmt(b)}</td></tr>`;
  }).join('');
}
const MAINCAT = { QB: 'passing', RB: 'rushing', WR: 'receiving', TE: 'receiving', K: 'kicking', P: 'punting' };
function compareView() {
  const players = cu.cm !== 'teams';
  if (players && !C.players) { loadPlayers().then(() => F.route(true)); return F.loadingHTML('Loading college players…'); }
  if (players) PDL ||= `<datalist id="cf-plist">${C.players.players.map(p => `<option value="${esc(pLabel(p))}">`).join('')}</datalist>`;
  const tl = `<datalist id="cf-tlist">${C.teams.map(t => `<option value="${esc(t.school)}">`).join('')}</datalist>`;
  const A = players ? C.P[cu.ca] : C.T[cu.ta], B = players ? C.P[cu.cb] : C.T[cu.tb];
  const head = `<section class="hero ink"><div class="wrap"><h1>College head to head</h1><p>Put two college players or two teams side by side on every stat we track for ${C.meta.season}. The better number in each row is highlighted.</p>
    <div class="controls mt">${F.seg('cfcm', [['players', 'Players'], ['teams', 'Teams']], players ? 'players' : 'teams', 'Compare')}${players ? '' : F.seg('cfpg', [['0', 'Totals'], ['1', 'Per game']], cu.cpg ? '1' : '0', 'Totals or per game')}</div>
    <div class="picks2">${players ? pickIn('cf-ca', 'Player A', A ? pLabel(A) : '', 'cf-plist') + pickIn('cf-cb', 'Player B', B ? pLabel(B) : '', 'cf-plist') : pickIn('cf-ta', 'Team A', A?.school || '', 'cf-tlist') + pickIn('cf-tb', 'Team B', B?.school || '', 'cf-tlist')}</div>${players ? PDL : tl}</div></section>`;
  if (!A || !B) {
    let sugg = [];
    if (players) { const top = g => C.players.players.filter(p => posGroup(p[2]) === g).map(p => [impact(p), p]).sort((x, y) => y[0] - x[0]).slice(0, 2).map(x => x[1]);
      sugg = ['QB', 'RB', 'WR', 'TE'].map(top).filter(x => x.length === 2).map(([x, y]) => [x[0], y[0], `${x[1]} vs ${y[1]}`]); }
    else { const poll = (C.meta.ranks.cfp || C.meta.ranks.ap)?.teams || []; const t = poll.slice(0, 4).map(r => C.T[r[1]]).filter(Boolean);
      if (t.length === 4) sugg = [[t[0].id, t[1].id, `${t[0].school} vs ${t[1].school}`], [t[2].id, t[3].id, `${t[2].school} vs ${t[3].school}`]]; }
    return head + `<section class="sec"><div class="wrap">${empty(players ? 'Pick two players' : 'Pick two teams', `Type ${players ? 'names' : 'schools'} in the boxes above, or start with one of these.`,
      sugg.length ? `<div class="acts">${sugg.map(([x, y, l]) => `<button class="btn" data-cfpair="${x}|${y}">${esc(l)}</button>`).join('')}</div>` : '')}${credit()}</div></section>`;
  }
  if (players) {
    const cats = Object.keys(C.players.cats).filter(c => A[4][c] || B[4][c]), want = MAINCAT[posGroup(A[2])];
    const cat = cats.includes(cu.ccat) ? cu.ccat : cats.includes(want) ? want : cats.includes('defensive') ? 'defensive' : cats[0];
    const va = A[4][cat] ? statObj(A, cat) : null, vb = B[4][cat] ? statObj(B, cat) : null;
    const rows = [...C.players.cats[cat].map(k => [ST_L[k] || k, va ? va[k] : null, vb ? vb[k] : null, LOWER_C.has(cat + '.' + k), 0]),
      ...(EXTRA[cat] || []).map(e => [e[0], va ? e[1](va) : null, vb ? e[1](vb) : null, false, e[2]])].filter(r => r[1] || r[2]);
    const card = (p, cls) => { const t = C.T[p[3]]; return `<div class="card who ${cls}"><h3><a href="#college-p-${esc(p[0])}">${esc(p[1])}</a></h3><p class="mute small">${esc(p[2])}${t ? `, ${esc(t.school)} · ${esc(t.conf)}` : ''}</p><p class="small">${esc(seasonLine(p))}</p></div>`; };
    return head + `<section class="sec"><div class="wrap stack">
      <div class="vs2">${card(A, 'a')}<div class="mid">vs</div>${card(B, 'b')}</div>
      <div class="card"><div class="tabs">${cats.map(c => `<button data-cfccat="${c}" class="${c === cat ? 'on' : ''}">${esc(CAT_L[c] || c)}</button>`).join('')}</div>
      <table class="h2h"><thead><tr><th>${esc(A[1])}</th><th class="mid">${esc(CAT_L[cat] || cat)}</th><th class="l">${esc(B[1])}</th></tr></thead><tbody>${tugRows(rows)}</tbody></table>
      <p class="note">Season totals, regular season and bowls.</p></div>${credit()}
    </div></section>`;
  }
  const gp = t => Math.max(1, t.w + t.l), pg = cu.cpg, per = (t, v) => pg ? v / gp(t) : v;
  const R = ratingsBefore('9999'), rating = t => R[t.id];
  const meet = C.games.filter(g => (g.h === A.id && g.a === B.id) || (g.h === B.id && g.a === A.id));
  const card = t => `<div class="card who ${t === A ? 'a' : 'b'}"><h3><a href="#college-t-${t.id}">${tmb(t.id)}${apRank(t.id) ? `<span class="rk">${apRank(t.id)}</span> ` : ''}${esc(t.school)}</a></h3><p class="mute small">${recTxt(t)} · ${esc(t.conf)} · ${t.pf - t.pa > 0 ? '+' : ''}${t.pf - t.pa} point differential${rating(t) != null ? ` · rating ${rating(t) > 0 ? '+' : ''}${rating(t).toFixed(1)}` : ''}</p></div>`;
  const rows = [['Wins', A.w, B.w, false, 0], ['Losses', A.l, B.l, true, 0], ['Conference wins', A.cw, B.cw, false, 0], ['Points scored', per(A, A.pf), per(B, B.pf), false, pg ? 1 : 0],
    ['Points allowed', per(A, A.pa), per(B, B.pa), true, pg ? 1 : 0], ['Point differential', per(A, A.pf - A.pa), per(B, B.pf - B.pa), false, pg ? 1 : 0],
    ['Fumbull rating', rating(A), rating(B), false, 1], ['AP rank', apRank(A.id), apRank(B.id), true, 0]].filter(r => r[1] != null || r[2] != null);
  return head + `<section class="sec"><div class="wrap stack">
    <div class="vs2">${card(A)}<div class="mid">vs</div>${card(B)}</div>
    ${meet.length ? `<p class="note">They meet ${meet.map(g => g.done ? `in ${esc(g.notes || 'week ' + g.wk)} (<a href="#college-g-${g.id}">${esc(C.T[g.a]?.school || g.an)} ${g.ap}, ${esc(C.T[g.h]?.school || g.hn)} ${g.hp}</a>)` : `in ${esc(g.notes || 'week ' + g.wk)} (<a href="#college-g-${g.id}">game page</a>)`).join(' and ')}.</p>` : ''}
    <div class="card"><table class="h2h"><thead><tr><th>${esc(A.school)}</th><th class="mid">Season${pg ? ' per game' : ''}</th><th class="l">${esc(B.school)}</th></tr></thead><tbody>${tugRows(rows)}</tbody></table></div>${credit()}
  </div></section>`;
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
  const inConf = confFilter();
  const list = C.games.filter(g => weekKey(g) === wk && inConf(g)).sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  const [W, L] = pickRecord();
  let ww = 0, wl = 0; const rows = list.map(g => { const k = pickOf(g); if (k?.right != null && k.F[0] !== k.F[1]) k.right ? ww++ : wl++; return [g, k]; });
  const R = ratingsBefore('9999'), top = C.teams.filter(t => R[t.id] != null).sort((a, b) => R[b.id] - R[a.id]).slice(0, 25);
  const nm = (id, name) => C.T[id]?.school || name || '?';
  const sel = (id, label, opts, cur) => `<label class="tfpick"><select id="${id}" aria-label="${label}">${opts.map(([v, l]) => `<option value="${esc(v)}" ${String(cur) === String(v) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
  return `<section class="hero ink"><div class="wrap"><h1>College picks</h1><p>A pick and win chance for every FBS game from Fumbull's simple margin ratings, with an honest track record: each week's picks only use games played before it.</p>
    <div class="figs"><div class="fig"><b>${W}-${L}</b><span>Picks this season</span><small>Week ${FIRST_PICK_WEEK} on, bowls included</small></div><div class="fig"><b>${W + L ? Math.round(100 * W / (W + L)) : 0}%</b><span>Right</span><small>Straight up, no spread</small></div></div></div></section>
  <section class="sec"><div class="wrap stack"><div class="controls">${sel('cf-pwk', 'Week', weeks.map(w => [w, w === 'bowls' ? 'Bowls and playoff' : 'Week ' + w]), wk)}${sel('cf-conf', 'Which games', confOpts(), cu.conf)}</div>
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
const H = { index: undefined, Y: {}, wk: {}, lcat: {}, q: '', conf: '', lpos: 'ALL' };
// History season sections folded shut, kept for the visit
const HS = new Set((() => { try { return JSON.parse(sessionStorage.getItem('fumbull.cfHistShut')) || []; } catch { return []; } })());
const loadHist = y => y == null
  ? (H.ibusy ||= get('history/index.json').then(d => { H.index = d; }).catch(() => { H.index = null; }))
  : (H.Y[y] ? Promise.resolve() : get(`history/${y}.json`).then(d => { H.Y[y] = d; }).catch(() => { H.Y[y] = null; }));
const hTeam = (d, id, name) => { const t = d.teams.find(x => x[0] === id); const nm = t ? t[1] : name || '?'; return C.T[id] ? `<a href="#college-t-${id}">${esc(nm)}</a>` : esc(nm); };
// Same layout as NFL History (history.js): a grid of season tiles you click into, then a season page with
// week-by-week scores, leaders, standings, and the postseason.
function historyView() {
  if (H.index === undefined) { loadHist().then(() => F.route(true)); return F.loadingHTML('Loading past seasons…'); }
  const first = H.index?.length ? H.index[H.index.length - 1].y : 1978;
  const head = `<section class="hero ink"><div class="wrap"><h1>College football history since ${first}</h1><p>Every top-division season from ${first} to ${H.index?.[0]?.y || 'last year'}: the national champion, the final AP Top 25, week-by-week scores, conference title games, bowls, and standings, with stat leaders from 2004 on. Click a season.</p><p class="mt pl-links"><a class="btn" href="#college-awards"><span class="bi" aria-hidden="true">🏆</span>Heisman and other awards</a></p></div></section>`;
  if (!H.index?.length) return head + `<section class="sec"><div class="wrap">${empty('Past seasons are on the way', 'The first history build hasn\'t run yet. Check back soon.')}</div></section>`;
  const titles = {}; for (const r of H.index) if (r.cs) titles[r.cs] = (titles[r.cs] || 0) + 1;
  const most = Object.entries(titles).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return head + `<section class="sec"><div class="wrap stack">
    <div class="card"><h2>Seasons</h2><div class="hseasons">
      <a class="hs" href="#college"><b>${C.meta.season}</b><span>This season</span><small>${C.meta.post ? 'Bowls and playoff' : 'In progress'}</small></a>
      ${H.index.map(r => `<a class="hs" href="#college-history-${r.y}"><b>${r.y}</b><span>${r.cs ? `🏆 ${esc(r.cs)}` : 'No champion on record'}</span><small>${r.ru && r.sc ? `Beat ${esc(r.ru)} ${r.sc[0]}-${r.sc[1]}` : r.cs ? `Final AP No. 1, ${esc(r.crec || '')}` : ''}</small></a>`).join('')}
    </div></div>
    <div class="card flush scroll"><h2>Most national titles since ${first}</h2><table><thead><tr><th>#</th><th class="l">Team</th><th>Titles</th><th class="l">Seasons</th></tr></thead><tbody>
      ${most.map(([t, n], i) => `<tr><td>${i + 1}</td><td class="l">${esc(t)}</td><td><b>${n}</b></td><td class="l small">${H.index.filter(r => r.cs === t).map(r => `<a href="#college-history-${r.y}">${r.y}</a>`).reverse().join(', ')}</td></tr>`).join('')}</tbody></table>
      <p class="note">Champions are the winner of the title game (BCS, then the College Football Playoff), or the final AP No. 1 where there was no title game or the record doesn't name it.</p></div>
    ${credit()}</div></section>`;
}
// A past game's page: the same game page as this season's, from the season file's game list (scripts/build_cfb_history.py)
// and the box score the server saved for it, if any.
const BOX_FROM = 2004; // ESPN's game summaries (box scores, plays) for past seasons start here
function historyGame(y, id) {
  const hash = `#college-history-${y}-g-${id}`;
  if (H.index === undefined || H.Y[y] === undefined) { Promise.all([loadHist(), loadHist(y)]).then(() => F.route(true)); return F.loadingHTML('Loading the game…'); }
  const d = H.Y[y], x = d?.all?.find(r => r[9] === id); if (!x) return F.notFound();
  const T = Object.fromEntries(d.teams.map(t => [t[0], t]));
  const g = { id, wk: x[0], st: x[1] ? 'postseason' : 'regular', date: x[8], h: x[2], a: x[3], hn: T[x[2]]?.[1] || x[6], an: T[x[3]]?.[1] || x[7], neutral: !!x[15], done: true,
    venue: x[10] || '', notes: x[13] || '', hp: x[4], ap: x[5], hl: x[11]?.length ? x[11] : null, al: x[12]?.length ? x[12] : null };
  const when_ = x[8] ? new Date(x[8] + 'T12:00:00Z').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : String(y);
  const apOf = Object.fromEntries(d.ap.map(r => [r[1], r[0]])), gp = t => Math.max(1, t[5] + t[6]);
  const col = (tid, f) => T[tid] ? f(T[tid]) : 'FCS';
  const tape = [['Final record', t => `${t[5]}-${t[6]}`], ['Conference', t => t[3] || '–'], ['Conference record', t => t[3] === 'FBS Independents' ? '–' : `${t[7]}-${t[8]}`],
    ['Points per game', t => (t[9] / gp(t)).toFixed(1)], ['Allowed per game', t => (t[10] / gp(t)).toFixed(1)], ['Final AP rank', t => apOf[t[0]] ?? '–']].map(([l, f]) => [l, col(x[3], f), col(x[2], f)]);
  return gamePage(id, { g, y, hash, when: when_, tape });
}
function historySeason(y) {
  if (H.index === undefined || H.Y[y] === undefined) { Promise.all([loadHist(), loadHist(y)]).then(() => F.route(true)); return F.loadingHTML(`Loading ${y}…`); }
  const d = H.Y[y]; if (!d) return F.notFound();
  const T = Object.fromEntries(d.teams.map(t => [t[0], t]));
  const years = (H.index || []).map(r => r.y), i = years.indexOf(y), prev = years[i + 1], next = years[i - 1];
  const nmOf = (id, name) => T[id]?.[1] || name || '?';
  const tl = (id, name) => C.T[id] ? `<a href="#college-t-${id}">${tmb(id)}${esc(nmOf(id, name))}</a>` : esc(nmOf(id, name));
  const isTitle = x => x[9] && /national championship/i.test(x[8] || '');
  const title = d.games.filter(isTitle), confG = d.games.filter(x => !x[9]), bowls = d.games.filter(x => x[9] && !isTitle(x));
  const apOf = Object.fromEntries(d.ap.map(r => [r[1], r[0]]));
  const L = d.leaders || {}, lk = ['passing.YDS', 'rushing.YDS', 'receiving.YDS', 'defensive.TOT'];
  const figs = lk.filter(k => L[k]?.top?.length).map(k => { const x = L[k].top[0]; return `<div class="fig"><b>${Number(x[4]).toLocaleString()}</b><span>${esc(L[k].label)}</span><small>${esc(x[0])}, ${esc(x[2] || '')}</small></div>`; });
  const ch = T[d.champ], gp = t => Math.max(1, t[5] + t[6]);
  const fallback = ch ? [`<div class="fig"><b>${ch[5]}-${ch[6]}</b><span>Champion's record</span><small>${esc(ch[1])}</small></div>`, `<div class="fig"><b>${(ch[9] / gp(ch)).toFixed(1)}</b><span>Champion's points per game</span><small>${(ch[10] / gp(ch)).toFixed(1)} allowed</small></div>`, `<div class="fig"><b>${d.teams.length}</b><span>Top-division teams</span><small>${new Set(d.teams.map(t => t[3])).size} conferences</small></div>`, `<div class="fig"><b>${bowls.length + title.length}</b><span>Bowl games</span><small>Postseason</small></div>`] : [];
  const open = k => HS.has(y + ':' + k) ? '' : ' open'; // folded sections stay folded for the visit
  const fold = (k, h, body, cls = '', sub = '') => `<details class="card cf-hf ${cls}" data-hf="${esc(k)}"${open(k)}><summary><h2>${h}</h2>${sub ? `<span class="mute small">${sub}</span>` : ''}</summary>${body}</details>`;
  const subFold = (k, h, body, n) => `<details class="cf-hsub" data-hf="${esc(k)}" data-jnsub="${esc(h)}"${open(k)}><summary><h3>${esc(h)}</h3>${n != null ? `<span class="mute small">${n}</span>` : ''}</summary>${body}</details>`;
  // week by week, with a team search and a conference filter that work in place
  const all = d.all || [], wks = [...new Set(all.map(x => x[1] ? 'bowls' : String(x[0])))];
  const hw = H.wk[y] && wks.includes(H.wk[y]) ? H.wk[y] : wks[0], wi = wks.indexOf(hw);
  const wkGames = all.filter(x => (x[1] ? 'bowls' : String(x[0])) === hw).sort((a, b) => (!!T[b[2]] + !!T[b[3]]) - (!!T[a[2]] + !!T[a[3]]));
  const confs_ = [...new Set(d.teams.map(t => t[3]).filter(Boolean))].sort();
  const hgc = x => { const aw = x[5] > x[4], tie = x[5] != null && x[5] === x[4], k = `${nmOf(x[2], x[6])} ${nmOf(x[3], x[7])}`.toLowerCase(), cf = [T[x[2]]?.[3], T[x[3]]?.[3]].filter(Boolean).join('|');
    const tag = x[9] ? 'a' : 'div', href = x[9] ? ` href="#college-history-${y}-g-${x[9]}"` : '', nmT = x[9] ? (id, nm) => tmb(id) + esc(nmOf(id, nm)) : tl; // a card that links holds no links of its own
    return `<${tag} class="hgc${x[9] ? ' glink' : ''}${tie ? ' tied' : ''}"${href} data-k="${esc(k)}" data-cf="${esc(cf)}"><div class="${aw ? 'win' : ''}">${nmT(x[3], x[7])}<b>${x[5]}</b></div><div class="${aw || tie ? '' : 'win'}">${nmT(x[2], x[6])}<b>${x[4]}</b></div></${tag}>`; };
  const weekCard = wks.length ? `<div class="card" id="hweek"><div class="head"><h2>${y} week by week</h2>
      <div class="acts"><button class="btn sm" data-cfhwk="${wks[wi - 1] ?? ''}" ${wi ? '' : 'disabled'} aria-label="Previous week">←</button><button class="btn sm" data-cfhwk="${wks[wi + 1] ?? ''}" ${wi < wks.length - 1 ? '' : 'disabled'} aria-label="Next week">→</button></div></div>
    <div class="controls"><label class="tfsearch"><input id="cf-hq" type="search" placeholder="Find a team" aria-label="Find a team in this week's scores" value="${esc(H.q || '')}" autocomplete="off"></label>
      <label class="tfpick"><select id="cf-hconf" aria-label="Conference"><option value="">Every conference</option>${confs_.map(c => `<option ${H.conf === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label></div>
    <div class="weeks" role="group" aria-label="Week">${wks.map(w => `<button data-cfhwk="${w}" class="${w === hw ? 'on' : ''}${w === 'bowls' ? ' wide' : ''}" aria-pressed="${w === hw}">${w === 'bowls' ? 'Bowls' : w}</button>`).join('')}</div>
    <h3 class="mt">${hw === 'bowls' ? 'Bowl game' : 'Week ' + hw} scores <span class="mute small" id="cf-hn"></span></h3>
    <div class="hgrid" id="cf-hgrid">${wkGames.map(hgc).join('')}</div><div id="cf-hnone" hidden>${empty('No games match', 'Try another team, conference, or week.')}</div></div>` : '';
  // leaders, with a position filter
  const lcat = L[H.lcat[y]] ? H.lcat[y] : Object.keys(L)[0];
  let leaders = '';
  if (lcat) {
    const grp = x => posGroup((x[3] || '').toUpperCase());
    const ps = ['ALL', ...['QB', 'RB', 'WR', 'TE', 'DL', 'LB', 'DB'].filter(g => L[lcat].top.some(x => grp(x) === g))];
    const pos = ps.includes(H.lpos) ? H.lpos : 'ALL', rows = L[lcat].top.filter(x => pos === 'ALL' || grp(x) === pos).slice(0, 25);
    leaders = fold('leaders', `${y} season leaders`, `<div class="tabs">${Object.entries(L).map(([k, v]) => `<button data-cfhlcat="${k}" class="${k === lcat ? 'on' : ''}">${esc(v.label)}</button>`).join('')}</div>
      <div class="controls">${F.seg('cfhlpos', ps.map(p => [p, p === 'ALL' ? 'All' : p]), pos, 'Position')}</div>
      <div class="scroll"><table><thead><tr><th>#</th><th class="l stk">Player</th><th>Pos</th><th class="l">Team</th><th>${esc(L[lcat].label)}</th></tr></thead><tbody>
      ${rows.map((x, k) => `<tr><td>${k + 1}</td><td class="l stk">${esc(x[0])}</td><td>${esc(x[3] || '')}</td><td class="l">${x[1] ? tl(x[1], x[2]) : esc(x[2] || '')}</td><td><b>${Number(x[4]).toLocaleString()}</b></td></tr>`).join('') || `<tr><td colspan="5" class="mute">No ${esc(pos)} in the top ${L[lcat].top.length}.</td></tr>`}</tbody></table></div>`, 'flush');
  }
  const ap = d.ap.length ? fold('ap', 'Final AP Top 25', `<div class="scroll"><table><thead><tr><th>#</th><th class="l">Team</th><th>W-L</th><th class="l">Conference</th><th>Points for</th><th>Points against</th></tr></thead><tbody>${d.ap.map(r => { const t = T[r[1]]; return `<tr><td>${r[0]}</td><td class="l">${tl(r[1], r[2])}</td><td>${t ? `${t[5]}-${t[6]}` : '–'}</td><td class="l">${t ? esc(t[3]) : ''}</td><td>${t ? t[9] : '–'}</td><td>${t ? t[10] : '–'}</td></tr>`; }).join('')}</tbody></table></div>`, 'flush') : '';
  // standings: one full-width table per conference
  const pct = t => (t[5] / gp(t)).toFixed(3).replace(/^0/, '');
  const standings = fold('standings', 'Standings', confs_.map(cf => { const ts = d.teams.filter(t => t[3] === cf).sort((a, b) => (b[7] - b[8]) - (a[7] - a[8]) || (b[5] - b[6]) - (a[5] - a[6]) || (b[9] - b[10]) - (a[9] - a[10])), ind = /independent/i.test(cf);
    return subFold('c:' + cf, cf, `<div class="scroll"><table class="cf-stand"><thead><tr><th>#</th><th class="l">Team</th><th>Conf</th><th>Overall</th><th>Win %</th><th>Points for</th><th>Points against</th><th>Diff</th><th>Per game</th><th>Allowed per game</th><th>Final AP</th></tr></thead><tbody>
      ${ts.map((t, k) => `<tr class="${t[0] === d.champ ? 'me' : ''}"><td>${k + 1}</td><td class="l">${tl(t[0])}${t[0] === d.champ ? ' 🏆' : ''}</td><td>${ind ? '–' : `${t[7]}-${t[8]}`}</td><td>${t[5]}-${t[6]}</td><td>${pct(t)}</td><td>${t[9]}</td><td>${t[10]}</td><td class="${t[9] - t[10] >= 0 ? 'good' : 'bad'}">${t[9] - t[10] > 0 ? '+' : ''}${t[9] - t[10]}</td><td>${(t[9] / gp(t)).toFixed(1)}</td><td>${(t[10] / gp(t)).toFixed(1)}</td><td>${apOf[t[0]] || '–'}</td></tr>`).join('')}</tbody></table></div>`, ts.length + ' teams'); }).join(''), '', `${confs_.length} conferences`);
  // postseason: full-width tables for the title game, conference title games, and bowls
  const fmtD = s => s ? new Date(s).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : '';
  const ptable = gs => `<div class="scroll"><table><thead><tr><th class="l">Game</th><th class="l">Date</th><th class="l">Winner</th><th>Score</th><th class="l">Loser</th></tr></thead><tbody>${gs.map(x => { const hw_ = x[6] > x[7], W = hw_ ? [x[2], x[4]] : [x[3], x[5]], Lz = hw_ ? [x[3], x[5]] : [x[2], x[4]];
    return `<tr><td class="l">${esc((x[8] || '').replace(/ Game$/, '') || 'Bowl game')}</td><td class="l nw">${esc(fmtD(x[1]))}</td><td class="l"><b>${apOf[W[0]] ? `<span class="rk">${apOf[W[0]]}</span> ` : ''}${tl(...W)}</b></td><td class="nw">${(sc => (d.all || []).some(r => r[9] === x[0]) ? `<a href="#college-history-${y}-g-${x[0]}">${sc}</a>` : sc)(`${Math.max(x[6], x[7])}-${Math.min(x[6], x[7])}`)}</td><td class="l">${apOf[Lz[0]] ? `<span class="rk">${apOf[Lz[0]]}</span> ` : ''}${tl(...Lz)}</td></tr>`; }).join('')}</tbody></table></div>`;
  const post = title.length || confG.length || bowls.length ? fold('post', 'Postseason', [['National championship', title], ['Conference championships', confG], ['Bowl games', bowls]].filter(x => x[1].length).map(([h, gs]) => subFold('p:' + h, h, ptable(gs), gs.length + (gs.length === 1 ? ' game' : ' games'))).join('')) : '';
  const intro = title[0] ? (() => { const x = title[0], hw_ = x[6] > x[7]; return `🏆 ${esc(hw_ ? x[4] : x[5])} won the national title, beating ${esc(hw_ ? x[5] : x[4])} ${Math.max(x[6], x[7])}-${Math.min(x[6], x[7])} in the ${esc((x[8] || 'title game').replace(/ Game$/, ''))}.`; })()
    : ch ? `🏆 ${esc(ch[1])} finished No. 1 in the final AP poll at ${ch[5]}-${ch[6]}.` : '';
  if (H.q || H.conf) requestAnimationFrame(histFilter);
  return `<section class="hero ink"><div class="wrap">
    <a class="crumb" href="#college-history">← All seasons</a>
    <h1>${y} college football season</h1>
    <p>${intro}</p>
    <div class="acts" data-s="margin-top:14px">${prev ? `<a class="btn sm" href="#college-history-${prev}">← ${prev}</a>` : ''}${next ? `<a class="btn sm" href="#college-history-${next}">${next} →</a>` : ''}</div>
    <div class="figs">${(figs.length ? figs : fallback).join('')}</div>
  </div></section>
  <section class="sec"><div class="wrap stack">
    ${weekCard}${leaders}${ap}${standings}${post}
    ${credit()}
  </div></section>`;
}
// Week by week: the team search and conference filter hide games in place, so typing keeps the cursor.
function histFilter() {
  const grid = document.getElementById('cf-hgrid'); if (!grid) return;
  const q = (H.q || '').trim().toLowerCase(); let n = 0;
  for (const g of grid.children) { const on = (!q || g.dataset.k.includes(q)) && (!H.conf || g.dataset.cf.split('|').includes(H.conf)); g.hidden = !on; n += on; }
  document.getElementById('cf-hnone').hidden = !!n;
  const c = document.getElementById('cf-hn'); if (c) c.textContent = q || H.conf ? `${n} of ${grid.children.length}` : '';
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
  rows.forEach((r, i) => { r.rank = i + 1; });
  // name search, like NFL Stats: every match at its real rank; matching players who aren't ranked here get a line saying why
  const nq = x => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]+/g, '').replace(/\s+/g, ' ').trim();
  const sq = nq(cu.lq), hit = p => nq(p[1]).includes(sq), n = rows.length;
  const hits = sq ? rows.filter(r => hit(r.p)) : [], missed = sq ? C.players.players.filter(p => hit(p) && !hits.some(r => r.p === p)).slice(0, 5) : [];
  const alt = missed.length === 1 ? Object.keys(C.players.cats).find(c => c !== cat && missed[0][4][c]) : null;
  rows = sq ? hits : rows.slice(0, 100);
  const show = (c, v) => { const x = c[1](v); return x == null ? '–' : c[2] ? (+x).toFixed(c[2]) : Math.round(x).toLocaleString(); };
  const confSel = `<label class="tfpick"><select id="cf-lconf" aria-label="Conference"><option value="">All FBS</option>${confs().map(c => `<option ${cu.lconf === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>`;
  return `<section class="hero ink"><div class="wrap"><h1>College stats</h1><p>The top 100 FBS players in each category for ${C.meta.season}, regular season and bowls. Click a column to sort, and click it again to flip the order; rates need a minimum number of attempts.</p>${nav('college-leaders')}</div></section>
  <section class="sec"><div class="wrap stack">
    <label class="tfsearch"><span class="vh">Find a player</span><input id="cf-lq" type="search" value="${esc(cu.lq)}" placeholder="Find a player by name" autocomplete="off" aria-describedby="cf-lq-n"></label>
    <div class="tabs">${Object.keys(C.players.cats).map(c => `<button data-cflcat="${c}" class="${c === cat ? 'on' : ''}">${esc(CAT_L[c] || c)}</button>`).join('')}</div>
    <div class="controls">${confSel}${F.seg('cflpos', groups, cu.lpos, 'Position')}</div>
    <div class="card flush scroll"><table><thead><tr><th>#</th><th class="l stk">Player</th><th class="l">Team</th><th>Pos</th>${cols.map(c => `<th aria-sort="${c[4] === sortKey ? (asc ? 'ascending' : 'descending') : 'none'}"><button data-cflsort="${esc(c[4])}" class="${c[4] === sortKey ? 'on' + (asc ? ' up' : '') : ''}" title="Sort by ${esc(c[0])}">${esc(c[0])}</button></th>`).join('')}</tr></thead>
    <tbody>${rows.map(r => `<tr${sq ? ' class="hl"' : ''}><td>${r.rank}</td><td class="l stk"><a href="#college-p-${esc(r.p[0])}">${F.nm(r.p[1])}</a></td><td class="l">${tName(r.p[3])}</td><td>${esc(r.p[2])}</td>${cols.map(c => `<td class="${c[4] === sortKey ? 'b' : ''}">${show(c, r.v)}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${cols.length + 4}" class="mute">${sq ? `No ranked player matches “${esc(cu.lq)}” here.` : 'No players match.'}</td></tr>`}</tbody></table></div>
    ${sq ? `<p class="note" id="cf-lq-n" role="status">${hits.length ? `${hits.length} match${hits.length > 1 ? 'es' : ''} for “${esc(cu.lq)}”, shown at their rank out of ${n}. ` : ''}${missed.map(p => `<a href="#college-p-${esc(p[0])}">${esc(p[1])}</a>`).join(', ')}${missed.length ? ` ${missed.length > 1 ? 'aren’t' : 'isn’t'} ranked in ${esc(CAT_L[cat] || cat)} with these filters (conference, position, or too few attempts for a rate).` : ''}${alt ? ` Try <button class="link" data-cflcat="${alt}">${esc(CAT_L[alt] || alt)}</button>.` : ''} <button class="link" data-cflqclear>Clear search</button></p>` : ''}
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
      // each conference folds from its heading; folded ones stay folded for the visit (the history pages' fumbull.cfHistShut, keyed college-standings:<conference>)
      return `<details class="card stand-card cf-hf" data-hf="${esc(cf)}"${HS.has('college-standings:' + cf) ? '' : ' open'}><summary><h2 class="h3">${esc(cf)}</h2><span class="mute small">${ts.length} team${ts.length > 1 ? 's' : ''}</span></summary><table class="stand"><thead><tr><th>Team</th><th>Conf</th><th>W-L</th><th>Diff</th></tr></thead><tbody>
      ${ts.map(t => `<tr><td>${tName(t.id)}</td><td>${cf === 'FBS Independents' ? '–' : `${t.cw}-${t.cl}`}</td><td>${recTxt(t)}</td><td class="${t.pf - t.pa >= 0 ? 'good' : 'bad'}">${t.pf - t.pa > 0 ? '+' : ''}${t.pf - t.pa}</td></tr>`).join('')}</tbody></table></details>`; }).join('')}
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
    ${gs.map(g => { const [pf, pa, o, on, at] = me(g), L = liveOf(g); const res = g.done ? `<b class="${pf > pa ? 'good' : pf < pa ? 'bad' : 'tie'}">${pf > pa ? 'W' : pf < pa ? 'L' : 'T'}</b> ${pf}-${pa}` : L ? `<span class="live">● ${g.h === id ? L.hp : L.ap}-${g.h === id ? L.ap : L.hp}, ${esc(liveTxt(L))}</span>` : '<span class="mute">–</span>';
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
    <div class="ph"><div class="tmb-big">${tmb(id)}</div><div class="who-t"><h1>${r ? `<span class="rk">No. ${r}</span>` : ''}${esc(t.school)} ${esc(t.mascot)}</h1></div></div>
    <p>${recTxt(t)}${t.conf !== 'FBS Independents' ? `, ${t.cw}-${t.cl} in the ${esc(t.conf)}` : ', FBS independent'}. ${t.pf} points scored, ${t.pa} allowed.</p>
    <div class="acts">${(on => `<button class="btn${on ? '' : ' ghost'}" data-cfmyteam="${on ? 0 : id}" aria-pressed="${on}">${on ? '★ My team' : '☆ Make my team'}</button>`)(myTeam() === id)}</div>
    <div class="figs">${lead('passing', 'YDS', 'Passing yards')}${lead('rushing', 'YDS', 'Rushing yards')}${lead('receiving', 'YDS', 'Receiving yards')}${lead('defensive', 'TOT', 'Tackles')}</div></div></section>
  <section class="sec"><div class="wrap stack">
    ${chart ? `<div class="card"><h2>Points by game</h2>${chart}</div>` : ''}
    <div class="card flush"><h2>Schedule and results</h2>${sched}</div>
    ${tbl ? `<div class="card flush"><h2>Player stats</h2>${tbl}</div>` : ''}
    ${(F.slots.collegeTeam || []).map(f => f(id) || '').join('')}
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
    ${(F.slots.collegePlayer || []).map(f => f(String(id)) || '').join('')}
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
      return `<div class="bk-r${r.w && r.w !== id ? ' lost' : ''}${r.w === id ? ' won' : ''}"><b>${seed}</b><span><a href="#college-t-${id}">${tmb(id)}${esc(t?.school || '?')}</a> <span class="mute small">${t ? recTxt(t) : ''}</span></span><i>${r.sc ? r.sc[id] ?? '' : ''}</i></div>`; };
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
// For the pages in other files (cfbrecruit.js): the loaded data and the shared bits of the college pages.
F.cfb = { C, load, loadPlayers, credit, myTeam, apRank, tName, tmb, confs, inkOn, bestInk, nav: on => nav(on), need: h => need(h) };
const guard = fn => h => C.err ? `<section class="sec"><div class="wrap">${empty('College data isn\'t ready yet', 'The first college data build hasn\'t run. Check back soon.')}</div></section>` : fn(h);
F.pages.push(
  { match: h => h === 'college', nav: 'college', need, view: guard(homeView) },
  { match: h => h === 'college-scores', nav: 'college-scores', need, view: guard(scoresView) },
  { id: 'college-redzone', match: h => h === 'college-redzone', nav: 'college-scores', need, view: guard(redzoneView) },
  { match: h => /^college-g-\d+$/.test(h), nav: 'college-scores', need, view: guard(h => gamePage(+h.slice(10))) },
  { match: h => h === 'college-playoff', nav: 'college-scores', need, view: guard(cfpView) },
  { match: h => h === 'college-teams', nav: 'college-teams', need, view: guard(teamsView) },
  { match: h => h === 'college-history', nav: 'college-history', need, view: guard(historyView) },
  { match: h => /^college-history-\d{4}$/.test(h), nav: 'college-history', need, view: guard(h => historySeason(+h.slice(16))) },
  { match: h => /^college-history-\d{4}-g-\d+$/.test(h), nav: 'college-history', need, view: guard(h => historyGame(+h.slice(16, 20), +h.slice(23))) },
  { match: h => h === 'college-picks', nav: 'college-picks', need, view: guard(picksView) },
  { match: h => h === 'college-compare', nav: 'college-compare', need, view: guard(compareView) },
  { match: h => h === 'college-players', nav: 'college-players', need, view: guard(playersView) },
  { match: h => h === 'college-leaders', nav: 'college-leaders', need, view: guard(leadersView) },
  { match: h => h === 'college-standings', nav: 'college-teams', need, view: guard(standingsView) },
  { match: h => /^college-t-\d+$/.test(h), nav: 'college-teams', need, view: guard(h => teamView(+h.slice(10))) },
  { match: h => h.startsWith('college-p-'), nav: 'college-players', need, view: guard(h => playerView(h.slice(10))) },
);
F.search.push(q => /red ?zone|live/.test(q) ? [{ href: '#college-redzone', l: 'College Red Zone', s: 'Every live college game at once, with the field for any team inside the 20' }] : []);
F.search.push((q) => C.teams ? C.teams.filter(t => t.school.toLowerCase().includes(q) || (t.mascot || '').toLowerCase().includes(q)).slice(0, 4).map(t => ({ href: '#college-t-' + t.id, l: `${t.school} ${t.mascot}`, s: `College · ${t.conf}` })) : []);
document.querySelector('#search')?.addEventListener('focus', () => { load(); });
document.querySelector('#view').addEventListener('click', e => {
  const vs = e.target.closest('a[data-cfvs]'); if (vs) { const [x, y] = vs.dataset.cfvs.split('|'); cu.cm = 'teams'; cu.ta = +x; cu.tb = +y; return; }
  if (e.target.closest('[data-cfmtskip]')) { F.store.set('cfmyteamSkip', true); F.route(true); return; }
  const b = e.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if (d.cfmyteam != null) { setMyTeam(+d.cfmyteam); return; }
  if (d.cfrzshow) { F.store.set('cfrzshow', d.cfrzshow); F.route(true); return; }
  if (d.cfwk) cu.wk = d.cfwk;
  else if (d.cfgq) cu.gq = +d.cfgq;
  else if (d.cflcat) { cu.lcat = d.cflcat; cu.lsort = null; cu.lasc = false; }
  else if (d.cflqclear != null) cu.lq = '';
  else if (d.cflsort) { const cur = cu.lsort || MAIN[cu.lcat]; cu.lasc = d.cflsort === cur ? !cu.lasc : false; cu.lsort = d.cflsort; }
  else if (d.cflpos) cu.lpos = d.cflpos;
  else if (d.cftcat) cu.tcat = d.cftcat;
  else if (d.cfpmore) cu.pn += 100;
  else if (d.cfcm) cu.cm = d.cfcm;
  else if (d.cfpg) cu.cpg = d.cfpg === '1';
  else if (d.cfccat) cu.ccat = d.cfccat;
  else if (d.cfpair) { const [x, y] = d.cfpair.split('|'); if (cu.cm === 'teams') { cu.ta = +x; cu.tb = +y; } else { cu.ca = x; cu.cb = y; } }
  else if (d.cfhwk) H.wk[+location.hash.slice(17)] = d.cfhwk;
  else if (d.cfhlcat) { H.lcat[+location.hash.slice(17)] = d.cfhlcat; H.lpos = 'ALL'; }
  else if (d.cfhlpos) H.lpos = d.cfhlpos;
  else if (d.cffold) { for (const el of document.querySelectorAll('.cf-conf')) d.cffold === 'shut' ? shut.add(el.dataset.cf) : shut.delete(el.dataset.cf); saveShut(); }
  else return;
  F.route(true);
});
document.querySelector('#view').addEventListener('toggle', e => {
  const hf = e.target.dataset?.hf; if (hf) { const k = (location.hash.startsWith('#college-history-') ? location.hash.slice(17) : location.hash.slice(1)) + ':' + hf; e.target.open ? HS.delete(k) : HS.add(k); try { sessionStorage.setItem('fumbull.cfHistShut', JSON.stringify([...HS])); } catch {} return; }
  const el = e.target; if (!el.matches?.('.cf-conf') || !el.dataset.cf || (cu.tq || '').trim()) return; // a search opens cards without changing what you folded
  el.open ? shut.delete(el.dataset.cf) : shut.add(el.dataset.cf); saveShut();
  const all = [...document.querySelectorAll('.cf-conf')].every(x => !x.open), b = document.querySelector('[data-cffold]');
  if (b) { b.dataset.cffold = all ? 'open' : 'shut'; b.textContent = all ? 'Open every conference' : 'Fold every conference'; }
}, true);
let pqT;
document.querySelector('#view').addEventListener('input', e => {
  if (e.target.id === 'cf-tq') { cu.tq = e.target.value; teamFilter(); }
  else if (e.target.id === 'cf-hq') { H.q = e.target.value; histFilter(); }
  else if (e.target.id === 'cf-lq') { cu.lq = e.target.value.slice(0, 60); clearTimeout(pqT); pqT = setTimeout(() => { F.route(true); const box = document.getElementById('cf-lq'); if (box) { box.focus(); box.setSelectionRange(box.value.length, box.value.length); } }, 150); }
  // Player search redraws the list after a short pause, then puts the cursor back where it was.
  else if (e.target.id === 'cf-pq') { cu.pq = e.target.value; cu.pn = 100; clearTimeout(pqT); pqT = setTimeout(() => {
    const at = document.activeElement?.id === 'cf-pq' ? document.activeElement.selectionStart : null; F.route(true);
    const box = document.getElementById('cf-pq'); if (box && at != null) { box.focus(); box.setSelectionRange(at, at); } }, 200); }
});
document.querySelector('#view').addEventListener('change', e => {
  if (e.target.id === 'cfmt-sel') { if (e.target.value) setMyTeam(+e.target.value); return; }
  if (e.target.id === 'cf-conf') cu.conf = e.target.value;
  else if (e.target.id === 'cf-rzconf') cu.rzconf = e.target.value;
  else if (e.target.id === 'cf-lconf') { cu.lconf = e.target.value; cu.pn = 100; }
  else if (/^cf-(c|t)[ab]$/.test(e.target.id)) {
    const v = e.target.value, k = e.target.id.slice(3), hit = k[0] === 'c' ? C.players?.players.find(p => pLabel(p) === v) : C.teams.find(t => t.school === v);
    if (!hit) return; cu[k] = k[0] === 'c' ? hit[0] : hit.id;
  }
  else if (e.target.id === 'cf-pwk') cu.pwk = e.target.value;
  else if (e.target.id === 'cf-hconf') { H.conf = e.target.value; histFilter(); return; }
  else if (e.target.id === 'cf-hy') { location.hash = '#college-history-' + e.target.value; return; }
  else if (e.target.id === 'cf-pteam') { cu.pteam = e.target.value; cu.pn = 100; }
  else if (e.target.id === 'cf-ppos') { cu.lpos = e.target.value; cu.pn = 100; }
  else if (e.target.id === 'cf-psort') { cu.psort = e.target.value; cu.pn = 100; }
  else return;
  F.route(true);
});
}
