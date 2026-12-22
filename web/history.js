/* Fumbull history: past seasons since 1999 (#history, #s-2007) and career pages (#c-<player id>).
   Data comes from web/data/history/ (scripts/build_history.py) and loads only when one of these pages opens.
   The current season is added to careers from the daily build (stats.json). */
{
const F = window.Fumbull;
const { esc, f1 } = F;
const once = {};
const get = F.histGet = n => once[n] ||= F.getJSON('history/' + n).then(d => d ?? Promise.reject(new Error(n + ' missing'))).catch(e => { delete once[n]; throw e; });
const H = { seasons: null, season: {}, weeks: {}, index: null, shard: {}, box: {}, pbp: {}, lindex: null, legacy: {} };
const tl = id => `<a href="#t-${esc(F.FR[id] || id)}">${F.tmb(id, 1)}</a>`;
const { shardOf } = F;
const toObj = (cols, vals) => Object.fromEntries(cols.map((c, i) => [c, vals[i]]));
const DEF = new Set(['DE', 'DT', 'NT', 'DL', 'LB', 'ILB', 'OLB', 'MLB', 'CB', 'S', 'FS', 'SS', 'DB', 'SAF']);
const grp = pos => DEF.has(pos) ? 'DEF' : ['QB', 'RB', 'WR', 'TE', 'K', 'P'].includes(pos) ? pos : pos === 'FB' ? 'RB' : 'Other';

// fantasy points in the scoring chosen in the top bar
const fpts = (v, pos) => F.fpOf(v.fantasy_points || 0, v.fantasy_points_ppr || 0, v.receptions || 0, v, pos);
const ratio = (a, b, k = 1, d = 1) => v => v[b] ? (v[a] / v[b] * k).toFixed(d) : '–';
// stat groups: [id, label, columns, default sort, who it is for]. A column is [label, key or function, decimals]
const CATS = [
  ['fantasy', 'Fantasy', [['Pts', fpts, 1], ['Per game', v => v.games ? fpts(v) / v.games : 0, 1], ['Pass yds', 'passing_yards'], ['Rush yds', 'rushing_yards'], ['Rec', 'receptions'], ['Rec yds', 'receiving_yards'], ['TD', v => v.passing_tds + v.rushing_tds + v.receiving_tds]], 0],
  ['passing', 'Passing', [['Cmp', 'completions'], ['Att', 'attempts'], ['Cmp %', ratio('completions', 'attempts', 100)], ['Yds', 'passing_yards'], ['Y/A', ratio('passing_yards', 'attempts')], ['TD', 'passing_tds'], ['INT', 'passing_interceptions'], ['Sacked', 'sacks_suffered'], ['EPA', 'passing_epa', 1]], 3],
  ['rushing', 'Rushing', [['Car', 'carries'], ['Yds', 'rushing_yards'], ['Y/C', ratio('rushing_yards', 'carries')], ['TD', 'rushing_tds'], ['Fum lost', 'fumbles_lost_total'], ['EPA', 'rushing_epa', 1]], 1],
  ['receiving', 'Receiving', [['Tgt', 'targets'], ['Rec', 'receptions'], ['Yds', 'receiving_yards'], ['Y/R', ratio('receiving_yards', 'receptions')], ['TD', 'receiving_tds'], ['EPA', 'receiving_epa', 1]], 2],
  ['defense', 'Defense', [['Tackles', v => v.def_tackles_solo + v.def_tackle_assists], ['Solo', 'def_tackles_solo'], ['TFL', 'def_tackles_for_loss'], ['Sacks', 'def_sacks', 1], ['QB hits', 'def_qb_hits'], ['INT', 'def_interceptions'], ['PD', 'def_pass_defended'], ['FF', 'def_fumbles_forced'], ['TD', 'def_tds']], 0],
  ['kicking', 'Kicking', [['FGM', 'fg_made'], ['FGA', 'fg_att'], ['FG %', ratio('fg_made', 'fg_att', 100)], ['Long', 'fg_long'], ['XPM', 'pat_made'], ['XPA', 'pat_att'], ['Punts', 'pt_att'], ['Punt avg', ratio('pt_yards', 'pt_att')]], 0],
  ['returns', 'Returns', [['Punt ret yds', 'punt_return_yards'], ['Kick ret yds', 'kickoff_return_yards'], ['ST TD', 'special_teams_tds']], 0],
];
const val = (c, v) => typeof c[1] === 'function' ? c[1](v) : v[c[1]];
const show = (c, x) => x == null || x === '' ? '–' : typeof x === 'string' ? x : c[2] ? (+x).toFixed(c[2]) : Math.round(x).toLocaleString();
const sortNum = x => typeof x === 'string' ? (x === '–' ? -1e9 : +x) : x ?? -1e9;
const hasCat = (cat, v) => cat[2].some(c => typeof c[1] === 'string' && c[1] !== 'games' && v[c[1]]) || (cat[0] === 'fantasy' && fpts(v) > 0);
const LEADS = { passing_yards: 'Passing yards', rushing_yards: 'Rushing yards', receiving_yards: 'Receiving yards', def_sacks: 'Sacks', fantasy_points_ppr: 'PPR points' };
const ALLTIME = { fantasy_points_ppr: 'PPR points', passing_yards: 'Passing yards', passing_tds: 'Passing TDs', rushing_yards: 'Rushing yards', rushing_tds: 'Rushing TDs', receiving_yards: 'Receiving yards', receptions: 'Receptions', receiving_tds: 'Receiving TDs', def_sacks: 'Sacks', def_interceptions: 'Interceptions', fg_made: 'Field goals' };
const hui = { hcat: 'fantasy_points_ppr', scat: 'fantasy', spos: 'ALL', ssort: null, sasc: false, spost: false, ccat: '', wk: {} };

async function loadSeasons() { H.seasons ||= await get('seasons.json'); }
async function loadSeason(y) { await loadSeasons(); [H.season[y], H.weeks[y]] = await Promise.all([H.season[y] || get(`season-${y}.json`), H.weeks[y] || get(`weeks-${y}.json`).catch(() => null)]); }
F.histSeason = y => H.season[y] && H.weeks[y] !== undefined ? [H.season[y], H.weeks[y]] : null; // for the past playoff brackets (bracket.js)
F.histSeasonLoad = loadSeason;
async function loadIndex() { H.index ||= await get('index.json'); return H.index; }
// players from before 1999 (scripts/build_pre1999.py): bios, totals, and pre-1999 lines; optional, so a missing file is fine
const NOLEG = { players: {} };
async function loadLegacyIndex() { H.lindex ||= await get('legacy/index.json').catch(() => ({ players: [] })); return H.lindex; }
const legacyOf = id => H.legacy[String(shardOf(id)).padStart(2, '0')]?.players[id] || null;
async function loadCareer(id) {
  const k = String(shardOf(id)).padStart(2, '0');
  [H.shard[k], H.legacy[k]] = await Promise.all([H.shard[k] || get(`careers/${k}.json`).catch(() => ({ players: {} })), H.legacy[k] || get(`legacy/${k}.json`).catch(() => NOLEG)]);
  await Promise.all([loadSeasons(), F.loadStats().catch(() => null)]);
}

/* ---------- #history: every season and all-time leaders ---------- */
function historyView() {
  const S = H.seasons, at = S.alltime[hui.hcat] || [];
  const cur = F.D?.meta?.season;
  return `<section class="hero ink"><div class="wrap"><h1>NFL history since ${S.first}</h1>
    <p>Every season from ${S.first} to ${S.last}: standings, playoff runs, Super Bowls, and every player's season line. Click a season, or search any player in the top bar for their full career.</p>
    <p class="mt pl-links"><a class="btn on" href="#greatest"><span class="bi" aria-hidden="true">🍿</span>Greatest games ever</a> <a class="btn" href="#hof"><span class="bi" aria-hidden="true">🏛️</span>Hall of Fame</a> <a class="btn" href="#halltracker"><span class="bi" aria-hidden="true">🎯</span>Hall of Fame tracker</a> <a class="btn" href="#era"><span class="bi" aria-hidden="true">⏳</span>Era adjuster</a> <a class="btn" href="#scorigami"><span class="bi" aria-hidden="true">🔢</span>Scorigami</a> <a class="btn" href="#superbowls"><span class="bi" aria-hidden="true">🏆</span>Super Bowl history</a> <a class="btn" href="#franchises"><span class="bi" aria-hidden="true">📜</span>Franchise timelines</a> <a class="btn" href="#rivalries"><span class="bi" aria-hidden="true">🔥</span>Rivalries</a> <a class="btn" href="#coaches"><span class="bi" aria-hidden="true">📋</span>Head coaches</a></p></div></section>
  <section class="sec"><div class="wrap stack">
    <div class="card"><h2>Seasons</h2><div class="hseasons">
      ${cur && cur > S.last ? `<a class="hs" href="#home"><b>${cur}</b><span>This season</span><small>In progress</small></a>` : ''}
      ${S.seasons.map(s => `<a class="hs" href="#s-${s.season}"><b>${s.season}</b><span>${s.champ ? `🏆 ${esc(s.champName)}` : 'No champion yet'}</span>${s.sb ? `<small>Beat ${esc(s.runnerName)} ${Math.max(...s.sb)}-${Math.min(...s.sb)}</small>` : ''}</a>`).join('')}
    </div></div>
    <div class="card flush"><h2>All-time leaders, ${S.first} to ${S.last}</h2>
      <p class="mute small sub">Regular season only, from nflverse play-by-play. Careers that started before ${S.first} only count from ${S.first}.</p>
      <div class="tabs">${Object.entries(ALLTIME).map(([k, l]) => `<button data-hcat="${k}" class="${hui.hcat === k ? 'on' : ''}">${esc(l)}</button>`).join('')}</div>
      <div class="scroll"><table><thead><tr><th>#</th><th class="l">Player</th><th>Pos</th><th>${esc(ALLTIME[hui.hcat])}</th></tr></thead><tbody>
      ${at.map((r, i) => `<tr><td>${i + 1}</td><td class="l"><a href="#c-${esc(r[0])}">${F.nm(r[1])}</a></td><td>${esc(r[2])}</td><td><b>${show([0, 0, hui.hcat === 'fantasy_points_ppr' || hui.hcat === 'def_sacks' ? 1 : 0], r[3])}</b></td></tr>`).join('')}</tbody></table></div></div>
    <p class="note">History data: <a href="https://github.com/nflverse/nflverse-data">nflverse</a> season stats and <a href="https://github.com/nflverse/nfldata">nfldata</a> results. Built ${esc(S.built)}.</p>
  </div></section>`;
}

/* ---------- #s-<year>: one season ---------- */
function seasonView(y) {
  const S = H.season[y], meta = H.seasons.seasons.find(s => s.season === y);
  if (!S || !meta) return F.notFound();
  const years = H.seasons.seasons.map(s => s.season), i = years.indexOf(y);
  const prev = years[i + 1], next = years[i - 1];
  const divs = [...new Set(S.teams.map(t => t.div))];
  const pct = t => (t.w + t.t / 2) / Math.max(1, t.w + t.l + t.t);
  const { rec } = F;
  const RD = { WC: 'Wild card', DIV: 'Divisional round', CON: 'Conference title games', SB: 'Super Bowl' };
  const po = Object.keys(RD).map(rd => [rd, S.playoffs.filter(g => g.rd === rd)]).filter(x => x[1].length);
  const gidOf = g => { for (const w of H.weeks[y]?.weeks || []) { const x = w.games.find(z => z.a === g.a && z.h === g.h && w.kind !== 'REG'); if (x) return x.gid; } return null; };
  const game = g => { const aw = g.as > g.hs, tie = g.as === g.hs, id = gidOf(g); return `<div class="hg${tie ? ' tied' : ''}"><span class="${aw ? 'win' : ''}">${tl(g.a)} ${g.as}</span><span class="mute">@</span><span class="${aw || tie ? '' : 'win'}">${tl(g.h)} ${g.hs}</span>${g.ot ? '<span class="mute small">OT</span>' : ''}${id ? ` <a class="small" href="${gidHash(id)}">Game page</a>` : ''}</div>`; };
  return `<section class="hero ink"><div class="wrap">
    <a class="crumb" href="#history">← All seasons</a>
    <h1>${y} NFL season</h1>
    <p>${meta.champ ? `🏆 The ${esc(meta.champName)} won the Super Bowl, beating the ${esc(meta.runnerName)} ${Math.max(...meta.sb)}-${Math.min(...meta.sb)}.` : 'Season in progress.'}</p>
    <div class="acts" data-s="margin-top:14px">${prev ? `<a class="btn sm" href="#s-${prev}">← ${prev}</a>` : ''}${next ? `<a class="btn sm" href="#s-${next}">${next}</a>` : ''}<a class="btn sm" href="#yir-${y}">${y} year in review</a></div>
    <div class="figs">${Object.entries(LEADS).slice(0, 4).map(([k, l]) => { const x = meta.leaders[k]; return x ? `<div class="fig"><b>${show([0, 0, k === 'def_sacks' ? 1 : 0], x[3])}</b><span>${esc(l)}</span><small><a href="#c-${esc(x[0])}">${esc(x[1])}</a>, ${esc(x[2])}</small></div>` : ''; }).join('')}</div>
  </div></section>
  <section class="sec"><div class="wrap stack">
    ${weekCard(y)}
    ${leaderTable(S, y)}
    <div><h2>Standings</h2><div class="grid4">${divs.map(d => {
      const ts = S.teams.filter(t => t.div === d).sort((a, b) => pct(b) - pct(a) || (b.pf - b.pa) - (a.pf - a.pa));
      return `<div class="card stand-card"><h3>${esc(d)}</h3><table class="stand"><thead><tr><th>Team</th><th>W-L</th><th>Diff</th></tr></thead><tbody>${ts.map(t => `<tr><td><a href="#ts-${esc(t.id)}-${y}" title="${esc(t.name)}, ${y} season">${F.tmb(t.id)}${esc(/Football Team$/.test(t.name) ? 'Football Team' : t.name.split(' ').pop())}</a>${t.po != null ? `<br><span class="small ${t.po === 'Won Super Bowl' ? 'good' : 'mute'}">${t.po ? esc(t.po) : 'Playoffs'}</span>` : ''}</td><td>${rec(t)}</td><td class="${t.pf > t.pa ? 'good' : 'bad'}">${t.pf - t.pa > 0 ? '+' : ''}${t.pf - t.pa}</td></tr>`).join('')}</tbody></table></div>`;
    }).join('')}</div></div>
    ${F.pastBracket?.(y, S, H.weeks[y]) || ''}
    ${po.length ? `<div class="card"><h2>Playoff games</h2><div class="hpo">${po.map(([rd, gs]) => `<div><h3>${RD[rd]}</h3>${gs.map(game).join('')}</div>`).join('')}</div></div>` : ''}
  </div></section>`;
}

/* week by week: scores and top performers for one week of a past season */
const RDS = { WC: 'WC', DIV: 'Div', CON: 'Conf', SB: 'SB' };
const RDL = { WC: 'Wild card round', DIV: 'Divisional round', CON: 'Conference title games', SB: 'Super Bowl' };
function statLine(v) {
  const n = (x, l) => x ? `${Math.round(x * 10) / 10} ${l}` : '';
  const parts = [];
  if (v.attempts) parts.push([`${v.completions}/${v.attempts}`, n(v.passing_yards, 'yds'), n(v.passing_tds, 'TD'), n(v.passing_interceptions, 'INT')].filter(Boolean).join(', '));
  if (v.carries) parts.push([`${v.carries} car`, `${v.rushing_yards} yds`, n(v.rushing_tds, 'TD')].filter(Boolean).join(', '));
  if (v.targets || v.receptions) parts.push([`${v.receptions} rec`, `${v.receiving_yards} yds`, n(v.receiving_tds, 'TD')].filter(Boolean).join(', '));
  if (v.def_sacks || v.def_interceptions || v.def_tackles_solo) parts.push([n(v.def_tackles_solo + v.def_tackle_assists, 'tkl'), n(v.def_sacks, 'sacks'), n(v.def_interceptions, 'INT')].filter(Boolean).join(', '));
  if (v.fg_att) parts.push(`${v.fg_made}/${v.fg_att} FG`);
  return parts.filter(Boolean).join(' · ');
}
function weekCard(y) {
  const W = H.weeks[y];
  if (!W || !W.weeks.length) return '';
  const list = W.weeks, cur = list.find(w => w.wk === hui.wk[y]) || list[0], i = list.indexOf(cur);
  const label = w => w.kind === 'REG' ? String(w.wk) : RDS[w.kind] || w.kind;
  const title = cur.kind === 'REG' ? `Week ${cur.wk}` : RDL[cur.kind] || cur.kind;
  const game = g => { const aw = g.as > g.hs, tie = g.as === g.hs; return `<a class="hgc glink${tie ? ' tied' : ''}" href="${gidHash(g.gid)}"><div class="${aw ? 'win' : ''}">${F.tmb(g.a, 1)}<b>${g.as}</b></div><div class="${aw || tie ? '' : 'win'}">${F.tmb(g.h, 1)}<b>${g.hs}</b></div>${g.ot ? '<small class="mute">OT</small>' : ''}</a>`; };
  const top = cur.top.map(r => ({ r, v: toObj(W.cols, r.slice(5)) })).map(x => ({ ...x, p: fpts(x.v) })).sort((a, b) => b.p - a.p).slice(0, 12);
  return `<div class="card" id="hweek"><div class="head"><h2>${y} week by week</h2>
      <div class="acts"><button class="btn sm" data-hwk="${list[i - 1]?.wk ?? ''}" ${i ? '' : 'disabled'} aria-label="Previous week">←</button><button class="btn sm" data-hwk="${list[i + 1]?.wk ?? ''}" ${i < list.length - 1 ? '' : 'disabled'} aria-label="Next week">→</button></div></div>
    <div class="weeks" role="group" aria-label="Week">${list.map(w => `<button data-hwk="${w.wk}" class="${w === cur ? 'on' : ''}" aria-pressed="${w === cur}" title="${w.kind === 'REG' ? 'Week ' + w.wk : RDL[w.kind]}">${label(w)}</button>`).join('')}</div>
    <h3 class="mt">${esc(title)} scores</h3>
    <div class="hgrid">${cur.games.map(game).join('')}</div>
    ${top.length ? `<h3 class="mt">Top performers</h3>
    <div class="scroll"><table><thead><tr><th>#</th><th class="l stk">Player</th><th>Pos</th><th class="l">Game</th><th>${esc(F.FMT[F.fmt])}</th><th class="l">Line</th></tr></thead><tbody>
    ${top.map((x, k) => `<tr><td>${k + 1}</td><td class="l stk"><a href="#c-${esc(x.r[0])}">${F.nm(x.r[1])}</a></td><td>${esc(x.r[2])}</td><td class="l nw">${tl(x.r[3])} vs ${tl(x.r[4])}</td><td><b>${f1(x.p)}</b></td><td class="l small">${esc(statLine(x.v))}</td></tr>`).join('')}</tbody></table></div>
    <p class="note">Fantasy points in ${esc(F.FMT[F.fmt])} scoring, set in the top bar. Players are taken from each week's fantasy leaders and yardage and sack leaders.</p>` : ''}
  </div>`;
}

function leaderTable(S, y) {
  const rows = hui.spost ? S.post.map(r => { const reg = S.players.find(x => x[0] === r[0]); return reg ? [r[0], reg[1], reg[2], reg[3], ...r.slice(1)] : null; }).filter(Boolean) : S.players;
  const cat = CATS.find(c => c[0] === hui.scat) || CATS[0];
  const list = rows.map(r => ({ r, v: toObj(S.cols, r.slice(4)) }))
    .filter(x => (hui.spos === 'ALL' || grp(x.r[2]) === hui.spos) && hasCat(cat, x.v));
  const si = hui.ssort ?? cat[3];
  list.forEach(x => { x.k = sortNum(val(cat[2][si], x.v)); });
  list.sort((a, b) => hui.sasc ? a.k - b.k : b.k - a.k);
  return `<div class="card flush"><h2>${y} ${hui.spost ? 'playoff' : 'season'} leaders</h2>
    <div class="tabs">${CATS.map(c => `<button data-hscat="${c[0]}" class="${c === cat ? 'on' : ''}">${esc(c[1])}</button>`).join('')}</div>
    <div class="controls">${F.seg('hspos', ['ALL', 'QB', 'RB', 'WR', 'TE', ['DEF', 'Defense'], 'K', 'P'], hui.spos, 'Position')}${F.seg('hspost', [['0', 'Regular season'], ['1', 'Playoffs']], hui.spost ? '1' : '0', 'Season part')}</div>
    <div class="scroll"><table><thead><tr><th>#</th><th class="l stk">Player</th><th>Pos</th><th>Team</th><th>G</th>${cat[2].map((c, i) => `<th><button data-hssort="${i}" class="${i === si ? 'on' : ''}">${esc(c[0])}</button></th>`).join('')}</tr></thead>
    <tbody>${list.slice(0, 100).map((x, i) => `<tr><td>${i + 1}</td><td class="l stk"><a href="#c-${esc(x.r[0])}">${F.nm(x.r[1])}</a></td><td>${esc(x.r[2])}</td><td>${tl(x.r[3])}</td><td>${x.v.games}</td>${cat[2].map(c => `<td>${esc(show(c, val(c, x.v)))}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${5 + cat[2].length}" class="empty">No players here.</td></tr>`}</tbody></table></div>
    <p class="note">Top 100. ${hui.scat === 'fantasy' ? `${F.FMT[F.fmt]} scoring, set in the top bar. ` : ''}Click a column to sort. Team is the player's last team that season.</p></div>`;
}

/* ---------- #c-<id>: career page ---------- */
function currentSeason(id) {
  const sx = F.SX?.byId[id], m = F.D?.meta;
  if (!sx || !m || !sx.wk.length || m.season <= H.seasons.last) return null;
  const v = Object.fromEntries(H.seasons.cols.map(c => [c, 0]));
  for (const w of sx.wk) for (const c of H.seasons.cols) { const x = w.v[c]; if (x) v[c] = c === 'fg_long' ? Math.max(v[c], x) : v[c] + x; }
  v.games = sx.wk.length;
  return { season: m.season, team: sx.team, v, now: true };
}

function careerView(id) {
  const k = String(shardOf(id)).padStart(2, '0'), C = H.shard[k]?.players[id], cols = H.seasons.cols;
  const sx = F.SX?.byId[id], cur = currentSeason(id), L = legacyOf(id);
  if (!C && !sx && !L) return F.notFound();
  const rowsOf = list => list.map(r => ({ season: r[0], team: r[1], v: toObj(cols, r.slice(2)), old: r[0] < H.seasons.first }));
  const seasons = rowsOf([...(L?.s || []), ...(C ? C.s : [])]);
  if (cur) seasons.push(cur);
  const post = rowsOf([...(L?.p || []), ...(C ? C.p : [])]);
  if (!seasons.length && !post.length && !L) return F.notFound();
  const name = C?.name || sx?.name || L.name, pos = C?.pos || sx?.pos || L.pos;
  const total = list => { const t = Object.fromEntries(cols.map(c => [c, 0])); for (const s of list) for (const c of cols) t[c] = c === 'fg_long' ? Math.max(t[c], s.v[c] || 0) : t[c] + (s.v[c] || 0); return t; };
  const tot = total(seasons), ptot = total(post);
  const cats = CATS.filter(c => hasCat(c, tot) || hasCat(c, ptot));
  const pref = { QB: 'passing', RB: 'rushing', WR: 'receiving', TE: 'receiving', K: 'kicking', P: 'kicking', DEF: 'defense' }[grp(pos)];
  const cat = cats.find(c => c[0] === hui.ccat) || cats.find(c => c[0] === pref) || cats[0] || CATS[0];
  const years = seasons.map(s => s.season), all = [...years, ...post.map(s => s.season)];
  const first = all.length ? Math.min(...all, L?.first || 9999) : L.first, last = all.length ? Math.max(...all, L?.last || 0) : L.last;
  const teams = [...new Set(seasons.map(s => s.team))];
  const yirY = Math.max(0, ...years.filter(y => y >= H.seasons.first && y < (F.D?.meta.season || 9999))); // newest finished season, for Year in review
  const ht = C?.ht || sx?.ht || L?.ht, wt = C?.wt || sx?.wt || L?.wt, born = C?.born || sx?.born || L?.born, college = C?.college || sx?.college || L?.college, draft = C?.draft || L?.draft;
  const honors = L ? [L.hof && '<b>Hall of Fame</b>', L.pb && `${L.pb} Pro Bowl${L.pb === 1 ? '' : 's'}`, L.ap && `${L.ap}× first-team All-Pro`].filter(Boolean) : [];
  const facts = [esc(pos), first && `${first === last || !last ? first : `${first} to ${last}`}`, teams.map(tl).join(', '),
    ...F.bornFacts(born, { age: !!cur }), ht && `${Math.floor(ht / 12)}′${ht % 12}″${wt ? `, ${esc(wt)} lb` : ''}`, college && esc(college), draft && esc(draft), ...honors].filter(Boolean);
  const fant = grp(pos) !== 'DEF' && grp(pos) !== 'K' && grp(pos) !== 'P' && fpts(tot) > 0;
  const fig = (b, s, sm = '') => `<div class="fig"><b>${b}</b><span>${s}</span>${sm ? `<small>${sm}</small>` : ''}</div>`;
  const keyFigs = {
    QB: [[tot.passing_yards, 'Passing yards'], [tot.passing_tds, 'Passing TDs']],
    RB: [[tot.rushing_yards, 'Rushing yards'], [tot.rushing_tds + tot.receiving_tds, 'Total TDs']],
    WR: [[tot.receiving_yards, 'Receiving yards'], [tot.receiving_tds, 'Receiving TDs']],
    TE: [[tot.receiving_yards, 'Receiving yards'], [tot.receiving_tds, 'Receiving TDs']],
    DEF: [[tot.def_tackles_solo + tot.def_tackle_assists, 'Tackles'], [tot.def_sacks, 'Sacks']],
    K: [[tot.fg_made, 'Field goals'], [tot.pat_made, 'Extra points']],
    P: [[tot.pt_att, 'Punts'], [tot.pt_att ? tot.pt_yards / tot.pt_att : 0, 'Yards per punt']],
  }[grp(pos)] || [[tot.games, 'Games']];
  const lt = L?.tot, noLines = !seasons.length && !post.length;
  // no year-by-year lines: the career totals nflverse keeps for players drafted 1980 to 1998
  const totFigs = lt && {
    QB: [[lt.passing_yards, 'Passing yards'], [lt.passing_tds, 'Passing TDs']], RB: [[lt.rushing_yards, 'Rushing yards'], [lt.rushing_tds + lt.receiving_tds, 'Total TDs']],
    WR: [[lt.receiving_yards, 'Receiving yards'], [lt.receiving_tds, 'Receiving TDs']], TE: [[lt.receiving_yards, 'Receiving yards'], [lt.receiving_tds, 'Receiving TDs']],
    DEF: [[lt.def_sacks, 'Sacks'], [lt.def_interceptions, 'Interceptions']],
  }[grp(pos)];
  const span = first && last ? last - first + 1 : 0;
  const figs = noLines ? `<div class="figs">${span ? fig(span, span === 1 ? 'Season' : 'Seasons', lt ? `${lt.games} games` : first === last ? first : `${first} to ${last}`) : ''}${(totFigs || []).map(([v, l]) => fig(Number.isInteger(v) ? v.toLocaleString() : f1(v), l)).join('')}${L.pb ? fig(L.pb, L.pb === 1 ? 'Pro Bowl' : 'Pro Bowls', L.ap ? `${L.ap}× All-Pro` : '') : ''}</div>`
    : `<div class="figs">${fig(seasons.length, seasons.length === 1 ? 'Season' : 'Seasons', `${tot.games} games${post.length ? `, ${ptot.games} in the playoffs` : ''}`)}
    ${keyFigs.map(([v, l]) => fig(Number.isInteger(v) ? v.toLocaleString() : f1(v), l)).join('')}
    ${fant ? fig(f1(fpts(tot)), `Career ${F.FMT[F.fmt]} points`, `${f1(fpts(tot) / Math.max(1, tot.games))} per game`) : fig(post.length ? ptot.games : 0, 'Playoff games')}</div>`;
  const tbl = (list, t, label) => `<div class="scroll"><table><thead><tr><th class="l">Season</th><th class="l">Team</th><th>G</th>${cat[2].map(c => `<th>${esc(c[0])}</th>`).join('')}</tr></thead><tbody>
    ${list.map(s => `<tr><td class="l">${s.now ? `<a href="#home">${s.season}</a> <span class="mute small">so far</span>` : s.old ? s.season : `<a href="#s-${s.season}">${s.season}</a>`}</td><td class="l">${tl(s.team)}</td><td>${s.v.games}</td>${cat[2].map(c => `<td>${esc(show(c, val(c, s.v)))}</td>`).join('')}</tr>`).join('')}
    ${list.length > 1 ? `<tr class="tot"><td class="l"><b>${label}</b></td><td></td><td><b>${t.games}</b></td>${cat[2].map(c => `<td><b>${esc(show(c, val(c, t)))}</b></td>`).join('')}</tr>` : ''}</tbody></table></div>`;
  const chartVals = seasons.map(s => fant ? fpts(s.v) : val(cat[2][cat[3]], s.v));
  const chartLabel = fant ? `${F.FMT[F.fmt]} points` : cat[2][cat[3]][0];
  const isNow = F.D?.P?.[id] || sx;
  const initials = name.split(' ').map(x => x[0]).slice(0, 2).join('');
  return `<section class="hero"><div class="wrap">
    <a class="crumb" href="${isNow ? `#p-${esc(id)}` : '#history'}">← ${isNow ? `${esc(name)} this season` : 'History'}</a>
    <div class="ph"><div class="avatar" aria-hidden="true">${esc(initials)}</div>
      <div class="who-t"><h1>${esc(name)}</h1><div class="facts">${facts.map(f => `<span>${f}</span>`).join('')}</div></div>
      <div class="acts">${isNow ? `<a class="btn" href="#p-${esc(id)}">This season</a>` : ''}<a class="btn" href="#careers?a=${esc(id)}"><span class="bi" aria-hidden="true">📊</span>Compare careers</a>${yirY ? `<a class="btn" href="#yir-${yirY}-p-${esc(id)}"><span class="bi" aria-hidden="true">🗓️</span>${yirY} year in review</a>` : ''}${(C?.born || sx?.born) && F.isBday(C?.born || sx.born) && F.bdayBtn ? F.bdayBtn([id, name, pos, cur ? sx.team : seasons.at(-1)?.team || '', C?.born || sx.born, cur ? 1 : 0, first, last], new Date(), true) : ''}</div></div>
    ${figs}
  </div></section>
  <section class="sec"><div class="wrap stack">
    ${seasons.length > 1 ? `<div class="card" data-fold="Season chart"><h2>${esc(chartLabel)} by season</h2>${F.bars(chartVals.map(x => typeof x === 'string' ? +x || 0 : x), seasons.map(s => "'" + String(s.season).slice(2)), { aria: `${chartLabel} by season` })}</div>` : ''}
    ${noLines ? legacyTotals(L) : `<div class="card flush"><h2>Career stats</h2>
      ${cats.length > 1 ? `<div class="tabs">${cats.map(c => `<button data-hccat="${c[0]}" class="${c === cat ? 'on' : ''}">${esc(c[1])}</button>`).join('')}</div>` : ''}
      <h3>Regular season</h3>${seasons.length ? tbl(seasons, tot, 'Career') : '<p class="mute">No regular season stats.</p>'}
      ${post.length ? `<h3 class="mt">Playoffs</h3>${tbl(post, ptot, 'Playoffs')}` : ''}
      <p class="note">${cur ? `${cur.season} is the season so far, from the daily update. ` : ''}${legacyNote(L, seasons, post, first)}Team is the player's last team that season.</p></div>`}
    ${F.collegeCard ? F.collegeCard(id) : ''}
    ${(F.slots.career || []).map(f => { try { return f(id, name) || ''; } catch (e) { console.error(e); return ''; } }).join('')}
  </div></section>`;
}

function legacyNote(L, seasons, post, first) {
  const old = [...seasons, ...post].some(s => s.old), y = H.seasons.first;
  if (old) return `Seasons before ${y} come from ${L?.src === 'hand' ? "Wikipedia's stat tables (CC BY-SA), entered by hand and checked against the career totals" : "ESPN's unofficial stats"}; stats nobody kept back then, like EPA, targets, and tackles for loss, show a dash. `;
  return first < y ? `Stats start in ${y}, so earlier seasons aren't counted. ` : '';
}
// a pre-1999 player with no year-by-year lines: career totals and honors, when nflverse has them
function legacyTotals(L) {
  const t = L.tot;
  if (!t) return `<div class="card"><h2>Career stats</h2><p class="mute">No stats for this player yet. Free sources only go back so far: Fumbull has year-by-year lines from ${H.seasons.first} on, and for many players from the 1980s and 1990s.</p></div>`;
  const rows = [['Games', t.games], ['Passing', t.attempts ? `${t.completions.toLocaleString()} of ${t.attempts.toLocaleString()}, ${t.passing_yards.toLocaleString()} yds, ${t.passing_tds} TD, ${t.passing_interceptions} INT` : ''],
    ['Rushing', t.carries ? `${t.carries.toLocaleString()} carries, ${t.rushing_yards.toLocaleString()} yds, ${t.rushing_tds} TD` : ''],
    ['Receiving', t.receptions ? `${t.receptions.toLocaleString()} catches, ${t.receiving_yards.toLocaleString()} yds, ${t.receiving_tds} TD` : ''],
    ['Defense', t.def_tackles_solo || t.def_sacks || t.def_interceptions ? [t.def_tackles_solo && `${t.def_tackles_solo} solo tackles`, t.def_sacks && `${f1(t.def_sacks)} sacks`, t.def_interceptions && `${t.def_interceptions} INT`].filter(Boolean).join(', ') : ''],
    ['Honors', [L.hof && 'Hall of Fame', L.pb && `${L.pb} Pro Bowl${L.pb === 1 ? '' : 's'}`, L.ap && `${L.ap}× first-team All-Pro`].filter(Boolean).join(', ')]].filter(r => r[1]);
  return `<div class="card"><h2>Career totals</h2><div class="scroll"><table><tbody>${rows.map(([k, v]) => `<tr><th class="l">${esc(k)}</th><td class="l">${esc(String(v))}</td></tr>`).join('')}</tbody></table></div>
    <p class="note">Career totals for players drafted 1980 to 1998, from nflverse's draft data. Year-by-year lines aren't in any free source for this player yet. Sacks became official in 1982 and tackles weren't counted the same way by every team, so older defensive totals can be low.</p></div>`;
}

/* Shared with careers.js (#careers): one player's regular seasons, this season included. */
F.careerLoad = id => loadCareer(id);
// careers that started before 1999 and have year-by-year lines join the picker
F.careerIndex = () => Promise.all([loadIndex(), loadLegacyIndex()]).then(([a, b]) => ({ ...a, players: a.players.concat(b.players.filter(r => r[7])) }));
F.careerOf = id => {
  const C = H.shard[String(shardOf(id)).padStart(2, '0')]?.players[id], sx = F.SX?.byId[id], L = legacyOf(id);
  if (!H.seasons || (!C && !sx && !L?.s.length)) return null;
  const seasons = [...(L?.s || []), ...(C ? C.s : [])].map(r => ({ season: r[0], team: r[1], v: toObj(H.seasons.cols, r.slice(2)) }));
  const cur = currentSeason(id); if (cur) seasons.push(cur);
  return { id, name: C?.name || sx?.name || L.name, pos: C?.pos || sx?.pos || L.pos, born: C?.born || sx?.born || L?.born || null, draft: C?.draft || L?.draft || null, seasons, first: L?.s.length ? L.s[0][0] : H.seasons.first };
};
F.careerPts = fpts;

/* ---------- pages, search, and clicks ---------- */
/* ---------- #hg-<game id>: a past game ----------
   weeks-<year>.json (details), box/<year>-<week>.json (player stats), and data/pastgames/<year>-<week>.json (play by play,
   scripts/build_pastgames.py), which fills the same sections as this season's game page (gameParts in app.js). */
const gidHash = gid => '#hg-' + gid.replace(/_/g, '-');
const findGame = (y, gid) => { for (const w of H.weeks[y]?.weeks || []) { const g = w.games.find(x => x.gid === gid); if (g) return [g, w]; } return []; };
const BOXS = [['Passing', [['C/Att', v => `${v.completions}/${v.attempts}`], ['Yds', 'passing_yards'], ['TD', 'passing_tds'], ['INT', 'passing_interceptions'], ['Sacked', 'sacks_suffered']], v => v.attempts, 'passing_yards'],
  ['Rushing', [['Car', 'carries'], ['Yds', 'rushing_yards'], ['Y/C', v => (v.rushing_yards / v.carries).toFixed(1)], ['TD', 'rushing_tds']], v => v.carries, 'rushing_yards'],
  ['Receiving', [['Rec', 'receptions'], ['Tgt', 'targets'], ['Yds', 'receiving_yards'], ['TD', 'receiving_tds']], v => v.receptions || v.targets, 'receiving_yards'],
  ['Defense', [['Tackles', v => v.def_tackles_solo + v.def_tackle_assists], ['Solo', 'def_tackles_solo'], ['TFL', 'def_tackles_for_loss'], ['Sacks', 'def_sacks'], ['QB hits', 'def_qb_hits'], ['INT', 'def_interceptions'], ['PD', 'def_pass_defended']], v => v.def_tackles_solo || v.def_tackle_assists || v.def_sacks || v.def_interceptions, v => v.def_tackles_solo + v.def_tackle_assists],
  ['Kicking', [['FG', v => `${v.fg_made}/${v.fg_att}`], ['Long', 'fg_long'], ['XP', v => `${v.pat_made}/${v.pat_att}`]], v => v.fg_att || v.pat_att, 'fg_made'],
  ['Punting', [['Punts', 'pt_att'], ['Yds', 'pt_yards'], ['Avg', v => (v.pt_yards / v.pt_att).toFixed(1)]], v => v.pt_att, 'pt_yards'],
  ['Returns', [['Punt ret', 'punt_returns'], ['Yds', 'punt_return_yards'], ['Kick ret', 'kickoff_returns'], ['Yds', 'kickoff_return_yards']], v => v.punt_returns || v.kickoff_returns, v => v.punt_return_yards + v.kickoff_return_yards]];
function pastGameView(gid) {
  const y = +gid.slice(0, 4), [g, w] = findGame(y, gid); if (!g) return F.notFound();
  const S = H.season[y], T = Object.fromEntries((S?.teams || []).map(t => [t.id, t])), nm = id => T[id]?.name || id;
  const P = H.pbp[wkKey(y, w)]?.[gid], x = P && F.gameParts(P, g.a, g.h, nm); // three games have no play by play
  const pick = P?.pick && F.pickTxt({ kind: 'backtest', pick: P.pick[0], pred: P.pick[1], win: P.pick[2] == null ? null : !!P.pick[2] });
  const aw = g.as > g.hs, tie = g.as === g.hs, rec = t => t ? `${t.w}-${t.l}${t.t ? '-' + t.t : ''}` : '–';
  const round = w.kind === 'REG' ? `Week ${w.wk}` : RDL[w.kind] === 'Conference title games' ? 'Conference title game' : RDL[w.kind] || w.kind;
  const day = g.day ? new Date(g.day + 'T12:00:00Z').toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : '';
  const sp = g.sp != null ? +g.sp : null, margin = g.hs - g.as;
  const line = sp == null ? null : sp === 0 ? 'Pick ’em' : `${sp > 0 ? g.h : g.a} by ${Math.abs(sp)}`;
  const cover = sp == null ? '' : margin === sp ? ', a push' : `, ${margin > sp ? g.h : g.a} covered`;
  const tot = g.tot != null ? +g.tot : null, pts = g.as + g.hs;
  const det = [['Line', line && line + cover], ['Total', tot != null && `${tot}, ${pts > tot ? 'went over' : pts < tot ? 'stayed under' : 'a push'} (${pts} points)`],
    ['Stadium', g.stad && g.stad + (g.neu ? ' (neutral site)' : '')], ['Roof', g.roof && g.roof[0].toUpperCase() + g.roof.slice(1)], ['Surface', g.surf && g.surf.replace(/^\w/, c => c.toUpperCase())],
    ['Weather', g.temp && `${g.temp}°F${g.wind ? `, wind ${g.wind} mph` : ''}`], ['Head coaches', (g.ac || g.hc) && `${g.ac || '?'} (${g.a}), ${g.hc || '?'} (${g.h})`],
    ['Starting QBs', (g.aq || g.hq) && `${g.aq || '?'} (${g.a}), ${g.hq || '?'} (${g.h})`], ['Referee', g.ref && g.ref + (P ? ` (${P.fl[0] + P.fl[1]} flags: ${P.fl[0]} on ${g.a}, ${P.fl[1]} on ${g.h})` : '')]].filter(r => r[1]);
  const B = H.box[wkKey(y, w)], rows = B?.g?.[gid] || [];
  const vOf = r => { const v = Object.fromEntries(B.cols.map(c => [c, 0])); for (let i = 0; i < r[4].length; i += 2) v[B.cols[r[4][i]]] = r[4][i + 1]; return v; };
  const ps = rows.map(r => ({ r, v: vOf(r) })), shut = F.store.get('bxshut', []);
  const box = ps.length ? BOXS.map(([title, cols, has, sort]) => { const list = ps.filter(x => has(x.v)).sort((a, b) => (typeof sort === 'function' ? sort(b.v) - sort(a.v) : b.v[sort] - a.v[sort]));
    return list.length ? `<details class="bx-d" data-bx="${title}" data-jnsub="${title}"${shut.includes(title) ? '' : ' open'}><summary><h3 class="bx">${title}</h3></summary><table><thead><tr><th class="l">Player</th><th class="l">Team</th>${cols.map(c => `<th>${esc(c[0])}</th>`).join('')}</tr></thead><tbody>
      ${list.map(({ r, v }) => `<tr><td class="l"><a href="#c-${esc(r[0])}">${F.nm(r[1])}</a> <span class="mute small">${esc(r[2])}</span></td><td class="l">${esc(r[3])}</td>${cols.map(c => `<td>${esc(String(typeof c[1] === 'function' ? c[1](v) : v[c[1]]))}</td>`).join('')}</tr>`).join('')}</tbody></table></details>` : ''; }).join('') : '';
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#s-${y}">← ${y} season</a>
    <h1 class="vh">${esc(nm(g.a))} ${g.as}, ${esc(nm(g.h))} ${g.hs}: final</h1>
    <div class="score"><div><a href="#ts-${esc(g.a)}-${y}">${F.tmb(g.a)}${esc(nm(g.a))}</a><b class="${tie ? 'tie' : aw ? '' : 'lose'}">${g.as}</b></div><span>Final${g.ot || P?.plays.some(p => p[0] > 4) ? ' (OT)' : ''}</span><div><a href="#ts-${esc(g.h)}-${y}">${F.tmb(g.h)}${esc(nm(g.h))}</a><b class="${tie ? 'tie' : aw ? 'lose' : ''}">${g.hs}</b></div></div>
    <p>${esc(round)}, ${y} season${day ? `, ${esc(day)}` : ''}${g.stad ? `, ${esc(g.stad)}` : ''}.${pick ? ' ' + pick : ''}</p>
    <div class="acts"><a class="btn sm" href="#ts-${esc(g.a)}-${y}">${esc(nm(g.a))}${/s$/.test(nm(g.a)) ? '’' : '’s'} ${y}</a><a class="btn sm" href="#ts-${esc(g.h)}-${y}">${esc(nm(g.h))}${/s$/.test(nm(g.h)) ? '’' : '’s'} ${y}</a>${F.pages.some(p => p.id === 'h2h') ? `<a class="btn sm" href="#h2h-${esc(F.FR[g.a] || g.a)}-${esc(F.FR[g.h] || g.h)}">Head to head</a>` : ''}${P && g.ref && F.refBtn ? F.refBtn(y, g.ref, P.fl[0] + P.fl[1]) : ''}${F.embedBtn ? F.embedBtn('g', gid) : ''}</div></div></section>
  ${x ? x.replay + x.flow + x.drives + x.big : ''}
  <section class="sec"><div class="wrap"><div class="card flush scroll"><h2>Box score</h2>${box || `<p class="mute">No player stats for this game.</p>`}</div></div></section>
  <section class="sec"><div class="wrap grid2">
    ${det.length ? `<div class="card"><h2>Game details</h2><table><tbody>${det.map(r => `<tr><td class="l">${esc(r[0])}</td><td class="l" data-s="white-space:normal">${esc(r[1])}</td></tr>`).join('')}</tbody></table></div>` : ''}
    <div class="card"><h2>${y} season</h2><table><thead><tr><th class="l">Stat</th><th>${esc(g.a)}</th><th>${esc(g.h)}</th></tr></thead><tbody>
      ${[['Record', t => rec(t)], ['Division', t => t?.div || '–'], ['Points for', t => t?.pf ?? '–'], ['Points against', t => t?.pa ?? '–'], ['Playoffs', t => t?.po || (t?.po === null ? 'Missed' : 'Made')]].map(([l, f]) => `<tr><td class="l">${l}</td><td data-s="white-space:normal">${esc(String(f(T[g.a])))}</td><td data-s="white-space:normal">${esc(String(f(T[g.h])))}</td></tr>`).join('')}</tbody></table></div>
  </div></section>
  ${x ? x.plays : ''}
  <section class="sec"><div class="wrap"><p class="note">${x ? 'Play by play and player stats' : 'nflverse has no play by play for this game, so it has no replay, charts, or team stats. Player stats'} from <a href="https://github.com/nflverse/nflverse-data">nflverse</a>, game details from <a href="https://github.com/nflverse/nfldata">nfldata</a>.</p></div></section>`;
}
const wkKey = (y, w) => `${y}-${String(w.wk).padStart(2, '0')}`;
async function loadPastGame(gid) {
  const y = +gid.slice(0, 4); await loadSeason(y);
  const [, w] = findGame(y, gid); if (!w) return;
  const k = wkKey(y, w);
  [H.box[k], H.pbp[k]] = await Promise.all([H.box[k] || get(`box/${k}.json`).catch(() => ({ g: {} })), H.pbp[k] || F.getJSON(`pastgames/${k}.json`).then(d => d || {})]);
  F.addGames(H.pbp[k]); // the charts look games up there
}

F.pages.push(
  { match: h => h === 'history', nav: 'history', need: () => H.seasons ? null : loadSeasons(), view: historyView },
  { match: h => /^s-\d{4}$/.test(h), nav: 'history', need: h => (H.season[+h.slice(2)] && H.weeks[+h.slice(2)] !== undefined) || !/^\d{4}$/.test(h.slice(2)) ? null : loadSeason(+h.slice(2)).catch(() => loadSeasons()), view: h => seasonView(+h.slice(2)) },
  { match: h => /^hg-\d{4}-\d\d-[A-Z]+-[A-Z]+$/.test(h), nav: 'history', need: h => { const gid = h.slice(3).replace(/-/g, '_'), y = +gid.slice(0, 4), w = H.weeks[y] && findGame(y, gid)[1];
    return H.season[y] && w && H.box[wkKey(y, w)] && H.pbp[wkKey(y, w)] ? null : loadPastGame(gid).catch(() => loadSeasons()); }, view: h => pastGameView(h.slice(3).replace(/-/g, '_')) },
  { match: h => h.startsWith('c-'), nav: 'players', need: h => { const id = h.slice(2), k = String(shardOf(id)).padStart(2, '0'); return H.shard[k] && H.legacy[k] && H.seasons && F.SX ? null : loadCareer(id); }, view: h => careerView(h.slice(2)) },
);
// header search: players from past seasons (today's players are already listed by app.js and open their current page)
F.search.push((q, seen) => H.index ? H.index.players.filter(r => !seen.has(r[0]) && r[1].toLowerCase().includes(q))
  .sort((a, b) => (b[1].toLowerCase().startsWith(q) - a[1].toLowerCase().startsWith(q)) || b[6] - a[6]).slice(0, 8)
  .map(r => ({ href: '#c-' + r[0], l: r[1], s: `${r[2]} · ${r[3] === r[4] ? r[3] : r[3] + '–' + r[4]}` })) : []);
// header search: players from before 1999 (those with year-by-year lines first)
F.search.push((q, seen) => H.lindex ? H.lindex.players.filter(r => !seen.has(r[0]) && r[1].toLowerCase().includes(q))
  .sort((a, b) => (b[1].toLowerCase().startsWith(q) - a[1].toLowerCase().startsWith(q)) || b[7] - a[7] || b[6] - a[6]).slice(0, 5)
  .map(r => ({ href: '#c-' + r[0], l: r[1], s: `${r[2]} · ${r[3] === r[4] ? r[3] : r[3] + '–' + r[4]}` })) : []);
document.querySelector('#search')?.addEventListener('focus', () => { loadIndex().catch(() => {}); loadLegacyIndex().catch(() => {}); });

document.querySelector('#view').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if (d.hcat) hui.hcat = d.hcat;
  else if (d.hscat) { hui.scat = d.hscat; hui.ssort = null; hui.sasc = false; }
  else if (d.hspos) hui.spos = d.hspos;
  else if (d.hspost) hui.spost = d.hspost === '1';
  else if (d.hssort) { const i = +d.hssort; hui.sasc = hui.ssort === i ? !hui.sasc : false; hui.ssort = i; }
  else if (d.hccat) hui.ccat = d.hccat;
  else if (d.hwk) { const y = +(location.hash.match(/^#s-(\d{4})/) || [])[1]; if (!y || !d.hwk) return; hui.wk[y] = +d.hwk; }
  else return;
  F.route(true);
});
}
