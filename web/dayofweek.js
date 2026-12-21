/* Wins by day of the week (#winsbyday, and a card on team, player, and career pages): how often a team wins at
   home, away, and at neutral sites on each day of the week, and the same for a player's team in the games the
   player recorded a stat in. Since 1999. Data: data/dayofweek/ from scripts/build_dayofweek.py (daily refresh).
   A cell key is "<day><site><kind>": day 0 Sunday to 6 Saturday, site h/a/n, kind r regular season, p playoffs. */
{
const F = window.Fumbull, { esc } = F;
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const SITE = { h: 'Home', a: 'Away', n: 'Neutral site' };
const KIND = [['r', 'Regular season'], ['p', 'Playoffs'], ['all', 'All games']];
const MIN = 4; // games before a split counts as a best or worst
const X = { teams: null, board: null, shard: {} };
const S = F.store.get('dow', {}); // { span, kind } for the cards; { lv, site, kind, span, pos, min, sort, dir, q } for the page
const save = () => F.store.set('dow', S);
S.kind ||= 'r'; S.span ||= 'all';
const P = { view: 'teams', site: 'all', kind: 'r', span: 'all', pos: 'ALL', min: 8, sort: 'all', dir: -1, q: '' };

const loadTeams = () => X.tb ||= F.getJSON('dayofweek/teams.json').then(d => { X.teams = d || { t: {} }; });
const loadBoard = () => X.bb ||= F.getJSON('dayofweek/players.json').then(d => { X.board = d || { p: [] }; });
const shardKey = id => String(F.shardOf(id)).padStart(2, '0');
const loadShard = k => X.shard[k] ? Promise.resolve() : (X['s' + k] ||= F.getJSON(`dayofweek/${k}.json`).then(d => { X.shard[k] = d || {}; }));

// add up [W, L, T] over the chosen seasons and cells
const zero = () => [0, 0, 0];
const plus = (a, b) => { a[0] += b[0]; a[1] += b[1]; a[2] += b[2]; return a; };
const games = r => r[0] + r[1] + r[2];
const winPct = r => games(r) ? (r[0] + r[2] / 2) / games(r) : null;
const pctTxt = r => { const p = winPct(r); return p == null ? '–' : Math.round(p * 100) + '%'; };
const wlt = r => `${r[0]}-${r[1]}${r[2] ? '-' + r[2] : ''}`;
const heat = r => { const p = winPct(r); return p == null || games(r) < MIN ? '' : p >= 0.6 ? ' good' : p <= 0.4 ? ' bad' : ''; };
function pick(bySeason, span, kind) {
  const ss = Object.keys(bySeason || {}).map(Number).sort((a, b) => b - a);
  const keep = span === 'all' ? ss : span === 'l5' ? ss.filter(s => s > X.last - 5) : span === 'l10' ? ss.filter(s => s > X.last - 10) : ss.filter(s => s === +span);
  const out = {};
  for (const s of keep) for (const [c, v] of Object.entries(bySeason[s])) if (kind === 'all' || c[2] === kind) plus(out[c.slice(0, 2)] ||= zero(), v);
  return out; // { "<day><site>": [W, L, T] }
}
const sumWhere = (cells, f) => Object.entries(cells).reduce((t, [c, v]) => f(c) ? plus(t, v) : t, zero());

// The grid: a row per day with games, a column for home, away, neutral site (when there were any), and all.
function grid(cells) {
  const days = [0, 1, 2, 3, 4, 5, 6].filter(d => games(sumWhere(cells, c => +c[0] === d)));
  if (!days.length) return `<p class="mute">No games in these seasons.</p>`;
  const sites = ['h', 'a', 'n'].filter(s => s !== 'n' || games(sumWhere(cells, c => c[1] === 'n')));
  const td = r => `<td class="dow-c${heat(r)}"${games(r) ? ` data-tip="${wlt(r)} in ${games(r)} game${games(r) === 1 ? '' : 's'}"` : ''}><b>${pctTxt(r)}</b>${games(r) ? `<small>${wlt(r)}</small>` : ''}</td>`;
  const list = [];
  for (const d of days) for (const s of sites) { const r = cells[d + s]; if (r && games(r) >= MIN) list.push([winPct(r), d, s, r]); }
  list.sort((a, b) => b[0] - a[0] || games(b[3]) - games(a[3]));
  const say = ([, d, s, r]) => `${DAYS[d]} ${s === 'h' ? 'at home' : s === 'a' ? 'away' : 'at a neutral site'}, ${pctTxt(r)} (${wlt(r)})`;
  const best = list[0], worst = list[list.length - 1];
  return `<div class="scroll"><table class="dow"><thead><tr><th class="l">Day</th>${sites.map(s => `<th>${SITE[s]}</th>`).join('')}<th>All</th></tr></thead><tbody>
    ${days.map(d => `<tr><td class="l">${DAYS[d]}</td>${sites.map(s => td(cells[d + s] || zero())).join('')}${td(sumWhere(cells, c => +c[0] === d))}</tr>`).join('')}
    <tr class="tot"><td class="l"><b>Every day</b></td>${sites.map(s => td(sumWhere(cells, c => c[1] === s))).join('')}${td(sumWhere(cells, () => true))}</tr></tbody></table></div>
    ${list.length > 1 && best[0] !== worst[0] ? `<p class="note"><b>Best:</b> ${say(best)}. <b>Toughest:</b> ${say(worst)}. Out of the splits with ${MIN} or more games.</p>` : ''}`;
}
const spanOpts = (seasons, allLabel) => [['all', allLabel], ...(seasons.length > 5 ? [['l5', 'Last 5 seasons']] : []), ...(seasons.length > 10 ? [['l10', 'Last 10 seasons']] : []), ...seasons.map(s => [String(s), String(s)])];
const select = (key, label, opts, cur) => `<label class="wx-wk dow-sel"><span class="vh">${esc(label)}</span><select data-${key} aria-label="${esc(label)}">${opts.map(([v, l]) => `<option value="${esc(v)}"${String(cur) === String(v) ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
function card(bySeason, title, allLabel, more) {
  const seasons = Object.keys(bySeason || {}).map(Number).sort((a, b) => b - a);
  if (!seasons.length) return '';
  const opts = spanOpts(seasons, allLabel), span = opts.some(o => o[0] === S.span) ? S.span : 'all';
  return `<div class="card dow-card"><div class="head"><h2>${esc(title)}</h2><div class="dow-sels">${select('dowspan', 'Seasons', opts, span)}${select('dowkind', 'Games', KIND, S.kind)}</div></div>
    ${grid(pick(bySeason, span, S.kind))}
    <p class="note">${more} Days are US Eastern dates. Ties count as half a win. <a href="#winsbyday">Every team and player</a></p></div>`;
}

const ready = () => X.teams && (X.last ||= X.teams.last);
(F.slots.teamAll ||= []).push(tm => {
  if (!X.teams) { loadTeams().then(() => { if (F.onTeam(tm.id)) F.reroute(); }); return ''; }
  ready();
  return card(X.teams.t[tm.id], 'Wins by day of the week', `Since ${X.teams.first}`, `Every ${esc(tm.name)} game since ${X.teams.first}, at home, away, and at neutral sites like London or the Super Bowl.`);
});
function playerCard(id, name) {
  const k = shardKey(id);
  if (!X.teams || !X.shard[k]) { Promise.all([loadTeams(), loadShard(k)]).then(() => { if (/^#[pc]-/.test(location.hash) && location.hash.slice(3).split('?')[0] === id) F.reroute(); }); return ''; }
  ready();
  return card(X.shard[k][id], 'Team wins by day of the week', 'Career', `The team's record in the games ${esc(name)} recorded a stat in, since ${X.teams.first}.`);
}
(F.slots.player ||= []).push(p => playerCard(p.id, p.name));
(F.slots.career ||= []).push((id, name) => F.D?.P?.[id] ? '' : playerCard(id, name)); // players on this season's page already have it there

/* ---------- the league page ---------- */
const COLS = [['all', 'Every day'], ['0', 'Sunday'], ['1', 'Monday'], ['4', 'Thursday'], ['6', 'Saturday'], ['x', 'Other days']];
const inCol = (col, c) => col === 'all' || (col === 'x' ? !['0', '1', '4', '6'].includes(c[0]) : c[0] === col);
const POSG = [['ALL', 'All'], ['QB', 'QB'], ['RB', 'RB'], ['WR', 'WR'], ['TE', 'TE'], ['K', 'K'], ['DEF', 'Defense']];
const DEFP = /^(DL|DE|DT|NT|LB|ILB|OLB|MLB|DB|CB|S|FS|SS|SAF)$/;
const posOk = pos => P.pos === 'ALL' || (P.pos === 'DEF' ? DEFP.test(pos) : P.pos === 'K' ? pos === 'K' || pos === 'P' : pos === P.pos);
function rows() {
  const siteOk = c => P.site === 'all' || c[1] === P.site;
  if (P.view === 'teams') return Object.entries(X.teams.t).map(([id, by]) => {
    const cells = pick(by, P.span, P.kind);
    return { id, name: F.D.T[id]?.name || id, href: '#t-' + id, sub: '', c: Object.fromEntries(COLS.map(([k]) => [k, sumWhere(cells, c => siteOk(c) && inCol(k, c))])) };
  });
  const q = P.q.trim().toLowerCase();
  return X.board.p.filter(r => posOk(r[2]) && (!q || r[1].toLowerCase().includes(q))).map(([id, name, pos, team, tot]) => {
    const cells = {}; for (const [c, v] of Object.entries(tot)) if (P.kind === 'all' || c[2] === P.kind) plus(cells[c.slice(0, 2)] ||= zero(), v);
    return { id, name, href: (F.D?.P?.[id] ? '#p-' : '#c-') + id, sub: `${pos} · ${team}`, c: Object.fromEntries(COLS.map(([k]) => [k, sumWhere(cells, c => siteOk(c) && inCol(k, c))])) };
  });
}
function page() {
  if (!ready()) return F.loadingHTML('Loading…');
  if (P.view === 'players' && !X.board) { loadBoard().then(() => F.route(true)); return F.loadingHTML('Loading every player…'); }
  const teams = P.view === 'teams', min = teams ? 1 : P.min;
  let rs = rows().filter(r => games(r.c[P.sort]) >= min);
  const key = r => P.sort === 'name' ? r.name : winPct(r.c[P.sort]) ?? -1;
  rs.sort((a, b) => (P.sort === 'name' ? a.name.localeCompare(b.name) : key(a) - key(b) || games(a.c[P.sort]) - games(b.c[P.sort])) * (P.sort === 'name' ? 1 : P.dir));
  const total = rs.length; if (!teams) rs = rs.slice(0, 100);
  const th = (k, l) => `<th${k === 'name' ? ' class="l stk"' : ''}><button class="tdsort${P.sort === k ? ' on' + (P.dir > 0 && k !== 'name' ? ' up' : '') : ''}" data-dowsort="${k}">${esc(l)}</button></th>`;
  const site = { all: 'home and away', h: 'at home', a: 'away', n: 'at neutral sites' }[P.site];
  const years = X.teams.first + '–' + X.last, span = { all: `since ${X.teams.first}`, l5: 'in the last 5 seasons', l10: 'in the last 10 seasons' }[P.span] || `in ${P.span}`;
  const allSeasons = Array.from({ length: X.last - X.teams.first + 1 }, (_, i) => X.last - i);
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#teams">← Teams</a><p class="pv-k">Analytics</p><h1>Wins by day of the week</h1>
    <p>How often every team wins on Sundays, Monday nights, Thursdays, and Saturdays, at home and away, since ${X.teams.first}. Switch to players for each player's team record in the games they played. Every team and player page has its own day-by-day grid.</p></div></section>
  <section class="sec"><div class="wrap stack">
    <div class="controls">${F.seg('dowview', [['teams', 'Teams'], ['players', 'Players']], P.view, 'Show')}</div>
    <div class="controls">${F.seg('dowsite', [['all', 'Anywhere'], ['h', 'Home'], ['a', 'Away'], ['n', 'Neutral']], P.site, 'Where')}</div>
    <div class="controls">${F.seg('dowpk', KIND, P.kind, 'Games')}</div>
    ${teams ? `<div class="controls">${select('dowpspan', 'Seasons', spanOpts(allSeasons, `Since ${X.teams.first}`), P.span)}</div>`
    : `<div class="controls"><input type="search" id="dow-q" placeholder="Find a player" value="${esc(P.q)}" aria-label="Find a player"></div>
    <div class="controls">${F.seg('dowpos', POSG, P.pos, 'Position')}</div>
    <div class="controls">${select('dowmin', 'Fewest games in the sorted column', [1, 4, 8, 16, 32, 64].map(n => [String(n), `${n}+ games`]), P.min)}</div>`}
    <div class="card flush scroll"><h2>${teams ? `Every team ${site}, ${span}` : `Players' team records ${site}, ${years}`}</h2>
    <table class="tdt dow"><thead><tr>${th('name', teams ? 'Team' : 'Player')}${COLS.map(([k, l]) => th(k, l)).join('')}</tr></thead>
    <tbody>${rs.map(r => `<tr><td class="l stk"><a href="${r.href}">${teams ? F.tmb(r.id) : ''}${esc(r.name)}</a>${r.sub ? ` <span class="mute small">${esc(r.sub)}</span>` : ''}</td>${COLS.map(([k]) => { const v = r.c[k]; return `<td class="dow-c${heat(v)}"${games(v) ? ` data-tip="${wlt(v)} in ${games(v)} game${games(v) === 1 ? '' : 's'}"` : ''}><b>${pctTxt(v)}</b>${games(v) ? `<small>${wlt(v)}</small>` : ''}</td>`; }).join('')}</tr>`).join('') || `<tr><td class="l" colspan="${COLS.length + 1}">Nobody matches. Try fewer games or another position.</td></tr>`}</tbody></table>
    <p class="note">${teams ? 'Win percentage, with the record under it' : `Each player's team record in the games the player recorded a stat in, for the ${X.board.p.length.toLocaleString()} players with 32 or more games since ${X.teams.first}${total > 100 ? `. Showing the top 100 of ${total.toLocaleString()}` : ''}`}. Ties count as half a win. Days are the game's date in US Eastern time; Other days are Tuesday, Wednesday, and Friday games. Green: 60% or better, red: 40% or worse, with ${MIN}+ games. Neutral sites are games abroad and Super Bowls.</p></div>
  </div></section>`;
}

document.addEventListener('click', e => {
  const b = e.target.closest('[data-dowview],[data-dowsite],[data-dowpk],[data-dowpos],[data-dowsort]');
  if (!b || location.hash !== '#winsbyday') return;
  const d = b.dataset;
  if (d.dowview) { P.view = d.dowview; if (P.sort === 'name') P.dir = -1; }
  if (d.dowsite) P.site = d.dowsite;
  if (d.dowpk) P.kind = d.dowpk;
  if (d.dowpos) P.pos = d.dowpos;
  if (d.dowsort) { P.dir = P.sort === d.dowsort ? -P.dir : -1; P.sort = d.dowsort; }
  F.route(true);
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.matches('[data-dowspan]')) { S.span = t.value; save(); F.route(true); }
  else if (t.matches('[data-dowkind]')) { S.kind = t.value; save(); F.route(true); }
  else if (t.matches('[data-dowpspan]')) { P.span = t.value; F.route(true); }
  else if (t.matches('[data-dowmin]')) { P.min = +t.value; F.route(true); }
});
document.addEventListener('input', e => { if (e.target.id !== 'dow-q') return; const at = e.target.selectionStart; P.q = e.target.value; F.route(true); const el = document.getElementById('dow-q'); if (el) { el.focus(); try { el.setSelectionRange(at, at); } catch {} } });

F.pages.push({ id: 'winsbyday', match: h => h === 'winsbyday', nav: 'teams', need: () => X.teams ? (P.view === 'players' && !X.board ? loadBoard() : null) : loadTeams(), view: page });
F.search.push(q => /day of (the )?week|weekday|monday|thursday|sunday|saturday|home or away|home and away|wins by day|win rate/.test(q) ? [{ href: '#winsbyday', l: 'Wins by day of the week', s: 'Every team and player, home and away, since 1999' }] : []);
}
