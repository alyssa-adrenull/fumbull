/* Fourth down decision grades (#fourth, #fourth-<season>, #coach4-<coach slug>): every fourth down graded on the
   call, not how it turned out. Each spot's expected points for going for it, punting, and kicking come from
   data/fourth/model.json (scripts/build_fourth.py, fitted on seven seasons of nflverse play by play), and each
   coach gets a letter grade for the season from expected points given away per game, ranked against the league.
   Also a "Fourth down calls" card in the game centre (both teams' calls in that game) and on team pages. */
{
const F = window.Fumbull, { esc } = F;
const SEA = {}, busy = {};
let IDX = null, idxBusy = null;
const S = { sort: 'lpg', dir: 1, show: 'all' };
const re = () => F.route(true);
// each file loads once; the page redraws when it arrives
const loadIdx = () => idxBusy ||= F.getJSON('fourth/index.json').then(d => { IDX = d || { seasons: [], coaches: {} }; re(); });
const loadSeason = s => busy[s] ||= F.getJSON(`fourth/${s}.json`).then(d => { SEA[s] = d || { coaches: {}, teams: {}, games: {}, plays: [], cols: [] }; re(); });
const slug = F.slug;
const CALL = { go: 'Went for it', punt: 'Punted', fg: 'Kicked a field goal' };
const OPT = { go: 'go for it', punt: 'punt', fg: 'kick' };
const yl = y => y === 50 ? 'midfield' : y > 50 ? `own ${100 - y}` : `opp ${y}`;
const ep = v => v == null ? '–' : (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(1);
const pct = (a, b) => b ? Math.round(a / b * 100) + '%' : '–';
const lpg = r => r.games ? r.lost / r.games : 0;

// Season letter grades: coaches with 4+ games ranked by expected points given away per game, in fifths.
function grades(d) {
  const list = Object.entries(d.coaches).filter(([, r]) => r.games >= 4).sort((a, b) => lpg(a[1]) - lpg(b[1]));
  const out = {}; list.forEach(([c], i) => { out[c] = 'ABCDF'[Math.min(4, Math.floor(i / list.length * 5))]; });
  return out;
}
// One game: A under 0.25 points given away, B under 0.75, C under 1.5, D under 2.5, F above.
const gGrade = lost => lost < 0.25 ? 'A' : lost < 0.75 ? 'B' : lost < 1.5 ? 'C' : lost < 2.5 ? 'D' : 'F';
const badge = g => `<span class="fd-g fd-${g}" title="Grade ${g}">${g}</span>`;
const rowsOf = d => d.plays.map(p => Object.fromEntries(d.cols.map((c, i) => [c, p[i]])));
const vs = (d, r) => { const g = d.games[r.gid]?._; if (!g) return ''; const [wk, a, h] = g; return `Wk ${wk} ${r.team === h ? 'vs' : 'at'} ${esc(r.team === h ? a : h)}`; };

function playRow(d, r, withGame = true) {
  const v = r.verdict, opts = [['go', r.go], ['punt', r.punt], ['fg', r.fg]].filter(x => x[1] != null);
  const res = r.res === 'c' ? (r.call === 'fg' ? 'Good' : 'Converted') : r.res === 'f' ? (r.call === 'fg' ? 'Missed' : 'Stopped') : '';
  return `<tr class="${v === 'w' ? 'fd-wrong' : ''}">${withGame ? `<td class="l"><a href="${F.gHash(r.gid)}">${vs(d, r)}</a></td>` : `<td>${esc(r.team)}</td>`}
    <td>Q${r.qtr} ${esc(r.clock)}</td><td>4th &amp; ${r.ytg}, ${yl(r.yl)}</td><td class="small">${r.margin > 0 ? `Up ${r.margin}` : r.margin < 0 ? `Down ${-r.margin}` : 'Tied'}</td>
    <td class="l">${CALL[r.call]}${res ? ` <span class="mute small">(${res})</span>` : ''}</td>
    <td class="l">${v === 'w' ? `<b class="bad">Should ${OPT[r.best]}</b> <span class="small">${ep(-r.lost)}</span>` : v === 't' ? '<span>Toss-up</span>' : '<span class="good">Right call</span>'}</td>
    <td class="small">${opts.map(([k, x]) => `<span class="${k === r.best ? 'fd-best' : ''}">${OPT[k][0].toUpperCase() + OPT[k].slice(1)} ${ep(x)}</span>`).join(' · ')}</td>
    <td>${r.call === 'go' || r.best === 'go' ? Math.round(r.pconv * 100) + '%' : ''}</td></tr>`;
}
const playHead = withGame => `<thead><tr>${withGame ? '<th class="l">Game</th>' : '<th>Team</th>'}<th>Time</th><th>Down</th><th>Score</th><th class="l">Call</th><th class="l">Grade</th><th>Expected points</th><th title="Chance of converting from this distance">Convert</th></tr></thead>`;

// Seasons before IDX.early are graded with a model fit on recent seasons, so say the grades are rougher.
const earlyNote = s => s < (IDX.early || 2016) ? `<p class="note fd-early">Grades for ${s} are rougher than recent ones: the model behind them is tuned on recent seasons, coaches went for it far less often then, and kickers made fewer long field goals. Compare coaches within a season rather than across eras.</p>` : '';
function seasonSel(s) {
  return `<label class="small">Season <select data-fdseason>${[...IDX.seasons].reverse().map(x => `<option ${x === s ? 'selected' : ''}>${x}</option>`).join('')}</select></label>`;
}

function leagueView(s) {
  const d = SEA[s], G = grades(d);
  const list = Object.entries(d.coaches).map(([c, r]) => ({ c, ...r, lpg: lpg(r), right: (r.r + r.t) / r.n, gor: r.goShould ? r.goDid / r.goShould : null, g: G[c] || '' }));
  const k = S.sort;
  list.sort((a, b) => k === 'c' ? a.c.localeCompare(b.c) * S.dir : ((a[k] ?? 9) - (b[k] ?? 9)) * S.dir);
  const all = Object.values(d.coaches).reduce((t, r) => { for (const x of ['n', 'w', 'r', 't', 'goShould', 'goDid', 'lost', 'games']) t[x] = (t[x] || 0) + r[x]; return t; }, {});
  const th = (key, l, tip = '') => `<th${key === 'c' ? ' class="l stk"' : ''}><button class="tdsort${S.sort === key ? ' on' + (S.dir < 0 ? ' up' : '') : ''}" data-fdsort="${key}" title="${esc(tip)}">${l}</button></th>`;
  const worst = rowsOf(d).filter(r => r.verdict === 'w').sort((a, b) => b.lost - a.lost).slice(0, 8);
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#teams">← Teams</a><h1>Fourth down decision grades</h1><p>Every fourth down in ${s}, graded on the call, not how it turned out: going for it, punting, and kicking a field goal are each worth a number of expected points from that spot, and the coach's call is checked against the best one.</p>
    <div class="figs"><div class="fig"><b>${pct(all.r + all.t, all.n)}</b><span>Calls that were right or a toss-up</span><small>${(all.n || 0).toLocaleString()} graded fourth downs</small></div><div class="fig"><b>${pct(all.goDid, all.goShould)}</b><span>Went for it when they should have</span></div><div class="fig"><b>${F.f1(all.lost / Math.max(1, all.games))}</b><span>Expected points given away per team per game</span></div></div></div></section>
  <section class="sec"><div class="wrap">
    <div class="controls">${seasonSel(s)}</div>${earlyNote(s)}
    <div class="stack">
    <div class="card flush scroll"><h2>Every head coach</h2><table><thead><tr>${th('c', 'Coach')}<th>Team</th><th>Grade</th>${th('n', 'Fourth downs', 'Graded fourth downs')}${th('right', 'Right calls', 'Right call or a toss-up')}${th('w', 'Wrong calls')}${th('gor', 'Went when they should', 'Share of the times going for it was the best call that they went for it')}${th('lpg', 'Points given away per game', 'Expected points lost to wrong calls, per game')}</tr></thead>
      <tbody>${list.map(r => `<tr><td class="l stk"><a href="#coach4-${slug(r.c)}">${esc(r.c)}</a></td><td>${r.teams.map(t => F.tLink(t)).join(', ')}</td><td>${r.g ? badge(r.g) : ''}</td><td>${r.n}</td><td>${pct(r.r + r.t, r.n)}</td><td>${r.w}</td><td>${r.gor == null ? '–' : Math.round(r.gor * 100) + '%'}</td><td><b>${r.lpg.toFixed(2)}</b></td></tr>`).join('')}</tbody></table></div>
    ${worst.length ? `<div class="card flush scroll"><h2>The costliest calls of ${s}</h2><table>${playHead(true).replace('<th class="l">Game</th>', '<th class="l">Game</th><th class="l">Coach</th>')}<tbody>${worst.map(r => playRow(d, r).replace('</td>', `</td><td class="l small"><a href="#coach4-${slug(d.games[r.gid]?.[r.team]?.[0] || '')}">${esc(d.games[r.gid]?.[r.team]?.[0] || '')}</a></td>`)).join('')}</tbody></table></div>` : ''}
    </div>
    <p class="note">How it works: from each spot, going for it is worth the chance of converting from that distance times the expected points of a first down further on, plus the chance of failing times the opponent's expected points with the ball there. A punt is worth what punts from that yard line have been worth on average, and a field goal try is the chance of making it from that distance times 3, plus the miss (the opponent gets it at the spot of the kick, or their 20). A call is wrong when another option was worth at least 0.15 expected points more; a toss-up is when the top two were within 0.15. Grades rank coaches with 4 or more games by expected points given away per game: A for the top fifth, then B, C, D, and F. Plays in overtime, in the last five minutes, and when one team's win chance was under 5% aren't graded, since the clock and score change the right call there. Play by play and expected points from nflverse. <a href="/how-it-works/#team-and-game-charts">How it works</a>.</p>
  </div></section>`;
}

function coachView(sl) {
  const name = Object.keys(IDX.coaches).find(c => slug(c) === sl);
  if (!name) return F.notFound();
  const C = IDX.coaches[name], seasons = Object.keys(C.seasons).map(Number).sort((a, b) => b - a);
  const s = S.cs && C.seasons[S.cs] ? S.cs : seasons[0];
  const d = SEA[s];
  if (!d) { loadSeason(s); return F.loadingHTML('Loading fourth down calls…'); }
  const r = d.coaches[name] || { n: 0, w: 0, r: 0, t: 0, games: 0, lost: 0, goShould: 0, goDid: 0, teams: [] }, G = grades(d);
  let plays = rowsOf(d).filter(p => d.games[p.gid]?.[p.team]?.[0] === name);
  if (S.show === 'wrong') plays = plays.filter(p => p.verdict === 'w');
  if (S.show === 'go') plays = plays.filter(p => p.call === 'go');
  const games = Object.entries(d.games).filter(([, g]) => Object.entries(g).some(([k, v]) => k !== '_' && v[0] === name)).map(([gid, g]) => { const t = Object.keys(g).find(k => k !== '_' && g[k][0] === name); return { gid, t, v: g[t], m: g._ }; }).sort((a, b) => (a.m?.[0] || 0) - (b.m?.[0] || 0));
  // from the index: [teams, fourth downs, right or toss-up, should go, went, points given away, games, grade]
  const byS = seasons.map(x => { const [ts, n, ok, gs, gd, lost, gm, gr] = C.seasons[x]; return `<tr><td><button class="linkbtn" data-fdcsb="${x}">${x}</button></td><td>${ts.map(t => F.tLink(t)).join(', ')}</td><td>${gr ? badge(gr) : '–'}</td><td>${n}</td><td>${pct(ok, n)}</td><td>${pct(gd, gs)}</td><td>${(lost / Math.max(1, gm)).toFixed(2)}</td></tr>`; }).join('');
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#fourth-${s}">← Fourth down grades</a><h1>${esc(name)}: fourth down calls</h1><p>Every graded fourth down ${esc(name)} faced as a head coach since ${seasons[seasons.length - 1]}, and how each call compared with the best option.</p>
    <div class="figs"><div class="fig"><b>${G[name] || '–'}</b><span>${s} grade</span><small>${lpg(r).toFixed(2)} points given away per game</small></div><div class="fig"><b>${pct(r.r + r.t, r.n)}</b><span>Right calls or toss-ups in ${s}</span><small>${r.n} fourth downs</small></div><div class="fig"><b>${pct(r.goDid, r.goShould)}</b><span>Went for it when they should have</span><small>${r.goDid} of ${r.goShould}</small></div><div class="fig"><b>${pct(C.n - C.w, C.n)}</b><span>Right calls or toss-ups, all seasons</span><small>${C.n.toLocaleString()} fourth downs</small></div></div></div></section>
  <section class="sec"><div class="wrap">
    <div class="controls"><label class="small">Season <select data-fdcs>${seasons.map(x => `<option ${x === s ? 'selected' : ''}>${x}</option>`).join('')}</select></label>${F.seg('fdshow', [['all', 'All calls'], ['wrong', 'Wrong calls'], ['go', 'Went for it']], S.show, 'Show')}</div>${earlyNote(s)}
    <div class="stack">
      <div class="card flush scroll"><h2>Game by game, ${s}</h2><table><thead><tr><th class="l">Game</th><th>Result</th><th>Fourth downs</th><th>Wrong calls</th><th>Points given away</th><th>Grade</th></tr></thead><tbody>${games.map(g => { const [wk, a, h, as, hs] = g.m || []; const home = g.t === h, my = home ? hs : as, op = home ? as : hs;
        return `<tr><td class="l"><a href="${F.gHash(g.gid)}">Wk ${wk} ${home ? 'vs' : 'at'} ${esc(home ? a : h)}</a></td><td>${my >= 0 ? `${my > op ? 'W' : my < op ? 'L' : 'T'} ${my}-${op}` : '–'}</td><td>${g.v[1]}</td><td>${g.v[2]}</td><td>${g.v[3].toFixed(2)}</td><td>${badge(gGrade(g.v[3]))}</td></tr>`; }).join('')}</tbody></table></div>
      <div class="card flush scroll"><h2>${S.show === 'wrong' ? 'Wrong calls' : S.show === 'go' ? 'Every time they went for it' : 'Every fourth down'}, ${s}</h2>${plays.length ? `<table>${playHead(true)}<tbody>${plays.map(p => playRow(d, p)).join('')}</tbody></table>` : '<p class="mute">None this season.</p>'}</div>
      <div class="card flush scroll"><h2>Season by season</h2><table><thead><tr><th>Season</th><th>Team</th><th>Grade</th><th>Fourth downs</th><th>Right calls</th><th>Went when they should</th><th>Points given away per game</th></tr></thead><tbody>${byS}</tbody></table></div>
    </div>
    <p class="note">Expected points (EP) for each option from the spot: positive is good for the offense. "Convert" is the chance of converting from that distance. Wrong means another option was worth at least 0.15 more. <a href="/how-it-works/#team-and-game-charts">How it works</a>.</p>
  </div></section>`;
}

function view(h) {
  if (!IDX) { loadIdx(); return F.loadingHTML('Loading fourth down grades…'); }
  if (!IDX.seasons.length) return F.empty('No grades yet', 'Fourth down grades appear after the next data refresh.');
  if (h.startsWith('coach4-')) return coachView(h.slice(7));
  const s = +(h.split('-')[1] || IDX.seasons[IDX.seasons.length - 1]);
  if (!IDX.seasons.includes(s)) return F.notFound();
  if (!SEA[s]) { loadSeason(s); return F.loadingHTML('Loading fourth down grades…'); }
  return leagueView(s);
}

// Game centre card: both teams' fourth downs in this game.
(F.slots.gameReplay ||= []).push((g, A, H) => {
  const gid = g?.gid || g?.id; if (!gid) return '';
  const s = +gid.slice(0, 4); if (!IDX) { loadIdx(); return ''; }
  if (!IDX.seasons.includes(s)) return '';
  if (!SEA[s]) { loadSeason(s); return ''; }
  const d = SEA[s], gm = d.games[gid]; if (!gm) return '';
  const was = t => [A, H].find(x => (F.FR[x] || x) === t) || t; // grades go by today's teams, a past game page by that season's (OAK, not LV)
  const plays = rowsOf(d).filter(p => p.gid === gid).map(p => ({ ...p, team: was(p.team) }));
  const teams = Object.keys(gm).filter(k => k !== '_');
  return `<section class="sec"><div class="wrap"><div class="card flush scroll"><h2>Fourth down calls</h2><div class="fd-sum">${teams.map(t => `<span>${badge(gGrade(gm[t][3]))} <b>${esc(was(t))}</b>, <a href="#coach4-${slug(gm[t][0])}">${esc(gm[t][0])}</a>: ${gm[t][1]} fourth down${gm[t][1] === 1 ? '' : 's'}, ${gm[t][2]} wrong, ${gm[t][3].toFixed(2)} expected points given away</span>`).join('')}</div>
    <table>${playHead(false)}<tbody>${plays.map(p => playRow(d, p, false)).join('')}</tbody></table><p class="note">Graded on the call, not the result. Overtime, the last five minutes, and lopsided moments aren't graded.${s < (IDX.early || 2016) ? ' Grades this far back are rougher, since the model is tuned on recent seasons.' : ''} <a href="#fourth-${s}">All coaches</a>.</p></div></div></section>`;
});
// Team page card: this season's coach grade.
(F.slots.team ||= []).push(t => {
  if (!IDX) { loadIdx(); return ''; }
  return card(t.id, IDX.seasons[IDX.seasons.length - 1]);
});
(F.slots.teamPast ||= []).push(p => card(p.id, p.y));
function card(id, s) {
  if (!SEA[s]) { loadSeason(s); return ''; }
  const d = SEA[s], r = d.teams[id]; if (!r) return '';
  const G = grades(d), cs = Object.entries(d.coaches).filter(([, c]) => c.teams.includes(id));
  return `<div class="card"><h2>Fourth down decisions</h2><p>${cs.map(([c]) => `${G[c] ? badge(G[c]) : ''} <a href="#coach4-${slug(c)}">${esc(c)}</a>`).join(', ')}: ${pct(r.r + r.t, r.n)} of ${r.n} fourth downs were the right call or a toss-up, and they went for it ${r.goDid} of the ${r.goShould} times they should have. <a href="#fourth-${s}">Every coach's grade</a>.</p></div>`;
}

document.addEventListener('click', e => {
  const b = e.target.closest('[data-fdsort],[data-fdshow],[data-fdcsb]'); if (!b) return;
  if (b.dataset.fdshow) S.show = b.dataset.fdshow;
  else if (b.dataset.fdcsb) { S.cs = +b.dataset.fdcsb; scrollTo(0, 0); }
  else { const k = b.dataset.fdsort; if (S.sort === k) S.dir = -S.dir; else { S.sort = k; S.dir = k === 'c' || k === 'lpg' || k === 'w' ? 1 : -1; } }
  re();
});
document.addEventListener('change', e => {
  if (e.target.matches('[data-fdseason]')) location.hash = `#fourth-${e.target.value}`;
  if (e.target.matches('[data-fdcs]')) { S.cs = +e.target.value; re(); }
});
F.pages.push({ id: 'fourth', match: h => h === 'fourth' || /^fourth-\d{4}$/.test(h) || h.startsWith('coach4-'), nav: 'teams', view });
F.search.push(q => /fourth|4th down|go for it|punt|coach/.test(q) ? [{ href: '#fourth', l: 'Fourth down decision grades', s: 'Every coach graded on go-for-it, punt, and kick calls' }] : []);
}
