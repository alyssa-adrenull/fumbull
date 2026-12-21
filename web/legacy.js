/* League history pages:
   #hof                      Pro Football Hall of Fame: every member by class, position, or team
   #superbowls               every Super Bowl: score, MVP, stadium, and the box score where Fumbull has one
   #franchises, #franchise-<TEAM>   franchise timelines: names over the years, every season back to 1920 with its
                             playoff run, league titles, head coaches since 1999, Hall of Famers, and best seasons
   #leaguehistory            your Sleeper league's past champions, all-time standings, and rivalries
   Data: data/legacy/*.json from scripts/build_legacy.py (hand-compiled facts in scripts/facts/ plus game results
   from FiveThirtyEight and nfldata). The Sleeper history is read from Sleeper's public API in the browser. */
{
const F = window.Fumbull, { esc } = F;
const L = {}, busy = {};
const load = n => busy[n] ||= F.getJSON(`legacy/${n}.json`).then(d => { L[n] = d || {}; F.route(true); });
const need = (...ns) => () => { const miss = ns.filter(n => !L[n]); return miss.length ? Promise.all(miss.map(load)) : null; };
const re = () => F.route(true);
const opt = (v, l, cur) => `<option value="${esc(v)}"${String(cur) === String(v) ? ' selected' : ''}>${esc(l)}</option>`;
const sel = (key, label, opts, cur) => `<label class="small">${label} <select data-lgsel="${key}">${opts.map(([v, l]) => opt(v, l, cur)).join('')}</select></label>`;
const wlt = (w, l, t) => `${w}-${l}${t ? `-${t}` : ''}`;
const pctOf = (w, l, t) => w + l + t ? (w + t / 2) / (w + l + t) : 0;
const pc3 = p => p.toFixed(3).replace(/^0/, '');
const tName = t => t.startsWith('x:') ? t.slice(2) : F.D?.T[t]?.name || t;
const tNick = t => (F.D?.T[t]?.name || t).split(' ').slice(-1)[0];
const frLink = t => t.startsWith('x:') ? esc(t.slice(2)) : `<a href="#franchise-${esc(t)}">${F.tmb(t)}${esc(tName(t))}</a>`;
const TEAMS = () => Object.keys(F.D?.T || {}).sort((a, b) => tName(a).localeCompare(tName(b)));
const teamOpts = all => [['ALL', all], ...TEAMS().map(t => [t, tName(t)])];
const gameHash = (gid, season) => gid ? `#${season < (F.D?.meta?.season || 9999) ? 'hg' : 'g'}-${gid.replace(/_/g, '-')}` : '';
// keeps the cursor in a search box that the page redraw replaced
function refocus(attr, pos) { const el = document.querySelector(`[${attr}]`); if (el) { el.focus(); try { el.setSelectionRange(pos, pos); } catch {} } }

/* ---------- Hall of Fame ---------- */
const POSG = [['QB', 'Quarterbacks', ['QB']], ['RB', 'Running backs', ['RB', 'HB', 'FB']], ['WR', 'Receivers and ends', ['WR', 'TE', 'E', 'KR']], ['OL', 'Offensive line', ['OT', 'T', 'G', 'C']],
  ['DL', 'Defensive line', ['DE', 'DT']], ['LB', 'Linebackers', ['LB']], ['DB', 'Defensive backs', ['CB', 'S']], ['KP', 'Kickers and punters', ['K', 'P']]];
const KIND = { P: 'Player', C: 'Coach', X: 'Contributor' };
const POSN = { QB: 'Quarterback', RB: 'Running back', HB: 'Halfback', FB: 'Fullback', WR: 'Wide receiver', TE: 'Tight end', E: 'End', KR: 'Kick returner', OT: 'Offensive tackle', T: 'Tackle', G: 'Guard', C: 'Center', DE: 'Defensive end', DT: 'Defensive tackle', LB: 'Linebacker', CB: 'Cornerback', S: 'Safety', K: 'Kicker', P: 'Punter' };
const grpOf = m => m[2] === 'C' ? 'Coaches' : m[2] === 'X' ? 'Contributors' : (POSG.find(g => g[2].includes(m[3])) || [0, 'Players'])[1];
const H = { by: 'class', kind: 'ALL', pos: 'ALL', team: 'ALL', dec: 'ALL', q: '' };
const hofName = m => m[5] ? `<a href="#c-${esc(m[5])}">${esc(m[1])}</a>` : esc(m[1]);
const hofRole = m => m[2] === 'P' ? esc(POSN[m[3]] || m[3]) : KIND[m[2]];

function hofView() {
  const all = L.hof.m || [];
  const q = H.q.trim().toLowerCase();
  const list = all.filter(m => (H.kind === 'ALL' || m[2] === H.kind) && (H.pos === 'ALL' || (POSG.find(g => g[0] === H.pos)?.[2] || []).includes(m[3]) && m[2] === 'P')
    && (H.team === 'ALL' || m[4].includes(H.team)) && (H.dec === 'ALL' || Math.floor(m[0] / 10) * 10 === +H.dec) && (!q || m[1].toLowerCase().includes(q)));
  const classes = [...new Set(all.map(m => m[0]))], newest = Math.max(...classes);
  const decs = [...new Set(classes.map(c => Math.floor(c / 10) * 10))].sort((a, b) => b - a);
  const groups = new Map();
  const key = m => H.by === 'class' ? m[0] : H.by === 'pos' ? grpOf(m) : (m[4][0] || 'none');
  const order = H.by === 'class' ? (a, b) => b[0] - a[0] : H.by === 'pos' ? (a, b) => [...POSG.map(g => g[1]), 'Coaches', 'Contributors'].indexOf(a[0]) - [...POSG.map(g => g[1]), 'Coaches', 'Contributors'].indexOf(b[0])
    : (a, b) => (a[0] === 'none') - (b[0] === 'none') || tName(a[0]).localeCompare(tName(b[0]));
  for (const m of list) { const k = key(m); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(m); }
  const title = k => H.by === 'class' ? `Class of ${k}` : H.by === 'pos' ? k : k === 'none' ? 'League-wide contributors' : k.startsWith('x:') ? `${k.slice(2)} (no longer in the league)` : tName(k);
  const row = m => `<tr><td class="l stk">${hofName(m)}</td><td class="l">${hofRole(m)}</td><td class="l">${m[4].map(frLink).join(', ') || '<span class="mute">League-wide</span>'}</td>${H.by === 'class' ? '' : `<td>${m[0]}</td>`}</tr>`;
  const cards = [...groups.entries()].sort(order).map(([k, ms]) => {
    ms.sort((a, b) => H.by === 'class' ? (a[2] !== b[2] ? 'PCX'.indexOf(a[2]) - 'PCX'.indexOf(b[2]) : a[1].localeCompare(b[1])) : b[0] - a[0] || a[1].localeCompare(b[1]));
    return `<div class="card flush scroll"><h2>${esc(title(k))} <span class="mute small">– ${ms.length}</span></h2><table><thead><tr><th class="l stk">Name</th><th class="l">Position or role</th><th class="l">Teams</th>${H.by === 'class' ? '' : '<th>Class</th>'}</tr></thead><tbody>${ms.map(row).join('')}</tbody></table></div>`;
  }).join('');
  const nP = all.filter(m => m[2] === 'P').length, latest = all.filter(m => m[0] === newest);
  const byTeam = {}; for (const m of all) if (m[2] === 'P' && m[4][0] && !m[4][0].startsWith('x:')) byTeam[m[4][0]] = (byTeam[m[4][0]] || 0) + 1;
  const topT = Object.entries(byTeam).sort((a, b) => b[1] - a[1])[0];
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#history">← History</a><h1>Pro Football Hall of Fame</h1>
    <p>All ${all.length} members, from the first class of ${Math.min(...classes)} to the class of ${newest}: ${latest.map(m => esc(m[1])).join(', ').replace(/, ([^,]*)$/, ', and $1')}. Players who played since 1999 link to their career pages.</p>
    <div class="figs"><div class="fig"><b>${all.length}</b><span>Members</span></div><div class="fig"><b>${nP}</b><span>Players</span></div><div class="fig"><b>${all.filter(m => m[2] === 'C').length}</b><span>Coaches</span></div>${topT ? `<div class="fig"><b>${topT[1]}</b><span>Players mostly with the ${esc(tName(topT[0]))}</span><small>the most of any franchise</small></div>` : ''}</div></div></section>
  <section class="sec"><div class="wrap stack">
    <div class="controls"><label class="small">Search <input type="search" data-hofq placeholder="Any name" value="${esc(H.q)}" autocomplete="off"></label>
      ${sel('hby', 'Group by', [['class', 'Class'], ['pos', 'Position'], ['team', 'Main team']], H.by)}
      ${F.seg('hofkind', [['ALL', 'Everyone'], ['P', 'Players'], ['C', 'Coaches'], ['X', 'Contributors']], H.kind, 'Who')}
      ${sel('hpos', 'Position', [['ALL', 'Any position'], ...POSG.map(g => [g[0], g[1]])], H.pos)}
      ${sel('hteam', 'Team', teamOpts('Any team'), H.team)}
      ${sel('hdec', 'Class', [['ALL', 'Any year'], ...decs.map(d => [d, `${d}s`])], H.dec)}</div>
    ${cards || F.empty('Nobody matches', 'Try another name, team, or position.')}
    <p class="note">Teams are listed by today's franchise (the Colts include Baltimore, the Titans the Houston Oilers), main team first. Classes are the year of enshrinement. Compiled by Fumbull from the Hall's published classes; Fumbull isn't connected with the Pro Football Hall of Fame.</p>
  </div></section>`;
}

/* ---------- Super Bowls ---------- */
const SBS = { team: 'ALL', sort: 'new' };
const dLong = d => d ? new Date(d + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '';
const mvpTxt = s => (s.mvp || []).map(m => `${m[3] ? `<a href="#c-${esc(m[3])}">${esc(m[0])}</a>` : esc(m[0])} <span class="mute small">${esc(m[1])}</span>`).join(' and ');
function sbView() {
  const all = L.superbowls.sb || [], played = all.filter(s => s.w);
  let rows = played.filter(s => SBS.team === 'ALL' || s.w === SBS.team || s.l === SBS.team);
  const k = { new: s => -s.season, old: s => s.season, margin: s => -(s.ws - s.ls), pts: s => -(s.ws + s.ls), close: s => s.ws - s.ls }[SBS.sort];
  rows = rows.slice().sort((a, b) => k(a) - k(b) || b.season - a.season);
  const next = all.find(s => !s.w);
  const tally = {};
  for (const s of played) { (tally[s.w] ||= { w: 0, l: 0, last: 0 }).w++; tally[s.w].last = Math.max(tally[s.w].last, s.season); (tally[s.l] ||= { w: 0, l: 0, last: 0 }).l++; }
  const never = TEAMS().filter(t => !tally[t]);
  const mvps = {}; for (const s of played) for (const m of s.mvp || []) mvps[m[0]] = (mvps[m[0]] || 0) + 1;
  const topM = Object.entries(mvps).sort((a, b) => b[1] - a[1])[0];
  const topW = Object.entries(tally).sort((a, b) => b[1].w - a[1].w || a[1].l - b[1].l);
  const most = topW.filter(([, x]) => x.w === topW[0][1].w).map(([t]) => tNick(t));
  const big = played.slice().sort((a, b) => (b.ws - b.ls) - (a.ws - a.ls))[0];
  const sc = s => `<b>${s.ws}-${s.ls}</b>`;
  const box = s => s.gid ? `<a href="${gameHash(s.gid, s.season)}">Box score</a>` : `<a href="#rivalry-${esc(s.w)}-${esc(s.l)}">Series</a>`;
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#history">← History</a><h1>Super Bowl history</h1>
    <p>Every Super Bowl from I to ${esc(played.at(-1)?.n || '')}: who won, the score, the MVP, and where it was played. Games since the 1999 season open with the full box score.</p>
    <div class="figs"><div class="fig"><b>${played.length}</b><span>Super Bowls played</span></div><div class="fig"><b>${topW[0][1].w}</b><span>Most wins</span><small>${esc(most.join(' and '))}</small></div>
      ${topM ? `<div class="fig"><b>${topM[1]}</b><span>Most MVPs</span><small>${esc(topM[0])}</small></div>` : ''}${big ? `<div class="fig"><b>${big.ws - big.ls}</b><span>Biggest win</span><small>${esc(big.n)}: ${esc(tNick(big.w))} ${big.ws}-${big.ls}</small></div>` : ''}</div></div></section>
  <section class="sec"><div class="wrap stack">
    <div class="controls">${sel('sbteam', 'Team', teamOpts('Every team'), SBS.team)}${sel('sbsort', 'Sort by', [['new', 'Newest first'], ['old', 'Oldest first'], ['margin', 'Biggest margin'], ['close', 'Closest'], ['pts', 'Most points']], SBS.sort)}</div>
    ${next ? `<div class="card"><h2>Next: Super Bowl ${esc(next.n)}</h2><p>The ${next.season} season's Super Bowl, at ${esc(next.stadium)} in ${esc(next.city)}.${SBS.team !== 'ALL' ? '' : ' <a href="#playoffs">Playoff odds and simulator</a>'}</p></div>` : ''}
    <div class="card flush scroll"><h2>${SBS.team === 'ALL' ? 'Every Super Bowl' : `Super Bowls with the ${esc(tName(SBS.team))}`}</h2>
      ${rows.length ? `<table><thead><tr><th class="l stk">Game</th><th class="l">Played</th><th class="l">Winner</th><th>Score</th><th class="l">Loser</th><th class="l">MVP</th><th class="l">Stadium</th><th class="l"></th></tr></thead><tbody>
      ${rows.map(s => `<tr${SBS.team !== 'ALL' ? ` class="${s.w === SBS.team ? 'me' : ''}"` : ''}><td class="l stk"><b>${esc(s.n)}</b> <span class="mute small">${s.season} season</span></td><td class="l nw">${esc(dLong(s.date))}</td><td class="l"><a href="#franchise-${esc(s.w)}">${F.tmb(s.w)}${esc(s.wn)}</a></td><td>${sc(s)}</td><td class="l"><a href="#franchise-${esc(s.l)}">${F.tmb(s.l)}${esc(s.ln)}</a></td><td class="l">${mvpTxt(s)}</td><td class="l small">${esc(s.stadium)}, ${esc(s.city)}</td><td class="l">${box(s)}</td></tr>`).join('')}</tbody></table>`
      : `<p class="mute">The ${esc(tName(SBS.team))} haven't played in a Super Bowl yet.</p>`}</div>
    <div class="card flush scroll"><h2>Super Bowls by franchise</h2><table><thead><tr><th class="l stk">Team</th><th>Won</th><th>Lost</th><th>Played</th><th>Last win</th></tr></thead><tbody>
      ${topW.filter(([t]) => !t.startsWith('x:')).map(([t, x]) => `<tr><td class="l stk"><a href="#franchise-${esc(t)}">${F.tmb(t)}${esc(tName(t))}</a></td><td><b>${x.w}</b></td><td>${x.l}</td><td>${x.w + x.l}</td><td>${x.last || '–'}</td></tr>`).join('')}</tbody></table>
      ${never.length ? `<p class="note">Never played in one: ${never.map(t => `<a href="#franchise-${esc(t)}">${F.tmb(t)}${esc(tName(t))}</a>`).join(', ').replace(/, ([^,]*)$/, ', and $1')}.</p>` : ''}</div>
    <p class="note">Team names are as they were that season; the links go to each franchise's timeline. Scores from FiveThirtyEight's NFL game file (to the 1998 season) and nfldata (1999 on). MVPs, stadiums, and cities compiled by Fumbull. Fumbull isn't connected with the NFL. "Series" links open the all-time series between the two teams.</p>
  </div></section>`;
}

/* ---------- franchise timelines ---------- */
const FIN = { SB: ['Won the Super Bowl', 'good'], SBL: ['Lost the Super Bowl', ''], CH: ['League champions', 'good'], CHL: ['Lost the title game', ''], CON: ['Lost the conference title game', ''], DIV: ['Lost in the divisional round', ''], WC: ['Lost in the wild card round', ''], PO: ['Lost in the playoffs', ''] };
const finTxt = r => { if (r[9] === 'CH') return `${r[1]} champions`; if (r[9] === 'CHL') return `Lost the ${r[1]} title game`; return FIN[r[9]]?.[0] || ''; };
const FS = { sort: 'name' };
function frSum(d, cur) {
  const done = d.s.filter(r => r[0] < cur || r[9]);
  const a = done.reduce((x, r) => { x.w += r[2]; x.l += r[3]; x.t += r[4]; x.pw += r[7]; x.pl += r[8]; x.po += r[7] + r[8] > 0; x.sb += r[9] === 'SB'; x.sbl += r[9] === 'SBL'; return x; }, { w: 0, l: 0, t: 0, pw: 0, pl: 0, po: 0, sb: 0, sbl: 0 });
  // a season counts once: the 1966-69 NFL and AFL champions who also won the Super Bowl have one title that season
  const ts = new Set([...d.titles.map(x => x[0]), ...d.s.filter(r => r[9] === 'SB').map(r => r[0])]);
  a.titles = ts.size; a.first = d.s[0]?.[0]; a.lastPo = [...d.s].reverse().find(r => r[7] + r[8] > 0)?.[0];
  a.lastTitle = ts.size ? Math.max(...ts) : null;
  return a;
}
function franchisesView() {
  const T = L.franchises.t || {}, cur = L.franchises.season;
  const rows = Object.entries(T).map(([t, d]) => ({ t, d, a: frSum(d, cur) }));
  const k = { name: r => tName(r.t), titles: r => -(r.a.titles * 100 + r.a.sb), sb: r => -(r.a.sb * 100 + r.a.sbl), pct: r => -pctOf(r.a.w, r.a.l, r.a.t), po: r => -r.a.po, old: r => r.a.first }[FS.sort];
  rows.sort((x, y) => { const a = k(x), b = k(y); return typeof a === 'string' ? a.localeCompare(b) : a - b || tName(x.t).localeCompare(tName(y.t)); });
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#history">← History</a><h1>Franchise timelines</h1>
    <p>Every NFL franchise from its first season: the names it played under, every season's record and playoff run, league titles and Super Bowls, head coaches, Hall of Famers, and its best seasons. Pick a team.</p></div></section>
  <section class="sec"><div class="wrap stack">
    <div class="controls">${sel('frsort', 'Sort by', [['name', 'Name'], ['titles', 'Most league titles'], ['sb', 'Most Super Bowl wins'], ['pct', 'Best all-time record'], ['po', 'Most playoff trips'], ['old', 'Oldest']], FS.sort)}</div>
    <div class="sg-grid">${rows.map(({ t, d, a }) => `<a class="sg-card" href="#franchise-${esc(t)}"><b>${F.tmb(t)}${esc(tName(t))}</b><small class="mute">Since ${a.first}${d.eras.length > 1 ? `, first as the ${esc(d.eras[0][1])}` : ''}</small>
      <span class="sg-tags">${a.titles ? `<i>🏆 ${a.titles} league title${a.titles > 1 ? 's' : ''}</i>` : ''}${a.sb ? `<i>${a.sb} Super Bowl win${a.sb > 1 ? 's' : ''}</i>` : ''}<i>${a.po} playoff trip${a.po === 1 ? '' : 's'}</i></span>
      <small>${wlt(a.w, a.l, a.t)} all time · ${pc3(pctOf(a.w, a.l, a.t))}${a.lastTitle ? ` · last title ${a.lastTitle}` : ''}</small></a>`).join('')}</div>
    <p class="note">Records are regular season. League titles count NFL, AFL, and AAFC championships before the Super Bowl and Super Bowl wins, one per season (the 1966 to 1969 champions who also won the Super Bowl count once). Records before 1999 from FiveThirtyEight's NFL game file; from 1999, nfldata.</p>
  </div></section>`;
}
function franchiseView(t) {
  const d = L.franchises.t?.[t]; if (!d) return F.notFound();
  const cur = L.franchises.season, a = frSum(d, cur), from = L.franchises.coachFrom || 1999;
  const sbs = (L.superbowls?.sb || []).filter(s => s.w === t || s.l === t);
  const maxG = r => r[2] + r[3] + r[4];
  // decade cards
  const decs = {}; for (const r of d.s) (decs[Math.floor(r[0] / 10) * 10] ||= []).push(r);
  const hofBy = {}; for (const h of d.hof) (hofBy[h[1]] ||= []).push(h);
  const eraStart = new Map(d.eras.slice(1).map(([y, n]) => [y, n]));
  const seasonRow = r => {
    const p = pctOf(r[2], r[3], r[4]), live = r[0] === cur && !r[9];
    const [ft, fc] = FIN[r[9]] || ['', ''];
    return `<tr${r[9] === 'SB' || r[9] === 'CH' ? ' class="me"' : ''}><td class="l stk">${r[0] >= 1999 ? `<a href="${r[0] < cur ? `#s-${r[0]}` : '#standings'}">${r[0]}</a>` : r[0]}${r[1] !== 'NFL' ? ` <span class="pill">${r[1]}</span>` : ''}</td>
      <td class="l nw"><b>${wlt(r[2], r[3], r[4])}</b>${live ? ' <span class="mute small">so far</span>' : ''}</td>
      <td class="l"><span class="lg-bar" aria-hidden="true"><i data-s="width:${Math.round(p * 100)}%"></i></span></td>
      <td>${r[5] - r[6] > 0 ? '+' : ''}${r[5] - r[6]}</td>
      <td class="l">${r[9] ? `<span class="${fc}">${esc(finTxt(r) || ft)}</span>${r[7] + r[8] ? ` <span class="mute small">${r[7]}-${r[8]}</span>` : ''}` : r[7] + r[8] ? `<span class="mute small">Playoffs ${r[7]}-${r[8]}</span>` : ''}</td>
      <td class="l small">${r[10].map(c => `<a href="#coach-${F.slug(c)}">${esc(c)}</a>`).join(', ')}${eraStart.has(r[0]) ? `<span class="mute">${r[10].length ? ' · ' : ''}now the ${esc(eraStart.get(r[0]))}</span>` : ''}${hofBy[r[0]] ? ` <span class="mute">· into the Hall of Fame: ${hofBy[r[0]].map(h => esc(h[0])).join(', ')}</span>` : ''}</td></tr>`;
  };
  const decCards = Object.keys(decs).sort((x, y) => y - x).map(dk => {
    const rs = decs[dk].slice().sort((x, y) => y[0] - x[0]);
    const tot = decs[dk].reduce((x, r) => [x[0] + r[2], x[1] + r[3], x[2] + r[4]], [0, 0, 0]);
    return `<div class="card flush scroll" data-jnsec><div class="head"><h2 data-jnh>The ${dk}s</h2><span class="mute small">${wlt(...tot)} · ${decs[dk].filter(r => r[7] + r[8]).length} playoff trip${decs[dk].filter(r => r[7] + r[8]).length === 1 ? '' : 's'}</span></div>
      <table class="lg-tl"><thead><tr><th class="l stk">Season</th><th class="l">Record</th><th class="l">Win rate</th><th>Point diff</th><th class="l">How it ended</th><th class="l">${+dk + 9 >= from ? 'Head coach' : 'Notes'}</th></tr></thead><tbody>${rs.map(seasonRow).join('')}</tbody></table></div>`;
  }).join('');
  const best = d.s.filter(r => maxG(r) >= 9 && (r[0] < cur || r[9])).sort((x, y) => pctOf(y[2], y[3], y[4]) - pctOf(x[2], x[3], x[4]) || (y[5] - y[6]) / maxG(y) - (x[5] - x[6]) / maxG(x)).slice(0, 8);
  const runs = d.s.filter(r => r[7] + r[8] > 0 || r[9] === 'CH').sort((x, y) => y[0] - x[0]);
  const coaches = {}; for (const r of d.s) for (const c of r[10]) { const x = coaches[c] ||= { f: r[0], l: r[0], w: 0, l2: 0, t: 0, pw: 0, pl: 0, sb: 0 }; x.f = Math.min(x.f, r[0]); x.l = Math.max(x.l, r[0]); if (r[10].length === 1) { x.w += r[2]; x.l2 += r[3]; x.t += r[4]; x.pw += r[7]; x.pl += r[8]; x.sb += r[9] === 'SB'; } }
  const coachRows = Object.entries(coaches).sort((x, y) => y[1].l - x[1].l || y[1].f - x[1].f);
  const hofCoaches = d.hof.filter(h => h[2] === 'C');
  const eras = d.eras.map(([y, n], i) => `<li><b>${y}${d.eras[i + 1] ? `–${d.eras[i + 1][0] - 1}` : ' on'}</b>: ${esc(n)}</li>`).join('');
  const tby = {};
  for (const x of d.titles) (tby[x[0]] ||= []).push(`${x[1]} champions`);
  for (const r of d.s) if (r[9] === 'SB') (tby[r[0]] ||= []).push(`won Super Bowl ${esc((L.superbowls?.sb || []).find(s => s.season === r[0])?.n || '')}`);
  const titles = Object.entries(tby).map(([y, x]) => [+y, x.join(', ').replace(/^./, c => c.toUpperCase())]).sort((x, y) => y[0] - x[0]);
  const last = d.s.at(-1);
  return `<section class="hero"><div class="wrap"><a class="crumb" href="#franchises">← Franchise timelines</a>
    <div class="ph"><div class="tmb-big">${F.tmb(t)}</div><div class="who-t"><h1>${esc(tName(t))}</h1><div class="facts"><span>Since ${a.first}</span>${d.eras.length > 1 ? `<span>First as the ${esc(d.eras[0][1])}</span>` : ''}${last ? `<span>${last[0]}: ${wlt(last[2], last[3], last[4])}${last[0] === cur && !last[9] ? ' so far' : ''}</span>` : ''}</div></div>
      <div class="acts"><a class="btn" href="#t-${esc(t)}">Team page</a><a class="btn" href="#hof?t=${esc(t)}">Hall of Famers</a><a class="btn" href="#superbowls?t=${esc(t)}">Super Bowls</a></div></div>
    <div class="figs"><div class="fig"><b>${wlt(a.w, a.l, a.t)}</b><span>All-time record</span><small>${pc3(pctOf(a.w, a.l, a.t))}, regular season</small></div>
      <div class="fig"><b>${a.po}</b><span>Playoff trips</span><small>${wlt(a.pw, a.pl, 0)} in playoff games${a.lastPo ? `, last in ${a.lastPo}` : ''}</small></div>
      <div class="fig"><b>${a.titles}</b><span>League titles</span><small>${a.lastTitle ? `last in ${a.lastTitle}` : 'none yet'}</small></div>
      <div class="fig"><b>${a.sb}-${a.sbl}</b><span>In Super Bowls</span><small>${a.sb + a.sbl ? `${a.sb + a.sbl} trip${a.sb + a.sbl > 1 ? 's' : ''}` : 'never played in one'}</small></div>
      <div class="fig"><b>${d.hof.length}</b><span>Hall of Famers</span><small>who spent time here</small></div></div></div></section>
  <section class="sec"><div class="wrap stack">
    <div class="grid2"><div class="card"><h2>Names over the years</h2><ul class="sg-q">${eras}</ul></div>
      <div class="card"><h2>Titles</h2>${titles.length ? `<ul class="sg-q">${titles.map(([y, x]) => `<li><b>${y}</b>: ${x}</li>`).join('')}</ul>` : '<p class="mute">No league titles yet.</p>'}
      ${sbs.length ? `<h3 class="mt">Super Bowls</h3><ul class="sg-q">${sbs.slice().reverse().map(s => `<li><b>${esc(s.n)}</b> (${s.season}): ${s.w === t ? 'beat' : 'lost to'} the ${esc(s.w === t ? s.ln : s.wn)} ${s.ws}-${s.ls}${s.gid ? ` · <a href="${gameHash(s.gid, s.season)}">box score</a>` : ''}</li>`).join('')}</ul>` : ''}</div></div>
    <div class="grid2"><div class="card flush scroll"><h2>Best seasons</h2><table><thead><tr><th class="l stk">Season</th><th class="l">Record</th><th>Point diff</th><th class="l">How it ended</th></tr></thead><tbody>${best.map(r => `<tr><td class="l stk">${r[0]}</td><td class="l"><b>${wlt(r[2], r[3], r[4])}</b></td><td>${r[5] - r[6] > 0 ? '+' : ''}${r[5] - r[6]}</td><td class="l small">${esc(finTxt(r)) || '<span class="mute">Missed the playoffs</span>'}</td></tr>`).join('')}</tbody></table><p class="note">Seasons of 9 or more games, by win rate, then points per game.</p></div>
      <div class="card flush scroll"><h2>Playoff runs</h2>${runs.length ? `<table><thead><tr><th class="l stk">Season</th><th>Playoff record</th><th class="l">How it ended</th></tr></thead><tbody>${runs.map(r => `<tr${r[9] === 'SB' || r[9] === 'CH' ? ' class="me"' : ''}><td class="l stk">${r[0]}</td><td>${r[7]}-${r[8]}</td><td class="l small">${esc(finTxt(r))}</td></tr>`).join('')}</tbody></table>` : '<p class="mute">No playoff games yet.</p>'}</div></div>
    <div class="grid2"><div class="card flush scroll"><h2>Head coaches since ${from}</h2>${coachRows.length ? `<table><thead><tr><th class="l stk">Coach</th><th class="l">Seasons</th><th>Record</th><th>Playoffs</th></tr></thead><tbody>${coachRows.map(([n, x]) => `<tr><td class="l stk"><a href="#coach-${F.slug(n)}">${esc(n)}</a></td><td class="l">${x.f === x.l ? x.f : `${x.f}–${x.l}`}</td><td>${x.w + x.l2 + x.t ? wlt(x.w, x.l2, x.t) : '–'}</td><td>${x.pw + x.pl ? `${x.pw}-${x.pl}` : '–'}${x.sb ? ` 🏆${x.sb > 1 ? '×' + x.sb : ''}` : ''}</td></tr>`).join('')}</tbody></table>` : ''}
      <p class="note">Coaching records start in ${from}; seasons with an interim coach count for neither coach here (see the coach pages).${hofCoaches.length ? ` Hall of Fame coaches who worked here: ${hofCoaches.map(h => esc(h[0])).join(', ')}.` : ''}</p></div>
      <div class="card flush scroll"><h2>Hall of Famers</h2>${d.hof.length ? `<table><thead><tr><th class="l stk">Name</th><th class="l">Position or role</th><th>Class</th></tr></thead><tbody>${d.hof.slice().sort((x, y) => y[1] - x[1]).map(h => `<tr><td class="l stk">${h[4] ? `<a href="#c-${esc(h[4])}">${esc(h[0])}</a>` : esc(h[0])}</td><td class="l">${h[2] === 'P' ? esc(POSN[h[3]] || h[3]) : KIND[h[2]]}</td><td>${h[1]}</td></tr>`).join('')}</tbody></table>` : '<p class="mute">No Hall of Famers yet.</p>'}</div></div>
    ${decCards}
    <p class="note">Regular-season records; playoff records in the result column. Seasons before 1999 from FiveThirtyEight's NFL game file (CC BY 4.0), 1999 on from nfldata. AFL and AAFC seasons are marked. Before 1933 the champion was the team with the best record. Franchise names, titles, and Hall of Famers compiled by Fumbull.</p>
  </div></section>`;
}

/* ---------- Sleeper league history ---------- */
const API = 'https://api.sleeper.app/v1';
const SH = { busy: false, err: '', data: null, lid: null, sort: 'w', who: 'mine' };
const CKEY = 'leaguehist';
const sget = path => fetch(API + path).then(r => { if (!r.ok) throw new Error(`Sleeper answered ${r.status}`); return r.json(); });
async function shLoad(force) {
  const SL = F.SL; if (!SL || SH.busy) return;
  SH.busy = true; SH.err = ''; re();
  try {
    const cache = (force ? null : F.store.get(CKEY, null)) || {};
    const done = cache.lid === SL.lid ? cache.seasons || [] : [];
    const seasons = [];
    let id = SL.lid, guard = 0;
    while (id && id !== '0' && guard++ < 25) {
      const old = done.find(s => s.lid === id && s.status === 'complete');
      if (old) { seasons.push(old); id = old.prev; continue; }
      const lg = await sget(`/league/${id}`);
      if (!lg) break;
      const [users, rosters, wb] = await Promise.all([sget(`/league/${id}/users`), sget(`/league/${id}/rosters`), sget(`/league/${id}/winners_bracket`).catch(() => [])]);
      const last = (lg.settings?.playoff_week_start || 15) - 1;
      let upto = last;
      if (lg.status !== 'complete') { const st = await sget('/state/nfl').catch(() => null); upto = Math.min(last, Math.max(0, (st?.season === lg.season ? (st.week || 1) - 1 : last))); }
      const weeks = [];
      for (let w = 1; w <= upto; w++) weeks.push(sget(`/league/${id}/matchups/${w}`).then(m => [w, m || []]).catch(() => [w, []]));
      const mus = await Promise.all(weeks);
      const games = [];
      for (const [w, m] of mus) {
        const byM = {}; for (const x of m) if (x.matchup_id != null) (byM[x.matchup_id] ||= []).push(x);
        for (const pair of Object.values(byM)) if (pair.length === 2 && (pair[0].points || pair[1].points)) games.push([w, pair[0].roster_id, pair[1].roster_id, +(pair[0].points || 0).toFixed(2), +(pair[1].points || 0).toFixed(2)]);
      }
      const final = (wb || []).find(x => x.p === 1);
      const inPo = new Set((wb || []).flatMap(x => [x.t1, x.t2]).filter(x => typeof x === 'number'));
      seasons.push({ lid: id, prev: lg.previous_league_id, season: lg.season, name: lg.name, status: lg.status,
        users: Object.fromEntries((users || []).map(u => [u.user_id, u.metadata?.team_name || u.display_name || u.username || 'Manager'])),
        rosters: (rosters || []).map(r => { const s = r.settings || {}; return { rid: r.roster_id, own: r.owner_id, w: s.wins || 0, l: s.losses || 0, t: s.ties || 0, pf: (s.fpts || 0) + (s.fpts_decimal || 0) / 100, pa: (s.fpts_against || 0) + (s.fpts_against_decimal || 0) / 100, po: inPo.has(r.roster_id) }; }),
        champ: final?.w ?? null, second: final?.l ?? null, games });
      id = lg.previous_league_id;
    }
    seasons.sort((x, y) => x.season - y.season);
    SH.data = seasons; SH.lid = SL.lid;
    F.store.set(CKEY, { lid: SL.lid, seasons: seasons.filter(s => s.status === 'complete') });
  } catch (e) { SH.err = e.message === 'Failed to fetch' ? 'Couldn\'t reach Sleeper. Check your connection and try again.' : e.message; }
  SH.busy = false; re();
}
function shStats(S) {
  const latest = {}; for (const s of S) for (const [u, n] of Object.entries(s.users)) latest[u] = n;
  const who = (s, rid) => { const r = s.rosters.find(x => x.rid === rid); return r?.own || `r${rid}`; };
  const name = u => latest[u] || (u.startsWith('r') ? `Team ${u.slice(1)}` : 'Former manager');
  const O = {}, H2 = {};
  const o = u => O[u] ||= { u, yrs: 0, w: 0, l: 0, t: 0, pf: 0, pa: 0, po: 0, ch: 0, ru: 0, best: null };
  for (const s of S) {
    for (const r of s.rosters) { const x = o(r.own || `r${r.rid}`); x.yrs++; x.w += r.w; x.l += r.l; x.t += r.t; x.pf += r.pf; x.pa += r.pa; x.po += r.po; }
    if (s.champ != null) o(who(s, s.champ)).ch++;
    if (s.second != null) o(who(s, s.second)).ru++;
    for (const [, a, b, pa, pb] of s.games) {
      const ua = who(s, a), ub = who(s, b), k = [ua, ub].sort().join('|'), flip = k.split('|')[0] !== ua;
      const h = H2[k] ||= { a: k.split('|')[0], b: k.split('|')[1], aw: 0, bw: 0, t: 0, n: 0, pa: 0, pb: 0, close: null };
      const [xa, xb] = flip ? [pb, pa] : [pa, pb];
      h.n++; h.pa += xa; h.pb += xb; if (xa > xb) h.aw++; else if (xb > xa) h.bw++; else h.t++;
      const m = Math.abs(xa - xb); if (!h.close || m < h.close[0]) h.close = [m, s.season];
    }
  }
  return { O, H2, name };
}
function shView() {
  const SL = F.SL;
  const hero = sub => `<section class="hero ink"><div class="wrap"><a class="crumb" href="#fantasy">← Fantasy</a><h1>${SL ? esc(SL.lname) + ': league history' : 'Sleeper league history'}</h1><p>${sub}</p></div></section>`;
  if (!SL) return `${hero('Past champions, all-time standings, and rivalries for your Sleeper league, back to its first season on Sleeper.')}<section class="sec"><div class="wrap"><div class="card"><h2>Connect your Sleeper league first</h2><p>Open the Fantasy page's Sleeper league tab, enter your Sleeper username, and pick your league. Then come back here.</p><p><a class="btn" href="#fantasy">Go to Fantasy</a></p></div></div></section>`;
  if (SH.lid !== SL.lid) { SH.data = null; SH.lid = SL.lid; }
  if (!SH.data && !SH.busy && !SH.err) setTimeout(() => shLoad(false));
  if (!SH.data) return `${hero('Reading every past season of your league from Sleeper. A first visit takes a few seconds; finished seasons are kept in this browser after that.')}<section class="sec"><div class="wrap"><div class="card">${SH.err ? `<p class="bad">${esc(SH.err)}</p><button class="btn" data-shload="1">Try again</button>` : F.loadingHTML('Loading your league history from Sleeper…')}</div></div></section>`;
  const S = SH.data, { O, H2, name } = shStats(S), me = SL.uid;
  const fin = S.filter(s => s.champ != null);
  const own = (s, rid) => s.rosters.find(r => r.rid === rid)?.own || `r${rid}`;
  const tag = u => u === me ? ' <span class="pill">You</span>' : '';
  const champRows = S.slice().reverse().map(s => {
    const c = s.champ != null ? s.rosters.find(r => r.rid === s.champ) : null, r2 = s.second != null ? own(s, s.second) : null;
    return `<tr${c && c.own === me ? ' class="me"' : ''}><td class="l stk"><b>${esc(s.season)}</b></td><td class="l">${c ? `🏆 ${esc(name(c.own || 'r' + c.rid))}${tag(c.own)}` : `<span class="mute">${s.status === 'complete' ? 'No final on record' : 'In progress'}</span>`}</td><td class="l">${r2 ? esc(name(r2)) + tag(r2) : '–'}</td><td>${c ? wlt(c.w, c.l, c.t) : '–'}</td><td>${c ? F.f1(c.pf) : '–'}</td></tr>`;
  }).join('');
  const k = { w: x => -(x.w + x.t / 2), pct: x => -pctOf(x.w, x.l, x.t), pf: x => -x.pf, ch: x => -(x.ch * 1000 + x.ru * 10 + x.w), po: x => -x.po }[SH.sort];
  const stand = Object.values(O).sort((a, b) => k(a) - k(b));
  const bestS = S.flatMap(s => s.rosters.map(r => ({ s, r }))).filter(x => x.r.w + x.r.l + x.r.t).sort((a, b) => pctOf(b.r.w, b.r.l, b.r.t) - pctOf(a.r.w, a.r.l, a.r.t) || b.r.pf - a.r.pf).slice(0, 10);
  let rv = Object.values(H2).filter(h => h.n >= 2);
  if (SH.who === 'mine') rv = rv.filter(h => h.a === me || h.b === me);
  rv.sort((a, b) => b.n - a.n || Math.abs(a.aw - a.bw) - Math.abs(b.aw - b.bw)).splice(25);
  const rvRow = h => { const [x, y, xw, yw, xp, yp] = SH.who === 'mine' && h.b === me ? [h.b, h.a, h.bw, h.aw, h.pb, h.pa] : [h.a, h.b, h.aw, h.bw, h.pa, h.pb];
    return `<tr><td class="l stk">${esc(name(x))}${tag(x)}</td><td class="l">${esc(name(y))}${tag(y)}</td><td><b>${wlt(xw, yw, h.t)}</b></td><td>${h.n}</td><td>${F.f1((xp - yp) / h.n)}</td><td>${h.close ? `${F.f1(h.close[0])} <span class="mute small">(${esc(h.close[1])})</span>` : '–'}</td></tr>`; };
  const nS = S.length, first = S[0]?.season;
  const most = Object.values(O).sort((a, b) => b.ch - a.ch)[0];
  return `${hero(`${nS} season${nS === 1 ? '' : 's'} on Sleeper since ${esc(first)}: every champion, the all-time standings, the best single seasons, and the rivalries. ${SH.busy ? 'Refreshing…' : `<button class="linkbtn" data-shload="1">Refresh from Sleeper</button>`}`)}
  <section class="sec"><div class="wrap stack">
    <div class="controls">${sel('shsort', 'Sort standings by', [['w', 'Most wins'], ['pct', 'Win rate'], ['pf', 'Most points'], ['ch', 'Most titles'], ['po', 'Most playoff trips']], SH.sort)}${F.seg('shwho', [['mine', 'Mine'], ['all', 'Everyone']], SH.who, 'Rivalries')}</div>
    ${SH.err ? `<p class="bad">${esc(SH.err)}</p>` : ''}
    <div class="figs"><div class="fig"><b>${nS}</b><span>Seasons</span></div><div class="fig"><b>${fin.length}</b><span>Champions crowned</span></div>${most?.ch ? `<div class="fig"><b>${most.ch}</b><span>Most titles</span><small>${esc(name(most.u))}</small></div>` : ''}${O[me] ? `<div class="fig"><b>${O[me].ch}</b><span>Your titles</span><small>${wlt(O[me].w, O[me].l, O[me].t)} all time</small></div>` : ''}</div>
    <div class="card flush scroll"><h2>Champions</h2><table><thead><tr><th class="l stk">Season</th><th class="l">Champion</th><th class="l">Runner-up</th><th>Champion's record</th><th>Points for</th></tr></thead><tbody>${champRows}</tbody></table></div>
    <div class="card flush scroll"><h2>All-time standings</h2><table><thead><tr><th class="l stk">Manager</th><th>Seasons</th><th>Record</th><th>Win %</th><th>Points for</th><th>Points against</th><th>Playoff trips</th><th>Titles</th><th>Runner-up</th></tr></thead><tbody>
      ${stand.map(x => `<tr${x.u === me ? ' class="me"' : ''}><td class="l stk">${esc(name(x.u))}${tag(x.u)}</td><td>${x.yrs}</td><td><b>${wlt(x.w, x.l, x.t)}</b></td><td>${pc3(pctOf(x.w, x.l, x.t))}</td><td>${Math.round(x.pf).toLocaleString('en-US')}</td><td>${Math.round(x.pa).toLocaleString('en-US')}</td><td>${x.po}</td><td>${x.ch ? `🏆 ${x.ch}` : '–'}</td><td>${x.ru || '–'}</td></tr>`).join('')}</tbody></table>
      <p class="note">Regular season from Sleeper's standings; playoff trips and titles from the league's winners bracket. Managers are matched across seasons by their Sleeper account, shown with their latest team name.</p></div>
    <div class="card flush scroll"><h2>Best single seasons</h2><table><thead><tr><th class="l stk">Manager</th><th class="l">Season</th><th>Record</th><th>Points for</th><th class="l">Finish</th></tr></thead><tbody>
      ${bestS.map(({ s, r }) => `<tr${r.own === me ? ' class="me"' : ''}><td class="l stk">${esc(name(r.own || 'r' + r.rid))}${tag(r.own)}</td><td class="l">${esc(s.season)}</td><td><b>${wlt(r.w, r.l, r.t)}</b></td><td>${F.f1(r.pf)}</td><td class="l small">${s.champ === r.rid ? '🏆 Champion' : s.second === r.rid ? 'Runner-up' : r.po ? 'Made the playoffs' : s.status === 'complete' ? 'Missed the playoffs' : 'Season in progress'}</td></tr>`).join('')}</tbody></table></div>
    <div class="card flush scroll"><h2>${SH.who === 'mine' ? 'Your rivalries' : 'Biggest rivalries'}</h2>${rv.length ? `<table><thead><tr><th class="l stk">Manager</th><th class="l">Against</th><th>Record</th><th>Meetings</th><th>Average margin</th><th>Closest game</th></tr></thead><tbody>${rv.map(rvRow).join('')}</tbody></table>` : `<p class="mute">${SH.who === 'mine' ? 'No repeat opponents yet.' : 'No pair has met twice yet.'}</p>`}
      <p class="note">Regular-season matchups only, most meetings first. Margin is points per game for the first-named manager.</p></div>
  </div></section>`;
}

/* ---------- routes, controls, search ---------- */
function readQ(obj, map) { const q = new URLSearchParams(location.hash.split('?')[1] || ''); for (const [k, f] of Object.entries(map)) if (q.has(k)) obj[f] = q.get(k); }
F.pages.push(
  { id: 'hof', match: h => h === 'hof', nav: 'history', need: need('hof'), view: () => { if (location.hash.includes('?')) { readQ(H, { t: 'team' }); history.replaceState(null, '', '#hof'); } return hofView(); } },
  { id: 'superbowls', match: h => h === 'superbowls', nav: 'history', need: need('superbowls'), view: () => { if (location.hash.includes('?')) { readQ(SBS, { t: 'team' }); history.replaceState(null, '', '#superbowls'); } return sbView(); } },
  { id: 'franchises', match: h => h === 'franchises', nav: 'history', need: need('franchises'), view: franchisesView },
  { id: 'franchise', match: h => /^franchise-[A-Z]{2,3}$/.test(h), nav: 'history', need: need('franchises', 'superbowls'), view: h => franchiseView(h.slice(10)) },
  { id: 'leaguehistory', match: h => h === 'leaguehistory', nav: 'fantasy', view: shView },
);
const SELS = { hby: v => { H.by = v; }, hpos: v => { H.pos = v; if (v !== 'ALL') H.kind = 'P'; }, hteam: v => { H.team = v; }, hdec: v => { H.dec = v; }, sbteam: v => { SBS.team = v; }, sbsort: v => { SBS.sort = v; }, frsort: v => { FS.sort = v; }, shsort: v => { SH.sort = v; } };
document.addEventListener('change', e => { const k = e.target.dataset?.lgsel; if (k && SELS[k]) { SELS[k](e.target.value); re(); } });
document.addEventListener('click', e => {
  const b = e.target.closest('[data-hofkind],[data-shwho],[data-shload]'); if (!b) return;
  if (b.dataset.hofkind) { H.kind = b.dataset.hofkind; if (H.kind !== 'P') H.pos = 'ALL'; }
  if (b.dataset.shwho) SH.who = b.dataset.shwho;
  if (b.dataset.shload) { SH.err = ''; shLoad(true); return; }
  re();
});
document.addEventListener('input', e => { if (e.target.dataset?.hofq !== undefined) { const p = e.target.selectionStart; H.q = e.target.value; re(); refocus('data-hofq', p); } });
// team pages: a link to the franchise's whole history
(F.slots.teamActs ||= []).push((t, on) => on === 'now' ? '' : `<a class="btn" href="#franchise-${esc(t.id)}"><span class="bi" aria-hidden="true">📜</span>Franchise timeline</a>`);
F.search.push(q => {
  const out = [];
  if (/hall|fame|canton|hof|enshrin/.test(q)) out.push({ href: '#hof', l: 'Pro Football Hall of Fame', s: 'Every member by class, position, and team' });
  if (/super ?bowl|\bsb\b|mvp|lombardi/.test(q)) out.push({ href: '#superbowls', l: 'Super Bowl history', s: 'Every Super Bowl: score, MVP, and stadium' });
  if (/franchise|timeline|history|all.time|founded|titles?/.test(q)) out.push({ href: '#franchises', l: 'Franchise timelines', s: 'Every season, title, and coach for each team' });
  if (/league history|sleeper|champion|my league/.test(q)) out.push({ href: '#leaguehistory', l: 'Sleeper league history', s: 'Your league\'s champions, records, and rivalries' });
  if (L.hof?.m && q.length > 2) for (const m of L.hof.m) if (m[1].toLowerCase().includes(q)) out.push({ href: m[5] ? `#c-${m[5]}` : '#hof', l: m[1], s: `Hall of Fame, class of ${m[0]}` });
  return out.slice(0, 8);
});
document.querySelector('#search')?.addEventListener('focus', () => { load('hof'); });
}
